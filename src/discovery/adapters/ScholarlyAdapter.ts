import { AdapterSearchRequest } from '../contracts/SearchRequest';
import { AdapterSearchResult } from '../contracts/SearchResult';
import { NormalizedPaper } from '../contracts/NormalizedPaper';

export interface ScholarlyAdapter {
  readonly providerName: string;
  search(request: AdapterSearchRequest): Promise<AdapterSearchResult>;
  getPaper(providerId: string): Promise<NormalizedPaper | null>;
  getReferences?(providerId: string): Promise<string[]>;
  getCitations?(providerId: string): Promise<string[]>;
}
