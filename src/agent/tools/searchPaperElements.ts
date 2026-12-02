import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { TrustedPaperAccessContext, PaperAccessDeniedError } from './readTable';

export const SearchPaperElementsSchema = z.object({
  paperId: z.string().min(1),
  type: z.enum(['TABLE', 'FIGURE', 'EQUATION']).optional(),
});

export function createSearchPaperElementsTool(deps: {
  prisma: any;
  principal: TrustedPaperAccessContext;
}) {
  return tool(
    async (input: { paperId: string; type?: 'TABLE' | 'FIGURE' | 'EQUATION' }) => {
      if (deps.principal.canAccessPaper) {
        const allowed = await deps.principal.canAccessPaper(deps.principal.userId, input.paperId);
        if (!allowed) {
          throw new PaperAccessDeniedError(input.paperId);
        }
      }

      const elements = await deps.prisma.paperElement.findMany({
        where: {
          paperVersion: { paperId: input.paperId },
          ...(input.type ? { type: input.type } : {}),
        },
        select: {
          id: true,
          type: true,
          label: true,
          caption: true,
          pageNumber: true,
          xmlId: true,
        },
        take: 25,
      });

      return JSON.stringify({ paperId: input.paperId, elements });
    },
    {
      name: 'searchPaperElements',
      description: 'List persisted tables, figures, or equations for a paper to discover element IDs.',
      schema: SearchPaperElementsSchema,
    }
  );
}
