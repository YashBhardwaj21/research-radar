export * from './contracts/NormalizedPaper';
export * from './contracts/SearchRequest';
export * from './contracts/SearchResult';
export * from './adapters/ScholarlyAdapter';

// Backward compatibility type alias
import { NormalizedPaper } from './contracts/NormalizedPaper';
export type CanonicalPaperDraft = NormalizedPaper;
