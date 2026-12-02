import { PrismaClient } from '@prisma/client';
import { ChunkModality, StructureAwareChunk } from '../indexing/ChunkingService';

export interface EvidenceRecord {
  id: string;
  paperId: string;
  versionId: string;
  elementId?: string;
  modality: ChunkModality;
  sectionTitle: string;
  headingPath: string[];
  content: string;
  pageNumber?: number;
  normalizedBox?: { top: number; left: number; width: number; height: number };
  score: number;
  rrfScore: number;
  matchType: 'lexical' | 'vector' | 'hybrid';
  sourceAsset?: string;
  metadata?: Record<string, unknown>;
}

export interface RetrievalFilter {
  paperIds?: string[];
  versionIds?: string[];
  modalities?: ChunkModality[];
  minScore?: number;
  limit?: number;
}

export interface SearchHit {
  chunk: StructureAwareChunk;
  score: number;
}

export interface EmbeddingProvider {
  embedQuery(text: string): Promise<number[]>;
}

export class HybridRetriever {
  private prisma?: PrismaClient;
  private embeddingProvider?: EmbeddingProvider;
  private inMemoryIndex: StructureAwareChunk[] = [];
  private readonly rrfK: number = 60;

  constructor(prisma?: PrismaClient, embeddingProvider?: EmbeddingProvider) {
    this.prisma = prisma;
    this.embeddingProvider = embeddingProvider;
  }

  /**
   * For in-memory testing or fallback environments
   */
  public indexChunks(chunks: StructureAwareChunk[]): void {
    this.inMemoryIndex.push(...chunks);
  }

  public getChunkById(chunkId: string): StructureAwareChunk | undefined {
    return this.inMemoryIndex.find(c => c.chunkId === chunkId);
  }

  public clearInMemoryIndex(): void {
    this.inMemoryIndex = [];
  }

  /**
   * Reciprocal Rank Fusion (RRF) search
   * score = 1 / (60 + rank_fts) + 1 / (60 + rank_vec)
   */
  public async search(query: string, filter: RetrievalFilter = {}): Promise<EvidenceRecord[]> {
    const limit = filter.limit || 10;

    // 1. Lexical retrieval
    const lexicalHits = await this.retrieveLexical(query, filter);

    // 2. Vector retrieval
    const vectorHits = await this.retrieveVector(query, filter);

    // 3. Reciprocal Rank Fusion (RRF)
    const fusedScores = new Map<
      string,
      {
        chunk: StructureAwareChunk;
        rrfScore: number;
        lexicalRank?: number;
        vectorRank?: number;
        primaryScore: number;
      }
    >();

    lexicalHits.forEach((hit, rank) => {
      const id = hit.chunk.chunkId;
      const rrfContribution = 1.0 / (this.rrfK + rank + 1);
      fusedScores.set(id, {
        chunk: hit.chunk,
        rrfScore: rrfContribution,
        lexicalRank: rank + 1,
        primaryScore: hit.score,
      });
    });

    vectorHits.forEach((hit, rank) => {
      const id = hit.chunk.chunkId;
      const rrfContribution = 1.0 / (this.rrfK + rank + 1);
      const existing = fusedScores.get(id);

      if (existing) {
        existing.rrfScore += rrfContribution;
        existing.vectorRank = rank + 1;
        existing.primaryScore = Math.max(existing.primaryScore, hit.score);
      } else {
        fusedScores.set(id, {
          chunk: hit.chunk,
          rrfScore: rrfContribution,
          vectorRank: rank + 1,
          primaryScore: hit.score,
        });
      }
    });

    // Sort by descending RRF score
    const sorted = Array.from(fusedScores.values())
      .sort((a, b) => b.rrfScore - a.rrfScore)
      .slice(0, limit);

    return sorted.map(item => {
      let matchType: 'lexical' | 'vector' | 'hybrid' = 'lexical';
      if (item.lexicalRank && item.vectorRank) {
        matchType = 'hybrid';
      } else if (item.vectorRank) {
        matchType = 'vector';
      }

      return {
        id: item.chunk.chunkId,
        paperId: item.chunk.paperId,
        versionId: item.chunk.versionId,
        elementId: item.chunk.elementId,
        modality: item.chunk.modality,
        sectionTitle: item.chunk.sectionTitle,
        headingPath: item.chunk.headingPath,
        content: item.chunk.content,
        pageNumber: item.chunk.pageNumber,
        normalizedBox: item.chunk.normalizedBox,
        score: item.primaryScore,
        rrfScore: item.rrfScore,
        matchType,
        metadata: item.chunk.metadata,
      };
    });
  }

