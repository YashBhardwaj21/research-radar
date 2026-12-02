import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { config } from '../core/config';
import { logger } from '../core/logger';
import { CitationNode, CitationDirection } from '../contracts/citation.schema';
import { CitationNetwork, CitationEdge } from '../contracts/network.schema';

const pool = new Pool({ connectionString: config.databaseUrl });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

export class PaperNotFoundError extends Error {
  constructor(paperId: string) {
    super(`Paper ${paperId} not found`);
    this.name = 'PaperNotFoundError';
  }
}

/**
 * CitationGraphService builds relationship networks from the local database.
 *
 * It strictly distinguishes:
 *   1. 'cites': Genuine bibliographic citations with explicit direction (source = citing, target = cited)
 *   2. 'co-author': Shared authorship (undirected)
 *   3. 'similar-topic': Vector similarity in pgvector space (undirected)
 */
export class CitationGraphService {
  private readonly maxNodes = 50;
  private readonly maxEdges = 100;

  /**
   * Get bibliographic citations for a given paper in a specified direction.
   * - 'cited_by': Returns papers that cite the target paper.
   * - 'references': Returns papers that the target paper cites.
   */
  async getCitations(
    paperId: string,
    direction: CitationDirection = 'cited_by'
  ): Promise<CitationNode[]> {
    const paper = await prisma.paper.findUnique({
      where: { id: paperId },
      select: { id: true },
    });

    if (!paper) {
      throw new PaperNotFoundError(paperId);
    }

    if (direction === 'cited_by') {
      const records = await prisma.paperCitation.findMany({
        where: { citedPaperId: paperId },
        include: {
          citingPaper: {
            include: { source: true },
          },
        },
      });

      return records.map((c: any) => ({
        id: c.citingPaper.id,
        title: c.citingPaper.title,
        doi: c.citingPaper.doi,
        year: c.citingPaper.year,
        source: c.citingPaper.source?.name || 'unknown',
      }));
    } else {
      const records = await prisma.paperCitation.findMany({
        where: { citingPaperId: paperId },
        include: {
          citedPaper: {
            include: { source: true },
          },
        },
      });

      return records.map((c: any) => ({
        id: c.citedPaper.id,
        title: c.citedPaper.title,
        doi: c.citedPaper.doi,
        year: c.citedPaper.year,
        source: c.citedPaper.source?.name || 'unknown',
      }));
    }
  }

  /**
   * Get papers that share at least one author with the given paper.
   */
  async getCoAuthors(paperId: string): Promise<CitationNode[]> {
    const paperAuthors = await prisma.paperAuthor.findMany({
      where: { paperId },
      select: { authorId: true },
    });

    if (paperAuthors.length === 0) {
      return [];
    }

    const authorIds = paperAuthors.map((pa: any) => pa.authorId);

    const relatedPaperAuthors = await prisma.paperAuthor.findMany({
      where: {
        authorId: { in: authorIds },
        paperId: { not: paperId },
      },
      include: {
        paper: {
          include: { source: true },
        },
      },
      distinct: ['paperId'],
    });

    return relatedPaperAuthors.map((pa: any) => ({
      id: pa.paper.id,
      title: pa.paper.title,
      doi: pa.paper.doi,
      year: pa.paper.year,
      source: pa.paper.source?.name || 'unknown',
    }));
  }

