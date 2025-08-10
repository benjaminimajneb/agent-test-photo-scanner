import { ImageFile, ImageIndex, ComparisonResult } from '../types';

export class ComparisonService {
  /**
   * Compare two image indexes and identify differences
   */
  async compareIndexes(sourceIndex: ImageIndex, targetIndex: ImageIndex): Promise<ComparisonResult> {
    // Create lookup maps for efficient comparison
    const sourceMap = this.createImageMap(sourceIndex.images);
    const targetMap = this.createImageMap(targetIndex.images);
    
    const missingInTarget: ImageFile[] = [];
    const missingInSource: ImageFile[] = [];
    const common: Array<{ source: ImageFile; target: ImageFile }> = [];
    const conflicts: Array<{ source: ImageFile; target: ImageFile }> = [];

    // Find images missing in target and common/conflict images
    for (const sourceImage of sourceIndex.images) {
      const targetImage = this.findBestMatch(sourceImage, targetMap);
      
      if (!targetImage) {
        missingInTarget.push(sourceImage);
      } else {
        if (this.imagesAreIdentical(sourceImage, targetImage)) {
          common.push({ source: sourceImage, target: targetImage });
        } else {
          conflicts.push({ source: sourceImage, target: targetImage });
        }
      }
    }

    // Find images missing in source
    for (const targetImage of targetIndex.images) {
      const sourceImage = this.findBestMatch(targetImage, sourceMap);
      
      if (!sourceImage) {
        missingInSource.push(targetImage);
      }
      // Common and conflicts are already handled above
    }

    return {
      missingInTarget,
      missingInSource,
      common,
      conflicts
    };
  }

  /**
   * Compare images by file name only (faster, less accurate)
   */
  async compareByName(sourceImages: ImageFile[], targetImages: ImageFile[]): Promise<ComparisonResult> {
    const sourceNameMap = new Map<string, ImageFile>();
    const targetNameMap = new Map<string, ImageFile>();
    
    // Build name-based maps
    for (const image of sourceImages) {
      sourceNameMap.set(image.name.toLowerCase(), image);
    }
    
    for (const image of targetImages) {
      targetNameMap.set(image.name.toLowerCase(), image);
    }

    const missingInTarget: ImageFile[] = [];
    const missingInSource: ImageFile[] = [];
    const common: Array<{ source: ImageFile; target: ImageFile }> = [];
    const conflicts: Array<{ source: ImageFile; target: ImageFile }> = [];

    // Check source images
    for (const sourceImage of sourceImages) {
      const targetImage = targetNameMap.get(sourceImage.name.toLowerCase());
      
      if (!targetImage) {
        missingInTarget.push(sourceImage);
      } else {
        if (this.imagesAreIdentical(sourceImage, targetImage)) {
          common.push({ source: sourceImage, target: targetImage });
        } else {
          conflicts.push({ source: sourceImage, target: targetImage });
        }
      }
    }

    // Check target images for those missing in source
    for (const targetImage of targetImages) {
      if (!sourceNameMap.has(targetImage.name.toLowerCase())) {
        missingInSource.push(targetImage);
      }
    }

    return {
      missingInTarget,
      missingInSource,
      common,
      conflicts
    };
  }

  /**
   * Find duplicate images within a single index (based on hash)
   */
  findDuplicates(images: ImageFile[]): Array<{ hash: string; duplicates: ImageFile[] }> {
    const hashMap = new Map<string, ImageFile[]>();
    
    // Group images by hash
    for (const image of images) {
      if (!hashMap.has(image.hash)) {
        hashMap.set(image.hash, []);
      }
      hashMap.get(image.hash)!.push(image);
    }
    
    // Filter out single files and return only groups with duplicates
    const duplicates: Array<{ hash: string; duplicates: ImageFile[] }> = [];
    
    for (const [hash, imageGroup] of hashMap) {
      if (imageGroup.length > 1) {
        duplicates.push({
          hash,
          duplicates: imageGroup
        });
      }
    }
    
    return duplicates;
  }

  /**
   * Find images with similar names but different content
   */
  findSimilarNames(sourceImages: ImageFile[], targetImages: ImageFile[]): Array<{
    source: ImageFile;
    target: ImageFile;
    similarity: number;
  }> {
    const similarPairs: Array<{
      source: ImageFile;
      target: ImageFile;
      similarity: number;
    }> = [];

    for (const sourceImage of sourceImages) {
      for (const targetImage of targetImages) {
        const similarity = this.calculateNameSimilarity(sourceImage.name, targetImage.name);
        
        // Consider names similar if they have > 80% similarity
        if (similarity > 0.8 && sourceImage.hash !== targetImage.hash) {
          similarPairs.push({
            source: sourceImage,
            target: targetImage,
            similarity
          });
        }
      }
    }

    // Sort by similarity (highest first)
    return similarPairs.sort((a, b) => b.similarity - a.similarity);
  }

