import { NormalizedPaper } from '../contracts/NormalizedPaper';
import { AdapterSearchResult } from '../contracts/SearchResult';
import { DeduplicationService } from './DeduplicationService';

export class ResultFusionService {
  private readonly k: number;

  constructor(smoothingConstant = 60) {
    this.k = smoothingConstant;
  }

  /**
   * Reciprocal Rank Fusion (RRF) combines rankings from multiple retrieval systems.
   * RRF(d) = sum_{s in S} (w_s / (k + rank_s(d)))
   *
   * 1. Collects ranked results from each provider.
   * 2. Resolves duplicates using the canonical identifier hierarchy.
   * 3. Merges metadata and preserves provenance across all discovering sources.
   * 4. Calculates RRF score for each unique paper.
   * 5. Returns papers sorted by descending fused score.
   */
  public fuse(
    providerResults: AdapterSearchResult[],
    weights: Record<string, number> = {}
  ): NormalizedPaper[] {
    const paperScores = new Map<string, { paper: NormalizedPaper; score: number }>();
    const deduplicatedList: NormalizedPaper[] = [];

    for (const result of providerResults) {
      const providerWeight = weights[result.provider] || 1.0;

      result.papers.forEach((paper, index) => {
        const rank = index + 1; // 1-based rank
        const rrfContribution = providerWeight / (this.k + rank);

        // Find existing paper in deduplicated list
        const existingIndex = deduplicatedList.findIndex(existing =>
          DeduplicationService.areDuplicates(existing, paper)
        );

        if (existingIndex !== -1) {
          // Merge metadata & provenance
          const existing = deduplicatedList[existingIndex];
          const merged = DeduplicationService.merge(existing, paper);
          deduplicatedList[existingIndex] = merged;

          const current = paperScores.get(existing.id);
          if (current) {
            current.score += rrfContribution;
            current.paper = merged;
          }
        } else {
          // New unique paper
          const normalized: NormalizedPaper = {
            ...paper,
            sources: paper.sources && paper.sources.length > 0 ? paper.sources : [paper.source],
          };
          deduplicatedList.push(normalized);
          paperScores.set(normalized.id, { paper: normalized, score: rrfContribution });
        }
      });
    }

    // Sort by RRF score descending
    const ranked = Array.from(paperScores.values())
      .sort((a, b) => b.score - a.score)
      .map(({ paper, score }) => ({
        ...paper,
        rrfScore: parseFloat(score.toFixed(6)),
        similarity: parseFloat(score.toFixed(4)),
      }));

    return ranked;
  }
}
