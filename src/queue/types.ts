export type ScrapeSource = 'pubmed' | 'arxiv' | 'semanticscholar' | 'all';

export type JobErrorCategory = 'PROVIDER' | 'DATABASE' | 'VALIDATION' | 'AUTH' | 'SYSTEM';

export class ApplicationJobError extends Error {
  public readonly code: string;
  public readonly retryable: boolean;
  public readonly category: JobErrorCategory;

  constructor(
    message: string,
    options: { code: string; retryable: boolean; category: JobErrorCategory }
  ) {
    super(message);
    this.name = 'ApplicationJobError';
    this.code = options.code;
    this.retryable = options.retryable;
    this.category = options.category;
  }
}

export interface ScrapeJobPayload {
  job_id: string;
  source: ScrapeSource;
  query: string;
  maxResults?: number;
  refresh?: boolean;
  researchRunId?: string;
  refreshRequestId?: string;
}

// Errors that should bypass automatic retries
export const NON_RETRYABLE_CODES = [
  'ERR_403',
  'ERR_BLOCKED',
  'ERR_CAPTCHA',
  'ERR_AUTH',
  'ERR_VALIDATION',
  'ERR_UNSUPPORTED',
];

export interface EmbeddingJobPayload {
  paperId: string;
  profileId?: string;
  contentHash?: string;
  textToEmbed?: string;
}

export interface DocumentExtractionJobPayload {
  paperId: string;
  paperVersionId: string;
  assetId: string;
  extractionRunId: string;
}

export interface PaperIngestionJobPayload {
  paper: any;
  source: string;
  researchRunId?: string;
  parentJobId?: string;
}

export interface FailedPaperRecord {
  sourceId: string;
  reasonCode: string;
  retryable: boolean;
  message?: string;
}

export interface FailedSourceRecord {
  source: string;
  reasonCode: string;
  retryable: boolean;
  message?: string;
}

export interface IngestionSummary {
  status: 'SUCCEEDED' | 'PARTIAL' | 'FAILED';
  candidateCount: number;
  insertedCount: number;
  updatedCount: number;
  duplicateCount: number;
  skippedCount: number;
  failedPapers: FailedPaperRecord[];
  failedSources: FailedSourceRecord[];
}
