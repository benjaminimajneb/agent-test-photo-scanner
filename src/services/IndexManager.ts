import * as fs from 'fs-extra';
import * as path from 'path';
import { ImageFile, ImageIndex, IndexNotFoundError, PhotoScannerError } from '../types';
import { ConfigManager } from '../config/ConfigManager';

export class IndexManager {
  private configManager: ConfigManager;

  constructor(configManager: ConfigManager) {
    this.configManager = configManager;
  }

  /**
   * Save an image index to disk
   */
  async saveIndex(directoryPath: string, images: ImageFile[]): Promise<void> {
    try {
      const indexFilePath = this.configManager.getIndexFilePath(directoryPath);
      await fs.ensureDir(path.dirname(indexFilePath));

      const index: ImageIndex = {
        directoryPath: path.resolve(directoryPath),
        images,
        createdAt: new Date(),
        updatedAt: new Date(),
        totalImages: images.length,
        totalSize: images.reduce((sum, img) => sum + img.size, 0)
      };

      await fs.writeJson(indexFilePath, index, { spaces: 2 });
    } catch (error) {
      throw new PhotoScannerError(
        `Failed to save index for directory ${directoryPath}: ${error}`,
        'INDEX_SAVE_ERROR'
      );
    }
  }

  /**
   * Load an image index from disk
   */
  async loadIndex(directoryPath: string): Promise<ImageIndex> {
    try {
      const indexFilePath = this.configManager.getIndexFilePath(directoryPath);
      
      if (!(await fs.pathExists(indexFilePath))) {
        throw new IndexNotFoundError(directoryPath);
      }

      const indexData = await fs.readJson(indexFilePath);
      
      // Validate the loaded data
      if (!this.isValidIndex(indexData)) {
        throw new PhotoScannerError(
          `Invalid index file format for directory ${directoryPath}`,
          'INVALID_INDEX_FORMAT'
        );
      }

      // Convert date strings back to Date objects
      return {
        ...indexData,
        createdAt: new Date(indexData.createdAt),
        updatedAt: new Date(indexData.updatedAt),
        images: indexData.images.map((img: any) => ({
          ...img,
          modifiedTime: new Date(img.modifiedTime),
          createdTime: new Date(img.createdTime)
        }))
      };
    } catch (error) {
      if (error instanceof IndexNotFoundError) {
        throw error;
      }
      throw new PhotoScannerError(
        `Failed to load index for directory ${directoryPath}: ${error}`,
        'INDEX_LOAD_ERROR'
      );
    }
  }

  /**
   * Update an existing index with new images
   */
  async updateIndex(directoryPath: string, images: ImageFile[]): Promise<void> {
    try {
      let existingIndex: ImageIndex;
      
      try {
        existingIndex = await this.loadIndex(directoryPath);
      } catch (error) {
        if (error instanceof IndexNotFoundError) {
          // If no index exists, create a new one
          await this.saveIndex(directoryPath, images);
          return;
        }
        throw error;
      }

      // Update the existing index
      const updatedIndex: ImageIndex = {
        ...existingIndex,
        images,
        updatedAt: new Date(),
        totalImages: images.length,
        totalSize: images.reduce((sum, img) => sum + img.size, 0)
      };

      const indexFilePath = this.configManager.getIndexFilePath(directoryPath);
      await fs.writeJson(indexFilePath, updatedIndex, { spaces: 2 });
    } catch (error) {
      throw new PhotoScannerError(
        `Failed to update index for directory ${directoryPath}: ${error}`,
        'INDEX_UPDATE_ERROR'
      );
    }
  }

  /**
   * Check if an index exists for a directory
   */
  async hasIndex(directoryPath: string): Promise<boolean> {
    const indexFilePath = this.configManager.getIndexFilePath(directoryPath);
    return await fs.pathExists(indexFilePath);
  }

  /**
   * Delete an index for a directory
   */
  async deleteIndex(directoryPath: string): Promise<void> {
    try {
      const indexFilePath = this.configManager.getIndexFilePath(directoryPath);
      
      if (await fs.pathExists(indexFilePath)) {
        await fs.remove(indexFilePath);
      }
    } catch (error) {
      throw new PhotoScannerError(
        `Failed to delete index for directory ${directoryPath}: ${error}`,
        'INDEX_DELETE_ERROR'
      );
    }
  }

