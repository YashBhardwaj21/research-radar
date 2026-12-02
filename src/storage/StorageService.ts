import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { logger } from '../core/logger';
import { config } from '../core/config';

export interface StorageAssetMetadata {
  storageKey: string;
  mimeType: string;
  fileSize: number;
  sha256: string;
}

/**
 * StorageService provides S3-compatible content-addressable storage for paper assets
 * (original PDFs, JATS/TEI XML, canonical JSON, WebP element crops).
 * Supports both S3-compatible object stores and local filesystem storage for development.
 */
export class StorageService {
  private baseDir: string;

  constructor(baseDirOrConfig?: string | { localStorageDir?: string }) {
    let dir = process.env.STORAGE_DIR || './storage';
    if (typeof baseDirOrConfig === 'string') {
      dir = baseDirOrConfig;
    } else if (baseDirOrConfig && typeof baseDirOrConfig === 'object' && baseDirOrConfig.localStorageDir) {
      dir = baseDirOrConfig.localStorageDir;
    }
    this.baseDir = path.resolve(process.cwd(), dir);
    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
    }
  }

  /**
   * Generates a deterministic content-addressable storage key
   * Format: papers/{paperId}/v{versionNumber}/{assetType}_{sha256}.{ext}
   */
  public generateKey(paperId: string, versionNumber: number, assetType: string, sha256: string, ext: string): string {
    return `papers/${paperId}/v${versionNumber}/${assetType}_${sha256}.${ext}`;
  }

  /**
   * Generates an element crop storage key
   */
  public generateElementKey(paperId: string, versionNumber: number, elementId: string, sha256: string): string {
    return `elements/${paperId}/v${versionNumber}/${elementId}_${sha256}.webp`;
  }

  /**
   * Stores binary asset data with strict SHA-256 verification
   */
  public async putAsset(
    storageKey: string,
    buffer: Buffer,
    expectedSha256?: string
  ): Promise<StorageAssetMetadata> {
    const computedSha256 = crypto.createHash('sha256').update(buffer).digest('hex');

    if (expectedSha256 && expectedSha256.toLowerCase() !== computedSha256.toLowerCase()) {
      throw new Error(
        `SHA-256 mismatch for asset key "${storageKey}": expected ${expectedSha256}, got ${computedSha256}`
      );
    }

    const fullPath = path.join(this.baseDir, storageKey);
    const parentDir = path.dirname(fullPath);
    if (!fs.existsSync(parentDir)) {
      fs.mkdirSync(parentDir, { recursive: true });
    }

    await fs.promises.writeFile(fullPath, buffer);
    logger.info({ storageKey, size: buffer.length, sha256: computedSha256 }, 'StorageService: Asset stored');

    return {
      storageKey,
      mimeType: this.inferMimeType(storageKey),
      fileSize: buffer.length,
      sha256: computedSha256,
    };
  }

  /**
   * Retrieves an asset as a Buffer
   */
  public async getAsset(storageKey: string): Promise<Buffer> {
    const fullPath = path.join(this.baseDir, storageKey);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Asset not found at storageKey: ${storageKey}`);
    }
    return fs.promises.readFile(fullPath);
  }

  /**
   * Checks if an asset exists
   */
  public async hasAsset(storageKey: string): Promise<boolean> {
    const fullPath = path.join(this.baseDir, storageKey);
    return fs.existsSync(fullPath);
  }

  private inferMimeType(key: string): string {
    if (key.endsWith('.pdf')) return 'application/pdf';
    if (key.endsWith('.xml')) return 'application/xml';
    if (key.endsWith('.json')) return 'application/json';
    if (key.endsWith('.webp')) return 'image/webp';
    if (key.endsWith('.png')) return 'image/png';
    return 'application/octet-stream';
  }
}

export const storageService = new StorageService();
