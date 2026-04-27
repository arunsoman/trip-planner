/**
 * TraceabilityEngine - Links requirements to code, tests, and design artifacts
 * 
 * Provides:
 * - Automatic discovery of requirement references in source files
 * - Bidirectional linking between requirements and artifacts
 * - Coverage analysis with severity-based prioritization
 * - JSON persistence for durability
 * - Version-aware link management
 */
import { promises as fs } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import type { RequirementModel, AcceptanceCriterion } from '../types/index.js';
import {
  type TraceabilityConfig,
  type TraceabilityLink,
  type ArtifactInfo,
  type ArtifactReference,
  type FileScanResult,
  type RequirementReference,
  type TraceabilityQueryResult,
  type CoverageReport,
  type CoverageStatus,
  type UncoveredRequirement,
  type LinkRequest,
  type VersionChangeImpact,
  ArtifactType,
  LinkStatus,
  TraceabilityError,
  TraceabilityErrorCode,
  DEFAULT_TRACEABILITY_CONFIG
} from './types.js';

/**
 * Main TraceabilityEngine class
 * Manages bidirectional links between requirements and artifacts
 */
export class TraceabilityEngine {
  private config: TraceabilityConfig;
  private storagePath: string | null = null;
  private links: Map<string, TraceabilityLink> = new Map();
  private requirementsCache: Map<string, RequirementModel> = new Map();
  private initialized = false;

  constructor(config: Partial<TraceabilityConfig> = {}) {
    this.config = { ...DEFAULT_TRACEABILITY_CONFIG, ...config };
  }

  /**
   * Initialize the traceability engine with a project root
   * @param projectRoot Root directory of the project
   * @returns Promise that resolves when initialized
   */
  async initialize(projectRoot: string): Promise<void> {
    this.storagePath = resolve(projectRoot, this.config.storageDirectory);
    
    // Ensure storage directory exists
    await fs.mkdir(this.storagePath, { recursive: true });
    
    // Load existing traceability data
    await this.loadTraceabilityData();
    
    this.initialized = true;
  }

  /**
   * Check if engine is initialized
   */
  private ensureInitialized(): void {
    if (!this.initialized) {
      throw new TraceabilityError(
        TraceabilityErrorCode.NOT_INITIALIZED,
        'TraceabilityEngine not initialized. Call initialize() first.'
      );
    }
  }

  /**
   * Generate unique link ID
   */
  private generateLinkId(): string {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substring(2, 10);
    return `link-${timestamp}-${random}`;
  }

  /**
   * Scan a file for requirement references
   * Uses configured patterns to detect requirement IDs
   * 
   * @param filePath Path to the file to scan
   * @param content File content (optional - will read if not provided)
   * @param artifactType Override artifact type detection
   * @returns FileScanResult with found references
   */
  async scanFile(
    filePath: string, 
    content?: string,
    artifactType?: ArtifactType
  ): Promise<FileScanResult> {
    this.ensureInitialized();

    const fileContent = content ?? await fs.readFile(filePath, 'utf-8');
    const stats = await fs.stat(filePath);
    
    // Auto-detect artifact type if not provided
    const type = artifactType ?? this.detectArtifactType(filePath);
    
    const requirementsFound: RequirementReference[] = [];
    const lines = fileContent.split('\n');

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      
      for (const pattern of this.config.requirementPatterns) {
        // Reset regex lastIndex for global patterns
        pattern.lastIndex = 0;
        let match: RegExpExecArray | null;
        
        while ((match = pattern.exec(line)) !== null) {
          const requirementId = match[1];
          if (requirementId && this.isValidRequirementId(requirementId)) {
            requirementsFound.push({
              requirementId,
              lineNumber: i + 1,
              column: match.index,
              snippet: this.extractSnippet(lines, i)
            });
          }
        }
      }
    }

