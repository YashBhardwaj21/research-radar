import { NormalizedPaper } from '../contracts/NormalizedPaper';

export class DeduplicationService {
  /**
   * Generates a canonical fingerprint for matching when standard identifiers are absent.
   */
  public static createFingerprint(paper: NormalizedPaper): string {
    const cleanTitle = (paper.title || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    const firstAuthor = (paper.authors[0] || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    const year = paper.year || 0;
    return `${cleanTitle}:${firstAuthor}:${year}`;
  }

  /**
   * Resolves whether two papers represent the same canonical work using priority hierarchy:
   * 1. DOI
   * 2. PMID
   * 3. arXiv identifier
   * 4. OpenAlex identifier
   * 5. Fingerprint (Title + Author + Year)
   */
  public static areDuplicates(a: NormalizedPaper, b: NormalizedPaper): boolean {
    // 1. DOI
    if (a.doi && b.doi && a.doi.toLowerCase() === b.doi.toLowerCase()) {
      return true;
    }

    // 2. PMID
    const aPmid = a.externalIds?.pmid;
    const bPmid = b.externalIds?.pmid;
    if (aPmid && bPmid && aPmid === bPmid) {
      return true;
    }

    // 3. arXiv identifier
    const aArxiv = a.externalIds?.arxiv;
    const bArxiv = b.externalIds?.arxiv;
    if (aArxiv && bArxiv && aArxiv === bArxiv) {
      return true;
    }

    // 4. OpenAlex identifier
    const aOa = a.externalIds?.openalex;
    const bOa = b.externalIds?.openalex;
    if (aOa && bOa && aOa === bOa) {
      return true;
    }

    // 5. Fingerprint fallback (only if title is non-trivial)
    if (a.title && b.title && a.title.length > 10) {
      const fpA = this.createFingerprint(a);
      const fpB = this.createFingerprint(b);
      if (fpA === fpB) {
        return true;
      }
    }

    return false;
  }

  /**
   * Merges two matching papers, consolidating metadata and preserving full source provenance.
   */
  public static merge(target: NormalizedPaper, incoming: NormalizedPaper): NormalizedPaper {
    const mergedSources = Array.from(
      new Set([...(target.sources || [target.source]), ...(incoming.sources || [incoming.source])])
    );

    return {
      ...target,
      sources: mergedSources,
      abstract: target.abstract || incoming.abstract,
      doi: target.doi || incoming.doi,
      year: target.year || incoming.year,
      citationCount: Math.max(target.citationCount || 0, incoming.citationCount || 0),
      openAccess: Boolean(target.openAccess || incoming.openAccess),
      pdfUrl: target.pdfUrl || incoming.pdfUrl,
      venue: target.venue || incoming.venue,
      externalIds: {
        ...target.externalIds,
        ...incoming.externalIds,
      },
    };
  }
}
