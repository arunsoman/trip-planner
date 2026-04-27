import type { Command } from 'commander';
import { NoteService, NoteServiceError } from '../service.js';
import { initializeDatabase, shutdownDatabase } from '../../database/index.js';
import { writeFileSync } from 'fs';
import { resolve } from 'path';

export function exportCommand(program: Command): void {
  program
    .command('export')
    .description('Export all notes to JSON or Markdown')
    .option('-f, --format <format>', 'Export format (json or markdown)', 'json')
    .option('-o, --output <path>', 'Output file path (defaults to stdout)')
    .action(async (options) => {
      try {
        // Validate format
        const format = options.format.toLowerCase();
        if (format !== 'json' && format !== 'markdown') {
          console.error(`Error: Invalid format '${options.format}'. Use 'json' or 'markdown'.`);
          process.exit(1);
        }

        // Initialize database
        await initializeDatabase();
        
        const service = new NoteService();
        
        const result = await service.exportNotes({
          format,
          output: options.output
        });

        const { content, outputPath } = result;

        if (outputPath) {
          // Write to file
          const fullPath = resolve(outputPath);
          writeFileSync(fullPath, content, 'utf-8');
          console.log(`Exported ${format} to: ${fullPath}`);
        } else {
          // Output to stdout
          console.log(content);
        }
        
        process.exit(0);
      } catch (error) {
        if (error instanceof NoteServiceError) {
          console.error(`Error: ${error.message} (${error.code})`);
          if (process.env.DEBUG) {
            console.error(error.stack);
          }
          process.exit(1);
        }
        console.error('Error:', (error as Error).message);
        if (process.env.DEBUG) {
          console.error((error as Error).stack);
        }
        process.exit(1);
      } finally {
        shutdownDatabase();
      }
    });
}
