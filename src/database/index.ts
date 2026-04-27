export * from './connection.js';
export * from './repository.js';
export * from './migrations/runner.js';
export * from './migrations/definitions.js';

import type { Database as BetterSqlite3Database } from 'better-sqlite3';
import { initializeConnection, closeConnection, type DatabaseConfig } from './connection.js';
import { runMigrations, type MigrationResult } from './migrations/runner.js';
import { MIGRATIONS } from './migrations/definitions.js';
export { DatabaseConnectionError } from './connection.js';

export interface DatabaseInit {
  db: BetterSqlite3Database;
  migrations: MigrationResult;
}

/**
 * Initialize the database with all migrations
 */
export async function initializeDatabase(config?: Partial<DatabaseConfig>): Promise<DatabaseInit> {
  const db = await initializeConnection(config);
  const result = runMigrations(db, MIGRATIONS);
  
  return {
    db,
    migrations: result
  };
}

/**
 * Gracefully shutdown the database
 */
export function shutdownDatabase(): void {
  closeConnection();
}
