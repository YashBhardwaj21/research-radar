import { apiClient } from './api';
import { SearchResponseSchema, QueryExpansionResponseSchema } from './schemas';
import type { SearchResponse, QueryExpansionResponse } from '../types/paper';

export interface SearchParams {
  query: string;
  source?: string;
  year_min?: number;
  limit?: number;
  offset?: number;
}

export const searchService = {
  async expandQuery(q: string, signal?: AbortSignal): Promise<QueryExpansionResponse> {
    if (!q || q.trim().length < 2) {
      return { original: q, expansions: [], allTerms: [] };
    }
    const response = await apiClient.get<unknown>('/expand', {
      params: { q: q.trim() },
      signal,
    });
    const parsed = QueryExpansionResponseSchema.safeParse(response.data);
    if (!parsed.success) {
      return { original: q, expansions: [], allTerms: [] };
    }
    return parsed.data;
  },

  async searchPapers(params: SearchParams, signal?: AbortSignal): Promise<SearchResponse> {
    const response = await apiClient.post<unknown>('/v1/search', params, { signal });
    const parsed = SearchResponseSchema.safeParse(response.data);
    if (!parsed.success) {
      console.error('Validation error for searchPapers:', parsed.error);
      throw new Error('Received unexpected data format from search service.');
    }
    return parsed.data;
  },

  async triggerIngest(source: string, query: string, maxResults = 10): Promise<{ jobId: string }> {
    const response = await apiClient.post<{ jobId: string }>('/jobs', {
      source,
      query,
      maxResults,
    });
    return response.data;
  },
};
