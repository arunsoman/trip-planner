/**
 * RequirementStore - Persists requirements with versioning and CRUD operations
 */
import { promises as fs } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import type { RequirementModel } from '../types/index.js';
import {
  type VersionedRequirementModel,
  type SaveResult,
  type VersionDiff,
  type DiffEntry,
  type StoreConfig,
  type VersionSummary,
  StoreError,
  StoreErrorCode
} from './types.js';

/**
 * Class to persist, version, and manage structured requirements.
 * Implements JSON file persistence with soft-delete and versioning.
 */
export class RequirementStore {
  private directory: string | null = null;
  private manifestPath: string | null = null;
  private manifest: Map<string, VersionedRequirementModel> = new Map();
  private nextVersionNumber: number = 1;

  /**
   * Creates a new RequirementStore instance.
   * The store must be initialized with a directory before use.
   */
  constructor() {
    // Store starts uninitialized
  }

  /**
   * Initialize the store with a directory path.
   * Must be called before any other operation.
   */
  async initialize(config: StoreConfig): Promise<void> {
    if (!config.directory) {
      throw new StoreError(
        StoreErrorCode.FILE_SYSTEM_ERROR,
        'Directory path is required'
      );
    }

    this.directory = config.directory;
    this.manifestPath = join(this.directory, '.manifest.json');

    // Ensure directory exists
    await fs.mkdir(this.directory, { recursive: true });

    // Load existing manifest if present
    await this.loadManifest();
  }

  /**
   * Check if store is initialized and throw error if not
   */
  private ensureInitialized(): void {
    if (!this.directory || !this.manifestPath) {
      throw new StoreError(
        StoreErrorCode.NOT_INITIALIZED,
        'Store is not initialized. Call initialize() with a directory path first.'
      );
    }
  }

  /**
   * Generate a unique version ID
   */
  private generateVersionId(): string {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substring(2, 10);
    return `v-${timestamp}-${random}`;
  }

  /**
   * Load manifest from disk
   */
  private async loadManifest(): Promise<void> {
    this.ensureInitialized();
    
    try {
      const content = await fs.readFile(this.manifestPath!, 'utf-8');
      const data = JSON.parse(content);
      
      this.manifest.clear();
      this.nextVersionNumber = 1;
      
      if (data.versions && Array.isArray(data.versions)) {
        for (const versionData of data.versions) {
          const version: VersionedRequirementModel = {
            ...versionData,
            createdAt: new Date(versionData.createdAt),
            deletedAt: versionData.deletedAt ? new Date(versionData.deletedAt) : null,
            metadata: {
              ...versionData.metadata,
              parsedAt: new Date(versionData.metadata.parsedAt)
            }
          };
          this.manifest.set(version.versionId, version);
          
          // Track highest version number
          if (version.versionNumber >= this.nextVersionNumber) {
            this.nextVersionNumber = version.versionNumber + 1;
          }
        }
      }
    } catch (error) {
      // Manifest doesn't exist yet or is corrupted - start fresh
      this.manifest.clear();
      this.nextVersionNumber = 1;
    }
  }

  /**
   * Save manifest to disk
   */
  private async saveManifest(): Promise<void> {
    this.ensureInitialized();
    
    const versions = Array.from(this.manifest.values()).map(v => ({
      ...v,
      createdAt: v.createdAt.toISOString(),
      deletedAt: v.deletedAt?.toISOString() ?? null,
      metadata: {
        ...v.metadata,
        parsedAt: v.metadata.parsedAt.toISOString()
      }
    }));
    
    const data = {
      versions,
      nextVersionNumber: this.nextVersionNumber,
      lastUpdated: new Date().toISOString()
    };
    
    await fs.writeFile(this.manifestPath!, JSON.stringify(data, null, 2), 'utf-8');
  }

  /**
   * Convert dates for JSON serialization
   */
  private serializeModel(model: RequirementModel): object {
    return {
      ...model,
      metadata: {
        ...model.metadata,
        parsedAt: model.metadata.parsedAt.toISOString()
      }
    };
  }

  /**
   * Convert dates for JSON deserialization
   */
  private deserializeModel(data: Record<string, unknown>): RequirementModel {
    return {
      ...data,
      metadata: {
        ...(data.metadata as Record<string, unknown>),
        parsedAt: new Date((data.metadata as Record<string, unknown>).parsedAt as string)
      }
    } as RequirementModel;
  }

