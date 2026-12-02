import { Worker, Job } from 'bullmq';
import { PrismaClient, DocumentExtractionStatus } from '@prisma/client';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { DocumentExtractionJobPayload } from '../types';
import { embeddingQueue } from '../QueueManager';
import { storageService } from '../../storage/StorageService';
import { DocumentProcessingService, UnsupportedDocumentFormatError } from '../../processing/DocumentProcessingService';
import { logContext, logger } from '../../core/logger';
import { config } from '../../core/config';

export const EXTRACTION_QUEUE_NAME = 'document-extraction-jobs';

export async function executeExtractionJob(
  payload: DocumentExtractionJobPayload,
  deps: {
    prisma: any;
    processor: DocumentProcessingService;
    getAssetBuffer?: (storageKey: string) => Promise<Buffer>;
    enqueueEmbedding?: (paperId: string, textToEmbed: string) => Promise<void>;
  }
): Promise<{ status: DocumentExtractionStatus; chunkCount: number }> {
  const { paperId, paperVersionId, assetId, extractionRunId } = payload;
  const getBuffer = deps.getAssetBuffer || ((key: string) => storageService.getAsset(key));

  await deps.prisma.documentExtractionRun.update({
    where: { id: extractionRunId },
    data: { status: DocumentExtractionStatus.RUNNING, startedAt: new Date(), error: null },
  });

  try {
    const asset = await deps.prisma.paperAsset.findUnique({ where: { id: assetId } });
    if (!asset) {
      throw new Error(`PaperAsset "${assetId}" not found`);
    }

    const buffer = await getBuffer(asset.storageKey);

    const result = await deps.processor.processDocument(
      paperId,
      {
        assetId: asset.id,
        paperVersionId,
        buffer,
        sha256: asset.sha256,
        mimeType: asset.mimeType,
        storageKey: asset.storageKey,
      },
      extractionRunId
    );

    const finalStatus =
      result.status === 'PARTIAL'
        ? DocumentExtractionStatus.PARTIAL
        : DocumentExtractionStatus.SUCCEEDED;

    await deps.prisma.documentExtractionRun.update({
      where: { id: extractionRunId },
      data: {
        status: finalStatus,
        parserName: result.parserName,
        parserVersion: result.parserVersion,
        warnings: result.extraction.manifest.warnings as any,
        completedAt: new Date(),
      },
    });

    // Enqueue embedding / indexing as a separate downstream stage
    const textForEmbedding =
      result.extraction.metadata?.abstract ||
      result.chunks.slice(0, 3).map((c) => c.content).join('\n\n').slice(0, 2000);

    if (textForEmbedding) {
      if (deps.enqueueEmbedding) {
        await deps.enqueueEmbedding(paperId, textForEmbedding);
      } else {
        await embeddingQueue.add('embedding-jobs', { paperId, textToEmbed: textForEmbedding });
      }
    }

    return { status: finalStatus, chunkCount: result.chunks.length };
  } catch (err: any) {
    const status =
      err instanceof UnsupportedDocumentFormatError
        ? DocumentExtractionStatus.UNSUPPORTED
        : DocumentExtractionStatus.FAILED;

    await deps.prisma.documentExtractionRun.update({
      where: { id: extractionRunId },
      data: {
        status,
        error: err.message,
        completedAt: new Date(),
      },
    });

    if (status === DocumentExtractionStatus.UNSUPPORTED) {
      return { status, chunkCount: 0 };
    }
    throw err;
  }
}

export async function startDocumentExtractionWorker() {
  const pool = new Pool({ connectionString: config.databaseUrl });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });
  const processor = new DocumentProcessingService({ prisma });

  const worker = new Worker<DocumentExtractionJobPayload>(
    EXTRACTION_QUEUE_NAME,
    async (job: Job<DocumentExtractionJobPayload>) => {
      return logContext.run({ job_id: job.data.extractionRunId, source: 'document-extraction' }, () =>
        executeExtractionJob(job.data, { prisma, processor })
      );
    },
    {
      connection: { host: config.redisHost, port: config.redisPort },
      concurrency: 2,
    }
  );

  worker.on('error', (err) => {
    logger.error({ err: err.message }, 'DocumentExtractionWorker: BullMQ worker error');
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'DocumentExtractionWorker: Shutting down');
    await worker.close();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  logger.info('DocumentExtractionWorker: Started and waiting for extraction jobs.');
  return worker;
}

if (require.main === module) {
  startDocumentExtractionWorker().catch((err) => {
    logger.error({ err }, 'DocumentExtractionWorker: Fatal startup error');
    process.exit(1);
  });
}
