export interface AnalysisResult {
  summary: string;
  keywords: string[];
  methodology: string | null;
  limitations: string | null;
}

export interface TrendPoint {
  year: number;
  count: number;
}

export interface TrendResult {
  topic: string;
  totalPapers: number;
  trend: TrendPoint[];
  growthRate: number | null;
  topAuthors: Array<{ name: string; count: number }>;
}

export interface CitationNode {
  id: string;
  title: string;
  doi: string | null;
  year: number | null;
  source: string;
}

export interface CitationEdge {
  id: string;
  source: string;
  target: string;
  relationship: 'cites' | 'co-author' | 'similar-topic';
  directed: boolean;
  from?: string;
  to?: string;
}

export interface CitationNetwork {
  rootPaperId: string;
  nodes: CitationNode[];
  edges: CitationEdge[];
  truncated: boolean;
}
