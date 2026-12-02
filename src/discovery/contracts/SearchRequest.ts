export interface SearchFilters {
  source?: string;
  yearMin?: number;
  yearMax?: number;
  limit?: number;
  offset?: number;
  continuationToken?: string;
}

export interface AdapterSearchRequest {
  query: string;
  filters: SearchFilters;
  limit: number;
  continuationToken?: string;
}