  /**
   * Get statistics from comparison result
   */
  getComparisonStats(result: ComparisonResult): {
    totalSourceImages: number;
    totalTargetImages: number;
    missingInTargetCount: number;
    missingInSourceCount: number;
    commonCount: number;
    conflictCount: number;
    missingInTargetSize: number;
    conflictSize: number;
  } {
    const missingInTargetSize = result.missingInTarget.reduce((sum, img) => sum + img.size, 0);
    const conflictSize = result.conflicts.reduce((sum, pair) => sum + pair.source.size, 0);
    
    const totalSourceImages = result.missingInTarget.length + result.common.length + result.conflicts.length;
    const totalTargetImages = result.missingInSource.length + result.common.length + result.conflicts.length;

    return {
      totalSourceImages,
      totalTargetImages,
      missingInTargetCount: result.missingInTarget.length,
      missingInSourceCount: result.missingInSource.length,
      commonCount: result.common.length,
      conflictCount: result.conflicts.length,
      missingInTargetSize,
      conflictSize
    };
  }

  /**
   * Create a map for efficient image lookup
   */
  private createImageMap(images: ImageFile[]): Map<string, ImageFile[]> {
    const map = new Map<string, ImageFile[]>();
    
    for (const image of images) {
      // Use filename as primary key, but store arrays to handle duplicates
      const key = image.name.toLowerCase();
      if (!map.has(key)) {
        map.set(key, []);
      }
      map.get(key)!.push(image);
    }
    
    return map;
  }

  /**
   * Find the best matching image in a target map
   */
  private findBestMatch(sourceImage: ImageFile, targetMap: Map<string, ImageFile[]>): ImageFile | null {
    const candidates = targetMap.get(sourceImage.name.toLowerCase());
    
    if (!candidates || candidates.length === 0) {
      return null;
    }
    
    // If only one candidate, return it
    if (candidates.length === 1) {
      return candidates[0];
    }
    
    // Multiple candidates with same name - find best match by hash, size, etc.
    let bestMatch = candidates[0];
    let bestScore = this.calculateMatchScore(sourceImage, candidates[0]);
    
    for (let i = 1; i < candidates.length; i++) {
      const score = this.calculateMatchScore(sourceImage, candidates[i]);
      if (score > bestScore) {
        bestScore = score;
        bestMatch = candidates[i];
      }
    }
    
    return bestMatch;
  }

  /**
   * Calculate match score between two images
   */
  private calculateMatchScore(image1: ImageFile, image2: ImageFile): number {
    let score = 0;
    
    // Exact hash match is the strongest indicator
    if (image1.hash === image2.hash) {
      score += 100;
    }
    
    // Size match
    if (image1.size === image2.size) {
      score += 50;
    } else {
      // Penalty for size difference
      const sizeDiff = Math.abs(image1.size - image2.size);
      const avgSize = (image1.size + image2.size) / 2;
      const sizePenalty = (sizeDiff / avgSize) * 25;
      score -= sizePenalty;
    }
    
    // Dimensions match (if available)
    if (image1.dimensions && image2.dimensions) {
      if (image1.dimensions.width === image2.dimensions.width &&
          image1.dimensions.height === image2.dimensions.height) {
        score += 25;
      }
    }
    
    // File extension match
    if (image1.extension === image2.extension) {
      score += 10;
    }
    
    return score;
  }

  /**
   * Check if two images are considered identical
   */
  private imagesAreIdentical(image1: ImageFile, image2: ImageFile): boolean {
    return image1.hash === image2.hash && image1.size === image2.size;
  }

  /**
   * Calculate similarity between two filenames using Levenshtein distance
   */
  private calculateNameSimilarity(name1: string, name2: string): number {
    const str1 = name1.toLowerCase();
    const str2 = name2.toLowerCase();
    
    if (str1 === str2) return 1;
    
    const matrix: number[][] = [];
    
    // Initialize matrix
    for (let i = 0; i <= str2.length; i++) {
      matrix[i] = [i];
    }
    
    for (let j = 0; j <= str1.length; j++) {
      matrix[0][j] = j;
    }
    
    // Fill matrix
    for (let i = 1; i <= str2.length; i++) {
      for (let j = 1; j <= str1.length; j++) {
        if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1,
            matrix[i][j - 1] + 1,
            matrix[i - 1][j] + 1
          );
        }
      }
    }
    
    const maxLength = Math.max(str1.length, str2.length);
    const distance = matrix[str2.length][str1.length];
    
    return 1 - (distance / maxLength);
  }
}