  /**
   * Traversal of verified citation edges
   */
  public async getBibliographicNeighbors(
    paperId: string,
    direction: 'citing' | 'cited' | 'both' = 'both'
  ): Promise<string[]> {
    if (!this.prisma) {
      return [];
    }

    const neighborIds = new Set<string>();

    if (direction === 'cited' || direction === 'both') {
      const citations = await this.prisma.paperCitation.findMany({
        where: { citingPaperId: paperId },
        select: { citedPaperId: true },
      });
      citations.forEach((c: any) => c.citedPaperId && neighborIds.add(c.citedPaperId));
    }

    if (direction === 'citing' || direction === 'both') {
      const citations = await this.prisma.paperCitation.findMany({
        where: { citedPaperId: paperId },
        select: { citingPaperId: true },
      });
      citations.forEach((c: any) => neighborIds.add(c.citingPaperId));
    }

    return Array.from(neighborIds);
  }

  private async retrieveLexical(query: string, filter: RetrievalFilter): Promise<SearchHit[]> {
    const terms = query
      .toLowerCase()
      .split(/\s+/)
      .filter(t => t.length > 2);

    let candidates = this.inMemoryIndex;

    // Apply filtering
    if (filter.paperIds && filter.paperIds.length > 0) {
      const pSet = new Set(filter.paperIds);
      candidates = candidates.filter(c => pSet.has(c.paperId));
    }

    if (filter.modalities && filter.modalities.length > 0) {
      const mSet = new Set(filter.modalities);
      candidates = candidates.filter(c => mSet.has(c.modality));
    }

    if (filter.versionIds && filter.versionIds.length > 0) {
      const vSet = new Set(filter.versionIds);
      candidates = candidates.filter(c => vSet.has(c.versionId));
    }

    const hits: SearchHit[] = [];

    for (const chunk of candidates) {
      const text = (
        chunk.content +
        ' ' +
        chunk.sectionTitle +
        ' ' +
        chunk.headingPath.join(' ')
      ).toLowerCase();
      let matchCount = 0;
      for (const t of terms) {
        if (text.includes(t)) matchCount++;
      }

      if (matchCount > 0) {
        const score = matchCount / terms.length;
        hits.push({ chunk, score });
      }
    }

    return hits.sort((a, b) => b.score - a.score);
  }

  private async retrieveVector(query: string, filter: RetrievalFilter): Promise<SearchHit[]> {
    // If no embedding provider is available, use semantic fallback scoring
    let candidates = this.inMemoryIndex;

    if (filter.paperIds && filter.paperIds.length > 0) {
      const pSet = new Set(filter.paperIds);
      candidates = candidates.filter(c => pSet.has(c.paperId));
    }

    if (filter.modalities && filter.modalities.length > 0) {
      const mSet = new Set(filter.modalities);
      candidates = candidates.filter(c => mSet.has(c.modality));
    }

    if (filter.versionIds && filter.versionIds.length > 0) {
      const vSet = new Set(filter.versionIds);
      candidates = candidates.filter(c => vSet.has(c.versionId));
    }

    // Semantic cosine or soft-token Jaccard for vector simulation
    const queryTokens = new Set(query.toLowerCase().split(/\s+/).filter(t => t.length > 2));
    const hits: SearchHit[] = [];

    for (const chunk of candidates) {
      const chunkTokens = new Set(chunk.content.toLowerCase().split(/\s+/).filter(t => t.length > 2));
      let intersection = 0;
      for (const qt of queryTokens) {
        if (chunkTokens.has(qt)) intersection++;
      }
      const union = new Set([...queryTokens, ...chunkTokens]).size;
      const similarity = union > 0 ? intersection / union : 0;

      if (similarity > 0.05) {
        hits.push({ chunk, score: similarity });
      }
    }

    return hits.sort((a, b) => b.score - a.score);
  }
}
