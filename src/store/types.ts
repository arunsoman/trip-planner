/**
 * Types for the RequirementStore - versioning and persistence
 */
import type { RequirementModel } from '../types/index.js';

/**
 * Metadata stored with each requirement version
 */
export interface VersionMetadata {
  /** Unique version ID */
  versionId: string;
  /** Parent version ID (null for initial version) */
  parentVersionId: string | null;
  /** Timestamp when this version was created */
  createdAt: Date;
  /** Timestamp when this version was soft-deleted (null if not deleted) */
  deletedAt: Date | null;
  /** Version number (incrementing integer) */
  versionNumber: number;
}

/**
 * A requirement model with additional versioning metadata
 */
export interface VersionedRequirementModel extends RequirementModel {
  /** Unique version ID for this stored version */
  versionId: string;
  /** Parent version ID (null for initial version) */
  parentVersionId: string | null;
  /** Timestamp when this version was created */
  createdAt: Date;
  /** Timestamp when this version was soft-deleted (null if not deleted) */
  deletedAt: Date | null;
  /** Version number (incrementing integer) */
  versionNumber: number;
}

/**
 * Result of save operation
 */
export interface SaveResult {
  versionId: string;
  versionNumber: number;
}

/**
 * Structured diff entry
 */
export interface DiffEntry {
  field: string;
  previous: unknown;
  current: unknown;
  change: 'added' | 'removed' | 'modified' | 'unchanged';
}

/**
 * Diff result between two versions
 */
export interface VersionDiff {
  versionId1: string;
  versionId2: string;
  acceptanceCriteria: DiffEntry[];
  constraints: DiffEntry[];
  highRiskItems: DiffEntry[];
}

/**
 * Store configuration options
 */
export interface StoreConfig {
  /** Directory path where JSON files are stored */
  directory: string;
}

/**
 * Error codes for store operations
 */
export enum StoreErrorCode {
  NOT_INITIALIZED = 'STORE_NOT_INITIALIZED',
  VERSION_NOT_FOUND = 'VERSION_NOT_FOUND',
  INVALID_VERSION_ID = 'INVALID_VERSION_ID',
  ALREADY_DELETED = 'ALREADY_DELETED',
  FILE_SYSTEM_ERROR = 'FILE_SYSTEM_ERROR',
  PARSE_ERROR = 'PARSE_ERROR'
}

/**
 * Custom error class for store operations
 */
export class StoreError extends Error {
  constructor(
    public code: StoreErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'StoreError';
  }
}

/**
 * Summary of a version for listing
 */
export interface VersionSummary {
  versionId: string;
  versionNumber: number;
  createdAt: Date;
  projectName: string;
}