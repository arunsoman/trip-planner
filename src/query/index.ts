import type {
  RequirementModel,
  AcceptanceCriterion,
  HighRiskItem,
  Constraint
} from '../types/index.js';

/**
 * Query capabilities for RequirementModel
 */
export class RequirementQuery {
  constructor(private model: RequirementModel) {}

  /**
   * Find acceptance criteria by category
   */
  findByCategory(category: AcceptanceCriterion['category']): AcceptanceCriterion[] {
    return this.model.acceptanceCriteria.filter(ac => ac.category === category);
  }

  /**
   * Find acceptance criteria by priority
   */
  findByPriority(priority: AcceptanceCriterion['priority']): AcceptanceCriterion[] {
    return this.model.acceptanceCriteria.filter(ac => ac.priority === priority);
  }

  /**
   * Find high risk items by category
   */
  findRisksByCategory(category: HighRiskItem['category']): HighRiskItem[] {
    return this.model.highRiskItems.filter(risk => risk.category === category);
  }

  /**
   * Find constraints by category
   */
  findConstraintsByCategory(category: Constraint['category']): Constraint[] {
    return this.model.constraints.filter(c => c.category === category);
  }

  /**
   * Search all content for a keyword
   */
  search(keyword: string): SearchResult[] {
    const results: SearchResult[] = [];
    const lowerKeyword = keyword.toLowerCase();

    // Search in project info
    if (this.model.project.name.toLowerCase().includes(lowerKeyword)) {
      results.push({ section: 'project', field: 'name', match: this.model.project.name });
    }
    if (this.model.project.goal.toLowerCase().includes(lowerKeyword)) {
      results.push({ section: 'project', field: 'goal', match: this.model.project.goal });
    }
    if (this.model.project.description?.toLowerCase().includes(lowerKeyword)) {
      results.push({ section: 'project', field: 'description', match: this.model.project.description });
    }

    // Search in acceptance criteria
    for (const ac of this.model.acceptanceCriteria) {
      if (ac.description.toLowerCase().includes(lowerKeyword)) {
        results.push({ section: 'acceptanceCriteria', id: ac.id, match: ac.description });
      }
    }

    // Search in constraints
    for (const c of this.model.constraints) {
      if (c.description.toLowerCase().includes(lowerKeyword)) {
        results.push({ section: 'constraints', id: c.id, match: c.description });
      }
    }

    // Search in high risk items
    for (const risk of this.model.highRiskItems) {
      if (risk.description.toLowerCase().includes(lowerKeyword) || 
          risk.category.toLowerCase().includes(lowerKeyword)) {
        results.push({ section: 'highRiskItems', id: risk.id, match: risk.description });
      }
    }

    return results;
  }

  /**
   * Get all MUST priority items
   */
  getMustHaves(): AcceptanceCriterion[] {
    return this.findByPriority('must');
  }

  /**
   * Count items by type
   */
  getCounts(): RequirementCounts {
    return {
      acceptanceCriteria: this.model.acceptanceCriteria.length,
      mustHaves: this.model.acceptanceCriteria.filter(ac => ac.priority === 'must').length,
      constraints: this.model.constraints.length,
      highRisks: this.model.highRiskItems.length,
      categories: this.countByCategory()
    };
  }

  private countByCategory(): Record<AcceptanceCriterion['category'], number> {
    const counts: Record<string, number> = {};
    for (const ac of this.model.acceptanceCriteria) {
      counts[ac.category] = (counts[ac.category] || 0) + 1;
    }
    return counts as Record<AcceptanceCriterion['category'], number>;
  }

  /**
   * Get statistics about validation rules
   */
  getValidationStats(): ValidationStats {
    let totalRules = 0;
    let byType: Record<string, number> = {};

    for (const ac of this.model.acceptanceCriteria) {
      if (ac.validationRules) {
        totalRules += ac.validationRules.length;
        for (const rule of ac.validationRules) {
          byType[rule.type] = (byType[rule.type] || 0) + 1;
        }
      }
    }

    return { totalRules, byType };
  }
}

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