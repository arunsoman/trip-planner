# Personal Knowledge Capture System - Requirements

## Overview

This document tracks all functional requirements for the Personal Knowledge Capture System, organized by release.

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
  title: string;        // Max 200 chars, NOT NULL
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
| CLI | Commander.js (pending) |

---

## Upcoming Work

### Next: CLI Interface Layer
**Goal:** Build interactive command-line interface for note management

**Planned Features:**
- `add "Note title" "Content here" --tags tag1,tag2`
- `search "keyword"` (leveraging existing FTS5)
- `list --tag work` (filter by tag)
- `export --format markdown`

**Dependencies:** Database layer (✅ complete)

### Future: Advanced Search & Tagging
**Goal:** Enhanced search with filters, tag management

**Planned Features:**
- Multi-tag filtering (AND/OR logic)
- Search result pagination
- Tag autocomplete
- Saved searches

---

## Historical Requirements (Original)

### Core Features

#### 1. Note Storage ✅
- Store notes with title, content, and automatic timestamp
- Generate unique IDs for each note (UUID)
- Persist to local SQLite database (local-first)

#### 2. Tagging System ⏳
- Add multiple tags to each note
- Create tags on-the-fly
- Search notes by tags

#### 3. Full-Text Search ✅
- Search through note titles and content
- Case-insensitive search
- Return matching notes sorted by relevance (BM25)

#### 4. CLI Interface ⏳
- `add "Note title" "Content here" --tags tag1,tag2`
- `search "keyword"`
- `list --tag work` (filter by tag)
- `export --format markdown` (export all notes)

#### 5. Data Integrity ✅
- Handle special characters in content (quotes, newlines)
- Prevent SQL injection (parameterized queries)
- Validate input (empty titles not allowed)

### High-Risk Items

| Risk | Status | Mitigation |
|------|--------|------------|
| Multi-byte characters in titles/content | ✅ Resolved | UTF-8 encoding in SQLite, tested with Unicode |
| Unicode handling for FTS | ✅ Resolved | FTS5 prefix matching, Unicode support in queries |
| SQLite_BUSY on rapid commands | ✅ Resolved | WAL mode + exponential backoff retry |
| Database file location | ✅ Resolved | Uses `~/.knowledge-capture/` directory |

### Out of Scope (Confirmed)
- GUI/Web interface
- Cloud sync
- Encryption
- Import from other formats
- Rich text formatting

---

**Last Updated:** 2026-04-27  
**Maintained by:** Tech Writer Agent (jarvis-tech-writer)
