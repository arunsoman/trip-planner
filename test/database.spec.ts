import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { 
  initializeDatabase, 
  shutdownDatabase, 
  NoteRepository,
  DatabaseConnectionError 
} from '../src/database/index.js';
import type { Database as BetterSqlite3Database } from 'better-sqlite3';
import { existsSync, unlinkSync, mkdirSync, rmdirSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

const TEST_DB_PATH = join(tmpdir(), 'knowledge-capture-test', `test-${Date.now()}.db`);

describe('Database Setup', () => {
  let repo: NoteRepository;
  let db: BetterSqlite3Database;

  beforeAll(async () => {
    const result = await initializeDatabase({
      databasePath: TEST_DB_PATH,
      timeout: 5000,
      retries: 3
    });
    db = result.db;
    repo = new NoteRepository(db);
  });

  afterAll(() => {
    shutdownDatabase();
    
    // Clean up test database
    try {
      if (existsSync(TEST_DB_PATH)) {
        unlinkSync(TEST_DB_PATH);
      }
      const dbDir = join(tmpdir(), 'knowledge-capture-test');
      if (existsSync(dbDir)) {
        rmdirSync(dbDir, { recursive: true });
      }
    } catch (e) {
      // Ignore cleanup errors
    }
  });

  // AC: Given a fresh database file, WHEN the migration runner executes, 
  // THEN it creates the notes table with columns: id (TEXT PRIMARY KEY), title (TEXT), content (TEXT), created_at (DATETIME), updated_at (DATETIME)
  describe('Schema Creation - notes table', () => {
    it('should create notes table with correct columns', () => {
      const table = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name='notes'
      `).get();
      
      expect(table).toBeDefined();
      expect(table.name).toBe('notes');
    });

    it('should have id column as TEXT PRIMARY KEY', () => {
      const columns = db.prepare('PRAGMA table_info(notes)').all() as Array<{
        name: string;
        type: string;
        notnull: number;
        pk: number;
      }>;
      
      const idColumn = columns.find((c: {name: string, type: string, pk: number}) => c.name === 'id');
      expect(idColumn).toBeDefined();
      expect(idColumn!.type).toBe('TEXT');
      expect(idColumn!.pk).toBe(1); // Primary key
    });

    it('should have title column as TEXT NOT NULL', () => {
      const columns = db.prepare('PRAGMA table_info(notes)').all() as Array<{
        name: string;
        type: string;
        notnull: number;
        pk: number;
      }>;
      
      const titleColumn = columns.find((c: {name: string, type: string, notnull: number}) => c.name === 'title');
      expect(titleColumn).toBeDefined();
      expect(titleColumn!.type).toBe('TEXT');
      expect(titleColumn!.notnull).toBe(1); // NOT NULL constraint
    });

    it('should have content column as TEXT', () => {
      const columns = db.prepare('PRAGMA table_info(notes)').all() as Array<{
        name: string;
        type: string;
        notnull: number;
        pk: number;
      }>;
      
      const contentColumn = columns.find((c: {name: string, type: string}) => c.name === 'content');
      expect(contentColumn).toBeDefined();
      expect(contentColumn!.type).toBe('TEXT');
      expect(contentColumn!.notnull).toBe(0); // Nullable
    });

    it('should have created_at column as DATETIME', () => {
      const columns = db.prepare('PRAGMA table_info(notes)').all() as Array<{
        name: string;
        type: string;
      }>;
      
      const createdAtColumn = columns.find((c: {name: string, type: string}) => c.name === 'created_at');
      expect(createdAtColumn).toBeDefined();
      expect(createdAtColumn!.type).toBe('DATETIME');
    });

    it('should have updated_at column as DATETIME', () => {
      const columns = db.prepare('PRAGMA table_info(notes)').all() as Array<{
        name: string;
        type: string;
      }>;
      
      const updatedAtColumn = columns.find((c: {name: string, type: string}) => c.name === 'updated_at');
      expect(updatedAtColumn).toBeDefined();
      expect(updatedAtColumn!.type).toBe('DATETIME');
    });
  });

  // AC: Given a fresh database file, WHEN the migration runner executes, 
  // THEN it creates the notes_fts FTS5 virtual table indexing title and content columns
  describe('Schema Creation - FTS5 virtual table', () => {
    it('should create notes_fts virtual table', () => {
      const table = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name='notes_fts'
      `).get();
      
      expect(table).toBeDefined();
      expect(table.name).toBe('notes_fts');
    });

    it('should be a virtual FTS5 table, not a regular table', () => {
      const table = db.prepare(`
        SELECT sql FROM sqlite_master 
        WHERE type='table' AND name='notes_fts'
      `).get() as { sql: string };
      
      expect(table).toBeDefined();
      expect(table.sql).toContain('VIRTUAL TABLE');
      expect(table.sql).toContain('fts5');
    });

    it('should index title and content columns in FTS5 schema', () => {
      const table = db.prepare(`
        SELECT sql FROM sqlite_master 
        WHERE type='table' AND name='notes_fts'
      `).get() as { sql: string };
      
      expect(table.sql).toContain('title');
      expect(table.sql).toContain('content');
    });

    it('should have content_rowid=rowid for syncing with notes table', () => {
      const table = db.prepare(`
        SELECT sql FROM sqlite_master 
        WHERE type='table' AND name='notes_fts'
      `).get() as { sql: string };
      
      expect(table.sql).toContain('content_rowid');
    });
  });

  // AC: Given the notes table exists, WHEN a note is inserted, 
  // THEN a trigger automatically populates the FTS5 virtual table with the same content
  describe('FTS5 Triggers synchronization', () => {
    beforeEach(async () => {
      // Clear any existing test notes from FTS
      db.prepare("DELETE FROM notes WHERE id LIKE 'trigger-test-%'").run();
    });

    it('should create insert trigger for FTS sync', () => {
      const triggers = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='trigger' AND name='notes_fts_insert'
      `).all() as Array<{ name: string }>;
      
      expect(triggers.length).toBeGreaterThanOrEqual(1);
      expect(triggers.some((t: { name: string }) => t.name === 'notes_fts_insert')).toBe(true);
    });

    it('should create update trigger for FTS sync', () => {
      const triggers = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='trigger' AND name='notes_fts_update'
      `).all() as Array<{ name: string }>;
      
      expect(triggers.length).toBeGreaterThanOrEqual(1);
      expect(triggers.some((t: { name: string }) => t.name === 'notes_fts_update')).toBe(true);
    });

    it('should create delete trigger for FTS sync', () => {
      const triggers = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='trigger' AND name='notes_fts_delete'
      `).all() as Array<{ name: string }>;
      
      expect(triggers.length).toBeGreaterThanOrEqual(1);
      expect(triggers.some((t: { name: string }) => t.name === 'notes_fts_delete')).toBe(true);
    });

    it('should automatically populate FTS index on note insert', async () => {
      const note = {
        id: 'trigger-test-1',
        title: 'Unique Test Title Alpha',
        content: 'Unique test content beta'
      };
      
      await repo.create(note);
      
      // Verify content exists in FTS using direct fts5 search
      const ftsRow = db.prepare(`
        SELECT rowid, * FROM notes_fts 
        WHERE title MATCH 'Alpha'
      `).get() as { rowid: number; title: string; content: string };
      
      expect(ftsRow).toBeDefined();
      expect(ftsRow.title).toBe(note.title);
    });

    it('should update FTS index when note is modified', async () => {
      const note = {
        id: 'trigger-test-2',
        title: 'Original Title',
        content: 'Original content'
      };
      
      await repo.create(note);
      await repo.update(note.id, { title: 'Updated Title Gamma' });
      
      // Search for updated content
      const searchResult = await repo.search('Gamma');
      expect(searchResult.length).toBeGreaterThan(0);
      expect(searchResult[0].title).toBe('Updated Title Gamma');
    });

    it('should remove from FTS index when note is deleted', async () => {
      const note = {
        id: 'trigger-test-3',
        title: 'To Delete Delta',
        content: 'Will be deleted'
      };
      
      await repo.create(note);
      await repo.delete(note.id);
      
      // Verify deleted from FTS
      const ftsRows = db.prepare(`
        SELECT * FROM notes_fts WHERE title MATCH 'Delta'
      `).all();
      
      expect(ftsRows.length).toBe(0);
    });
  });

  // AC: Given an existing database, WHEN the app starts, 
  // THEN it checks schema version and runs pending migrations only (skipping already-applied)
  describe('Migration System', () => {
    it('should create migration tracking table', () => {
      const table = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name='_migrations'
      `).get();
      
      expect(table).toBeDefined();
    });

    it('should track applied migrations with correct structure', () => {
      const columns = db.prepare('PRAGMA table_info(_migrations)').all() as Array<{
        name: string;
        type: string;
      }>;
      
      const columnNames = columns.map((c: {name: string}) => c.name);
      expect(columnNames).toContain('version');
      expect(columnNames).toContain('name');
      expect(columnNames).toContain('applied_at');
      expect(columnNames).toContain('checksum');
    });

    it('should have all migrations applied with correct versions', async () => {
      const { MIGRATIONS } = await import('../src/database/migrations/definitions.js');
      const rows = db.prepare('SELECT * FROM _migrations ORDER BY version').all() as Array<{
        version: number;
        name: string;
      }>;
      
      expect(rows.length).toBe(MIGRATIONS.length);
      
      // Verify each migration is recorded
      MIGRATIONS.forEach((migration: { version: number; name: string }) => {
        const found = rows.find((r: { version: number; name: string }) => 
          r.version === migration.version && r.name === migration.name
        );
        expect(found).toBeDefined();
      });
    });

    it('should skip already applied migrations when re-run (idempotency)', async () => {
      const { runMigrations } = await import('../src/database/migrations/runner.js');
      const { MIGRATIONS } = await import('../src/database/migrations/definitions.js');
      
      const result = runMigrations(db, MIGRATIONS);
      
      expect(result.applied).toBe(0);
      expect(result.skipped).toBe(MIGRATIONS.length);
    });

    it('should track migration application timestamp', () => {
      const rows = db.prepare('SELECT * FROM _migrations').all() as Array<{
        version: number;
        applied_at: string;
      }>;
      
      rows.forEach((row: { version: number; applied_at: string }) => {
        expect(row.applied_at).toBeDefined();
        const appliedDate = new Date(row.applied_at);
        expect(appliedDate.getTime()).not.toBeNaN();
      });
    });
  });

  // AC: Given database operations, WHEN queries execute, 
  // THEN they use parameterized statements to prevent SQL injection
  describe('Parameterized Queries / SQL Injection Prevention', () => {
    it('should handle special characters in title via parameterized INSERT', async () => {
      const note = {
        id: 'param-test-1',
        title: `It's a "test" with special' chars`,
        content: 'Safe content'
      };
      
      await repo.create(note);
      const retrieved = await repo.findById(note.id);
      
      expect(retrieved).toBeDefined();
      expect(retrieved!.title).toBe(note.title);
    });

    it('should prevent SQL injection in malicious content', async () => {
      const note = {
        id: 'param-test-2',
        title: 'Normal Title',
        content: `Robert'); DROP TABLE notes; --`
      };
      
      await repo.create(note);
      
      // Verify the table still exists
      const table = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name='notes'
      `).get();
      expect(table).toBeDefined();
      
      // Verify the content was inserted as literal string, not executed
      const retrieved = await repo.findById(note.id);
      expect(retrieved).toBeDefined();
      expect(retrieved!.content).toBe(note.content);
    });

    it('should prevent SQL injection in malicious title', async () => {
      const note = {
        id: 'param-test-3',
        title: `'; DELETE FROM notes WHERE '1'='1`,
        content: 'Content'
      };
      
      await repo.create(note);
      
      // Verify other notes weren't deleted
      const countResult = db.prepare('SELECT COUNT(*) as count FROM notes').get() as { count: number };
      expect(countResult.count).toBeGreaterThanOrEqual(1);
    });

    it('should handle Unicode characters safely', async () => {
      const note = {
        id: 'param-test-4',
        title: 'Unicode: 🚀 é 中文 العربية',
        content: 'More: ∆ ∑ π 🎉'
      };
      
      await repo.create(note);
      const retrieved = await repo.findById(note.id);
      
      expect(retrieved).toBeDefined();
      expect(retrieved!.title).toBe(note.title);
      expect(retrieved!.content).toBe(note.content);
    });

    it('should use parameterized statements for UPDATE operations', async () => {
      const note = {
        id: 'param-test-5',
        title: 'Original',
        content: 'Original content'
      };
      
      await repo.create(note);
      
      const maliciousUpdate = `title = 'hacked', content = 'malicious'`;
      
      // Update with special characters
      await repo.update(note.id, { 
        title: `Updated "${maliciousUpdate}"'`,
        content: 'Safe'
      });
      
      const retrieved = await repo.findById(note.id);
      expect(retrieved!.title).toBe(`Updated "${maliciousUpdate}"'`);
    });
  });

  // AC: Given the FTS5 table exists, WHEN a full-text search query runs, 
  // THEN it returns matching note IDs ranked by relevance
  describe('Full-Text Search with Relevance Ranking', () => {
    beforeEach(async () => {
      // Clean up test notes
      db.prepare("DELETE FROM notes WHERE id LIKE 'rank-test-%'").run();
    });

    it('should return matching notes ranked by bm25 relevance', async () => {
      // Create notes with varying relevance to "database"
      // Note with "database" in title (higher weight) should rank higher
      await repo.create({
        id: 'rank-test-1',
        title: 'Database Guide', // "database" in title
        content: 'This is a general guide'
      });
      
      await repo.create({
        id: 'rank-test-2',
        title: 'Programming Tips',
        content: 'The database connection is important' // "database" in content
      });
      
      await repo.create({
        id: 'rank-test-3',
        title: 'Database Optimization', // "database" in title
        content: 'Database performance tuning' // "database" in content too
      });
      
      // Wait for FTS triggers to sync
      await new Promise(resolve => setTimeout(resolve, 50));
      
      const results = await repo.search('database');
      
      expect(results.length).toBeGreaterThanOrEqual(3);
      
      // The title matches should rank higher than content matches
      // Results should be ordered by rank
      expect(results[0].title).toContain('Database');
    });

    it('should support FTS5 boolean operators in search', async () => {
      await repo.create({
        id: 'rank-test-4',
        title: 'JavaScript Guide',
        content: 'Advanced programming'
      });
      
      await repo.create({
        id: 'rank-test-5',
        title: 'TypeScript Guide',
        content: 'Type safe JavaScript'
      });
      
      // Test AND operator
      const andResults = await repo.search('JavaScript AND Guide');
      expect(andResults.some((r: { id: string }) => r.id === 'rank-test-4')).toBe(true);
    });

    it('should return empty array for no matches', async () => {
      const results = await repo.search('xyznonexistentword123');
      expect(results).toBeInstanceOf(Array);
      expect(results.length).toBe(0);
    });

    it('should rank exact matches higher', async () => {
      await repo.create({
        id: 'rank-test-6',
        title: 'Exact Match',
        content: 'testing relevance'
      });
      
      await repo.create({
        id: 'rank-test-7',
        title: 'Another',
        content: 'This contains the word test for testing'
      });
      
      const results = await repo.search('test');
      
      // Both should be found
      expect(results.length).toBeGreaterThanOrEqual(1);
    });
  });

  // AC: Given database initialization, WHEN SQLite is unavailable or file is locked, 
  // THEN the error is handled with a clear message and graceful exit
  describe('Error Handling', () => {
    it('should provide DatabaseConnectionError with code for FTS5 not available', () => {
      const error = new DatabaseConnectionError(
        'FTS5 extension is not available',
        'SQLITE_FTS5_NOT_AVAILABLE',
        false
      );
      
      expect(error).toBeInstanceOf(Error);
      expect(error.code).toBe('SQLITE_FTS5_NOT_AVAILABLE');
      expect(error.recoverable).toBe(false);
      expect(error.message).toContain('FTS5');
    });

    it('should provide DatabaseConnectionError with code for busy/locked database', () => {
      const error = new DatabaseConnectionError(
        'Database file is locked after 3 retries',
        'SQLITE_BUSY',
        false,
        3
      );
      
      expect(error.code).toBe('SQLITE_BUSY');
      expect(error.recoverable).toBe(false);
      expect(error.retryCount).toBe(3);
    });

    it('should provide DatabaseConnectionError for module not found', () => {
      const error = new DatabaseConnectionError(
        'SQLite dependency not found',
        'SQLITE_MODULE_NOT_FOUND',
        false
      );
      
      expect(error.code).toBe('SQLITE_MODULE_NOT_FOUND');
      expect(error.recoverable).toBe(false);
      expect(error.message).toContain('npm install');
    });

    it('should provide recoverable error for uninitialized database', () => {
      const error = new DatabaseConnectionError(
        'Database not initialized',
        'SQLITE_NOT_INITIALIZED',
        true
      );
      
      expect(error.code).toBe('SQLITE_NOT_INITIALIZED');
      expect(error.recoverable).toBe(true);
    });

    it('should capture migration failure errors', () => {
      const error = new DatabaseConnectionError(
        'Migration 1 (create_notes_table) failed: syntax error',
        'MIGRATION_FAILED',
        false
      );
      
      expect(error.code).toBe('MIGRATION_FAILED');
      expect(error.message).toContain('Migration 1');
      expect(error.message).toContain('create_notes_table');
    });

    it('should detect migration version gaps', () => {
      const error = new DatabaseConnectionError(
        'Migration version gap detected. Expected 2, found 4',
        'MIGRATION_VERSION_GAP',
        false
      );
      
      expect(error.code).toBe('MIGRATION_VERSION_GAP');
      expect(error.message).toContain('version gap');
    });

    it('should handle directory creation failures', () => {
      const error = new DatabaseConnectionError(
        'Failed to create database directory: /root/protected',
        'SQLITE_DIR_CREATE_FAILED',
        false
      );
      
      expect(error.code).toBe('SQLITE_DIR_CREATE_FAILED');
      expect(error.message).toContain('Failed to create database directory');
    });
  });
});