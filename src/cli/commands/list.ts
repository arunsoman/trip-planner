import type { Command } from 'commander';
import { NoteService, NoteServiceError } from '../service.js';
import { initializeDatabase, shutdownDatabase } from '../../database/index.js';

export function listCommand(program: Command): void {
  program
    .command('list')
    .description('List all notes')
    .option('-l, --limit <number>', 'Limit number of results', parseInt)
    .option('-o, --offset <number>', 'Skip first N results', parseInt, 0)
    .option('--tag <tag>', 'Filter notes by tag')
    .action(async (options) => {
      try {
        // Initialize database
        await initializeDatabase();
        
        const service = new NoteService();
        
        const notes = await service.listNotes({
          limit: options.limit,
          offset: options.offset,
          tag: options.tag
        });

        if (notes.length === 0) {
          console.log('No notes found.');
          process.exit(0);
        }

        console.log(`${notes.length} note(s):`);
        console.log('');

        for (let i = 0; i < notes.length; i++) {
          const note = notes[i];
          const preview = note.content.length > 80 
            ? note.content.substring(0, 80) + '...' 
            : note.content || '(no content)';
          
          const tagDisplay = note.tags.length > 0 
            ? ` [${note.tags.join(', ')}]` 
            : '';
          
          console.log(`${i + 1}. [${note.id}] ${note.title}${tagDisplay}`);
          console.log(`   ${preview}`);
          console.log(`   Updated: ${note.updatedAt.toLocaleString()}`);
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