  /**
   * Save a new requirement model and return its version ID
   * @param model The requirement model to save
   * @returns SaveResult with versionId and versionNumber
   */
  async save(model: RequirementModel): Promise<SaveResult> {
    this.ensureInitialized();
    
    const versionId = this.generateVersionId();
    const versionNumber = this.nextVersionNumber++;
    
    const versionedModel: VersionedRequirementModel = {
      ...model,
      versionId,
      parentVersionId: null,
      createdAt: new Date(),
      deletedAt: null,
      versionNumber
    };
    
    // Save to manifest
    this.manifest.set(versionId, versionedModel);
    await this.saveManifest();
    
    // Save individual file
    const filePath = join(this.directory!, `${versionId}.json`);
    await fs.writeFile(
      filePath,
      JSON.stringify(this.serializeModel(versionedModel), null, 2),
      'utf-8'
    );
    
    return { versionId, versionNumber };
  }

  /**
   * Load a requirement model by version ID
   * @param versionId The version ID to load
   * @returns The requirement model (without version metadata)
   * @throws StoreError if version not found or deleted
   */
  async load(versionId: string): Promise<RequirementModel> {
    this.ensureInitialized();
    
    if (!versionId || typeof versionId !== 'string') {
      throw new StoreError(
        StoreErrorCode.INVALID_VERSION_ID,
        'Invalid version ID provided'
      );
    }
    
    const version = this.manifest.get(versionId);
    
    if (!version) {
      throw new StoreError(
        StoreErrorCode.VERSION_NOT_FOUND,
        `Version not found: ${versionId}`
      );
    }
    
    if (version.deletedAt !== null) {
      throw new StoreError(
        StoreErrorCode.ALREADY_DELETED,
        `Version ${versionId} has been deleted`
      );
    }
    
    // Return model without version metadata
    const { versionId: _, parentVersionId: __, createdAt: ___, deletedAt: ____, versionNumber: _____, ...model } = version;
    return model as RequirementModel;
  }

  /**
   * Create a new version from an existing version with changes
   * Preserves the original version in history
   * @param versionId The version to update
   * @param changes Partial changes to apply
   * @returns SaveResult for the new version
   */
  async update(versionId: string, changes: Partial<RequirementModel>): Promise<SaveResult> {
    this.ensureInitialized();
    
    if (!versionId || typeof versionId !== 'string') {
      throw new StoreError(
        StoreErrorCode.INVALID_VERSION_ID,
        'Invalid version ID provided'
      );
    }
    
    const existingVersion = this.manifest.get(versionId);
    
    if (!existingVersion) {
      throw new StoreError(
        StoreErrorCode.VERSION_NOT_FOUND,
        `Version not found: ${versionId}`
      );
    }
    
    if (existingVersion.deletedAt !== null) {
      throw new StoreError(
        StoreErrorCode.ALREADY_DELETED,
        `Cannot update deleted version: ${versionId}`
      );
    }
    
    // Create new version with merged data
    const newVersionId = this.generateVersionId();
    const newVersionNumber = this.nextVersionNumber++;
    
    const newVersion: VersionedRequirementModel = {
      ...existingVersion,
      ...changes,
      versionId: newVersionId,
      parentVersionId: versionId,
      createdAt: new Date(),
      deletedAt: null,
      versionNumber: newVersionNumber
    };
    
    // Save to manifest
    this.manifest.set(newVersionId, newVersion);
    await this.saveManifest();
    
    // Save individual file
    const filePath = join(this.directory!, `${newVersionId}.json`);
    await fs.writeFile(
      filePath,
      JSON.stringify(this.serializeModel(newVersion), null, 2),
      'utf-8'
    );
    
    return { versionId: newVersionId, versionNumber: newVersionNumber };
  }

  /**
   * Soft-delete a version by setting deletedAt timestamp
   * @param versionId The version to delete
   */
  async delete(versionId: string): Promise<void> {
    this.ensureInitialized();
    
    if (!versionId || typeof versionId !== 'string') {
      throw new StoreError(
        StoreErrorCode.INVALID_VERSION_ID,
        'Invalid version ID provided'
      );
    }
    
    const version = this.manifest.get(versionId);
    
    if (!version) {
      throw new StoreError(
        StoreErrorCode.VERSION_NOT_FOUND,
        `Version not found: ${versionId}`
      );
    }
    
    if (version.deletedAt !== null) {
      throw new StoreError(
        StoreErrorCode.ALREADY_DELETED,
        `Version ${versionId} is already deleted`
      );
    }
    
    // Soft-delete
    version.deletedAt = new Date();
    this.manifest.set(versionId, version);
    await this.saveManifest();
  }

