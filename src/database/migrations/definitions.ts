import type { Migration } from '../../types/index.js';

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'create_notes_table',
    up: `
      CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        content TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      
      CREATE INDEX IF NOT EXISTS idx_notes_created_at ON notes(created_at);
    `,
    down: 'DROP TABLE IF EXISTS notes;'
  },
  {
    version: 2,
    name: 'create_notes_fts_table',
    up: `
      -- Create FTS5 virtual table for full-text search
      -- docid maps to notes.id for syncing
      CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
        title,
        content,
        content_rowid=rowid,
        prefix='2 3 4'
      );
      
      -- Drop any existing triggers (for idempotency during updates)
      DROP TRIGGER IF EXISTS notes_fts_insert;
      DROP TRIGGER IF EXISTS notes_fts_update;
      DROP TRIGGER IF EXISTS notes_fts_delete;
      
      -- Create triggers to keep FTS index in sync with notes table
      -- Trigger for INSERT: add new note to FTS
      CREATE TRIGGER notes_fts_insert 
      AFTER INSERT ON notes
      BEGIN
        INSERT INTO notes_fts(rowid, title, content) 
        VALUES (new.rowid, new.title, new.content);
      END;
      
      -- Trigger for UPDATE: update FTS when note changes
      -- Note: With content_rowid, we must DELETE then INSERT - no UPDATE allowed
      CREATE TRIGGER notes_fts_update
      AFTER UPDATE ON notes
      BEGIN
        DELETE FROM notes_fts WHERE rowid = old.rowid;
        INSERT INTO notes_fts(rowid, title, content) VALUES (new.rowid, new.title, new.content);
      END;
      
      -- Trigger for DELETE: remove from FTS when note is deleted
      CREATE TRIGGER notes_fts_delete
      AFTER DELETE ON notes
      BEGIN
        DELETE FROM notes_fts WHERE rowid = old.rowid;
      END;
    `,
    down: `
      DROP TABLE IF EXISTS notes_fts;
      DROP TRIGGER IF EXISTS notes_fts_insert;
      DROP TRIGGER IF EXISTS notes_fts_update;
      DROP TRIGGER IF EXISTS notes_fts_delete;
    `
  },
  {
    version: 3,
    name: 'create_tags_tables',
    up: `
      -- Tags table
      CREATE TABLE IF NOT EXISTS tags (
        id TEXT PRIMARY KEY,
        name TEXT UNIQUE NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      
      -- Junction table for note-tag relationships
      CREATE TABLE IF NOT EXISTS note_tags (
        note_id TEXT NOT NULL,
        tag_id TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (note_id, tag_id),
        FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE,
        FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
      );
      
      CREATE INDEX IF NOT EXISTS idx_note_tags_tag_id ON note_tags(tag_id);
    `,
    down: `
      DROP TABLE IF EXISTS note_tags;
      DROP TABLE IF EXISTS tags;
    `
  },
  {
    version: 4,
    name: 'fix_fts_update_trigger',
    up: `
      -- Fix FTS update trigger - must handle content_rowid properly
      -- Drop old trigger if exists
      DROP TRIGGER IF EXISTS notes_fts_update;
      
      -- FTS5 with content_rowid requires us to maintain the full-text index explicitly
      -- After DELETE/INSERT pattern, we need to ensure the index is rebuilt
      CREATE TRIGGER notes_fts_update
      AFTER UPDATE ON notes
      BEGIN
        -- Remove old entry
        DELETE FROM notes_fts WHERE rowid = old.rowid;
        -- Add new entry
        INSERT INTO notes_fts(rowid, title, content) VALUES (new.rowid, new.title, new.content);
      END;
      
      -- Rebuild FTS index to ensure consistency
      INSERT INTO notes_fts(notes_fts) VALUES('rebuild');
    `,
    down: `
      DROP TRIGGER IF EXISTS notes_fts_update;
    `
  }
];
