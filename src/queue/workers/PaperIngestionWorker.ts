import { Worker, Job } from 'bullmq';
import { PaperIngestionJobPayload } from '../types';
import { PAPER_INGESTION_QUEUE_NAME, EMBEDDING_QUEUE_NAME, embeddingQueue } from '../QueueInfrastructure';
import { QueueManager } from '../QueueManager';
import { Deduplicator } from '../../processing/Deduplicator';
import { embeddingProfile } from '../../core/embeddingProfile';
import { logContext, logger } from '../../core/logger';
import { config } from '../../core/config';

export async function executePaperIngestionJob(
  payload: PaperIngestionJobPayload,
  deps?: {
    insertPaper?: (paper: any, source: string) => Promise<{ paperId: string; isNew: boolean }>;
    enqueueEmbedding?: (paperId: string, textToEmbed: string, jobId: string) => Promise<void>;
  }
): Promise<{ paperId: string; isNew: boolean; enqueuedEmbedding: boolean }> {
  const { paper, source } = payload;
  const insertFn = deps?.insertPaper || ((p, s) => Deduplicator.processAndInsert(p, s));

  const { paperId, isNew } = await insertFn(paper, source);
  let enqueuedEmbedding = false;

  if (isNew) {
    const textToEmbed = [paper.title?.trim(), paper.abstract?.trim()].filter(Boolean).join('. ');
    if (textToEmbed.length >= 10) {
      const contentHash = QueueManager.computeContentHash(textToEmbed);
      const jobId = QueueManager.buildEmbeddingJobId(paperId, embeddingProfile.id, contentHash);
      if (deps?.enqueueEmbedding) {
        await deps.enqueueEmbedding(paperId, textToEmbed, jobId);
      } else {
        await embeddingQueue.add(
          EMBEDDING_QUEUE_NAME,
          { paperId, profileId: embeddingProfile.id, contentHash, textToEmbed },
          { jobId }
        );
      }
      enqueuedEmbedding = true;
    }
  }

  return { paperId, isNew, enqueuedEmbedding };
}

export async function startPaperIngestionWorker() {
  const worker = new Worker<PaperIngestionJobPayload>(
    PAPER_INGESTION_QUEUE_NAME,
    async (job: Job<PaperIngestionJobPayload>) => {
      return logContext.run(
        { job_id: String(job.id || 'paper-ingest'), source: job.data.source },
        () => executePaperIngestionJob(job.data)
      );
    },
    {
      connection: { host: config.redisHost, port: config.redisPort },
      concurrency: 5,
    }
  );

  worker.on('error', (err) => {
    logger.error({ err: err.message }, 'PaperIngestionWorker: BullMQ worker error');
  });

  logger.info('PaperIngestionWorker: Started and waiting for per-paper ingestion jobs.');
  return worker;
}

if (require.main === module) {
  startPaperIngestionWorker().catch((err) => {
    logger.error({ err }, 'PaperIngestionWorker: Fatal startup error');
    process.exit(1);
  });
}
