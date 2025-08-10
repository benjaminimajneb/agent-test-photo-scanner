import * as fs from 'fs-extra';
import * as path from 'path';
import { ImageFile, CopyOperation, CopyResult, PhotoScannerError } from '../types';

export interface CopyOptions {
  /** Whether to overwrite existing files */
  overwrite: boolean;
  /** Whether to preserve directory structure */
  preserveStructure: boolean;
  /** Custom naming strategy for conflicts */
  conflictResolution: 'skip' | 'overwrite' | 'rename';
  /** Progress callback */
  onProgress?: (progress: { completed: number; total: number; currentFile: string }) => void;
}

export class FileCopyService {
  /**
   * Copy missing images from source directory to target directory
   */
  async copyImages(
    missingImages: ImageFile[],
    sourceBasePath: string,
    targetBasePath: string,
    options: CopyOptions
  ): Promise<CopyResult> {
    const operations: CopyOperation[] = [];
    let copiedFiles = 0;
    let failedFiles = 0;
    let totalSizeCopied = 0;

    // Ensure target directory exists
    await fs.ensureDir(targetBasePath);

    for (let i = 0; i < missingImages.length; i++) {
      const image = missingImages[i];
      
      try {
        // Report progress if callback provided
        if (options.onProgress) {
          options.onProgress({
            completed: i,
            total: missingImages.length,
            currentFile: image.name
          });
        }

        const destinationPath = this.calculateDestinationPath(
          image,
          sourceBasePath,
          targetBasePath,
          options.preserveStructure
        );

        const operation = await this.copyImage(image, destinationPath, options);
        operations.push(operation);

        if (operation.success) {
          copiedFiles++;
          totalSizeCopied += image.size;
        } else {
          failedFiles++;
        }

      } catch (error) {
        const operation: CopyOperation = {
          source: image,
          destinationPath: '',
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error'
        };
        operations.push(operation);
        failedFiles++;
      }
    }

    // Final progress update
    if (options.onProgress) {
      options.onProgress({
        completed: missingImages.length,
        total: missingImages.length,
        currentFile: ''
      });
    }

    return {
      totalFiles: missingImages.length,
      copiedFiles,
      failedFiles,
      operations,
      totalSizeCopied
    };
  }

