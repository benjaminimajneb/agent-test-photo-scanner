import { ConfigManager } from '../../config/ConfigManager';
import * as fs from 'fs-extra';
import * as path from 'path';
import * as os from 'os';

jest.mock('fs-extra');
jest.mock('os');

const mockFs = {
  ensureDir: jest.fn(),
  pathExists: jest.fn(),
  writeJson: jest.fn(),
  readJson: jest.fn()
} as any;

const mockOs = {
  homedir: jest.fn()
} as any;

// Override the imported modules
(fs as any).ensureDir = mockFs.ensureDir;
(fs as any).pathExists = mockFs.pathExists;
(fs as any).writeJson = mockFs.writeJson;
(fs as any).readJson = mockFs.readJson;
(os as any).homedir = mockOs.homedir;

describe('ConfigManager', () => {
  let configManager: ConfigManager;

  beforeEach(() => {
    mockOs.homedir.mockReturnValue('/home/user');
    mockFs.ensureDir.mockResolvedValue(undefined);
    mockFs.pathExists.mockResolvedValue(false);
    mockFs.writeJson.mockResolvedValue(undefined);
    
    configManager = new ConfigManager();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('initialize', () => {
    it('should create config and index directories', async () => {
      await configManager.initialize();

      expect(mockFs.ensureDir).toHaveBeenCalledWith('/home/user/.photo-scanner');
      expect(mockFs.ensureDir).toHaveBeenCalledWith('/home/user/.photo-scanner/indexes');
    });

    it('should create default config if none exists', async () => {
      mockFs.pathExists.mockResolvedValue(false);

      await configManager.initialize();

      expect(mockFs.writeJson).toHaveBeenCalledWith(
        '/home/user/.photo-scanner/config.json',
        expect.objectContaining({
          defaultScanOptions: {
            recursive: true,
            includeExtensions: [],
            excludeExtensions: []
          },
          indexStoragePath: '/home/user/.photo-scanner/indexes'
        }),
        { spaces: 2 }
      );
    });

    it('should load existing config if it exists', async () => {
      const existingConfig = {
        defaultSourceDir: '/test/source',
        defaultTargetDir: '/test/target',
        defaultScanOptions: {
          recursive: false,
          includeExtensions: ['.jpg']
        },
        indexStoragePath: '/custom/path'
      };

      mockFs.pathExists.mockResolvedValue(true);
      mockFs.readJson.mockResolvedValue(existingConfig);

      await configManager.initialize();

      expect(mockFs.readJson).toHaveBeenCalledWith('/home/user/.photo-scanner/config.json');
      
      const config = configManager.getConfig();
      expect(config.defaultSourceDir).toBe('/test/source');
      expect(config.defaultScanOptions.recursive).toBe(false);
    });
  });

  describe('configuration management', () => {
    beforeEach(async () => {
      await configManager.initialize();
    });

    it('should update configuration', async () => {
      await configManager.updateConfig({
        defaultSourceDir: '/new/source',
        defaultScanOptions: {
          recursive: false,
          includeExtensions: ['.png', '.jpg']
        }
      });

      const config = configManager.getConfig();
      expect(config.defaultSourceDir).toBe('/new/source');
      expect(config.defaultScanOptions.recursive).toBe(false);
      expect(config.defaultScanOptions.includeExtensions).toEqual(['.png', '.jpg']);
    });

    it('should set and get default directories', async () => {
      await configManager.setDefaultSourceDir('/test/source');
      await configManager.setDefaultTargetDir('/test/target');

      expect(configManager.getDefaultSourceDir()).toBe('/test/source');
      expect(configManager.getDefaultTargetDir()).toBe('/test/target');
    });

    it('should update scan options', async () => {
      await configManager.updateDefaultScanOptions({
        recursive: false,
        maxFileSize: 1000000
      });

      const options = configManager.getDefaultScanOptions();
      expect(options.recursive).toBe(false);
      expect(options.maxFileSize).toBe(1000000);
    });
  });

  describe('index file paths', () => {
    beforeEach(async () => {
      await configManager.initialize();
    });

    it('should generate safe index file paths', () => {
      const testPaths = [
        '/home/user/Pictures',
        'C:\\Users\\User\\Documents',
        '/path/with spaces/and-special@chars',
        '/very/long/path/with/many/subdirectories/to/test/filename/generation'
      ];

      testPaths.forEach(testPath => {
        const indexPath = configManager.getIndexFilePath(testPath);
        expect(indexPath).toContain('.json');
        expect(indexPath).toContain('/home/user/.photo-scanner/indexes');
        expect(path.basename(indexPath)).toMatch(/^[a-z0-9_]+\.json$/);
      });
    });

    it('should return storage path', () => {
      const storagePath = configManager.getIndexStoragePath();
      expect(storagePath).toBe('/home/user/.photo-scanner/indexes');
    });
  });

  describe('configuration reset', () => {
    it('should reset to default configuration', async () => {
      await configManager.initialize();
      
      // Make some changes
      await configManager.setDefaultSourceDir('/test/source');
      await configManager.updateDefaultScanOptions({ recursive: false });

      // Reset
      await configManager.resetConfig();

      const config = configManager.getConfig();
      expect(config.defaultSourceDir).toBeUndefined();
      expect(config.defaultScanOptions.recursive).toBe(true);
    });
  });

  describe('error handling', () => {
    it('should handle config file read errors gracefully', async () => {
      mockFs.pathExists.mockResolvedValue(true);
      mockFs.readJson.mockRejectedValue(new Error('File read error'));

      // Should not throw but use defaults
      await configManager.initialize();

      const config = configManager.getConfig();
      expect(config.defaultScanOptions.recursive).toBe(true);
    });

    it('should throw error when unable to save config', async () => {
      await configManager.initialize();
      mockFs.writeJson.mockRejectedValue(new Error('Write error'));

      await expect(configManager.updateConfig({ defaultSourceDir: '/test' }))
        .rejects.toThrow('Failed to save config file');
    });
  });
});