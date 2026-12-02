import axios from 'axios';
import { ScholarlyAdapter } from './adapters/ScholarlyAdapter';
import { AdapterSearchRequest } from './contracts/SearchRequest';
import { AdapterSearchResult } from './contracts/SearchResult';
import { NormalizedPaper } from './contracts/NormalizedPaper';
import { logger } from '../core/logger';

export class PubMedAdapter implements ScholarlyAdapter {
  readonly providerName = 'pubmed';
  private readonly baseUrl = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';
  private readonly toolName = 'research_radar';
  private readonly email = 'research-radar@local.dev';
  private readonly timeoutMs = 8000;

  async search(request: AdapterSearchRequest): Promise<AdapterSearchResult> {
    const { query, filters, limit } = request;
    const offset = filters.offset || 0;

    try {
      // 1. esearch for PMIDs
      let searchUrl = `${this.baseUrl}/esearch.fcgi?db=pubmed&term=${encodeURIComponent(query)}&retstart=${offset}&retmax=${limit}&retmode=json&tool=${this.toolName}&email=${this.email}`;
      if (filters.yearMin) {
        searchUrl += `&mindate=${filters.yearMin}&maxdate=${new Date().getFullYear()}&datetype=pdat`;
      }

      const searchRes = await axios.get(searchUrl, { timeout: this.timeoutMs });
      const idList: string[] = searchRes.data?.esearchresult?.idlist || [];
      const totalEstimated = parseInt(searchRes.data?.esearchresult?.count || '0', 10);

      if (idList.length === 0) {
        return {
          provider: this.providerName,
          papers: [],
          totalEstimated: 0,
        };
      }

      // 2. esummary for metadata
      const summaryUrl = `${this.baseUrl}/esummary.fcgi?db=pubmed&id=${idList.join(',')}&retmode=json&tool=${this.toolName}&email=${this.email}`;
      const summaryRes = await axios.get(summaryUrl, { timeout: this.timeoutMs });
      const resultObj = summaryRes.data?.result || {};

      const papers: NormalizedPaper[] = [];
      for (const pmid of idList) {
        const item = resultObj[pmid];
        if (!item || !item.title) continue;

        const authors = (item.authors || []).map((a: any) => a.name).filter(Boolean);
        const doiArticleId = (item.articleids || []).find((aid: any) => aid.idtype === 'doi');
        const pmcArticleId = (item.articleids || []).find((aid: any) => aid.idtype === 'pmc');

        const year = item.pubdate ? parseInt(item.pubdate.substring(0, 4), 10) || null : null;
        const doi = doiArticleId ? doiArticleId.value : null;
        const pmcid = pmcArticleId ? pmcArticleId.value : undefined;

        papers.push({
          id: `pmid-${pmid}`,
          title: item.title.replace(/<[^>]*>?/gm, '').replace(/\.$/, '').trim(),
          abstract: null,
          doi,
          url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
          year,
          source: this.providerName,
          sources: [this.providerName],
          authors: authors.length > 0 ? authors : ['Unknown Author'],
          venue: item.source || undefined,
          openAccess: Boolean(pmcid),
          hasContent: Boolean(pmcid),
          pdfUrl: pmcid ? `https://www.ncbi.nlm.nih.gov/pmc/articles/${pmcid}/pdf/` : undefined,
          externalIds: {
            doi: doi || undefined,
            pmid,
            pmcid,
          },
        });
      }

      return {
        provider: this.providerName,
        papers,
        totalEstimated,
        continuationToken: offset + limit < totalEstimated ? String(offset + limit) : undefined,
      };
    } catch (err: any) {
      logger.error({ provider: this.providerName, err: err.message }, 'PubMedAdapter: Search failed');
      return {
        provider: this.providerName,
        papers: [],
        error: err.message,
      };
    }
  }

  async getPaper(providerId: string): Promise<NormalizedPaper | null> {
    const pmid = providerId.replace('pmid-', '');
    try {
      const summaryUrl = `${this.baseUrl}/esummary.fcgi?db=pubmed&id=${pmid}&retmode=json&tool=${this.toolName}&email=${this.email}`;
      const res = await axios.get(summaryUrl, { timeout: this.timeoutMs });
      const item = res.data?.result?.[pmid];
      if (!item) return null;

      const authors = (item.authors || []).map((a: any) => a.name).filter(Boolean);
      const doiArticleId = (item.articleids || []).find((aid: any) => aid.idtype === 'doi');
      const year = item.pubdate ? parseInt(item.pubdate.substring(0, 4), 10) || null : null;

      return {
        id: `pmid-${pmid}`,
        title: item.title.replace(/<[^>]*>?/gm, '').replace(/\.$/, '').trim(),
        abstract: null,
        doi: doiArticleId ? doiArticleId.value : null,
        url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
        year,
        source: this.providerName,
        sources: [this.providerName],
        authors: authors.length > 0 ? authors : ['Unknown Author'],
        venue: item.source || undefined,
        externalIds: {
          doi: doiArticleId ? doiArticleId.value : undefined,
          pmid,
        },
      };
    } catch (err: any) {
      logger.error({ provider: this.providerName, id: providerId, err: err.message }, 'PubMedAdapter: Fetch failed');
      return null;
    }
  }
}
