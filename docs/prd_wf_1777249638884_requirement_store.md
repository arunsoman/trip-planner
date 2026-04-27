# Product Requirements Document: Requirement Store with JSON Persistence and Versioning

**Classification:** New Feature  
**Date:** 2026-04-27  
**Workflow:** wf_1777249638884_requirement_store  
**Version:** v1.0.0

---

## Overview

A comprehensive TypeScript-based persistence layer for structured requirement models that provides JSON file storage, automatic versioning with unique IDs, full CRUD operations, soft-delete capability, structured diff comparison, and complete version ancestry tracking.

_Original request:_ Persist, version, and provide CRUD operations for structured requirements.

---

## Context

This feature builds upon the existing RequirementsParser framework to provide persistent storage for requirement models. The store enables version-controlled requirement management with local-first JSON file storage, supporting requirement evolution tracking, audit trails, and historical comparison capabilities.

**Classification Rationale:** This is a new feature that adds an entirely new subsystem (store module) to the requirements toolkit. It does not modify existing parser functionality but rather provides a persistence layer that consumes the parser's output.

**Assumptions:**
- Local-first storage approach via JSON files (per existing `requirements.md` constraints)
- File system access is available (Node.js environment)
- Concurrent access to the same directory is handled via manifest-based synchronization
- Version ancestry is linear (parent-child relationships, not branching)

**Clarifications resolved:**
- Soft-delete approach chosen over hard-delete to preserve audit history
- Version IDs are auto-generated (not user-provided) for uniqueness guarantees
- Version numbers are sequential integers alongside unique IDs for human readability
- History traversal supports circular reference detection for safety

---

## Screenshots

N/A - This is a backend library feature with programmatic API only. Verification through test output.

---

## Functionality

The RequirementStore provides comprehensive persistence capabilities:

1. **JSON File Persistence**: Stores requirement models as individual JSON files with automatic date serialization
2. **Auto-Generated Version IDs**: Creates unique version identifiers using timestamp + random suffix pattern
3. **Sequential Version Numbers**: Human-readable incrementing integers for each saved version
4. **CRUD Operations**: Full Create (save), Read (load), Update (with versioning), Delete (soft-delete)
5. **Soft-Delete Support**: Marks versions as deleted without removing data, excluded from list() results
6. **Version Ancestry Tracking**: Maintains parent-child relationships showing version lineage
7. **Structured Diff**: Compares two versions showing added, removed, modified, and unchanged items across acceptanceCriteria, constraints, and highRiskItems
8. **Complete History Retrieval**: Traverses ancestry chain from initial version to any descendant
9. **Manifest-Based Index**: Uses `.manifest.json` for fast lookup and cross-session persistence
10. **Initialization Guard**: All operations require explicit initialization with error handling

---

## Specification

### API Interface

| Component | Method | Input | Output | Description |
|-----------|--------|-------|--------|-------------|
| RequirementStore | initialize(config) | StoreConfig | Promise<void> | Initialize store with directory path |
| RequirementStore | save(model) | RequirementModel | SaveResult | Save new version and return versionId |
| RequirementStore | load(versionId) | string | RequirementModel | Load requirement by version ID |
| RequirementStore | update(versionId, changes) | string, Partial<RequirementModel> | SaveResult | Create new version from existing |
| RequirementStore | delete(versionId) | string | Promise<void> | Soft-delete a version |
| RequirementStore | list() | - | VersionSummary[] | List all non-deleted versions |
| RequirementStore | diff(v1, v2) | string, string | VersionDiff | Structured diff between versions |
| RequirementStore | getHistory(versionId) | string | VersionSummary[] | Ancestry chain from initial to current |

### Data Structures

