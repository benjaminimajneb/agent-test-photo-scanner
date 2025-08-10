import * as fs from 'fs-extra';
import * as path from 'path';
import * as os from 'os';
import { PhotoScanner } from '../../PhotoScanner';

describe('PhotoScanner Integration Tests', () => {
  let photoScanner: PhotoScanner;
  let tempDir: string;
  let sourceDir: string;
  let targetDir: string;

  beforeAll(async () => {
    // Create temporary directories for testing
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'photo-scanner-test-'));
    sourceDir = path.join(tempDir, 'source');
    targetDir = path.join(tempDir, 'target');
    
    await fs.ensureDir(sourceDir);
    await fs.ensureDir(targetDir);
  });

  afterAll(async () => {
    // Clean up temporary directories
    if (tempDir) {
      await fs.remove(tempDir);
    }
  });

  beforeEach(async () => {
    photoScanner = new PhotoScanner();
    await photoScanner.initialize();
    
    // Clear directories
    await fs.emptyDir(sourceDir);
    await fs.emptyDir(targetDir);
  });

  describe('Full workflow integration', () => {
    beforeEach(async () => {
      // Create test image files
      await createTestImageFiles();
    });

    it('should complete full scan, compare, and sync workflow', async () => {
      // Step 1: Scan source directory
      const sourceIndex = await photoScanner.scanDirectory(sourceDir, {
        recursive: true
      });

      expect(sourceIndex.totalImages).toBeGreaterThan(0);
      expect(sourceIndex.directoryPath).toBe(path.resolve(sourceDir));

      // Step 2: Scan target directory (initially empty)
      const targetIndex = await photoScanner.scanDirectory(targetDir, {
        recursive: true
      });

      expect(targetIndex.totalImages).toBe(0);

      // Step 3: Compare directories
      const comparison = await photoScanner.compareDirectories(sourceDir, targetDir);

      expect(comparison.comparison.missingInTarget.length).toBe(sourceIndex.totalImages);
      expect(comparison.comparison.missingInSource.length).toBe(0);
      expect(comparison.comparison.common.length).toBe(0);

      // Step 4: Sync directories (dry run first)
      const dryRunResult = await photoScanner.syncDirectories(sourceDir, targetDir, {
        dryRun: true
      });

      expect(dryRunResult.copyPlan).toBeDefined();
      expect(dryRunResult.copyPlan.operations.length).toBe(sourceIndex.totalImages);

      // Step 5: Actual sync
      const syncResult = await photoScanner.syncDirectories(sourceDir, targetDir);

      expect(syncResult.copyResult).toBeDefined();
      expect(syncResult.copyResult!.copiedFiles).toBe(sourceIndex.totalImages);
      expect(syncResult.copyResult!.failedFiles).toBe(0);

      // Step 6: Verify sync results
      const updatedTargetIndex = await photoScanner.scanDirectory(targetDir);
      expect(updatedTargetIndex.totalImages).toBe(sourceIndex.totalImages);

      // Step 7: Compare again (should show all common now)
      const finalComparison = await photoScanner.compareDirectories(sourceDir, targetDir);
      expect(finalComparison.comparison.common.length).toBe(sourceIndex.totalImages);
      expect(finalComparison.comparison.missingInTarget.length).toBe(0);
    }, 30000); // Increase timeout for integration test

    it('should handle incremental updates correctly', async () => {
      // Initial sync
      await photoScanner.syncDirectories(sourceDir, targetDir);

      // Add new file to source
      const newFilePath = path.join(sourceDir, 'new_image.jpg');
      await createTestImageFile(newFilePath, 'new content');

      // Rescan and sync
      const updatedSync = await photoScanner.syncDirectories(sourceDir, targetDir, {
        forceRescan: true
      });

      expect(updatedSync.copyResult!.copiedFiles).toBe(1);
      expect(updatedSync.copyResult!.totalFiles).toBe(1);

      // Verify the new file was copied
      const newTargetFile = path.join(targetDir, 'new_image.jpg');
      expect(await fs.pathExists(newTargetFile)).toBe(true);
    });

    it('should detect and handle conflicts correctly', async () => {
      // Create file in both source and target with same name but different content
      const fileName = 'conflict_test.jpg';
      const sourceFile = path.join(sourceDir, fileName);
      const targetFile = path.join(targetDir, fileName);

      await createTestImageFile(sourceFile, 'source content');
      await createTestImageFile(targetFile, 'target content');

      // Compare should detect conflict
      const comparison = await photoScanner.compareDirectories(sourceDir, targetDir);
      expect(comparison.comparison.conflicts.length).toBe(1);
      expect(comparison.comparison.conflicts[0].source.name).toBe(fileName);
      expect(comparison.comparison.conflicts[0].target.name).toBe(fileName);

      // Sync with rename strategy should create both files
      const syncResult = await photoScanner.syncDirectories(sourceDir, targetDir, {
        copyOptions: {
          conflictResolution: 'rename',
          overwrite: false,
          preserveStructure: true
        }
      });

      expect(syncResult.copyResult!.copiedFiles).toBe(1);

      // Should have original and renamed file
      expect(await fs.pathExists(targetFile)).toBe(true);
      const files = await fs.readdir(targetDir);
      expect(files.filter(f => f.includes('conflict_test'))).toHaveLength(2);
    });
  });

  describe('Index persistence and loading', () => {
    it('should persist indexes between sessions', async () => {
      await createTestImageFiles();

      // First session - scan and create index
      const firstScanner = new PhotoScanner();
      await firstScanner.initialize();
      const originalIndex = await firstScanner.scanDirectory(sourceDir);

      // Second session - should load existing index
      const secondScanner = new PhotoScanner();
      await secondScanner.initialize();
      const loadedIndex = await secondScanner.getOrCreateIndex(sourceDir);

      expect(loadedIndex.totalImages).toBe(originalIndex.totalImages);
      expect(loadedIndex.images).toHaveLength(originalIndex.images.length);
      expect(loadedIndex.createdAt).toEqual(originalIndex.createdAt);
    });

    it('should list and manage multiple indexes', async () => {
      await createTestImageFiles();

      // Create indexes for both directories
      await photoScanner.scanDirectory(sourceDir);
      await photoScanner.scanDirectory(targetDir);

      // List all indexes
      const indexes = await photoScanner.listIndexes();
      expect(indexes.length).toBeGreaterThanOrEqual(2);

      // Get stats for specific directory
      const sourceStats = await photoScanner.getDirectoryStats(sourceDir);
      expect(sourceStats).toBeDefined();
      expect(sourceStats!.totalImages).toBeGreaterThan(0);

      // Delete an index
      await photoScanner.deleteIndex(targetDir);
      const hasIndex = await photoScanner.hasIndex(targetDir);
      expect(hasIndex).toBe(false);
    });
  });

  describe('Search and duplicate detection', () => {
    it('should find duplicates correctly', async () => {
      // Create duplicate files
      const file1 = path.join(sourceDir, 'original.jpg');
      const file2 = path.join(sourceDir, 'copy.jpg');
      const content = 'identical content';

      await createTestImageFile(file1, content);
      await createTestImageFile(file2, content);

      // Scan and find duplicates
      await photoScanner.scanDirectory(sourceDir);
      const duplicates = await photoScanner.findDuplicates(sourceDir);

      expect(duplicates.length).toBe(1);
      expect(duplicates[0].duplicates).toHaveLength(2);
    });

    it('should search images by criteria', async () => {
      await createTestImageFiles();
      await photoScanner.scanDirectory(sourceDir);

      // Search by extension
      const jpgImages = await photoScanner.searchImages(sourceDir, {
        extension: '.jpg'
      });

      expect(jpgImages.length).toBeGreaterThan(0);
      jpgImages.forEach(img => {
        expect(img.extension).toBe('.jpg');
      });

      // Search by name pattern
      const specificImages = await photoScanner.searchImages(sourceDir, {
        name: 'test'
      });

      expect(specificImages.length).toBeGreaterThan(0);
      specificImages.forEach(img => {
        expect(img.name.toLowerCase()).toContain('test');
      });
    });
  });

  describe('Configuration management', () => {
    it('should persist and use configuration settings', async () => {
      const config = photoScanner.getConfigManager();

      // Set default directories
      await config.setDefaultSourceDir(sourceDir);
      await config.setDefaultTargetDir(targetDir);

      // Update scan options
      await config.updateDefaultScanOptions({
        recursive: false,
        includeExtensions: ['.jpg', '.png']
      });

      // Create new scanner instance - should load persisted config
      const newScanner = new PhotoScanner();
      await newScanner.initialize();
      const newConfig = newScanner.getConfigManager();

      expect(newConfig.getDefaultSourceDir()).toBe(sourceDir);
      expect(newConfig.getDefaultTargetDir()).toBe(targetDir);
      expect(newConfig.getDefaultScanOptions().recursive).toBe(false);
      expect(newConfig.getDefaultScanOptions().includeExtensions).toEqual(['.jpg', '.png']);
    });
  });

  describe('Error handling and edge cases', () => {
    it('should handle non-existent directories gracefully', async () => {
      await expect(photoScanner.scanDirectory('/non/existent/path'))
        .rejects.toThrow('Directory not found');
    });

    it('should validate directories before operations', async () => {
      const validation = await photoScanner.validateDirectories([
        sourceDir,
        '/non/existent',
        targetDir
      ]);

      expect(validation.valid).toContain(sourceDir);
      expect(validation.valid).toContain(targetDir);
      expect(validation.invalid).toHaveLength(1);
      expect(validation.invalid[0].path).toBe('/non/existent');
    });

    it('should cleanup orphaned indexes', async () => {
      await createTestImageFiles();
      await photoScanner.scanDirectory(sourceDir);

      // Remove the source directory
      await fs.remove(sourceDir);

      // Cleanup should remove the orphaned index
      const removed = await photoScanner.cleanupOrphanedIndexes();
      expect(removed).toContain(path.resolve(sourceDir));
    });
  });

  // Helper functions
  async function createTestImageFiles(): Promise<void> {
    const files = [
      { name: 'test1.jpg', content: 'test image 1' },
      { name: 'test2.png', content: 'test image 2' },
      { name: 'photo.gif', content: 'test image 3' },
      { name: 'subdirectory/nested.jpg', content: 'nested image' }
    ];

    for (const file of files) {
      const filePath = path.join(sourceDir, file.name);
      await fs.ensureDir(path.dirname(filePath));
      await createTestImageFile(filePath, file.content);
    }
  }

  async function createTestImageFile(filePath: string, content: string): Promise<void> {
    // Create a simple test file (not a real image, but sufficient for testing)
    await fs.writeFile(filePath, content);
    
    // Set a specific timestamp for consistent testing
    const timestamp = new Date('2023-01-01T12:00:00Z');
    await fs.utimes(filePath, timestamp, timestamp);
  }
});