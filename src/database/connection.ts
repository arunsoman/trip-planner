import { existsSync, mkdirSync } from 'fs';
import { dirname } from 'path';
import { homedir } from 'os';
import type DatabaseType from 'better-sqlite3';

export interface DatabaseConfig {
  databasePath: string;
  timeout: number;
  retries: number;
}

export const DEFAULT_CONFIG: DatabaseConfig = {
  databasePath: `${homedir()}/.knowledge-capture/notes.db`,
  timeout: 5000,
  retries: 3
};

export class DatabaseConnectionError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly recoverable: boolean = false,
    public readonly retryCount?: number
  ) {
    super(
      code === 'SQLITE_MODULE_NOT_FOUND' && !message.includes('npm install')
        ? `${message}. Run: npm install better-sqlite3`
        : message
    );
    this.name = 'DatabaseConnectionError';
  }
}

// Use a union type to avoid the namespace issue
type BetterSqlite3Database = DatabaseType.Database;

let dbInstance: BetterSqlite3Database | null = null;
let configInstance: DatabaseConfig = DEFAULT_CONFIG;

/**
 * Initialize database configuration
 */
export function initializeConfig(config?: Partial<DatabaseConfig>): DatabaseConfig {
  configInstance = { ...DEFAULT_CONFIG, ...config };
  return configInstance;
}

/**
 * Get the current database configuration
 */
export function getConfig(): DatabaseConfig {
  return configInstance;
}

/**
 * Load the better-sqlite3 module dynamically
 */
async function loadDatabase(): Promise<typeof DatabaseType> {
  try {
    const { default: Database } = await import('better-sqlite3');
    return Database;
  } catch (error) {
    throw new DatabaseConnectionError(
      'SQLite dependency not found. Run: npm install better-sqlite3',
      'SQLITE_MODULE_NOT_FOUND',
      false
    );
  }
}

/**
 * Ensure the database directory exists
 */
function ensureDirectoryExists(dbPath: string): void {
  const dir = dirname(dbPath);
  if (!existsSync(dir)) {
    try {
      mkdirSync(dir, { recursive: true });
    } catch (error) {
      throw new DatabaseConnectionError(
        `Failed to create database directory: ${dir}. Error: ${(error as Error).message}`,
        'SQLITE_DIR_CREATE_FAILED',
        false
      );
    }
  }
}

/**
 * Check if SQLite has FTS5 support enabled
 */
function checkFts5Support(db: BetterSqlite3Database): boolean {
  try {
    // FTS5 extension is available if we can create a virtual table
    db.prepare("CREATE VIRTUAL TABLE IF NOT EXISTS _fts5_test USING fts5(test)").run();
    db.prepare("DROP TABLE IF EXISTS _fts5_test").run();
    return true;
  } catch {
    return false;
  }
}

/**
 * Create a new database connection with retries
 */
export async function createConnection(
  config: DatabaseConfig = configInstance,
  attempt: number = 0
): Promise<BetterSqlite3Database> {
  const Database = await loadDatabase();
  ensureDirectoryExists(config.databasePath);

  try {
    const db = new Database(config.databasePath, {
      timeout: config.timeout,
      verbose: process.env.DEBUG ? console.log : undefined
    });

    // Enable WAL mode for better concurrency
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');

    // Verify FTS5 support
    if (!checkFts5Support(db)) {
      db.close();
      throw new DatabaseConnectionError(
        'FTS5 extension is not available in this SQLite build. FTS5 is required for full-text search.',
        'SQLITE_FTS5_NOT_AVAILABLE',
        false
      );
    }

    return db;
  } catch (error) {
    // Handle file locked errors with retry
    if (error instanceof Error && error.message.includes('database is locked')) {
      if (attempt < config.retries) {
        const delay = Math.pow(2, attempt) * 100;
        await new Promise(resolve => setTimeout(resolve, delay));
        return createConnection(config, attempt + 1);
      }
      throw new DatabaseConnectionError(
        `Database file is locked after ${config.retries} retries. Another process may be using the database.`,
        'SQLITE_BUSY',
        false,
        attempt
      );
    }

    if (error instanceof DatabaseConnectionError) {
      throw error;
    }
    
    throw new DatabaseConnectionError(
      `Failed to open database: ${(error as Error).message}`,
      'SQLITE_OPEN_FAILED',
      false
    );
  }
}

/**
 * Initialize the database connection (singleton)
 */
export async function initializeConnection(config?: Partial<DatabaseConfig>): Promise<BetterSqlite3Database> {
  if (dbInstance) {
    return dbInstance;
  }

  initializeConfig(config);
  dbInstance = await createConnection(getConfig());
  return dbInstance;
}

/**
 * Get the current database instance
 */
export function getConnection(): BetterSqlite3Database {
  if (!dbInstance) {
    const config = getConfig();
    throw new DatabaseConnectionError(
      `Database not initialized. Call initializeConnection() first. Configured path: ${config.databasePath}`,
      'SQLITE_NOT_INITIALIZED',
      true
    );
  }
  return dbInstance;
}

/**
 * Close the database connection and reset singleton
 */
export function closeConnection(): void {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch (error) {
      console.error('Error closing database:', error);
    }
    dbInstance = null;
  }
}

/**
 * Check if database is connected and healthy
 */
export function isConnected(): boolean {
  try {
    if (!dbInstance) return false;
    dbInstance.prepare('SELECT 1').get();
    return true;
  } catch {
    return false;
  }
}
