/**
 * Validation module for requirements parser
 * Provides validation for RequirementModel and markdown structure
 */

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

/**
 * Validates markdown structure before parsing
 * @param content Raw markdown content
 * @returns Array of structural errors
 */
export function validateMarkdownStructure(content: string): ValidationError[] {
  const errors: ValidationError[] = [];
  
  if (!content || content.trim().length === 0) {
    errors.push({
      message: 'Content is empty',
      severity: 'error'
    });
    return errors;
  }
  
  const lines = content.split('\n');
  
  // Check for at least one heading
  const hasHeading = lines.some(line => line.startsWith('# '));
  if (!hasHeading) {
    errors.push({
      message: 'Missing level 1 headings (# Title)',
      severity: 'warning',
      context: 'Document should have a title'
    });
  }
  
  return errors;
}

/**
 * Requirement model validator
 */
export class RequirementValidator {
  validate(model: unknown): ValidationResult {
    const errors: ValidationError[] = [];
    const warnings: ValidationError[] = [];
    
    if (!model) {
      errors.push({
        message: 'Model is null or undefined',
        severity: 'error'
      });
      return { valid: false, errors, warnings };
    }
    
    // Basic structural validation
    const m = model as Record<string, unknown>;
    
    if (!m.project) {
      errors.push({
        message: 'Missing project section',
        severity: 'error'
      });
    }
    
    if (!Array.isArray(m.acceptanceCriteria)) {
      errors.push({
        message: 'Acceptance criteria must be an array',
        severity: 'error'
      });
    }
    
    return {
      valid: errors.length === 0,
      errors,
      warnings
    };
  }
}
