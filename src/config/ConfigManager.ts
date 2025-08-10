import * as fs from 'fs-extra';
import * as path from 'path';
import * as os from 'os';
import { ConfigData, ScanOptions } from '../types';

export class ConfigManager {
  private static readonly CONFIG_DIR = path.join(os.homedir(), '.photo-scanner');
  private static readonly CONFIG_FILE = path.join(ConfigManager.CONFIG_DIR, 'config.json');
  private static readonly INDEX_DIR = path.join(ConfigManager.CONFIG_DIR, 'indexes');
  
  private config: ConfigData;

  constructor() {
    this.config = this.getDefaultConfig();
  }

  /**
   * Initialize the config manager and ensure config directory exists
   */
  async initialize(): Promise<void> {
    await fs.ensureDir(ConfigManager.CONFIG_DIR);
    await fs.ensureDir(ConfigManager.INDEX_DIR);
    
    if (await fs.pathExists(ConfigManager.CONFIG_FILE)) {
      await this.loadConfig();
    } else {
      await this.saveConfig();
    }
  }

  /**
   * Get the current configuration
   */
  getConfig(): ConfigData {
    return { ...this.config };
  }

  /**
   * Update configuration
   */
  async updateConfig(updates: Partial<ConfigData>): Promise<void> {
    this.config = {
      ...this.config,
      ...updates,
      defaultScanOptions: {
        ...this.config.defaultScanOptions,
        ...(updates.defaultScanOptions || {})
      }
    };
    await this.saveConfig();
  }

  /**
   * Get the default source directory
   */
  getDefaultSourceDir(): string | undefined {
    return this.config.defaultSourceDir;
  }

  /**
   * Set the default source directory
   */
  async setDefaultSourceDir(dir: string): Promise<void> {
    await this.updateConfig({ defaultSourceDir: dir });
  }

  /**
   * Get the default target directory
   */
  getDefaultTargetDir(): string | undefined {
    return this.config.defaultTargetDir;
  }

  /**
   * Set the default target directory
   */
  async setDefaultTargetDir(dir: string): Promise<void> {
    await this.updateConfig({ defaultTargetDir: dir });
  }

  /**
   * Get the default scan options
   */
  getDefaultScanOptions(): ScanOptions {
    return { ...this.config.defaultScanOptions };
  }

  /**
   * Update default scan options
   */
  async updateDefaultScanOptions(options: Partial<ScanOptions>): Promise<void> {
    await this.updateConfig({
      defaultScanOptions: {
        ...this.config.defaultScanOptions,
        ...options
      }
    });
  }

  /**
   * Get the path where indexes are stored
   */
  getIndexStoragePath(): string {
    return this.config.indexStoragePath;
  }

  /**
   * Get the full path for a specific index file
   */
  getIndexFilePath(directoryPath: string): string {
    // Create a safe filename from the directory path
    const safeDirName = directoryPath
      .replace(/[^\w\s-]/g, '_')
      .replace(/\s+/g, '_')
      .toLowerCase();
    
    return path.join(this.config.indexStoragePath, `${safeDirName}.json`);
  }

  /**
   * Reset configuration to defaults
   */
  async resetConfig(): Promise<void> {
    this.config = this.getDefaultConfig();
    await this.saveConfig();
  }

  /**
   * Load configuration from file
   */
  private async loadConfig(): Promise<void> {
    try {
      const configData = await fs.readJson(ConfigManager.CONFIG_FILE);
      this.config = {
        ...this.getDefaultConfig(),
        ...configData,
        defaultScanOptions: {
          ...this.getDefaultConfig().defaultScanOptions,
          ...(configData.defaultScanOptions || {})
        }
      };
    } catch (error) {
      console.warn('Failed to load config file, using defaults:', error);
      this.config = this.getDefaultConfig();
    }
  }

  /**
   * Save configuration to file
   */
  private async saveConfig(): Promise<void> {
    try {
      await fs.writeJson(ConfigManager.CONFIG_FILE, this.config, { spaces: 2 });
    } catch (error) {
      throw new Error(`Failed to save config file: ${error}`);
    }
  }

  /**
   * Get default configuration
   */
  private getDefaultConfig(): ConfigData {
    return {
      defaultScanOptions: {
        recursive: true,
        includeExtensions: [],
        excludeExtensions: [],
      },
      indexStoragePath: ConfigManager.INDEX_DIR
    };
  }
}