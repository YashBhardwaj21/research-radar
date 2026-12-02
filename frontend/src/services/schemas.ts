import { z } from 'zod';

export const PaperSchema = z.object({
  id: z.string().default(''),
  title: z.string(),
  normalizedTitle: z.string().optional(),
  abstract: z.string().nullable().default(null),
  doi: z.string().nullable().default(null),
  url: z.string().default(''),
  pdfUrl: z.string().optional(),
  year: z.number().nullable().default(null),
  source: z.string().default('arXiv'),
  authors: z.array(z.string()).default([]),
  similarity: z.number().optional(),
  score: z.number().optional(),
  citationCount: z.number().optional(),
});

export const SearchResponseSchema = z.object({
  query: z.string(),
  count: z.number().default(0),
  results: z.array(PaperSchema).default([]),
  warning: z.string().optional(),
});

export const QueryExpansionResponseSchema = z.object({
  original: z.string().default(''),
  expansions: z.array(z.string()).default([]),
  allTerms: z.array(z.string()).default([]),
});

export const AnalysisResultSchema = z.object({
  summary: z.string().default(''),
  keywords: z.array(z.string()).default([]),
  methodology: z.string().nullable().default(null),
  limitations: z.string().nullable().default(null),
});

export const TrendPointSchema = z.object({
  year: z.number(),
  count: z.number(),
});

export const TrendResultSchema = z.object({
  topic: z.string(),
  totalPapers: z.number().default(0),
  trend: z.array(TrendPointSchema).default([]),
  growthRate: z.number().nullable().default(null),
  topAuthors: z.array(z.object({ name: z.string(), count: z.number() })).default([]),
});

export const CitationNodeSchema = z.object({
  id: z.string(),
  title: z.string(),
  doi: z.string().nullable().default(null),
  year: z.number().nullable().default(null),
  source: z.string().default(''),
});

export const CitationEdgeSchema = z.object({
  id: z.string().default(''),
  source: z.string().default(''),
  target: z.string().default(''),
  from: z.string().optional(),
  to: z.string().optional(),
  relationship: z.enum(['cites', 'co-author', 'similar-topic']),
  directed: z.boolean().default(false),
}).transform(edge => ({
  id: edge.id || `e-${edge.source || edge.from}-${edge.target || edge.to}`,
  source: edge.source || edge.from || '',
  target: edge.target || edge.to || '',
  relationship: edge.relationship,
  directed: edge.directed,
}));

export const CitationNetworkSchema = z.object({
  rootPaperId: z.string().default(''),
  nodes: z.array(CitationNodeSchema).default([]),
  edges: z.array(CitationEdgeSchema).default([]),
  truncated: z.boolean().default(false),
});
