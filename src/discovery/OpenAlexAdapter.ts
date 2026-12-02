import axios from 'axios';
import { ScholarlyAdapter } from './adapters/ScholarlyAdapter';
import { AdapterSearchRequest } from './contracts/SearchRequest';
import { AdapterSearchResult } from './contracts/SearchResult';
import { NormalizedPaper } from './contracts/NormalizedPaper';
import { logger } from '../core/logger';

export class OpenAlexAdapter implements ScholarlyAdapter {
  readonly providerName = 'openalex';
  private readonly baseUrl = 'https://api.openalex.org';
  private readonly userEmail = 'research-radar@local.dev';
  private readonly timeoutMs = 8000;

  async search(request: AdapterSearchRequest): Promise<AdapterSearchResult> {
    const { query, filters, limit } = request;
    const offset = filters.offset || 0;
    const page = Math.floor(offset / limit) + 1;

    let url = `${this.baseUrl}/works?search=${encodeURIComponent(query)}&page=${page}&per-page=${limit}&mailto=${this.userEmail}`;

    if (filters.yearMin) {
      url += `&filter=from_publication_date:${filters.yearMin}-01-01`;
    }

    try {
      const res = await axios.get(url, { timeout: this.timeoutMs });
      const items = res.data?.results || [];
      const totalEstimated = res.data?.meta?.count || 0;

      const papers: NormalizedPaper[] = items.map((w: any) => this.normalizeWork(w));

      return {
        provider: this.providerName,
        papers,
        totalEstimated,
        continuationToken: page * limit < totalEstimated ? String(page + 1) : undefined,
      };
    } catch (err: any) {
      logger.error({ provider: this.providerName, err: err.message }, 'OpenAlexAdapter: Search failed');
      return {
        provider: this.providerName,
        papers: [],
        error: err.message,
      };
    }
  }

  async getPaper(providerId: string): Promise<NormalizedPaper | null> {
    const cleanId = providerId.startsWith('W') ? providerId : `W${providerId}`;
    try {
      const res = await axios.get(`${this.baseUrl}/works/${cleanId}?mailto=${this.userEmail}`, {
        timeout: this.timeoutMs,
      });
      return this.normalizeWork(res.data);
    } catch (err: any) {
      logger.error({ provider: this.providerName, id: providerId, err: err.message }, 'OpenAlexAdapter: Fetch failed');
      return null;
    }
  }

  private normalizeWork(w: any): NormalizedPaper {
    const authors = (w.authorships || [])
      .map((a: any) => a.author?.display_name)
      .filter(Boolean);

    const bestLocation = w.best_oa_location || w.primary_location || {};
    const openalexId = w.id ? w.id.replace('https://openalex.org/', '') : '';
    const doi = w.doi ? w.doi.replace('https://doi.org/', '') : null;

    let abstract: string | null = null;
    if (w.abstract_inverted_index) {
      abstract = this.reconstructAbstract(w.abstract_inverted_index);
    }

    return {
      id: openalexId ? `oa-${openalexId}` : `oa-${Math.random().toString(36).substring(2, 9)}`,
      title: w.title || 'Untitled Work',
      abstract,
      doi,
      url: bestLocation.landing_page_url || w.id || '',
      year: w.publication_year || null,
      source: this.providerName,
      sources: [this.providerName],
      authors: authors.length > 0 ? authors : ['Unknown Author'],
      citationCount: w.cited_by_count || 0,
      openAccess: w.open_access?.is_oa || false,
      pdfUrl: bestLocation.pdf_url || undefined,
      venue: bestLocation.source?.display_name || undefined,
      externalIds: {
        doi: doi || undefined,
        openalex: openalexId || undefined,
      },
    };
  }

  private reconstructAbstract(invertedIndex: Record<string, number[]>): string {
    const wordPositions: Array<{ word: string; pos: number }> = [];
    for (const [word, positions] of Object.entries(invertedIndex)) {
      for (const pos of positions) {
        wordPositions.push({ word, pos });
      }
    }
    wordPositions.sort((a, b) => a.pos - b.pos);
    return wordPositions.map(wp => wp.word).join(' ');
  }
}
