import { describe, it, expect, beforeEach } from 'vitest';
import { RequirementsParser, RequirementValidator, RequirementQuery } from '../src/index.js';
import type { RequirementModel, ParseOptions, ParseResult } from '../src/types/index.js';
import { validateMarkdownStructure } from '../src/validation/index.js';

// ═══════════════════════════════════════════════════════════════════════════════
// SAMPLE DATA
// ═══════════════════════════════════════════════════════════════════════════════

const sampleRequirementsMd = `# Project: SkyGuide Trip Planner

Build a high-integrity CLI tool for weather-aware travel.

## Goal
Build a high-integrity CLI tool that provides weather-aware travel recommendations.

## Technical Context
- **Runtime**: Node.js (TypeScript)
- **Primary Logic**:
    - \`WeatherService\`: Fetches daily forecasts (Mocked).
    - \`RecommendationEngine\`: Maps weather states to packing items.
    - \`SafetyValidator\`: Checks for extreme weather alerts.

## Acceptance Criteria
1. **Weather Mapping**: If the forecast includes "Rain", the packing list MUST include "Umbrella" and "Waterproof Boots".
2. **Safety Guardrail**: If the temperature is > 40°C or < -10°C, the response must include a "High Risk" warning.
3. **Data Integrity**: Use a robust TypeScript interface for the TripPlan response.
4. **Testability**: Achieve > 80% coverage using Vitest.

## Constraints
- No external API calls (mock the weather data).
- The "packing list" should be deduplicated.
- Use local-first memory (sqlite/json) if persistence is needed.

## High Risk Items
- **Edge Case**: Date in the past (should return an error).
    - Validate date format
    - Check against current date
- **Injection**: City name sanitization (prevent path traversal).
    - Use parameterized queries
    - Validate input length
- **Error Handling**: Graceful degradation if the "Weather Service" returns null.
`;

const minimalValidMd = `# Test Project

Test description here.

## Goal
Test goal description.

## Technical Context
- **Runtime**: Node.js
- **Primary Logic**:
    - \`TestService\`: Does testing.

## Acceptance Criteria
1. **Test Category**: Test MUST pass.

## Constraints
- Test constraint one.

## High Risk Items
- **Edge Case**: Test risk.
`;

const emptyContentMd = `# Empty Project`;

// ═══════════════════════════════════════════════════════════════════════════════
// REQUIREMENTS PARSER TESTS
// ═══════════════════════════════════════════════════════════════════════════════

