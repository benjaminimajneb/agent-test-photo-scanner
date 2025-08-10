# Photo Scanner

A powerful CLI tool to scan directories for images, create indexes, compare directories, and sync images between locations. Perfect for managing photo collections across different drives, devices, or backup locations.

## Features

- 🔍 **Smart Image Scanning**: Recursively scan directories for images of all common formats
- 📊 **Persistent Indexing**: Create and maintain indexes of your image collections that persist between sessions
- 🔄 **Directory Comparison**: Compare two directories to find missing, duplicate, and conflicting images
- 📁 **Intelligent Sync**: Copy missing images from source to target with conflict resolution strategies
- 🔍 **Duplicate Detection**: Find duplicate images based on content hashes
- 📈 **Detailed Statistics**: Get comprehensive stats about your image collections
- 🛠️ **Configurable**: Customizable scan options, file filters, and default settings
- 🎯 **Advanced Search**: Search images by name, extension, size, and dimensions

## Supported Image Formats

The tool supports all common image formats including:
- JPEG (.jpg, .jpeg)
- PNG (.png)
- GIF (.gif)
- BMP (.bmp)
- TIFF (.tiff, .tif)
- WebP (.webp)
- SVG (.svg)
- ICO (.ico)
- HEIC/HEIF (.heic, .heif)
- RAW formats (.raw, .cr2, .nef, .orf, .sr2, .arw, .dng)

## Installation

### From NPM (when published)
```bash
npm install -g photo-scanner
```

### From Source
```bash
git clone <repository-url>
cd photo-scanner
npm install
npm run build
npm link
```

## Quick Start

1. **Scan a directory** to create an index:
   ```bash
   photo-scanner scan /path/to/your/photos
   ```

2. **Compare two directories** to see differences:
   ```bash
   photo-scanner compare /source/photos /backup/photos
   ```

3. **Sync directories** to copy missing images:
   ```bash
   photo-scanner sync /source/photos /backup/photos
   ```

## CLI Commands

### `scan <directory>`
Scan a directory for images and create/update an index.

```bash
photo-scanner scan /path/to/photos [options]
```

**Options:**
- `-r, --recursive` - Scan subdirectories recursively (default: true)
- `--no-recursive` - Do not scan subdirectories
- `--include <extensions>` - Include only specified extensions (e.g., `.jpg,.png`)
- `--exclude <extensions>` - Exclude specified extensions
- `--max-size <bytes>` - Maximum file size in bytes
- `--min-size <bytes>` - Minimum file size in bytes
- `-f, --force` - Force rescan even if index exists

**Examples:**
```bash
# Basic scan
photo-scanner scan ~/Pictures

# Scan only JPEG and PNG files
photo-scanner scan ~/Pictures --include .jpg,.png

# Scan excluding GIF files
photo-scanner scan ~/Pictures --exclude .gif

# Force rescan of existing index
photo-scanner scan ~/Pictures --force
```

### `compare <source> <target>`
Compare two directories and show differences.

```bash
photo-scanner compare /source/path /target/path [options]
```

**Options:**
- `-r, --recursive` - Scan subdirectories recursively (default: true)
- `--no-recursive` - Do not scan subdirectories
- `-f, --force-rescan` - Force rescan both directories
- `--include-duplicates` - Include duplicate analysis
- `-o, --output <format>` - Output format: `text` or `json` (default: text)

**Examples:**
```bash
# Compare two directories
photo-scanner compare ~/Pictures ~/Backup/Pictures

# Compare with duplicate analysis
photo-scanner compare ~/Pictures ~/Backup --include-duplicates

# Output as JSON
photo-scanner compare ~/Pictures ~/Backup -o json
```

### `sync <source> <target>`
Sync images from source to target directory.

```bash
photo-scanner sync /source/path /target/path [options]
```

**Options:**
- `-r, --recursive` - Scan subdirectories recursively (default: true)
- `--no-recursive` - Do not scan subdirectories
- `-f, --force-rescan` - Force rescan both directories before sync
- `--dry-run` - Show what would be copied without actually copying
- `--overwrite` - Overwrite existing files
- `--no-preserve-structure` - Flatten directory structure in target
- `--conflict-resolution <strategy>` - How to handle conflicts: `skip`, `overwrite`, or `rename` (default: rename)

**Examples:**
```bash
# Basic sync
photo-scanner sync ~/Pictures ~/Backup/Pictures

# Dry run to see what would be copied
photo-scanner sync ~/Pictures ~/Backup --dry-run

# Sync with overwrite on conflicts
photo-scanner sync ~/Pictures ~/Backup --conflict-resolution overwrite

# Sync and flatten directory structure
photo-scanner sync ~/Pictures ~/Backup --no-preserve-structure
```

### `list`
List all available indexes.

```bash
photo-scanner list [options]
```

**Options:**
- `-s, --sort <field>` - Sort by: `path`, `date`, `size`, or `count` (default: path)
- `-o, --output <format>` - Output format: `text` or `json` (default: text)

