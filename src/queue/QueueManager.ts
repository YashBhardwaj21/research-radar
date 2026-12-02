import crypto from 'crypto';
import { Queue } from 'bullmq';
import {
  DocumentExtractionJobPayload,
  EmbeddingJobPayload,
  NON_RETRYABLE_CODES,
  PaperIngestionJobPayload,
  ScrapeJobPayload,
} from './types';
import {
  EMBEDDING_QUEUE_NAME,
  EXTRACTION_QUEUE_NAME,
  PAPER_INGESTION_QUEUE_NAME,
  SCRAPE_QUEUE_NAME,
  closeQueueInfrastructure,
  embeddingQueue,
  ensureQueueEventObservers,
  extractionQueue,
  paperIngestionQueue,
  scrapeQueue,
} from './QueueInfrastructure';
import { embeddingProfile } from '../core/embeddingProfile';
import { logger } from '../core/logger';

export type ManagedQueueName = 'scrape' | 'paper-ingestion' | 'extraction' | 'embedding';

export interface ReplayFailedOptions {
  queue?: ManagedQueueName;
  jobIds?: string[];
  dryRun?: boolean;
  force?: boolean;
  reason?: string;
  limit?: number;
  requestedBy?: string;
  prisma?: any;
}

export interface ReplayFailedResult {
  queue: ManagedQueueName;
  dryRun: boolean;
  matchedCount: number;
  replayedIds: string[];
  skippedNonRetryableIds: string[];
}

export { scrapeQueue, paperIngestionQueue, extractionQueue, embeddingQueue };

export class QueueManager {
  constructor(options?: { observeEvents?: boolean }) {
    if (options?.observeEvents) {
      ensureQueueEventObservers();
    }
  }

  /**
   * Generates a deterministic canonical key from source + query (+ optional refreshRequestId).
   */
  public static generateJobId(
    source: string,
    query: string,
    refresh = false,
    refreshRequestId?: string
  ): string {
    const base = `${source}:${query.trim().toLowerCase()}`;
    const key = refresh
      ? `${base}:refresh:${refreshRequestId || Date.now()}`
      : base;
    return crypto.createHash('sha256').update(key).digest('hex').slice(0, 32);
  }

  public static buildEmbeddingJobId(
    paperId: string,
    profileId: string,
    contentHash: string
  ): string {
    const hash = crypto
      .createHash('sha256')
      .update(`${paperId}:${profileId}:${contentHash}`)
      .digest('hex')
      .slice(0, 32);
    return `embed_${hash}`;
  }

  public static computeContentHash(text: string): string {
    return crypto.createHash('sha256').update(text.trim()).digest('hex').slice(0, 24);
  }

  /**
   * Enqueues discovery work using BullMQ in-flight deduplication so repeated
   * concurrent requests coalesce without blocking future refreshes.
   */
  public async enqueue(
    source: ScrapeJobPayload['source'],
    query: string,
    maxResults = 10,
    priority = 10,
    refresh = false,
    options?: { researchRunId?: string; refreshRequestId?: string }
  ): Promise<string> {
    const deduplicationId = QueueManager.generateJobId(
      source,
      query,
      refresh,
      options?.refreshRequestId
    );

    const job = await scrapeQueue.add(
      SCRAPE_QUEUE_NAME,
      {
        job_id: deduplicationId,
        source,
        query,
        maxResults,
        refresh,
        researchRunId: options?.researchRunId,
        refreshRequestId: options?.refreshRequestId,
      },
      {
        deduplication: { id: deduplicationId },
        priority,
      }
    );

    logger.info(
      { job_id: deduplicationId, bullJobId: job.id, source, query, priority, refresh },
      'QueueManager: Discovery job enqueued'
    );
    return deduplicationId;
  }

  public async enqueuePaperIngestion(payload: PaperIngestionJobPayload): Promise<string> {
    const rawKey =
      payload.paper?.doi ||
      payload.paper?.url ||
      `${payload.source}:${payload.paper?.title || ''}`;
    const dedupId = crypto.createHash('sha256').update(String(rawKey)).digest('hex').slice(0, 32);

    await paperIngestionQueue.add(PAPER_INGESTION_QUEUE_NAME, payload, {
      deduplication: { id: `ingest_${dedupId}` },
      priority: 8,
    });
    return dedupId;
  }

  public async enqueueEmbedding(
    paperId: string,
    textToEmbed: string,
    profileId: string = embeddingProfile.id
  ): Promise<string> {
    const contentHash = QueueManager.computeContentHash(textToEmbed);
    const jobId = QueueManager.buildEmbeddingJobId(paperId, profileId, contentHash);

    await embeddingQueue.add(
      EMBEDDING_QUEUE_NAME,
      { paperId, profileId, contentHash, textToEmbed },
      { jobId }
    );

    logger.debug({ paperId, profileId, contentHash, jobId }, 'QueueManager: Embedding job enqueued');
    return jobId;
  }

