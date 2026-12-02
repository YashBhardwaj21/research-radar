import { test, expect } from '@playwright/test';
import crypto from 'crypto';
import { QueueManager } from '../../src/queue/QueueManager';
import { StorageService } from '../../src/storage/StorageService';
import { normalizeCoordinates, denormalizeCoordinates } from '../../src/utils/coordinates';

test.describe('Core Pipeline & Storage Verification', () => {

  test('QueueManager generates deterministic reproducible job IDs', () => {
    const id1 = QueueManager.generateJobId('arxiv', 'quantum computing');
    const id2 = QueueManager.generateJobId('arxiv', 'quantum computing');
    const id3 = QueueManager.generateJobId('arxiv', 'Quantum Computing  '); // case and trim normalization

    expect(id1).toBe(id2);
    expect(id1).toBe(id3);
    expect(id1.length).toBe(32);

    // Refresh produces distinct job ID
    const refreshId = QueueManager.generateJobId('arxiv', 'quantum computing', true);
    expect(refreshId).not.toBe(id1);
  });

  test('StorageService verifies SHA-256 checksums and manages content-addressable storage', async () => {
    const storage = new StorageService('./storage/test_tmp');
    const sampleBuffer = Buffer.from('PDF_SAMPLE_DOCUMENT_FOR_RESEARCH_RADAR');
    const expectedSha256 = crypto.createHash('sha256').update(sampleBuffer).digest('hex');

    const key = storage.generateKey('paper-123', 1, 'original', expectedSha256, 'pdf');
    expect(key).toBe(`papers/paper-123/v1/original_${expectedSha256}.pdf`);

    // Storing with correct SHA-256 succeeds
    const stored = await storage.putAsset(key, sampleBuffer, expectedSha256);
    expect(stored.sha256).toBe(expectedSha256);
    expect(stored.fileSize).toBe(sampleBuffer.length);

    // Reading asset returns identical buffer
    const retrieved = await storage.getAsset(key);
    expect(retrieved.toString()).toBe('PDF_SAMPLE_DOCUMENT_FOR_RESEARCH_RADAR');

    // Storing with mismatched SHA-256 throws an error
    await expect(storage.putAsset(key, sampleBuffer, 'wrong_sha256')).rejects.toThrow(/SHA-256 mismatch/);
  });

  test('Coordinate normalizer converts raw box to fractional coordinates', () => {
    const raw = { x0: 50, y0: 100, x1: 250, y1: 500 };
    const pageWidth = 500;
    const pageHeight = 1000;

    const normalized = normalizeCoordinates(raw, pageWidth, pageHeight);
    expect(normalized.left).toBe(0.1);
    expect(normalized.top).toBe(0.1);
    expect(normalized.width).toBe(0.4);
    expect(normalized.height).toBe(0.4);

    const denorm = denormalizeCoordinates(normalized, pageWidth, pageHeight);
    expect(denorm.x0).toBe(50);
    expect(denorm.y0).toBe(100);
    expect(denorm.x1).toBe(250);
    expect(denorm.y1).toBe(500);
  });
});
