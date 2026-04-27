/**
 * CLI Service layer for note operations
 * Wraps repository with business rule validation
 */
import { NoteRepository } from '../database/repository.js';
import type { Note, NoteWithTags } from '../types/index.js';

export interface ValidationError {
  field: string;
  code: string;
  message: string;
}

export class NoteServiceError extends Error {
  constructor(
    message: string,
    public code: string,
    public field?: string
  ) {
    super(message);
    this.name = 'NoteServiceError';
  }
}

export interface CreateNoteInput {
  title: string;
  content: string;
  tags?: string[];
}

export interface SearchOptions {
  query: string;
  limit?: number;
}

export interface ListOptions {
  limit?: number;
  offset?: number;
  tag?: string;
}

export interface ExportOptions {
  format: 'json' | 'markdown';
  output?: string; // file path, or stdout if not provided
}

export class NoteService {
  private repository: NoteRepository;

  constructor(repository?: NoteRepository) {
    this.repository = repository ?? new NoteRepository();
  }

  /**
   * Create a new note with validation
   * @throws NoteServiceError if validation fails
   */
  async createNote(input: CreateNoteInput): Promise<NoteWithTags> {
    // Validation
    const errors: ValidationError[] = [];

    if (!input.title || input.title.trim().length === 0) {
      errors.push({
        code: 'TITLE_REQUIRED',
        field: 'title',
        message: 'Title is required'
      });
    }

    if (input.title && input.title.length > 255) {
      errors.push({
        code: 'TITLE_TOO_LONG',
        field: 'title',
        message: 'Title must not exceed 255 characters'
      });
    }

    if (input.content && input.content.length > 10000) {
      errors.push({
        code: 'CONTENT_TOO_LONG',
        field: 'content',
        message: 'Content must not exceed 10000 characters'
      });
    }

    if (errors.length > 0) {
      throw new NoteServiceError(
        errors.map(e => `${e.field}: ${e.message}`).join(', '),
        errors[0].code,
        errors[0].field
      );
    }

    const note = await this.repository.create({
      id: crypto.randomUUID(),
      title: input.title.trim(),
      content: (input.content || '').trim()
    });

    // Add tags if provided
    if (input.tags && input.tags.length > 0) {
      await this.repository.addTags(note.id, input.tags);
    }

    const tags = await this.repository.getTags(note.id);

    return {
      ...note,
      tags
    };
  }

  /**
   * Search notes using FTS5
   */
  async searchNotes(options: SearchOptions): Promise<Note[]> {
    if (!options.query || options.query.trim().length === 0) {
      throw new NoteServiceError(
        'Search query is required',
        'QUERY_REQUIRED',
        'query'
      );
    }

    const results = await this.repository.search(options.query.trim());
    
    if (options.limit && options.limit > 0) {
      return results.slice(0, options.limit);
    }

    return results;
  }

  /**
   * List all notes with optional tag filter and pagination
   */
  async listNotes(options: ListOptions = {}): Promise<NoteWithTags[]> {
    let notes: Note[];
    
    // Filter by tag if provided
    if (options.tag && options.tag.trim().length > 0) {
      const normalizedTag = options.tag.toLowerCase().trim();
      notes = await this.repository.findByTag(normalizedTag);
    } else {
      notes = await this.repository.findAll();
    }
    
    // Apply pagination
    const offset = options.offset || 0;
    const limit = options.limit || notes.length;
    
    const paginatedNotes = notes.slice(offset, offset + limit);
    
    // Fetch tags for each note
    const notesWithTags: NoteWithTags[] = [];
    for (const note of paginatedNotes) {
      const tags = await this.repository.getTags(note.id);
      notesWithTags.push({ ...note, tags });
    }

    return notesWithTags;
  }

  /**
   * Export notes in the specified format
   * @returns Object with content and whether output file was provided
   */
  async exportNotes(options: ExportOptions): Promise<{ content: string; outputPath?: string }> {
    const notes = await this.repository.findAll();
    
    // Fetch tags for all notes
    const notesWithTags: NoteWithTags[] = [];
    for (const note of notes) {
      const tags = await this.repository.getTags(note.id);
      notesWithTags.push({ ...note, tags });
    }

    let content: string;

    if (options.format === 'markdown') {
      content = this.exportToMarkdown(notesWithTags);
    } else {
      content = this.exportToJson(notesWithTags);
    }

    return {
      content,
      outputPath: options.output
    };
  }

  private exportToJson(notes: NoteWithTags[]): string {
    const exportData = {
      exportedAt: new Date().toISOString(),
      count: notes.length,
      notes: notes.map(n => ({
        id: n.id,
        title: n.title,
        content: n.content,
        tags: n.tags,
        createdAt: n.createdAt.toISOString(),
        updatedAt: n.updatedAt.toISOString()
      }))
    };
    return JSON.stringify(exportData, null, 2);
  }

  private exportToMarkdown(notes: NoteWithTags[]): string {
    const lines: string[] = [];
    lines.push('# Notes Export');
    lines.push('');
    lines.push(`*Exported at: ${new Date().toISOString()}*`);
    lines.push(`*Total notes: ${notes.length}*`);
    lines.push('');
    lines.push('---');
    lines.push('');

    if (notes.length === 0) {
      return lines.join('\n');
    }

    // Group notes by month using UTC to avoid timezone boundary issues
    const monthGroups = new Map<string, NoteWithTags[]>();
    
    for (const note of notes) {
      const date = note.createdAt;
      const year = date.getUTCFullYear();
      const month = date.getUTCMonth();
      const key = `${year}-${String(month + 1).padStart(2, '0')}`; // YYYY-MM for sorting
      
      if (!monthGroups.has(key)) {
        monthGroups.set(key, []);
      }
      monthGroups.get(key)!.push(note);
    }

    // Sort month keys descending (newest first)
    const sortedMonths = Array.from(monthGroups.keys()).sort().reverse();

    for (const monthKey of sortedMonths) {
      const monthNotes = monthGroups.get(monthKey)!;
      
      // Sort notes within month by createdAt descending (newest first)
      monthNotes.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      
      // Format month header (e.g., "## January 2024")
      const [year, monthNum] = monthKey.split('-');
      const monthNames = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'
      ];
      const monthName = monthNames[parseInt(monthNum!) - 1]!;
      lines.push(`## ${monthName} ${year}`);
      lines.push('');

      // Output notes under this month
      for (const note of monthNotes) {
        lines.push(`### ${note.title}`);
        lines.push('');
        
        if (note.tags.length > 0) {
          lines.push(`**Tags:** ${note.tags.map(t => `#${t}`).join(', ')}`);
          lines.push('');
        }
        
        lines.push(note.content);
        lines.push('');
        lines.push(`*Created: ${note.createdAt.toISOString()} | Updated: ${note.updatedAt.toISOString()}*`);
        lines.push('');
        lines.push('---');
        lines.push('');
      }
    }

    return lines.join('\n');
  }
}
