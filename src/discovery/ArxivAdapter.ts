import axios from 'axios';
import { ScholarlyAdapter } from './adapters/ScholarlyAdapter';
import { AdapterSearchRequest } from './contracts/SearchRequest';
import { AdapterSearchResult } from './contracts/SearchResult';
import { NormalizedPaper } from './contracts/NormalizedPaper';
import { logger } from '../core/logger';

export class ArxivAdapter implements ScholarlyAdapter {
  readonly providerName = 'arxiv';
  private readonly baseUrl = 'https://export.arxiv.org/api/query';
  private readonly timeoutMs = 8000;

  async search(request: AdapterSearchRequest): Promise<AdapterSearchResult> {
    const { query, filters, limit } = request;
    const offset = filters.offset || 0;

    // Structure query terms using arXiv field syntax (all:term1+AND+all:term2)
    const terms = query.trim().split(/\s+/).filter(w => w.length > 0);
    const formattedQuery = terms.map(t => `all:${encodeURIComponent(t)}`).join('+AND+');
    const url = `${this.baseUrl}?search_query=${formattedQuery}&start=${offset}&max_results=${limit}`;

    try {
      const res = await axios.get(url, { timeout: this.timeoutMs, responseType: 'text' });
      const papers = this.parseAtomFeed(res.data);

      return {
        provider: this.providerName,
        papers,
        continuationToken: String(offset + limit),
      };
    } catch (err: any) {
      logger.error({ provider: this.providerName, err: err.message }, 'ArxivAdapter: Search failed');
      return {
        provider: this.providerName,
        papers: [],
        error: err.message,
      };
    }
  }

  async getPaper(providerId: string): Promise<NormalizedPaper | null> {
    const cleanId = providerId.replace('http://arxiv.org/abs/', '').replace('https://arxiv.org/abs/', '');
    const url = `${this.baseUrl}?id_list=${encodeURIComponent(cleanId)}`;

    try {
      const res = await axios.get(url, { timeout: this.timeoutMs, responseType: 'text' });
      const results = this.parseAtomFeed(res.data);
      return results.length > 0 ? results[0] : null;
    } catch (err: any) {
      logger.error({ provider: this.providerName, id: providerId, err: err.message }, 'ArxivAdapter: Fetch failed');
      return null;
    }
  }

  private parseAtomFeed(xml: string): NormalizedPaper[] {
    const entries: NormalizedPaper[] = [];
    const entryRegex = /<entry>([\s\S]*?)<\/entry>/g;
    let match;

    while ((match = entryRegex.exec(xml)) !== null) {
      const entryXml = match[1];

      const titleMatch = /<title>([\s\S]*?)<\/title>/i.exec(entryXml);
      const summaryMatch = /<summary>([\s\S]*?)<\/summary>/i.exec(entryXml);
      const idMatch = /<id>([\s\S]*?)<\/id>/i.exec(entryXml);
      const publishedMatch = /<published>([\s\S]*?)<\/published>/i.exec(entryXml);
      const doiMatch = /<arxiv:doi[^>]*>([\s\S]*?)<\/arxiv:doi>/i.exec(entryXml);

      const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : 'Untitled arXiv Paper';
      const abstract = summaryMatch ? summaryMatch[1].replace(/\s+/g, ' ').trim() : null;
      const rawId = idMatch ? idMatch[1].trim() : '';
      const arxivId = rawId.replace('http://arxiv.org/abs/', '').replace('https://arxiv.org/abs/', '');
      const year = publishedMatch ? new Date(publishedMatch[1]).getFullYear() : null;
      const doi = doiMatch ? doiMatch[1].trim() : null;

      const authors: string[] = [];
      const authorRegex = /<author>[\s\S]*?<name>([\s\S]*?)<\/name>[\s\S]*?<\/author>/gi;
      let aMatch;
      while ((aMatch = authorRegex.exec(entryXml)) !== null) {
        authors.push(aMatch[1].trim());
      }

      entries.push({
        id: arxivId ? `arxiv-${arxivId}` : `arxiv-${Math.random().toString(36).substring(2, 9)}`,
        title,
        abstract,
        doi,
        url: rawId || `https://arxiv.org/abs/${arxivId}`,
        year,
        source: this.providerName,
        sources: [this.providerName],
        authors: authors.length > 0 ? authors : ['Unknown Author'],
        openAccess: true,
        pdfUrl: arxivId ? `https://arxiv.org/pdf/${arxivId}.pdf` : undefined,
        externalIds: {
          doi: doi || undefined,
          arxiv: arxivId || undefined,
        },
      });
    }

    return entries;
  }
}
