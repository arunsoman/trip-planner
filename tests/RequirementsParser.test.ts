import { describe, it, expect, beforeEach } from 'vitest';
import { RequirementsParser } from '../src/parser/RequirementsParser.js';
import type { RequirementModel } from '../src/types/index.js';

// Sample requirements.md content for testing
const sampleRequirementsMd = `# Project: SkyGuide Trip Planner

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
- **Injection**: City name sanitization (prevent path traversal).
- **Error Handling**: Graceful degradation if the "Weather Service" returns null.
`;

describe('RequirementsParser', () => {
  let parser: RequirementsParser;

  beforeEach(() => {
    parser = new RequirementsParser();
  });

  describe('parse', () => {
    it('should successfully parse valid markdown', () => {
      const result = parser.parse(sampleRequirementsMd);
      
      expect(result.success).toBe(true);
      expect(result.model).toBeDefined();
      expect(result.errors).toBeUndefined();
    });

    it('should extract project info correctly', () => {
      const result = parser.parse(sampleRequirementsMd);
      const model = result.model!;

      expect(model.project.name).toBe('Project: SkyGuide Trip Planner');
      expect(model.project.goal).toContain('Build a high-integrity CLI tool');
    });

    it('should extract technical context', () => {
      const result = parser.parse(sampleRequirementsMd);
      const model = result.model!;

      expect(model.technicalContext.runtime).toBe('Node.js (TypeScript)');
      expect(model.technicalContext.primaryLogic).toHaveLength(3);
      expect(model.technicalContext.primaryLogic[0].component).toBe('WeatherService');
    });

    it('should extract acceptance criteria', () => {
      const result = parser.parse(sampleRequirementsMd);
      const model = result.model!;

      expect(model.acceptanceCriteria).toHaveLength(4);
      expect(model.acceptanceCriteria[0].category).toBe('functional');
      expect(model.acceptanceCriteria[0].priority).toBe('must');
    });

    it('should extract validation rules', () => {
      const result = parser.parse(sampleRequirementsMd);
      const model = result.model!;

      // First criterion should have validation rules for "Umbrella" and "Waterproof Boots"
      expect(model.acceptanceCriteria[0].validationRules).toBeDefined();
      expect(model.acceptanceCriteria[0].validationRules!.length).toBeGreaterThan(0);
    });

    it('should extract constraints', () => {
      const result = parser.parse(sampleRequirementsMd);
      const model = result.model!;

      expect(model.constraints).toHaveLength(3);
      expect(model.constraints[1].category).toBe('business');
    });

    it('should extract high risk items', () => {
      const result = parser.parse(sampleRequirementsMd);
      const model = result.model!;

      expect(model.highRiskItems).toHaveLength(3);
      expect(model.highRiskItems[0].category).toBe('edge-case');
      expect(model.highRiskItems[1].category).toBe('injection');
    });

    it('should generate parse metadata', () => {
      const result = parser.parse(sampleRequirementsMd);
      const model = result.model!;

      expect(model.metadata.parsedAt).toBeInstanceOf(Date);
      expect(model.metadata.version).toBe('1.0.0');
      expect(model.metadata.source).toBe('requirements.md');
    });

    it('should handle strict mode with warnings as errors', () => {
      // Create a minimal markdown with potential issues
      const minimalMd = `# Test Project
## Goal
A test goal.
`;

      const result = parser.parse(minimalMd, { strict: true });
      // May have warnings about missing sections that become errors in strict mode
      expect(result.success).toBe(false);
      expect(result.errors).toBeDefined();
    });

    it('should skip validation when validate is false', () => {
      const result = parser.parse(sampleRequirementsMd, { validate: false });
      expect(result.success).toBe(true);
      expect(result.errors).toBeUndefined();
    });
  });

  describe('createQuery', () => {
    it('should provide query capabilities', () => {
      const result = parser.parse(sampleRequirementsMd);
      const query = parser.createQuery(result.model!);

      const counts = query.getCounts();
      expect(counts.acceptanceCriteria).toBe(4);
      expect(counts.highRisks).toBe(3);
    });

    it('should find criteria by category', () => {
      const result = parser.parse(sampleRequirementsMd);
      const query = parser.createQuery(result.model!);

      const functional = query.findByCategory('functional');
      expect(functional.length).toBeGreaterThan(0);
    });

    it('should search by keyword', () => {
      const result = parser.parse(sampleRequirementsMd);
      const query = parser.createQuery(result.model!);

      const results = query.search('temperature');
      expect(results.length).toBeGreaterThan(0);
    });

    it('should get must-haves', () => {
      const result = parser.parse(sampleRequirementsMd);
      const query = parser.createQuery(result.model!);

      const mustHaves = query.getMustHaves();
      expect(mustHaves.length).toBeGreaterThan(0);
    });
  });

  describe('edge cases', () => {
    it('should handle empty content', () => {
      const result = parser.parse('', { validate: false });
      expect(result.success).toBe(true);
    });

    it('should handle malformed markdown gracefully', () => {
      const malformed = 'No structure here';
      const result = parser.parse(malformed, { validate: false });
      expect(result.success).toBe(true);
      expect(result.model).toBeDefined();
    });
  });
});