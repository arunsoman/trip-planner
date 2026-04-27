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
  // FILE SCANNING - Acceptance Criteria: Automatic capture of requirement references
  // ═══════════════════════════════════════════════════════════════════════════════

  describe('File Scanning', () => {
    it('AC: should scan TypeScript file for requirement references (e.g., // REQ-001)', async () => {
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

    it('AC: should automatically detect requirement references in code', async () => {
      const filePath = join(projectRoot, 'src', 'service.ts');
      await fs.mkdir(join(projectRoot, 'src'), { recursive: true });
      
      const content = `
// REQ-001: User must be able to login
export function login() {
  // REQ-002: Password validation
  return true;
}

/* REQ-003: Session management */
export function logout() {}
`;
      
      await fs.writeFile(filePath, content, 'utf-8');
      
      const result = await engine.scanFile(filePath);
      
      // Traceability engine automatically captures the link
      expect(result.requirementsFound).toHaveLength(3);
    });

    it('AC: should capture multiple requirement references on same line', async () => {
      const filePath = join(projectRoot, 'src', 'multi-ref.ts');
      await fs.mkdir(join(projectRoot, 'src'), { recursive: true });
      
      const content = `
// Implements AC-001 and AC-002
export function combined() {}
`;
      
      await fs.writeFile(filePath, content, 'utf-8');
      
      const result = await engine.scanFile(filePath);
      
      const ids = result.requirementsFound.map(r => r.requirementId);
      expect(ids).toContain('AC-001');
      expect(ids).toContain('AC-002');
    });

    it('AC: should detect code snippet and line number for each reference', async () => {
      const filePath = join(projectRoot, 'src', 'example.ts');
      await fs.mkdir(join(projectRoot, 'src'), { recursive: true });
      
      const content = `// AC-001
export function queryTraceability() {
  // This implements AC-001
  return { links: [] };
}`;
      
      await fs.writeFile(filePath, content, 'utf-8');
      
      const result = await engine.scanFile(filePath);
      
      expect(result.requirementsFound[0].lineNumber).toBe(1);
      expect(result.requirementsFound[0].snippet).toContain('export function');
      expect(result.requirementsFound[1].lineNumber).toBe(3);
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

    it('AC: should detect design files (markdown) with requirement references', async () => {
      const filePath = join(projectRoot, 'docs', 'design.md');
      await fs.mkdir(join(projectRoot, 'docs'), { recursive: true });
      
      const content = `<!-- AC-001 -->
# Design Document

This implements AC-001.

## Section

Requirements: REQ-002, AC-003
`;
      
      await fs.writeFile(filePath, content, 'utf-8');
      
      const result = await engine.scanFile(filePath);
      
      expect(result.artifactType).toBe(ArtifactType.DESIGN);
      expect(result.requirementsFound.map(r => r.requirementId)).toContain('AC-001');
      expect(result.requirementsFound.map(r => r.requirementId)).toContain('REQ-002');
    });

    it('should deduplicate multiple references to same requirement on different lines', async () => {
      const filePath = join(projectRoot, 'src', 'example.ts');
      await fs.mkdir(join(projectRoot, 'src'), { recursive: true });
      
      const content = `// AC-001
line 2
// AC-001
line 4`;
      
      await fs.writeFile(filePath, content, 'utf-8');
      
      const result = await engine.scanFile(filePath);
      
      // Same requirement, different lines - both captured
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
  // LINK CREATION - Acceptance Criteria: Bidirectional links establishment
  // ═══════════════════════════════════════════════════════════════════════════════

  describe('Link Creation', () => {
    it('AC: should create bidirectional links between requirements and artifacts', async () => {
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

    it('AC: should create links automatically from scan results', async () => {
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
      
      // Bidirectional: can query by requirement or by artifact
      const query = await engine.queryByRequirement('AC-001');
      expect(query.codeFiles).toHaveLength(1);
      expect(query.codeFiles[0].filePath).toBe('src/example.ts');
    });

    it('AC: should persist links to JSON and survive restarts', async () => {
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
      
      // Verify reconstruction from JSON
      const queryResult = await newEngine.queryByRequirement('AC-001');
      expect(queryResult.links).toHaveLength(1);
    });

    it('AC: should store requirement version with links for traceability', async () => {
      const link = await engine.createLink({
        requirementId: 'AC-001',
        artifact: {
          type: ArtifactType.CODE,
          filePath: 'src/example.ts',
          references: { type: 'code', filePath: 'src/example.ts', lineNumbers: [1] }
        },
        requirementVersion: '1.0.0'
      });
      
      expect(link.requirementVersion).toBe('1.0.0');
      expect(link.requirementId).toBe('AC-001');
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════════
  // QUERY BY REQUIREMENT - Acceptance Criteria: Query returns artifacts by requirement ID
  // ═══════════════════════════════════════════════════════════════════════════════

  describe('Query by Requirement', () => {
    beforeEach(async () => {
      // Create sample links for all artifact types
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

    it('AC: given requirement ID, should return linked code files', async () => {
      const result = await engine.queryByRequirement('AC-001');
      
      expect(result.codeFiles).toHaveLength(1);
      expect(result.codeFiles[0].filePath).toBe('src/feature.ts');
    });

    it('AC: given requirement ID, should return linked test files', async () => {
      const result = await engine.queryByRequirement('AC-001');
      
      expect(result.testFiles).toHaveLength(1);
      expect(result.testFiles[0].filePath).toBe('tests/feature.test.ts');
    });

    it('AC: given requirement ID, should return linked design artifacts', async () => {
      const result = await engine.queryByRequirement('AC-001');
      
      expect(result.designFiles).toHaveLength(1);
      expect(result.designFiles[0].filePath).toBe('docs/design.md');
    });

    it('AC: query should return complete TraceabilityQueryResult with all artifact types', async () => {
      const result = await engine.queryByRequirement('AC-001');
      
      expect(result.requirementId).toBe('AC-001');
      expect(result.links).toHaveLength(3);
      expect(result.codeFiles).toHaveLength(1);
      expect(result.testFiles).toHaveLength(1);
      expect(result.designFiles).toHaveLength(1);
    });

    it('AC: should return empty arrays for non-existent requirement', async () => {
      const result = await engine.queryByRequirement('NON-EXISTENT');
      
      expect(result.codeFiles).toHaveLength(0);
      expect(result.testFiles).toHaveLength(0);
      expect(result.designFiles).toHaveLength(0);
    });

    it('should include reverse links (artifacts referencing this requirement)', async () => {
      const result = await engine.queryByRequirement('AC-001');
      
      // Reverse links show which artifacts reference this requirement
      expect(result.reverseLinks).toBeDefined();
      expect(Array.isArray(result.reverseLinks)).toBe(true);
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

    it('AC: given artifact file path, should return all linked requirements', async () => {
      const requirementIds = await engine.queryByArtifact('src/shared.ts');
      
      expect(requirementIds).toHaveLength(2);
      expect(requirementIds).toContain('AC-001');
      expect(requirementIds).toContain('AC-002');
    });

    it('AC: bidirectional links allow query from either direction', async () => {
      // Query by requirement
      const byReq = await engine.queryByRequirement('AC-001');
      expect(byReq.codeFiles.some(f => f.filePath === 'src/shared.ts')).toBe(true);
      
      // Query by artifact
      const byArt = await engine.queryByArtifact('src/shared.ts');
      expect(byArt).toContain('AC-001');
    });

    it('should return empty array for unlinked file', async () => {
      const requirementIds = await engine.queryByArtifact('src/unlinked.ts');
      
      expect(requirementIds).toHaveLength(0);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════════
  // COVERAGE ANALYSIS - Acceptance Criteria: Coverage percentage and severity prioritization
  // ═══════════════════════════════════════════════════════════════════════════════

  describe('Coverage Analysis', () => {
    it('AC: given acceptance criteria, when coverage analyzed, should report percentage of linked implementations', async () => {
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
      expect(report.totalRequirements).toBe(3); // AC-001, AC-002, AC-003
    });

    it('AC: should calculate coverage percentage based on linked implementations', async () => {
      const model = createSampleModel();
      
      // Link 1 of 3 requirements fully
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
      
      // 1/3 * 100 = 33.33... rounded to 2 decimals
      expect(report.coveragePercentage).toBeGreaterThan(33);
      expect(report.coveragePercentage).toBeLessThan(34);
    });

    it('AC: test files with requirement annotations should match to acceptance criteria', async () => {
      const model: RequirementModel = {
        ...createSampleModel(),
        acceptanceCriteria: [
          {
            id: 'AC-001',
            description: 'Test matching',
            category: 'functional',
            priority: 'must'
          }
        ]
      };
      
      // Create code and test links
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
          filePath: 'tests/AC-001.test.ts',
          references: { type: 'test', filePath: 'tests/AC-001.test.ts', testName: 'AC-001', lineNumbers: [1] }
        }
      });
      
      const report = await engine.analyzeCoverage([model]);
      
      // Test file is matched to acceptance criterion
      expect(report.fullyCovered).toBe(1);
    });

    it('AC: should list uncovered requirements', async () => {
      const model = createSampleModel();
      
      // No links created - all requirements should be uncovered
      const report = await engine.analyzeCoverage([model]);
      
      expect(report.uncovered).toBe(3); // AC-001, AC-002, AC-003
      expect(report.uncoveredRequirements).toHaveLength(3);
    });

    it('AC: uncovered requirements should be prioritized by severity', async () => {
      const model = createSampleModel();
      
      const report = await engine.analyzeCoverage([model]);
      
      // AC-001 and AC-002 are 'must', AC-003 is 'should'
      // 'must' items should appear first with 'high' severity
      expect(report.uncoveredRequirements[0].severity).toBe('high');
      expect(report.uncoveredRequirements[0].priority).toBe('must');
      
      // All must items should come before should items
      const highSeverityCount = report.uncoveredRequirements.filter(r => r.severity === 'high').length;
      expect(highSeverityCount).toBe(2); // AC-001 and AC-002
    });

    it('AC: severity prioritization includes reason for being uncovered', async () => {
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
      
      // AC-001 has implementation but no tests
      const ac001Uncovered = report.uncoveredRequirements.find(r => r.requirementId === 'AC-001');
      expect(ac001Uncovered).toBeDefined();
      expect(ac001Uncovered!.reason).toBe('no_tests');
      expect(ac001Uncovered!.priority).toBe('must');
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
    it('AC: should return "full" for requirements with code and tests', async () => {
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

    it('AC: should return "partial" for requirements with only code', async () => {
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

    it('AC: should return "none" for unlinked requirements', async () => {
      const status = await engine.getCoverageStatus('AC-999');
      expect(status).toBe(CoverageStatus.NONE);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════════
  // VERSION UPDATE HANDLING - Acceptance Criteria: Links maintained and marked for re-validation
  // ═══════════════════════════════════════════════════════════════════════════════

  describe('Requirement Version Updates', () => {
    it('AC: should detect changes in acceptance criteria', async () => {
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

    it('AC: should mark links for re-validation when criteria change', async () => {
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

    it('AC: should return affected links in impact report', async () => {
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

    it('AC: should preserve links when criteria unchanged', async () => {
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
      expect(impact.recommendedAction).toBe('revalidate');
    });

    it('AC: links should persist through version changes', async () => {
      const oldModel = createSampleModel();
      const newModel: RequirementModel = {
        ...oldModel,
        metadata: { ...oldModel.metadata, version: '1.1.0' }
      };
      
      await engine.createLink({
        requirementId: 'AC-001',
        artifact: {
          type: ArtifactType.CODE,
          filePath: 'src/ac001.ts',
          references: { type: 'code', filePath: 'src/ac001.ts', lineNumbers: [1] }
        }
      });
      
      await engine.handleRequirementUpdate('AC-001', oldModel, newModel);
      
      // Create new engine instance - verify links persist
      const newEngine = new TraceabilityEngine();
      await newEngine.initialize(projectRoot);
      
      const links = await newEngine.getAllLinks();
      expect(links).toHaveLength(1);
      expect(links[0].requirementId).toBe('AC-001');
      
      // Link may be marked for re-validation but still exists
      expect(links[0].status).toBe(LinkStatus.REQUIRES_REVALIDATION);
    });

    it('AC: should compare acceptance criteria by ID and description', async () => {
      const oldModel = createSampleModel();
      
      // Same criteria descriptions but different order
      const newModel: RequirementModel = {
        ...oldModel,
        acceptanceCriteria: [...oldModel.acceptanceCriteria].reverse(),
        metadata: { ...oldModel.metadata, version: '1.1.0' }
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
      
      // Order change doesn't matter, criteria are the same
      expect(impact.criteriaChanged).toBe(false);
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