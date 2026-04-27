import type {
  RequirementModel,
  ProjectInfo,
  TechnicalContext,
  AcceptanceCriterion,
  Constraint,
  HighRiskItem,
  ValidationRule,
  ParseResult,
  ParseOptions,
  ParseError
} from '../types/index.js';
import { RequirementValidator, validateMarkdownStructure } from '../validation/index.js';
import { RequirementQuery } from '../query/index.js';

/**
 * Parses requirements.md files into structured RequirementModel
 */
export class RequirementsParser {
  private validator = new RequirementValidator();

  /**
   * Parse markdown content into a RequirementModel
   */
  parse(content: string, options: ParseOptions = {}): ParseResult {
    const errors: ParseError[] = [];

    // Pre-validation of markdown structure
    if (options.validate !== false) {
      const structureErrors = validateMarkdownStructure(content);
      errors.push(...structureErrors.filter(e => e.severity === 'error'));
    }

    try {
      const model = this.extractModel(content);

      // Validate the extracted model
      if (options.validate !== false) {
        const validation = this.validator.validate(model);
        errors.push(...validation.errors);
        if (options.strict && validation.warnings.length > 0) {
          errors.push(...validation.warnings.map(w => ({ ...w, severity: 'error' as const })));
        }
      }

      if (errors.length > 0 && options.strict) {
        return { success: false, errors };
      }

      return { success: true, model, errors: errors.length > 0 ? errors : undefined };
    } catch (e) {
      return {
        success: false,
        errors: [{ message: `Parse error: ${(e as Error).message}`, severity: 'error' }]
      };
    }
  }

  /**
   * Parse from a file path (Node.js)
   */
  parseFile(filePath: string, options?: ParseOptions): ParseResult {
    // In a real implementation, this would read the file
    // For now, we assume content is passed directly
    throw new Error('parseFile not implemented - use parse() with file content');
  }

  /**
   * Create a query instance for the parsed model
   */
  createQuery(model: RequirementModel): RequirementQuery {
    return new RequirementQuery(model);
  }

  private extractModel(content: string): RequirementModel {
    const lines = content.split('\n');
    
    return {
      project: this.extractProjectInfo(lines),
      technicalContext: this.extractTechnicalContext(lines),
      acceptanceCriteria: this.extractAcceptanceCriteria(lines),
      constraints: this.extractConstraints(lines),
      highRiskItems: this.extractHighRiskItems(lines),
      metadata: {
        parsedAt: new Date(),
        version: '1.0.0',
        source: 'requirements.md'
      }
    };
  }

  private extractProjectInfo(lines: string[]): ProjectInfo {
    const titleLine = lines.find(l => l.startsWith('# '));
    const goalSection = this.extractSection(lines, 'Goal');
    
    // Extract goal from section or first paragraph after title
    let goal = '';
    let description = '';
    
    if (goalSection.length > 0) {
      goal = this.cleanText(goalSection[0]);
    }

    // Extract description from first paragraph
    if (titleLine) {
      const titleIndex = lines.indexOf(titleLine);
      for (let i = titleIndex + 1; i < lines.length; i++) {
        const line = lines[i].trim();
        if (line.startsWith('##')) break;
        if (line.length > 0) {
          description = this.cleanText(line);
          break;
        }
      }
    }

    return {
      name: titleLine ? titleLine.replace('# ', '').trim() : 'Unnamed Project',
      goal: goal || description,
      description: description
    };
  }

