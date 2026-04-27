/**
 * Traceability Engine module
 * 
 * Exports:
 * - TraceabilityEngine: Main class for linking requirements to artifacts
 * - Types: All type definitions for traceability
 * 
 * Usage:
 * ```typescript
 * import { TraceabilityEngine } from './traceability/index.js';
 * 
 * const engine = new TraceabilityEngine();
 * await engine.initialize('/path/to/project');
 * 
 * // Scan files for requirement references
 * const scanResult = await engine.scanFile('./src/myFile.ts');
 * await engine.createLinksFromScan(scanResult);
 * 
 * // Query traceability
 * const result = await engine.queryByRequirement('AC-001');
 * 
 * // Analyze coverage
 * const report = await engine.analyzeCoverage(requirements);
 * ```
 */

export { TraceabilityEngine } from './TraceabilityEngine.js';
export * from './types.js';