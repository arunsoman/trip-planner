# Product Requirement: SQLite Database Layer with FTS5

**Classification:** New Feature  
**Date:** 2026-04-27  
**Workflow:** wf_1777260940249_database_layer  
**Version:** v1

## Overview

Initialize SQLite database with notes table, FTS5 virtual table with external triggers for full-text search, migration system with checksum tracking, and connection retry logic for SQLITE_BUSY.

_Original request:_ [Database Setup] Initialize SQLite database, create tables for notes and FTS, provide connection with retry logic for SQLITE_BUSY.

## Context

The database layer is the foundational component of the Knowledge Capture System. It requires:
- Reliable SQLite connectivity with graceful error handling
- Full-text search capability via FTS5 virtual tables
- Schema versioning through a migration system
- Protection against SQL injection through parameterized queries
- Resilience against concurrent access with exponential backoff retry logic

**Assumptions made during analysis:**
- Users have Node.js environment with ability to install native dependencies
- Database will be stored in user's home directory for persistence
- WAL mode is preferred for better concurrency
- FTS5 extension is available in the SQLite build

**Clarifications resolved:**
- FTS5 virtual tables require external triggers with `content_rowid=rowid` - cannot use `content=notes` syntax
- UPDATE triggers must use DELETE+INSERT pattern since `content_rowid` tables don't support direct UPDATE
- Migration runner skips version gaps instead of throwing errors

## Key Technical Lessons Learned

**[KEY LESSON]** FTS5 virtual tables with `content_rowid=rowid` require explicit external triggers (INSERT, UPDATE, DELETE) to synchronize with the base table. The `content_rowid` approach differs from the `content='table'` syntax:
- With `content='notes'`: FTS5 auto-maintains the index, but has limitations
- With `content_rowid=rowid`: Full control via triggers, but UPDATE requires DELETE+INSERT pattern
- DO NOT use `UPDATE notes_fts SET ...` - it will fail with "cannot update generated column"
- Instead: `DELETE FROM notes_fts WHERE rowid=old.rowid; INSERT INTO notes_fts(...) VALUES(...)`

**[KEY LESSON]** DatabaseConnectionError must auto-append `'npm install better-sqlite3'` guidance for `SQLITE_MODULE_NOT_FOUND` error code. Native module loading errors are common and users need clear remediation steps.

**[KEY LESSON]** FTS5 query sanitization must remove/hyphen and other operator characters (`=`, `&`, `|`, `<`, `>`, `-`) that cause syntax errors when misused in MATCH expressions.

---

## Functionality

- Initialize SQLite database with configurable path and connection options
- Create notes table with UUID primary key and timestamp tracking
- Create FTS5 virtual table with `content_rowid=rowid` and `prefix='2 3 4'` for efficient prefix matching
- Synchronize FTS index via external triggers (INSERT, UPDATE with DELETE+INSERT, DELETE)
- Run schema migrations with version tracking and checksum validation
- Execute all queries via parameterized statements to prevent SQL injection
- Perform BM25-ranked full-text search via repository method
- Handle connection errors with specific error codes and recovery hints
- Retry locked database connections with exponential backoff (2^attempt * 100ms)

---

## Specification

### Database Schema

#### `notes` Table
| Column | Type | Constraints |
|--------|------|-------------|
| `id` | TEXT | PRIMARY KEY |
| `title` | TEXT | NOT NULL |
| `content` | TEXT | nullable |
| `created_at` | DATETIME | DEFAULT CURRENT_TIMESTAMP |
| `updated_at` | DATETIME | DEFAULT CURRENT_TIMESTAMP |

**Index:** `idx_notes_created_at` on `created_at` column

#### `notes_fts` Virtual Table
```sql
CREATE VIRTUAL TABLE notes_fts USING fts5(
  title,
  content,
  content_rowid=rowid,
  prefix='2 3 4'
);
```

**External Triggers:**
```sql
-- INSERT trigger
CREATE TRIGGER notes_fts_insert 
AFTER INSERT ON notes
BEGIN
  INSERT INTO notes_fts(rowid, title, content) 
  VALUES (new.rowid, new.title, new.content);
END;

-- UPDATE trigger (DELETE+INSERT pattern required for content_rowid)
CREATE TRIGGER notes_fts_update
AFTER UPDATE ON notes
BEGIN
  DELETE FROM notes_fts WHERE rowid = old.rowid;
  INSERT INTO notes_fts(rowid, title, content) 
  VALUES (new.rowid, new.title, new.content);
END;

-- DELETE trigger
CREATE TRIGGER notes_fts_delete
AFTER DELETE ON notes
BEGIN
  DELETE FROM notes_fts WHERE rowid = old.rowid;
END;
```

#### `_migrations` Table
| Column | Type | Constraints |
|--------|------|-------------|
| `version` | INTEGER | PRIMARY KEY |
| `name` | TEXT | NOT NULL |
| `applied_at` | DATETIME | DEFAULT CURRENT_TIMESTAMP |
| `checksum` | TEXT | nullable |

