/**
 * Core domain types for the knowledge capture system
 */
// Note-related types
export interface Note {
  id: string;
  title: string;
  content: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface NoteWithTags extends Note {
  tags: string[];
}

export interface Tag {
  id: string;
  name: string;
  createdAt: Date;
}

export interface DatabaseSearchResult {
  noteId: string;
  rank: number;
}

export interface DatabaseError {
  code: string;
  message: string;
  recoverable: boolean;
}

export interface Migration {
  version: number;
  name: string;
  up: string;
  down: string;
}

export type MigrationStatus = 'pending' | 'completed' | 'failed';

export interface MigrationRecord {
  version: number;
  name: string;
  appliedAt: Date;
  status: MigrationStatus;
}

// ============================================================
// Requirements Parser Types
// ============================================================

export interface RequirementModel {
  project: ProjectInfo;
  technicalContext: TechnicalContext;
  acceptanceCriteria: AcceptanceCriterion[];
  constraints: Constraint[];
  highRiskItems: HighRiskItem[];
  metadata: Metadata;
}

export interface ProjectInfo {
  name: string;
  goal: string;
  description?: string;
}

export interface TechnicalContext {
  runtime: string;
  primaryLogic: Array<{
    component: string;
    description: string;
  }>;
}

export interface AcceptanceCriterion {
  id: string;
  description: string;
  category: 'functional' | 'safety' | 'data-integrity' | 'testability';
  priority: 'must' | 'should' | 'could';
  validationRules?: ValidationRule[];
}

export interface ValidationRule {
  type: 'presence' | 'range' | 'custom';
  field?: string;
  condition: string;
  errorMessage: string;
}

export interface Constraint {
  id: string;
  description: string;
  category: 'technical' | 'security' | 'business';
}

export interface HighRiskItem {
  id: string;
  category: 'edge-case' | 'injection' | 'error-handling' | 'performance';
  description: string;
  mitigations: string[];
}

export interface Metadata {
  parsedAt: Date;
  version: string;
  source: string;
}

export interface ParseResult {
  success: boolean;
  model?: RequirementModel;
  errors?: ParseError[];
}

export interface ParseOptions {
  validate?: boolean;
  strict?: boolean;
}

export interface ParseError {
  message: string;
  severity: 'error' | 'warning';
  line?: number;
  context?: string;
}

// Query-related types
export interface SearchResult {
  section: string;
  field?: string;
  id?: string;
  match: string;
}

export interface RequirementCounts {
  acceptanceCriteria: number;
  mustHaves: number;
  constraints: number;
  highRisks: number;
  categories: Record<AcceptanceCriterion['category'], number>;
}

export interface ValidationStats {
  totalRules: number;
  byType: Record<string, number>;
}

// Validation types
export interface ValidationError {
  message: string;
  severity: 'error' | 'warning';
  line?: number;
  context?: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
  warnings: ValidationError[];
}
