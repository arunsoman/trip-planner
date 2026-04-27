import type { Database as BetterSqlite3Database, Statement } from 'better-sqlite3';
import type { Note, NoteWithTags } from '../types/index.js';
import { getConnection, DatabaseConnectionError } from './connection.js';
import type { DatabaseConfig } from './connection.js';

export class NoteRepository {
  private db: BetterSqlite3Database;
  
  // Prepared statements for reuse
  private insertStmt: Statement | null = null;
  private updateStmt: Statement | null = null;
  private deleteStmt: Statement | null = null;
  private selectByIdStmt: Statement | null = null;
  private selectAllStmt: Statement | null = null;
  private searchFtsStmt: Statement | null = null;
  
  constructor(db: BetterSqlite3Database = getConnection()) {
    this.db = db;
  }
  
  /**
   * Initialize prepared statements for better performance
   */
  private initializeStatements(): void {
    if (!this.insertStmt) {
      this.insertStmt = this.db.prepare(`
        INSERT INTO notes (id, title, content, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?)
      `);
    }
    
    if (!this.updateStmt) {
      this.updateStmt = this.db.prepare(`
        UPDATE notes 
        SET title = ?, content = ?, updated_at = ?
        WHERE id = ?
      `);
    }
    
    if (!this.deleteStmt) {
      this.deleteStmt = this.db.prepare('DELETE FROM notes WHERE id = ?');
    }
    
    if (!this.selectByIdStmt) {
      this.selectByIdStmt = this.db.prepare('SELECT * FROM notes WHERE id = ?');
    }
    
    if (!this.selectAllStmt) {
      this.selectAllStmt = this.db.prepare('SELECT * FROM notes ORDER BY updated_at DESC');
    }
    
    if (!this.searchFtsStmt) {
      // Rank search results by relevance using FTS5 bm25()
      this.searchFtsStmt = this.db.prepare(`
        SELECT 
          notes.id,
          notes.title,
          notes.content,
          notes.created_at as createdAt,
          notes.updated_at as updatedAt,
          bm25(notes_fts, 1.0, 0.5) as rank
        FROM notes_fts
        JOIN notes ON notes.rowid = notes_fts.rowid
        WHERE notes_fts MATCH ?
        ORDER BY rank
      `);
    }
  }
  
  /**
   * Map a database row to a Note object
   */
  private mapRowToNote(row: Record<string, unknown>): Note {
    return {
      id: row.id as string,
      title: row.title as string,
      content: row.content as string,
      createdAt: new Date(row.created_at as string),
      updatedAt: new Date(row.updated_at as string)
    };
  }
  
  /**
   * Create a new note
   * Uses parameterized statements to prevent SQL injection
   */
  async create(note: Omit<Note, 'createdAt' | 'updatedAt'>): Promise<Note> {
    this.initializeStatements();
    
    const now = new Date();
    const createdAt = now.toISOString();
    const updatedAt = createdAt;
    
    try {
      // Execute parameterized insert
      this.insertStmt!.run(
        note.id,
        note.title,
        note.content,
        createdAt,
        updatedAt
      );
      
      return {
        ...note,
        createdAt: now,
        updatedAt: now
      };
    } catch (error) {
      throw new DatabaseConnectionError(
        `Failed to create note: ${(error as Error).message}`,
        'INSERT_FAILED',
        false
      );
    }
  }
  
  /**
   * Update an existing note
   * Uses parameterized statements to prevent SQL injection
   */
  async update(id: string, updates: Partial<Pick<Note, 'title' | 'content'>>): Promise<Note | null> {
    this.initializeStatements();
    
    // Get existing note first
    const existing = await this.findById(id);
    if (!existing) {
      return null;
    }
    
    const updatedAt = new Date().toISOString();
    
    try {
      // Parameterized update
      this.updateStmt!.run(
        updates.title ?? existing.title,
        updates.content ?? existing.content,
        updatedAt,
        id
      );
      
      return {
        ...existing,
        ...updates,
        updatedAt: new Date()
      };
    } catch (error) {
      throw new DatabaseConnectionError(
        `Failed to update note: ${(error as Error).message}`,
        'UPDATE_FAILED',
        false
      );
    }
  }
  
  /**
   * Delete a note by ID
   */
  async delete(id: string): Promise<boolean> {
    this.initializeStatements();
    
    try {
      const result = this.deleteStmt!.run(id);
      return result.changes > 0;
    } catch (error) {
      throw new DatabaseConnectionError(
        `Failed to delete note: ${(error as Error).message}`,
        'DELETE_FAILED',
        false
      );
    }
  }
  
  /**
   * Find a note by ID
   */
  async findById(id: string): Promise<Note | null> {
    this.initializeStatements();
    
    try {
      const row = this.selectByIdStmt!.get(id) as Record<string, unknown> | undefined;
      return row ? this.mapRowToNote(row) : null;
    } catch (error) {
      throw new DatabaseConnectionError(
        `Failed to find note: ${(error as Error).message}`,
        'SELECT_FAILED',
        false
      );
    }
  }
  
  /**
   * Find all notes
   */
  async findAll(): Promise<Note[]> {
    this.initializeStatements();
    
    try {
      const rows = this.selectAllStmt!.all() as Record<string, unknown>[];
      return rows.map(row => this.mapRowToNote(row));
    } catch (error) {
      throw new DatabaseConnectionError(
        `Failed to list notes: ${(error as Error).message}`,
        'SELECT_FAILED',
        false
      );
    }
  }
  
