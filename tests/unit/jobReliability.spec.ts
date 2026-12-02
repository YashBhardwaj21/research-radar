import { test, expect } from '@playwright/test';
import { QueueManager } from '../../src/queue/QueueManager';
import { Deduplicator, normalizeIdentifier } from '../../src/processing/Deduplicator';
import { executePaperIngestionJob } from '../../src/queue/workers/PaperIngestionWorker';
import { scrapeQueue } from '../../src/queue/QueueInfrastructure';

test.describe('Background Job Reliability & Idempotency', () => {
  test('Discovery and embedding job IDs distinguish normal dedup, explicit refresh, and content hashes', () => {
    const id1 = QueueManager.generateJobId('arxiv', '  Quantum ML ', false);
    const id2 = QueueManager.generateJobId('arxiv', 'quantum ml', false);
    expect(id1).toBe(id2);

    const refresh1 = QueueManager.generateJobId('arxiv', 'quantum ml', true, 'req-abc');
    const refresh2 = QueueManager.generateJobId('arxiv', 'quantum ml', true, 'req-abc');
    const refresh3 = QueueManager.generateJobId('arxiv', 'quantum ml', true, 'req-xyz');
    expect(refresh1).toBe(refresh2);
    expect(refresh1).not.toBe(id1);
    expect(refresh1).not.toBe(refresh3);

    const h1 = QueueManager.computeContentHash('Title. Abstract v1');
    const h2 = QueueManager.computeContentHash('Title. Abstract v2');
    const emb1 = QueueManager.buildEmbeddingJobId('paper-1', 'qwen3-embedding-0.6b-1024-v1', h1);
    const emb2 = QueueManager.buildEmbeddingJobId('paper-1', 'qwen3-embedding-0.6b-1024-v1', h2);
    expect(emb1).toMatch(/^embed_/);
    expect(emb1).not.toBe(emb2);
  });

  test('normalizeIdentifier and resolveP2002Conflict handle DOI, URL, arXiv, and reject unrelated conflicts', async () => {
    expect(normalizeIdentifier('DOI', 'https://doi.org/10.1145/1234.5678')).toBe('10.1145/1234.5678');
    expect(normalizeIdentifier('DOI', 'doi:10.1145/1234.5678')).toBe('10.1145/1234.5678');
    expect(normalizeIdentifier('ARXIV', 'arXiv:2405.00123')).toBe('2405.00123');
    expect(normalizeIdentifier('PMID', 'PMID: 987654')).toBe('987654');
    expect(normalizeIdentifier('OPENALEX', 'https://openalex.org/w12345')).toBe('W12345');

    const mockDb: any = {
      paper: {
        findUnique: async ({ where }: any) => {
          if (where.doi === '10.1145/1234.5678') return { id: 'paper-by-doi' };
          if (where.url === 'https://example.org/p1') return { id: 'paper-by-url' };
          return null;
        },
      },
      paperIdentifier: {
        findUnique: async ({ where }: any) => {
          if (where.type_value?.type === 'ARXIV' && where.type_value?.value === '2405.00123') {
            return { paperId: 'paper-by-arxiv' };
          }
          return null;
        },
      },
    };

    const doiResolved = await Deduplicator.resolveP2002Conflict(
      { code: 'P2002', meta: { target: ['doi'] } },
      { doi: 'https://doi.org/10.1145/1234.5678' },
      mockDb
    );
    expect(doiResolved).toBe('paper-by-doi');

    const authorConflict = await Deduplicator.resolveP2002Conflict(
      { code: 'P2002', meta: { target: ['name'] } },
      { doi: '10.9999/not-in-db', url: 'https://none.org' },
      mockDb
    );
    expect(authorConflict).toBeNull();
  });

  test('executePaperIngestionJob isolates per-paper persistence and enqueues deterministic embedding only for new papers', async () => {
    const enqueued: Array<{ paperId: string; textToEmbed: string; jobId: string }> = [];

    const resNew = await executePaperIngestionJob(
      { paper: { title: 'Paper A', abstract: 'Abstract content A.' }, source: 'arxiv' },
      {
        insertPaper: async () => ({ paperId: 'p-a', isNew: true }),
        enqueueEmbedding: async (paperId, textToEmbed, jobId) => {
          enqueued.push({ paperId, textToEmbed, jobId });
        },
      }
    );
    expect(resNew.isNew).toBe(true);
    expect(resNew.enqueuedEmbedding).toBe(true);
    expect(enqueued[0].jobId).toMatch(/^embed_/);

    const resDup = await executePaperIngestionJob(
      { paper: { title: 'Paper A', abstract: 'Abstract content A.' }, source: 'pubmed' },
      {
        insertPaper: async () => ({ paperId: 'p-a', isNew: false }),
        enqueueEmbedding: async (paperId, textToEmbed, jobId) => {
          enqueued.push({ paperId, textToEmbed, jobId });
        },
      }
    );
    expect(resDup.isNew).toBe(false);
    expect(resDup.enqueuedEmbedding).toBe(false);
    expect(enqueued.length).toBe(1);
  });

  test('QueueManager.replayFailedJobs defaults to dryRun, skips non-retryable jobs, and resets attempts on replay', async () => {
    const retriedCalls: any[] = [];
    const origGetFailed = scrapeQueue.getFailed.bind(scrapeQueue);

    (scrapeQueue as any).getFailed = async () => [
      {
        id: 'job-retryable',
        failedReason: 'Network timeout',
        retry: async (state: any, opts: any) => retriedCalls.push({ id: 'job-retryable', state, opts }),
      },
      {
        id: 'job-non-retryable',
        failedReason: 'ERR_BLOCKED by provider',
        retry: async (state: any, opts: any) => retriedCalls.push({ id: 'job-non-retryable', state, opts }),
      },
    ];

    try {
      const qm = new QueueManager();

      // Default bulk replay runs as dryRun
      const dryRes = await qm.replayFailedJobs({ queue: 'scrape' });
      expect(dryRes.dryRun).toBe(true);
      expect(dryRes.replayedIds).toEqual(['job-retryable']);
      expect(dryRes.skippedNonRetryableIds).toEqual(['job-non-retryable']);
      expect(retriedCalls.length).toBe(0);

      // Live replay resets attempts on eligible jobs only
      const liveRes = await qm.replayFailedJobs({ queue: 'scrape', dryRun: false, reason: 'Timeout resolved' });
      expect(liveRes.dryRun).toBe(false);
      expect(liveRes.replayedIds).toEqual(['job-retryable']);
      expect(retriedCalls).toEqual([
        { id: 'job-retryable', state: 'failed', opts: { resetAttemptsMade: true } },
      ]);
    } finally {
      (scrapeQueue as any).getFailed = origGetFailed;
    }
  });
});
