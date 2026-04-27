# Product Requirement: CLI Interface Layer

**Classification:** New Feature  
**Date:** 2026-04-27  
**Workflow:** wf_1777262175615_cli_interface  
**Version:** v1

## Overview

Define and parse CLI commands (add, search, list, export) using Commander.js with argument validation, service-layer business rules, and formatted output display. This CLI layer provides the user-facing interface for the Personal Knowledge Capture System, wrapping the database layer with validation and user-friendly formatting.

_Original request:_ [CLI Commands] Define and parse CLI commands (add, search, list, export) using Commander.js, handle argument validation and display output.

## Context

The CLI layer is the user-facing component that sits atop the database layer, providing:
- Command-line interface with intuitive commands for note management
- Service-layer validation with specific error codes (TITLE_REQUIRED, TITLE_TOO_LONG, CONTENT_TOO_LONG, QUERY_REQUIRED)
- Consistent error handling with field-specific information for programmatic error handling
- Multiple export formats (JSON for data interchange, Markdown for human-readable documents)
- Pagination support for large note collections

**Assumptions made during analysis:**
- Users prefer required options (--title, --content) over positional arguments for clarity
- Export should default to stdout for Unix-style composability, with optional --output for file persistence
- Empty result sets should display a friendly message rather than silent exit with error
- DEBUG environment variable should enable stack traces for developer troubleshooting

**Clarifications resolved:**
- `export` defaults to stdout (enables piping to other tools), with `--output` for file persistence
- `list` with no notes prints "No notes found." message and exits cleanly (code 0)
- Command names use lowercase (add, search, list, export) for consistency

## Key Technical Lessons Learned

**[KEY LESSON]** Service-layer validation pattern: Wrap repository with business rule validation before DB calls. ValidationError with specific codes (TITLE_REQUIRED, TITLE_TOO_LONG, CONTENT_TOO_LONG, QUERY_REQUIRED) and field names enables programmatic error handling.

**[KEY LESSON]** UUID v4 generation via `crypto.randomUUID()` - standard Web Crypto API, no external dependency needed.

**[KEY LESSON]** Commander.js requiredOption() pattern for CLI arguments - enforces presence at framework level but still needs runtime validation for empty/whitespace values.

**[KEY LESSON]** Service methods must trim inputs before validation - test inputs with leading/trailing whitespace should be handled correctly.

---

## Functionality

- Parse CLI commands using Commander.js with version-aware help system
- `add` command: Create notes with required title/content, optional tags (--tags tag1,tag2)
- `search` command: Full-text search via FTS5 with optional result limiting (--limit N)
- `list` command: Paginated listing with limit/offset options, displays tags inline
- `export` command: Export all notes to JSON or Markdown format, stdout or file output
- Service-layer validation with specific error codes before repository calls
- Consistent error formatting: `Error: {message} ({code})` for programmatic parsing
- Automatic database lifecycle management (initialize on command start, shutdown on completion)

---

## Specification

### CLI Commands

#### `add` - Create a New Note

```bash
note-cli add -t "Note Title" -c "Note content here" --tags work,urgent
```

| Option | Required | Description |
|--------|----------|-------------|
| `-t, --title <title>` | ✅ | Note title (max 255 chars) |
| `-c, --content <content>` | ✅ | Note content (max 10000 chars) |
| `--tags <tags>` | ❌ | Comma-separated tags (parsed with `.split(',').map(t => t.trim())`) |

**Output:**
```
✓ Note created successfully

ID: {uuid}
Title: {title}
Tags: {tag1, tag2} or (none)
Created: {ISO timestamp}
```

**Validation Errors:**
| Code | Field | Condition |
|------|-------|-----------|
| TITLE_REQUIRED | title | Empty or whitespace-only after trim |
| TITLE_TOO_LONG | title | Length > 255 characters |
| CONTENT_TOO_LONG | content | Length > 10000 characters |

#### `search` - Full-Text Search

```bash
note-cli search "keyword" --limit 10
```

| Argument | Description |
|----------|-------------|
| `<query>` | Search string (required, supports FTS5 MATCH syntax) |

| Option | Default | Description |
|--------|---------|-------------|
| `-l, --limit <number>` | 10 | Maximum results to display |

**Output:**
```
Found {N} note(s):

[{id}] {title}
    {content preview (100 chars max)}...
    Updated: {local datetime}
```

**Validation Errors:**
| Code | Field | Condition |
|------|-------|-----------|
| QUERY_REQUIRED | query | Empty or whitespace-only query |

#### `list` - List All Notes

```bash
note-cli list --limit 20 --offset 0
```

| Option | Default | Description |
|--------|---------|-------------|
| `-l, --limit <number>` | all | Maximum notes to display |
| `-o, --offset <number>` | 0 | Number of notes to skip |

**Output:**
```
{N} note(s):

1. [{id}] {title} [{tag1, tag2}]
   {content preview (80 chars max)}
   Updated: {local datetime}

2. [{id}] {title} [(none)]
   {content preview}
   Updated: {local datetime}
```

**Empty State:**
```
No notes found.
```

#### `export` - Export Notes

```bash
note-cli export --format json --output ./backup.json
note-cli export --format markdown              # outputs to stdout
```

| Option | Default | Description |
|--------|---------|-------------|
| `-f, --format <format>` | json | Export format: `json` or `markdown` |
| `-o, --output <path>` | stdout | Output file path (optional) |

**JSON Format:**
```json
{
  "exportedAt": "2026-04-27T10:00:00.000Z",
  "count": 2,
  "notes": [
    {
      "id": "...",
      "title": "Note Title",
      "content": "...",
      "tags": ["work"],
      "createdAt": "...",
      "updatedAt": "..."
    }
  ]
}
```

