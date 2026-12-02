import { Type, Static } from '@sinclair/typebox';

export const CitationDirectionSchema = Type.Union([
  Type.Literal('cited_by'),
  Type.Literal('references'),
]);

export type CitationDirection = Static<typeof CitationDirectionSchema>;

export const CitationParamsSchema = Type.Object({
  paperId: Type.String({ minLength: 1, description: 'Unique identifier of the target paper' }),
});

export type CitationParams = Static<typeof CitationParamsSchema>;

export const CitationQuerySchema = Type.Object({
  direction: Type.Optional(CitationDirectionSchema),
});

export type CitationQuery = Static<typeof CitationQuerySchema>;

export const CitationNodeSchema = Type.Object({
  id: Type.String(),
  title: Type.String(),
  doi: Type.Union([Type.String(), Type.Null()]),
  year: Type.Union([Type.Integer(), Type.Null()]),
  source: Type.String(),
});

export type CitationNode = Static<typeof CitationNodeSchema>;

export const CitationsEnvelopeSchema = Type.Object({
  paperId: Type.String(),
  direction: CitationDirectionSchema,
  citations: Type.Array(CitationNodeSchema),
  count: Type.Integer(),
});

export type CitationsEnvelope = Static<typeof CitationsEnvelopeSchema>;
