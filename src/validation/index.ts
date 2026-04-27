import type {
  RequirementModel,
  AcceptanceCriterion,
  Constraint,
  HighRiskItem,
  ParseError,
  ValidationRule
} from '../types/index.js';

/**
 * Validates a RequirementModel for completeness and correctness
 */
export class RequirementValidator {
  private errors: ParseError[] = [];
  private warnings: ParseError[] = [];

  validate(model: RequirementModel): { valid: boolean; errors: ParseError[]; warnings: ParseError[] } {
    this.errors = [];
    this.warnings = [];

    this.validateProjectInfo(model);
    this.validateTechnicalContext(model);
    this.validateAcceptanceCriteria(model);
    this.validateConstraints(model);
    this.validateHighRiskItems(model);

    return {
      valid: this.errors.length === 0,
      errors: this.errors,
      warnings: this.warnings
    };
  }

  private validateProjectInfo(model: RequirementModel): void {
    if (!model.project?.name || model.project.name.trim() === '') {
      this.errors.push({ message: 'Project name is required', severity: 'error' });
    }
    if (!model.project?.goal || model.project.goal.trim() === '') {
      this.errors.push({ message: 'Project goal is required', severity: 'error' });
    }
  }

  private validateTechnicalContext(model: RequirementModel): void {
    if (!model.technicalContext?.runtime) {
      this.warnings.push({ message: 'Technical runtime not specified', severity: 'warning' });
    }
    if (!model.technicalContext?.primaryLogic || model.technicalContext.primaryLogic.length === 0) {
      this.warnings.push({ message: 'No primary logic components defined', severity: 'warning' });
    }
  }

  private validateAcceptanceCriteria(model: RequirementModel): void {
    if (!model.acceptanceCriteria || model.acceptanceCriteria.length === 0) {
      this.warnings.push({ message: 'No acceptance criteria defined', severity: 'warning' });
      return;
    }

    const ids = new Set<string>();
    for (const criterion of model.acceptanceCriteria) {
      if (!criterion.id) {
        this.errors.push({ message: 'Acceptance criterion missing ID', severity: 'error' });
      } else if (ids.has(criterion.id)) {
        this.errors.push({ message: `Duplicate acceptance criterion ID: ${criterion.id}`, severity: 'error' });
      } else {
        ids.add(criterion.id);
      }

      if (!criterion.description || criterion.description.trim() === '') {
        this.errors.push({ message: `Acceptance criterion ${criterion.id || 'unknown'} missing description`, severity: 'error' });
      }

      // Validate validation rules if present
      if (criterion.validationRules) {
        for (const rule of criterion.validationRules) {
          this.validateRule(rule, criterion.id);
        }
      }
    }
  }

  private validateRule(rule: ValidationRule, criterionId: string): void {
    if (!rule.type) {
      this.errors.push({ message: `Validation rule missing type in criterion ${criterionId}`, severity: 'error' });
    }
    if (!rule.condition) {
      this.errors.push({ message: `Validation rule missing condition in criterion ${criterionId}`, severity: 'error' });
    }
  }

  private validateConstraints(model: RequirementModel): void {
    if (!model.constraints) return;

    const ids = new Set<string>();
    for (const constraint of model.constraints) {
      if (!constraint.id) {
        this.errors.push({ message: 'Constraint missing ID', severity: 'error' });
      } else if (ids.has(constraint.id)) {
        this.errors.push({ message: `Duplicate constraint ID: ${constraint.id}`, severity: 'error' });
      } else {
        ids.add(constraint.id);
      }
    }
  }

  private validateHighRiskItems(model: RequirementModel): void {
    if (!model.highRiskItems) return;

    const ids = new Set<string>();
    for (const item of model.highRiskItems) {
      if (!item.id) {
        this.errors.push({ message: 'High risk item missing ID', severity: 'error' });
      } else if (ids.has(item.id)) {
        this.errors.push({ message: `Duplicate high risk item ID: ${item.id}`, severity: 'error' });
      } else {
        ids.add(item.id);
      }

      if (!item.category) {
        this.warnings.push({ message: `High risk item ${item.id || 'unknown'} missing category`, severity: 'warning' });
      }
    }
  }
}

/**
 * Validates that text content follows expected markdown patterns
 */
export function validateMarkdownStructure(content: string): ParseError[] {
  const errors: ParseError[] = [];

  // Check for required sections
  const requiredSections = ['Goal', 'Technical Context', 'Acceptance Criteria'];
  for (const section of requiredSections) {
    const pattern = new RegExp(`##\\s*${section}`, 'i');
    if (!pattern.test(content)) {
      errors.push({
        message: `Required section "${section}" not found`,
        severity: 'warning'
      });
    }
  }

  return errors;
}