  /**
   * Search notes using FTS5 full-text search
   * Returns results ranked by relevance
   * Uses parameterized query to prevent injection
   */
  async search(query: string): Promise<Note[]> {
    this.initializeStatements();
    
    // Sanitize and prepare FTS query
    // FTS5 supports boolean operators: AND, OR, NOT, NEAR, ^ (prefix), * (suffix)
    const sanitizedQuery = this.sanitizeFtsQuery(query);
    
    if (!sanitizedQuery) {
      return [];
    }
    
    try {
      // Parameterized search
      const rows = this.searchFtsStmt!.all(sanitizedQuery) as Array<{
        id: string;
        title: string;
        content: string;
        createdAt: string;
        updatedAt: string;
        rank: number;
      }>;
      
      return rows.map(row => ({
        id: row.id,
        title: row.title,
        content: row.content,
        createdAt: new Date(row.createdAt),
        updatedAt: new Date(row.updatedAt)
      }));
    } catch (error) {
      throw new DatabaseConnectionError(
        `Failed to search notes: ${(error as Error).message}`,
        'SEARCH_FAILED',
        false
      );
    }
  }
  
  /**
   * Sanitize query for FTS5 full-text search
   * Removes special characters that could cause syntax errors
   * while preserving FTS5 operators: AND, OR, NOT, NEAR, quotes
   */
  private sanitizeFtsQuery(query: string): string {
    if (!query || query.trim().length === 0) {
      return '';
    }
    
    // Escape special FTS5 characters that could cause syntax errors
    // Remove: parentheses, brackets, semicolons, single quotes, operators
    // Keep: alphanumeric, spaces, " (for phrases), * (for prefix), ^ (for NEAR)
    let sanitized = query
      .trim()
      // Remove control characters
      .replace(/[\x00-\x1F\x7F]/g, '')
      // Remove FTS5 special chars that cause syntax errors
      .replace(/[(){}[\];'\\]/g, '')
      // Escape double quotes by doubling them
      .replace(/"/g, '""')
      // Strip out operator characters that break FTS5 when misused: = & | < > -
      .replace(/[&|<>=\\-]/g, '')
      .trim();
    
    // If after sanitization we have nothing, return empty
    if (sanitized.length === 0) {
      return '';
    }
    
    return sanitized;
  }
  
  /**
   * Get tags for a note
   */
  async getTags(noteId: string): Promise<string[]> {
    try {
      const rows = this.db.prepare(`
        SELECT t.name 
        FROM tags t
        JOIN note_tags nt ON t.id = nt.tag_id
        WHERE nt.note_id = ?
        ORDER BY t.name
      `).all(noteId) as Array<{ name: string }>;
      
      return rows.map(r => r.name);
    } catch (error) {
      throw new DatabaseConnectionError(
        `Failed to get tags: ${(error as Error).message}`,
        'SELECT_FAILED',
        false
      );
    }
  }
  
  /**
   * Get notes by tag
   */
  async findByTag(tagName: string): Promise<Note[]> {
    try {
      const rows = this.db.prepare(`
        SELECT n.* 
        FROM notes n
        JOIN note_tags nt ON n.id = nt.note_id
        JOIN tags t ON nt.tag_id = t.id
        WHERE t.name = ?
        ORDER BY n.updated_at DESC
      `).all(tagName.toLowerCase().trim()) as Record<string, unknown>[];
      
      return rows.map(row => this.mapRowToNote(row));
    } catch (error) {
      throw new DatabaseConnectionError(
        `Failed to find notes by tag: ${(error as Error).message}`,
        'SELECT_FAILED',
        false
      );
    }
  }
  
  /**
   * Add tags to a note (creates tags if they don't exist)
   */
  async addTags(noteId: string, tagNames: string[]): Promise<void> {
    if (tagNames.length === 0) return;
    
    const normalizedTags = tagNames
      .map(t => t.toLowerCase().trim())
      .filter(t => t.length > 0);
    
    if (normalizedTags.length === 0) return;
    
    const insertTag = this.db.prepare(`
      INSERT OR IGNORE INTO tags (id, name) VALUES (?, ?)
    `);
    
    const insertNoteTag = this.db.prepare(`
      INSERT OR IGNORE INTO note_tags (note_id, tag_id) VALUES (?, ?)
    `);
    
    const getTagId = this.db.prepare('SELECT id FROM tags WHERE name = ?');
    
    const insert = this.db.transaction((tags: string[]) => {
      for (const tagName of tags) {
        // Create tag if not exists
        const tagId = crypto.randomUUID();
        insertTag.run(tagId, tagName);
        
        // Get tag ID
        const existing = getTagId.get(tagName) as { id: string } | undefined;
        const finalTagId = existing?.id ?? tagId;
        
        // Link to note
        insertNoteTag.run(noteId, finalTagId);
      }
    });
    
    try {
      insert(normalizedTags);
    } catch (error) {
      throw new DatabaseConnectionError(
        `Failed to add tags: ${(error as Error).message}`,
        'INSERT_FAILED',
        false
      );
    }
  }
}
