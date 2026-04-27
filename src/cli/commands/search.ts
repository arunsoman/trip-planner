import type { Command } from 'commander';
import { NoteService, NoteServiceError } from '../service.js';
import { initializeDatabase, shutdownDatabase } from '../../database/index.js';

export function searchCommand(program: Command): void {
  program
    .command('search')
    .description('Search notes using full-text search')
    .argument('<query>', 'Search query string')
    .option('-l, --limit <number>', 'Limit number of results', parseInt, 10)
    .action(async (query, options) => {
      try {
        // Initialize database
        await initializeDatabase();
        
        const service = new NoteService();
        
        const results = await service.searchNotes({
          query,
          limit: options.limit
        });

        if (results.length === 0) {
          console.log('No notes found matching your search.');
          process.exit(0);
        }

        console.log(`Found ${results.length} note(s):`);
        console.log('');

        for (const note of results) {
          const preview = note.content.length > 100 
            ? note.content.substring(0, 100) + '...' 
            : note.content;
          
          console.log(`[${note.id}] ${note.title}`);
          console.log(`    ${preview || '(no content)'}`);
          console.log(`    Updated: ${note.updatedAt.toLocaleString()}`);
          console.log('');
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
