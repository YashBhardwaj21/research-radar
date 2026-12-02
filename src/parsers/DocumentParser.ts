import { CanonicalExtractionOutput, DetectedDocumentFormat } from './types';

export interface DocumentInput {
  assetId: string;
  paperVersionId: string;
  buffer: Buffer;
  sha256: string;
  mimeType: string;
  storageKey?: string;
}

export interface DocumentParser {
  readonly name: string;
  readonly version: string;
  supports(format: DetectedDocumentFormat): boolean;
  parse(input: DocumentInput): Promise<CanonicalExtractionOutput>;
}
