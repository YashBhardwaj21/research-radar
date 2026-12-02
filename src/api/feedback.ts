import { FastifyInstance } from 'fastify';
import { PrismaClient } from '@prisma/client';

export async function feedbackRoutes(fastify: FastifyInstance, prisma?: PrismaClient) {
  // POST /api/feedback/report - Report-level evaluation feedback
  fastify.post<{
    Body: {
      userId?: string;
      runId?: string;
      rating: 'HELPFUL' | 'PARTIALLY_HELPFUL' | 'NOT_USEFUL';
      notes?: string;
    };
  }>('/api/feedback/report', async (request, reply) => {
    const { userId = 'default_user', runId, rating, notes } = request.body || {};

    if (!rating || !['HELPFUL', 'PARTIALLY_HELPFUL', 'NOT_USEFUL'].includes(rating)) {
      return reply.status(400).send({ error: 'Valid rating (HELPFUL, PARTIALLY_HELPFUL, NOT_USEFUL) is required.' });
    }

    if (!prisma) {
      return reply.status(200).send({ status: 'mock_recorded', feedbackId: 'mock_fb_rep' });
    }

    try {
      const fb = await prisma.researchFeedback.create({
        data: {
          userId,
          runId,
          feedbackLevel: 'REPORT',
          rating,
          notes,
        },
      });

      return reply.status(201).send({ status: 'recorded', feedbackId: fb.id });
    } catch (err: any) {
      fastify.log.error(err, 'Failed to save report feedback');
      return reply.status(500).send({ error: 'Internal server error recording feedback.' });
    }
  });

  // POST /api/feedback/claim - Claim-level granular citation/statement feedback
  fastify.post<{
    Body: {
      userId?: string;
      runId?: string;
      claimId: string;
      feedbackType:
        | 'INCORRECT_STATEMENT'
        | 'UNSUPPORTED_CITATION'
        | 'MISSING_PAPER'
        | 'WRONG_VERSION'
        | 'INCORRECT_FIGURE_TABLE_INTERPRETATION'
        | 'OTHER';
      notes?: string;
    };
  }>('/api/feedback/claim', async (request, reply) => {
    const { userId = 'default_user', runId, claimId, feedbackType, notes } = request.body || {};

    if (!claimId) {
      return reply.status(400).send({ error: 'Field "claimId" is required.' });
    }

    if (
      !feedbackType ||
      ![
        'INCORRECT_STATEMENT',
        'UNSUPPORTED_CITATION',
        'MISSING_PAPER',
        'WRONG_VERSION',
        'INCORRECT_FIGURE_TABLE_INTERPRETATION',
        'OTHER',
      ].includes(feedbackType)
    ) {
      return reply.status(400).send({ error: 'Invalid feedbackType provided.' });
    }

    if (!prisma) {
      return reply.status(200).send({ status: 'mock_recorded', feedbackId: 'mock_fb_clm' });
    }

    try {
      const fb = await prisma.researchFeedback.create({
        data: {
          userId,
          runId,
          claimId,
          feedbackLevel: 'CLAIM',
          feedbackType,
          notes,
        },
      });

      return reply.status(201).send({ status: 'recorded', feedbackId: fb.id });
    } catch (err: any) {
      fastify.log.error(err, 'Failed to save claim feedback');
      return reply.status(500).send({ error: 'Internal server error recording claim feedback.' });
    }
  });
}
