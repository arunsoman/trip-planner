#!/usr/bin/env node
/**
 * CLI entry point for the note-taking application
 * Uses Commander.js for command parsing and argument handling
 */

import { Command } from 'commander';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { addCommand, searchCommand, listCommand, exportCommand } from './commands/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Read package.json for version info
const packageJson = JSON.parse(
  readFileSync(join(__dirname, '../../package.json'), 'utf-8')
);

// Create the CLI program
const program = new Command();

program
  .name('note-cli')
  .description('A CLI for managing notes with full-text search')
  .version(packageJson.version || '1.0.0');

// Register commands
addCommand(program);
searchCommand(program);
listCommand(program);
exportCommand(program);

// Handle unknown commands gracefully
program.on('command:*', (operands) => {
  console.error(`Unknown command: ${operands.join(' ')}`);
  console.log('Run `note-cli --help` to see available commands.');
  process.exit(1);
});

// Parse CLI arguments
program.parse();

// If no command provided, show help
if (process.argv.length <= 2) {
  program.help();
}