```typescript
interface VersionedRequirementModel extends RequirementModel {
  versionId: string;           // e.g., "v-lzvn4k3d-7xqpw5j9"
  parentVersionId: string | null;  // null for initial versions
  createdAt: Date;
  deletedAt: Date | null;      // null if not deleted
  versionNumber: number;        // 1, 2, 3...
}

interface SaveResult {
  versionId: string;
  versionNumber: number;
}

interface VersionSummary {
  versionId: string;
  versionNumber: number;
  createdAt: Date;
  projectName: string;
}

interface VersionDiff {
  versionId1: string;
  versionId2: string;
  acceptanceCriteria: DiffEntry[];
  constraints: DiffEntry[];
  highRiskItems: DiffEntry[];
}

interface DiffEntry {
  field: string;               // ID of the item
  previous: unknown;
  current: unknown;
  change: 'added' | 'removed' | 'modified' | 'unchanged';
}

enum StoreErrorCode {
  NOT_INITIALIZED = 'STORE_NOT_INITIALIZED',
  VERSION_NOT_FOUND = 'VERSION_NOT_FOUND',
  INVALID_VERSION_ID = 'INVALID_VERSION_ID',
  ALREADY_DELETED = 'ALREADY_DELETED',
  FILE_SYSTEM_ERROR = 'FILE_SYSTEM_ERROR'
}
```

### Storage Format

**Individual Version File** (`{versionId}.json`):
```json
{
  "project": { ... },
  "technicalContext": { ... },
  "acceptanceCriteria": [...],
  "constraints": [...],
  "highRiskItems": [...],
  "metadata": { ... },
  "versionId": "v-lzvn4k3d-7xqpw5j9",
  "parentVersionId": null,
  "createdAt": "2026-04-27T12:00:00.000Z",
  "deletedAt": null,
  "versionNumber": 1
}
```

**Manifest Index** (`.manifest.json`):
```json
{
  "versions": [...],
  "nextVersionNumber": 2,
  "lastUpdated": "2026-04-27T12:00:00.000Z"
}
```

---

## Acceptance Criteria Results

| # | Criterion | Status | Evidence |
|---|-----------|--------|----------|
| 1 | Given a RequirementModel, when save() is called, then the model is persisted to JSON file with auto-generated version ID | ✅ Passed | Tests verify JSON file creation, versionId format `v-{timestamp}-{random}`, versionNumber starts at 1 |
| 2 | Given a version ID, when load(versionId) is called, then the corresponding RequirementModel is returned | ✅ Passed | Tests verify roundtrip serialization, Date object restoration, version stripping from result |
| 3 | Given an existing version, when update() is called with changes, then a new version is created preserving history | ✅ Passed | Tests verify parentVersionId linkage, original unchanged, version number increments |
| 4 | Given a version ID, when delete(versionId) is called, then the version is soft-deleted and excluded from list() | ✅ Passed | Tests verify deletedAt timestamp set, list() filters deleted, load() throws for deleted |
| 5 | Given multiple saved versions, when list() is called, then all non-deleted versions are returned sorted by createdAt | ✅ Passed | Tests verify chronological sorting, deleted exclusion, VersionSummary fields |
| 6 | Given two version IDs, when diff(v1, v2) is called, then a structured diff of acceptanceCriteria, constraints, and highRiskItems is returned | ✅ Passed | Tests verify added/removed/modified/unchanged detection, per-field comparison |
| 7 | Given a valid version ID, when getHistory() is called, then the full ancestry chain is returned from initial to current version | ✅ Passed | Tests verify chain building, circular reference protection, chronological ordering |
| 8 | Given the store is initialized without a directory, when calling any method, then an error is thrown with clear message | ✅ Passed | Tests verify StoreError with NOT_INITIALIZED code thrown for all 7 public methods |

### Test Summary

| Module | Tests | Description |
|--------|-------|-------------|
| Save Operations | 4 | Auto-generated IDs, version incrementing, file creation, initialization guard |
| Load Operations | 4 | Roundtrip loading, not-found errors, invalid ID, deleted version handling |
| Update Operations | 5 | New version creation, history preservation, parent linkage, deleted prevention |
| Delete Operations | 3 | Soft-delete, not-found errors, double-delete protection |
| List Operations | 5 | All versions, deleted exclusion, sorting, empty results, summary fields |
| Diff Operations | 6 | Criteria diff, constraints diff, risk items diff, error handling |
| History Operations | 4 | Full ancestry, single version, summary fields, error handling |
| Initialization Guard | 2 | All methods throw before initialize, StoreError format |
| Persistence | 3 | Cross-instance loading, manifest creation, version number continuity |