  public async enqueueExtraction(payload: DocumentExtractionJobPayload): Promise<string> {
    const jobId = `extract_${payload.extractionRunId}`;
    await extractionQueue.add(EXTRACTION_QUEUE_NAME, payload, {
      jobId,
      priority: 5,
    });
    logger.info(
      { jobId, assetId: payload.assetId, extractionRunId: payload.extractionRunId },
      'QueueManager: Document extraction job enqueued'
    );
    return jobId;
  }

  public async scheduleRecrawl(source: ScrapeJobPayload['source'], query: string): Promise<void> {
    const job_id = `cron-${source}-${query}`.replace(/[^a-zA-Z0-9-]/g, '-');
    await scrapeQueue.add(
      SCRAPE_QUEUE_NAME,
      { job_id, source, query, maxResults: 50 },
      {
        jobId: job_id,
        priority: 20,
        repeat: { pattern: '0 0 * * 0' },
      }
    );
    logger.info({ job_id, source, query }, 'QueueManager: Scheduled recrawl');
  }

  public async getMetrics() {
    const [active, waiting, failed, delayed, completed] = await Promise.all([
      scrapeQueue.getActiveCount(),
      scrapeQueue.getWaitingCount(),
      scrapeQueue.getFailedCount(),
      scrapeQueue.getDelayedCount(),
      scrapeQueue.getCompletedCount(),
    ]);
    return { active, waiting, failed, delayed, completed };
  }

  private resolveQueue(name: ManagedQueueName): Queue<any> {
    switch (name) {
      case 'paper-ingestion':
        return paperIngestionQueue;
      case 'extraction':
        return extractionQueue;
      case 'embedding':
        return embeddingQueue;
      case 'scrape':
      default:
        return scrapeQueue;
    }
  }

  /**
   * Controlled replay of failed jobs:
   * - Defaults to dryRun=true when jobIds is omitted (bulk safety)
   * - Skips non-retryable failures unless force=true
   * - Bounded batch limit and optional AuditLog persistence
   */
  public async replayFailedJobs(options: ReplayFailedOptions = {}): Promise<ReplayFailedResult> {
    const queueName: ManagedQueueName = options.queue || 'scrape';
    const targetQueue = this.resolveQueue(queueName);
    const limit = Math.min(options.limit || 25, 100);
    const dryRun = options.dryRun !== undefined ? options.dryRun : !options.jobIds?.length;

    const failedJobs = await targetQueue.getFailed(0, limit - 1);
    const filtered = options.jobIds?.length
      ? failedJobs.filter((j) => j.id && options.jobIds!.includes(String(j.id)))
      : failedJobs;

    const replayedIds: string[] = [];
    const skippedNonRetryableIds: string[] = [];

    for (const job of filtered) {
      const id = String(job.id);
      const reason = job.failedReason || '';
      const isNonRetryable = NON_RETRYABLE_CODES.some((code) => reason.includes(code));

      if (isNonRetryable && !options.force) {
        skippedNonRetryableIds.push(id);
        continue;
      }

      if (!dryRun) {
        await job.retry('failed', { resetAttemptsMade: true });
      }
      replayedIds.push(id);
    }

    if (!dryRun && options.prisma && replayedIds.length > 0) {
      try {
        await options.prisma.auditLog.create({
          data: {
            action: 'REPLAY_FAILED_JOBS',
            entityType: queueName,
            entityId: replayedIds.join(',').slice(0, 255),
            details: {
              requestedBy: options.requestedBy || 'admin',
              reason: options.reason || 'Manual replay',
              force: Boolean(options.force),
              replayedIds,
              skippedNonRetryableIds,
            },
          },
        });
      } catch (err: any) {
        logger.warn({ err: err.message }, 'QueueManager: Failed to write AuditLog for replay');
      }
    }

    logger.info(
      { queueName, dryRun, replayed: replayedIds.length, skipped: skippedNonRetryableIds.length },
      'QueueManager: Replay failed jobs processed'
    );

    return {
      queue: queueName,
      dryRun,
      matchedCount: filtered.length,
      replayedIds,
      skippedNonRetryableIds,
    };
  }

  public async retryFailedJobs(): Promise<number> {
    const result = await this.replayFailedJobs({ queue: 'scrape', dryRun: false, force: false });
    return result.replayedIds.length;
  }

  public async close(): Promise<void> {
    await closeQueueInfrastructure();
  }
}