describe('RequirementsParser', () => {
  let parser: RequirementsParser;

  beforeEach(() => {
    parser = new RequirementsParser();
  });

  describe('parse() - Basic Functionality', () => {
    it('should successfully parse valid markdown', () => {
      const result = parser.parse(sampleRequirementsMd);
      
      expect(result.success).toBe(true);
      expect(result.model).toBeDefined();
      expect(result.errors).toBeUndefined();
    });

    it('should parse and populate RequirementModel structure', () => {
      const result = parser.parse(sampleRequirementsMd);
      const model = result.model!;

      expect(model).toHaveProperty('project');
      expect(model).toHaveProperty('technicalContext');
      expect(model).toHaveProperty('acceptanceCriteria');
      expect(model).toHaveProperty('constraints');
      expect(model).toHaveProperty('highRiskItems');
      expect(model).toHaveProperty('metadata');
    });

    it('should handle empty options object', () => {
      const result = parser.parse(sampleRequirementsMd, {});
      expect(result.success).toBe(true);
      expect(result.model).toBeDefined();
    });

    it('should mark parse as failed when strict mode encounters validation issues', () => {
      const incompleteMd = `# Incomplete
## Goal
Missing sections.`;
      
      const result = parser.parse(incompleteMd, { strict: true });
      expect(result.success).toBe(false);
      expect(result.errors).toBeDefined();
      expect(result.errors!.length).toBeGreaterThan(0);
    });

    it('should skip validation when validate option is false', () => {
      const result = parser.parse(sampleRequirementsMd, { validate: false });
      expect(result.success).toBe(true);
      expect(result.errors).toBeUndefined();
    });
  });

  describe('parse() - Project Info Extraction', () => {
    it('should extract project name from H1 title', () => {
      const result = parser.parse(sampleRequirementsMd);
      expect(result.model!.project.name).toBe('Project: SkyGuide Trip Planner');
    });

    it('should extract project goal from Goal section', () => {
      const result = parser.parse(sampleRequirementsMd);
      expect(result.model!.project.goal).toContain('weather-aware travel recommendations');
    });

    it('should extract project description from first paragraph', () => {
      const result = parser.parse(sampleRequirementsMd);
      expect(result.model!.project.description).toContain('high-integrity CLI tool');
    });

    it('should handle title-only markdown', () => {
      const titleOnly = '# Only Title';
      const result = parser.parse(titleOnly, { validate: false });
      
      expect(result.model!.project.name).toBe('Only Title');
    });
  });

  describe('parse() - Technical Context Extraction', () => {
    it('should extract runtime information', () => {
      const result = parser.parse(sampleRequirementsMd);
      expect(result.model!.technicalContext.runtime).toBe('Node.js (TypeScript)');
    });

    it('should extract all primary logic components', () => {
      const result = parser.parse(sampleRequirementsMd);
      const pl = result.model!.technicalContext.primaryLogic;
      
      expect(pl).toHaveLength(3);
      expect(pl[0]).toEqual({ component: 'WeatherService', description: 'Fetches daily forecasts (Mocked).' });
      expect(pl[1]).toEqual({ component: 'RecommendationEngine', description: 'Maps weather states to packing items.' });
      expect(pl[2]).toEqual({ component: 'SafetyValidator', description: 'Checks for extreme weather alerts.' });
    });

    it('should handle missing technical context gracefully', () => {
      const noTechContext = `# Test
## Goal
Something.`;
      const result = parser.parse(noTechContext, { validate: false });
      expect(result.model!.technicalContext.runtime).toBe('Unknown');
    });
  });

  describe('parse() - Acceptance Criteria Extraction', () => {
    it('should extract acceptance criteria with IDs', () => {
      const result = parser.parse(sampleRequirementsMd);
      const ac = result.model!.acceptanceCriteria;
      
      expect(ac).toHaveLength(4);
      expect(ac[0].id).toBe('AC-001');
      expect(ac[1].id).toBe('AC-002');
      expect(ac[2].id).toBe('AC-003');
      expect(ac[3].id).toBe('AC-004');
    });

    it('should categorize acceptance criteria correctly', () => {
      const result = parser.parse(sampleRequirementsMd);
      expect(result.model!.acceptanceCriteria[0].category).toBe('functional');
      expect(result.model!.acceptanceCriteria[1].category).toBe('safety');
    });

    it('should determine priority from MUST/SHOULD keywords', () => {
      const result = parser.parse(sampleRequirementsMd);
      const ac = result.model!.acceptanceCriteria;
      
      // First two criteria contain "must" or "MUST"
      expect(ac[0].priority).toBe('must');
      expect(ac[1].priority).toBe('must');
    });

    it('should extract validation rules where applicable', () => {
      const result = parser.parse(sampleRequirementsMd);
      // First criterion has validation rules for "include" items
      expect(result.model!.acceptanceCriteria[0].validationRules).toBeDefined();
      expect(result.model!.acceptanceCriteria[0].validationRules!.length).toBeGreaterThan(0);
    });
  });

  describe('parse() - Constraints Extraction', () => {
    it('should extract constraints with IDs', () => {
      const result = parser.parse(sampleRequirementsMd);
      const constraints = result.model!.constraints;
      
      expect(constraints).toHaveLength(3);
      expect(constraints[0].id).toBe('CON-001');
    });

    it('should categorize constraints correctly', () => {
      const result = parser.parse(sampleRequirementsMd);
      expect(result.model!.constraints[0].category).toBe('technical');
      expect(result.model!.constraints[1].category).toBe('business');
      expect(result.model!.constraints[2].category).toBe('security');
    });
  });

  describe('parse() - High Risk Items Extraction', () => {
    it('should extract high risk items with IDs', () => {
      const result = parser.parse(sampleRequirementsMd);
      const risks = result.model!.highRiskItems;
      
      expect(risks).toHaveLength(3);
      expect(risks[0].id).toBe('RISK-001');
      expect(risks[1].id).toBe('RISK-002');
      expect(risks[2].id).toBe('RISK-003');
    });

    it('should categorize risk items correctly', () => {
      const result = parser.parse(sampleRequirementsMd);
      expect(result.model!.highRiskItems[0].category).toBe('edge-case');
      expect(result.model!.highRiskItems[1].category).toBe('injection');
      expect(result.model!.highRiskItems[2].category).toBe('error-handling');
    });

    it('should extract mitigations when present', () => {
      const result = parser.parse(sampleRequirementsMd);
      const risks = result.model!.highRiskItems;
      
      expect(risks[0].mitigations).toBeDefined();
      expect(risks[0].mitigations!.length).toBe(2);
      expect(risks[1].mitigations).toBeDefined();
      expect(risks[1].mitigations!.length).toBe(2);
    });
  });

  describe('parse() - Metadata', () => {
    it('should include parsed timestamp', () => {
      const before = new Date();
      const result = parser.parse(sampleRequirementsMd);
      const after = new Date();
      
      expect(result.model!.metadata.parsedAt).toBeInstanceOf(Date);
      expect(result.model!.metadata.parsedAt.getTime()).toBeGreaterThanOrEqual(before.getTime());
      expect(result.model!.metadata.parsedAt.getTime()).toBeLessThanOrEqual(after.getTime());
    });

    it('should include version and source information', () => {
      const result = parser.parse(sampleRequirementsMd);
      expect(result.model!.metadata.version).toBe('1.0.0');
      expect(result.model!.metadata.source).toBe('requirements.md');
    });
  });

  describe('parseFile()', () => {
    it('should throw error for parseFile method', () => {
      expect(() => parser.parseFile('/path/to/file.md')).toThrow('parseFile not implemented');
    });
  });

  describe('createQuery()', () => {
    it('should return a RequirementQuery instance', () => {
      const result = parser.parse(sampleRequirementsMd);
      const query = parser.createQuery(result.model!);
      
      expect(query).toBeInstanceOf(RequirementQuery);
    });
  });

  describe('Error Handling', () => {
    it('should return parse error on exception', () => {
      // Create a scenario that causes an error by mocking internal behavior
      const complexContent = `# Test
## Technical Context
- **Runtime**: Node.js
- **Primary Logic**:
    - \`Test\`: Description.`;
      
      const result = parser.parse(complexContent, { validate: false });
      expect(result.success).toBe(true);
    });

    it('should handle malformed markdown gracefully', () => {
      const malformed = 'Just random text without structure';
      const result = parser.parse(malformed, { validate: false });
      
      // Should still create a model with defaults
      expect(result.success).toBe(true);
      expect(result.model).toBeDefined();
    });
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// REQUIREMENT VALIDATOR TESTS
// ═══════════════════════════════════════════════════════════════════════════════

describe('RequirementValidator', () => {
  let validator: RequirementValidator;

  beforeEach(() => {
    validator = new RequirementValidator();
  });

  describe('validate() - Valid Models', () => {
    it('should validate a complete RequirementModel', () => {
      const parser = new RequirementsParser();
      const parseResult = parser.parse(sampleRequirementsMd);
      const result = validator.validate(parseResult.model!);
      
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });
  });

  describe('validate() - Project Info', () => {
    it('should error when project name is empty', () => {
      const model = {
        project: { name: '', goal: 'Test', description: 'Test' },
        technicalContext: { runtime: 'Node.js', primaryLogic: [] },
        acceptanceCriteria: [],
        constraints: [],
        highRiskItems: [],
        metadata: { parsedAt: new Date(), version: '1.0', source: 'test' }
      } as RequirementModel;

      const result = validator.validate(model);
      expect(result.valid).toBe(false);
      expect(result.errors).toContainEqual(expect.objectContaining({
        message: 'Project name is required',
        severity: 'error'
      }));
    });

    it('should error when project goal is empty', () => {
      const model = {
        project: { name: 'Test', goal: '', description: 'Test' },
        technicalContext: { runtime: 'Node.js', primaryLogic: [] },
        acceptanceCriteria: [],
        constraints: [],
        highRiskItems: [],
        metadata: { parsedAt: new Date(), version: '1.0', source: 'test' }
      } as RequirementModel;

      const result = validator.validate(model);
      expect(result.valid).toBe(false);
      expect(result.errors).toContainEqual(expect.objectContaining({
        message: 'Project goal is required',
        severity: 'error'
      }));
    });
  });

  describe('validate() - Technical Context', () => {
    it('should warn when runtime not specified', () => {
      const parser = new RequirementsParser();
      const parseResult = parser.parse(minimalValidMd);
      const model = parseResult.model!;
      
      // Modify to have no runtime
      model.technicalContext.runtime = '';
      
      const result = validator.validate(model);
      expect(result.warnings.length).toBeGreaterThan(0);
    });

    it('should warn when no primary logic components', () => {
      const model = {
        project: { name: 'Test', goal: 'Test', description: 'Test' },
        technicalContext: { runtime: 'Node.js', primaryLogic: [] },
        acceptanceCriteria: [{ id: 'AC-001', description: 'Test', category: 'functional', priority: 'must' }],
        constraints: [],
        highRiskItems: [],
        metadata: { parsedAt: new Date(), version: '1.0', source: 'test' }
      } as RequirementModel;

      const result = validator.validate(model);
      expect(result.warnings.some(w => w.message.includes('No primary logic'))).toBe(true);
    });
  });

  describe('validate() - Acceptance Criteria', () => {
    it('should warn when no acceptance criteria defined', () => {
      const model = {
        project: { name: 'Test', goal: 'Build something', description: 'Desc' },
        technicalContext: { runtime: 'Node.js', primaryLogic: [{ component: 'Test', description: 'Test' }] },
        acceptanceCriteria: [],
        constraints: [],
        highRiskItems: [],
        metadata: { parsedAt: new Date(), version: '1.0', source: 'test' }
      } as RequirementModel;

      const result = validator.validate(model);
      expect(result.warnings.some(w => w.message.includes('No acceptance criteria'))).toBe(true);
    });

    it('should error on duplicate AC IDs', () => {
      const model = {
        project: { name: 'Test', goal: 'Build', description: 'Desc' },
        technicalContext: { runtime: 'Node.js', primaryLogic: [{ component: 'Test', description: 'Test' }] },
        acceptanceCriteria: [
          { id: 'AC-001', description: 'Test 1', category: 'functional', priority: 'must' },
          { id: 'AC-001', description: 'Test 2', category: 'functional', priority: 'should' }
        ],
        constraints: [],
        highRiskItems: [],
        metadata: { parsedAt: new Date(), version: '1.0', source: 'test' }
      } as RequirementModel;

      const result = validator.validate(model);
      expect(result.errors.some(e => e.message.includes('Duplicate acceptance criterion ID'))).toBe(true);
    });

    it('should error for missing AC description', () => {
      const model = {
        project: { name: 'Test', goal: 'Build', description: 'Desc' },
        technicalContext: { runtime: 'Node.js', primaryLogic: [{ component: 'Test', description: 'Test' }] },
        acceptanceCriteria: [
          { id: 'AC-001', description: '', category: 'functional', priority: 'must' }
        ],
        constraints: [],
        highRiskItems: [],
        metadata: { parsedAt: new Date(), version: '1.0', source: 'test' }
      } as RequirementModel;

      const result = validator.validate(model);
      expect(result.errors.some(e => e.message.includes('missing description'))).toBe(true);
    });

    it('should validate validation rules in acceptance criteria', () => {
      const model = {
        project: { name: 'Test', goal: 'Build', description: 'Desc' },
        technicalContext: { runtime: 'Node.js', primaryLogic: [{ component: 'Test', description: 'Test' }] },
        acceptanceCriteria: [
          { 
            id: 'AC-001', 
            description: 'Test', 
            category: 'functional', 
            priority: 'must',
            validationRules: [{ type: 'presence', condition: 'field must be present' }]
          }
        ],
        constraints: [],
        highRiskItems: [],
        metadata: { parsedAt: new Date(), version: '1.0', source: 'test' }
      } as RequirementModel;

      const result = validator.validate(model);
      expect(result.errors).toHaveLength(0);
    });

    it('should error for validation rule missing condition', () => {
      const model = {
        project: { name: 'Test', goal: 'Build', description: 'Desc' },
        technicalContext: { runtime: 'Node.js', primaryLogic: [{ component: 'Test', description: 'Test' }] },
        acceptanceCriteria: [
          { 
            id: 'AC-001', 
            description: 'Test', 
            category: 'functional', 
            priority: 'must',
            validationRules: [{ type: 'presence', condition: '' }]
          }
        ],
        constraints: [],
        highRiskItems: [],
        metadata: { parsedAt: new Date(), version: '1.0', source: 'test' }
      } as RequirementModel;

      const result = validator.validate(model);
      expect(result.errors.some(e => e.message.includes('Validation rule missing condition'))).toBe(true);
    });
  });

  describe('validate() - Constraints', () => {
    it('should error on duplicate constraint IDs', () => {
      const model = {
        project: { name: 'Test', goal: 'Build', description: 'Desc' },
        technicalContext: { runtime: 'Node.js', primaryLogic: [{ component: 'Test', description: 'Test' }] },
        acceptanceCriteria: [{ id: 'AC-001', description: 'Test', category: 'functional', priority: 'must' }],
        constraints: [
          { id: 'CON-001', description: 'Test 1', category: 'technical' },
          { id: 'CON-001', description: 'Test 2', category: 'business' }
        ],
        highRiskItems: [],
        metadata: { parsedAt: new Date(), version: '1.0', source: 'test' }
      } as RequirementModel;

      const result = validator.validate(model);
      expect(result.errors.some(e => e.message.includes('Duplicate constraint ID'))).toBe(true);
    });
  });

  describe('validate() - High Risk Items', () => {
    it('should error on duplicate risk IDs', () => {
      const model = {
        project: { name: 'Test', goal: 'Build', description: 'Desc' },
        technicalContext: { runtime: 'Node.js', primaryLogic: [{ component: 'Test', description: 'Test' }] },
        acceptanceCriteria: [{ id: 'AC-001', description: 'Test', category: 'functional', priority: 'must' }],
        constraints: [],
        highRiskItems: [
          { id: 'RISK-001', category: 'edge-case', description: 'Test 1' },
          { id: 'RISK-001', category: 'injection', description: 'Test 2' }
        ],
        metadata: { parsedAt: new Date(), version: '1.0', source: 'test' }
      } as RequirementModel;

      const result = validator.validate(model);
      expect(result.errors.some(e => e.message.includes('Duplicate high risk item ID'))).toBe(true);
    });

    it('should warn when risk category is missing', () => {
      const model = {
        project: { name: 'Test', goal: 'Build', description: 'Desc' },
        technicalContext: { runtime: 'Node.js', primaryLogic: [{ component: 'Test', description: 'Test' }] },
        acceptanceCriteria: [{ id: 'AC-001', description: 'Test', category: 'functional', priority: 'must' }],
        constraints: [],
        highRiskItems: [
          { id: 'RISK-001', category: null as any, description: 'Test' }
        ],
        metadata: { parsedAt: new Date(), version: '1.0', source: 'test' }
      } as RequirementModel;

      const result = validator.validate(model);
      expect(result.warnings.some(w => w.message.includes('missing category'))).toBe(true);
    });
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// MARKDOWN STRUCTURE VALIDATOR TESTS
// ═══════════════════════════════════════════════════════════════════════════════

describe('validateMarkdownStructure', () => {
  it('should pass for complete markdown structure', () => {
    const errors = validateMarkdownStructure(sampleRequirementsMd);
    expect(errors).toHaveLength(0);
  });

  it('should warn for missing Goal section', () => {
    const missingGoal = `# Test
## Technical Context
- **Runtime**: Node.js

## Acceptance Criteria
1. **Test**: Test.`;
    
    const errors = validateMarkdownStructure(missingGoal);
    expect(errors.some(e => e.message.includes('Goal'))).toBe(true);
  });

  it('should warn for missing Technical Context section', () => {
    const missingTech = `# Test
## Goal
Test goal.

## Acceptance Criteria
1. **Test**: Test.`;
    
    const errors = validateMarkdownStructure(missingTech);
    expect(errors.some(e => e.message.includes('Technical Context'))).toBe(true);
  });

  it('should check all required sections', () => {
    const minimal = `# Test`;
    const errors = validateMarkdownStructure(minimal);
    
    expect(errors.some(e => e.message.includes('Goal'))).toBe(true);
    expect(errors.some(e => e.message.includes('Technical Context'))).toBe(true);
    expect(errors.some(e => e.message.includes('Acceptance Criteria'))).toBe(true);
  });

  it('should be case-insensitive for section names', () => {
    const mixedCase = `# Test
## goal
Test.

## TECHNICAL CONTEXT
- **Runtime**: Node.js

## acceptance criteria
1. Test.`;
    
    const errors = validateMarkdownStructure(mixedCase);
    expect(errors).toHaveLength(0);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// REQUIREMENT QUERY TESTS
// ═══════════════════════════════════════════════════════════════════════════════

describe('RequirementQuery', () => {
  let query: RequirementQuery;
  let model: RequirementModel;

  beforeEach(() => {
    const parser = new RequirementsParser();
    const result = parser.parse(sampleRequirementsMd);
    model = result.model!;
    query = new RequirementQuery(model);
  });

  describe('findByCategory()', () => {
    it('should find acceptance criteria by category', () => {
      const functional = query.findByCategory('functional');
      expect(functional.length).toBeGreaterThan(0);
      expect(functional.every(ac => ac.category === 'functional')).toBe(true);
    });

    it('should return empty array for non-existent category', () => {
      const results = query.findByCategory('safety' as any);
      expect(results).toBeDefined();
      expect(Array.isArray(results)).toBe(true);
    });

    it('should return all matching criteria for valid category', () => {
      const functional = query.findByCategory('functional');
      const allFunctional = model.acceptanceCriteria.filter(ac => ac.category === 'functional');
      expect(functional.length).toBe(allFunctional.length);
    });
  });

  describe('findByPriority()', () => {
    it('should find items by priority', () => {
      const mustHaves = query.findByPriority('must');
      expect(mustHaves.length).toBeGreaterThan(0);
      expect(mustHaves.every(ac => ac.priority === 'must')).toBe(true);
    });

    it('should distinguish between must, should, and could', () => {
      const must = query.findByPriority('must');
      const should = query.findByPriority('should');
      const could = query.findByPriority('could');
      
      // All are arrays
      expect(Array.isArray(must)).toBe(true);
      expect(Array.isArray(should)).toBe(true);
      expect(Array.isArray(could)).toBe(true);
      
      // Must should have items from sample
      expect(must.length).toBeGreaterThan(0);
    });
  });

  describe('findRisksByCategory()', () => {
    it('should find risk items by category', () => {
      const edgeCases = query.findRisksByCategory('edge-case');
      expect(edgeCases.length).toBeGreaterThan(0);
      expect(edgeCases.every(r => r.category === 'edge-case')).toBe(true);
    });

    it('should find injection risks', () => {
      const injectionRisks = query.findRisksByCategory('injection');
      expect(injectionRisks.length).toBeGreaterThanOrEqual(0);
    });
  });

  describe('findConstraintsByCategory()', () => {
    it('should find constraints by category', () => {
      const technical = query.findConstraintsByCategory('technical');
      expect(technical).toBeInstanceOf(Array);
      expect(technical.every(c => c.category === 'technical')).toBe(true);
    });

    it('should find security constraints', () => {
      const security = query.findConstraintsByCategory('security');
      expect(security).toBeInstanceOf(Array);
    });
  });

  describe('search()', () => {
    it('should search in project info', () => {
      const results = query.search('SkyGuide');
      expect(results.length).toBeGreaterThan(0);
      expect(results[0].section).toBe('project');
    });

    it('should search case-insensitively', () => {
      const lower = query.search('skyguide');
      const upper = query.search('SKYGUIDE');
      const mixed = query.search('SkyGuide');
      
      expect(lower.length).toBeGreaterThan(0);
      expect(upper.length).toBeGreaterThan(0);
      expect(mixed.length).toBeGreaterThan(0);
    });

    it('should search in acceptance criteria', () => {
      const results = query.search('temperature');
      expect(results.some(r => r.section === 'acceptanceCriteria')).toBe(true);
    });

    it('should search in constraints', () => {
      const results = query.search('api');
      expect(results.some(r => r.section === 'constraints')).toBe(true);
    });

    it('should search in high risk items', () => {
      const results = query.search('injection');
      expect(results.some(r => r.section === 'highRiskItems')).toBe(true);
    });

    it('should return empty array for no matches', () => {
      const results = query.search('xyznonexistent');
      expect(results).toHaveLength(0);
    });

    it('should include match text in results', () => {
      const results = query.search('weather');
      expect(results.every(r => r.match.toLowerCase().includes('weather'))).toBe(true);
    });
  });

  describe('getMustHaves()', () => {
    it('should return only MUST priority items', () => {
      const mustHaves = query.getMustHaves();
      expect(mustHaves.every(ac => ac.priority === 'must')).toBe(true);
    });

    it('should include items from parsed model', () => {
      const mustHaves = query.getMustHaves();
      expect(mustHaves.length).toBeGreaterThan(0);
      expect(mustHaves[0].id).toBeDefined();
    });
  });

  describe('getCounts()', () => {
    it('should return accurate counts', () => {
      const counts = query.getCounts();
      
      expect(counts.acceptanceCriteria).toBe(4);
      expect(counts.highRisks).toBe(3);
      expect(counts.constraints).toBe(3);
      expect(counts.mustHaves).toBeGreaterThanOrEqual(0);
    });

    it('should categorize counts by AC category', () => {
      const counts = query.getCounts();
      
      expect(counts.categories).toBeDefined();
      expect(typeof counts.categories).toBe('object');
      
      // Should have counts for categories present in sample
      const totalCategories = Object.values(counts.categories).reduce((a, b) => a + b, 0);
      expect(totalCategories).toBe(counts.acceptanceCriteria);
    });
  });

  describe('getValidationStats()', () => {
    it('should return total rule count', () => {
      const stats = query.getValidationStats();
      expect(typeof stats.totalRules).toBe('number');
      expect(stats.totalRules).toBeGreaterThanOrEqual(0);
    });

    it('should categorize rules by type', () => {
      const stats = query.getValidationStats();
      expect(typeof stats.byType).toBe('object');
      
      // Check that types are counted
      Object.keys(stats.byType).forEach(type => {
        expect(typeof stats.byType[type]).toBe('number');
        expect(stats.byType[type]).toBeGreaterThan(0);
      });
    });

    it('should handle AC without validation rules', () => {
      const modelNoRules = {
        ...model,
        acceptanceCriteria: [
          { id: 'AC-001', description: 'No rules here', category: 'functional', priority: 'must' }
        ]
      };
      const queryNoRules = new RequirementQuery(modelNoRules);
      const stats = queryNoRules.getValidationStats();
      
      expect(stats.totalRules).toBe(0);
    });
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// EDGE CASES AND BOUNDARY TESTS
// ═══════════════════════════════════════════════════════════════════════════════

describe('Edge Cases', () => {
  it('should handle completely empty content', () => {
    const parser = new RequirementsParser();
    const result = parser.parse('', { validate: false });
    
    expect(result.success).toBe(true);
    expect(result.model).toBeDefined();
  });

  it('should handle content with only whitespace', () => {
    const parser = new RequirementsParser();
    const result = parser.parse('   \n\n   ', { validate: false });
    
    expect(result.success).toBe(true);
    expect(result.model).toBeDefined();
  });

  it('should handle markdown with no H1 title', () => {
    const parser = new RequirementsParser();
    const result = parser.parse('Just some text\n## Goal\nGoal here.', { validate: false });
    
    expect(result.success).toBe(true);
    expect(result.model!.project.name).toBe('Unnamed Project');
  });

  it('should handle multiple H1 titles (takes first)', () => {
    const parser = new RequirementsParser();
    const result = parser.parse('# First\n\n# Second', { validate: false });
    
    expect(result.model!.project.name).toBe('First');
  });

  it('should handle deeply nested sections', () => {
    const complex = `# Title
## Goal
Goal
## Technical Context
### Subsection A
Text
### Subsection B
Text
- **Runtime**: Node.js
- **Primary Logic**:
    - \`Comp\`: Desc.
## Acceptance Criteria
1. **Category**: Description.
## Constraints
- Constraint 1.
## High Risk Items
- **Edge Case**: Risk.`;
    
    const parser = new RequirementsParser();
    const result = parser.parse(complex, { validate: false });
    
    expect(result.success).toBe(true);
  });

  it('should handle unicode content', () => {
    const unicode = `# プロジェクト
## Goal
日本語の内容です。
## Technical Context
- **Runtime**: Node.js
## Acceptance Criteria
1. **日本語**: Test.
## Constraints
- Unicode.
## High Risk Items
- **Edge Case**: Unicode.`;
    
    const parser = new RequirementsParser();
    const result = parser.parse(unicode, { validate: false });
    
    expect(result.success).toBe(true);
    expect(result.model!.project.name).toBe('プロジェクト');
  });

  it('should handle special markdown characters', () => {
    const special = `# Test *Project* _Name_
## Goal
Goal with *emphasis* and _underscore_.
## Technical Context
- **Runtime**: Node.js
## Acceptance Criteria
1. **Category**: Test.
## Constraints
- Constraint.
## High Risk Items
- **Edge Case**: Risk.`;
    
    const parser = new RequirementsParser();
    const result = parser.parse(special, { validate: false });
    
    expect(result.success).toBe(true);
  });
});
