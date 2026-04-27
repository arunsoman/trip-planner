# Personal Knowledge Capture System - Requirements

## Overview

This document tracks all functional requirements for the Personal Knowledge Capture System, organized by release.

---

## Release: CLI Interface Layer (v1.1.0)

**Status:** ✅ Completed  
**Date:** 2026-04-27  
**PRD:** [PRD: CLI Interface Layer](./prd_wf_1777262175615_cli_interface.md)  
**Depends on:** Database Layer Foundation (v1.0.0)

### Summary

Command-line interface providing user-facing commands for note management. Implements service-layer validation with specific error codes, multiple export formats (JSON/Markdown), pagination support, and consistent error handling. Built on Commander.js with automatic database lifecycle management.

### Commands Delivered

| Command | Purpose | Key Features |
|---------|---------|--------------|
| `add` | Create notes | Required title/content, optional tags, success confirmation |
| `search` | Full-text search | FTS5-powered, limit option, relevance-ranked results |
| `list` | Browse notes | Pagination (limit/offset), tag display, chronological order |
| `export` | Data export | JSON/Markdown formats, stdout or file output |

### Acceptance Criteria (All Passed - 44/44 tests)

| # | Criterion | Status |
|---|-----------|--------|
| 1 | Given valid title and content, creates note successfully | ✅ |
| 2 | Given empty title, throws TITLE_REQUIRED error with field info | ✅ |
| 3 | Given title >255 chars, throws TITLE_TOO_LONG error | ✅ |
| 4 | Given content >10000 chars, throws CONTENT_TOO_LONG error | ✅ |
| 5 | Given tags, associates them with created note | ✅ |
| 6 | Given search query, finds matching notes via FTS5 | ✅ |
| 7 | Given empty query, throws QUERY_REQUIRED error | ✅ |
| 8 | Given limit option, returns limited results | ✅ |
| 9 | Given offset option, paginates results correctly | ✅ |
| 10 | Given export format 'json', returns properly structured JSON | ✅ |
| 11 | Given export format 'markdown', returns formatted Markdown | ✅ |

### Key Technical Outcomes

**✅ Service-Layer Validation Pattern:** NoteService wraps repository with business rule validation before DB calls.
- `TITLE_REQUIRED`: Empty or whitespace-only titles rejected
- `TITLE_TOO_LONG`: Maximum 255 characters enforced
- `CONTENT_TOO_LONG`: Maximum 10000 characters enforced
- `QUERY_REQUIRED`: Empty searches rejected at service layer

**✅ NoteServiceError Standardization:** Error class includes code and field for programmatic handling.
```typescript
class NoteServiceError extends Error {
  constructor(message: string, public code: string, public field?: string)
}
```

**✅ Input Trimming:** Service methods trim inputs before validation - handles leading/trailing whitespace gracefully.

**✅ UUID v4 Generation:** Native `crypto.randomUUID()` - no external dependency.

**✅ Export Formats:**
- **JSON:** Machine-readable with metadata (exportedAt, count)
- **Markdown:** Human-readable with headers, tags as hashtags, separators

**✅ Database Lifecycle:** Automatic initialization/shutdown per command execution.

### CLI Usage Examples

```bash
# Add a note
note-cli add -t "Meeting Notes" -c "Discussed Q3 roadmap" --tags work,planning

# Search notes
note-cli search "roadmap" --limit 5

# List notes with pagination
note-cli list --limit 10 --offset 20

# Export to file
note-cli export --format markdown --output ./notes-backup.md

# Export to stdout (pipe to other tools)
note-cli export --format json | jq '.count'
```

### File Structure

```
src/cli/
├── index.ts              # Entry point, Commander.js setup
├── service.ts            # NoteService with validation
└── commands/
    ├── index.ts          # Barrel exports
    ├── add.ts            # Create note command
    ├── search.ts         # FTS search command
    ├── list.ts           # List/paginate command
    └── export.ts         # Export JSON/Markdown command
test/cli.spec.ts          # 44 comprehensive tests
```

---

## Release: Database Layer Foundation (v1.0.0)

**Status:** ✅ Completed  
**Date:** 2026-04-27  
**PRD:** [PRD: SQLite Database Layer with FTS5](./prd_wf_1777260940249_database_layer.md)

### Summary

Core database infrastructure for the knowledge capture system, providing reliable SQLite connectivity, full-text search capability via FTS5 virtual tables, schema versioning through migrations, parameterized query support, and resilience against concurrent access.

### Acceptance Criteria (All Passed - 63/63 tests)

| # | Criterion | Status |
|---|-----------|--------|
| 1 | Fresh database initializes notes table with correct schema (id TEXT PRIMARY KEY, title TEXT NOT NULL, content TEXT, created_at DATETIME, updated_at DATETIME) | ✅ |
| 2 | Migration runner creates FTS5 virtual table with `content_rowid=rowid` indexing title and content columns | ✅ |
| 3 | External triggers automatically synchronize FTS5 index on INSERT/UPDATE/DELETE | ✅ |
| 4 | Migration system tracks versions in `_migrations` table with checksums, skips already-applied | ✅ |
| 5 | All queries use parameterized statements to prevent SQL injection | ✅ |
| 6 | `repo.search()` returns BM25 relevance-ranked search results | ✅ |
| 7 | `DatabaseConnectionError` provides specific codes, recoverable flags, and npm install hints | ✅ |
| 8 | Exponential backoff retry (2^attempt * 100ms) for SQLITE_BUSY errors | ✅ |

