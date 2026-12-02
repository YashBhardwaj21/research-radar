import { FastifyInstance } from 'fastify';
import { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { config } from '../core/config';
import { ExportBodySchema } from '../contracts/export.schema';
import { ErrorResponseSchema } from '../contracts/common.schema';
import { Type } from '@sinclair/typebox';

const pool = new Pool({ connectionString: config.databaseUrl });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

export async function exportRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<TypeBoxTypeProvider>();

  app.post(
    '/api/export',
    {
      schema: {
        body: ExportBodySchema,
        response: {
          200: Type.Any(),
          400: ErrorResponseSchema,
          500: ErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { format, limit = 100 } = request.body;

      try {
        const papers = await prisma.paper.findMany({
          take: limit,
          include: {
            source: true,
            authors: {
              include: { author: true },
            },
          },
          orderBy: { createdAt: 'desc' },
        });

        if (format === 'json') {
          reply.header('Content-Type', 'application/json');
          return reply.send(papers);
        }

        if (format === 'vectors') {
          reply.header('Content-Type', 'application/json');
          reply.header('Content-Disposition', 'attachment; filename="vectors.json"');
          const papersWithVectors = await prisma.$queryRawUnsafe(`
            SELECT id, title, embedding::text as vector FROM "Paper" WHERE embedding IS NOT NULL LIMIT $1
          `, limit);
          return reply.send(papersWithVectors);
        }

        if (format === 'csv') {
          reply.header('Content-Type', 'text/csv');
          reply.header('Content-Disposition', 'attachment; filename="export.csv"');

          const header = ['ID', 'Title', 'DOI', 'Year', 'Source', 'URL', 'Authors'].join(',');
          const rows = papers.map((p: any) => {
            const authors = p.authors.map((a: any) => a.author.name).join('; ');
            const title = `"${p.title.replace(/"/g, '""')}"`;
            return `${p.id},${title},${p.doi || ''},${p.year || ''},${p.source.name},${p.url},"${authors}"`;
          });

          return reply.send([header, ...rows].join('\n'));
        }

        if (format === 'bibtex') {
          reply.header('Content-Type', 'text/plain');
          reply.header('Content-Disposition', 'attachment; filename="export.bib"');

          const entries = papers.map((p: any) => {
            const authorList = p.authors.map((a: any) => a.author.name).join(' and ');
            const citeKey = p.authors[0]?.author.name.split(' ').pop() || 'Unknown';
            const year = p.year || new Date().getFullYear();

            return `@article{${citeKey}${year},
  title={${p.title}},
  author={${authorList}},
  year={${year}},
  url={${p.url}},
  doi={${p.doi || ''}}
}`;
          });

          return reply.send(entries.join('\n\n'));
        }
      } catch (err) {
        fastify.log.error(err, 'Failed to export data');
        return reply.status(500).send({ error: 'Internal server error during export' });
      }
    }
  );
}
