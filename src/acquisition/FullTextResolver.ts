import axios from 'axios';
import { DocumentExtractionStatus } from '@prisma/client';
import { CanonicalPaperDraft } from '../discovery/types';
import { RightsPolicyEngine, RetrievalStatus, ContentAvailability } from './RightsPolicyEngine';
import { SecureDownloader, DownloadResult } from './SecureDownloader';
import { storageService, StorageAssetMetadata } from '../storage/StorageService';
import { detectDocumentFormat, parserRegistry } from '../parsers/ParserRegistry';
import { DetectedDocumentFormat } from '../parsers/types';
import { DocumentProcessingService } from '../processing/DocumentProcessingService';
import { DocumentExtractionJobPayload } from '../queue/types';
import { logger } from '../core/logger';

export interface ResolutionResult {
  paperId: string;
  paperVersionId?: string;
  versionNumber: number;
  retrievalStatus: RetrievalStatus;
  contentAvailability: ContentAvailability;
  asset?: StorageAssetMetadata;
  assetId?: string;
  extractionRunId?: string;
  detectedFormat?: DetectedDocumentFormat;
  sourceUrl?: string;
  sourceProvider?: string;
  reason: string;
}

export interface ResolveAcquireOptions {
  prisma?: any;
  enqueueExtraction?: (payload: DocumentExtractionJobPayload) => Promise<string>;
}

/**
 * FullTextResolver executes the legal acquisition waterfall:
 * 1. OpenAlex Content URLs (PDF and cached TEI XML)
 * 2. arXiv PDF endpoint
 * 3. Europe PMC / PMC BioC endpoint
 * 4. Unpaywall DOI resolution
 * 5. Semantic Scholar Open-Access PDF
 *
 * Stores immutable content-addressed original assets and optionally creates
 * an idempotent DocumentExtractionRun + BullMQ extraction job.
 */
export class FullTextResolver {
  private static readonly UNPAYWALL_EMAIL = 'research-radar@local.dev';

