/**
 * TraceabilityEngine Tests
 * Verifies requirement-artifact linking, coverage analysis, and persistence
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TraceabilityEngine, ArtifactType, LinkStatus, CoverageStatus } from '../src/traceability/index.js';
import type { RequirementModel, AcceptanceCriterion } from '../src/types/index.js';
import { promises as fs } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

// ═══════════════════════════════════════════════════════════════════════════════
// TEST DATA
// ═══════════════════════════════════════════════════════════════════════════════

const createSampleModel = (): RequirementModel => ({
  project: {
    name: 'Test Project',
    description: 'A test project for traceability',
    goal: 'To test all traceability operations'
  },
  technicalContext: {
    runtime: 'Node.js',
    primaryLogic: [
      { component: 'TraceabilityEngine', description: 'Links requirements to artifacts' }
    ]
  },
  acceptanceCriteria: [
    {
      id: 'AC-001',
      description: 'Given a requirement ID, when traceability is queried, then linked artifacts are returned',
      category: 'functional',
      priority: 'must'
    },
    {
      id: 'AC-002',
      description: 'Given acceptance criteria, when coverage is analyzed, then percentage is reported',
      category: 'functional',
      priority: 'must'
    },
    {
      id: 'AC-003',
      description: 'Given source code with requirement references, links are captured automatically',
      category: 'functional',
      priority: 'should'
    }
  ],
  constraints: [
    {
      id: 'CON-001',
      description: 'Traceability data must persist to JSON',
      category: 'technical'
    }
  ],
  highRiskItems: [
    {
      id: 'RISK-001',
      category: 'edge-case',
      description: 'Requirement version updates may break links',
      mitigations: ['Implement version change detection']
    }
  ],
  metadata: {
    parsedAt: new Date(),
    version: '1.0.0',
    source: 'test'
  }
});

const createCodeContent = (refs: string[]): string => {
  return refs.map(ref => `// ${ref}
export function implementation${ref.replace(/-/g, '_')}() {
  return true;
}`).join('\n\n');
};

const createTestContent = (refs: string[]): string => {
  return refs.map(ref => `// ${ref}
describe('Test for ${ref}', () => {
  it('should pass', () => {
    expect(true).toBe(true);
  });
});`).join('\n\n');
};

const createDesignContent = (refs: string[]): string => {
  return refs.map(ref => `<!-- ${ref} -->
## Design for ${ref}

This document describes the design.`).join('\n\n');
};

// ═══════════════════════════════════════════════════════════════════════════════
// TEST SUITE
// ═══════════════════════════════════════════════════════════════════════════════

describe('TraceabilityEngine', () => {
  let engine: TraceabilityEngine;
  let testDir: string;
  let projectRoot: string;

  beforeEach(async () => {
    // Create temporary test directory
    testDir = await fs.mkdtemp(join(tmpdir(), 'traceability-test-'));
    projectRoot = join(testDir, 'project');
    await fs.mkdir(projectRoot, { recursive: true });
    
    engine = new TraceabilityEngine({
      storageDirectory: './traceability'
    });
    await engine.initialize(projectRoot);
  });

  afterEach(async () => {
    // Cleanup
    await fs.rm(testDir, { recursive: true, force: true });
  });

  // ═══════════════════════════════════════════════════════════════════════════════
  // INITIALIZATION
  // ═══════════════════════════════════════════════════════════════════════════════

  describe('Initialization', () => {
    it('should initialize with custom configuration', async () => {
      const customEngine = new TraceabilityEngine({
        storageDirectory: './custom-trace',
        codePatterns: ['**/*.ts'],
        requirementPatterns: [/REQ-\d+/gi]
      });
      await customEngine.initialize(projectRoot);
      
      // Should create storage directory
      const stats = await fs.stat(join(projectRoot, 'custom-trace'));
      expect(stats.isDirectory()).toBe(true);
    });

    it('should throw when operations called before initialization', async () => {
      const uninitializedEngine = new TraceabilityEngine();
      await expect(uninitializedEngine.scanFile('/tmp/test.ts'))
        .rejects.toThrow('TraceabilityEngine not initialized');
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════════
  // FILE SCANNING
  // ═══════════════════════════════════════════════════════════════════════════════

  describe('File Scanning', () => {
    it('should scan TypeScript file for requirement references', async () => {
      const filePath = join(projectRoot, 'src', 'example.ts');
      await fs.mkdir(join(projectRoot, 'src'), { recursive: true });
      
      const content = `// AC-001
export function queryTraceability() {
  // AC-002
  return { links: [] };
}

// REQ-999
export function other() {}`;
      
      await fs.writeFile(filePath, content, 'utf-8');
      
      const result = await engine.scanFile(filePath);
      
      expect(result.filePath).toContain('src/example.ts');
      expect(result.artifactType).toBe(ArtifactType.CODE);
      expect(result.requirementsFound).toHaveLength(3);
      expect(result.requirementsFound.map(r => r.requirementId))
        .toContain('AC-001');
      expect(result.requirementsFound.map(r => r.requirementId))
        .toContain('AC-002');
      expect(result.requirementsFound.map(r => r.requirementId))
        .toContain('REQ-999');
    });

    it('should detect code snippet along with references', async () => {
      const filePath = join(projectRoot, 'src', 'example.ts');
      await fs.mkdir(join(projectRoot, 'src'), { recursive: true });
      
      const content = `// AC-001
export function queryTraceability() {
  // This implements AC-001
  return { links: [] };
}`;
      
      await fs.writeFile(filePath, content, 'utf-8');
      
      const result = await engine.scanFile(filePath);
      
      expect(result.requirementsFound[0].snippet).toContain('export function');
    });

    it('should detect test files by pattern', async () => {
      const filePath = join(projectRoot, 'src', 'example.test.ts');
      await fs.mkdir(join(projectRoot, 'src'), { recursive: true });
      
      const content = `// AC-001
import { describe, it, expect } from 'vitest';

describe('Feature', () => {
  it('AC-001 should work', () => {
    expect(true).toBe(true);
  });
});`;
      
      await fs.writeFile(filePath, content, 'utf-8');
      
      const result = await engine.scanFile(filePath);
      
      expect(result.artifactType).toBe(ArtifactType.TEST);
    });

    it('should detect design files by pattern', async () => {
      const filePath = join(projectRoot, 'docs', 'design.md');
      await fs.mkdir(join(projectRoot, 'docs'), { recursive: true });
      
      const content = `<!-- AC-001 -->
# Design Document

This implements AC-001.`;
      
      await fs.writeFile(filePath, content, 'utf-8');
      
      const result = await engine.scanFile(filePath);
      
      expect(result.artifactType).toBe(ArtifactType.DESIGN);
    });

    it('should deduplicate multiple references to same requirement', async () => {
      const filePath = join(projectRoot, 'src', 'example.ts');
      await fs.mkdir(join(projectRoot, 'src'), { recursive: true });
      
      const content = `// AC-001
line 2
// AC-001
line 4`;
      
      await fs.writeFile(filePath, content, 'utf-8');
      
      const result = await engine.scanFile(filePath);
      
      // Same requirement, different lines - should keep both
      const ac001Refs = result.requirementsFound.filter(r => r.requirementId === 'AC-001');
      expect(ac001Refs).toHaveLength(2);
      expect(ac001Refs[0].lineNumber).toBe(1);
      expect(ac001Refs[1].lineNumber).toBe(3);
    });

    it('should scan multiple files', async () => {
      const filePaths = [];
      
      for (let i = 0; i < 3; i++) {
        const filePath = join(projectRoot, `file${i}.ts`);
        await fs.writeFile(filePath, `// AC-00${i + 1}`, 'utf-8');
        filePaths.push(filePath);
      }
      
      const results = await engine.scanFiles(filePaths);
      
      expect(results).toHaveLength(3);
      expect(results[0].requirementsFound[0].requirementId).toBe('AC-001');
      expect(results[1].requirementsFound[0].requirementId).toBe('AC-002');
      expect(results[2].requirementsFound[0].requirementId).toBe('AC-003');
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════════
  // LINK CREATION
  // ═══════════════════════════════════════════════════════════════════════════════

  describe('Link Creation', () => {
    it('should create manual links', async () => {
      const link = await engine.createLink({
        requirementId: 'AC-001',
        artifact: {
          type: ArtifactType.CODE,
          filePath: 'src/example.ts',
          references: {
            type: 'code',
            filePath: 'src/example.ts',
            lineNumbers: [1, 5]
          }
        }
      });
      
      expect(link.linkId).toBeDefined();
      expect(link.requirementId).toBe('AC-001');
      expect(link.artifact.type).toBe(ArtifactType.CODE);
      expect(link.status).toBe(LinkStatus.ACTIVE);
      expect(link.createdAt).toBeInstanceOf(Date);
    });

    it('should create links from scan results', async () => {
      const scanResult = {
        filePath: 'src/example.ts',
        artifactType: ArtifactType.CODE,
        requirementsFound: [
          { requirementId: 'AC-001', lineNumber: 1, snippet: 'code' },
          { requirementId: 'AC-002', lineNumber: 3, snippet: 'code' }
        ],
        lastModified: new Date()
      };
      
      const links = await engine.createLinksFromScan(scanResult);
      
      expect(links).toHaveLength(2);
      expect(links.map(l => l.requirementId)).toContain('AC-001');
      expect(links.map(l => l.requirementId)).toContain('AC-002');
    });

    it('should persist links between sessions', async () => {
      // Create links
      await engine.createLink({
        requirementId: 'AC-001',
        artifact: {
          type: ArtifactType.CODE,
          filePath: 'src/main.ts',
          references: { type: 'code', filePath: 'src/main.ts', lineNumbers: [1] }
        }
      });
      
      // Create new engine instance pointing to same directory
      const newEngine = new TraceabilityEngine();
      await newEngine.initialize(projectRoot);
      
      const allLinks = await newEngine.getAllLinks();
      
      expect(allLinks).toHaveLength(1);
      expect(allLinks[0].requirementId).toBe('AC-001');
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════════
  // QUERY OPERATIONS
  // ═══════════════════════════════════════════════════════════════════════════════

  describe('Query by Requirement', () => {
    beforeEach(async () => {
      // Create sample links
      await engine.createLink({
        requirementId: 'AC-001',
        artifact: {
          type: ArtifactType.CODE,
          filePath: 'src/feature.ts',
          references: { type: 'code', filePath: 'src/feature.ts', lineNumbers: [1] }
        }
      });
      
      await engine.createLink({
        requirementId: 'AC-001',
        artifact: {
          type: ArtifactType.TEST,
          filePath: 'tests/feature.test.ts',
          references: { type: 'test', filePath: 'tests/feature.test.ts', testName: 'Feature', lineNumbers: [1] }
        }
      });
      
      await engine.createLink({
        requirementId: 'AC-001',
        artifact: {
          type: ArtifactType.DESIGN,
          filePath: 'docs/design.md',
          references: { type: 'design', filePath: 'docs/design.md' }
        }
      });
      
      await engine.createLink({
        requirementId: 'AC-002',
        artifact: {
          type: ArtifactType.CODE,
          filePath: 'src/other.ts',
          references: { type: 'code', filePath: 'src/other.ts', lineNumbers: [1] }
        }
      });
    });

    it('should return linked code files', async () => {
      const result = await engine.queryByRequirement('AC-001');
      
      expect(result.codeFiles).toHaveLength(1);
      expect(result.codeFiles[0].filePath).toBe('src/feature.ts');
    });

    it('should return linked test files', async () => {
      const result = await engine.queryByRequirement('AC-001');
      
      expect(result.testFiles).toHaveLength(1);
      expect(result.testFiles[0].filePath).toBe('tests/feature.test.ts');
    });

    it('should return linked design files', async () => {
      const result = await engine.queryByRequirement('AC-001');
      
      expect(result.designFiles).toHaveLength(1);
      expect(result.designFiles[0].filePath).toBe('docs/design.md');
    });

    it('should return requirement ID in result', async () => {
      const result = await engine.queryByRequirement('AC-001');
      
      expect(result.requirementId).toBe('AC-001');
    });

    it('should return empty arrays for non-existent requirement', async () => {
      const result = await engine.queryByRequirement('NON-EXISTENT');
      
      expect(result.codeFiles).toHaveLength(0);
      expect(result.testFiles).toHaveLength(0);
      expect(result.designFiles).toHaveLength(0);
    });
  });

  describe('Query by Artifact', () => {
    beforeEach(async () => {
      await engine.createLink({
        requirementId: 'AC-001',
        artifact: {
          type: ArtifactType.CODE,
          filePath: 'src/shared.ts',
          references: { type: 'code', filePath: 'src/shared.ts', lineNumbers: [1] }
        }
      });
      
      await engine.createLink({
        requirementId: 'AC-002',
        artifact: {
          type: ArtifactType.CODE,
          filePath: 'src/shared.ts',
          references: { type: 'code', filePath: 'src/shared.ts', lineNumbers: [10] }
        }
      });
    });

    it('should return all requirements linked to a file', async () => {
      const requirementIds = await engine.queryByArtifact('src/shared.ts');
      
      expect(requirementIds).toHaveLength(2);
      expect(requirementIds).toContain('AC-001');
      expect(requirementIds).toContain('AC-002');
    });

    it('should return empty array for unlinked file', async () => {
      const requirementIds = await engine.queryByArtifact('src/unlinked.ts');
      
      expect(requirementIds).toHaveLength(0);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════════
  // COVERAGE ANALYSIS
  // ═══════════════════════════════════════════════════════════════════════════════

  describe('Coverage Analysis', () => {
    it('should report full coverage for requirements with code and tests', async () => {
      const model = createSampleModel();
      
      // Link AC-001 with both code and test
      await engine.createLink({
        requirementId: 'AC-001',
        artifact: {
          type: ArtifactType.CODE,
          filePath: 'src/ac001.ts',
          references: { type: 'code', filePath: 'src/ac001.ts', lineNumbers: [1] }
        }
      });
      
      await engine.createLink({
        requirementId: 'AC-001',
        artifact: {
          type: ArtifactType.TEST,
          filePath: 'tests/ac001.test.ts',
          references: { type: 'test', filePath: 'tests/ac001.test.ts', testName: 'AC001', lineNumbers: [1] }
        }
      });
      
      const report = await engine.analyzeCoverage([model]);
      
      expect(report.fullyCovered).toBe(1);
      expect(report.coveragePercentage).toBeGreaterThan(0);
    });

    it('should report uncovered requirements', async () => {
      const model = createSampleModel();
      
      // No links created - all requirements should be uncovered
      const report = await engine.analyzeCoverage([model]);
      
      expect(report.uncovered).toBe(3); // AC-001, AC-002, AC-003
      expect(report.uncoveredRequirements).toHaveLength(3);
    });

    it('should prioritize uncovered requirements by severity', async () => {
      const model = createSampleModel();
      
      const report = await engine.analyzeCoverage([model]);
      
      // AC-001 and AC-002 are 'must', AC-003 is 'should'
      // 'must' items should appear first with 'high' severity
      expect(report.uncoveredRequirements[0].severity).toBe('high');
      expect(report.uncoveredRequirements[0].priority).toBe('must');
    });

    it('should report partial coverage when only implementation exists', async () => {
      const model = createSampleModel();
      
      // Link AC-001 with code only (no tests)
      await engine.createLink({
        requirementId: 'AC-001',
        artifact: {
          type: ArtifactType.CODE,
          filePath: 'src/ac001.ts',
          references: { type: 'code', filePath: 'src/ac001.ts', lineNumbers: [1] }
        }
      });
      
      const report = await engine.analyzeCoverage([model]);
      
      expect(report.partiallyCovered).toBe(1);
      expect(report.uncovered).toBe(2); // AC-002, AC-003
    });

    it('should include breakdown by artifact type', async () => {
      const model = createSampleModel();
      
      await engine.createLink({
        requirementId: 'AC-001',
        artifact: {
          type: ArtifactType.CODE,
          filePath: 'src/ac001.ts',
          references: { type: 'code', filePath: 'src/ac001.ts', lineNumbers: [1] }
        }
      });
      
      await engine.createLink({
        requirementId: 'AC-002',
        artifact: {
          type: ArtifactType.TEST,
          filePath: 'tests/ac002.test.ts',
          references: { type: 'test', filePath: 'tests/ac002.test.ts', testName: 'AC002', lineNumbers: [1] }
        }
      });
      
      await engine.createLink({
        requirementId: 'AC-003',
        artifact: {
          type: ArtifactType.DESIGN,
          filePath: 'docs/ac003.md',
          references: { type: 'design', filePath: 'docs/ac003.md' }
        }
      });
      
      const report = await engine.analyzeCoverage([model]);
      
      expect(report.byType[ArtifactType.CODE]).toBe(1);
      expect(report.byType[ArtifactType.TEST]).toBe(1);
      expect(report.byType[ArtifactType.DESIGN]).toBe(1);
    });

    it('should include generated timestamp', async () => {
      const model = createSampleModel();
      const report = await engine.analyzeCoverage([model]);
      
      expect(report.generatedAt).toBeInstanceOf(Date);
    });
  });

  describe('Coverage Status', () => {
    it('should return "full" for requirements with code and tests', async () => {
      await engine.createLink({
        requirementId: 'AC-001',
        artifact: {
          type: ArtifactType.CODE,
          filePath: 'src/ac001.ts',
          references: { type: 'code', filePath: 'src/ac001.ts', lineNumbers: [1] }
        }
      });
      
      await engine.createLink({
        requirementId: 'AC-001',
        artifact: {
          type: ArtifactType.TEST,
          filePath: 'tests/ac001.test.ts',
          references: { type: 'test', filePath: 'tests/ac001.test.ts', testName: 'AC001', lineNumbers: [1] }
        }
      });
      
      const status = await engine.getCoverageStatus('AC-001');
      expect(status).toBe(CoverageStatus.FULL);
    });

    it('should return "partial" for requirements with only code', async () => {
      await engine.createLink({
        requirementId: 'AC-001',
        artifact: {
          type: ArtifactType.CODE,
          filePath: 'src/ac001.ts',
          references: { type: 'code', filePath: 'src/ac001.ts', lineNumbers: [1] }
        }
      });
      
      const status = await engine.getCoverageStatus('AC-001');
      expect(status).toBe(CoverageStatus.PARTIAL);
    });

    it('should return "none" for unlinked requirements', async () => {
      const status = await engine.getCoverageStatus('AC-999');
      expect(status).toBe(CoverageStatus.NONE);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════════
  // VERSION UPDATE HANDLING
  // ═══════════════════════════════════════════════════════════════════════════════

  describe('Requirement Version Updates', () => {
    it('should detect changes in acceptance criteria', async () => {
      const oldModel = createSampleModel();
      
      const newModel: RequirementModel = {
        ...oldModel,
        acceptanceCriteria: [
          ...oldModel.acceptanceCriteria,
          {
            id: 'AC-004',
            description: 'New criterion',
            category: 'functional',
            priority: 'could'
          }
        ],
        metadata: {
          ...oldModel.metadata,
          version: '1.1.0'
        }
      };
      
      // Create a link first
      await engine.createLink({
        requirementId: 'AC-001',
        artifact: {
          type: ArtifactType.CODE,
          filePath: 'src/ac001.ts',
          references: { type: 'code', filePath: 'src/ac001.ts', lineNumbers: [1] }
        }
      });
      
      const impact = await engine.handleRequirementUpdate('AC-001', oldModel, newModel);
      
      expect(impact.criteriaChanged).toBe(true);
      expect(impact.recommendedAction).toBe('revalidate');
    });

    it('should mark links for re-validation when criteria change', async () => {
      const oldModel = createSampleModel();
      
      const newModel: RequirementModel = {
        ...oldModel,
        acceptanceCriteria: oldModel.acceptanceCriteria.map(ac => 
          ac.id === 'AC-001' ? { ...ac, description: 'Changed description' } : ac
        ),
        metadata: {
          ...oldModel.metadata,
          version: '1.1.0'
        }
      };
      
      // Create a link
      await engine.createLink({
        requirementId: 'AC-001',
        artifact: {
          type: ArtifactType.CODE,
          filePath: 'src/ac001.ts',
          references: { type: 'code', filePath: 'src/ac001.ts', lineNumbers: [1] }
        }
      });
      
      await engine.handleRequirementUpdate('AC-001', oldModel, newModel);
      
      const links = await engine.getAllLinks();
      expect(links[0].status).toBe(LinkStatus.REQUIRES_REVALIDATION);
    });

    it('should return affected links in impact report', async () => {
      const oldModel = createSampleModel();
      const newModel = { ...oldModel, metadata: { ...oldModel.metadata, version: '1.1.0' } };
      
      // Create multiple links for AC-001
      await engine.createLink({
        requirementId: 'AC-001',
        artifact: {
          type: ArtifactType.CODE,
          filePath: 'src/ac001a.ts',
          references: { type: 'code', filePath: 'src/ac001a.ts', lineNumbers: [1] }
        }
      });
      
      await engine.createLink({
        requirementId: 'AC-001',
        artifact: {
          type: ArtifactType.TEST,
          filePath: 'tests/ac001.test.ts',
          references: { type: 'test', filePath: 'tests/ac001.test.ts', testName: 'AC001', lineNumbers: [1] }
        }
      });
      
      const impact = await engine.handleRequirementUpdate('AC-001', oldModel, newModel);
      
      expect(impact.affectedLinks).toHaveLength(2);
    });

    it('should preserve links when criteria unchanged', async () => {
      const oldModel = createSampleModel();
      const newModel = {
        ...oldModel,
        project: {
          ...oldModel.project,
          description: 'Updated description' // Changed non-criteria field
        },
        metadata: {
          ...oldModel.metadata,
          version: '1.1.0'
        }
      };
      
      await engine.createLink({
        requirementId: 'AC-001',
        artifact: {
          type: ArtifactType.CODE,
          filePath: 'src/ac001.ts',
          references: { type: 'code', filePath: 'src/ac001.ts', lineNumbers: [1] }
        }
      });
      
      const impact = await engine.handleRequirementUpdate('AC-001', oldModel, newModel);
      
      expect(impact.criteriaChanged).toBe(false);
      expect(impact.recommendedAction).toBe('review');
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════════
  // LINK MANAGEMENT
  // ═══════════════════════════════════════════════════════════════════════════════

  describe('Link Management', () => {
    it('should return all links', async () => {
      await engine.createLink({
        requirementId: 'AC-001',
        artifact: {
          type: ArtifactType.CODE,
          filePath: 'src/ac001.ts',
          references: { type: 'code', filePath: 'src/ac001.ts', lineNumbers: [1] }
        }
      });
      
      const allLinks = await engine.getAllLinks();
      
      expect(allLinks).toHaveLength(1);
      expect(allLinks[0].requirementId).toBe('AC-001');
    });

    it('should delete links', async () => {
      const link = await engine.createLink({
        requirementId: 'AC-001',
        artifact: {
          type: ArtifactType.CODE,
          filePath: 'src/ac001.ts',
          references: { type: 'code', filePath: 'src/ac001.ts', lineNumbers: [1] }
        }
      });
      
      await engine.deleteLink(link.linkId);
      
      const allLinks = await engine.getAllLinks();
      expect(allLinks).toHaveLength(0);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════════
  // PATTERN MATCHING
  // ═══════════════════════════════════════════════════════════════════════════════

  describe('Pattern Matching', () => {
    it('should match various requirement reference patterns', async () => {
      const testCases = [
        { content: '// AC-001', expected: 'AC-001' },
        { content: '/* AC-002 */', expected: 'AC-002' },
        { content: '@requirement REQ-003', expected: 'REQ-003' },
        { content: '# REQ-004', expected: 'REQ-004' },
        { content: '<!-- AC-005 -->', expected: 'AC-005' },
        { content: '[[REQ-006]]', expected: 'REQ-006' }
      ];
      
      for (const testCase of testCases) {
        const filePath = join(projectRoot, `pattern-test.ts`);
        await fs.writeFile(filePath, testCase.content, 'utf-8');
        
        const result = await engine.scanFile(filePath);
        
        expect(result.requirementsFound).toHaveLength(1);
        expect(result.requirementsFound[0].requirementId).toBe(testCase.expected);
      }
    });

    it('should handle multiple references on same line', async () => {
      const content = '// Implements AC-001 and AC-002';
      const filePath = join(projectRoot, 'multi-ref.ts');
      await fs.writeFile(filePath, content, 'utf-8');
      
      const result = await engine.scanFile(filePath);
      
      // Should capture all references
      const ids = result.requirementsFound.map(r => r.requirementId);
      expect(ids).toContain('AC-001');
      expect(ids).toContain('AC-002');
    });
  });
});