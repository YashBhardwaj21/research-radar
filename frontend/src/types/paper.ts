export interface Author {
  id?: string;
  name: string;
}

export interface Paper {
  id: string;
  title: string;
  normalizedTitle?: string;
  abstract: string | null;
  doi: string | null;
  url: string;
  pdfUrl?: string;
  year: number | null;
  source: string;
  authors: string[];
  similarity?: number;
  citationCount?: number;
}

export interface SearchResponse {
  query: string;
  count: number;
  results: Paper[];
  warning?: string;
}

export interface QueryExpansionResponse {
  original: string;
  expansions: string[];
  allTerms: string[];
}
