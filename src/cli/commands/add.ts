import type { Command } from 'commander';
import { NoteService, NoteServiceError } from '../service.js';
import { initializeDatabase, shutdownDatabase } from '../../database/index.js';

export function addCommand(program: Command): void {
  program
    .command('add')
    .description('Add a new note')
    .requiredOption('-t, --title <title>', 'Note title (required)')
    .requiredOption('-c, --content <content>', 'Note content (required)')
    .option('--tags <tags>', 'Comma-separated list of tags', (value: string) => 
      value.split(',').map(t => t.trim()).filter(t => t.length > 0)
    )
    .action(async (options) => {
      try {
        // Initialize database
        await initializeDatabase();
        
        const service = new NoteService();
        
        const note = await service.createNote({
          title: options.title,
          content: options.content,
          tags: options.tags || []
        });

        console.log('✓ Note created successfully');
        console.log('');
        console.log(`ID: ${note.id}`);
        console.log(`Title: ${note.title}`);
        console.log(`Tags: ${note.tags.length > 0 ? note.tags.join(', ') : '(none)'}`);
        console.log(`Created: ${note.createdAt.toISOString()}`);
        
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
