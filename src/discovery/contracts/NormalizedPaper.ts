export interface NormalizedPaper {
  id: string;
  title: string;
  abstract: string | null;
  doi: string | null;
  url: string;
  year: number | null;
  source: string;
  sources: string[];
  authors: string[];
  citationCount?: number;
  openAccess?: boolean;
  pdfUrl?: string;
  xmlUrl?: string;
  similarity?: number;
  rrfScore?: number;
  venue?: string;
  publisher?: string;
  license?: string;
  hasContent?: boolean;
  externalIds?: {
    doi?: string;
    arxiv?: string;
    pmid?: string;
    pmcid?: string;
    openalex?: string;
    semanticscholar?: string;
    mag?: string;
  };
}
