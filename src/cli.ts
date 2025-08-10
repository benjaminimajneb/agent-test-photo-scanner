#!/usr/bin/env node

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import { PhotoScanner } from './PhotoScanner';
import { ScanProgress } from './types';
import * as path from 'path';

const program = new Command();

// Version and basic info
program
  .name('photo-scanner')
  .description('A CLI tool to scan directories for images, create indexes, and sync images between directories')
  .version('1.0.0');

// Global options
program
  .option('-v, --verbose', 'Enable verbose output')
  .option('-q, --quiet', 'Suppress non-error output');

// Scan command
program
  .command('scan <directory>')
  .description('Scan a directory for images and create an index')
  .option('-r, --recursive', 'Scan subdirectories recursively', true)
  .option('--no-recursive', 'Do not scan subdirectories')
  .option('--include <extensions>', 'Comma-separated list of file extensions to include (e.g., .jpg,.png)')
  .option('--exclude <extensions>', 'Comma-separated list of file extensions to exclude')
  .option('--max-size <bytes>', 'Maximum file size in bytes')
  .option('--min-size <bytes>', 'Minimum file size in bytes')
  .option('-f, --force', 'Force rescan even if index exists')
  .action(async (directory: string, options: any) => {
    const scanner = new PhotoScanner({
      progressCallback: createProgressCallback(options.quiet)
    });

    try {
      await scanner.initialize();

      const scanOptions = {
        recursive: options.recursive,
        includeExtensions: options.include ? options.include.split(',').map((ext: string) => ext.trim()) : undefined,
        excludeExtensions: options.exclude ? options.exclude.split(',').map((ext: string) => ext.trim()) : undefined,
        maxFileSize: options.maxSize ? parseInt(options.maxSize) : undefined,
        minFileSize: options.minSize ? parseInt(options.minSize) : undefined
      };

      let index;
      if (options.force) {
        index = await scanner.scanDirectory(directory, scanOptions);
      } else {
        index = await scanner.getOrCreateIndex(directory, scanOptions);
      }

      if (!options.quiet) {
        console.log(chalk.green('\n✓ Scan completed successfully!'));
        console.log(`Directory: ${chalk.cyan(index.directoryPath)}`);
        console.log(`Images found: ${chalk.yellow(index.totalImages)}`);
        console.log(`Total size: ${chalk.yellow(formatBytes(index.totalSize))}`);
        console.log(`Last updated: ${chalk.gray(index.updatedAt.toLocaleString())}`);
      }
    } catch (error) {
      console.error(chalk.red('Error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

// Compare command
program
  .command('compare <source> <target>')
  .description('Compare two directories and show differences')
  .option('-r, --recursive', 'Scan subdirectories recursively', true)
  .option('--no-recursive', 'Do not scan subdirectories')
  .option('-f, --force-rescan', 'Force rescan both directories')
  .option('--include-duplicates', 'Include duplicate analysis')
  .option('-o, --output <format>', 'Output format (text|json)', 'text')
  .action(async (source: string, target: string, options: any) => {
    const scanner = new PhotoScanner({
      progressCallback: createProgressCallback(options.quiet)
    });

    try {
      await scanner.initialize();

      const comparison = await scanner.compareDirectories(source, target, {
        sourceOptions: { recursive: options.recursive },
        targetOptions: { recursive: options.recursive },
        forceRescan: options.forceRescan
      });

      if (options.output === 'json') {
        console.log(JSON.stringify(comparison.comparison, null, 2));
      } else {
        displayComparisonResults(comparison.comparison, options.includeDuplicates ? {
          source: await scanner.findDuplicates(source),
          target: await scanner.findDuplicates(target)
        } : undefined);
      }
    } catch (error) {
      console.error(chalk.red('Error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

// Sync command
program
  .command('sync <source> <target>')
  .description('Sync images from source to target directory')
  .option('-r, --recursive', 'Scan subdirectories recursively', true)
  .option('--no-recursive', 'Do not scan subdirectories')
  .option('-f, --force-rescan', 'Force rescan both directories before sync')
  .option('--dry-run', 'Show what would be copied without actually copying')
  .option('--overwrite', 'Overwrite existing files')
  .option('--no-preserve-structure', 'Flatten directory structure in target')
  .option('--conflict-resolution <strategy>', 'How to handle conflicts (skip|overwrite|rename)', 'rename')
  .action(async (source: string, target: string, options: any) => {
    const scanner = new PhotoScanner({
      progressCallback: createProgressCallback(options.quiet),
      copyProgressCallback: createCopyProgressCallback(options.quiet)
    });

    try {
      await scanner.initialize();

      const result = await scanner.syncDirectories(source, target, {
        scanOptions: { recursive: options.recursive },
        copyOptions: {
          overwrite: options.overwrite,
          preserveStructure: !options.noPreserveStructure,
          conflictResolution: options.conflictResolution
        },
        forceRescan: options.forceRescan,
        dryRun: options.dryRun
      });

      if (options.dryRun) {
        displayDryRunResults(result.copyPlan);
      } else {
        displaySyncResults(result.copyResult);
      }
    } catch (error) {
      console.error(chalk.red('Error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

// List indexes command
program
  .command('list')
  .description('List all available indexes')
  .option('-s, --sort <field>', 'Sort by field (path|date|size|count)', 'path')
  .option('-o, --output <format>', 'Output format (text|json)', 'text')
  .action(async (options: any) => {
    const scanner = new PhotoScanner();

    try {
      await scanner.initialize();
      const indexes = await scanner.listIndexes();

      // Sort indexes
      indexes.sort((a, b) => {
        switch (options.sort) {
          case 'date':
            return b.updatedAt.getTime() - a.updatedAt.getTime();
          case 'size':
            return b.totalSize - a.totalSize;
          case 'count':
            return b.totalImages - a.totalImages;
          default:
            return a.directoryPath.localeCompare(b.directoryPath);
        }
      });

      if (options.output === 'json') {
        console.log(JSON.stringify(indexes, null, 2));
      } else {
        displayIndexList(indexes);
      }
    } catch (error) {
      console.error(chalk.red('Error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

// Stats command
program
  .command('stats <directory>')
  .description('Show statistics for a directory index')
  .action(async (directory: string) => {
    const scanner = new PhotoScanner();

    try {
      await scanner.initialize();
      const stats = await scanner.getDirectoryStats(directory);

      if (!stats) {
        console.log(chalk.yellow('No index found for this directory. Run scan first.'));
        return;
      }

      displayStats(stats, directory);
    } catch (error) {
      console.error(chalk.red('Error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

// Duplicates command
program
  .command('duplicates <directory>')
  .description('Find duplicate images in a directory')
  .option('-o, --output <format>', 'Output format (text|json)', 'text')
  .action(async (directory: string, options: any) => {
    const scanner = new PhotoScanner();

    try {
      await scanner.initialize();
      const duplicates = await scanner.findDuplicates(directory);

      if (options.output === 'json') {
        console.log(JSON.stringify(duplicates, null, 2));
      } else {
        displayDuplicates(duplicates);
      }
    } catch (error) {
      console.error(chalk.red('Error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

// Clean command
program
  .command('clean')
  .description('Clean up orphaned indexes')
  .action(async () => {
    const scanner = new PhotoScanner();

    try {
      await scanner.initialize();
      const removed = await scanner.cleanupOrphanedIndexes();

      if (removed.length === 0) {
        console.log(chalk.green('No orphaned indexes found.'));
      } else {
        console.log(chalk.green(`Removed ${removed.length} orphaned indexes:`));
        removed.forEach(dir => console.log(`  ${chalk.gray(dir)}`));
      }
    } catch (error) {
      console.error(chalk.red('Error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

// Helper functions
function createProgressCallback(quiet: boolean) {
  let spinner: any;

  return (progress: ScanProgress) => {
    if (quiet) return;

    if (progress.phase === 'scanning') {
      if (spinner) spinner.stop();
      spinner = ora(`Scanning ${progress.currentDirectory}...`).start();
    } else if (progress.phase === 'hashing') {
      if (spinner) {
        const message = `Processing images... ${progress.processedFiles}${progress.totalFiles ? `/${progress.totalFiles}` : ''}`;
        spinner.text = message;
      }
    } else if (progress.phase === 'completed') {
      if (spinner) {
        spinner.succeed(`Processed ${progress.processedFiles} images`);
        spinner = null;
      }
    } else if (progress.phase === 'error') {
      if (spinner) {
        spinner.fail(`Error: ${progress.error}`);
        spinner = null;
      }
    }
  };
}

function createCopyProgressCallback(quiet: boolean) {
  let spinner: any;

  return (progress: { completed: number; total: number; currentFile: string }) => {
    if (quiet) return;

    if (progress.total > 0) {
      if (!spinner) {
        spinner = ora().start();
      }
      const percentage = Math.round((progress.completed / progress.total) * 100);
      spinner.text = `Copying files... ${progress.completed}/${progress.total} (${percentage}%) ${progress.currentFile ? `- ${path.basename(progress.currentFile)}` : ''}`;
      
      if (progress.completed === progress.total) {
        spinner.succeed(`Copied ${progress.completed} files`);
        spinner = null;
      }
    }
  };
}

function displayComparisonResults(comparison: any, duplicates?: any) {
  console.log(chalk.bold('\n📊 Comparison Results'));
  console.log(chalk.green(`✓ Common images: ${comparison.common.length}`));
  console.log(chalk.yellow(`⚠ Missing in target: ${comparison.missingInTarget.length}`));
  console.log(chalk.red(`❌ Missing in source: ${comparison.missingInSource.length}`));
  console.log(chalk.magenta(`🔄 Conflicts: ${comparison.conflicts.length}`));

  if (comparison.missingInTarget.length > 0) {
    console.log(chalk.bold('\n📁 Missing in target:'));
    comparison.missingInTarget.slice(0, 10).forEach((img: any) => {
      console.log(`  ${chalk.cyan(img.name)} ${chalk.gray(`(${formatBytes(img.size)})`)}`);
    });
    if (comparison.missingInTarget.length > 10) {
      console.log(`  ${chalk.gray(`... and ${comparison.missingInTarget.length - 10} more`)}`);
    }
  }

  if (duplicates) {
    console.log(chalk.bold('\n🔍 Duplicates in source:'), duplicates.source.length);
    console.log(chalk.bold('🔍 Duplicates in target:'), duplicates.target.length);
  }
}

function displayDryRunResults(plan: any) {
  console.log(chalk.bold('\n📋 Copy Plan (Dry Run)'));
  console.log(`Files to copy: ${chalk.yellow(plan.operations.length)}`);
  console.log(`Total size: ${chalk.yellow(formatBytes(plan.totalSize))}`);
  console.log(`Estimated time: ${chalk.yellow(plan.estimatedTime)} seconds`);

  const conflicts = plan.operations.filter((op: any) => op.conflict !== 'none');
  if (conflicts.length > 0) {
    console.log(chalk.bold('\n⚠️ Conflicts:'));
    conflicts.slice(0, 5).forEach((op: any) => {
      console.log(`  ${chalk.red(op.source.name)} - ${op.conflict}`);
    });
    if (conflicts.length > 5) {
      console.log(`  ${chalk.gray(`... and ${conflicts.length - 5} more conflicts`)}`);
    }
  }
}

function displaySyncResults(result: any) {
  console.log(chalk.bold('\n🔄 Sync Results'));
  console.log(`Files to copy: ${chalk.yellow(result.totalFiles)}`);
  console.log(`Successfully copied: ${chalk.green(result.copiedFiles)}`);
  console.log(`Failed: ${chalk.red(result.failedFiles)}`);
  console.log(`Total size copied: ${chalk.yellow(formatBytes(result.totalSizeCopied))}`);

  if (result.failedFiles > 0) {
    console.log(chalk.bold('\n❌ Failed operations:'));
    result.operations
      .filter((op: any) => !op.success)
      .slice(0, 5)
      .forEach((op: any) => {
        console.log(`  ${chalk.red(op.source.name)}: ${op.error}`);
      });
  }
}

function displayIndexList(indexes: any[]) {
  if (indexes.length === 0) {
    console.log(chalk.yellow('No indexes found.'));
    return;
  }

  console.log(chalk.bold('\n📚 Available Indexes\n'));
  
  indexes.forEach(index => {
    console.log(`${chalk.cyan(index.directoryPath)}`);
    console.log(`  Images: ${chalk.yellow(index.totalImages)} | Size: ${chalk.yellow(formatBytes(index.totalSize))} | Updated: ${chalk.gray(index.updatedAt.toLocaleString())}`);
    console.log('');
  });
}

function displayStats(stats: any, directory: string) {
  console.log(chalk.bold(`\n📊 Statistics for ${chalk.cyan(directory)}\n`));
  
  console.log(`Total images: ${chalk.yellow(stats.totalImages)}`);
  console.log(`Total size: ${chalk.yellow(formatBytes(stats.totalSize))}`);
  console.log(`Average size: ${chalk.yellow(formatBytes(stats.averageSize))}`);
  console.log(`Created: ${chalk.gray(stats.createdAt.toLocaleString())}`);
  console.log(`Last updated: ${chalk.gray(stats.updatedAt.toLocaleString())}`);

  console.log(chalk.bold('\n📄 File types:'));
  Object.entries(stats.extensions)
    .sort(([,a], [,b]) => (b as number) - (a as number))
    .forEach(([ext, count]) => {
      console.log(`  ${chalk.cyan(ext)}: ${chalk.yellow(count)}`);
    });
}

function displayDuplicates(duplicates: any[]) {
  if (duplicates.length === 0) {
    console.log(chalk.green('No duplicates found!'));
    return;
  }

  console.log(chalk.bold(`\n🔍 Found ${duplicates.length} groups of duplicates:\n`));
  
  duplicates.forEach((group, index) => {
    console.log(`${chalk.bold(`Group ${index + 1}:`)} ${chalk.gray(`(${group.duplicates.length} files, hash: ${group.hash.substring(0, 8)}...)`)}`);
    group.duplicates.forEach((file: any) => {
      console.log(`  ${chalk.cyan(file.name)} ${chalk.gray(`- ${formatBytes(file.size)}`)}`);
      console.log(`    ${chalk.gray(file.path)}`);
    });
    console.log('');
  });
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

// Handle unhandled promise rejections
process.on('unhandledRejection', (reason, promise) => {
  console.error(chalk.red('Unhandled Rejection at:'), promise, chalk.red('reason:'), reason);
  process.exit(1);
});

// Parse command line arguments
program.parse();