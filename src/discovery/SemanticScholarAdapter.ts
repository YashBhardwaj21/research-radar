import axios from 'axios';
import { ScholarlyAdapter } from './adapters/ScholarlyAdapter';
import { AdapterSearchRequest } from './contracts/SearchRequest';
import { AdapterSearchResult } from './contracts/SearchResult';
import { NormalizedPaper } from './contracts/NormalizedPaper';
import { logger } from '../core/logger';

export class SemanticScholarAdapter implements ScholarlyAdapter {
  readonly providerName = 'semanticscholar';
  private readonly baseUrl = 'https://api.semanticscholar.org/graph/v1';
  private readonly timeoutMs = 8000;

  async search(request: AdapterSearchRequest): Promise<AdapterSearchResult> {
    const { query, filters, limit } = request;
    const offset = filters.offset || 0;
    const fields = 'paperId,title,abstract,year,authors,citationCount,isOpenAccess,openAccessPdf,externalIds,venue';

    const url = `${this.baseUrl}/paper/search?query=${encodeURIComponent(query)}&offset=${offset}&limit=${limit}&fields=${fields}`;

    try {
      const res = await axios.get(url, { timeout: this.timeoutMs });
      const items = res.data?.data || [];
      const totalEstimated = res.data?.total || 0;

      const papers: NormalizedPaper[] = items.map((p: any) => this.normalizePaper(p));

      return {
        provider: this.providerName,
        papers,
        totalEstimated,
        continuationToken: offset + limit < totalEstimated ? String(offset + limit) : undefined,
      };
    } catch (err: any) {
      logger.warn({ provider: this.providerName, err: err.message }, 'SemanticScholarAdapter: Search failed');
      return {
        provider: this.providerName,
        papers: [],
        error: err.message,
      };
    }
  }

  async getPaper(providerId: string): Promise<NormalizedPaper | null> {
    const fields = 'paperId,title,abstract,year,authors,citationCount,isOpenAccess,openAccessPdf,externalIds,venue';
    const url = `${this.baseUrl}/paper/${encodeURIComponent(providerId)}?fields=${fields}`;

    try {
      const res = await axios.get(url, { timeout: this.timeoutMs });
      return this.normalizePaper(res.data);
    } catch (err: any) {
      logger.warn({ provider: this.providerName, id: providerId, err: err.message }, 'SemanticScholarAdapter: Fetch failed');
      return null;
    }
  }

  private normalizePaper(p: any): NormalizedPaper {
    const authors = (p.authors || []).map((a: any) => a.name).filter(Boolean);
    const doi = p.externalIds?.DOI || null;
    const arxivId = p.externalIds?.ArXiv || null;

    return {
      id: `s2-${p.paperId}`,
      title: p.title || 'Untitled Work',
      abstract: p.abstract || null,
      doi,
      url: `https://www.semanticscholar.org/paper/${p.paperId}`,
      year: p.year || null,
      source: this.providerName,
      sources: [this.providerName],
      authors: authors.length > 0 ? authors : ['Unknown Author'],
      citationCount: p.citationCount || 0,
      openAccess: p.isOpenAccess || false,
      pdfUrl: p.openAccessPdf?.url || undefined,
      venue: p.venue || undefined,
      externalIds: {
        doi: doi || undefined,
        arxiv: arxivId || undefined,
        semanticscholar: p.paperId,
      },
    };
  }
}
