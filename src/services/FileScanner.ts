import * as fs from 'fs-extra';
import * as path from 'path';
import * as crypto from 'crypto';
import { glob } from 'glob';
import sharp from 'sharp';
import { 
  ImageFile, 
  ScanOptions, 
  ScanProgress, 
  SUPPORTED_IMAGE_EXTENSIONS, 
  DirectoryNotFoundError,
  PhotoScannerError 
} from '../types';

export class FileScanner {
  private progressCallback?: (progress: ScanProgress) => void;

  constructor(progressCallback?: (progress: ScanProgress) => void) {
    this.progressCallback = progressCallback;
  }

  /**
   * Scan a directory for image files and return detailed information about each
   */
  async scanDirectory(directoryPath: string, options: ScanOptions): Promise<ImageFile[]> {
    try {
      // Verify directory exists
      if (!(await fs.pathExists(directoryPath))) {
        throw new DirectoryNotFoundError(directoryPath);
      }

      const stats = await fs.stat(directoryPath);
      if (!stats.isDirectory()) {
        throw new PhotoScannerError(`Path is not a directory: ${directoryPath}`, 'NOT_A_DIRECTORY');
      }

      this.reportProgress({
        currentDirectory: directoryPath,
        processedFiles: 0,
        phase: 'scanning'
      });

      // Build glob pattern based on options
      const extensions = this.getExtensions(options);
      const pattern = this.buildGlobPattern(directoryPath, extensions, options.recursive);

      // Find all matching files
      const filePaths = await glob(pattern, {
        nocase: true,
        absolute: true
      });

      this.reportProgress({
        currentDirectory: directoryPath,
        processedFiles: 0,
        totalFiles: filePaths.length,
        phase: 'hashing'
      });

      // Process each file and extract metadata
      const imageFiles: ImageFile[] = [];
      let processedCount = 0;

      for (const filePath of filePaths) {
        try {
          const fileStats = await fs.stat(filePath);
          
          // Apply size filters
          if (options.maxFileSize && fileStats.size > options.maxFileSize) {
            continue;
          }
          if (options.minFileSize && fileStats.size < options.minFileSize) {
            continue;
          }

          const imageFile = await this.processImageFile(filePath, fileStats);
          imageFiles.push(imageFile);

          processedCount++;
          this.reportProgress({
            currentDirectory: directoryPath,
            processedFiles: processedCount,
            totalFiles: filePaths.length,
            phase: 'hashing'
          });

        } catch (error) {
          console.warn(`Failed to process file ${filePath}:`, error);
          // Continue processing other files
        }
      }

      this.reportProgress({
        currentDirectory: directoryPath,
        processedFiles: processedCount,
        totalFiles: filePaths.length,
        phase: 'completed'
      });

      return imageFiles;

    } catch (error) {
      this.reportProgress({
        currentDirectory: directoryPath,
        processedFiles: 0,
        phase: 'error',
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Process a single image file and extract all metadata
   */
  private async processImageFile(filePath: string, stats: fs.Stats): Promise<ImageFile> {
    const name = path.basename(filePath);
    const extension = path.extname(filePath).toLowerCase();

    // Calculate file hash
    const hash = await this.calculateFileHash(filePath);

    // Try to get image dimensions
    let dimensions: { width: number; height: number } | undefined;
    try {
      const metadata = await sharp(filePath).metadata();
      if (metadata.width && metadata.height) {
        dimensions = {
          width: metadata.width,
          height: metadata.height
        };
      }
    } catch (error) {
      // Some image formats might not be supported by sharp, continue without dimensions
      console.debug(`Could not extract dimensions for ${filePath}:`, error);
    }

    return {
      path: filePath,
      name,
      size: stats.size,
      hash,
      modifiedTime: stats.mtime,
      createdTime: stats.birthtime,
      dimensions,
      extension
    };
  }

  /**
   * Calculate MD5 hash of a file
   */
  private async calculateFileHash(filePath: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const hash = crypto.createHash('md5');
      const stream = fs.createReadStream(filePath);

      stream.on('data', (data) => {
        hash.update(data);
      });

      stream.on('end', () => {
        resolve(hash.digest('hex'));
      });

      stream.on('error', (error) => {
        reject(error);
      });
    });
  }

  /**
   * Get the list of extensions to scan for
   */
  private getExtensions(options: ScanOptions): string[] {
    if (options.includeExtensions && options.includeExtensions.length > 0) {
      return options.includeExtensions.map(ext => ext.toLowerCase());
    }

    let extensions = [...SUPPORTED_IMAGE_EXTENSIONS];

    if (options.excludeExtensions && options.excludeExtensions.length > 0) {
      const excludeSet = new Set(options.excludeExtensions.map(ext => ext.toLowerCase()));
      extensions = extensions.filter(ext => !excludeSet.has(ext));
    }

    return extensions;
  }

  /**
   * Build glob pattern for file matching
   */
  private buildGlobPattern(directoryPath: string, extensions: string[], recursive: boolean): string {
    const normalizedPath = path.resolve(directoryPath);
    const extensionPattern = extensions.length === 1 
      ? extensions[0]
      : `{${extensions.join(',')}}`;

    if (recursive) {
      return path.join(normalizedPath, '**', `*${extensionPattern}`);
    } else {
      return path.join(normalizedPath, `*${extensionPattern}`);
    }
  }

  /**
   * Report progress to callback if provided
   */
  private reportProgress(progress: Partial<ScanProgress>): void {
    if (this.progressCallback) {
      const fullProgress: ScanProgress = {
        currentDirectory: '',
        processedFiles: 0,
        phase: 'scanning',
        ...progress
      };
      this.progressCallback(fullProgress);
    }
  }

  /**
   * Check if a file is a supported image format
   */
  static isSupportedImageFile(filePath: string): boolean {
    const extension = path.extname(filePath).toLowerCase();
    return SUPPORTED_IMAGE_EXTENSIONS.includes(extension as any);
  }

  /**
   * Get file information without full processing (faster for basic checks)
   */
  async getFileInfo(filePath: string): Promise<Pick<ImageFile, 'path' | 'name' | 'size' | 'modifiedTime' | 'createdTime' | 'extension'>> {
    const stats = await fs.stat(filePath);
    const name = path.basename(filePath);
    const extension = path.extname(filePath).toLowerCase();

    return {
      path: filePath,
      name,
      size: stats.size,
      modifiedTime: stats.mtime,
      createdTime: stats.birthtime,
      extension
    };
  }
}