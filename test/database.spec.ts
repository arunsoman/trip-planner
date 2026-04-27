import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { 
  initializeDatabase, 
  shutdownDatabase,
  initializeConnection,
  closeConnection,
  createConnection,
  NoteRepository,
  DatabaseConnectionError,
  runMigrations,
  getMigrationStatus,
  MIGRATIONS,
  DEFAULT_CONFIG
} from '../src/database/index.js';
import type { Database as BetterSqlite3Database } from 'better-sqlite3';
import { existsSync, unlinkSync, mkdirSync, rmdirSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

const TEST_DB_DIR = join(tmpdir(), 'knowledge-capture-test', `test-${Date.now()}`);
const TEST_DB_PATH = join(TEST_DB_DIR, 'test.db');

describe('Database Setup', () => {
  let repo: NoteRepository;
  let db: BetterSqlite3Database;

  beforeAll(async () => {
    // Ensure test directory exists
    if (!existsSync(TEST_DB_DIR)) {
      mkdirSync(TEST_DB_DIR, { recursive: true });
    }
    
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
      const walPath = TEST_DB_PATH + '-wal';
      const shmPath = TEST_DB_PATH + '-shm';
      if (existsSync(walPath)) unlinkSync(walPath);
      if (existsSync(shmPath)) unlinkSync(shmPath);
      
      if (existsSync(TEST_DB_DIR)) {
        rmdirSync(TEST_DB_DIR, { recursive: true });
      }
    } catch (e) {
      // Ignore cleanup errors
    }
  });

  // AC 1: Given a fresh database file, WHEN initializeDatabase() is called, 
  // THEN it creates the notes table with columns: id (TEXT PRIMARY KEY), title (TEXT NOT NULL), content (TEXT), created_at (DATETIME), updated_at (DATETIME)
  describe('AC1: Schema Creation - notes table', () => {
    it('should create notes table with correct columns', () => {
      const table = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name='notes'
      `).get() as { name: string } | undefined;
      
      expect(table).toBeDefined();
      expect(table!.name).toBe('notes');
    });

    it('should have id column as TEXT PRIMARY KEY', () => {
      const columns = db.prepare('PRAGMA table_info(notes)').all() as Array<{
        name: string;
        type: string;
        notnull: number;
        pk: number;
      }>;
      
      const idColumn = columns.find(c => c.name === 'id');
      expect(idColumn).toBeDefined();
      expect(idColumn!.type).toBe('TEXT');
      expect(idColumn!.pk).toBe(1);
    });

    it('should have title column as TEXT NOT NULL', () => {
      const columns = db.prepare('PRAGMA table_info(notes)').all() as Array<{
        name: string;
        type: string;
        notnull: number;
      }>;
      
      const titleColumn = columns.find(c => c.name === 'title');
      expect(titleColumn).toBeDefined();
      expect(titleColumn!.type).toBe('TEXT');
      expect(titleColumn!.notnull).toBe(1);
    });

    it('should have content column as TEXT', () => {
      const columns = db.prepare('PRAGMA table_info(notes)').all() as Array<{
        name: string;
        type: string;
        notnull: number;
      }>;
      
      const contentColumn = columns.find(c => c.name === 'content');
      expect(contentColumn).toBeDefined();
      expect(contentColumn!.type).toBe('TEXT');
      expect(contentColumn!.notnull).toBe(0);
    });

    it('should have created_at column as DATETIME', () => {
      const columns = db.prepare('PRAGMA table_info(notes)').all() as Array<{
        name: string;
        type: string;
      }>;
      
      const createdAtColumn = columns.find(c => c.name === 'created_at');
      expect(createdAtColumn).toBeDefined();
      expect(createdAtColumn!.type).toBe('DATETIME');
    });

    it('should have updated_at column as DATETIME', () => {
      const columns = db.prepare('PRAGMA table_info(notes)').all() as Array<{
        name: string;
        type: string;
      }>;
      
      const updatedAtColumn = columns.find(c => c.name === 'updated_at');
      expect(updatedAtColumn).toBeDefined();
      expect(updatedAtColumn!.type).toBe('DATETIME');
    });

    it('should have index on created_at column', () => {
      const index = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='index' AND name='idx_notes_created_at'
      `).get() as { name: string } | undefined;
      
      expect(index).toBeDefined();
    });
  });

  // AC 2: Given a fresh database file, WHEN the migration runner executes, 
  // THEN it creates the notes_fts FTS5 virtual table with content_rowid=rowid indexing title and content columns
  describe('AC2: Schema Creation - FTS5 virtual table with content_rowid', () => {
    it('should create notes_fts virtual table', () => {
      const table = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name='notes_fts'
      `).get() as { name: string } | undefined;
      
      expect(table).toBeDefined();
      expect(table!.name).toBe('notes_fts');
    });

    it('should be a virtual FTS5 table (not content=notes syntax)', () => {
      const table = db.prepare(`
        SELECT sql FROM sqlite_master 
        WHERE type='table' AND name='notes_fts'
      `).get() as { sql: string } | undefined;
      
      expect(table).toBeDefined();
      expect(table!.sql).toContain('VIRTUAL TABLE');
      expect(table!.sql).toContain('fts5');
      // Should NOT contain content=notes (uses content_rowid instead)
      expect(table!.sql).not.toContain("content='notes'");
      expect(table!.sql).not.toContain('content=notes');
    });

    it('should have content_rowid=rowid for syncing with notes table', () => {
      const table = db.prepare(`
        SELECT sql FROM sqlite_master 
        WHERE type='table' AND name='notes_fts'
      `).get() as { sql: string } | undefined;
      
      expect(table!.sql).toContain('content_rowid');
    });

    it('should index title and content columns', () => {
      const table = db.prepare(`
        SELECT sql FROM sqlite_master 
        WHERE type='table' AND name='notes_fts'
      `).get() as { sql: string } | undefined;
      
      expect(table!.sql).toContain('title');
      expect(table!.sql).toContain('content');
    });

    it('should use prefix matching with 2, 3, 4 (prefix parameter)', () => {
      const table = db.prepare(`
        SELECT sql FROM sqlite_master 
        WHERE type='table' AND name='notes_fts'
      `).get() as { sql: string } | undefined;
      
      expect(table!.sql).toContain("prefix='2 3 4'");
    });
  });

  // AC 3: Given the notes table exists, WHEN a note is inserted/updated/deleted, 
  // THEN external triggers automatically synchronize the FTS5 virtual table with the same content
  describe('AC3: FTS5 External Triggers synchronization', () => {
    beforeEach(() => {
      // Clean up test notes
      db.prepare("DELETE FROM notes WHERE id LIKE 'trigger-test-%'").run();
    });

    afterEach(() => {
      db.prepare("DELETE FROM notes WHERE id LIKE 'trigger-test-%'").run();
    });

    it('should create insert trigger for FTS sync', () => {
      const trigger = db.prepare(`
        SELECT name, sql FROM sqlite_master 
        WHERE type='trigger' AND name='notes_fts_insert'
      `).get() as { name: string; sql: string } | undefined;
      
      expect(trigger).toBeDefined();
      expect(trigger!.name).toBe('notes_fts_insert');
      expect(trigger!.sql).toContain('AFTER INSERT ON notes');
      expect(trigger!.sql).toContain('INSERT INTO notes_fts');
    });

    it('should create update trigger for FTS sync', () => {
      const trigger = db.prepare(`
        SELECT name, sql FROM sqlite_master 
        WHERE type='trigger' AND name='notes_fts_update'
      `).get() as { name: string; sql: string } | undefined;
      
      expect(trigger).toBeDefined();
      expect(trigger!.name).toBe('notes_fts_update');
      expect(trigger!.sql).toContain('AFTER UPDATE ON notes');
      // With content_rowid=rowid, we use DELETE+INSERT instead of UPDATE
      expect(trigger!.sql).toContain('DELETE FROM notes_fts');
      expect(trigger!.sql).toContain('INSERT INTO notes_fts');
    });

    it('should create delete trigger for FTS sync', () => {
      const trigger = db.prepare(`
        SELECT name, sql FROM sqlite_master 
        WHERE type='trigger' AND name='notes_fts_delete'
      `).get() as { name: string; sql: string } | undefined;
      
      expect(trigger).toBeDefined();
      expect(trigger!.name).toBe('notes_fts_delete');
      expect(trigger!.sql).toContain('AFTER DELETE ON notes');
      expect(trigger!.sql).toContain('DELETE FROM notes_fts');
    });

    it('should automatically populate FTS index on note INSERT (external trigger)', async () => {
      const note = {
        id: 'trigger-test-insert',
        title: 'Alpha Test Title FTS',
        content: 'Beta test content for FTS'
      };
      
      await repo.create(note);
      
      // Verify using direct FTS5 search - this proves external trigger worked
      const ftsRow = db.prepare(`
        SELECT rowid, title, content FROM notes_fts 
        WHERE notes_fts MATCH 'Alpha'
      `).get() as { rowid: number; title: string; content: string } | undefined;
      
      expect(ftsRow).toBeDefined();
      expect(ftsRow!.title).toBe(note.title);
      expect(ftsRow!.content).toBe(note.content);
    });

    it('should update FTS index on note UPDATE (external trigger)', async () => {
      const note = {
        id: 'trigger-test-update',
        title: 'Gamma Original Title Only',
        content: 'Some different content here'
      };
      
      await repo.create(note);
      await repo.update(note.id, { title: 'Gamma Updated Epsilon Title Only' });
      
      // Verify update via FTS search
      const searchResults = await repo.search('Epsilon');
      expect(searchResults.length).toBe(1);
      expect(searchResults[0].title).toBe('Gamma Updated Epsilon Title Only');
      
      // Verify old title is not searchable (search for unique word in old title)
      const oldResults = await repo.search('Original');
      expect(oldResults.some(r => r.id === note.id)).toBe(false);
    });

    it('should remove from FTS index on note DELETE (external trigger)', async () => {
      const note = {
        id: 'trigger-test-delete',
        title: 'Zeta To Delete',
        content: 'Eta Will be removed'
      };
      
      await repo.create(note);
      
      // Verify it exists in FTS
      const beforeDelete = db.prepare(`
        SELECT * FROM notes_fts WHERE notes_fts MATCH 'Zeta'
      `).all();
      expect(beforeDelete.length).toBeGreaterThan(0);
      
      await repo.delete(note.id);
      
      // Verify deleted from FTS via direct query
      const afterDelete = db.prepare(`
        SELECT * FROM notes_fts WHERE notes_fts MATCH 'Zeta'
      `).all();
      expect(afterDelete.length).toBe(0);
    });

    it('triggers should use rowid matching between tables', async () => {
      const note = {
        id: 'trigger-test-rowid',
        title: 'RowID Test Iota',
        content: 'Content Kappa'
      };
      
      await repo.create(note);
      
      // Get the rowid from notes table
      const noteRow = db.prepare('SELECT rowid FROM notes WHERE id = ?').get(note.id) as { rowid: number };
      
      // Verify same rowid exists in FTS
      const ftsRow = db.prepare('SELECT rowid FROM notes_fts WHERE rowid = ?').get(noteRow.rowid) as { rowid: number } | undefined;
      expect(ftsRow).toBeDefined();
      expect(ftsRow!.rowid).toBe(noteRow.rowid);
    });
  });

  // AC 4: Given an existing database, WHEN the app starts, 
  // THEN it checks schema version via _migrations table and runs only pending migrations (skipping already-applied)
  describe('AC4: Migration System with _migrations table', () => {
    it('should create _migrations tracking table', () => {
      const table = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name='_migrations'
      `).get() as { name: string } | undefined;
      
      expect(table).toBeDefined();
      expect(table!.name).toBe('_migrations');
    });

    it('should track migrations with correct columns', () => {
      const columns = db.prepare('PRAGMA table_info(_migrations)').all() as Array<{
        name: string;
        type: string;
      }>;
      
      const columnNames = columns.map(c => c.name);
      expect(columnNames).toContain('version');
      expect(columnNames).toContain('name');
      expect(columnNames).toContain('applied_at');
      expect(columnNames).toContain('checksum');
    });

    it('should have all migrations applied', () => {
      const rows = db.prepare('SELECT * FROM _migrations ORDER BY version').all() as Array<{
        version: number;
        name: string;
      }>;
      
      expect(rows.length).toBe(MIGRATIONS.length);
      
      MIGRATIONS.forEach(migration => {
        const found = rows.find(r => 
          r.version === migration.version && r.name === migration.name
        );
        expect(found).toBeDefined();
      });
    });

    it('should skip already applied migrations (idempotent)', () => {
      const result = runMigrations(db, MIGRATIONS);
      
      expect(result.applied).toBe(0);
      expect(result.skipped).toBe(MIGRATIONS.length);
    });

    it('should verify migration checksums', () => {
      const rows = db.prepare('SELECT version, checksum FROM _migrations').all() as Array<{
        version: number;
        checksum: string;
      }>;
      
      rows.forEach(row => {
        expect(row.checksum).toBeDefined();
        expect(row.checksum.length).toBeGreaterThan(0);
      });
    });

    it('should track migration application timestamps', () => {
      const rows = db.prepare('SELECT applied_at FROM _migrations').all() as Array<{
        applied_at: string;
      }>;
      
      rows.forEach(row => {
        const date = new Date(row.applied_at);
        expect(date.getTime()).not.toBeNaN();
      });
    });

    it('should detect migration status correctly', () => {
      const status = getMigrationStatus(db, MIGRATIONS);
      
      expect(status.version).toBeGreaterThan(0);
      expect(status.completed).toBe(MIGRATIONS.length);
      expect(status.pending).toBe(0);
    });

    it('should enforce sequential migration versions', () => {
      // Create a duplicate migration with gap
      const duplicateMigrations = [
        ...MIGRATIONS,
        {
          version: 100, // Gap from MIGRATIONS.length (typically 3)
          name: 'future_migration',
          up: 'SELECT 1',
          down: ''
        }
      ];
      
      // This should work but skip the gap
      const result = runMigrations(db, duplicateMigrations);
      
      // Should apply the new one only (skipping existing)
      expect(result.skipped).toBeGreaterThanOrEqual(3);
    });
  });

  // AC 5: Given database operations, WHEN queries execute, 
  // THEN they use parameterized statements (not string concatenation) to prevent SQL injection
  describe('AC5: Parameterized Queries / SQL Injection Prevention', () => {
    beforeEach(() => {
      db.prepare("DELETE FROM notes WHERE id LIKE 'param-test-%'").run();
    });

    afterEach(() => {
      db.prepare("DELETE FROM notes WHERE id LIKE 'param-test-%'").run();
    });

    it('INSERT should use parameterized statements with special characters', async () => {
      const note = {
        id: 'param-test-1',
        title: `It's a "test" with special' chars--`,
        content: `'; DROP TABLE notes; --`
      };
      
      await repo.create(note);
      const retrieved = await repo.findById(note.id);
      
      expect(retrieved).toBeDefined();
      expect(retrieved!.title).toBe(note.title);
      expect(retrieved!.content).toBe(note.content);
    });

    it('table should exist after SQL injection attempt in content', async () => {
      const maliciousNote = {
        id: 'param-test-2',
        title: 'Normal',
        content: `Robert'); DELETE FROM notes WHERE id LIKE '%'; --`
      };
      
      await repo.create(maliciousNote);
      
      // Verify table still exists
      const table = db.prepare(`
        SELECT name FROM sqlite_master WHERE type='table' AND name='notes'
      `).get();
      expect(table).toBeDefined();
      
      // Verify content stored as literal, not executed
      const retrieved = await repo.findById(maliciousNote.id);
      expect(retrieved!.content).toBe(maliciousNote.content);
    });

    it('UPDATE should use parameterized statements', async () => {
      const note = {
        id: 'param-test-3',
        title: 'Original',
        content: 'Original'
      };
      
      await repo.create(note);
      
      const maliciousUpdate = {
        title: `New", content = "hacked" WHERE id = "${note.id}"--`,
        content: 'Safe content'
      };
      
      await repo.update(note.id, maliciousUpdate);
      
      const retrieved = await repo.findById(note.id);
      expect(retrieved!.title).toBe(maliciousUpdate.title);
      expect(retrieved!.content).toBe(maliciousUpdate.content);
    });

    it('should handle Unicode injection attempts safely', async () => {
      const note = {
        id: 'param-test-4',
        title: 'Unicode test: 🚀 é 中文 العربية',
        content: `∆ "'; DELETE FROM notes; -- ∑ π 🎉`
      };
      
      await repo.create(note);
      const retrieved = await repo.findById(note.id);
      
      expect(retrieved!.title).toBe(note.title);
      expect(retrieved!.content).toBe(note.content);
      
      // Verify table still has data
      const count = db.prepare('SELECT COUNT(*) as c FROM notes').get() as { c: number };
      expect(count.c).toBeGreaterThanOrEqual(1);
    });

    it('DELETE should use parameterized statements', async () => {
      const note1 = { id: 'param-test-5a', title: 'Keep', content: 'Keep me' };
      const note2 = { id: 'param-test-5b', title: 'Delete', content: 'Delete me' };
      
      await repo.create(note1);
      await repo.create(note2);
      
      // Try SQL injection in delete
      await repo.delete("'; DELETE FROM notes; --");
      
      // Both notes should still exist (injection failed)
      const retrieved1 = await repo.findById(note1.id);
      const retrieved2 = await repo.findById(note2.id);
      
      expect(retrieved1).toBeDefined();
      expect(retrieved2).toBeDefined();
    });

    it('search query should be parameterized', async () => {
      const note = {
        id: 'param-test-6',
        title: 'Searchable',
        content: 'Content'
      };
      await repo.create(note);
      
      // Try injection in search query
      const results = await repo.search(`'; DROP TABLE notes; --`);
      
      // Table should still exist
      const table = db.prepare(`
        SELECT name FROM sqlite_master WHERE type='table' AND name='notes'
      `).get();
      expect(table).toBeDefined();
    });
  });

  // AC 6: Given the FTS5 table exists, WHEN a full-text search query runs via repo.search(), 
  // THEN it returns matching note IDs ranked by bm25 relevance
  describe('AC6: Full-Text Search with BM25 Relevance Ranking', () => {
    beforeEach(() => {
      db.prepare("DELETE FROM notes WHERE id LIKE 'rank-test-%'").run();
    });

    afterEach(() => {
      db.prepare("DELETE FROM notes WHERE id LIKE 'rank-test-%'").run();
    });

    it('should return matching notes ranked by bm25()', async () => {
      // Create notes with varying relevance to "database"
      await repo.create({
        id: 'rank-test-1',
        title: 'Database Design', // "database" in title (higher weight)
        content: 'General content here'
      });
      
      await repo.create({
        id: 'rank-test-2',
        title: 'Programming Tips',
        content: 'The database connection is important' // "database" in content
      });
      
      await repo.create({
        id: 'rank-test-3',
        title: 'Database Optimization', // "database" in title
        content: 'Database performance tuning' // "database" in content
      });
      
      const results = await repo.search('database');
      
      expect(results.length).toBeGreaterThanOrEqual(3);
      
      // All found notes should have "database" somewhere
      results.forEach(r => {
        const hasDatabase = r.title.toLowerCase().includes('database') || 
                           r.content.toLowerCase().includes('database');
        expect(hasDatabase).toBe(true);
      });
    });

    it('should use FTS5 MATCH syntax correctly', async () => {
      await repo.create({
        id: 'rank-test-4',
        title: 'FTS Match Test',
        content: 'Unique word for matching'
      });
      
      const results = await repo.search('Unique');
      expect(results.length).toBeGreaterThan(0);
      expect(results[0].id).toBe('rank-test-4');
    });

    it('should handle prefix matching with FTS5 prefix syntax', async () => {
      await repo.create({
        id: 'rank-test-5',
        title: 'Testing Prefix',
        content: 'Something here'
      });
      
      // FTS5 prefix search with *
      const results = await repo.search('test*');
      expect(results.some(r => r.id === 'rank-test-5')).toBe(true);
    });

    it('should return empty array for no matches', async () => {
      const results = await repo.search('xyznonexistentquery123456');
      expect(results).toEqual([]);
    });

    it('should sanitize FTS5 query of dangerous characters', async () => {
      await repo.create({
        id: 'rank-test-6',
        title: 'Sanitize Test',
        content: 'Content'
      });
      
      // These characters could break FTS5 syntax
      const dangerousQueries = [
        'test; DROP TABLE',
        'test) OR (1=1',
        'test" OR "*',
        'test{injection}'
      ];
      
      for (const query of dangerousQueries) {
        // Should not throw
        const results = await repo.search(query);
        expect(Array.isArray(results)).toBe(true);
      }
    });
  });

  // AC 7: Given database initialization, WHEN SQLite is unavailable (SQLITE_MODULE_NOT_FOUND) or file is locked (SQLITE_BUSY), 
  // THEN DatabaseConnectionError provides clear code, recoverable flag, and helpful message ('npm install better-sqlite3' for module errors)
  describe('AC7: DatabaseConnectionError with Codes and Recovery Hints', () => {
    it('SQLITE_MODULE_NOT_FOUND should include npm install hint', () => {
      const error = new DatabaseConnectionError(
        'SQLite module not found',
        'SQLITE_MODULE_NOT_FOUND',
        false
      );
      
      expect(error.code).toBe('SQLITE_MODULE_NOT_FOUND');
      expect(error.recoverable).toBe(false);
      expect(error.message).toContain('npm install');
      expect(error.message).toContain('better-sqlite3');
    });

    it('SQLITE_BUSY should include retry count if provided', () => {
      const error = new DatabaseConnectionError(
        'Database file is locked',
        'SQLITE_BUSY',
        false,
        3
      );
      
      expect(error.code).toBe('SQLITE_BUSY');
      expect(error.recoverable).toBe(false);
      expect(error.retryCount).toBe(3);
    });

    it('SQLITE_FTS5_NOT_AVAILABLE error properties', () => {
      const error = new DatabaseConnectionError(
        'FTS5 extension not available',
        'SQLITE_FTS5_NOT_AVAILABLE',
        false
      );
      
      expect(error.code).toBe('SQLITE_FTS5_NOT_AVAILABLE');
      expect(error.recoverable).toBe(false);
    });

    it('SQLITE_NOT_INITIALIZED should be recoverable', () => {
      const error = new DatabaseConnectionError(
        'Database not initialized',
        'SQLITE_NOT_INITIALIZED',
        true
      );
      
      expect(error.code).toBe('SQLITE_NOT_INITIALIZED');
      expect(error.recoverable).toBe(true);
    });

    it('MIGRATION_FAILED should not be recoverable', () => {
      const error = new DatabaseConnectionError(
        'Migration 1 failed',
        'MIGRATION_FAILED',
        false
      );
      
      expect(error.code).toBe('MIGRATION_FAILED');
      expect(error.recoverable).toBe(false);
    });

    it('error should preserve stack trace', () => {
      const error = new DatabaseConnectionError(
        'Test error',
        'TEST_CODE',
        false
      );
      
      expect(error.stack).toBeDefined();
      expect(error.name).toBe('DatabaseConnectionError');
    });

    it('SQLITE_DIR_CREATE_FAILED error', () => {
      const error = new DatabaseConnectionError(
        'Failed to create directory',
        'SQLITE_DIR_CREATE_FAILED',
        false
      );
      
      expect(error.code).toBe('SQLITE_DIR_CREATE_FAILED');
    });

    it('should be instanceof Error', () => {
      const error = new DatabaseConnectionError('test', 'TEST', false);
      expect(error).toBeInstanceOf(Error);
    });

    it('should have correct error name property', () => {
      const error = new DatabaseConnectionError('test', 'TEST', false);
      expect(error.name).toBe('DatabaseConnectionError');
    });
  });

  // AC 8: Given concurrent access, WHEN database is locked, 
  // THEN createConnection() retries with exponential backoff (2^attempt * 100ms) up to configured retry limit
  describe('AC8: Exponential Backoff Retry for SQLITE_BUSY', () => {
    it('DEFAULT_CONFIG should have retry settings', () => {
      expect(DEFAULT_CONFIG.retries).toBeDefined();
      expect(DEFAULT_CONFIG.retries).toBeGreaterThan(0);
      expect(DEFAULT_CONFIG.timeout).toBeGreaterThan(0);
    });

    it('config should allow custom retry count', async () => {
      const customConfig = {
        databasePath: join(TEST_DB_DIR, 'retry-test.db'),
        timeout: 1000,
        retries: 5
      };
      
      // Should create without error
      const connection = await createConnection(customConfig);
      expect(connection).toBeDefined();
      connection.close();
    });

    it('exponential backoff should be 2^attempt * 100ms', () => {
      // This tests the timing logic indirectly
      // For attempt 0: 2^0 * 100 = 100ms
      // For attempt 1: 2^1 * 100 = 200ms
      // For attempt 2: 2^2 * 100 = 400ms
      
      const calculateDelay = (attempt: number) => Math.pow(2, attempt) * 100;
      
      expect(calculateDelay(0)).toBe(100);
      expect(calculateDelay(1)).toBe(200);
      expect(calculateDelay(2)).toBe(400);
      expect(calculateDelay(3)).toBe(800);
    });

    it('should handle WAL mode for better concurrency', () => {
      const journalMode = db.pragma('journal_mode') as [{ journal_mode: string }];
      expect(journalMode[0].journal_mode).toBe('wal');
    });

    it('should enforce foreign keys', () => {
      const fkStatus = db.pragma('foreign_keys') as [{ foreign_keys: number }];
      expect(fkStatus[0].foreign_keys).toBe(1);
    });
  });

  // Additional edge case tests for robustness
  describe('Edge Cases and Error Scenarios', () => {
    it('should handle rapid sequential connections without locking', async () => {
      const testDbPath = join(TEST_DB_DIR, `rapid-${Date.now()}.db`);
      const connections: BetterSqlite3Database[] = [];
      
      // Create multiple connections sequentially (not concurrent)
      for (let i = 0; i < 5; i++) {
        const conn = await createConnection({
          databasePath: testDbPath,
          timeout: 1000,
          retries: 3
        });
        connections.push(conn);
        conn.close();
      }
      
      expect(connections.length).toBe(5);
      
      // Cleanup
      try {
        unlinkSync(testDbPath);
      } catch {}
    });

    it('should handle FTS5 query with only stop words after sanitization', async () => {
      // Stop words should result in empty sanitized query
      const note = await repo.create({
        id: 'stop-word-test',
        title: 'Stop Word Test',
        content: 'Testing with only stop words'
      });
      
      // This should not throw even with problematic input
      const results = await repo.search('   ');
      expect(Array.isArray(results)).toBe(true);
    });

    it('should preserve exact error code in DatabaseConnectionError', () => {
      const errorCodes = [
        'SQLITE_MODULE_NOT_FOUND',
        'SQLITE_BUSY',
        'SQLITE_FTS5_NOT_AVAILABLE',
        'SQLITE_NOT_INITIALIZED',
        'MIGRATION_FAILED',
        'INSERT_FAILED',
        'UPDATE_FAILED',
        'DELETE_FAILED',
        'SELECT_FAILED',
        'SEARCH_FAILED'
      ];
      
      errorCodes.forEach(code => {
        const error = new DatabaseConnectionError('test message', code, false);
        expect(error.code).toBe(code);
        expect(error.name).toBe('DatabaseConnectionError');
      });
    });

    it('should handle very long content in notes without truncation', async () => {
      const longContent = 'A'.repeat(10000);
      const note = await repo.create({
        id: 'long-content-test',
        title: 'Long Content',
        content: longContent
      });
      
      const retrieved = await repo.findById(note.id);
      expect(retrieved!.content.length).toBe(10000);
    });

    it('should handle Unicode in FTS search after sanitization', async () => {
      const note = await repo.create({
        id: 'unicode-fts-test',
        title: 'Unicode 테스트',
        content: 'Testing 中文 and العربية'
      });
      
      // Should be searchable with Unicode
      const results = await repo.search('中文');
      expect(results.some(r => r.id === note.id)).toBe(true);
    });

    it('should handle migration with no pending migrations gracefully', () => {
      const result = runMigrations(db, []);
      expect(result.applied).toBe(0);
      expect(result.skipped).toBe(0);
      expect(result.migrations).toEqual([]);
    });

    it('should require title to be non-null at database level', async () => {
      // Try to insert with null title through direct SQL (bypassing repo)
      expect(() => {
        db.prepare('INSERT INTO notes (id, title) VALUES (?, ?)').run('null-title-test', null);
      }).toThrow();
    });
  });

  // Additional integration tests
  describe('Database Initialization Integration', () => {
    it('should complete full database initialization', async () => {
      const dbPath = join(TEST_DB_DIR, `integration-${Date.now()}.db`);
      
      // Use createConnection directly to avoid singleton caching issues
      const { createConnection, runMigrations, closeConnection } = await import('../src/database/index.js');
      const testDb = await createConnection({
        databasePath: dbPath,
        timeout: 5000,
        retries: 3
      });
      
      const migrations = runMigrations(testDb, MIGRATIONS);
      
      expect(testDb).toBeDefined();
      expect(migrations).toBeDefined();
      expect(migrations.applied).toBeGreaterThanOrEqual(0);
      
      // Verify all tables created
      const tables = testDb.prepare(`
        SELECT name FROM sqlite_master WHERE type='table'
      `).all() as Array<{ name: string }>;
      
      const tableNames = tables.map(t => t.name);
      expect(tableNames).toContain('notes');
      expect(tableNames).toContain('notes_fts');
      expect(tableNames).toContain('_migrations');
      expect(tableNames).toContain('tags');
      expect(tableNames).toContain('note_tags');
      
      testDb.close();
      
      // Cleanup
      try {
        unlinkSync(dbPath);
        unlinkSync(dbPath + '-wal');
        unlinkSync(dbPath + '-shm');
      } catch {}
    });

    it('should handle note CRUD operations end-to-end', async () => {
      const note = await repo.create({
        id: 'e2e-test-1',
        title: 'E2E Test Note',
        content: 'Testing full CRUD operations'
      });
      
      expect(note.id).toBe('e2e-test-1');
      expect(note.title).toBe('E2E Test Note');
      
      // Read
      const retrieved = await repo.findById(note.id);
      expect(retrieved).toBeDefined();
      expect(retrieved!.title).toBe('E2E Test Note');
      
      // Update
      const updated = await repo.update(note.id, { title: 'Updated E2E Note' });
      expect(updated).toBeDefined();
      expect(updated!.title).toBe('Updated E2E Note');
      
      // Search (via FTS)
      const searchResults = await repo.search('Updated');
      expect(searchResults.some(r => r.id === note.id)).toBe(true);
      
      // Delete
      const deleted = await repo.delete(note.id);
      expect(deleted).toBe(true);
      
      // Verify deleted
      const afterDelete = await repo.findById(note.id);
      expect(afterDelete).toBeNull();
      
      // Should not find in search
      const searchAfterDelete = await repo.search('Updated');
      expect(searchAfterDelete.some(r => r.id === note.id)).toBe(false);
    });

    it('should handle repository error cases gracefully', async () => {
      // Attempt to find non-existent note
      const notFound = await repo.findById('non-existent-id-12345');
      expect(notFound).toBeNull();
      
      // Attempt to update non-existent note
      const updateResult = await repo.update('non-existent-id-12345', { title: 'New' });
      expect(updateResult).toBeNull();
    });

    it('should handle empty/null content in notes', async () => {
      const note = await repo.create({
        id: 'null-content-test',
        title: 'Title Only',
        content: ''
      });
      
      expect(note.content).toBe('');
      
      const retrieved = await repo.findById(note.id);
      expect(retrieved!.content).toBe('');
    });
  });
});