  /**
   * Build a bounded network graph around a paper.
   * Combines genuine citations, co-authorship, and vector-similarity edges
   * with strict node, edge, and depth limits.
   */
  async getNetwork(paperId: string, requestedDepth = 1): Promise<CitationNetwork> {
    const depth = Math.max(1, Math.min(requestedDepth, 2));
    const nodes: Map<string, CitationNode> = new Map();
    const edges: Map<string, CitationEdge> = new Map();
    const visited = new Set<string>();
    let truncated = false;

    const seedPaper = await prisma.paper.findUnique({
      where: { id: paperId },
      include: { source: true },
    });

    if (!seedPaper) {
      throw new PaperNotFoundError(paperId);
    }

    nodes.set(seedPaper.id, {
      id: seedPaper.id,
      title: seedPaper.title,
      doi: seedPaper.doi,
      year: seedPaper.year,
      source: seedPaper.source?.name || 'unknown',
    });

    let frontier = [paperId];

    for (let d = 0; d < depth; d++) {
      if (truncated) break;
      const nextFrontier: string[] = [];

      for (const currentId of frontier) {
        if (visited.has(currentId)) continue;
        visited.add(currentId);

        // 1. True bibliographic citations (References: currentId -> cited)
        try {
          const references = await this.getCitations(currentId, 'references');
          for (const cited of references) {
            if (nodes.size >= this.maxNodes || edges.size >= this.maxEdges) {
              truncated = true;
              break;
            }
            if (!nodes.has(cited.id)) {
              nodes.set(cited.id, cited);
              nextFrontier.push(cited.id);
            }
            const edgeKey = `cites:${currentId}->${cited.id}`;
            if (!edges.has(edgeKey)) {
              edges.set(edgeKey, {
                id: edgeKey,
                source: currentId,
                target: cited.id,
                relationship: 'cites',
                directed: true,
              });
            }
          }
        } catch (err: any) {
          logger.warn({ currentId, err: err.message }, 'CitationGraph: References query failed');
        }

        // 2. True bibliographic citations (Cited By: citing -> currentId)
        try {
          const citedBy = await this.getCitations(currentId, 'cited_by');
          for (const citing of citedBy) {
            if (nodes.size >= this.maxNodes || edges.size >= this.maxEdges) {
              truncated = true;
              break;
            }
            if (!nodes.has(citing.id)) {
              nodes.set(citing.id, citing);
              nextFrontier.push(citing.id);
            }
            const edgeKey = `cites:${citing.id}->${currentId}`;
            if (!edges.has(edgeKey)) {
              edges.set(edgeKey, {
                id: edgeKey,
                source: citing.id,
                target: currentId,
                relationship: 'cites',
                directed: true,
              });
            }
          }
        } catch (err: any) {
          logger.warn({ currentId, err: err.message }, 'CitationGraph: Cited-by query failed');
        }

        // 3. Co-authorship edges (undirected)
        try {
          const coAuthors = await this.getCoAuthors(currentId);
          for (const coAuth of coAuthors) {
            if (nodes.size >= this.maxNodes || edges.size >= this.maxEdges) {
              truncated = true;
              break;
            }
            if (!nodes.has(coAuth.id)) {
              nodes.set(coAuth.id, coAuth);
              nextFrontier.push(coAuth.id);
            }
            const [u, v] = [currentId, coAuth.id].sort();
            const edgeKey = `co-author:${u}<->${v}`;
            if (!edges.has(edgeKey)) {
              edges.set(edgeKey, {
                id: edgeKey,
                source: currentId,
                target: coAuth.id,
                relationship: 'co-author',
                directed: false,
              });
            }
          }
        } catch (err: any) {
          logger.warn({ currentId, err: err.message }, 'CitationGraph: Co-authors query failed');
        }

        // 4. Vector similarity edges (undirected, top 5 most similar)
        try {
          const similarPapers: Array<{
            id: string;
            title: string;
            doi: string | null;
            year: number | null;
            source_name: string;
          }> = await prisma.$queryRawUnsafe(`
            SELECT p."id", p."title", p."doi", p."year", s."name" AS source_name
            FROM "Paper" p
            JOIN "Source" s ON p."sourceId" = s."id"
            JOIN "Paper" seed ON seed."id" = $1
            WHERE p."id" != $1
              AND p."embeddingStatus" = 'GENERATED'
              AND seed."embeddingStatus" = 'GENERATED'
            ORDER BY p."embedding" <=> seed."embedding"
            LIMIT 5
          `, currentId);

          for (const sim of similarPapers) {
            if (nodes.size >= this.maxNodes || edges.size >= this.maxEdges) {
              truncated = true;
              break;
            }
            const simNode: CitationNode = {
              id: sim.id,
              title: sim.title,
              doi: sim.doi,
              year: sim.year,
              source: sim.source_name,
            };
            if (!nodes.has(sim.id)) {
              nodes.set(sim.id, simNode);
              nextFrontier.push(sim.id);
            }
            const [u, v] = [currentId, sim.id].sort();
            const edgeKey = `similar-topic:${u}<->${v}`;
            if (!edges.has(edgeKey)) {
              edges.set(edgeKey, {
                id: edgeKey,
                source: currentId,
                target: sim.id,
                relationship: 'similar-topic',
                directed: false,
              });
            }
          }
        } catch (err: any) {
          logger.warn({ paperId: currentId, err: err.message }, 'CitationGraph: Vector similarity lookup skipped');
        }

        if (nodes.size >= this.maxNodes || edges.size >= this.maxEdges) {
          truncated = true;
          break;
        }
      }

      frontier = nextFrontier;
    }

    logger.info(
      { paperId, nodes: nodes.size, edges: edges.size, depth, truncated },
      'CitationGraph: Network built successfully'
    );

    return {
      rootPaperId: paperId,
      nodes: Array.from(nodes.values()),
      edges: Array.from(edges.values()),
      truncated,
    };
  }
}
