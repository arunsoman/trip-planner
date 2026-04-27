/**
 * Core types for the requirement model
 */

export interface RequirementModel {
  project: ProjectInfo;
  technicalContext: TechnicalContext;
  acceptanceCriteria: AcceptanceCriterion[];
  constraints: Constraint[];
  highRiskItems: HighRiskItem[];
  metadata: RequirementMetadata;
}

export interface ProjectInfo {
  name: string;
  description: string;
  goal: string;
}

export interface TechnicalContext {
  runtime: string;
  primaryLogic: PrimaryLogic[];
}

export interface PrimaryLogic {
  component: string;
  description: string;
}

export interface AcceptanceCriterion {
  id: string;
  description: string;
  category: 'functional' | 'non-functional' | 'safety' | 'data-integrity' | 'testability';
  priority: 'must' | 'should' | 'could';
  validationRules?: ValidationRule[];
}

export interface ValidationRule {
  type: 'presence' | 'format' | 'range' | 'custom';
  field?: string;
  condition: string;
  errorMessage?: string;
}

export interface Constraint {
  id: string;
  description: string;
  category: 'technical' | 'business' | 'security';
}

export interface HighRiskItem {
  id: string;
  category: 'edge-case' | 'injection' | 'error-handling' | 'performance';
  description: string;
  mitigations?: string[];
}

export interface RequirementMetadata {
  parsedAt: Date;
  version: string;
  source: string;
}

export interface ParseOptions {
  validate?: boolean;
  strict?: boolean;
}

export interface ParseResult {
  success: boolean;
  model?: RequirementModel;
  errors?: ParseError[];
}

export interface ParseError {
  line?: number;
  message: string;
  severity: 'error' | 'warning';
}