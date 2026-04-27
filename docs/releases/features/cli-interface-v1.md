# Feature: CLI Interface Layer

**Classification:** New Feature  
**Date:** 2026-04-27  
**Workflow:** wf_1777262175615_cli_interface  
**Version:** v1

## Requirement

Build interactive command-line interface for note management with four core commands: add, search, list, and export. Commands must be parsed via Commander.js with argument validation and formatted output display.

_Original request:_ [CLI Commands] Define and parse CLI commands (add, search, list, export) using Commander.js, handle argument validation and display output.

## Context

The CLI layer provides the user-facing interface for the Personal Knowledge Capture System, wrapping the database layer with validation and user-friendly formatting. This is a new feature building on the existing Database Layer Foundation (v1.0.0).

**Assumptions made during analysis:**
- Users prefer required options (--title, --content) over positional arguments for clarity
- Export should default to stdout for Unix-style composability
- Empty result sets should display a friendly message rather than silent exit with error

**Clarifications resolved:**
- `export` defaults to stdout, with `--output` for file persistence
- `list` with no notes prints "No notes found." and exits cleanly (code 0)
- Command names use lowercase (add, search, list, export) for consistency

## Screenshots

_Test Results (44 tests passed):_
```
[test] Tests (vitest): PASS
✓ CLI - NoteService › createNote
✓ CLI - NoteService › searchNotes
✓ CLI - NoteService › listNotes
✓ CLI - NoteService › exportNotes
✓ CLI - NoteServiceError
```

## Behaviour

### Commands Available

| Command | Description | Example |
|---------|-------------|---------|
| `add` | Create note with title, content, optional tags | `note-cli add -t "Title" -c "Content" --tags a,b` |
| `search` | FTS5 search with result limit | `note-cli search "keyword" --limit 10` |
| `list` | Paginated listing with tags | `note-cli list --limit 20 --offset 0` |
| `export` | Export to JSON or Markdown | `note-cli export --format markdown --output ./backup.md` |

### API / Interface Changes

| Component | Type | Interface |
|-----------|------|-----------|
| NoteService | Service | `createNote(input)`, `searchNotes(options)`, `listNotes(options)`, `exportNotes(options)` |
| NoteServiceError | Error | `new NoteServiceError(message, code, field?)` |

### Acceptance Criteria

| # | Criterion | Status | Evidence |
|---|-----------|--------|----------|
| 1 | Given valid title and content, creates note successfully | ✅ Passed | cli.spec.ts createNote success test |
| 2 | Given empty title, throws TITLE_REQUIRED error with field info | ✅ Passed | cli.spec.ts validation test |
| 3 | Given title >255 chars, throws TITLE_TOO_LONG error | ✅ Passed | cli.spec.ts boundary test at 255/256 |
| 4 | Given content >10000 chars, throws CONTENT_TOO_LONG error | ✅ Passed | cli.spec.ts boundary test at 10000/10001 |
| 5 | Given tags, associates them with created note | ✅ Passed | cli.spec.ts tag association test |
| 6 | Given search query, finds matching notes | ✅ Passed | cli.spec.ts searchNotes test |
| 7 | Given empty query, throws QUERY_REQUIRED error | ✅ Passed | cli.spec.ts query validation test |
| 8 | Given limit option, returns limited results | ✅ Passed | cli.spec.ts limit option test |
| 9 | Given offset option, paginates results correctly | ✅ Passed | cli.spec.ts pagination test |
| 10 | Given export format 'json', returns properly structured JSON | ✅ Passed | cli.spec.ts JSON export test |
| 11 | Given export format 'markdown', returns formatted Markdown document | ✅ Passed | cli.spec.ts Markdown export test |

## Files Affected

| File | Action | Rationale |
|------|--------|-----------|
| `src/cli/index.ts` | Created | CLI entry point with Commander.js program setup |
| `src/cli/service.ts` | Created | NoteService with validation rules and business logic |
| `src/cli/commands/index.ts` | Created | Command barrel exports |
| `src/cli/commands/add.ts` | Created | Add command implementation |
| `src/cli/commands/search.ts` | Created | Search command with FTS5 |
| `src/cli/commands/list.ts` | Created | List command with pagination |
| `src/cli/commands/export.ts` | Created | Export command with format options |
| `test/cli.spec.ts` | Created | 44-test comprehensive suite |
| `package.json` | Updated | Added bin entrypoint for note-cli |

## Technical Notes

**Service-Layer Validation Pattern:** All validation happens in NoteService before repository calls:
- Errors collected in array first (allows multiple validation failures)
- UUID v4 via `crypto.randomUUID()`
- Inputs trimmed before validation
- NoteServiceError with code and field for programmatic handling

**Commander.js Patterns:**
- `requiredOption()` for mandatory fields
- Custom parser for tags: `(value) => value.split(',').map(t => t.trim())`
- `.action()` handler with async/await and try/catch
- `program.on('command:*')` for unknown command handling

**Database Lifecycle:**
```typescript
await initializeDatabase();  // Start of command
// ... service operations ...
shutdownDatabase();          // Finally block
```