**Markdown Format:**
```markdown
# Notes Export

*Exported at: 2026-04-27T10:00:00.000Z*
*Total notes: 2*

---

## Note Title

**Tags:** #work, #urgent

Note content here...

*Created: ... | Updated: ...*

---
```

### Service Layer Architecture

```
CLI Entry (index.ts)
    ↓
Command Handler (commands/*.ts)
    ↓
NoteService (service.ts) ← Validation happens here
    ↓
NoteRepository (database/repository.ts)
```

**NoteService Validation Rules:**

| Method | Validation Rules |
|--------|-------------------|
| `createNote` | TITLE_REQUIRED, TITLE_TOO_LONG, CONTENT_TOO_LONG |
| `searchNotes` | QUERY_REQUIRED |
| `listNotes` | No validation (pagination applied) |
| `exportNotes` | No validation (format validated in command) |

**NoteServiceError Pattern:**
```typescript
class NoteServiceError extends Error {
  constructor(
    message: string,
    public code: string,        // e.g., 'TITLE_REQUIRED'
    public field?: string      // e.g., 'title'
  ) {}
}
```

### Error Handling

**CLI Error Output Format:**
```
Error: title: Title is required (TITLE_REQUIRED)
```

**Exit Codes:**
| Code | Meaning |
|------|---------|
| 0 | Success or empty result set |
| 1 | Validation error or unexpected exception |

**Debug Mode:**
Set `DEBUG=1` environment variable to include stack traces:
```
Error: title: Title is required (TITLE_REQUIRED)
NoteServiceError: title: Title is required
    at NoteService.createNote (...)
    at ...
```

---

## Acceptance Criteria Results

| # | Criterion | Status | Evidence |
|---|-----------|--------|----------|
| 1 | Given valid title and content, creates note successfully | ✅ Passed | cli.spec.ts lines 24-44, mock repository verified |
| 2 | Given empty title, throws TITLE_REQUIRED error with field info | ✅ Passed | cli.spec.ts lines 82-94, error.code and error.field verified |
| 3 | Given title >255 chars, throws TITLE_TOO_LONG error | ✅ Passed | cli.spec.ts lines 95-107, boundary at 255/256 chars |
| 4 | Given content >10000 chars, throws CONTENT_TOO_LONG error | ✅ Passed | cli.spec.ts lines 108-120, boundary at 10000/10001 chars |
| 5 | Given tags, associates them with created note | ✅ Passed | cli.spec.ts lines 45-63, addTags repository call verified |
| 6 | Given search query, finds matching notes | ✅ Passed | cli.spec.ts lines 191-207, repo.search called with query |
| 7 | Given empty query, throws QUERY_REQUIRED error | ✅ Passed | cli.spec.ts lines 228-250, whitespace-only also rejected |
| 8 | Given limit option, returns limited results | ✅ Passed | cli.spec.ts lines 208-227, slice(0, limit) applied |
| 9 | Given offset option, paginates results correctly | ✅ Passed | cli.spec.ts lines 295-312, slice(offset, offset+limit) |
| 10 | Given export format 'json', returns properly structured JSON | ✅ Passed | cli.spec.ts lines 361-385, schema validation |
| 11 | Given export format 'markdown', returns formatted Markdown document | ✅ Passed | cli.spec.ts lines 386-406, header, tags, separators verified |

**Test Summary:** 44 tests passed, 0 failed

---

## Technical Stack

| Layer | Technology | Version |
|-------|------------|---------|
| Runtime | Node.js | 18+ |
| Language | TypeScript | 5.x |
| CLI Framework | Commander.js | ^14.0.3 |
| Database | SQLite | 3.x |
| SQLite Driver | better-sqlite3 | ^12.0.0 |
| Testing | Vitest | ^4.1.5 |
| UUID Generation | crypto.randomUUID | Native Web Crypto |

---

## Files Affected

| File | Action | Rationale |
|------|--------|-----------|
| `src/cli/index.ts` | Created | CLI entry point, Commander.js program setup, command registration |
| `src/cli/service.ts` | Created | NoteService with validation rules, business logic, export formatting |
| `src/cli/commands/index.ts` | Created | Command module exports barrel file |
| `src/cli/commands/add.ts` | Created | Add command implementation with required options |
| `src/cli/commands/search.ts` | Created | Search command with FTS5 integration |
| `src/cli/commands/list.ts` | Created | List command with pagination support |
| `src/cli/commands/export.ts` | Created | Export command with JSON/Markdown output |
| `test/cli.spec.ts` | Created | 44-test comprehensive suite covering all validation and functionality |
| `package.json` | Updated | Added `bin: { "note-cli": "./dist/cli/index.js" }` entrypoint |

---

## Version History

| Version | Date | Summary |
|---------|------|---------|
| v1 | 2026-04-27 | Initial CLI interface with add, search, list, export commands, service-layer validation, and Commander.js integration |

---

## Screenshots/Validation

**Test Results:**
```
[compile] Preflight (typescript): PASS
[test] Tests (vitest): PASS (44 tests)
```

**Coverage Areas:**
- NoteService.createNote validation: TITLE_REQUIRED, TITLE_TOO_LONG, CONTENT_TOO_LONG
- NoteService.createNote success: UUID generation, tag association, trimming
- NoteService.searchNotes: query validation, result limiting, FTS5 integration
- NoteService.listNotes: pagination with limit/offset, tag fetching
- NoteService.exportNotes: JSON and Markdown format generation
- NoteServiceError: error construction with code and field metadata