  /**
   * List all available indexes
   */
  async listIndexes(): Promise<Array<{ directoryPath: string; createdAt: Date; updatedAt: Date; totalImages: number; totalSize: number }>> {
    try {
      const indexDir = this.configManager.getIndexStoragePath();
      
      if (!(await fs.pathExists(indexDir))) {
        return [];
      }

      const files = await fs.readdir(indexDir);
      const indexFiles = files.filter(file => file.endsWith('.json'));
      
      const indexes = [];
      
      for (const file of indexFiles) {
        try {
          const filePath = path.join(indexDir, file);
          const indexData = await fs.readJson(filePath);
          
          if (this.isValidIndex(indexData)) {
            indexes.push({
              directoryPath: indexData.directoryPath,
              createdAt: new Date(indexData.createdAt),
              updatedAt: new Date(indexData.updatedAt),
              totalImages: indexData.totalImages,
              totalSize: indexData.totalSize
            });
          }
        } catch (error) {
          console.warn(`Failed to read index file ${file}:`, error);
          // Continue with other files
        }
      }
      
      return indexes;
    } catch (error) {
      throw new PhotoScannerError(
        `Failed to list indexes: ${error}`,
        'INDEX_LIST_ERROR'
      );
    }
  }

  /**
   * Get statistics about an index
   */
  async getIndexStats(directoryPath: string): Promise<{
    totalImages: number;
    totalSize: number;
    averageSize: number;
    extensions: Record<string, number>;
    createdAt: Date;
    updatedAt: Date;
  } | null> {
    try {
      const index = await this.loadIndex(directoryPath);
      
      const extensions: Record<string, number> = {};
      
      for (const image of index.images) {
        const ext = image.extension.toLowerCase();
        extensions[ext] = (extensions[ext] || 0) + 1;
      }
      
      return {
        totalImages: index.totalImages,
        totalSize: index.totalSize,
        averageSize: index.totalImages > 0 ? Math.round(index.totalSize / index.totalImages) : 0,
        extensions,
        createdAt: index.createdAt,
        updatedAt: index.updatedAt
      };
    } catch (error) {
      if (error instanceof IndexNotFoundError) {
        return null;
      }
      throw error;
    }
  }

  /**
   * Find images by various criteria
   */
  async findImages(directoryPath: string, criteria: {
    name?: string;
    extension?: string;
    minSize?: number;
    maxSize?: number;
    minWidth?: number;
    maxWidth?: number;
    minHeight?: number;
    maxHeight?: number;
  }): Promise<ImageFile[]> {
    const index = await this.loadIndex(directoryPath);
    
    return index.images.filter(image => {
      if (criteria.name && !image.name.toLowerCase().includes(criteria.name.toLowerCase())) {
        return false;
      }
      
      if (criteria.extension && image.extension.toLowerCase() !== criteria.extension.toLowerCase()) {
        return false;
      }
      
      if (criteria.minSize && image.size < criteria.minSize) {
        return false;
      }
      
      if (criteria.maxSize && image.size > criteria.maxSize) {
        return false;
      }
      
      if (image.dimensions) {
        if (criteria.minWidth && image.dimensions.width < criteria.minWidth) {
          return false;
        }
        
        if (criteria.maxWidth && image.dimensions.width > criteria.maxWidth) {
          return false;
        }
        
        if (criteria.minHeight && image.dimensions.height < criteria.minHeight) {
          return false;
        }
        
        if (criteria.maxHeight && image.dimensions.height > criteria.maxHeight) {
          return false;
        }
      }
      
      return true;
    });
  }

  /**
   * Validate that an object is a valid ImageIndex
   */
  private isValidIndex(obj: any): obj is ImageIndex {
    return (
      obj &&
      typeof obj === 'object' &&
      typeof obj.directoryPath === 'string' &&
      Array.isArray(obj.images) &&
      obj.createdAt &&
      obj.updatedAt &&
      typeof obj.totalImages === 'number' &&
      typeof obj.totalSize === 'number'
    );
  }

  /**
   * Clean up orphaned index files (directories that no longer exist)
   */
  async cleanupOrphanedIndexes(): Promise<string[]> {
    const removedIndexes: string[] = [];
    const indexes = await this.listIndexes();
    
    for (const indexInfo of indexes) {
      try {
        if (!(await fs.pathExists(indexInfo.directoryPath))) {
          await this.deleteIndex(indexInfo.directoryPath);
          removedIndexes.push(indexInfo.directoryPath);
        }
      } catch (error) {
        console.warn(`Failed to cleanup index for ${indexInfo.directoryPath}:`, error);
      }
    }
    
    return removedIndexes;
  }
}