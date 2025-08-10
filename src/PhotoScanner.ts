import { ConfigManager } from './config/ConfigManager';
import { FileScanner } from './services/FileScanner';
import { IndexManager } from './services/IndexManager';
import { ComparisonService } from './services/ComparisonService';
import { FileCopyService, CopyOptions } from './services/FileCopyService';
import {
  ScanOptions,
  ImageIndex,
  ComparisonResult,
  CopyResult,
  ScanProgress,
  ImageFile,
  DirectoryNotFoundError
} from './types';

export interface PhotoScannerOptions {
  progressCallback?: (progress: ScanProgress) => void;
  copyProgressCallback?: (progress: { completed: number; total: number; currentFile: string }) => void;
}

export class PhotoScanner {
  private configManager: ConfigManager;
  private fileScanner: FileScanner;
  private indexManager: IndexManager;
  private comparisonService: ComparisonService;
  private fileCopyService: FileCopyService;
  private options: PhotoScannerOptions;

  constructor(options: PhotoScannerOptions = {}) {
    this.options = options;
    this.configManager = new ConfigManager();
    this.fileScanner = new FileScanner(options.progressCallback);
    this.indexManager = new IndexManager(this.configManager);
    this.comparisonService = new ComparisonService();
    this.fileCopyService = new FileCopyService();
  }

  /**
   * Initialize the photo scanner
   */
  async initialize(): Promise<void> {
    await this.configManager.initialize();
  }

  /**
   * Scan a directory and create/update its index
   */
  async scanDirectory(directoryPath: string, options?: Partial<ScanOptions>): Promise<ImageIndex> {
    const scanOptions: ScanOptions = {
      ...this.configManager.getDefaultScanOptions(),
      ...options
    };

    const images = await this.fileScanner.scanDirectory(directoryPath, scanOptions);
    await this.indexManager.saveIndex(directoryPath, images);
    
    return await this.indexManager.loadIndex(directoryPath);
  }

  /**
   * Load an existing index or scan directory if no index exists
   */
  async getOrCreateIndex(directoryPath: string, options?: Partial<ScanOptions>): Promise<ImageIndex> {
    try {
      return await this.indexManager.loadIndex(directoryPath);
    } catch (error) {
      if (error instanceof DirectoryNotFoundError) {
        throw error;
      }
      // Index doesn't exist or is invalid, create a new one
      return await this.scanDirectory(directoryPath, options);
    }
  }

  /**
   * Compare source and target directories
   */
  async compareDirectories(
    sourceDirectory: string,
    targetDirectory: string,
    options?: {
      sourceOptions?: Partial<ScanOptions>;
      targetOptions?: Partial<ScanOptions>;
      forceRescan?: boolean;
    }
  ): Promise<{
    sourceIndex: ImageIndex;
    targetIndex: ImageIndex;
    comparison: ComparisonResult;
  }> {
    // Get or create indexes for both directories
    let sourceIndex: ImageIndex;
    let targetIndex: ImageIndex;

    if (options?.forceRescan) {
      sourceIndex = await this.scanDirectory(sourceDirectory, options.sourceOptions);
      targetIndex = await this.scanDirectory(targetDirectory, options.targetOptions);
    } else {
      sourceIndex = await this.getOrCreateIndex(sourceDirectory, options?.sourceOptions);
      targetIndex = await this.getOrCreateIndex(targetDirectory, options?.targetOptions);
    }

    // Compare the indexes
    const comparison = await this.comparisonService.compareIndexes(sourceIndex, targetIndex);

    return {
      sourceIndex,
      targetIndex,
      comparison
    };
  }

  /**
   * Copy missing images from source to target directory
   */
  async syncDirectories(
    sourceDirectory: string,
    targetDirectory: string,
    options?: {
      scanOptions?: Partial<ScanOptions>;
      copyOptions?: Partial<CopyOptions>;
      forceRescan?: boolean;
      dryRun?: boolean;
    }
  ): Promise<{
    comparison: ComparisonResult;
    copyResult?: CopyResult;
    copyPlan?: any;
    updatedTargetIndex?: ImageIndex;
  }> {
    // Compare directories first
    const { comparison } = await this.compareDirectories(
      sourceDirectory,
      targetDirectory,
      {
        sourceOptions: options?.scanOptions,
        targetOptions: options?.scanOptions,
        forceRescan: options?.forceRescan
      }
    );

    // If no images need to be copied, return early
    if (comparison.missingInTarget.length === 0) {
      return { comparison };
    }

    const copyOptions: CopyOptions = {
      overwrite: false,
      preserveStructure: true,
      conflictResolution: 'rename',
      onProgress: this.options.copyProgressCallback,
      ...options?.copyOptions
    };

    // If dry run, just create a plan
    if (options?.dryRun) {
      const copyPlan = await this.fileCopyService.createCopyPlan(
        comparison.missingInTarget,
        sourceDirectory,
        targetDirectory,
        copyOptions
      );
      
      return {
        comparison,
        copyPlan
      };
    }

    // Perform the actual copy
    const copyResult = await this.fileCopyService.copyImages(
      comparison.missingInTarget,
      sourceDirectory,
      targetDirectory,
      copyOptions
    );

    // Update target index if any files were copied successfully
    let updatedTargetIndex: ImageIndex | undefined;
    if (copyResult.copiedFiles > 0) {
      updatedTargetIndex = await this.scanDirectory(targetDirectory, options?.scanOptions);
    }

    return {
      comparison,
      copyResult,
      updatedTargetIndex
    };
  }

