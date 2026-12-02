import { Type, Static } from '@sinclair/typebox';
import { CitationNodeSchema } from './citation.schema';

export const NetworkParamsSchema = Type.Object({
  paperId: Type.String({ minLength: 1, description: 'Root paper identifier' }),
});

export type NetworkParams = Static<typeof NetworkParamsSchema>;

export const NetworkQuerySchema = Type.Object({
  depth: Type.Optional(Type.Integer({ minimum: 1, maximum: 2, default: 1 })),
});

export type NetworkQuery = Static<typeof NetworkQuerySchema>;

export const CitationEdgeSchema = Type.Object({
  id: Type.String(),
  source: Type.String(),
  target: Type.String(),
  relationship: Type.Union([
    Type.Literal('cites'),
    Type.Literal('co-author'),
    Type.Literal('similar-topic'),
  ]),
  directed: Type.Boolean(),
});

export type CitationEdge = Static<typeof CitationEdgeSchema>;

export const CitationNetworkSchema = Type.Object({
  rootPaperId: Type.String(),
  nodes: Type.Array(CitationNodeSchema),
  edges: Type.Array(CitationEdgeSchema),
  truncated: Type.Boolean(),
});

export type CitationNetwork = Static<typeof CitationNetworkSchema>;