  /**
   * Copy a single image file
   */
  async copyImage(
    image: ImageFile,
    destinationPath: string,
    options: CopyOptions
  ): Promise<CopyOperation> {
    try {
      // Check if source file still exists
      if (!(await fs.pathExists(image.path))) {
        return {
          source: image,
          destinationPath,
          success: false,
          error: `Source file no longer exists: ${image.path}`
        };
      }

      // Handle existing file at destination
      if (await fs.pathExists(destinationPath)) {
        const resolvedPath = await this.handleExistingFile(destinationPath, options);
        if (!resolvedPath) {
          return {
            source: image,
            destinationPath,
            success: false,
            error: 'File exists and was skipped due to conflict resolution policy'
          };
        }
        destinationPath = resolvedPath;
      }

      // Ensure destination directory exists
      await fs.ensureDir(path.dirname(destinationPath));

      // Copy the file
      await fs.copy(image.path, destinationPath, {
        overwrite: options.overwrite,
        preserveTimestamps: true
      });

      // Verify the copy was successful
      const copiedStats = await fs.stat(destinationPath);
      if (copiedStats.size !== image.size) {
        throw new Error(`File size mismatch after copy. Expected: ${image.size}, Got: ${copiedStats.size}`);
      }

      return {
        source: image,
        destinationPath,
        success: true
      };

    } catch (error) {
      return {
        source: image,
        destinationPath,
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Calculate the destination path for an image
   */
  private calculateDestinationPath(
    image: ImageFile,
    sourceBasePath: string,
    targetBasePath: string,
    preserveStructure: boolean
  ): string {
    if (preserveStructure) {
      // Preserve the relative directory structure
      const relativePath = path.relative(sourceBasePath, image.path);
      return path.join(targetBasePath, relativePath);
    } else {
      // Flatten all files to the target directory
      return path.join(targetBasePath, image.name);
    }
  }

  /**
   * Handle existing files based on conflict resolution strategy
   */
  private async handleExistingFile(
    destinationPath: string,
    options: CopyOptions
  ): Promise<string | null> {
    switch (options.conflictResolution) {
      case 'skip':
        return null;
      
      case 'overwrite':
        return destinationPath;
      
      case 'rename':
        return await this.generateUniqueFilename(destinationPath);
      
      default:
        return destinationPath;
    }
  }

  /**
   * Generate a unique filename by appending a number
   */
  private async generateUniqueFilename(originalPath: string): Promise<string> {
    const dir = path.dirname(originalPath);
    const ext = path.extname(originalPath);
    const baseName = path.basename(originalPath, ext);
    
    let counter = 1;
    let newPath = originalPath;
    
    while (await fs.pathExists(newPath)) {
      newPath = path.join(dir, `${baseName}_${counter}${ext}`);
      counter++;
    }
    
    return newPath;
  }

  /**
   * Estimate copy operation size and time
   */
  estimateCopyOperation(images: ImageFile[]): {
    totalSize: number;
    totalFiles: number;
    estimatedTimeSeconds: number;
  } {
    const totalSize = images.reduce((sum, img) => sum + img.size, 0);
    
    // Rough estimate: 50MB/s copy speed (varies greatly by hardware)
    const estimatedTimeSeconds = Math.ceil(totalSize / (50 * 1024 * 1024));
    
    return {
      totalSize,
      totalFiles: images.length,
      estimatedTimeSeconds: Math.max(1, estimatedTimeSeconds)
    };
  }

  /**
   * Validate that source files still exist before copying
   */
  async validateSourceFiles(images: ImageFile[]): Promise<{
    valid: ImageFile[];
    missing: ImageFile[];
  }> {
    const valid: ImageFile[] = [];
    const missing: ImageFile[] = [];
    
    for (const image of images) {
      try {
        if (await fs.pathExists(image.path)) {
          // Also verify the file hasn't changed
          const stats = await fs.stat(image.path);
          if (stats.size === image.size) {
            valid.push(image);
          } else {
            missing.push(image);
          }
        } else {
          missing.push(image);
        }
      } catch (error) {
        missing.push(image);
      }
    }
    
    return { valid, missing };
  }

  /**
   * Create a dry-run report without actually copying files
   */
  async createCopyPlan(
    missingImages: ImageFile[],
    sourceBasePath: string,
    targetBasePath: string,
    options: CopyOptions
  ): Promise<{
    operations: Array<{
      source: ImageFile;
      destinationPath: string;
      wouldOverwrite: boolean;
      conflict: 'none' | 'exists' | 'name_conflict';
    }>;
    totalSize: number;
    estimatedTime: number;
  }> {
    const operations = [];
    
    for (const image of missingImages) {
      const destinationPath = this.calculateDestinationPath(
        image,
        sourceBasePath,
        targetBasePath,
        options.preserveStructure
      );
      
      const wouldOverwrite = await fs.pathExists(destinationPath);
      let conflict: 'none' | 'exists' | 'name_conflict' = 'none';
      
      if (wouldOverwrite) {
        conflict = 'exists';
        
        // Check if it's a different file with the same name
        try {
          const existingStats = await fs.stat(destinationPath);
          if (existingStats.size !== image.size) {
            conflict = 'name_conflict';
          }
        } catch (error) {
          // File exists but can't read it
          conflict = 'exists';
        }
      }
      
      operations.push({
        source: image,
        destinationPath,
        wouldOverwrite,
        conflict
      });
    }
    
    const estimate = this.estimateCopyOperation(missingImages);
    
    return {
      operations,
      totalSize: estimate.totalSize,
      estimatedTime: estimate.estimatedTimeSeconds
    };
  }

  /**
   * Get statistics about available disk space
   */
  async checkDiskSpace(targetPath: string, requiredSpace: number): Promise<{
    hasEnoughSpace: boolean;
    availableSpace: number;
    requiredSpace: number;
  }> {
    try {
      await fs.stat(targetPath);
      // Note: fs-extra doesn't provide disk space info directly
      // This would need to be implemented with platform-specific calls
      // For now, we'll assume there's enough space
      return {
        hasEnoughSpace: true,
        availableSpace: Number.MAX_SAFE_INTEGER,
        requiredSpace
      };
    } catch (error) {
      throw new PhotoScannerError(
        `Failed to check disk space for ${targetPath}: ${error}`,
        'DISK_SPACE_CHECK_ERROR'
      );
    }
  }
}