  /**
   * Resolves and downloads full-text asset for a paper
   */
  public static async resolveAndAcquire(
    paper: CanonicalPaperDraft,
    versionNumber = 1,
    options: ResolveAcquireOptions = {}
  ): Promise<ResolutionResult> {
    logger.info({ paperId: paper.id, title: paper.title, doi: paper.doi }, 'FullTextResolver: Starting resolution');

    // 1. Evaluate Rights Policy
    const policy = RightsPolicyEngine.evaluate(
      Boolean(paper.pdfUrl || paper.xmlUrl),
      paper.license,
      paper.openAccess,
      paper.source
    );

    if (!policy.isDownloadPermitted && !paper.pdfUrl) {
      return {
        paperId: paper.id,
        versionNumber,
        retrievalStatus: policy.retrieval,
        contentAvailability: policy.content,
        reason: policy.reason,
      };
    }

    // Candidate URL resolution waterfall
    const candidates = await this.gatherCandidateUrls(paper);

    if (candidates.length === 0) {
      return {
        paperId: paper.id,
        versionNumber,
        retrievalStatus: RetrievalStatus.NO_CANDIDATE_FOUND,
        contentAvailability: ContentAvailability.ABSTRACT_ONLY,
        reason: 'No open-access PDF or XML candidate URLs could be resolved for this work.',
      };
    }

    // Try candidates in order
    for (const candidate of candidates) {
      try {
        logger.info({ paperId: paper.id, candidateUrl: candidate.url, provider: candidate.provider }, 'FullTextResolver: Attempting acquisition');

        const download: DownloadResult = await SecureDownloader.download(candidate.url);
        const detectedFormat = detectDocumentFormat(download.buffer);

        if (detectedFormat === 'unsupported' || detectedFormat === 'html') {
          logger.warn(
            { paperId: paper.id, candidateUrl: candidate.url, detectedFormat },
            'FullTextResolver: Rejected unsupported content signature'
          );
          continue;
        }

        // Store immutable original asset in content-addressable storage
        const ext = detectedFormat === 'jats' || detectedFormat === 'tei' ? 'xml' : 'pdf';
        const storageKey = storageService.generateKey(paper.id, versionNumber, 'original', download.sha256, ext);

        const asset = await storageService.putAsset(storageKey, download.buffer, download.sha256);

        let paperVersionId: string | undefined;
        let assetId: string | undefined;
        let extractionRunId: string | undefined;

        if (options.prisma) {
          const version = await options.prisma.paperVersion.upsert({
            where: {
              paperId_versionNumber: { paperId: paper.id, versionNumber },
            },
            update: {},
            create: {
              paperId: paper.id,
              versionNumber,
              versionLabel: 'preprint',
            },
          });
          paperVersionId = version.id;

          // Content-addressed PaperAsset identity by SHA-256 (never URL)
          const dbAsset = await options.prisma.paperAsset.upsert({
            where: { sha256: download.sha256 },
            update: {},
            create: {
              paperVersionId: version.id,
              sourceProvider: candidate.provider,
              sourceUrl: candidate.url,
              storageKey: asset.storageKey,
              mimeType: download.mimeType,
              fileSize: asset.fileSize,
              sha256: download.sha256,
              licenseId: paper.license || null,
            },
          });
          assetId = dbAsset.id;

          const parser = parserRegistry.getParser(detectedFormat);
          if (parser) {
            const configHash = DocumentProcessingService.computeConfigHash();
            const run = await options.prisma.documentExtractionRun.upsert({
              where: {
                assetId_parserName_parserVersion_configHash: {
                  assetId: dbAsset.id,
                  parserName: parser.name,
                  parserVersion: parser.version,
                  configHash,
                },
              },
              update: {},
              create: {
                assetId: dbAsset.id,
                parserName: parser.name,
                parserVersion: parser.version,
                configHash,
                status: DocumentExtractionStatus.QUEUED,
              },
            });
            extractionRunId = run.id;

            if (options.enqueueExtraction && run.status === DocumentExtractionStatus.QUEUED) {
              await options.enqueueExtraction({
                paperId: paper.id,
                paperVersionId: version.id,
                assetId: dbAsset.id,
                extractionRunId: run.id,
              });
            }
          }
        }

        logger.info({ paperId: paper.id, storageKey, assetId, extractionRunId, detectedFormat }, 'FullTextResolver: Successfully acquired asset');

        return {
          paperId: paper.id,
          paperVersionId,
          versionNumber,
          retrievalStatus: RetrievalStatus.AVAILABLE,
          contentAvailability: ContentAvailability.FULL_TEXT,
          asset,
          assetId,
          extractionRunId,
          detectedFormat,
          sourceUrl: candidate.url,
          sourceProvider: candidate.provider,
          reason: `Successfully acquired from ${candidate.provider}.`,
        };
      } catch (err: any) {
        logger.warn({ paperId: paper.id, candidateUrl: candidate.url, err: err.message }, 'FullTextResolver: Candidate acquisition failed');
      }
    }

    return {
      paperId: paper.id,
      versionNumber,
      retrievalStatus: RetrievalStatus.RETRIEVAL_FAILED,
      contentAvailability: ContentAvailability.ABSTRACT_ONLY,
      reason: 'All full-text candidate locations failed during download or verification.',
    };
  }

  /**
   * Collects full-text candidate URLs in priority order
   */
  private static async gatherCandidateUrls(paper: CanonicalPaperDraft): Promise<Array<{ url: string; provider: string }>> {
    const list: Array<{ url: string; provider: string }> = [];

    // 1. Direct PDF / XML from current adapter
    if (paper.pdfUrl) {
      list.push({ url: paper.pdfUrl, provider: paper.source });
    }
    if (paper.xmlUrl) {
      list.push({ url: paper.xmlUrl, provider: `${paper.source}-xml` });
    }

    // 2. arXiv fallback
    if (paper.externalIds?.arxiv && !paper.pdfUrl?.includes('arxiv.org')) {
      const arxivId = paper.externalIds.arxiv.replace(/^arxiv:/i, '');
      list.push({ url: `https://arxiv.org/pdf/${arxivId}.pdf`, provider: 'arxiv-direct' });
    }

    // 3. PMC fallback
    if (paper.externalIds?.pmcid) {
      const pmcid = paper.externalIds.pmcid;
      list.push({ url: `https://www.ncbi.nlm.nih.gov/pmc/articles/${pmcid}/pdf/`, provider: 'pmc-direct' });
    }

    // 4. Unpaywall resolution by DOI
    if (paper.doi) {
      try {
        const unpaywallUrl = `https://api.unpaywall.org/v2/${encodeURIComponent(paper.doi)}?email=${this.UNPAYWALL_EMAIL}`;
        const res = await axios.get(unpaywallUrl, { timeout: 4000 });
        const bestOa = res.data?.best_oa_location;
        if (bestOa?.url_for_pdf) {
          list.push({ url: bestOa.url_for_pdf, provider: 'unpaywall' });
        }
      } catch {
        // Silently skip Unpaywall errors
      }
    }

    return list;
  }
}