**Index:** `idx_migrations_applied_at` on `applied_at` column

### Connection Configuration

| Setting | Default | Description |
|---------|---------|-------------|
| `databasePath` | `~/.knowledge-capture/notes.db` | Location of SQLite file |
| `timeout` | 5000ms | Query timeout |
| `retries` | 3 | Max retry attempts for BUSY errors |

### Exponential Backoff Formula
```
delay = Math.pow(2, attempt) * 100 // ms
```
| Attempt | Delay |
|---------|-------|
| 0 | 100ms |
| 1 | 200ms |
| 2 | 400ms |
| 3 | 800ms |

### Error Codes

| Code | Recoverable | Message Hint |
|------|-------------|--------------|
| `SQLITE_MODULE_NOT_FOUND` | No | Auto-appends "npm install better-sqlite3" |
| `SQLITE_BUSY` | No | Includes retry count in message |
| `SQLITE_FTS5_NOT_AVAILABLE` | No | FTS5 extension required for search |
| `SQLITE_NOT_INITIALIZED` | Yes | Call initializeConnection() first |
| `MIGRATION_FAILED` | No | Migration version and name included |
| `SQLITE_DIR_CREATE_FAILED` | No | Failed to create database directory |

---

## Acceptance Criteria Results

| # | Criterion | Status | Evidence |
|---|-----------|--------|----------|
| 1 | Fresh DB creates notes table with correct columns (id TEXT PRIMARY KEY, title TEXT NOT NULL, content TEXT, created_at DATETIME, updated_at DATETIME) | ✅ Passed | Schema verification tests in database.spec.ts lines 42-85 |
| 2 | Migration runner creates notes_fts FTS5 virtual table with content_rowid=rowid indexing title and content | ✅ Passed | FTS5 schema tests lines 103-145, prefix='2 3 4' configuration verified |
| 3 | External triggers sync FTS on INSERT/UPDATE/DELETE | ✅ Passed | Trigger verification lines 156-259, DELETE+INSERT pattern confirmed for UPDATE |
| 4 | Migration system tracks versions in _migrations table with checksums, skips already-applied | ✅ Passed | Migration tests lines 270-339, idempotency verified |
| 5 | Parameterized statements prevent SQL injection | ✅ Passed | SQL injection tests lines 350-439, malicious inputs handled safely |
| 6 | repo.search() returns BM25-ranked results | ✅ Passed | FTS search tests lines 450-512, relevance ranking verified |
| 7 | DatabaseConnectionError with codes, recoverable flags, npm install hints | ✅ Passed | Error handling tests lines 523-601, all error codes verified |
| 8 | Exponential backoff retry for SQLITE_BUSY (2^attempt * 100ms) | ✅ Passed | Retry logic tests lines 612-648, timing formula verified |

**Test Summary:** 63 tests passed, 0 failed

---

## Technical Stack

| Layer | Technology | Version |
|-------|------------|---------|
| Runtime | Node.js | 18+ |
| Language | TypeScript | 5.x |
| Database | SQLite | 3.x |
| SQLite Driver | better-sqlite3 | Latest |
| Testing | Vitest | Latest |

---

## Files Affected

| File | Action | Rationale |
|------|--------|-----------|
| `src/database/index.ts` | Created | Main database module exports, initialization orchestration |
| `src/database/connection.ts` | Created | Connection management, singleton pattern, retry logic, DatabaseConnectionError class |
| `src/database/repository.ts` | Created | NoteRepository class with CRUD and FTS search operations |
| `src/database/migrations/runner.ts` | Created | Migration execution engine with transaction support |
| `src/database/migrations/definitions.ts` | Created | Migration definitions including FTS5 triggers and tables schema |
| `test/database.spec.ts` | Created | Comprehensive 63-test suite covering all 8 acceptance criteria |

---

## Version History

| Version | Date | Summary |
|---------|------|---------|
| v1 | 2026-04-27 | Initial database layer with FTS5, migrations, error handling, retry logic |

---

## Screenshots/Validation

**Test Results:**
```
[compile] Preflight (typescript): PASS
[test] Tests (vitest): PASS (63 tests)
```

**Coverage Areas:**
- Schema verification: id TEXT PRIMARY KEY, title TEXT NOT NULL, content TEXT, DATETIME columns
- FTS5 virtual table: content_rowid=rowid with prefix='2 3 4'
- External triggers: notes_fts_insert, notes_fts_update (DELETE+INSERT), notes_fts_delete
- Migration system: _migrations table with version tracking and checksums
- Parameterized queries: All INSERT, UPDATE, DELETE, SELECT use ? placeholders
- FTS5 BM25 search: repo.search() with MATCH query and relevance ranking
- DatabaseConnectionError: Specific codes with npm install hints for MODULE_NOT_FOUND
- Exponential backoff: 2^attempt * 100ms retry logic for SQLITE_BUSY
