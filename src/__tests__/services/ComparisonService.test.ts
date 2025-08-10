import { ComparisonService } from '../../services/ComparisonService';
import { ImageFile, ImageIndex } from '../../types';

describe('ComparisonService', () => {
  let comparisonService: ComparisonService;
  let sourceImages: ImageFile[];
  let targetImages: ImageFile[];
  let sourceIndex: ImageIndex;
  let targetIndex: ImageIndex;

  beforeEach(() => {
    comparisonService = new ComparisonService();

    // Create test image files
    sourceImages = [
      {
        path: '/source/image1.jpg',
        name: 'image1.jpg',
        size: 1024,
        hash: 'hash1',
        modifiedTime: new Date('2023-01-01'),
        createdTime: new Date('2023-01-01'),
        extension: '.jpg',
        dimensions: { width: 1920, height: 1080 }
      },
      {
        path: '/source/image2.png',
        name: 'image2.png',
        size: 2048,
        hash: 'hash2',
        modifiedTime: new Date('2023-01-02'),
        createdTime: new Date('2023-01-02'),
        extension: '.png'
      },
      {
        path: '/source/unique.gif',
        name: 'unique.gif',
        size: 512,
        hash: 'hash_unique',
        modifiedTime: new Date('2023-01-03'),
        createdTime: new Date('2023-01-03'),
        extension: '.gif'
      }
    ];

    targetImages = [
      {
        path: '/target/image1.jpg',
        name: 'image1.jpg',
        size: 1024,
        hash: 'hash1', // Same as source - common image
        modifiedTime: new Date('2023-01-01'),
        createdTime: new Date('2023-01-01'),
        extension: '.jpg',
        dimensions: { width: 1920, height: 1080 }
      },
      {
        path: '/target/image2.png',
        name: 'image2.png',
        size: 2048,
        hash: 'hash2_different', // Different hash - conflict
        modifiedTime: new Date('2023-01-02'),
        createdTime: new Date('2023-01-02'),
        extension: '.png'
      },
      {
        path: '/target/target_only.bmp',
        name: 'target_only.bmp',
        size: 4096,
        hash: 'hash_target_only',
        modifiedTime: new Date('2023-01-04'),
        createdTime: new Date('2023-01-04'),
        extension: '.bmp'
      }
    ];

    sourceIndex = {
      directoryPath: '/source',
      images: sourceImages,
      createdAt: new Date('2023-01-01'),
      updatedAt: new Date('2023-01-01'),
      totalImages: sourceImages.length,
      totalSize: sourceImages.reduce((sum, img) => sum + img.size, 0)
    };

    targetIndex = {
      directoryPath: '/target',
      images: targetImages,
      createdAt: new Date('2023-01-01'),
      updatedAt: new Date('2023-01-01'),
      totalImages: targetImages.length,
      totalSize: targetImages.reduce((sum, img) => sum + img.size, 0)
    };
  });

  describe('compareIndexes', () => {
    it('should correctly identify missing, common, and conflict images', async () => {
      const result = await comparisonService.compareIndexes(sourceIndex, targetIndex);

      expect(result.missingInTarget).toHaveLength(1);
      expect(result.missingInTarget[0].name).toBe('unique.gif');

      expect(result.missingInSource).toHaveLength(1);
      expect(result.missingInSource[0].name).toBe('target_only.bmp');

      expect(result.common).toHaveLength(1);
      expect(result.common[0].source.name).toBe('image1.jpg');
      expect(result.common[0].target.name).toBe('image1.jpg');

      expect(result.conflicts).toHaveLength(1);
      expect(result.conflicts[0].source.name).toBe('image2.png');
      expect(result.conflicts[0].target.name).toBe('image2.png');
    });

    it('should handle empty indexes', async () => {
      const emptyIndex: ImageIndex = {
        directoryPath: '/empty',
        images: [],
        createdAt: new Date(),
        updatedAt: new Date(),
        totalImages: 0,
        totalSize: 0
      };

      const result = await comparisonService.compareIndexes(sourceIndex, emptyIndex);

      expect(result.missingInTarget).toHaveLength(sourceImages.length);
      expect(result.missingInSource).toHaveLength(0);
      expect(result.common).toHaveLength(0);
      expect(result.conflicts).toHaveLength(0);
    });
  });

  describe('compareByName', () => {
    it('should compare images by filename only', async () => {
      const result = await comparisonService.compareByName(sourceImages, targetImages);

      expect(result.missingInTarget).toHaveLength(1);
      expect(result.missingInTarget[0].name).toBe('unique.gif');

      expect(result.missingInSource).toHaveLength(1);
      expect(result.missingInSource[0].name).toBe('target_only.bmp');

      // Should still detect conflicts by name even if hashes differ
      expect(result.conflicts).toHaveLength(1);
      expect(result.conflicts[0].source.name).toBe('image2.png');
    });
  });

  describe('findDuplicates', () => {
    it('should find images with identical hashes', () => {
      const imagesWithDuplicates = [
        ...sourceImages,
        {
          path: '/source/duplicate.jpg',
          name: 'duplicate.jpg',
          size: 1024,
          hash: 'hash1', // Same hash as image1.jpg
          modifiedTime: new Date('2023-01-05'),
          createdTime: new Date('2023-01-05'),
          extension: '.jpg'
        }
      ];

      const duplicates = comparisonService.findDuplicates(imagesWithDuplicates);

      expect(duplicates).toHaveLength(1);
      expect(duplicates[0].hash).toBe('hash1');
      expect(duplicates[0].duplicates).toHaveLength(2);
      expect(duplicates[0].duplicates.map(img => img.name)).toEqual(['image1.jpg', 'duplicate.jpg']);
    });

    it('should return empty array when no duplicates exist', () => {
      const duplicates = comparisonService.findDuplicates(sourceImages);
      expect(duplicates).toHaveLength(0);
    });
  });

  describe('findSimilarNames', () => {
    it('should find images with similar names but different content', () => {
      const sourceWithSimilar = [
        {
          path: '/source/vacation_2023.jpg',
          name: 'vacation_2023.jpg',
          size: 1024,
          hash: 'hash_source',
          modifiedTime: new Date(),
          createdTime: new Date(),
          extension: '.jpg'
        }
      ];

      const targetWithSimilar = [
        {
          path: '/target/vacation_2024.jpg',
          name: 'vacation_2024.jpg',
          size: 1024,
          hash: 'hash_target', // Different hash
          modifiedTime: new Date(),
          createdTime: new Date(),
          extension: '.jpg'
        }
      ];

      const similarPairs = comparisonService.findSimilarNames(sourceWithSimilar, targetWithSimilar);

      expect(similarPairs).toHaveLength(1);
      expect(similarPairs[0].source.name).toBe('vacation_2023.jpg');
      expect(similarPairs[0].target.name).toBe('vacation_2024.jpg');
      expect(similarPairs[0].similarity).toBeGreaterThan(0.8);
    });

    it('should not return pairs with identical hashes', () => {
      const sourceWithIdentical = [sourceImages[0]];
      const targetWithIdentical = [
        {
          ...targetImages[0],
          hash: sourceImages[0].hash // Same hash
        }
      ];

      const similarPairs = comparisonService.findSimilarNames(sourceWithIdentical, targetWithIdentical);
      expect(similarPairs).toHaveLength(0);
    });
  });

  describe('getComparisonStats', () => {
    it('should calculate correct statistics', async () => {
      const result = await comparisonService.compareIndexes(sourceIndex, targetIndex);
      const stats = comparisonService.getComparisonStats(result);

      expect(stats.totalSourceImages).toBe(3);
      expect(stats.totalTargetImages).toBe(3);
      expect(stats.missingInTargetCount).toBe(1);
      expect(stats.missingInSourceCount).toBe(1);
      expect(stats.commonCount).toBe(1);
      expect(stats.conflictCount).toBe(1);
      expect(stats.missingInTargetSize).toBe(512); // Size of unique.gif
      expect(stats.conflictSize).toBe(2048); // Size of conflicting image2.png
    });
  });

  describe('name similarity calculation', () => {
    it('should calculate correct similarity scores', () => {
      // Test with similar names
      const service = new (comparisonService.constructor as any)();
      
      // Access private method for testing
      const calculateSimilarity = (name1: string, name2: string) => {
        return service.calculateNameSimilarity(name1, name2);
      };

      expect(calculateSimilarity('image.jpg', 'image.jpg')).toBe(1); // Identical
      expect(calculateSimilarity('image1.jpg', 'image2.jpg')).toBeGreaterThan(0.8); // Very similar
      expect(calculateSimilarity('photo.png', 'document.pdf')).toBeLessThan(0.5); // Different
    });
  });

  describe('image matching', () => {
    it('should match images correctly by name and content', async () => {
      // Test with multiple images having same name but different hashes
      const sourceWithMultiple = [
        {
          path: '/source/test.jpg',
          name: 'test.jpg',
          size: 1024,
          hash: 'hash1',
          modifiedTime: new Date(),
          createdTime: new Date(),
          extension: '.jpg'
        }
      ];

      const targetWithMultiple = [
        {
          path: '/target/test.jpg',
          name: 'test.jpg',
          size: 1024,
          hash: 'hash1', // Same hash - should be exact match
          modifiedTime: new Date(),
          createdTime: new Date(),
          extension: '.jpg'
        },
        {
          path: '/target/test_copy.jpg',
          name: 'test.jpg',
          size: 2048,
          hash: 'hash2', // Different hash
          modifiedTime: new Date(),
          createdTime: new Date(),
          extension: '.jpg'
        }
      ];

      const sourceIdx: ImageIndex = {
        directoryPath: '/source',
        images: sourceWithMultiple,
        createdAt: new Date(),
        updatedAt: new Date(),
        totalImages: 1,
        totalSize: 1024
      };

      const targetIdx: ImageIndex = {
        directoryPath: '/target',
        images: targetWithMultiple,
        createdAt: new Date(),
        updatedAt: new Date(),
        totalImages: 2,
        totalSize: 3072
      };

      const result = await comparisonService.compareIndexes(sourceIdx, targetIdx);

      // Should match with the exact hash match
      expect(result.common).toHaveLength(1);
      expect(result.common[0].target.hash).toBe('hash1');
    });
  });
});