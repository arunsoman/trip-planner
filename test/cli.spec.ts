import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NoteService, NoteServiceError } from '../src/cli/service.js';
import type { NoteRepository } from '../src/database/repository.js';
import type { Note, NoteWithTags } from '../src/types/index.js';

// Mock crypto.randomUUID
const mockUUID = '550e8400-e29b-41d4-a716-446655440000';
vi.stubGlobal('crypto', {
  randomUUID: () => mockUUID
});

describe('CLI - NoteService', () => {
  let mockRepo: Partial<NoteRepository>;
  let service: NoteService;

  beforeEach(() => {
    mockRepo = {
      create: vi.fn(),
      findById: vi.fn(),
      findAll: vi.fn(),
      search: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      addTags: vi.fn(),
      removeTag: vi.fn(),
      getTags: vi.fn(),
      findByTag: vi.fn()
    };
    service = new NoteService(mockRepo as NoteRepository);
  });

  describe('createNote', () => {
    it('should create a note with valid title and content', async () => {
      const input = {
        title: 'Test Note',
        content: 'Test content'
      };

      const mockNote: Note = {
        id: mockUUID,
        title: 'Test Note',
        content: 'Test content',
        createdAt: new Date('2024-01-15T10:00:00Z'),
        updatedAt: new Date('2024-01-15T10:00:00Z')
      };

      vi.mocked(mockRepo.create!).mockResolvedValue(mockNote);
      vi.mocked(mockRepo.getTags!).mockResolvedValue([]);

      const result = await service.createNote(input);

      expect(mockRepo.create).toHaveBeenCalledWith({
        id: mockUUID,
        title: 'Test Note',
        content: 'Test content'
      });
      expect(result).toEqual({
        ...mockNote,
        tags: []
      });
    });

    it('should create a note with tags', async () => {
      const input = {
        title: 'Tagged Note',
        content: 'Content with tags',
        tags: ['work', 'urgent']
      };

      const mockNote: Note = {
        id: mockUUID,
        title: 'Tagged Note',
        content: 'Content with tags',
        createdAt: new Date('2024-01-15T10:00:00Z'),
        updatedAt: new Date('2024-01-15T10:00:00Z')
      };

      vi.mocked(mockRepo.create!).mockResolvedValue(mockNote);
      vi.mocked(mockRepo.getTags!).mockResolvedValue(['work', 'urgent']);

      const result = await service.createNote(input);

      expect(mockRepo.addTags).toHaveBeenCalledWith(mockUUID, ['work', 'urgent']);
      expect(result.tags).toEqual(['work', 'urgent']);
    });

    it('should trim title and content', async () => {
      const input = {
        title: '  Trimmed Title  ',
        content: '  Trimmed content  '
      };

      const mockNote: Note = {
        id: mockUUID,
        title: 'Trimmed Title',
        content: 'Trimmed content',
        createdAt: new Date('2024-01-15T10:00:00Z'),
        updatedAt: new Date('2024-01-15T10:00:00Z')
      };

      vi.mocked(mockRepo.create!).mockResolvedValue(mockNote);
      vi.mocked(mockRepo.getTags!).mockResolvedValue([]);

      await service.createNote(input);

      expect(mockRepo.create).toHaveBeenCalledWith(expect.objectContaining({
        title: 'Trimmed Title',
        content: 'Trimmed content'
      }));
    });

    it('should throw TITLE_REQUIRED error for empty title', async () => {
      const input = {
        title: '',
        content: 'Some content'
      };

      await expect(service.createNote(input)).rejects.toThrow(NoteServiceError);
      await expect(service.createNote(input)).rejects.toMatchObject({
        code: 'TITLE_REQUIRED',
        field: 'title'
      });
    });

    it('should throw TITLE_REQUIRED error for whitespace-only title', async () => {
      const input = {
        title: '   ',
        content: 'Some content'
      };

      await expect(service.createNote(input)).rejects.toThrow(NoteServiceError);
      await expect(service.createNote(input)).rejects.toMatchObject({
        code: 'TITLE_REQUIRED',
        field: 'title'
      });
    });

    it('should throw TITLE_TOO_LONG error for title exceeding 255 chars', async () => {
      const input = {
        title: 'a'.repeat(256),
        content: 'Some content'
      };

      await expect(service.createNote(input)).rejects.toThrow(NoteServiceError);
      await expect(service.createNote(input)).rejects.toMatchObject({
        code: 'TITLE_TOO_LONG',
        field: 'title'
      });
    });

    it('should throw CONTENT_TOO_LONG error for content exceeding 10000 chars', async () => {
      const input = {
        title: 'Valid title',
        content: 'a'.repeat(10001)
      };

      await expect(service.createNote(input)).rejects.toThrow(NoteServiceError);
      await expect(service.createNote(input)).rejects.toMatchObject({
        code: 'CONTENT_TOO_LONG',
        field: 'content'
      });
    });

    it('should include multiple validation errors in message', async () => {
      const input = {
        title: '',
        content: 'a'.repeat(10001)
      };

      await expect(service.createNote(input)).rejects.toThrow(
        /title: Title is required.*content: Content must not exceed/
      );
    });

    it('should accept content at exactly 10000 chars', async () => {
      const input = {
        title: 'Valid title',
        content: 'a'.repeat(10000)
      };

      const mockNote: Note = {
        id: mockUUID,
        title: 'Valid title',
        content: 'a'.repeat(10000),
        createdAt: new Date('2024-01-15T10:00:00Z'),
        updatedAt: new Date('2024-01-15T10:00:00Z')
      };

      vi.mocked(mockRepo.create!).mockResolvedValue(mockNote);
      vi.mocked(mockRepo.getTags!).mockResolvedValue([]);

      await expect(service.createNote(input)).resolves.toBeDefined();
    });

    it('should accept title at exactly 255 chars', async () => {
      const input = {
        title: 'a'.repeat(255),
        content: 'Valid content'
      };

      const mockNote: Note = {
        id: mockUUID,
        title: 'a'.repeat(255),
        content: 'Valid content',
        createdAt: new Date('2024-01-15T10:00:00Z'),
        updatedAt: new Date('2024-01-15T10:00:00Z')
      };

      vi.mocked(mockRepo.create!).mockResolvedValue(mockNote);
      vi.mocked(mockRepo.getTags!).mockResolvedValue([]);

      await expect(service.createNote(input)).resolves.toBeDefined();
    });

    it('should handle empty tags array', async () => {
      const input = {
        title: 'No Tags Note',
        content: 'Content',
        tags: []
      };

      const mockNote: Note = {
        id: mockUUID,
        title: 'No Tags Note',
        content: 'Content',
        createdAt: new Date('2024-01-15T10:00:00Z'),
        updatedAt: new Date('2024-01-15T10:00:00Z')
      };

      vi.mocked(mockRepo.create!).mockResolvedValue(mockNote);
      vi.mocked(mockRepo.getTags!).mockResolvedValue([]);

      const result = await service.createNote(input);

      expect(mockRepo.addTags).not.toHaveBeenCalled();
      expect(result.tags).toEqual([]);
    });

    it('should handle undefined tags', async () => {
      const input = {
        title: 'No Tags Note',
        content: 'Content'
      };

      const mockNote: Note = {
        id: mockUUID,
        title: 'No Tags Note',
        content: 'Content',
        createdAt: new Date('2024-01-15T10:00:00Z'),
        updatedAt: new Date('2024-01-15T10:00:00Z')
      };

      vi.mocked(mockRepo.create!).mockResolvedValue(mockNote);
      vi.mocked(mockRepo.getTags!).mockResolvedValue([]);

      const result = await service.createNote(input);

      expect(mockRepo.addTags).not.toHaveBeenCalled();
      expect(result.tags).toEqual([]);
    });
  });

  describe('searchNotes', () => {
    it('should search notes with query', async () => {
      const mockResults: Note[] = [
        {
          id: 'note-1',
          title: 'Test Note',
          content: 'Test content',
          createdAt: new Date('2024-01-15T10:00:00Z'),
          updatedAt: new Date('2024-01-15T10:00:00Z')
        }
      ];

      vi.mocked(mockRepo.search!).mockResolvedValue(mockResults);

      const results = await service.searchNotes({ query: 'test' });

      expect(mockRepo.search).toHaveBeenCalledWith('test');
      expect(results).toEqual(mockResults);
    });

    it('should trim search query', async () => {
      vi.mocked(mockRepo.search!).mockResolvedValue([]);

      await service.searchNotes({ query: '  test query  ' });

      expect(mockRepo.search).toHaveBeenCalledWith('test query');
    });

    it('should limit results when limit option provided', async () => {
      const mockResults: Note[] = Array(20).fill(null).map((_, i) => ({
        id: `note-${i}`,
        title: `Note ${i}`,
        content: `Content ${i}`,
        createdAt: new Date('2024-01-15T10:00:00Z'),
        updatedAt: new Date('2024-01-15T10:00:00Z')
      }));

      vi.mocked(mockRepo.search!).mockResolvedValue(mockResults);

      const results = await service.searchNotes({ query: 'test', limit: 5 });

      expect(results).toHaveLength(5);
    });

    it('should throw QUERY_REQUIRED error for empty query', async () => {
      await expect(service.searchNotes({ query: '' })).rejects.toThrow(NoteServiceError);
      await expect(service.searchNotes({ query: '' })).rejects.toMatchObject({
        code: 'QUERY_REQUIRED',
        field: 'query'
      });
    });

    it('should throw QUERY_REQUIRED error for whitespace-only query', async () => {
      await expect(service.searchNotes({ query: '   ' })).rejects.toThrow(NoteServiceError);
      await expect(service.searchNotes({ query: '   ' })).rejects.toMatchObject({
        code: 'QUERY_REQUIRED',
        field: 'query'
      });
    });

    it('should return all results when no limit specified', async () => {
      const mockResults: Note[] = Array(50).fill(null).map((_, i) => ({
        id: `note-${i}`,
        title: `Note ${i}`,
        content: `Content ${i}`,
        createdAt: new Date('2024-01-15T10:00:00Z'),
        updatedAt: new Date('2024-01-15T10:00:00Z')
      }));

      vi.mocked(mockRepo.search!).mockResolvedValue(mockResults);

      const results = await service.searchNotes({ query: 'test' });

      expect(results).toHaveLength(50);
    });
  });

  describe('listNotes', () => {
    it('should list all notes with tags', async () => {
      const mockNotes: Note[] = [
        {
          id: 'note-1',
          title: 'Note 1',
          content: 'Content 1',
          createdAt: new Date('2024-01-15T10:00:00Z'),
          updatedAt: new Date('2024-01-15T10:00:00Z')
        },
        {
          id: 'note-2',
          title: 'Note 2',
          content: 'Content 2',
          createdAt: new Date('2024-01-15T11:00:00Z'),
          updatedAt: new Date('2024-01-15T11:00:00Z')
        }
      ];

      vi.mocked(mockRepo.findAll!).mockResolvedValue(mockNotes);
      vi.mocked(mockRepo.getTags!).mockResolvedValueOnce(['tag1']).mockResolvedValueOnce(['tag2']);

      const results = await service.listNotes();

      expect(results).toHaveLength(2);
      expect(results[0].tags).toEqual(['tag1']);
      expect(results[1].tags).toEqual(['tag2']);
    });

    it('should paginate results with limit and offset', async () => {
      const mockNotes: Note[] = Array(10).fill(null).map((_, i) => ({
        id: `note-${i}`,
        title: `Note ${i}`,
        content: `Content ${i}`,
        createdAt: new Date('2024-01-15T10:00:00Z'),
        updatedAt: new Date('2024-01-15T10:00:00Z')
      }));

      vi.mocked(mockRepo.findAll!).mockResolvedValue(mockNotes);
      vi.mocked(mockRepo.getTags!).mockResolvedValue([]);

      const results = await service.listNotes({ limit: 3, offset: 2 });

      expect(results).toHaveLength(3);
      expect(results[0].id).toBe('note-2');
      expect(results[1].id).toBe('note-3');
      expect(results[2].id).toBe('note-4');
    });

    it('should handle empty results', async () => {
      vi.mocked(mockRepo.findAll!).mockResolvedValue([]);

      const results = await service.listNotes();

      expect(results).toEqual([]);
    });

    it('should handle notes without tags', async () => {
      const mockNotes: Note[] = [
        {
          id: 'note-1',
          title: 'Note 1',
          content: 'Content 1',
          createdAt: new Date('2024-01-15T10:00:00Z'),
          updatedAt: new Date('2024-01-15T10:00:00Z')
        }
      ];

      vi.mocked(mockRepo.findAll!).mockResolvedValue(mockNotes);
      vi.mocked(mockRepo.getTags!).mockResolvedValue([]);

      const results = await service.listNotes();

      expect(results[0].tags).toEqual([]);
    });

    it('should default offset to 0 when not specified', async () => {
      const mockNotes: Note[] = Array(5).fill(null).map((_, i) => ({
        id: `note-${i}`,
        title: `Note ${i}`,
        content: `Content ${i}`,
        createdAt: new Date('2024-01-15T10:00:00Z'),
        updatedAt: new Date('2024-01-15T10:00:00Z')
      }));

      vi.mocked(mockRepo.findAll!).mockResolvedValue(mockNotes);
      vi.mocked(mockRepo.getTags!).mockResolvedValue([]);

      const results = await service.listNotes({ limit: 2 });

      expect(results).toHaveLength(2);
      expect(results[0].id).toBe('note-0');
      expect(results[1].id).toBe('note-1');
    });

    it('should default limit to all notes when not specified', async () => {
      const mockNotes: Note[] = Array(10).fill(null).map((_, i) => ({
        id: `note-${i}`,
        title: `Note ${i}`,
        content: `Content ${i}`,
        createdAt: new Date('2024-01-15T10:00:00Z'),
        updatedAt: new Date('2024-01-15T10:00:00Z')
      }));

      vi.mocked(mockRepo.findAll!).mockResolvedValue(mockNotes);
      vi.mocked(mockRepo.getTags!).mockResolvedValue([]);

      const results = await service.listNotes({ offset: 5 });

      expect(results).toHaveLength(5);
    });
  });

  describe('exportNotes', () => {
    it('should export notes as JSON', async () => {
      const mockNotes: NoteWithTags[] = [
        {
          id: 'note-1',
          title: 'Note 1',
          content: 'Content 1',
          tags: ['work'],
          createdAt: new Date('2024-01-15T10:00:00Z'),
          updatedAt: new Date('2024-01-15T10:00:00Z')
        }
      ];

      vi.mocked(mockRepo.findAll!).mockResolvedValue(mockNotes.map(({ tags, ...note }) => note));
      vi.mocked(mockRepo.getTags!).mockResolvedValue(['work']);

      const result = await service.exportNotes({ format: 'json' });

      const parsed = JSON.parse(result.content);
      expect(parsed).toHaveProperty('exportedAt');
      expect(parsed).toHaveProperty('count', 1);
      expect(parsed).toHaveProperty('notes');
      expect(parsed.notes).toHaveLength(1);
      expect(parsed.notes[0]).toMatchObject({
        id: 'note-1',
        title: 'Note 1',
        content: 'Content 1',
        tags: ['work']
      });
    });

    it('should export notes as Markdown', async () => {
      const mockNotes: NoteWithTags[] = [
        {
          id: 'note-1',
          title: 'Note 1',
          content: 'Content 1',
          tags: ['work', 'urgent'],
          createdAt: new Date('2024-01-15T10:00:00Z'),
          updatedAt: new Date('2024-01-15T10:00:00Z')
        }
      ];

      vi.mocked(mockRepo.findAll!).mockResolvedValue(mockNotes.map(({ tags, ...note }) => note));
      vi.mocked(mockRepo.getTags!).mockResolvedValue(['work', 'urgent']);

      const result = await service.exportNotes({ format: 'markdown' });

      expect(result.content).toContain('# Notes Export');
      expect(result.content).toContain('## January 2024');
      expect(result.content).toContain('### Note 1');
      expect(result.content).toContain('**Tags:** #work, #urgent');
      expect(result.content).toContain('Content 1');
      expect(result.content).toContain('*Total notes: 1*');
    });

    it('should include output path when provided', async () => {
      const mockNotes: NoteWithTags[] = [];

      vi.mocked(mockRepo.findAll!).mockResolvedValue([]);

      const result = await service.exportNotes({ 
        format: 'json', 
        output: '/path/to/export.json' 
      });

      expect(result.outputPath).toBe('/path/to/export.json');
    });

    it('should return null outputPath when not provided', async () => {
      vi.mocked(mockRepo.findAll!).mockResolvedValue([]);

      const result = await service.exportNotes({ format: 'json' });

      expect(result.outputPath).toBeUndefined();
    });

    it('should handle empty notes in JSON export', async () => {
      vi.mocked(mockRepo.findAll!).mockResolvedValue([]);

      const result = await service.exportNotes({ format: 'json' });

      const parsed = JSON.parse(result.content);
      expect(parsed.count).toBe(0);
      expect(parsed.notes).toEqual([]);
    });

    it('should handle empty notes in Markdown export', async () => {
      vi.mocked(mockRepo.findAll!).mockResolvedValue([]);

      const result = await service.exportNotes({ format: 'markdown' });

      expect(result.content).toContain('# Notes Export');
      expect(result.content).toContain('*Total notes: 0*');
      expect(result.content).not.toContain('##'); // No month headers when empty
    });

    it('should handle notes without tags in Markdown export', async () => {
      const mockNotes: NoteWithTags[] = [
        {
          id: 'note-1',
          title: 'Note 1',
          content: 'Content 1',
          tags: [],
          createdAt: new Date('2024-01-15T10:00:00Z'),
          updatedAt: new Date('2024-01-15T10:00:00Z')
        }
      ];

      vi.mocked(mockRepo.findAll!).mockResolvedValue(mockNotes.map(({ tags, ...note }) => note));
      vi.mocked(mockRepo.getTags!).mockResolvedValue([]);

      const result = await service.exportNotes({ format: 'markdown' });

      expect(result.content).toContain('## January 2024');
      expect(result.content).toContain('### Note 1');
      expect(result.content).toContain('Content 1');
      expect(result.content).not.toContain('**Tags:**');
    });

    it('should format dates as ISO strings in JSON export', async () => {
      const createdAt = new Date('2024-01-15T10:00:00Z');
      const updatedAt = new Date('2024-01-15T11:00:00Z');

      const mockNotes: NoteWithTags[] = [
        {
          id: 'note-1',
          title: 'Note 1',
          content: 'Content 1',
          tags: [],
          createdAt,
          updatedAt
        }
      ];

      vi.mocked(mockRepo.findAll!).mockResolvedValue(mockNotes.map(({ tags, ...note }) => note));
      vi.mocked(mockRepo.getTags!).mockResolvedValue([]);

      const result = await service.exportNotes({ format: 'json' });

      const parsed = JSON.parse(result.content);
      expect(parsed.notes[0].createdAt).toBe('2024-01-15T10:00:00.000Z');
      expect(parsed.notes[0].updatedAt).toBe('2024-01-15T11:00:00.000Z');
    });

    it('should include multiple notes in export', async () => {
      const mockNotes: NoteWithTags[] = [
        {
          id: 'note-1',
          title: 'First Note',
          content: 'First content',
          tags: ['tag1'],
          createdAt: new Date('2024-01-15T10:00:00Z'),
          updatedAt: new Date('2024-01-15T10:00:00Z')
        },
        {
          id: 'note-2',
          title: 'Second Note',
          content: 'Second content',
          tags: [],
          createdAt: new Date('2024-01-15T11:00:00Z'),
          updatedAt: new Date('2024-01-15T11:00:00Z')
        }
      ];

      vi.mocked(mockRepo.findAll!).mockResolvedValue(mockNotes.map(({ tags, ...note }) => note));
      vi.mocked(mockRepo.getTags!).mockResolvedValueOnce(['tag1']).mockResolvedValueOnce([]);

      const result = await service.exportNotes({ format: 'json' });

      const parsed = JSON.parse(result.content);
      expect(parsed.count).toBe(2);
      expect(parsed.notes).toHaveLength(2);
    });

    it('should group notes by month in markdown export', async () => {
      const mockNotes: NoteWithTags[] = [
        {
          id: 'note-1',
          title: 'January Note',
          content: 'Content from January',
          tags: ['work'],
          createdAt: new Date('2024-01-15T10:00:00Z'),
          updatedAt: new Date('2024-01-15T10:00:00Z')
        },
        {
          id: 'note-2',
          title: 'February Note',
          content: 'Content from February',
          tags: [],
          createdAt: new Date('2024-02-10T08:00:00Z'),
          updatedAt: new Date('2024-02-10T08:00:00Z')
        }
      ];

      vi.mocked(mockRepo.findAll!).mockResolvedValue(mockNotes.map(({ tags, ...note }) => note));
      vi.mocked(mockRepo.getTags!).mockResolvedValueOnce(['work']).mockResolvedValueOnce([]);

      const result = await service.exportNotes({ format: 'markdown' });

      // Verify month headers exist
      expect(result.content).toContain('## February 2024');
      expect(result.content).toContain('## January 2024');

      // February should appear before January (newest first)
      const febIndex = result.content.indexOf('## February 2024');
      const janIndex = result.content.indexOf('## January 2024');
      expect(febIndex).toBeLessThan(janIndex);

      // Notes should be under their respective months
      expect(result.content).toContain('### February Note');
      expect(result.content).toContain('### January Note');
    });

    it('should sort notes by creation date descending within each month', async () => {
      const mockNotes: NoteWithTags[] = [
        {
          id: 'note-1',
          title: 'Older January Note',
          content: 'Created on Jan 10',
          tags: [],
          createdAt: new Date('2024-01-10T10:00:00Z'),
          updatedAt: new Date('2024-01-10T10:00:00Z')
        },
        {
          id: 'note-2',
          title: 'Newer January Note',
          content: 'Created on Jan 20',
          tags: [],
          createdAt: new Date('2024-01-20T10:00:00Z'),
          updatedAt: new Date('2024-01-20T10:00:00Z')
        }
      ];

      vi.mocked(mockRepo.findAll!).mockResolvedValue(mockNotes.map(({ tags, ...note }) => note));
      vi.mocked(mockRepo.getTags!).mockResolvedValue([]);

      const result = await service.exportNotes({ format: 'markdown' });

      // Newer note should appear before older note within the month
      const newerIndex = result.content.indexOf('### Newer January Note');
      const olderIndex = result.content.indexOf('### Older January Note');
      expect(newerIndex).toBeLessThan(olderIndex);
    });
  });
});

describe('CLI - NoteServiceError', () => {
  it('should create error with code and field', () => {
    const error = new NoteServiceError('Message', 'CODE123', 'fieldName');

    expect(error.message).toBe('Message');
    expect(error.code).toBe('CODE123');
    expect(error.field).toBe('fieldName');
    expect(error.name).toBe('NoteServiceError');
  });

  it('should create error without optional field', () => {
    const error = new NoteServiceError('Message', 'CODE456');

    expect(error.message).toBe('Message');
    expect(error.code).toBe('CODE456');
    expect(error.field).toBeUndefined();
  });
});