  /**
   * Get statistics about a directory index
   */
  async getDirectoryStats(directoryPath: string): Promise<{
    totalImages: number;
    totalSize: number;
    averageSize: number;
    extensions: Record<string, number>;
    createdAt: Date;
    updatedAt: Date;
  } | null> {
    return await this.indexManager.getIndexStats(directoryPath);
  }

  /**
   * Find duplicate images in a directory
   */
  async findDuplicates(directoryPath: string): Promise<Array<{ hash: string; duplicates: ImageFile[] }>> {
    const index = await this.indexManager.loadIndex(directoryPath);
    return this.comparisonService.findDuplicates(index.images);
  }

  /**
   * Search for images by criteria
   */
  async searchImages(directoryPath: string, criteria: {
    name?: string;
    extension?: string;
    minSize?: number;
    maxSize?: number;
    minWidth?: number;
    maxWidth?: number;
    minHeight?: number;
    maxHeight?: number;
  }): Promise<ImageFile[]> {
    return await this.indexManager.findImages(directoryPath, criteria);
  }

  /**
   * List all available indexes
   */
  async listIndexes(): Promise<Array<{
    directoryPath: string;
    createdAt: Date;
    updatedAt: Date;
    totalImages: number;
    totalSize: number;
  }>> {
    return await this.indexManager.listIndexes();
  }

  /**
   * Delete an index for a directory
   */
  async deleteIndex(directoryPath: string): Promise<void> {
    await this.indexManager.deleteIndex(directoryPath);
  }

  /**
   * Update an existing index by rescanning the directory
   */
  async updateIndex(directoryPath: string, options?: Partial<ScanOptions>): Promise<ImageIndex> {
    return await this.scanDirectory(directoryPath, options);
  }

  /**
   * Check if an index exists for a directory
   */
  async hasIndex(directoryPath: string): Promise<boolean> {
    return await this.indexManager.hasIndex(directoryPath);
  }

  /**
   * Clean up orphaned indexes (for directories that no longer exist)
   */
  async cleanupOrphanedIndexes(): Promise<string[]> {
    return await this.indexManager.cleanupOrphanedIndexes();
  }

  /**
   * Get configuration manager for advanced configuration
   */
  getConfigManager(): ConfigManager {
    return this.configManager;
  }

  /**
   * Validate directories before operations
   */
  async validateDirectories(directories: string[]): Promise<{
    valid: string[];
    invalid: Array<{ path: string; error: string }>;
  }> {
    const valid: string[] = [];
    const invalid: Array<{ path: string; error: string }> = [];

    for (const dir of directories) {
      try {
        if (!(await import('fs-extra')).pathExists(dir)) {
          invalid.push({ path: dir, error: 'Directory does not exist' });
          continue;
        }

        const stats = await import('fs-extra').then(fs => fs.stat(dir));
        if (!stats.isDirectory()) {
          invalid.push({ path: dir, error: 'Path is not a directory' });
          continue;
        }

        valid.push(dir);
      } catch (error) {
        invalid.push({ 
          path: dir, 
          error: error instanceof Error ? error.message : 'Unknown error'
        });
      }
    }

    return { valid, invalid };
  }

  /**
   * Create a comprehensive report for two directories
   */
  async createComparisonReport(
    sourceDirectory: string,
    targetDirectory: string,
    options?: {
      includeDetails?: boolean;
      includeDuplicates?: boolean;
      includeStats?: boolean;
    }
  ): Promise<{
    summary: {
      sourceStats: any;
      targetStats: any;
      comparisonStats: any;
    };
    details?: ComparisonResult;
    sourceDuplicates?: Array<{ hash: string; duplicates: ImageFile[] }>;
    targetDuplicates?: Array<{ hash: string; duplicates: ImageFile[] }>;
  }> {
    const { sourceIndex, targetIndex, comparison } = await this.compareDirectories(
      sourceDirectory,
      targetDirectory
    );

    const sourceStats = await this.getDirectoryStats(sourceDirectory);
    const targetStats = await this.getDirectoryStats(targetDirectory);
    const comparisonStats = this.comparisonService.getComparisonStats(comparison);

    const report: any = {
      summary: {
        sourceStats,
        targetStats,
        comparisonStats
      }
    };

    if (options?.includeDetails) {
      report.details = comparison;
    }

    if (options?.includeDuplicates) {
      report.sourceDuplicates = this.comparisonService.findDuplicates(sourceIndex.images);
      report.targetDuplicates = this.comparisonService.findDuplicates(targetIndex.images);
    }

    return report;
  }
}