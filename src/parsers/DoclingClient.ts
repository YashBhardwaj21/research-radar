import axios from 'axios';
import { CanonicalExtractionOutput, DetectedDocumentFormat } from './types';
import { DocumentInput, DocumentParser } from './DocumentParser';
import { logger } from '../core/logger';

/**
 * DoclingClient communicates with the isolated Python Docling sidecar service
 * via controlled multipart file upload streams to extract layout, reading order,
 * table cell grids, and bounding-box provenance from PDFs.
 */
export class DoclingClient implements DocumentParser {
  public readonly name = 'docling';
  public readonly version = '2.0.0';

  private readonly sidecarUrl: string;
  private readonly timeoutMs: number;

  constructor(sidecarUrl = process.env.DOCLING_URL || 'http://localhost:8000', timeoutMs = 120_000) {
    this.sidecarUrl = sidecarUrl.replace(/\/$/, '');
    this.timeoutMs = timeoutMs;
  }

  public supports(format: DetectedDocumentFormat): boolean {
    return format === 'pdf';
  }

  public async parse(input: DocumentInput): Promise<CanonicalExtractionOutput> {
    logger.info(
      { assetId: input.assetId, paperVersionId: input.paperVersionId, bytes: input.buffer.length },
      'DoclingClient: Uploading PDF stream to sidecar'
    );

    const form = new FormData();
    const blob = new Blob([new Uint8Array(input.buffer)], { type: 'application/pdf' });
    form.append('file', blob, `${input.assetId}.pdf`);
    form.append('paperVersionId', input.paperVersionId);
    form.append('assetId', input.assetId);
    form.append('sha256', input.sha256);

    try {
      const response = await axios.post<CanonicalExtractionOutput>(
        `${this.sidecarUrl}/parse`,
        form,
        {
          timeout: this.timeoutMs,
          maxBodyLength: 65 * 1024 * 1024,
        }
      );

      return response.data;
    } catch (err: any) {
      const detail = err.response?.data?.detail || err.message;
      logger.error({ assetId: input.assetId, err: detail }, 'DoclingClient: Sidecar request failed');
      throw new Error(`Docling parsing failed: ${detail}`);
    }
  }

  /**
   * Health check for Docling sidecar container
   */
  public async isHealthy(): Promise<boolean> {
    try {
      const res = await axios.get(`${this.sidecarUrl}/health`, { timeout: 3000 });
      return res.status === 200;
    } catch {
      return false;
    }
  }
}

export const doclingClient = new DoclingClient();