  private extractTechnicalContext(lines: string[]): TechnicalContext {
    const section = this.extractSection(lines, 'Technical Context');
    const runtime = this.extractField(section, 'Runtime');
    
    const primaryLogic: { component: string; description: string }[] = [];
    
    // Look for Primary Logic subsection
    const primaryLogicStart = section.findIndex(l => l.includes('Primary Logic'));
    if (primaryLogicStart >= 0) {
      let inList = false;
      for (let i = primaryLogicStart + 1; i < section.length; i++) {
        const line = section[i];
        if (line.startsWith('##') || line.startsWith('###')) break;
        
        // Match pattern: - `ComponentName`: Description (with optional leading whitespace)
        const match = line.match(/^\s*-\s*`([^`]+)`:\s*(.+)$/);
        if (match) {
          primaryLogic.push({
            component: match[1].trim(),
            description: match[2].trim()
          });
        }
      }
    }

    return {
      runtime: runtime || 'Unknown',
      primaryLogic
    };
  }

  private extractAcceptanceCriteria(lines: string[]): AcceptanceCriterion[] {
    const section = this.extractSection(lines, 'Acceptance Criteria');
    const criteria: AcceptanceCriterion[] = [];
    
    let currentNumber = 1;
    
    for (const line of section) {
      // Match numbered list items: 1. **Category**: Description
      const match = line.match(/^(\d+)\.\s*\*\*(.+?)\*\*:\s*(.+)$/);
      if (match) {
        const category = this.parseCategory(match[2].trim());
        const description = match[3].trim();
        
        // Extract priority from MUST keywords
        const priority = this.determinePriority(description);
        
        // Build validation rules based on content
        const validationRules = this.extractValidationRules(description);
        
        criteria.push({
          id: `AC-${String(currentNumber).padStart(3, '0')}`,
          description,
          category,
          priority,
          validationRules: validationRules.length > 0 ? validationRules : undefined
        });
        
        currentNumber++;
      }
    }
    
    return criteria;
  }

  private extractConstraints(lines: string[]): Constraint[] {
    const section = this.extractSection(lines, 'Constraints');
    const constraints: Constraint[] = [];
    
    let currentNumber = 1;
    
    for (const line of section) {
      // Match: - Description
      if (line.startsWith('- ')) {
        const description = line.substring(2).trim();
        const category = this.determineConstraintCategory(description);
        
        constraints.push({
          id: `CON-${String(currentNumber).padStart(3, '0')}`,
          description,
          category
        });
        
        currentNumber++;
      }
    }
    
    return constraints;
  }

  private extractHighRiskItems(lines: string[]): HighRiskItem[] {
    const section = this.extractSection(lines, 'High Risk Items');
    const items: HighRiskItem[] = [];
    
    let currentNumber = 1;
    let currentItem: Partial<HighRiskItem> | null = null;
    
    for (const line of section) {
      // Match: - **Category**: Description
      const match = line.match(/^-\s*\*\*(.+?)\*\*:\s*(.+)$/);
      if (match) {
        // Save previous item if exists
        if (currentItem) {
          items.push(currentItem as HighRiskItem);
        }
        
        const category = this.parseRiskCategory(match[1].trim());
        currentItem = {
          id: `RISK-${String(currentNumber).padStart(3, '0')}`,
          category,
          description: match[2].trim(),
          mitigations: []
        };
        currentNumber++;
      } else if (currentItem && line.trim().startsWith('-')) {
        // Mitigation item
        const mitigation = line.trim().substring(1).trim();
        if (!currentItem.mitigations) currentItem.mitigations = [];
        currentItem.mitigations.push(mitigation);
      }
    }
    
    // Don't forget the last item
    if (currentItem) {
      items.push(currentItem as HighRiskItem);
    }
    
    return items;
  }

  private extractSection(lines: string[], sectionName: string): string[] {
    const startIndex = lines.findIndex(l => 
      l.startsWith(`## ${sectionName}`) || 
      l.toLowerCase().includes(sectionName.toLowerCase())
    );
    
    if (startIndex < 0) return [];
    
    const result: string[] = [];
    for (let i = startIndex + 1; i < lines.length; i++) {
      const line = lines[i];
      if (line.startsWith('##')) break;
      result.push(line);
    }
    
    return result;
  }

  private extractField(lines: string[], fieldName: string): string | null {
    // Match pattern: - **FieldName**: Value
    const pattern = new RegExp(`^\\s*-*\\s*\\*?\\*?${fieldName}\\*?\\*?\\s*[:\\-]?\\s*(.+)$`, 'i');
    for (const line of lines) {
      const match = line.match(pattern);
      if (match) {
        return this.cleanText(match[1]);
      }
    }
    return null;
  }

  private cleanText(text: string): string {
    return text.replace(/\*\*/g, '').replace(/^-\s*/, '').trim();
  }

  private parseCategory(categoryStr: string): AcceptanceCriterion['category'] {
    const lower = categoryStr.toLowerCase();
    if (lower.includes('weather') || lower.includes('mapping')) return 'functional';
    if (lower.includes('safety')) return 'safety';
    if (lower.includes('data') || lower.includes('integrity')) return 'data-integrity';
    if (lower.includes('test')) return 'testability';
    return 'functional';
  }

  private parseRiskCategory(categoryStr: string): HighRiskItem['category'] {
    const lower = categoryStr.toLowerCase().replace(/\s+/g, '-');
    if (lower.includes('edge-case')) return 'edge-case';
    if (lower.includes('injection')) return 'injection';
    if (lower.includes('error-handling')) return 'error-handling';
    return 'performance';
  }

  private determinePriority(description: string): AcceptanceCriterion['priority'] {
    const lower = description.toLowerCase();
    if (lower.includes('must')) return 'must';
    if (lower.includes('should')) return 'should';
    return 'could';
  }

  private determineConstraintCategory(description: string): Constraint['category'] {
    const lower = description.toLowerCase();
    if (lower.includes('api') || lower.includes('external')) return 'technical';
    if (lower.includes('sanitiz') || lower.includes('injection') || lower.includes('path') || lower.includes('sql')) return 'security';
    return 'business';
  }

  private extractValidationRules(description: string): ValidationRule[] {
    const rules: ValidationRule[] = [];
    const lower = description.toLowerCase();

    // Extract validation rules from keywords
    if (lower.includes('include') && lower.includes('must')) {
      const itemMatch = description.match(/include "([^"]+)"/);
      if (itemMatch) {
        rules.push({
          type: 'presence',
          condition: `item must be present: ${itemMatch[1]}`,
          errorMessage: `${itemMatch[1]} is required`
        });
      }
    }

    if (lower.includes('>') || lower.includes('<') || lower.includes('temperature')) {
      const tempMatch = description.match(/(>|less than|more than)\s*(-?\d+)/);
      if (tempMatch) {
        rules.push({
          type: 'range',
          field: 'temperature',
          condition: `${tempMatch[1]} ${tempMatch[2]}°C`,
          errorMessage: `Temperature condition not met`
        });
      }
    }

    if (lower.includes('%') || lower.includes('coverage')) {
      const coverageMatch = description.match(/(>?\d+)%/);
      if (coverageMatch) {
        rules.push({
          type: 'custom',
          field: 'coverage',
          condition: `coverage >= ${coverageMatch[1]}%`,
          errorMessage: `Coverage below ${coverageMatch[1]}%`
        });
      }
    }

    return rules;
  }
}

// Re-export for convenience
export { RequirementValidator, RequirementQuery };