**Examples:**
```bash
# List all indexes
photo-scanner list

# Sort by date (most recent first)
photo-scanner list --sort date

# Output as JSON
photo-scanner list -o json
```

### `stats <directory>`
Show statistics for a directory index.

```bash
photo-scanner stats /path/to/directory
```

**Example:**
```bash
photo-scanner stats ~/Pictures
```

### `duplicates <directory>`
Find duplicate images in a directory.

```bash
photo-scanner duplicates /path/to/directory [options]
```

**Options:**
- `-o, --output <format>` - Output format: `text` or `json` (default: text)

**Examples:**
```bash
# Find duplicates
photo-scanner duplicates ~/Pictures

# Output as JSON
photo-scanner duplicates ~/Pictures -o json
```

### `clean`
Clean up orphaned indexes (for directories that no longer exist).

```bash
photo-scanner clean
```

## Global Options

These options can be used with any command:

- `-v, --verbose` - Enable verbose output
- `-q, --quiet` - Suppress non-error output

## Configuration

The tool stores configuration in `~/.photo-scanner/config.json`. You can configure:

- Default source and target directories
- Default scan options (recursive scanning, file filters)
- Index storage location

Configuration is automatically created on first run and persists between sessions.

## Use Cases

### Backup Management
```bash
# Create initial backup
photo-scanner sync ~/Pictures /external-drive/backup

# Later, sync new photos
photo-scanner sync ~/Pictures /external-drive/backup
```

### Photo Organization
```bash
# Find duplicates in your collection
photo-scanner duplicates ~/Pictures

# Compare camera uploads with main collection
photo-scanner compare ~/Camera-Uploads ~/Pictures/2023
```

### Multi-Device Sync
```bash
# Compare laptop and desktop photo collections
photo-scanner compare /laptop/photos /network-drive/desktop-photos

# Sync missing photos
photo-scanner sync /laptop/photos /network-drive/desktop-photos
```

### Archive Management
```bash
# Check what's missing from archive
photo-scanner compare ~/Pictures ~/Archive --include-duplicates

# Update archive with new photos
photo-scanner sync ~/Pictures ~/Archive --dry-run  # Preview first
photo-scanner sync ~/Pictures ~/Archive             # Actually sync
```

## How It Works

1. **Scanning**: The tool recursively scans directories for image files, calculating MD5 hashes and extracting metadata (dimensions, file size, timestamps).

2. **Indexing**: Image metadata is stored in JSON indexes in `~/.photo-scanner/indexes/`, allowing fast operations without re-scanning.

3. **Comparison**: Images are compared by hash (content) and filename to identify identical files, conflicts (same name, different content), and missing files.

4. **Syncing**: Missing files are copied from source to target with configurable conflict resolution strategies.

## Index Management

Indexes are automatically created and managed:

- **Location**: `~/.photo-scanner/indexes/`
- **Format**: JSON files with image metadata
- **Persistence**: Indexes persist between sessions for fast operations
- **Updates**: Indexes are updated when directories are re-scanned

## Performance

- **Fast Re-scans**: Existing indexes allow quick comparisons without re-processing
- **Efficient Hashing**: Files are hashed in chunks for memory efficiency
- **Progress Indicators**: Real-time progress feedback during operations
- **Concurrent Processing**: File operations are optimized for performance

## Error Handling

The tool handles various error conditions gracefully:

- Missing or inaccessible directories
- Permission errors
- Corrupted or unreadable image files
- Insufficient disk space
- Network interruptions (for network drives)

## Troubleshooting

### Index Issues
```bash
# Clean up orphaned indexes
photo-scanner clean

# Force rescan if index seems outdated
photo-scanner scan /path --force
```

### Performance Issues
- For large collections (>100k images), scanning may take time
- Use `--dry-run` for sync operations to preview changes
- Consider using `--no-recursive` for large directories if subdirectories aren't needed

### File Permission Issues
Ensure the tool has read access to source directories and write access to target directories.

## Development

### Requirements
- Node.js 16+
- TypeScript 5+

### Setup
```bash
git clone <repository-url>
cd photo-scanner
npm install
```

### Development Scripts
```bash
npm run dev        # Run in development mode
npm run build      # Build TypeScript to JavaScript
npm run test       # Run all tests
npm run test:watch # Run tests in watch mode
npm run lint       # Run ESLint
```

### Testing
The project includes comprehensive unit and integration tests:

```bash
# Run all tests
npm test

# Run tests with coverage
npm run test:coverage

# Run specific test file
npx jest ConfigManager.test.ts
```

## Contributing

1. Fork the repository
2. Create a feature branch
3. Add tests for new functionality
4. Ensure all tests pass
5. Submit a pull request

## License

MIT License - see LICENSE file for details.

## Support

For issues, feature requests, or questions:
- Create an issue on GitHub
- Check existing documentation
- Review test files for usage examples

---

Made with ❤️ for photographers and digital archivists who need powerful tools to manage their image collections.
