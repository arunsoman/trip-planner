import type { Database as BetterSqlite3Database } from 'better-sqlite3';
import type { Migration, MigrationRecord } from '../../types/index.js';
import { DatabaseConnectionError } from '../connection.js';

export interface MigrationRunnerOptions {
  dryRun?: boolean;
}

export interface MigrationResult {
  applied: number;
  migrations: Migration[];
  skipped: number;
}

/**
 * Initialize the migrations tracking table
 */
function initializeMigrationsTable(db: BetterSqlite3Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      checksum TEXT
    );
    
    CREATE INDEX IF NOT EXISTS idx_migrations_applied_at ON _migrations(applied_at);
  `);
}

/**
 * Get the current schema version
 */
function getCurrentVersion(db: BetterSqlite3Database): number {
  try {
    const result = db.prepare('SELECT MAX(version) as version FROM _migrations').get() as { version: number | null };
    return result?.version ?? 0;
  } catch {
    // Table doesn't exist yet
    return 0;
  }
}

/**
 * Get list of completed migrations
 */
function getCompletedMigrations(db: BetterSqlite3Database): MigrationRecord[] {
  try {
    const migrations = db.prepare(
      'SELECT version, name, applied_at as appliedAt FROM _migrations ORDER BY version'
    ).all() as Array<{ version: number; name: string; appliedAt: string }>;
    
    return migrations.map(m => ({
      version: m.version,
      name: m.name,
      appliedAt: new Date(m.appliedAt),
      status: 'completed' as const
    }));
  } catch {
    return [];
  }
}

/**
 * Record a migration as applied
 */
function recordMigration(db: BetterSqlite3Database, migration: Migration, checksum?: string): void {
  db.prepare(
    'INSERT INTO _migrations (version, name, checksum) VALUES (?, ?, ?)'
  ).run(migration.version, migration.name, checksum || null);
}

/**
 * Generate a simple checksum for migration SQL
 * Used to detect if migrations have changed
 */
function generateChecksum(sql: string): string {
  let hash = 0;
  for (let i = 0; i < sql.length; i++) {
    const char = sql.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return hash.toString(16).toUpperCase();
}

/**
 * Run migrations that haven't been applied yet
 * @param db Database instance
 * @param migrations Array of migrations to run
 * @param options Optional migration options
 * @returns Result of migration run
 */
export function runMigrations(
  db: BetterSqlite3Database,
  migrations: Migration[],
  options: MigrationRunnerOptions = {}
): MigrationResult {
  const { dryRun = false } = options;
  
  // Start transaction for migrations
  const runInTransaction = !dryRun;
  
  try {
    if (runInTransaction) {
      db.exec('BEGIN TRANSACTION');
    }
    
    // Ensure migrations table exists
    initializeMigrationsTable(db);
    
    const currentVersion = getCurrentVersion(db);
    const completed = getCompletedMigrations(db);
    const completedVersions = new Set(completed.map(m => m.version));
    
    // Find pending migrations
    const pendingMigrations = migrations.filter(
      m => m.version > currentVersion && !completedVersions.has(m.version)
    );
    
    if (pendingMigrations.length === 0) {
      if (runInTransaction) {
        db.exec('COMMIT');
      }
      return { applied: 0, migrations: [], skipped: migrations.length };
    }
    
    // Sort migrations by version
    pendingMigrations.sort((a, b) => a.version - b.version);
    
    // Skip migrations with version gaps - they may be intentionally skipped
    const validMigrations = [];
    let expectedVersion = currentVersion + 1;
    for (const migration of pendingMigrations) {
      if (migration.version === expectedVersion) {
        validMigrations.push(migration);
        expectedVersion++;
      }
      // Skip versions that are out of sequence (gaps)
    }
    // Update pendingMigrations to only include sequentially valid ones
    pendingMigrations.splice(0, pendingMigrations.length, ...validMigrations);
    
    // Apply each pending migration
    for (const migration of pendingMigrations) {
      try {
        // Execute the migration SQL
        db.exec(migration.up);
        
        if (!dryRun) {
          // Record the migration
          const checksum = generateChecksum(migration.up);
          recordMigration(db, migration, checksum);
        }
        
        console.log(`Applied migration ${migration.version}: ${migration.name}`);
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        const dbError = new DatabaseConnectionError(
          `Migration ${migration.version} (${migration.name}) failed: ${errorMessage}`,
          'MIGRATION_FAILED',
          false
        );
        
        if (runInTransaction) {
          db.exec('ROLLBACK');
        }
        throw dbError;
      }
    }
    
    if (runInTransaction) {
      db.exec('COMMIT');
    }
    
    return {
      applied: pendingMigrations.length,
      migrations: pendingMigrations,
      skipped: migrations.length - pendingMigrations.length
    };
    
  } catch (error) {
    if (runInTransaction) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // Ignore rollback errors
      }
    }
    
    if (error instanceof DatabaseConnectionError) {
      throw error;
    }
    
    throw new DatabaseConnectionError(
      `Migration error: ${(error as Error).message}`,
      'MIGRATION_ERROR',
      false
    );
  }
}

/**
 * Get migration status information
 */
export function getMigrationStatus(
  db: BetterSqlite3Database,
  migrations: Migration[]
): { version: number; pending: number; completed: number } {
  try {
    initializeMigrationsTable(db);
    const currentVersion = getCurrentVersion(db);
    const pending = migrations.filter(m => m.version > currentVersion).length;
    
    return {
      version: currentVersion,
      pending,
      completed: migrations.length - pending
    };
  } catch (error) {
    throw new DatabaseConnectionError(
      `Failed to get migration status: ${(error as Error).message}`,
      'MIGRATION_STATUS_ERROR',
      false
    );
  }
}
