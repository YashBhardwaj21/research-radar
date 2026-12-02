import { embeddingProfile } from '../core/embeddingProfile';
import { logger } from '../core/logger';

export interface ReconciliationResult {
  activeProfileId: string;
  invalidatedCount: number;
  enqueuedCount: number;
  skippedNoTextCount: number;
}

export interface ReconciliationDeps {
  prisma: any;
  enqueueEmbedding: (paperId: string, textToEmbed: string, jobId: string) => Promise<void>;
  batchSize?: number;
  activeProfileId?: string;
}

/**
 * Re-embedding reconciliation service.
 * Identifies papers whose embeddingProfileId differs from the active canonical profile,
 * invalidates stale vectors atomically so they are excluded from retrieval,
 * and enqueues deterministic deduplicated BullMQ jobs for eligible papers.
 *
 * Must be invoked explicitly (CLI/admin/cron) — never automatically on API startup.
 */
export async function reconcileEmbeddings(deps: ReconciliationDeps): Promise<ReconciliationResult> {
  const activeProfileId = deps.activeProfileId || embeddingProfile.id;
  const batchSize = deps.batchSize || 100;

  // 1. Invalidate any GENERATED or non-null vectors not matching activeProfileId
  const invalidatedCount: number = await deps.prisma.$executeRawUnsafe(
    `UPDATE "Paper"
     SET "embedding" = NULL,
         "embeddingModel" = NULL,
         "embeddingProfileId" = NULL,
         "embeddingStatus" = 'PENDING',
         "updatedAt" = NOW()
     WHERE "embeddingProfileId" IS DISTINCT FROM $1
       AND ("embedding" IS NOT NULL OR "embeddingStatus" = 'GENERATED')`,
    activeProfileId
  );

  // 2. Fetch eligible PENDING papers in bounded batches
  const pendingPapers: Array<{ id: string; title: string | null; abstract: string | null }> =
    await deps.prisma.paper.findMany({
      where: {
        embeddingStatus: 'PENDING',
        OR: [
          { embeddingProfileId: null },
          { embeddingProfileId: { not: activeProfileId } },
        ],
      },
      select: { id: true, title: true, abstract: true },
      take: batchSize,
    });

  let enqueuedCount = 0;
  let skippedNoTextCount = 0;

  for (const paper of pendingPapers) {
    const textToEmbed = [paper.title?.trim(), paper.abstract?.trim()].filter(Boolean).join('\n\n');
    if (textToEmbed.length < 10) {
      skippedNoTextCount++;
      continue;
    }

    // Deterministic jobId prevents duplicate jobs across repeated reconciliation runs
    const jobId = `reembed_${paper.id}_${activeProfileId}`;
    await deps.enqueueEmbedding(paper.id, textToEmbed, jobId);
    enqueuedCount++;
  }

  logger.info(
    { activeProfileId, invalidatedCount, enqueuedCount, skippedNoTextCount },
    'EmbeddingReconciliationService: Reconciliation pass completed'
  );

  return {
    activeProfileId,
    invalidatedCount,
    enqueuedCount,
    skippedNoTextCount,
  };
}
