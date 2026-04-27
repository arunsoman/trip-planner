/**
 * Types for the Traceability Engine - linking requirements to artifacts
 */

/** Types of artifacts that can be linked to requirements */
export enum ArtifactType {
  CODE = 'code',
  TEST = 'test',
  DESIGN = 'design'
}

/** Link direction for bidirectional traceability */
export enum LinkDirection {
  FORWARD = 'forward',  // requirement -> artifact
  BACKWARD = 'backward' // artifact -> requirement
}

/** Status of a traceability link */
export enum LinkStatus {
  ACTIVE = 'active',
  STALE = 'stale',           // artifact modified since link creation
  REQUIRES_REVALIDATION = 'revalidation', // requirement criteria changed
  BROKEN = 'broken'          // artifact no longer exists
}

/** Artifact reference types */
export type ArtifactReference = 
  | { type: 'code'; filePath: string; lineNumbers: number[]; snippet?: string }
  | { type: 'test'; filePath: string; testName: string; lineNumbers: number[] }
  | { type: 'design'; filePath: string; section?: string };

/** A link between a requirement and an artifact */
export interface TraceabilityLink {
  /** Unique link ID */
  linkId: string;
  /** Requirement ID (e.g., AC-001, REQ-001) */
  requirementId: string;
  /** Artifact information */
  artifact: ArtifactInfo;
  /** When the link was created */
  createdAt: Date;
  /** When the artifact was last verified */
  lastVerifiedAt: Date;
  /** Current link status */
  status: LinkStatus;
  /** Version of requirement criteria when linked */
  requirementVersion: string;
}

/** Information about a linked artifact */
export interface ArtifactInfo {
  /** Artifact type */
  type: ArtifactType;
  /** File path (relative or absolute) */
  filePath: string;
  /** Specific references within the file */
  references: ArtifactReference;
  /** Optional description of the implementation */
  description?: string;
}

/** Coverage summary for a requirement */
export interface RequirementCoverage {
  /** Requirement ID */
  requirementId: string;
  /** Whether this requirement has any linked artifacts */
  hasImplementation: boolean;
  /** Whether this requirement has linked tests */
  hasTests: boolean;
  /** Code artifact count */
  codeArtifacts: number;
  /** Test artifact count */
  testArtifacts: number;
  /** Design artifact count */
  designArtifacts: number;
  /** Coverage status */
  coverageStatus: CoverageStatus;
  /** Requirement priority for sorting uncovered items */
  priority?: 'must' | 'should' | 'could';
}

/** Coverage status for a requirement */
export enum CoverageStatus {
  FULL = 'full',       // has code + tests
  PARTIAL = 'partial', // has code or tests
  NONE = 'none'        // no linked artifacts
}

/** Result of coverage analysis */
export interface CoverageReport {
  /** Total number of requirements */
  totalRequirements: number;
  /** Requirements with full coverage */
  fullyCovered: number;
  /** Requirements with partial coverage */
  partiallyCovered: number;
  /** Requirements with no coverage */
  uncovered: number;
  /** Coverage percentage (0-100) */
  coveragePercentage: number;
  /** List of uncovered requirements with severity/priority */
  uncoveredRequirements: UncoveredRequirement[];
  /** Coverage breakdown by artifact type */
  byType: Record<ArtifactType, number>;
  /** Generated timestamp */
  generatedAt: Date;
}

/** Uncovered requirement with priority for reporting */
export interface UncoveredRequirement {
  requirementId: string;
  description: string;
  priority: 'must' | 'should' | 'could';
  severity: 'high' | 'medium' | 'low';
  reason: 'no_implementation' | 'no_tests' | 'implementation_only';
}

/** Configuration for traceability engine */
export interface TraceabilityConfig {
  /** Directory to store traceability data */
  storageDirectory: string;
  /** File patterns to scan for code artifacts */
  codePatterns: string[];
  /** File patterns to scan for test artifacts */
  testPatterns: string[];
  /** File patterns to scan for design artifacts */
  designPatterns: string[];
  /** Patterns to recognize requirement references */
  requirementPatterns: RegExp[];
}

/** Default configuration */
export const DEFAULT_TRACEABILITY_CONFIG: TraceabilityConfig = {
  storageDirectory: './traceability',
  codePatterns: ['**/*.ts', '**/*.js', '**/*.java', '**/*.py'],
  testPatterns: ['**/*.test.ts', '**/*.spec.ts', '**/*.test.js', '**/*.spec.js', '**/*Test.java'],
  designPatterns: ['**/*.md', '**/*.mdx', '**/*.drawio', '**/*.puml'],
  requirementPatterns: [
    /\b(REQ-\d+|AC-\d+)\b/gi                 // Matches REQ-XXX or AC-XXX anywhere
  ]
};

/** Result of scanning a file for requirement references */
export interface FileScanResult {
  filePath: string;
  artifactType: ArtifactType;
  /** Requirement IDs found in the file */
  requirementsFound: RequirementReference[];
  /** Last modified timestamp */
  lastModified: Date;
}

/** A requirement reference found in code */
export interface RequirementReference {
  requirementId: string;
  lineNumber: number;
  column?: number;
  snippet: string;
}

/** Query result for traceability lookup */
export interface TraceabilityQueryResult {
  requirementId: string;
  /** Direct links to artifacts */
  links: TraceabilityLink[];
  /** Reverse links (artifacts that reference this requirement) */
  reverseLinks: TraceabilityLink[];
  /** Files by type */
  codeFiles: ArtifactInfo[];
  testFiles: ArtifactInfo[];
  designFiles: ArtifactInfo[];
}

/** Error codes for traceability operations */
export enum TraceabilityErrorCode {
  NOT_INITIALIZED = 'TRACEABILITY_NOT_INITIALIZED',
  LINK_NOT_FOUND = 'LINK_NOT_FOUND',
  REQUIREMENT_NOT_FOUND = 'REQUIREMENT_NOT_FOUND',
  FILE_NOT_FOUND = 'FILE_NOT_FOUND',
  INVALID_PATTERN = 'INVALID_PATTERN',
  STORAGE_ERROR = 'STORAGE_ERROR'
}

/** Custom error class for traceability operations */
export class TraceabilityError extends Error {
  constructor(
    public code: TraceabilityErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'TraceabilityError';
  }
}

/** Link creation request */
export interface LinkRequest {
  requirementId: string;
  artifact: ArtifactInfo;
  requirementVersion?: string;
}

/** Version comparison result for re-validation */
export interface VersionChangeImpact {
  requirementId: string;
  previousVersion: string;
  currentVersion: string;
  criteriaChanged: boolean;
  affectedLinks: TraceabilityLink[];
  recommendedAction: 'revalidate' | 'review' | 'none';
}