### Key Technical Outcomes

**✅ FTS5 Implementation Pattern:** External triggers with `content_rowid=rowid` (not `content=notes` syntax)
- INSERT trigger: Direct insert into notes_fts
- UPDATE trigger: DELETE+INSERT pattern (required for content_rowid tables)
- DELETE trigger: Direct delete from notes_fts

**✅ Error Handling Framework:** `DatabaseConnectionError` with standardized codes
- `SQLITE_MODULE_NOT_FOUND` → Auto-appends "npm install better-sqlite3" guidance
- `SQLITE_BUSY` → Includes retry count, uses exponential backoff
- `SQLITE_FTS5_NOT_AVAILABLE` → Clear message about FTS5 requirement
- `SQLITE_NOT_INITIALIZED` → Marked recoverable with initialization hint

**✅ Security:** Parameterized queries throughout via `better-sqlite3` prepared statements

**✅ Concurrency:** WAL mode enabled, exponential backoff for locked database scenarios

### Files Delivered

```
src/database/
├── index.ts                  # Module exports, initialization orchestration
├── connection.ts             # Connection management, retry logic, errors
├── repository.ts             # NoteRepository CRUD + FTS search
└── migrations/
    ├── runner.ts             # Migration execution engine
    └── definitions.ts        # Schema migrations (4 versions)

test/database.spec.ts         # 63 comprehensive tests
```

---

## System Architecture

### Data Model

```typescript
interface Note {
  id: string;           // UUID v4
  title: string;        // Max 255 chars, NOT NULL
  content: string;      // Max 10000 chars
  tags: string[];       // Array of tag strings
  createdAt: Date;
  updatedAt: Date;
}
```

### Database Schema

#### notes
| Column | Type | Constraints |
|--------|------|-------------|
| id | TEXT | PRIMARY KEY |
| title | TEXT | NOT NULL |
| content | TEXT | - |
| created_at | DATETIME | DEFAULT CURRENT_TIMESTAMP |
| updated_at | DATETIME | DEFAULT CURRENT_TIMESTAMP |

#### notes_fts (Virtual FTS5 Table)
- Indexes: `title`, `content`
- Config: `content_rowid=rowid`, `prefix='2 3 4'`
- Synced via triggers: `notes_fts_insert`, `notes_fts_update`, `notes_fts_delete`

#### tags & note_tags (Junction)
- Many-to-many relationship support
- Foreign key constraints with CASCADE DELETE

#### _migrations
| Column | Type | Description |
|--------|------|-------------|
| version | INTEGER | PRIMARY KEY, schema version |
| name | TEXT | Migration identifier |
| applied_at | DATETIME | Timestamp |
| checksum | TEXT | Migration content hash |

### Technical Stack

| Component | Technology |
|-----------|------------|
| Runtime | Node.js 18+ |
| Language | TypeScript 5.x |
| Database | SQLite 3.x |
| Driver | better-sqlite3 |
| Testing | Vitest |
| CLI | Commander.js |

---

## Upcoming Work

### Future: Enhanced Tag Management
**Goal:** Advanced tag queries and tag cloud functionality

**Planned Features:**
- `tag list` - Show all tags with note counts
- `tag rename` - Mass rename tags across notes
- `tag merge` - Combine two tags into one
- Tag autocomplete in CLI

### Future: Note Import/Export Formats
**Goal:** Interoperability with external tools

**Planned Features:**
- Import from Markdown files (Obsidian, Notion export)
- Import from JSON (API compatibility)
- Export to CSV for spreadsheet analysis
- PDF export with styling

---

## Historical Requirements (Original)

### Core Features

#### 1. Note Storage ✅
- Store notes with title, content, and automatic timestamp
- Generate unique IDs for each note (UUID)
- Persist to local SQLite database (local-first)

#### 2. Tagging System ✅
- Add multiple tags to each note
- Create tags on-the-fly
- Search notes by tags

#### 3. Full-Text Search ✅
- Search through note titles and content
- Case-insensitive search
- Return matching notes sorted by relevance (BM25)

#### 4. CLI Interface ✅
- `add "Note title" "Content here" --tags tag1,tag2`
- `search "keyword"`
- `list --limit N --offset M`
- `export --format markdown` (export all notes)

#### 5. Data Integrity ✅
- Handle special characters in content (quotes, newlines)
- Prevent SQL injection (parameterized queries)
- Validate input (empty titles not allowed, max lengths enforced)

### High-Risk Items

| Risk | Status | Mitigation |
|------|--------|------------|
| Multi-byte characters in titles/content | ✅ Resolved | UTF-8 encoding in SQLite, tested with Unicode |
| Unicode handling for FTS | ✅ Resolved | FTS5 prefix matching, Unicode support in queries |
| SQLite_BUSY on rapid commands | ✅ Resolved | WAL mode + exponential backoff retry |
| Database file location | ✅ Resolved | Uses `~/.knowledge-capture/` directory |
| CLI validation edge cases | ✅ Resolved | Service-layer validation with specific error codes |

### Out of Scope (Confirmed)
- GUI/Web interface
- Cloud sync
- Encryption
- Import from other formats
- Rich text formatting
- Collaboration/multi-user

---

**Last Updated:** 2026-04-27  
**Maintained by:** Tech Writer Agent (jarvis-tech-writer)
