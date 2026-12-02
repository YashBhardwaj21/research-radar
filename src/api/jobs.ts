import { FastifyInstance } from 'fastify';
import { ManagedQueueName, QueueManager } from '../queue/QueueManager';

const queueManager = new QueueManager();

export async function jobsRoutes(fastify: FastifyInstance) {
  fastify.get('/api/jobs', async (_request, reply) => {
    try {
      const snapshot = await queueManager.getMetrics();
      return reply.status(200).send({
        active: snapshot.active,
        waiting: snapshot.waiting,
        failed: snapshot.failed,
        retries: snapshot.delayed,
        completed: snapshot.completed,
      });
    } catch (error: any) {
      fastify.log.error(error, 'Failed to fetch queue jobs status');
      return reply.status(500).send({ error: 'Failed to fetch queue status' });
    }
  });

  fastify.post('/api/jobs', async (request, reply) => {
    const { source, query, maxResults, refresh, refreshRequestId } = (request.body || {}) as any;

    if (!source || !query) {
      return reply.status(400).send({ error: 'Missing source or query' });
    }

    const jobId = await queueManager.enqueue(
      source,
      query,
      maxResults ?? 10,
      10,
      refresh === true,
      { refreshRequestId }
    );
    return reply.status(202).send({ jobId });
  });

  fastify.post('/api/admin/replay-failed', async (request, reply) => {
    try {
      const body = (request.body || {}) as {
        queue?: ManagedQueueName;
        jobIds?: string[];
        dryRun?: boolean;
        force?: boolean;
        reason?: string;
        limit?: number;
      };

      const allowedQueues: ManagedQueueName[] = ['scrape', 'paper-ingestion', 'extraction', 'embedding'];
      if (body.queue && !allowedQueues.includes(body.queue)) {
        return reply.status(400).send({ error: `Invalid queue "${body.queue}"` });
      }

      const dryRun = body.dryRun !== undefined ? body.dryRun : !body.jobIds?.length;
      if (!dryRun && (!body.reason || !body.reason.trim())) {
        return reply.status(400).send({
          error: 'A non-empty "reason" is required when executing a live failed-job replay.',
        });
      }

      const result = await queueManager.replayFailedJobs({
        queue: body.queue || 'scrape',
        jobIds: body.jobIds,
        dryRun,
        force: body.force === true,
        reason: body.reason,
        limit: body.limit,
        requestedBy: (request.headers['x-operator-id'] as string) || 'api-key-admin',
      });

      return reply.status(200).send({ status: 'ok', ...result });
    } catch (error: any) {
      fastify.log.error(error, 'Failed to replay failed jobs');
      return reply.status(500).send({ error: 'Failed to replay failed jobs' });
    }
  });
}
