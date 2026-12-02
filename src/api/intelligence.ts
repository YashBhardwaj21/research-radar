import { FastifyInstance } from 'fastify';
import { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { CitationGraphService, PaperNotFoundError } from '../intelligence/CitationGraphService';
import { TrendAnalyzer } from '../intelligence/TrendAnalyzer';
import { QueryExpansion } from '../intelligence/QueryExpansion';
import { LLMAnalyzer } from '../intelligence/LLMAnalyzer';
import {
  CitationParamsSchema,
  CitationQuerySchema,
  CitationsEnvelopeSchema,
} from '../contracts/citation.schema';
import {
  NetworkParamsSchema,
  NetworkQuerySchema,
  CitationNetworkSchema,
} from '../contracts/network.schema';
import {
  ErrorResponseSchema,
  TrendResultSchema,
  ExpandedQuerySchema,
  AnalysisResultSchema,
} from '../contracts/common.schema';
import { Type } from '@sinclair/typebox';

const defaultCitationGraph = new CitationGraphService();
const trendAnalyzer = new TrendAnalyzer();
const queryExpansion = new QueryExpansion();
const llmAnalyzer = new LLMAnalyzer();

export interface IntelligenceRoutesOptions {
  citationGraph?: CitationGraphService;
}

export async function intelligenceRoutes(
  fastify: FastifyInstance,
  options: IntelligenceRoutesOptions = {}
) {
  const app = fastify.withTypeProvider<TypeBoxTypeProvider>();
  const citationGraph = options.citationGraph || defaultCitationGraph;

  // ── Citation Graph ──────────────────────────────────────────────

  app.get(
    '/api/paper/:paperId/citations',
    {
      schema: {
        params: CitationParamsSchema,
        querystring: CitationQuerySchema,
        response: {
          200: CitationsEnvelopeSchema,
          404: ErrorResponseSchema,
          400: ErrorResponseSchema,
          500: ErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { paperId } = request.params;
      const direction = request.query.direction || 'cited_by';

      try {
        const citations = await citationGraph.getCitations(paperId, direction);
        return reply.send({
          paperId,
          direction,
          citations,
          count: citations.length,
        });
      } catch (err: any) {
        if (err instanceof PaperNotFoundError || err.name === 'PaperNotFoundError') {
          return reply.status(404).send({ error: err.message });
        }
        fastify.log.error(err, 'Failed to fetch citations');
        return reply.status(500).send({ error: 'Internal server error while fetching citations.' });
      }
    }
  );

  app.get(
    '/api/paper/:paperId/network',
    {
      schema: {
        params: NetworkParamsSchema,
        querystring: NetworkQuerySchema,
        response: {
          200: CitationNetworkSchema,
          404: ErrorResponseSchema,
          400: ErrorResponseSchema,
          500: ErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { paperId } = request.params;
      const depth = request.query.depth ?? 1;

      try {
        const network = await citationGraph.getNetwork(paperId, depth);
        return reply.send(network);
      } catch (err: any) {
        if (err instanceof PaperNotFoundError || err.name === 'PaperNotFoundError') {
          return reply.status(404).send({ error: err.message });
        }
        fastify.log.error(err, 'Failed to build citation network');
        return reply.status(500).send({ error: 'Internal server error while building network.' });
      }
    }
  );

  // ── Trend Analysis ──────────────────────────────────────────────

  app.get(
    '/api/trends',
    {
      schema: {
        querystring: Type.Object({
          topic: Type.String({ minLength: 1 }),
        }),
        response: {
          200: TrendResultSchema,
          400: ErrorResponseSchema,
          500: ErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { topic } = request.query;
      try {
        const result = await trendAnalyzer.analyze(topic.trim());
        return reply.send(result);
      } catch (err: any) {
        fastify.log.error(err, 'Failed to analyze trends');
        return reply.status(500).send({ error: 'Internal server error during trend analysis.' });
      }
    }
  );

  // ── Query Expansion ─────────────────────────────────────────────

  app.get(
    '/api/expand',
    {
      schema: {
        querystring: Type.Object({
          q: Type.String({ minLength: 1 }),
        }),
        response: {
          200: ExpandedQuerySchema,
          400: ErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { q } = request.query;
      const expanded = queryExpansion.expand(q.trim());
      return reply.send(expanded);
    }
  );

  // ── LLM Analysis ───────────────────────────────────────────────

  app.post(
    '/api/analyze',
    {
      schema: {
        body: Type.Object({
          title: Type.String({ minLength: 1 }),
          abstract: Type.String({ minLength: 1 }),
        }),
        response: {
          200: AnalysisResultSchema,
          400: ErrorResponseSchema,
          502: ErrorResponseSchema,
          503: ErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { title, abstract } = request.body;

      const available = await llmAnalyzer.isAvailable();
      if (!available) {
        return reply.status(503).send({
          error: 'Ollama is not available. Ensure it is running locally with the llama3.1:8b model.',
        });
      }

      const result = await llmAnalyzer.analyze(title, abstract);
      if (!result) {
        return reply.status(502).send({ error: 'LLM analysis failed. Check Ollama logs.' });
      }

      return reply.send(result);
    }
  );

  // ── LLM Health Check ───────────────────────────────────────────

  app.get('/api/llm/status', async (_request, reply) => {
    const available = await llmAnalyzer.isAvailable();
    return reply.send({ ollama: available ? 'connected' : 'unavailable' });
  });
}
