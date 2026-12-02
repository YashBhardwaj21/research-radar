import { Type, Static } from '@sinclair/typebox';

export const ErrorResponseSchema = Type.Object({
  error: Type.String(),
});

export type ErrorResponse = Static<typeof ErrorResponseSchema>;

export const TrendPointSchema = Type.Object({
  year: Type.Integer(),
  count: Type.Integer(),
});

export const TrendResultSchema = Type.Object({
  topic: Type.String(),
  totalPapers: Type.Integer(),
  trend: Type.Array(TrendPointSchema),
  growthRate: Type.Union([Type.Number(), Type.Null()]),
  topAuthors: Type.Array(
    Type.Object({
      name: Type.String(),
      count: Type.Integer(),
    })
  ),
});

export type TrendResult = Static<typeof TrendResultSchema>;

export const ExpandedQuerySchema = Type.Object({
  original: Type.String(),
  expansions: Type.Array(Type.String()),
  allTerms: Type.Array(Type.String()),
});

export type ExpandedQuery = Static<typeof ExpandedQuerySchema>;

export const AnalysisResultSchema = Type.Object({
  summary: Type.String(),
  keywords: Type.Array(Type.String()),
  methodology: Type.Union([Type.String(), Type.Null()]),
  limitations: Type.Union([Type.String(), Type.Null()]),
});

export type AnalysisResult = Static<typeof AnalysisResultSchema>;
