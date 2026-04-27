# Personal Knowledge Capture System

## Goal
Build a CLI-based personal knowledge capture system that allows storing, searching, and retrieving notes with tagging, full-text search, and export capabilities.

## Core Features

### 1. Note Storage
- Store notes with title, content, and automatic timestamp
- Generate unique IDs for each note (UUID or similar)
- Persist to local SQLite database (local-first)

### 2. Tagging System
- Add multiple tags to each note
- Create tags on-the-fly
- Search notes by tags

### 3. Full-Text Search
- Search through note titles and content
- Case-insensitive search
- Return matching notes sorted by relevance

### 4. CLI Interface
- `add "Note title" "Content here" --tags tag1,tag2`
- `search "keyword"`
- `list --tag work` (filter by tag)
- `export --format markdown` (export all notes)

### 5. Data Integrity
- Handle special characters in content (quotes, newlines)
- Prevent SQL injection (use parameterized queries)
- Validate input (empty titles not allowed)

## Technical Requirements

### Stack
- **Runtime**: Node.js with TypeScript
- **Database**: SQLite (local file)
- **CLI**: Commander.js or similar
- **Search**: SQLite FTS (Full-Text Search) extension

### Data Model
```typescript
interface Note {
  id: string;           // UUID v4
  title: string;        // Max 200 chars
  content: string;      // Max 10000 chars
  tags: string[];       // Array of tag strings
  createdAt: Date;
  updatedAt: Date;
}
```

## Acceptance Criteria

### Storage
1. GIVEN a note with title and content, WHEN saved, THEN it generates a unique ID and persists to SQLite
2. GIVEN a note with tags, WHEN saved, THEN tags are normalized (lowercase, trimmed) and stored
3. GIVEN identical titles, WHEN saved twice, THEN both notes exist with different IDs

### Search
4. GIVEN existing notes, WHEN searching by keyword, THEN return all notes matching in title OR content
5. GIVEN case-insensitive search, WHEN searching "WORK", THEN find notes with "work", "Work", "WORK"
6. GIVEN tag filtering, WHEN listing with --tag, THEN return only notes matching ALL specified tags

### CLI
7. GIVEN the CLI, WHEN running `add`, THEN accept title, content, and optional tags
8. GIVEN the CLI, WHEN running `search` with no results, THEN display "No notes found"
9. GIVEN the CLI, WHEN running `export`, THEN generate markdown file with all notes organized by month

### Edge Cases
10. GIVEN a note with quotes in content, WHEN saved and retrieved, THEN content preserves original formatting
11. GIVEN empty tag list, WHEN listing by tag, THEN handle gracefully (show all or error appropriately)
12. GIVEN database file locked/busy, THEN retry 3 times before failing with clear error message

## High-Risk Items
- **Data Integrity**: Multi-byte characters in titles/content
- **Search**: Unicode handling for FTS
- **Concurrency**: SQLite_BUSY error if commands run too quickly
- **Persistence**: Database file location (use user's home directory)

## Out of Scope
- GUI/Web interface
- Cloud sync
- Encryption
- Import from other formats
- Rich text formatting
