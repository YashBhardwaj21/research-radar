import { ScholarlyAdapter } from './adapters/ScholarlyAdapter';
import { OpenAlexAdapter } from './OpenAlexAdapter';
import { ArxivAdapter } from './ArxivAdapter';
import { PubMedAdapter } from './PubMedAdapter';
import { SemanticScholarAdapter } from './SemanticScholarAdapter';
import { NormalizedPaper } from './contracts/NormalizedPaper';
import { SearchFilters, AdapterSearchRequest } from './contracts/SearchRequest';
import { AdapterSearchResult } from './contracts/SearchResult';
import { ResultFusionService } from './ranking/ResultFusionService';
import { ProviderCircuitBreaker } from './resilience/ProviderCircuitBreaker';
import { logger } from '../core/logger';

export class AdapterRegistry {
  private adapters: Map<string, ScholarlyAdapter> = new Map();
  private fusionService: ResultFusionService;
  private circuitBreaker: ProviderCircuitBreaker;

  constructor() {
    this.fusionService = new ResultFusionService(60);
    this.circuitBreaker = new ProviderCircuitBreaker({
      failureThreshold: 3,
      cooldownPeriodMs: 30000,
    });

    this.register(new OpenAlexAdapter());
    this.register(new ArxivAdapter());
    this.register(new PubMedAdapter());
    this.register(new SemanticScholarAdapter());
  }

  public register(adapter: ScholarlyAdapter): void {
    this.adapters.set(adapter.providerName.toLowerCase(), adapter);
  }

  public getAdapter(name: string): ScholarlyAdapter | undefined {
    return this.adapters.get(name.toLowerCase());
  }

  public getAllAdapters(): ScholarlyAdapter[] {
    return Array.from(this.adapters.values());
  }

  /**
   * Unified multi-source search across registered adapters.
   * Runs queries concurrently with per-provider circuit breaking and partial failure resilience.
   * Combines and ranks results using Reciprocal Rank Fusion (RRF).
   */
  public async searchAll(
    query: string,
    filters: SearchFilters = {}
  ): Promise<NormalizedPaper[]> {
    const targetAdapters = filters.source && filters.source !== 'all'
      ? [this.getAdapter(filters.source)].filter(Boolean) as ScholarlyAdapter[]
      : this.getAllAdapters();

    if (targetAdapters.length === 0) {
      logger.warn({ source: filters.source }, 'AdapterRegistry: No matching adapters found');
      return [];
    }

    const perAdapterLimit = filters.limit || 15;
    const request: AdapterSearchRequest = {
      query,
      filters,
      limit: perAdapterLimit,
    };

    const promises = targetAdapters.map(async adapter => {
      const provider = adapter.providerName;

      if (!this.circuitBreaker.isAvailable(provider)) {
        logger.warn({ provider }, 'AdapterRegistry: Circuit breaker OPEN, skipping provider');
        return {
          provider,
          papers: [],
          error: 'Circuit breaker open',
        } as AdapterSearchResult;
      }

      try {
        const result = await adapter.search(request);
        if (result.error) {
          this.circuitBreaker.recordFailure(provider, result.error);
        } else {
          this.circuitBreaker.recordSuccess(provider);
        }
        return result;
      } catch (err: any) {
        this.circuitBreaker.recordFailure(provider, err.message);
        logger.warn({ provider, err: err.message }, 'AdapterRegistry: Adapter execution failed');
        return {
          provider,
          papers: [],
          error: err.message,
        } as AdapterSearchResult;
      }
    });

    const settled = await Promise.allSettled(promises);
    const successfulResults: AdapterSearchResult[] = [];

    for (const res of settled) {
      if (res.status === 'fulfilled' && res.value.papers.length > 0) {
        successfulResults.push(res.value);
      }
    }

    if (successfulResults.length === 0) {
      return [];
    }

    // Apply Reciprocal Rank Fusion (RRF) across successful provider results
    const fusedPapers = this.fusionService.fuse(successfulResults);

    const maxResults = filters.limit || 20;
    return fusedPapers.slice(0, maxResults);
  }
}

// Canonical singleton export
export const adapterRegistry = new AdapterRegistry();
