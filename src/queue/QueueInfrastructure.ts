import { Queue, QueueEvents } from 'bullmq';
import {
  DocumentExtractionJobPayload,
  EmbeddingJobPayload,
  PaperIngestionJobPayload,
  ScrapeJobPayload,
} from './types';
import { config } from '../core/config';
import { logger } from '../core/logger';

const connection = {
  host: config.redisHost,
  port: config.redisPort,
};

export const SCRAPE_QUEUE_NAME = 'scrape-jobs';
export const PAPER_INGESTION_QUEUE_NAME = 'paper-ingestion-jobs';
export const EXTRACTION_QUEUE_NAME = 'document-extraction-jobs';
export const EMBEDDING_QUEUE_NAME = 'embedding-jobs';

export const scrapeQueue = new Queue<ScrapeJobPayload>(SCRAPE_QUEUE_NAME, {
  connection,
  defaultJobOptions: {
    attempts: 4,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: 100,
    removeOnFail: 500,
  },
});

export const paperIngestionQueue = new Queue<PaperIngestionJobPayload>(PAPER_INGESTION_QUEUE_NAME, {
  connection,
  defaultJobOptions: {
    attempts: 4,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: 500,
    removeOnFail: 500,
  },
});

export const extractionQueue = new Queue<DocumentExtractionJobPayload>(EXTRACTION_QUEUE_NAME, {
  connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: 100,
    removeOnFail: 500,
  },
});

export const embeddingQueue = new Queue<EmbeddingJobPayload>(EMBEDDING_QUEUE_NAME, {
  connection,
  defaultJobOptions: {
    attempts: 4,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: 100,
    removeOnFail: 500,
  },
});

let sharedScrapeEvents: QueueEvents | null = null;

/**
 * Single process-wide QueueEvents observer for scrape telemetry.
 * Prevents spawning duplicate Redis Streams connections per QueueManager instance.
 */
export function ensureQueueEventObservers(): QueueEvents {
  if (!sharedScrapeEvents) {
    sharedScrapeEvents = new QueueEvents(SCRAPE_QUEUE_NAME, { connection });
    sharedScrapeEvents.on('stalled', ({ jobId }) => {
      logger.warn({ jobId }, 'QueueEvents: Job stalled. BullMQ will attempt to requeue.');
    });
    sharedScrapeEvents.on('failed', ({ jobId, failedReason }) => {
      logger.error({ jobId, failedReason }, 'QueueEvents: Job failed');
    });
    sharedScrapeEvents.on('completed', ({ jobId }) => {
      logger.debug({ jobId }, 'QueueEvents: Job completed');
    });
    sharedScrapeEvents.on('error', (err) => {
      logger.debug({ err: err.message }, 'QueueEvents: Connection error');
    });
  }
  return sharedScrapeEvents;
}

export async function closeQueueInfrastructure(): Promise<void> {
  if (sharedScrapeEvents) {
    await sharedScrapeEvents.close().catch(() => {});
    sharedScrapeEvents = null;
  }
  await Promise.allSettled([
    scrapeQueue.close(),
    paperIngestionQueue.close(),
    extractionQueue.close(),
    embeddingQueue.close(),
  ]);
}
