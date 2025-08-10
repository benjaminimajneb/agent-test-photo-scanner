import { FileScanner } from '../../services/FileScanner';
import { ScanOptions, DirectoryNotFoundError, PhotoScannerError } from '../../types';
import * as fs from 'fs-extra';
import { glob } from 'glob';
import sharp from 'sharp';

jest.mock('fs-extra');
jest.mock('glob');
jest.mock('sharp');

const mockFs = {
  pathExists: jest.fn(),
  stat: jest.fn(),
  createReadStream: jest.fn()
} as any;

const mockGlob = jest.fn() as jest.MockedFunction<typeof glob>;
const mockSharp = jest.fn() as jest.MockedFunction<typeof sharp>;

// Override the imported modules
(fs as any).pathExists = mockFs.pathExists;
(fs as any).stat = mockFs.stat;
(fs as any).createReadStream = mockFs.createReadStream;
(glob as any) = mockGlob;

describe('FileScanner', () => {
  let fileScanner: FileScanner;
  let progressCallback: jest.Mock;

  beforeEach(() => {
    progressCallback = jest.fn();
    fileScanner = new FileScanner(progressCallback);
    
    // Default mocks
    mockFs.pathExists.mockResolvedValue(true);
    mockFs.stat.mockResolvedValue({
      isDirectory: () => true,
      size: 1024,
      mtime: new Date('2023-01-01'),
      birthtime: new Date('2023-01-01')
    } as any);
    
    mockGlob.mockResolvedValue([]);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('scanDirectory', () => {
    const testDirectory = '/test/directory';
    const defaultOptions: ScanOptions = {
      recursive: true,
      includeExtensions: [],
      excludeExtensions: []
    };

    it('should throw error if directory does not exist', async () => {
      mockFs.pathExists.mockResolvedValue(false);

      await expect(fileScanner.scanDirectory(testDirectory, defaultOptions))
        .rejects.toThrow(DirectoryNotFoundError);
    });

    it('should throw error if path is not a directory', async () => {
      mockFs.stat.mockResolvedValue({
        isDirectory: () => false
      } as any);

      await expect(fileScanner.scanDirectory(testDirectory, defaultOptions))
        .rejects.toThrow(PhotoScannerError);
    });

    it('should call progress callback during scanning', async () => {
      await fileScanner.scanDirectory(testDirectory, defaultOptions);

      expect(progressCallback).toHaveBeenCalledWith(
        expect.objectContaining({
          currentDirectory: testDirectory,
          processedFiles: 0,
          phase: 'scanning'
        })
      );

      expect(progressCallback).toHaveBeenCalledWith(
        expect.objectContaining({
          phase: 'completed'
        })
      );
    });

    it('should process image files correctly', async () => {
      const testFiles = ['/test/image1.jpg', '/test/image2.png'];
      mockGlob.mockResolvedValue(testFiles);

      // Mock file stats
      mockFs.stat
        .mockResolvedValueOnce({
          isDirectory: () => true,
          size: 1024,
          mtime: new Date('2023-01-01'),
          birthtime: new Date('2023-01-01')
        } as any)
        .mockResolvedValueOnce({
          size: 2048,
          mtime: new Date('2023-01-02'),
          birthtime: new Date('2023-01-02')
        } as any)
        .mockResolvedValueOnce({
          size: 1536,
          mtime: new Date('2023-01-03'),
          birthtime: new Date('2023-01-03')
        } as any);

      // Mock sharp metadata
      const mockMetadata = { width: 1920, height: 1080 };
      mockSharp.mockReturnValue({
        metadata: jest.fn().mockResolvedValue(mockMetadata)
      } as any);

      // Mock file hash calculation
      const mockCreateReadStream = jest.fn();
      const mockHash = {
        update: jest.fn(),
        digest: jest.fn().mockReturnValue('abcd1234')
      };
      const mockCrypto = {
        createHash: jest.fn().mockReturnValue(mockHash)
      };

      jest.doMock('crypto', () => mockCrypto);
      jest.doMock('fs-extra', () => ({
        ...mockFs,
        createReadStream: mockCreateReadStream.mockImplementation(() => {
          const stream = {
            on: jest.fn((event, callback) => {
              if (event === 'data') {
                callback(Buffer.from('test data'));
              } else if (event === 'end') {
                callback();
              }
              return stream;
            })
          };
          return stream;
        })
      }));

      const images = await fileScanner.scanDirectory(testDirectory, defaultOptions);

      expect(images).toHaveLength(2);
      expect(images[0]).toEqual(
        expect.objectContaining({
          path: testFiles[0],
          name: 'image1.jpg',
          size: 2048,
          extension: '.jpg',
          dimensions: mockMetadata
        })
      );
    });

    it('should apply size filters', async () => {
      const testFiles = ['/test/small.jpg', '/test/large.jpg'];
      mockGlob.mockResolvedValue(testFiles);

      mockFs.stat
        .mockResolvedValueOnce({ isDirectory: () => true } as any)
        .mockResolvedValueOnce({ size: 500 } as any) // Small file
        .mockResolvedValueOnce({ size: 2000000 } as any); // Large file

      const options: ScanOptions = {
        recursive: true,
        minFileSize: 1000,
        maxFileSize: 1000000
      };

      const images = await fileScanner.scanDirectory(testDirectory, options);

      // Should skip both files due to size constraints
      expect(images).toHaveLength(0);
    });

    it('should handle errors during file processing gracefully', async () => {
      const testFiles = ['/test/good.jpg', '/test/bad.jpg'];
      mockGlob.mockResolvedValue(testFiles);

      mockFs.stat
        .mockResolvedValueOnce({ isDirectory: () => true } as any)
        .mockResolvedValueOnce({ size: 1024, mtime: new Date(), birthtime: new Date() } as any)
        .mockRejectedValueOnce(new Error('File access error'));

      // Should process one file successfully and skip the problematic one
      const images = await fileScanner.scanDirectory(testDirectory, defaultOptions);
      
      expect(images).toHaveLength(1);
    });
  });

  describe('extension filtering', () => {
    it('should include only specified extensions', async () => {
      const options: ScanOptions = {
        recursive: true,
        includeExtensions: ['.jpg', '.png']
      };

      await fileScanner.scanDirectory('/test', options);

      // Verify glob pattern includes only specified extensions
      expect(mockGlob).toHaveBeenCalledWith(
        expect.stringContaining('{.jpg,.png}'),
        expect.any(Object)
      );
    });

    it('should exclude specified extensions', async () => {
      const options: ScanOptions = {
        recursive: true,
        excludeExtensions: ['.gif', '.bmp']
      };

      await fileScanner.scanDirectory('/test', options);

      // Should use all supported extensions except excluded ones
      expect(mockGlob).toHaveBeenCalled();
    });
  });

  describe('static methods', () => {
    it('should correctly identify supported image files', () => {
      expect(FileScanner.isSupportedImageFile('/test/image.jpg')).toBe(true);
      expect(FileScanner.isSupportedImageFile('/test/image.PNG')).toBe(true);
      expect(FileScanner.isSupportedImageFile('/test/document.pdf')).toBe(false);
      expect(FileScanner.isSupportedImageFile('/test/video.mp4')).toBe(false);
    });
  });

  describe('getFileInfo', () => {
    it('should return basic file information', async () => {
      const testPath = '/test/image.jpg';
      const mockStats = {
        size: 1024,
        mtime: new Date('2023-01-01'),
        birthtime: new Date('2023-01-01')
      };

      mockFs.stat.mockResolvedValue(mockStats as any);

      const info = await fileScanner.getFileInfo(testPath);

      expect(info).toEqual({
        path: testPath,
        name: 'image.jpg',
        size: 1024,
        modifiedTime: mockStats.mtime,
        createdTime: mockStats.birthtime,
        extension: '.jpg'
      });
    });
  });
});