  /**
   * List all non-deleted versions sorted by createdAt
   * @returns Array of version summaries
   */
  async list(): Promise<VersionSummary[]> {
    this.ensureInitialized();
    
    const versions = Array.from(this.manifest.values())
      .filter(v => v.deletedAt === null)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map(v => ({
        versionId: v.versionId,
        versionNumber: v.versionNumber,
        createdAt: v.createdAt,
        projectName: v.project.name
      }));
    
    return versions;
  }

  /**
   * Compare two versions and return structured diff
   * @param versionId1 First version ID
   * @param versionId2 Second version ID
   * @returns Structured diff of acceptanceCriteria, constraints, and highRiskItems
   */
  async diff(versionId1: string, versionId2: string): Promise<VersionDiff> {
    this.ensureInitialized();
    
    if (!versionId1 || !versionId2) {
      throw new StoreError(
        StoreErrorCode.INVALID_VERSION_ID,
        'Both version IDs are required'
      );
    }
    
    const v1 = this.manifest.get(versionId1);
    const v2 = this.manifest.get(versionId2);
    
    if (!v1) {
      throw new StoreError(
        StoreErrorCode.VERSION_NOT_FOUND,
        `Version not found: ${versionId1}`
      );
    }
    
    if (!v2) {
      throw new StoreError(
        StoreErrorCode.VERSION_NOT_FOUND,
        `Version not found: ${versionId2}`
      );
    }
    
    return {
      versionId1,
      versionId2,
      acceptanceCriteria: this.diffArrays(v1.acceptanceCriteria, v2.acceptanceCriteria, 'id'),
      constraints: this.diffArrays(v1.constraints, v2.constraints, 'id'),
      highRiskItems: this.diffArrays(v1.highRiskItems, v2.highRiskItems, 'id')
    };
  }

  /**
   * Helper to diff two arrays of objects by key
   */
  private diffArrays<T extends object>(
    arr1: T[],
    arr2: T[],
    key: keyof T
  ): DiffEntry[] {
    const diff: DiffEntry[] = [];
    const map1 = new Map(arr1.map(item => [String(item[key]), item]));
    const map2 = new Map(arr2.map(item => [String(item[key]), item]));
    
    // Check for added, modified, or unchanged items
    for (const [id, item2] of map2) {
      const item1 = map1.get(id);
      if (!item1) {
        diff.push({
          field: id,
          previous: null,
          current: item2,
          change: 'added'
        });
      } else if (JSON.stringify(item1) !== JSON.stringify(item2)) {
        diff.push({
          field: id,
          previous: item1,
          current: item2,
          change: 'modified'
        });
      } else {
        diff.push({
          field: id,
          previous: item1,
          current: item2,
          change: 'unchanged'
        });
      }
    }
    
    // Check for removed items
    for (const [id, item1] of map1) {
      if (!map2.has(id)) {
        diff.push({
          field: id,
          previous: item1,
          current: null,
          change: 'removed'
        });
      }
    }
    
    // Sort by ID for consistent ordering
    return diff.sort((a, b) => a.field.localeCompare(b.field));
  }

  /**
   * Get full ancestry chain from initial version to current version
   * @param versionId The version to trace back from
   * @returns Array of versions in chronological order (oldest first)
   */
  async getHistory(versionId: string): Promise<VersionSummary[]> {
    this.ensureInitialized();
    
    if (!versionId || typeof versionId !== 'string') {
      throw new StoreError(
        StoreErrorCode.INVALID_VERSION_ID,
        'Invalid version ID provided'
      );
    }
    
    const version = this.manifest.get(versionId);
    
    if (!version) {
      throw new StoreError(
        StoreErrorCode.VERSION_NOT_FOUND,
        `Version not found: ${versionId}`
      );
    }
    
    // Build ancestry chain
    const history: VersionSummary[] = [];
    const seen = new Set<string>();
    let current: VersionedRequirementModel | undefined = version;
    
    // First, traverse backwards to find the root
    const chain: VersionedRequirementModel[] = [];
    while (current) {
      if (seen.has(current.versionId)) {
        // Circular reference detected - break
        break;
      }
      seen.add(current.versionId);
      chain.push(current);
      
      if (current.parentVersionId) {
        current = this.manifest.get(current.parentVersionId);
      } else {
        current = undefined;
      }
    }
    
    // Reverse to get chronological order
    chain.reverse();
    
    // Convert to summaries
    for (const v of chain) {
      history.push({
        versionId: v.versionId,
        versionNumber: v.versionNumber,
        createdAt: v.createdAt,
        projectName: v.project.name
      });
    }
    
    return history;
  }
}

export { StoreError, StoreErrorCode } from './types.js';
