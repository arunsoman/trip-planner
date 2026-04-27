/**
 * RequirementStore Tests
 * Verifies persistence, versioning, CRUD, diff, and history operations
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { RequirementStore } from '../src/store/RequirementStore.js';
import type { RequirementModel } from '../src/types/index.js';
import { promises as fs } from 'fs';
import { join } from 'path';
import { StoreError, StoreErrorCode } from '../src/store/types.js';

// ═══════════════════════════════════════════════════════════════════════════════
// TEST DATA
// ═══════════════════════════════════════════════════════════════════════════════

const sampleModel: RequirementModel = {
  project: {
    name: 'Test Project',
    description: 'A test project for RequirementStore',
    goal: 'To test all store operations'
  },
  technicalContext: {
    runtime: 'Node.js',
    primaryLogic: [
      { component: 'TestComponent', description: 'Test component description' }
    ]
  },
  acceptanceCriteria: [
    {
      id: 'AC-001',
      description: 'Test acceptance criterion',
      category: 'functional',
      priority: 'must'
    }
  ],
  constraints: [
    {
      id: 'CON-001',
      description: 'Test constraint',
      category: 'technical'
    }
  ],
  highRiskItems: [
    {
      id: 'RISK-001',
      category: 'edge-case',
      description: 'Test risk item',
      mitigations: ['Handle gracefully']
    }
  ],
  metadata: {
    parsedAt: new Date(),
    version: '1.0.0',
    source: 'test'
  }
};

const anotherModel: RequirementModel = {
  project: {
    name: 'Another Project',
    description: 'Another test project',
    goal: 'To test updates and versioning'
  },
  technicalContext: {
    runtime: 'Deno',
    primaryLogic: [
      { component: 'AnotherComponent', description: 'Another component' }
    ]
  },
  acceptanceCriteria: [
    {
      id: 'AC-002',
      description: 'Another acceptance criterion',
      category: 'safety',
      priority: 'should'
    }
  ],
  constraints: [
    {
      id: 'CON-002',
      description: 'Another constraint',
      category: 'business'
    }
  ],
  highRiskItems: [
    {
      id: 'RISK-002',
      category: 'injection',
      description: 'Another risk item'
    }
  ],
  metadata: {
    parsedAt: new Date(),
    version: '1.1.0',
    source: 'test-update'
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// TEST SUITE
// ═══════════════════════════════════════════════════════════════════════════════

describe('RequirementStore', () => {
  let store: RequirementStore;
  const testDir = join(process.cwd(), 'test-store-data');

  beforeEach(async () => {
    store = new RequirementStore();
    // Clean up any existing test directory
    try {
      await fs.rm(testDir, { recursive: true, force: true });
    } catch (error) {
      // Directory may not exist - that's fine
    }
  });

  afterEach(async () => {
    // Clean up test directory after each test
    try {
      await fs.rm(testDir, { recursive: true, force: true });
    } catch (error) {
      // Directory may not exist - that's fine
    }
  });

  // ───────────────────────────────────────────────────────────────────────────
  // SAVE OPERATIONS
  // ───────────────────────────────────────────────────────────────────────────

  describe('save()', () => {
    it('should save a RequirementModel with auto-generated version ID', async () => {
      await store.initialize({ directory: testDir });
      
      const result = await store.save(sampleModel);
      
      expect(result).toHaveProperty('versionId');
      expect(result).toHaveProperty('versionNumber');
      expect(result.versionId).toMatch(/^v-[a-z0-9]+-[a-z0-9]+$/);
      expect(result.versionNumber).toBe(1);
    });

    it('should increment version number for subsequent saves', async () => {
      await store.initialize({ directory: testDir });
      
      const result1 = await store.save(sampleModel);
      const result2 = await store.save(anotherModel);
      
      expect(result1.versionNumber).toBe(1);
      expect(result2.versionNumber).toBe(2);
      expect(result1.versionId).not.toBe(result2.versionId);
    });

    it('should create JSON file for saved version', async () => {
      await store.initialize({ directory: testDir });
      
      const result = await store.save(sampleModel);
      const filePath = join(testDir, `${result.versionId}.json`);
      
      // Check file exists
      const exists = await fs.access(filePath).then(() => true).catch(() => false);
      expect(exists).toBe(true);
      
      // Check file content
      const content = await fs.readFile(filePath, 'utf-8');
      const parsed = JSON.parse(content);
      expect(parsed.project.name).toBe('Test Project');
      expect(parsed.versionId).toBe(result.versionId);
    });

    it('should throw error when not initialized', async () => {
      const promise = store.save(sampleModel);
      
      await expect(promise).rejects.toThrow('Store is not initialized');
      await expect(promise).rejects.toBeInstanceOf(StoreError);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // LOAD OPERATIONS
  // ───────────────────────────────────────────────────────────────────────────

  describe('load()', () => {
    it('should return the RequirementModel for a valid version ID', async () => {
      await store.initialize({ directory: testDir });
      
      const saveResult = await store.save(sampleModel);
      const loaded = await store.load(saveResult.versionId);
      
      expect(loaded.project.name).toBe(sampleModel.project.name);
      expect(loaded.acceptanceCriteria).toHaveLength(1);
    });

    it('should throw error for non-existent version ID', async () => {
      await store.initialize({ directory: testDir });
      
      const promise = store.load('non-existent-id');
      
      await expect(promise).rejects.toThrow('Version not found');
      await expect(promise).rejects.toBeInstanceOf(StoreError);
    });

    it('should throw error for invalid version ID', async () => {
      await store.initialize({ directory: testDir });
      
      const promise = store.load('');
      
      await expect(promise).rejects.toThrow('Invalid version ID');
    });

    it('should throw error when loading deleted version', async () => {
      await store.initialize({ directory: testDir });
      
      const saveResult = await store.save(sampleModel);
      await store.delete(saveResult.versionId);
      
      const promise = store.load(saveResult.versionId);
      
      await expect(promise).rejects.toThrow('has been deleted');
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // UPDATE OPERATIONS
  // ───────────────────────────────────────────────────────────────────────────

  describe('update()', () => {
    it('should create a new version when updating existing version', async () => {
      await store.initialize({ directory: testDir });
      
      const saveResult = await store.save(sampleModel);
      const updateResult = await store.update(saveResult.versionId, {
        project: { ...sampleModel.project, name: 'Updated Project' }
      });
      
      expect(updateResult.versionNumber).toBe(2);
      expect(updateResult.versionId).not.toBe(saveResult.versionId);
    });

    it('should preserve original version in history', async () => {
      await store.initialize({ directory: testDir });
      
      const saveResult = await store.save(sampleModel);
      await store.update(saveResult.versionId, {
        project: { ...sampleModel.project, name: 'Updated' }
      });
      
      // Original should still be loadable
      const original = await store.load(saveResult.versionId);
      expect(original.project.name).toBe('Test Project');
    });

    it('should include parent reference in new version', async () => {
      await store.initialize({ directory: testDir });
      
      const saveResult = await store.save(sampleModel);
      const updateResult = await store.update(saveResult.versionId, {
        project: { ...sampleModel.project, name: 'Updated' }
      });
      
      const history = await store.getHistory(updateResult.versionId);
      expect(history).toHaveLength(2);
      expect(history[0].versionId).toBe(saveResult.versionId);
      expect(history[1].versionId).toBe(updateResult.versionId);
    });

    it('should throw error when updating non-existent version', async () => {
      await store.initialize({ directory: testDir });
      
      const promise = store.update('non-existent', { project: sampleModel.project });
      
      await expect(promise).rejects.toThrow('Version not found');
    });

    it('should throw error when updating deleted version', async () => {
      await store.initialize({ directory: testDir });
      
      const saveResult = await store.save(sampleModel);
      await store.delete(saveResult.versionId);
      
      const promise = store.update(saveResult.versionId, { project: sampleModel.project });
      
      await expect(promise).rejects.toThrow('Cannot update deleted version');
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // DELETE OPERATIONS
  // ───────────────────────────────────────────────────────────────────────────

  describe('delete()', () => {
    it('should soft-delete a version (set deletedAt timestamp)', async () => {
      await store.initialize({ directory: testDir });
      
      const saveResult = await store.save(sampleModel);
      await store.delete(saveResult.versionId);
      
      // Should be excluded from list
      const list = await store.list();
      expect(list.every(v => v.versionId !== saveResult.versionId)).toBe(true);
    });

    it('should throw error when deleting non-existent version', async () => {
      await store.initialize({ directory: testDir });
      
      const promise = store.delete('non-existent');
      
      await expect(promise).rejects.toThrow('Version not found');
    });

    it('should throw error when deleting already deleted version', async () => {
      await store.initialize({ directory: testDir });
      
      const saveResult = await store.save(sampleModel);
      await store.delete(saveResult.versionId);
      const promise = store.delete(saveResult.versionId);
      
      await expect(promise).rejects.toThrow('already deleted');
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // LIST OPERATIONS
  // ───────────────────────────────────────────────────────────────────────────

  describe('list()', () => {
    it('should return all non-deleted versions', async () => {
      await store.initialize({ directory: testDir });
      
      await store.save(sampleModel);
      await store.save(anotherModel);
      
      const list = await store.list();
      expect(list).toHaveLength(2);
    });

    it('should exclude deleted versions from list', async () => {
      await store.initialize({ directory: testDir });
      
      const r1 = await store.save(sampleModel);
      await store.save(anotherModel);
      await store.delete(r1.versionId);
      
      const list = await store.list();
      expect(list).toHaveLength(1);
    });

    it('should return versions sorted by createdAt', async () => {
      await store.initialize({ directory: testDir });
      
      await store.save(sampleModel);
      await new Promise(resolve => setTimeout(resolve, 10));
      await store.save(anotherModel);
      
      const list = await store.list();
      
      expect(list[0].createdAt.getTime()).toBeLessThanOrEqual(list[1].createdAt.getTime());
    });

    it('should return empty array when no versions exist', async () => {
      await store.initialize({ directory: testDir });
      
      const list = await store.list();
      expect(list).toHaveLength(0);
    });

    it('should include version summary fields', async () => {
      await store.initialize({ directory: testDir });
      
      await store.save(sampleModel);
      const list = await store.list();
      
      expect(list[0]).toHaveProperty('versionId');
      expect(list[0]).toHaveProperty('versionNumber');
      expect(list[0]).toHaveProperty('createdAt');
      expect(list[0]).toHaveProperty('projectName');
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // DIFF OPERATIONS
  // ───────────────────────────────────────────────────────────────────────────

  describe('diff()', () => {
    it('should return structured diff of acceptanceCriteria', async () => {
      await store.initialize({ directory: testDir });
      
      const v1 = await store.save(sampleModel);
      const v2 = await store.update(v1.versionId, {
        acceptanceCriteria: [
          ...sampleModel.acceptanceCriteria,
          {
            id: 'AC-002',
            description: 'Another criterion',
            category: 'non-functional',
            priority: 'should'
          }
        ]
      });
      
      const diff = await store.diff(v1.versionId, v2.versionId);
      
      expect(diff.acceptanceCriteria.some(
        entry => entry.change === 'added' && entry.field === 'AC-002'
      )).toBe(true);
    });

    it('should return structured diff of constraints', async () => {
      await store.initialize({ directory: testDir });
      
      const v1 = await store.save(sampleModel);
      const v2 = await store.update(v1.versionId, {
        constraints: [
          {
            id: 'CON-002',
            description: 'Modified constraint',
            category: 'security'
          }
        ]
      });
      
      const diff = await store.diff(v1.versionId, v2.versionId);
      
      expect(diff.constraints.some(
        entry => entry.change === 'added'
      )).toBe(true);
    });

    it('should return structured diff of highRiskItems', async () => {
      await store.initialize({ directory: testDir });
      
      const v1 = await store.save(sampleModel);
      const v2 = await store.update(v1.versionId, {
        highRiskItems: []
      });
      
      const diff = await store.diff(v1.versionId, v2.versionId);
      
      expect(diff.highRiskItems.some(
        entry => entry.change === 'removed'
      )).toBe(true);
    });

    it('should include both versionIds in diff result', async () => {
      await store.initialize({ directory: testDir });
      
      const v1 = await store.save(sampleModel);
      const v2 = await store.save(anotherModel);
      
      const diff = await store.diff(v1.versionId, v2.versionId);
      
      expect(diff.versionId1).toBe(v1.versionId);
      expect(diff.versionId2).toBe(v2.versionId);
    });

    it('should throw error for non-existent first version', async () => {
      await store.initialize({ directory: testDir });
      
      const v1 = await store.save(sampleModel);
      
      const promise = store.diff(v1.versionId, 'non-existent');
      
      await expect(promise).rejects.toThrow('Version not found');
    });

    it('should throw error for non-existent second version', async () => {
      await store.initialize({ directory: testDir });
      
      const v1 = await store.save(sampleModel);
      
      const promise = store.diff('non-existent', v1.versionId);
      
      await expect(promise).rejects.toThrow('Version not found');
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // HISTORY OPERATIONS
  // ───────────────────────────────────────────────────────────────────────────

  describe('getHistory()', () => {
    it('should return full ancestry chain from initial to current', async () => {
      await store.initialize({ directory: testDir });
      
      const v1 = await store.save(sampleModel);
      const v2 = await store.update(v1.versionId, { project: { ...sampleModel.project, name: 'V2' } });
      const v3 = await store.update(v2.versionId, { project: { ...sampleModel.project, name: 'V3' } });
      
      const history = await store.getHistory(v3.versionId);
      
      expect(history).toHaveLength(3);
      expect(history[0].versionId).toBe(v1.versionId);
      expect(history[1].versionId).toBe(v2.versionId);
      expect(history[2].versionId).toBe(v3.versionId);
    });

    it('should return single entry for initial version', async () => {
      await store.initialize({ directory: testDir });
      
      const v1 = await store.save(sampleModel);
      const history = await store.getHistory(v1.versionId);
      
      expect(history).toHaveLength(1);
      expect(history[0].versionId).toBe(v1.versionId);
    });

    it('should return VersionSummary objects with all fields', async () => {
      await store.initialize({ directory: testDir });
      
      const v1 = await store.save(sampleModel);
      const history = await store.getHistory(v1.versionId);
      
      expect(history[0]).toHaveProperty('versionId');
      expect(history[0]).toHaveProperty('versionNumber');
      expect(history[0]).toHaveProperty('createdAt');
      expect(history[0]).toHaveProperty('projectName');
    });

    it('should throw error for non-existent version', async () => {
      await store.initialize({ directory: testDir });
      
      const promise = store.getHistory('non-existent');
      
      await expect(promise).rejects.toThrow('Version not found');
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // INITIALIZATION ERROR HANDLING
  // ───────────────────────────────────────────────────────────────────────────

  describe('initialization error handling', () => {
    it('should throw clear error when calling any method without initialization', async () => {
      const uninitializedStore = new RequirementStore();
      
      await expect(uninitializedStore.save(sampleModel))
        .rejects.toThrow('Store is not initialized');
      await expect(uninitializedStore.load('any'))
        .rejects.toThrow('Store is not initialized');
      await expect(uninitializedStore.update('any', {}))
        .rejects.toThrow('Store is not initialized');
      await expect(uninitializedStore.delete('any'))
        .rejects.toThrow('Store is not initialized');
      await expect(uninitializedStore.list())
        .rejects.toThrow('Store is not initialized');
      await expect(uninitializedStore.diff('a', 'b'))
        .rejects.toThrow('Store is not initialized');
      await expect(uninitializedStore.getHistory('any'))
        .rejects.toThrow('Store is not initialized');
    });

    it('should throw error with clear message', async () => {
      const uninitializedStore = new RequirementStore();
      
      try {
        await uninitializedStore.save(sampleModel);
        fail('Should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(StoreError);
        expect(error.message).toContain('not initialized');
        expect((error as StoreError).code).toBe(StoreErrorCode.NOT_INITIALIZED);
      }
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // PERSISTENCE & MANIFEST
  // ───────────────────────────────────────────────────────────────────────────

  describe('persistence', () => {
    it('should persist data across re-initialization', async () => {
      // Save data with first store instance
      const store1 = new RequirementStore();
      await store1.initialize({ directory: testDir });
      const saveResult = await store1.save(sampleModel);

      // Create new store instance pointing to same directory
      const store2 = new RequirementStore();
      await store2.initialize({ directory: testDir });
      
      const loaded = await store2.load(saveResult.versionId);
      expect(loaded.project.name).toBe(sampleModel.project.name);
      
      const list = await store2.list();
      expect(list).toHaveLength(1);
    });

    it('should create manifest file', async () => {
      await store.initialize({ directory: testDir });
      await store.save(sampleModel);
      
      const manifestPath = join(testDir, '.manifest.json');
      const manifestExists = await fs.access(manifestPath)
        .then(() => true)
        .catch(() => false);
      
      expect(manifestExists).toBe(true);
    });

    it('should persist version numbers across re-initialization', async () => {
      // First store
      const store1 = new RequirementStore();
      await store1.initialize({ directory: testDir });
      await store1.save(sampleModel);
      await store1.save(anotherModel);
      
      // Second store - should continue numbering
      const store2 = new RequirementStore();
      await store2.initialize({ directory: testDir });
      const result = await store2.save(sampleModel);
      
      expect(result.versionNumber).toBe(3);
    });
  });
});

// Helper function to save and wait
async function saveAndCreateVersion(model: RequirementModel): Promise<{ versionId: string; versionNumber: number }> {
  // This is just to satisfy the type checker in the test
  const store = new RequirementStore();
  await store.initialize({ directory: join(process.cwd(), 'test-store-data') });
  return store.save(model);
}