import { NormalizedPaper } from './NormalizedPaper';

export interface AdapterSearchResult {
  provider: string;
  papers: NormalizedPaper[];
  totalEstimated?: number;
  continuationToken?: string;
  error?: string;
}