**Total: 36 tests, 100% pass rate**

---

## Technical Stack

| Layer | Technology | Version |
|-------|------------|---------|
| Runtime | Node.js | >= 20 |
| Language | TypeScript | 6.0.3 |
| Module System | ES Modules | NodeNext |
| Target | ES2022 | - |
| Testing | Vitest | 4.1.5 |
| Build | tsc | 6.0.3 |
| File System | Node.js fs/promises | Native |

---

## Files Affected

| File | Action | Rationale |
|------|--------|-----------|
| `src/store/types.ts` | Created | VersionedRequirementModel, SaveResult, VersionDiff, DiffEntry, StoreConfig, VersionSummary, StoreError, StoreErrorCode |
| `src/store/RequirementStore.ts` | Created | Main store class with 7 public methods (+ initialize), manifest management, diff algorithm, history traversal |
| `src/store/index.ts` | Created | Module exports (types and RequirementStore) |
| `src/index.ts` | Modified | Added store module exports to public API |
| `tests/RequirementStore.test.ts` | Created | Comprehensive 36-test suite covering all CRUD, versioning, diff, history, and error scenarios |
| `tsconfig.json` | Unchanged | ES2022, NodeNext, strict settings (shared with parser) |

---

## Design Decisions

### 1. Soft-Delete Over Hard-Delete
Preserves complete audit trail. Deleted versions remain in storage but are excluded from `list()` and throw error on `load()`. Enables future undelete functionality.

### 2. Dual Identifier System
- **versionId**: Unique string for global reference (v-{ts}-{random})
- **versionNumber**: Sequential integer for human readability (1, 2, 3...)

### 3. Manifest-Based Indexing
Central `.manifest.json` tracks all versions with metadata rather than scanning directory on each operation. Improves performance and enables cross-session persistence.

### 4. Individual File Per Version
Each version stored as separate JSON file named by versionId. Enables:
- Easy inspection/debugging
- Atomic operations per version
- Potential future compression/archiving

### 5. Parent References for Ancestry
Linear history via parentVersionId field. Simple, efficient, supports chain traversal without complex tree structures. Includes circular reference detection for safety.

### 6. Initialization Guard Pattern
Explicit initialization required before any operation. Clear error messages guide users. Prevents accidental operations on unconfigured instances.

### 7. Date Serialization Strategy
- Store as ISO 8601 strings in JSON
- Convert to Date objects on load
- Maintains manifest consistency via toISOString()

---

## Error Handling

| Error Code | Scenario | Message |
|------------|----------|---------|
| NOT_INITIALIZED | Any method before initialize() | "Store is not initialized. Call initialize() with a directory path first." |
| VERSION_NOT_FOUND | load/update/delete with bad ID | "Version not found: {id}" |
| INVALID_VERSION_ID | Empty/null ID provided | "Invalid version ID provided" |
| ALREADY_DELETED | load/update deleted version | "Version {id} has been deleted" / "Cannot update deleted version: {id}" |
| FILE_SYSTEM_ERROR | Directory creation fails | "Directory path is required" |

All errors use custom `StoreError` class extending Error with `code` property for programmatic handling.

---

## Version History

| Version | Date | Summary |
|---------|------|---------|
| v1.0.0 | 2026-04-27 | Initial implementation with JSON persistence, versioning, CRUD, diff, and history |

---

## Related Documentation

- **Parser PRD**: `docs/prd_wf_1777248217936_markdown_parser.md`
- **Requirements Spec**: `docs/requirements.md`
- **Source Code**: `src/store/`
- **Tests**: `tests/RequirementStore.test.ts`
