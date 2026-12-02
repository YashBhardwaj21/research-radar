import { test, expect } from '@playwright/test';
import { embeddingProfile, TEST_EMBEDDING_PROFILE_ID } from '../../src/core/embeddingProfile';
import {
  EmbeddingValidationError,
  generateValidatedEmbedding,
  setEmbeddingProvider,
  validateEmbedding,
} from '../../src/processing/embeddings';
import { MockEmbeddingProvider } from '../../src/processing/MockEmbeddingProvider';
import { reconcileEmbeddings } from '../../src/processing/EmbeddingReconciliationService';

test.describe('Embedding Architecture & Validation Verification', () => {
  test.afterEach(() => {
    setEmbeddingProvider(null);
  });

  test('Canonical embedding profile uses qwen3-embedding:0.6b at 1024 cosine dimensions', () => {
    expect(embeddingProfile.id).toBe('qwen3-embedding-0.6b-1024-v1');
    expect(embeddingProfile.provider).toBe('ollama');
    expect(embeddingProfile.model).toBe('qwen3-embedding:0.6b');
    expect(embeddingProfile.dimensions).toBe(1024);
    expect(embeddingProfile.distance).toBe('cosine');
  });

  test('validateEmbedding rejects wrong dimensions, NaN/Infinity, zero-norm, and profile mismatches', () => {
    const valid = Array(1024).fill(0.1);
    expect(() =>
      validateEmbedding({
        vector: valid,
        model: embeddingProfile.model,
        profileId: embeddingProfile.id,
        dimensions: 1024,
      })
    ).not.toThrow();

    // 768-d legacy vector rejected
    expect(() =>
      validateEmbedding({
        vector: Array(768).fill(0.1),
        model: embeddingProfile.model,
        profileId: embeddingProfile.id,
        dimensions: 1024,
      })
    ).toThrow(EmbeddingValidationError);

    // NaN / Infinity rejected
    const withNaN = [...valid];
    withNaN[5] = Number.NaN;
    expect(() =>
      validateEmbedding({
        vector: withNaN,
        model: embeddingProfile.model,
        profileId: embeddingProfile.id,
        dimensions: 1024,
      })
    ).toThrow(/non-finite/i);

    const withInf = [...valid];
    withInf[10] = Number.POSITIVE_INFINITY;
    expect(() =>
      validateEmbedding({
        vector: withInf,
        model: embeddingProfile.model,
        profileId: embeddingProfile.id,
        dimensions: 1024,
      })
    ).toThrow(/non-finite/i);

    // Zero-norm rejected
    expect(() =>
      validateEmbedding({
        vector: Array(1024).fill(0),
        model: embeddingProfile.model,
        profileId: embeddingProfile.id,
        dimensions: 1024,
      })
    ).toThrow(/Zero-norm/i);

    // Profile mismatch rejected
    expect(() =>
      validateEmbedding({
        vector: valid,
        model: embeddingProfile.model,
        profileId: 'legacy-bge-1024-v0',
        dimensions: 1024,
      })
    ).toThrow(/profile mismatch/i);
  });

  test('generateValidatedEmbedding enforces validation and isolates MockEmbeddingProvider with test profile', async () => {
    setEmbeddingProvider(new MockEmbeddingProvider());
    const res = await generateValidatedEmbedding('Test query for Qwen3');
    expect(res.vector.length).toBe(1024);
    expect(res.profileId).toBe(TEST_EMBEDDING_PROFILE_ID);

    // Bad provider returning wrong dimension is caught centrally
    setEmbeddingProvider({
      generate: async () => Array(768).fill(0.2),
    });
    await expect(generateValidatedEmbedding('Bad dim')).rejects.toThrow(EmbeddingValidationError);
  });

  test('reconcileEmbeddings invalidates stale profiles, skips insufficient text, and enqueues deterministic jobs', async () => {
    const enqueued: Array<{ paperId: string; textToEmbed: string; jobId: string }> = [];
    let executedSql = '';

    const mockPrisma: any = {
      $executeRawUnsafe: async (sql: string) => {
        executedSql = sql;
        return 2;
      },
      paper: {
        findMany: async () => [
          { id: 'p-valid', title: 'Quantum Error Correction', abstract: 'Detailed surface code analysis.' },
          { id: 'p-empty', title: 'Hi', abstract: null },
        ],
      },
    };

    const result = await reconcileEmbeddings({
      prisma: mockPrisma,
      enqueueEmbedding: async (paperId, textToEmbed, jobId) => {
        enqueued.push({ paperId, textToEmbed, jobId });
      },
    });

    expect(executedSql).toContain('"embeddingProfileId" IS DISTINCT FROM $1');
    expect(result.invalidatedCount).toBe(2);
    expect(result.enqueuedCount).toBe(1);
    expect(result.skippedNoTextCount).toBe(1);
    expect(enqueued[0].paperId).toBe('p-valid');
    expect(enqueued[0].jobId).toBe(`reembed_p-valid_${embeddingProfile.id}`);
  });
});
