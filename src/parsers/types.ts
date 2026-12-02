export type DetectedDocumentFormat = 'pdf' | 'jats' | 'tei' | 'html' | 'unsupported';

export type ExtractedElementType =
  | 'title'
  | 'heading'
  | 'paragraph'
  | 'list_item'
  | 'figure'
  | 'table'
  | 'equation'
  | 'caption'
  | 'reference'
  | 'footnote';

export interface BoundingBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface NormalizedBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface ExtractedProvenance {
  pageNumber?: number;
  bbox?: BoundingBox;
  normalizedBox?: NormalizedBox;
  xmlId?: string;
  sourceLocator?: string;
}

export interface ExtractedElement {
  id: string;
  sourceId?: string;
  type: ExtractedElementType;
  text?: string;
  label?: string;
  caption?: string;
  level?: number;
  orderIndex: number;
  parentId?: string;
  sectionPath: string[];
  citationIds?: string[];
  provenance: ExtractedProvenance;
}

export interface ExtractedSection {
  id?: string;
  title: string;
  level: number;
  content: string;
  orderIndex: number;
  parentId?: string;
  sectionPath?: string[];
  xmlId?: string;
  pageNumber?: number;
  citationIds?: string[];
}

export interface ExtractedTable {
  id: string;
  label?: string;
  caption?: string;
  pageNumber?: number;
  headers: string[];
  rows: string[][];
  rawCoordinates?: BoundingBox;
  normalizedBox?: NormalizedBox;
  footnotes?: string;
  xmlId?: string;
  sectionPath?: string[];
  sourceLocator?: string;
}

export interface ExtractedFigure {
  id: string;
  label?: string;
  caption?: string;
  pageNumber?: number;
  storageKey?: string;
  rawCoordinates?: BoundingBox;
  normalizedBox?: NormalizedBox;
  xmlId?: string;
  sectionPath?: string[];
  sourceLocator?: string;
}

export interface ExtractedReference {
  id: string;
  rawText: string;
  doi?: string;
  pmid?: string;
  arxivId?: string;
  title?: string;
  authors?: string[];
  year?: number;
}

export interface ExtractionQualityManifest {
  parserName: 'native-jats' | 'native-tei' | 'docling';
  parserVersion: string;
  expectedPageCount?: number;
  processedPageCount?: number;
  failedPages?: number[];
  readingOrderStatus: 'SUCCESS' | 'AMBIGUOUS' | 'FAILED';
  sectionCoverageRatio: number;
  tableCount: number;
  tableExtractionStatus: 'EXACT' | 'PARTIAL' | 'FAILED';
  figureCount: number;
  figureCaptionCoverage: number;
  referenceCount: number;
  referenceExtractionStatus: 'PARSED' | 'UNPARSED';
  warnings: string[];
}

export interface CanonicalSourceInfo {
  assetId?: string;
  sha256?: string;
  format: 'pdf' | 'jats' | 'tei';
  parserName: string;
  parserVersion: string;
}

export interface CanonicalDocumentMetadata {
  title?: string;
  authors?: string[];
  abstract?: string;
  doi?: string;
}

export interface CanonicalExtractionOutput {
  schemaVersion?: string;
  paperVersionId: string;
  source?: CanonicalSourceInfo;
  metadata?: CanonicalDocumentMetadata;
  elements?: ExtractedElement[];
  sections: ExtractedSection[];
  tables: ExtractedTable[];
  figures: ExtractedFigure[];
  references: ExtractedReference[];
  manifest: ExtractionQualityManifest;
}
