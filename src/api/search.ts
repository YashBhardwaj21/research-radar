import Fastify from 'fastify';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { generateValidatedEmbedding } from '../processing/embeddings';
import { formatPaper } from '../processing/PaperFormatter';
import { logger } from '../core/logger';
import { searchLatencySeconds } from '../observability/metrics';
import { config } from '../core/config';
import crypto from 'crypto';
import Redis from 'ioredis';
import { QueueManager } from '../queue/QueueManager';
import { startBullBoard } from '../queue/bull-board';
import { adapterRegistry } from '../discovery/AdapterRegistry';
import { DeduplicationService } from '../discovery/ranking/DeduplicationService';

const pool = new Pool({ connectionString: config.databaseUrl });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });
const redisClient = new Redis(config.redisUrl);
const queueManager = new QueueManager();

interface SearchRequestBody {
  query: string;
  source?: string;
  scope?: 'library' | 'external' | 'all';
  year_min?: number;
  limit?: number;
  offset?: number;
}

interface SearchResult {
  id: string;
  title: string;
  abstract: string | null;
  doi: string | null;
  url: string;
  year: number | null;
  source: string;
  authors: string[];
  similarity: number;
}

export async function startSearchServer(port = 3000) {
  const app = Fastify({ loggerInstance: logger });

  // Rate Limiting
  app.register(require('@fastify/rate-limit'), {
    max: 100,
    timeWindow: '1 minute'
  });

  // Auth Middleware
  app.addHook('onRequest', async (request, reply) => {
    // Skip auth for health/liveness/readiness/metrics/docs endpoints
    if (
      request.url.startsWith('/health') ||
      request.url === '/live' ||
      request.url === '/ready' ||
      request.url.startsWith('/metrics') ||
      request.url.startsWith('/docs')
    ) {
      return;
    }

    const apiKey = request.headers['x-api-key'];
    if (apiKey !== config.apiKey) {
      return reply.status(401).send({ error: 'Unauthorized' });
    }
  });

  // Swagger Docs
  const { setupSwagger } = require('./swagger');
  await setupSwagger(app);

  const searchHandler = async (request: any, reply: any) => {
    const { query, source, scope = 'all', year_min, limit = 10, offset = 0 } = request.body;

    if (!query || typeof query !== 'string' || query.trim().length === 0) {
      return reply.status(400).send({ error: 'A non-empty "query" field is required.' });
    }

    const endTimer = searchLatencySeconds.startTimer();
    const cacheKey = `search:${crypto.createHash('sha256').update(JSON.stringify(request.body)).digest('hex')}`;

    try {
      // Check cache first (Stale-while-revalidate)
      const cached = await redisClient.get(cacheKey);
      if (cached) {
        endTimer();
        queueManager.enqueue('arxiv', query, limit, 20).catch(() => {});
        queueManager.enqueue('pubmed', query, limit, 20).catch(() => {});
        return reply.send({ ...JSON.parse(cached), warning: "fresh scrape scheduled" });
      }

      // Helper for local database / pgvector retrieval
      const runLibrarySearch = async (): Promise<any[]> => {
        let queryVector: number[];
        let queryProfileId: string;
        try {
          const validated = await generateValidatedEmbedding(query);
          queryVector = validated.vector;
          queryProfileId = validated.profileId;
        } catch (err: any) {
          logger.error({ dependency: 'ollama', err: err.message }, 'Failed to generate validated embedding for search query');
          throw err;
        }

        const vectorStr = `[${queryVector.join(',')}]`;
        const conditions: string[] = [
          `p."embeddingStatus" = 'GENERATED'`,
          `p."embedding" IS NOT NULL`,
          `p."embeddingProfileId" = $4`,
          `(1 - (p."embedding" <=> $1::vector)) >= 0.35`,
        ];
        const params: any[] = [vectorStr, limit, offset, queryProfileId];
        let paramIndex = 5;

        if (source) {
          conditions.push(`s."name" = $${paramIndex}`);
          params.push(source);
          paramIndex++;
        }

        if (year_min) {
          conditions.push(`p."year" >= $${paramIndex}`);
          params.push(year_min);
          paramIndex++;
        }

        const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
        const pubmedWeight = config.sourceWeights?.pubmed || 1.10;
        const arxivWeight = config.sourceWeights?.arxiv || 1.03;

        const results: SearchResult[] = await prisma.$queryRawUnsafe(`
          SELECT
            p."id",
            p."title",
            p."abstract",
            p."doi",
            p."url",
            p."year",
            s."name" AS "source",
            (1 - (p."embedding" <=> $1::vector)) * 
              CASE s."name" 
                WHEN 'pubmed' THEN ${pubmedWeight} 
                WHEN 'arxiv' THEN ${arxivWeight} 
                ELSE 1.0 
              END AS "similarity"
          FROM "Paper" p
          JOIN "Source" s ON p."sourceId" = s."id"
          ${whereClause}
          ORDER BY similarity DESC
          LIMIT $2
          OFFSET $3
        `, ...params);

        return Promise.all(
          results.map(async (paper) => {
            const authorRows = await prisma.paperAuthor.findMany({
              where: { paperId: paper.id },
              include: { author: true },
            });
            return formatPaper({
              ...paper,
              authors: authorRows.map((r: any) => r.author.name),
            });
          })
        );
      };

      // Helper for external scholarly discovery via canonical AdapterRegistry
      const runExternalSearch = async (): Promise<any[]> => {
        try {
          const externalHits = await adapterRegistry.searchAll(query, {
            source,
            yearMin: year_min,
            limit,
            offset,
          });

          return externalHits.map(ext => formatPaper({
            id: ext.id,
            title: ext.title,
            abstract: ext.abstract,
            doi: ext.doi,
            url: ext.url,
            year: ext.year,
            source: ext.source,
            authors: ext.authors,
            similarity: ext.similarity || 0.90,
          }));
        } catch (extErr: any) {
          logger.warn({ err: extErr.message }, 'SearchAPI: External scholarly discovery failed');
          return [];
        }
      };

      let finalResults: any[] = [];

      if (scope === 'library') {
        finalResults = await runLibrarySearch();
      } else if (scope === 'external') {
        finalResults = await runExternalSearch();
      } else {
        // scope === 'all': Run local library query and external discovery concurrently
        const [localRes, externalRes] = await Promise.allSettled([
          runLibrarySearch(),
          runExternalSearch(),
        ]);

        const localPapers = localRes.status === 'fulfilled' ? localRes.value : [];
        const externalPapers = externalRes.status === 'fulfilled' ? externalRes.value : [];

        // Deduplicate external hits against local results using canonical identifiers
        const merged = [...localPapers];
        const existingDois = new Set(localPapers.map((p: any) => ((p.doi || '') as string).toLowerCase()).filter(Boolean));
        const existingTitles = new Set(localPapers.map((p: any) => (p.title || '').toLowerCase().replace(/[^a-z0-9]/g, '')));

        for (const ext of externalPapers) {
          const normTitle = (ext.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
          if (ext.doi && existingDois.has(ext.doi.toLowerCase())) continue;
          if (existingTitles.has(normTitle)) continue;

          merged.push(ext);
        }

        finalResults = merged.slice(0, limit);
      }

      endTimer();

      const responsePayload = {
        query,
        count: finalResults.length,
        results: finalResults,
      };

      // Cache for 1 hour
      await redisClient.set(cacheKey, JSON.stringify(responsePayload), 'EX', 3600);

      // Enqueue fresh background scrape (low priority)
      queueManager.enqueue('arxiv', query, limit, 20).catch(() => {});
      queueManager.enqueue('pubmed', query, limit, 20).catch(() => {});

      return reply.send({ ...responsePayload, warning: "fresh scrape scheduled" });

    } catch (err: any) {
      endTimer();
      logger.error({ err: err.message }, 'SearchAPI: Query failed');
      return reply.status(500).send({ error: 'Internal server error during search.' });
    }
  };

  app.post<{ Body: SearchRequestBody }>('/api/v1/search', searchHandler);
  app.post<{ Body: SearchRequestBody }>('/api/search', searchHandler); // legacy alias

  // Health check
  const { healthRoutes } = require('./health');
  app.register(healthRoutes);

  // Jobs status
  const { jobsRoutes } = require('./jobs');
  app.register(jobsRoutes);

  // Metrics
  const { metricsRoutes } = require('./metrics');
  app.register(metricsRoutes);

  // Export
  const { exportRoutes } = require('./export');
  app.register(exportRoutes);

  // Intelligence routes
  const { intelligenceRoutes } = require('./intelligence');
  app.register(intelligenceRoutes);

  // Research Report generation and retrieval routes
  const { reportRoutes } = require('./reports');
  app.register((instance: any) => reportRoutes(instance, prisma));

  // Research Feedback routes
  const { feedbackRoutes } = require('./feedback');
  app.register((instance: any) => feedbackRoutes(instance, prisma));

  // Start Bull-board Dashboard on port 3001
  startBullBoard().catch(err => logger.error({ err }, 'Failed to start Bull Board'));

  await app.listen({ port, host: '0.0.0.0' });
  logger.info({ port }, `SearchAPI: Listening on port ${port}`);
  return app;
}

// If run directly, start the server
if (require.main === module) {
  startSearchServer().catch((err) => {
    logger.error({ err }, 'SearchAPI: Fatal startup error');
    process.exit(1);
  });
}