    return {
      filePath: relative(process.cwd(), filePath),
      artifactType: type,
      requirementsFound: this.deduplicateReferences(requirementsFound),
      lastModified: stats.mtime
    };
  }

  /**
   * Scan multiple files for requirement references
   * @param filePaths Array of file paths to scan
   * @returns Array of FileScanResults
   */
  async scanFiles(filePaths: string[]): Promise<FileScanResult[]> {
    const results: FileScanResult[] = [];
    
    for (const filePath of filePaths) {
      try {
        const result = await this.scanFile(filePath);
        results.push(result);
      } catch (error) {
        // Log error but continue scanning other files
        console.warn(`Failed to scan ${filePath}:`, error);
      }
    }
    
    return results;
  }

  /**
   * Create a link between a requirement and an artifact
   * Automatically captures bidirectional relationship
   * 
   * @param request Link creation request
   * @returns Created TraceabilityLink
   */
  async createLink(request: LinkRequest): Promise<TraceabilityLink> {
    this.ensureInitialized();

    const link: TraceabilityLink = {
      linkId: this.generateLinkId(),
      requirementId: request.requirementId,
      artifact: request.artifact,
      createdAt: new Date(),
      lastVerifiedAt: new Date(),
      status: LinkStatus.ACTIVE,
      requirementVersion: request.requirementVersion ?? '1.0.0'
    };

    this.links.set(link.linkId, link);
    await this.saveTraceabilityData();

    return link;
  }

  /**
   * Create links automatically from scan results
   * @param scanResult Result from scanning a file
   * @returns Array of created links
   */
  async createLinksFromScan(scanResult: FileScanResult): Promise<TraceabilityLink[]> {
    const links: TraceabilityLink[] = [];

    // Group references by requirement ID
    const refsByRequirement = new Map<string, RequirementReference[]>();
    for (const ref of scanResult.requirementsFound) {
      const existing = refsByRequirement.get(ref.requirementId) ?? [];
      existing.push(ref);
      refsByRequirement.set(ref.requirementId, existing);
    }

    // Create links for each requirement
    for (const [requirementId, refs] of refsByRequirement) {
      const linkRequest: LinkRequest = {
        requirementId,
        artifact: {
          type: scanResult.artifactType,
          filePath: scanResult.filePath,
          references: this.buildArtifactReference(scanResult.artifactType, scanResult.filePath, refs),
          description: `Auto-detected from ${scanResult.artifactType} file`
        }
      };

      const link = await this.createLink(linkRequest);
      links.push(link);
    }

    return links;
  }

  /**
   * Query traceability for a specific requirement
   * Returns linked code files, test files, and design artifacts
   * 
   * @param requirementId Requirement ID to query
   * @returns TraceabilityQueryResult with all linked artifacts
   */
  async queryByRequirement(requirementId: string): Promise<TraceabilityQueryResult> {
    this.ensureInitialized();

    const matchingLinks = Array.from(this.links.values())
      .filter(link => link.requirementId === requirementId);

    const codeFiles: ArtifactInfo[] = [];
    const testFiles: ArtifactInfo[] = [];
    const designFiles: ArtifactInfo[] = [];

    for (const link of matchingLinks) {
      switch (link.artifact.type) {
        case ArtifactType.CODE:
          codeFiles.push(link.artifact);
          break;
        case ArtifactType.TEST:
          testFiles.push(link.artifact);
          break;
        case ArtifactType.DESIGN:
          designFiles.push(link.artifact);
          break;
      }
    }

    // Find reverse links (artifacts that reference this requirement)
    const reverseLinks = Array.from(this.links.values())
      .filter(link => {
        // Check if this requirement is referenced in another artifact
        return link.requirementId !== requirementId;
      });

    return {
      requirementId,
      links: matchingLinks,
      reverseLinks: reverseLinks.filter(l => 
        codeFiles.some(f => f.filePath === l.artifact.filePath) ||
        testFiles.some(f => f.filePath === l.artifact.filePath) ||
        designFiles.some(f => f.filePath === l.artifact.filePath)
      ),
      codeFiles,
      testFiles,
      designFiles
    };
  }

  /**
   * Query traceability for a specific file (artifact)
   * Returns all requirements linked to this file
   * 
   * @param filePath File path to query
   * @returns Array of linked requirement IDs
   */
  async queryByArtifact(filePath: string): Promise<string[]> {
    this.ensureInitialized();

    const matchingLinks = Array.from(this.links.values())
      .filter(link => link.artifact.filePath === filePath);

    // Return unique requirement IDs
    return [...new Set(matchingLinks.map(link => link.requirementId))];
  }

  /**
   * Analyze coverage based on acceptance criteria
   * Returns percentage of requirements with linked implementations
   * 
   * Prioritizes uncovered requirements by severity
   * 
   * @param requirements List of requirements to analyze
   * @returns CoverageReport with statistics and uncovered items
   */
  async analyzeCoverage(requirements: RequirementModel[]): Promise<CoverageReport> {
    this.ensureInitialized();

    const requirementCounts = new Map<string, {
      requirementId: string;
      description: string;
      priority: 'must' | 'should' | 'could';
      hasCode: boolean;
      hasTest: boolean;
      hasDesign: boolean;
    }>();

    // Extract acceptance criteria from all requirements
    for (const req of requirements) {
      for (const ac of req.acceptanceCriteria) {
        requirementCounts.set(ac.id, {
          requirementId: ac.id,
          description: ac.description,
          priority: ac.priority,
          hasCode: false,
          hasTest: false,
          hasDesign: false
        });
      }
    }

    // Count linked artifacts by type
    for (const link of this.links.values()) {
      const count = requirementCounts.get(link.requirementId);
      if (count) {
        switch (link.artifact.type) {
          case ArtifactType.CODE:
            count.hasCode = true;
            break;
          case ArtifactType.TEST:
            count.hasTest = true;
            break;
          case ArtifactType.DESIGN:
            count.hasDesign = true;
            break;
        }
      }
    }

    // Calculate statistics
    const total = requirementCounts.size;
    let fullyCovered = 0;
    let partiallyCovered = 0;
    let uncovered = 0;
    const uncoveredRequirements: UncoveredRequirement[] = [];

    for (const count of requirementCounts.values()) {
      const hasImplementation = count.hasCode || count.hasDesign;
      const hasTests = count.hasTest;

      if (hasImplementation && hasTests) {
        fullyCovered++;
      } else if (hasImplementation || hasTests) {
        partiallyCovered++;
        
        // Add to uncovered list if missing tests
        if (!hasTests) {
          uncoveredRequirements.push({
            requirementId: count.requirementId,
            description: count.description,
            priority: count.priority,
            severity: this.calculateSeverity(count.priority, true),
            reason: 'no_tests'
          });
        }
      } else {
        uncovered++;
        uncoveredRequirements.push({
          requirementId: count.requirementId,
          description: count.description,
          priority: count.priority,
          severity: this.calculateSeverity(count.priority, false),
          reason: 'no_implementation'
        });
      }
    }

    // Sort uncovered requirements by severity (high first)
    uncoveredRequirements.sort((a, b) => {
      const severityOrder = { high: 0, medium: 1, low: 2 };
      return severityOrder[a.severity] - severityOrder[b.severity];
    });

    // Count by type
    const byType: Record<ArtifactType, number> = {
      [ArtifactType.CODE]: 0,
      [ArtifactType.TEST]: 0,
      [ArtifactType.DESIGN]: 0
    };

    for (const link of this.links.values()) {
      byType[link.artifact.type]++;
    }

    // Calculate coverage percentage
    const coveragePercentage = total > 0 ? ((fullyCovered + partiallyCovered * 0.5) / total) * 100 : 0;

    return {
      totalRequirements: total,
      fullyCovered,
      partiallyCovered,
      uncovered,
      coveragePercentage: Math.round(coveragePercentage * 100) / 100,
      uncoveredRequirements,
      byType,
      generatedAt: new Date()
    };
  }

  /**
   * Handle requirement version update
   * Checks if acceptance criteria changed and marks links for re-validation
   * 
   * @param requirementId Requirement that was updated
   * @param previousVersion Previous version of the requirement
   * @param currentVersion Current version of the requirement
   * @returns VersionChangeImpact with affected links and recommended action
   */
  async handleRequirementUpdate(
    requirementId: string,
    previousVersion: RequirementModel,
    currentVersion: RequirementModel
  ): Promise<VersionChangeImpact> {
    this.ensureInitialized();

    // Compare acceptance criteria
    const criteriaChanged = this.hasCriteriaChanged(previousVersion, currentVersion);
    
    // Find affected links
    const affectedLinks = Array.from(this.links.values())
      .filter(link => link.requirementId === requirementId);

    let recommendedAction: 'revalidate' | 'review' | 'none' = 'none';

    if (criteriaChanged) {
      // Mark all links for re-validation
      for (const link of affectedLinks) {
        link.status = LinkStatus.REQUIRES_REVALIDATION;
        this.links.set(link.linkId, link);
      }
      await this.saveTraceabilityData();
      recommendedAction = 'revalidate';
    } else if (previousVersion.metadata.version !== currentVersion.metadata.version) {
      // Version changed without criteria change - still mark for revalidation
      for (const link of affectedLinks) {
        link.status = LinkStatus.REQUIRES_REVALIDATION;
        this.links.set(link.linkId, link);
      }
      await this.saveTraceabilityData();
      recommendedAction = 'revalidate';
    } else {
      recommendedAction = affectedLinks.length > 0 ? 'review' : 'none';
    }

    return {
      requirementId,
      previousVersion: previousVersion.metadata.version,
      currentVersion: currentVersion.metadata.version,
      criteriaChanged,
      affectedLinks,
      recommendedAction
    };
  }

  /**
   * Get coverage status for a specific requirement
   * @param requirementId Requirement ID to check
   * @returns CoverageStatus enum value
   */
  async getCoverageStatus(requirementId: string): Promise<CoverageStatus> {
    this.ensureInitialized();

    const links = Array.from(this.links.values())
      .filter(link => link.requirementId === requirementId);

    if (links.length === 0) {
      return 'none' as CoverageStatus;
    }

    const hasCode = links.some(l => l.artifact.type === ArtifactType.CODE || l.artifact.type === ArtifactType.DESIGN);
    const hasTest = links.some(l => l.artifact.type === ArtifactType.TEST);

    if (hasCode && hasTest) {
      return 'full' as CoverageStatus;
    } else if (hasCode || hasTest) {
      return 'partial' as CoverageStatus;
    }

    return 'none' as CoverageStatus;
  }

  /**
   * Get all traceability links
   * @returns Array of all links
   */
  async getAllLinks(): Promise<TraceabilityLink[]> {
    this.ensureInitialized();
    return Array.from(this.links.values());
  }

  /**
   * Delete a link by ID
   * @param linkId Link ID to delete
   */
  async deleteLink(linkId: string): Promise<void> {
    this.ensureInitialized();
    this.links.delete(linkId);
    await this.saveTraceabilityData();
  }

  // ==================== Private Helper Methods ====================

  /**
   * Detect artifact type based on file path
   */
  private detectArtifactType(filePath: string): ArtifactType {
    const normalized = filePath.toLowerCase();
    
    // Check test patterns
    if (this.config.testPatterns.some(p => this.matchesGlob(normalized, p))) {
      return ArtifactType.TEST;
    }
    
    // Check design patterns
    if (this.config.designPatterns.some(p => this.matchesGlob(normalized, p))) {
      return ArtifactType.DESIGN;
    }
    
    // Default to code
    return ArtifactType.CODE;
  }

  /**
   * Simple glob matching
   */
  private matchesGlob(path: string, pattern: string): boolean {
    const regex = pattern
      .replace(/\*\*/g, '___GLOBSTAR___')
      .replace(/\*/g, '[^/]*')
      .replace(/___GLOBSTAR___/g, '.*');
    return new RegExp(regex).test(path);
  }

  /**
   * Validate requirement ID format
   */
  private isValidRequirementId(id: string): boolean {
    return /^[A-Z]+-\d+$/.test(id);
  }

  /**
   * Deduplicate requirements references
   */
  private deduplicateReferences(refs: RequirementReference[]): RequirementReference[] {
    const seen = new Set<string>();
    return refs.filter(ref => {
      const key = `${ref.requirementId}:${ref.lineNumber}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  /**
   * Extract snippet of code around a line
   */
  private extractSnippet(lines: string[], lineIndex: number): string {
    const start = Math.max(0, lineIndex - 1);
    const end = Math.min(lines.length, lineIndex + 2);
    return lines.slice(start, end).join('\n').trim();
  }

  /**
   * Build artifact reference from scan results
   */
  private buildArtifactReference(
    type: ArtifactType, 
    filePath: string, 
    refs: RequirementReference[]
  ): ArtifactReference {
    const lineNumbers = [...new Set(refs.map(r => r.lineNumber))];
    
    if (type === ArtifactType.TEST) {
      // Extract test name from file (simplified)
      const testName = refs[0]?.snippet.match(/(?:it|describe|test)\(['"]([^'"]+)/)?.[1] ?? 'unknown';
      return {
        type: 'test',
        filePath,
        testName,
        lineNumbers
      };
    }

    return {
      type: type === ArtifactType.DESIGN ? 'design' : 'code',
      filePath,
      lineNumbers,
      snippet: refs[0]?.snippet
    };
  }

  /**
   * Calculate severity based on priority and coverage
   */
  private calculateSeverity(
    priority: 'must' | 'should' | 'could',
    hasImplementation: boolean
  ): 'high' | 'medium' | 'low' {
    if (priority === 'must') {
      return hasImplementation ? 'medium' : 'high';
    } else if (priority === 'should') {
      return hasImplementation ? 'low' : 'medium';
    }
    return 'low';
  }

  /**
   * Check if acceptance criteria changed between versions
   */
  private hasCriteriaChanged(v1: RequirementModel, v2: RequirementModel): boolean {
    // Compare acceptance criteria by ID and description
    const ac1 = new Map(v1.acceptanceCriteria.map(ac => [ac.id, ac.description]));
    const ac2 = new Map(v2.acceptanceCriteria.map(ac => [ac.id, ac.description]));

    if (ac1.size !== ac2.size) return true;

    for (const [id, desc] of ac1) {
      if (ac2.get(id) !== desc) return true;
    }

    return false;
  }

  /**
   * Load traceability data from disk
   */
  private async loadTraceabilityData(): Promise<void> {
    const dataPath = join(this.storagePath!, 'traceability.json');
    
    try {
      const content = await fs.readFile(dataPath, 'utf-8');
      const data = JSON.parse(content);
      
      this.links.clear();
      
      if (data.links && Array.isArray(data.links)) {
        for (const link of data.links) {
          this.links.set(link.linkId, {
            ...link,
            createdAt: new Date(link.createdAt),
            lastVerifiedAt: new Date(link.lastVerifiedAt)
          });
        }
      }
    } catch (error) {
      // File doesn't exist or is corrupted - start fresh
      this.links.clear();
    }
  }

  /**
   * Save traceability data to disk
   */
  private async saveTraceabilityData(): Promise<void> {
    const dataPath = join(this.storagePath!, 'traceability.json');
    
    const data = {
      links: Array.from(this.links.values()).map(link => ({
        ...link,
        createdAt: link.createdAt.toISOString(),
        lastVerifiedAt: link.lastVerifiedAt.toISOString()
      })),
      config: this.config,
      lastUpdated: new Date().toISOString()
    };
    
    await fs.writeFile(dataPath, JSON.stringify(data, null, 2), 'utf-8');
  }
}

export * from './types.js';