import crypto from 'crypto';
import { ElementType } from '@prisma/client';
import { CanonicalExtractionOutput, DetectedDocumentFormat } from '../parsers/types';
import { DocumentInput } from '../parsers/DocumentParser';
import { ParserRegistry, parserRegistry, UnsupportedDocumentFormatError } from '../parsers/ParserRegistry';
import { DocumentNormalizer } from '../parsers/normalization/DocumentNormalizer';
import { ChunkingService, StructureAwareChunk } from '../indexing/ChunkingService';
import { logger } from '../core/logger';

export interface ProcessedDocumentResult {
  paperId: string;
  paperVersionId: string;
  assetId: string;
  format: DetectedDocumentFormat;
  parserName: string;
  parserVersion: string;
  extraction: CanonicalExtractionOutput;
  chunks: StructureAwareChunk[];
  status: 'SUCCEEDED' | 'PARTIAL';
}

/**
 * DocumentProcessingService orchestrates:
 * format detection & parser dispatch -> canonical validation -> element/content/chunk persistence.
 * Keeps BullMQ queue mechanics out of parsers and keeps ChunkingService decoupled from raw PDF/XML.
 */
export class DocumentProcessingService {
  private readonly registry: ParserRegistry;
  private readonly chunker: ChunkingService;
  private readonly prisma?: any;

  constructor(options?: {
    registry?: ParserRegistry;
    chunker?: ChunkingService;
    prisma?: any;
  }) {
    this.registry = options?.registry || parserRegistry;
    this.chunker = options?.chunker || new ChunkingService();
    this.prisma = options?.prisma;
  }

  public static computeConfigHash(options: Record<string, unknown> = {}): string {
    return crypto
      .createHash('sha256')
      .update(JSON.stringify({ chunkerVersion: ChunkingService.CHUNKER_VERSION, ...options }))
      .digest('hex')
      .slice(0, 16);
  }

  public async processDocument(
    paperId: string,
    input: DocumentInput,
    extractionRunId?: string
  ): Promise<ProcessedDocumentResult> {
    const { format, parser, output: rawOutput } = await this.registry.parseDocument(input);
    const output = DocumentNormalizer.normalizeExtraction(rawOutput);

    // Validate canonical extraction contains meaningful content
    const hasContent =
      output.sections.length > 0 ||
      output.tables.length > 0 ||
      output.figures.length > 0;

    if (!hasContent) {
      throw new Error(
        `Extraction produced zero sections, tables, or figures for asset ${input.assetId} (${format})`
      );
    }

    const chunks = this.chunker.chunkExtraction(paperId, output, {
      assetId: input.assetId,
      extractionRunId,
    });

    const isPartial =
      output.manifest.warnings.length > 0 ||
      output.manifest.readingOrderStatus === 'AMBIGUOUS' ||
      output.manifest.tableExtractionStatus === 'PARTIAL';

    if (this.prisma) {
      await this.persistExtraction(paperId, input.paperVersionId, output, chunks);
    }

    logger.info(
      {
        paperId,
        assetId: input.assetId,
        format,
        parser: parser.name,
        sections: output.sections.length,
        tables: output.tables.length,
        figures: output.figures.length,
        chunks: chunks.length,
      },
      'DocumentProcessingService: Completed extraction and chunking'
    );

    return {
      paperId,
      paperVersionId: input.paperVersionId,
      assetId: input.assetId,
      format,
      parserName: parser.name,
      parserVersion: parser.version,
      extraction: output,
      chunks,
      status: isPartial ? 'PARTIAL' : 'SUCCEEDED',
    };
  }

  private async persistExtraction(
    paperId: string,
    paperVersionId: string,
    output: CanonicalExtractionOutput,
    chunks: StructureAwareChunk[]
  ): Promise<void> {
    if (!this.prisma) return;

    const fullText = output.sections.map((s) => `${s.title}\n\n${s.content}`).join('\n\n');

    await this.prisma.$transaction(async (tx: any) => {
      // 1. Replace PaperElement records for this version idempotently
      await tx.paperElement.deleteMany({ where: { paperVersionId } });

      for (const tbl of output.tables) {
        await tx.paperElement.create({
          data: {
            paperVersionId,
            type: ElementType.TABLE,
            label: tbl.label,
            caption: tbl.caption,
            pageNumber: tbl.pageNumber ?? null,
            xmlId: tbl.xmlId ?? null,
            sourceLocator: tbl.sourceLocator ?? null,
            rawCoordinates: (tbl.rawCoordinates || {}) as any,
            normalizedBox: (tbl.normalizedBox || {}) as any,
            tableDataJson: { headers: tbl.headers, rows: tbl.rows, footnotes: tbl.footnotes } as any,
          },
        });
      }

      for (const fig of output.figures) {
        await tx.paperElement.create({
          data: {
            paperVersionId,
            type: ElementType.FIGURE,
            label: fig.label,
            caption: fig.caption,
            pageNumber: fig.pageNumber ?? null,
            xmlId: fig.xmlId ?? null,
            sourceLocator: fig.sourceLocator ?? null,
            rawCoordinates: (fig.rawCoordinates || {}) as any,
            normalizedBox: (fig.normalizedBox || {}) as any,
            storageKey: fig.storageKey ?? null,
          },
        });
      }

      // 2. Upsert PaperContent and replace PaperChunk records idempotently
      const contentRecord = await tx.paperContent.upsert({
        where: { paperId },
        update: {
          fullText,
          sections: output.sections as any,
          references: output.references as any,
          chunkCount: chunks.length,
        },
        create: {
          paperId,
          fullText,
          sections: output.sections as any,
          references: output.references as any,
          chunkCount: chunks.length,
        },
      });

      await tx.paperChunk.deleteMany({ where: { paperContentId: contentRecord.id } });

      if (chunks.length > 0) {
        await tx.paperChunk.createMany({
          data: chunks.map((c) => ({
            paperId,
            paperContentId: contentRecord.id,
            chunkIndex: c.chunkIndex,
            content: c.content,
            tokenCount: c.tokenEstimate,
            metadata: (c.metadata || {}) as any,
          })),
        });
      }
    });
  }
}

export { UnsupportedDocumentFormatError };
