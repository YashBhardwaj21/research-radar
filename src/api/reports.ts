import { FastifyInstance } from 'fastify';
import { PrismaClient } from '@prisma/client';
import { ResearchOrchestrator } from '../agent/ResearchOrchestrator';
import { AdapterRegistry } from '../discovery/AdapterRegistry';
import { OpenAlexAdapter } from '../discovery/OpenAlexAdapter';
import { ArxivAdapter } from '../discovery/ArxivAdapter';
import { PubMedAdapter } from '../discovery/PubMedAdapter';
import { SemanticScholarAdapter } from '../discovery/SemanticScholarAdapter';
import { AgentTools } from '../agent/tools';
import { HybridRetriever } from '../retrieval/HybridRetriever';
import { StorageService } from '../storage/StorageService';
import { ReportService } from '../reports/ReportService';
import { ExecutionGateway } from '../gateway/ExecutionGateway';
import { DataClassification } from '../gateway/types';

export async function reportRoutes(fastify: FastifyInstance, prisma?: PrismaClient) {
  const registry = new AdapterRegistry();
  registry.register(new OpenAlexAdapter());
  registry.register(new ArxivAdapter());
  registry.register(new PubMedAdapter());
  registry.register(new SemanticScholarAdapter());

  const storage = new StorageService();
  const retriever = new HybridRetriever(prisma);
  const agentTools = new AgentTools(storage, retriever, prisma);
  const reportService = new ReportService(prisma);
  const executionGateway = new ExecutionGateway(prisma);

  const orchestrator = new ResearchOrchestrator({
    adapterRegistry: registry,
    agentTools,
    retriever,
    prisma,
  });

  // POST /api/reports/generate
  fastify.post<{
    Body: {
      objective: string;
      userId?: string;
      workspaceId?: string;
      dataClassification?: DataClassification;
      budget?: { maxPapers?: number; maxCostUSD?: number; tokenBudget?: number };
    };
  }>('/api/reports/generate', async (request, reply) => {
    const {
      objective,
      userId = 'default_user',
      workspaceId = 'default_workspace',
      dataClassification = DataClassification.PUBLIC_SOURCE,
      budget,
    } = request.body || {};

    if (!objective || typeof objective !== 'string' || objective.trim().length === 0) {
      return reply.status(400).send({ error: 'A non-empty "objective" string is required.' });
    }

    try {
      const apiKey = request.headers['x-api-key'] as string | undefined;
      const userContext = await executionGateway.authenticate(apiKey, userId, workspaceId);

      const validatedBudget = executionGateway.validateExecution({
        userContext,
        objective: objective.trim(),
        dataClassification,
        budget,
      });

      const state = await orchestrator.run({
        objective: objective.trim(),
        userId: userContext.userId,
        workspaceId: userContext.workspaceId,
        dataClassification,
        budget: validatedBudget,
      });

      if (!state.finalReport) {
        return reply.status(500).send({ error: 'Report generation failed to produce final output.' });
      }

      const reportId = await reportService.saveReport(userId, state.finalReport);

      const responsePayload = executionGateway.sanitizeUserFacingOutput({
        reportId,
        runId: state.runId,
        status: state.status,
        report: state.finalReport,
      });

      return reply.status(200).send(responsePayload);
    } catch (err: any) {
      fastify.log.error(err, 'Failed to generate research report');
      const statusCode = err.name === 'AuthorizationError' ? 401 : err.name === 'BudgetExceededError' ? 400 : 500;
      return reply.status(statusCode).send({ error: err.message || 'Internal server error generating report.' });
    }
  });

  // GET /api/reports/:id
  fastify.get<{ Params: { id: string } }>('/api/reports/:id', async (request, reply) => {
    if (!prisma) {
      return reply.status(501).send({ error: 'Database client not connected.' });
    }

    try {
      const report = await prisma.report.findUnique({
        where: { id: request.params.id },
        include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
      });

      if (!report) {
        return reply.status(404).send({ error: `Report ${request.params.id} not found.` });
      }

      const latestVersion = report.versions[0];
      return reply.send({
        id: report.id,
        topic: report.topic,
        status: report.status,
        version: latestVersion?.versionNumber,
        data: latestVersion?.metadata,
      });
    } catch (err: any) {
      fastify.log.error(err, 'Failed to fetch report');
      return reply.status(500).send({ error: 'Internal server error fetching report.' });
    }
  });

  // GET /api/reports/:id/export
  fastify.get<{ Params: { id: string }; Querystring: { format?: 'markdown' | 'json' } }>(
    '/api/reports/:id/export',
    async (request, reply) => {
      const format = request.query.format || 'markdown';

      if (!prisma) {
        return reply.status(501).send({ error: 'Database client not connected.' });
      }

      try {
        const report = await prisma.report.findUnique({
          where: { id: request.params.id },
          include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
        });

        if (!report || !report.versions[0]?.metadata) {
          return reply.status(404).send({ error: `Report or metadata not found for ${request.params.id}.` });
        }

        const reportData = report.versions[0].metadata as any;

        if (format === 'json') {
          reply.header('Content-Type', 'application/json');
          reply.header('Content-Disposition', `attachment; filename="report_${request.params.id}.json"`);
          return reply.send(reportData);
        }

        const markdown = reportService.exportToMarkdown(reportData);
        reply.header('Content-Type', 'text/markdown; charset=utf-8');
        reply.header('Content-Disposition', `attachment; filename="report_${request.params.id}.md"`);
        return reply.send(markdown);
      } catch (err: any) {
        fastify.log.error(err, 'Failed to export report');
        return reply.status(500).send({ error: 'Internal server error exporting report.' });
      }
    }
  );
}
