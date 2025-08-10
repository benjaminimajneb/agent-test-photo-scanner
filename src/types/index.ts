export interface ImageFile {
  /** Full path to the image file */
  path: string;
  /** Filename without path */
  name: string;
  /** File size in bytes */
  size: number;
  /** MD5 hash of the file content */
  hash: string;
  /** File modification time */
  modifiedTime: Date;
  /** File creation time */
  createdTime: Date;
  /** Image dimensions if available */
  dimensions?: {
    width: number;
    height: number;
  };
  /** File extension */
  extension: string;
}

export interface ImageIndex {
  /** Path of the indexed directory */
  directoryPath: string;
  /** Array of all images found in the directory */
  images: ImageFile[];
  /** Timestamp when the index was created */
  createdAt: Date;
  /** Timestamp when the index was last updated */
  updatedAt: Date;
  /** Total number of images in the index */
  totalImages: number;
  /** Total size of all images in bytes */
  totalSize: number;
}

export interface ComparisonResult {
  /** Images that exist in source but not in target */
  missingInTarget: ImageFile[];
  /** Images that exist in target but not in source */
  missingInSource: ImageFile[];
  /** Images that exist in both directories */
  common: Array<{
    source: ImageFile;
    target: ImageFile;
  }>;
  /** Images with same name but different content (hash mismatch) */
  conflicts: Array<{
    source: ImageFile;
    target: ImageFile;
  }>;
}

export interface CopyOperation {
  /** Source file to copy */
  source: ImageFile;
  /** Destination path where file will be copied */
  destinationPath: string;
  /** Whether the operation was successful */
  success: boolean;
  /** Error message if operation failed */
  error?: string;
}

export interface CopyResult {
  /** Total number of files to copy */
  totalFiles: number;
  /** Number of files successfully copied */
  copiedFiles: number;
  /** Number of files that failed to copy */
  failedFiles: number;
  /** List of all copy operations */
  operations: CopyOperation[];
  /** Total size of files copied in bytes */
  totalSizeCopied: number;
}

export interface ScanOptions {
  /** Whether to include subdirectories in scan */
  recursive: boolean;
  /** File extensions to include (if empty, includes all image extensions) */
  includeExtensions?: string[];
  /** File extensions to exclude */
  excludeExtensions?: string[];
  /** Maximum file size to include in bytes */
  maxFileSize?: number;
  /** Minimum file size to include in bytes */
  minFileSize?: number;
}

export interface ConfigData {
  /** Default source directory */
  defaultSourceDir?: string;
  /** Default target directory */
  defaultTargetDir?: string;
  /** Default scan options */
  defaultScanOptions: ScanOptions;
  /** Path where indexes are stored */
  indexStoragePath: string;
}

export interface ScanProgress {
  /** Current directory being scanned */
  currentDirectory: string;
  /** Number of files processed so far */
  processedFiles: number;
  /** Total number of files to process (if known) */
  totalFiles?: number;
  /** Current phase of the scan */
  phase: 'scanning' | 'hashing' | 'indexing' | 'completed' | 'error';
  /** Error message if phase is 'error' */
  error?: string;
}

// Common image file extensions
export const SUPPORTED_IMAGE_EXTENSIONS = [
  '.jpg', '.jpeg', '.png', '.gif', '.bmp', '.tiff', '.tif',
  '.webp', '.svg', '.ico', '.heic', '.heif', '.raw', '.cr2',
  '.nef', '.orf', '.sr2', '.arw', '.dng'
] as const;

export type SupportedImageExtension = typeof SUPPORTED_IMAGE_EXTENSIONS[number];

// Error types
export class PhotoScannerError extends Error {
  constructor(message: string, public code: string) {
    super(message);
    this.name = 'PhotoScannerError';
  }
}

export class DirectoryNotFoundError extends PhotoScannerError {
  constructor(directoryPath: string) {
    super(`Directory not found: ${directoryPath}`, 'DIRECTORY_NOT_FOUND');
  }
}

export class IndexNotFoundError extends PhotoScannerError {
  constructor(directoryPath: string) {
    super(`Index not found for directory: ${directoryPath}`, 'INDEX_NOT_FOUND');
  }
}

export class FileCopyError extends PhotoScannerError {
  constructor(sourcePath: string, targetPath: string, originalError: Error) {
    super(`Failed to copy file from ${sourcePath} to ${targetPath}: ${originalError.message}`, 'FILE_COPY_ERROR');
  }
}