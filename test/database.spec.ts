import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { 
  initializeDatabase, 
  shutdownDatabase, 
  NoteRepository,
  DatabaseConnectionError 
} from '../src/database/index.js';
import { existsSync, unlinkSync, mkdirSync, rmdirSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

const TEST_DB_PATH = join(tmpdir(), 'knowledge-capture-test', `test-${Date.now()}.db`);

describe('Database Setup', () => {
  let repo: NoteRepository;
  let db: any;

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

  describe('Schema Creation', () => {
    it('should create notes table with correct columns', async () => {
      const table = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name='notes'
      `).get();
      
      expect(table).toBeDefined();
      expect(table.name).toBe('notes');
      
      // Verify columns
      const columns = db.prepare('PRAGMA table_info(notes)').all();
      const columnNames = columns.map((c: any) => c.name);
      
      expect(columnNames).toContain('id');
      expect(columnNames).toContain('title');
      expect(columnNames).toContain('content');
      expect(columnNames).toContain('created_at');
      expect(columnNames).toContain('updated_at');
    });

    it('should create FTS5 virtual table', async () => {
      const table = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name='notes_fts'
      `).get();
      
      expect(table).toBeDefined();
      expect(table.name).toBe('notes_fts');
    });

    it('should create migration tracking table', async () => {
      const table = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name='_migrations'
      `).get();
      
      expect(table).toBeDefined();
    });

    it('should have all migrations applied', async () => {
      const migrations = db.prepare('SELECT * FROM _migrations').all();
      expect(migrations.length).toBeGreaterThanOrEqual(3);
    });
  });

  describe('FTS5 Triggers', () => {
    it('should automatically populate FTS index on note insert', async () => {
      const note = {
        id: 'test-1',
        title: 'Test Note',
        content: 'This is a test note for FTS'
      };
      
      // Create note using repository (which uses parameterized queries)
      await repo.create(note);
      
      // Check if it's in FTS index
      const ftsResult = db.prepare(`
        SELECT * FROM notes_fts WHERE title MATCH 'Test'
      `).get();
      
      expect(ftsResult).toBeDefined();
    });

    it('should support full-text search with ranking', async () => {
      // Create a note
      await repo.create({
        id: 'test-2',
        title: 'Another Test',
        content: 'More content here'
      });
      
      // Search using repo
      const results = await repo.search('Test');
      
      expect(results.length).toBeGreaterThan(0);
    });
  });

  describe('Parameterized Queries', () => {
    it('should use parameterized INSERT statements', async () => {
      // Note with special characters that could break SQL
      const note = {
        id: 'test-injection',
        title: `It's a "test" with special' chars`,
        content: `Content with "quotes" and 'apostrophes'; DROP TABLE notes; --`
      };
      
      // This should not throw or corrupt the database
      await repo.create(note);
      
      // Verify the note was inserted with correct content
      const retrieved = await repo.findById(note.id);
      expect(retrieved).toBeDefined();
      expect(retrieved!.title).toBe(note.title);
      expect(retrieved!.content).toBe(note.content);
      
      // Verify the notes table still exists (SQL injection failed)
      const table = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name='notes'
      `).get();
      expect(table).toBeDefined();
    });
  });

  describe('Error Handling', () => {
    it('should handle FTS5 not available', async () => {
      // This test just verifies the error class exists
      const error = new DatabaseConnectionError('FTS5 not available', 'SQLITE_FTS5_NOT_AVAILABLE');
      expect(error.code).toBe('SQLITE_FTS5_NOT_AVAILABLE');
      expect(error.recoverable).toBe(false);
    });
  });

  describe('Migration System', () => {
    it('should track applied migrations', async () => {
      const rows = db.prepare('SELECT * FROM _migrations ORDER BY version').all();
      expect(rows).toHaveLength(3);
      
      // Check expected migrations exist
      const versions = rows.map((r: any) => r.version);
      expect(versions).toContain(1); // notes table
      expect(versions).toContain(2); // fts
      expect(versions).toContain(3); // tags
    });

    it('should skip already applied migrations on re-run', async () => {
      const { runMigrations } = await import('../src/database/migrations/runner.js');
      const { MIGRATIONS } = await import('../src/database/migrations/definitions.js');
      
      const result = runMigrations(db, MIGRATIONS);
      expect(result.applied).toBe(0);
      expect(result.skipped).toBe(3);
    });
  });
});
