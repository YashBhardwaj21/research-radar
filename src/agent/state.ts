import { Annotation } from '@langchain/langgraph';
import { CanonicalPaperDraft } from '../discovery/types';
import { EvidenceRecord } from '../retrieval/HybridRetriever';
import { DataClassification } from '../gateway/types';
import {
  ResearchReport,
  GroundedClaim,
  MultimodalEvidenceItem,
  CounterEvidenceItem,
  ResearchGapCandidate,
} from '../types/report';

export type AgentRunStatus =
  | 'PLANNING'
  | 'DISCOVERING'
  | 'TRIAGING'
  | 'WAITING_INGESTION'
  | 'ANALYZING'
  | 'SYNTHESIZING'
  | 'VERIFYING'
  | 'COMPLETED'
  | 'FAILED';

export interface BudgetConfig {
  maxPapers: number;
  maxCostUSD: number;
  tokenBudget: number;
  tokensConsumed: number;
}

export interface SearchStrategy {
  queries: string[];
  synonyms: string[];
  booleanFilters: Record<string, unknown>;
}

export interface CitationEdgeItem {
  citingId: string;
  citedId: string;
}

export interface ResearchRunState {
  runId: string;
  objective: string;
  userId?: string;
  workspaceId?: string;
  dataClassification?: DataClassification;
  status: AgentRunStatus;
  subQuestions: string[];
  searchStrategy: SearchStrategy;
  candidatePapers: CanonicalPaperDraft[];
  triagedPaperIds: string[];
  selectedPaperIds: string[];
  ingestedPaperIds: string[];
  citations: CitationEdgeItem[];
  evidenceRecords: EvidenceRecord[];
  counterEvidence: CounterEvidenceItem[];
  multimodalEvidence: MultimodalEvidenceItem[];
  researchGaps: ResearchGapCandidate[];
  verifiedCitations: GroundedClaim[];
  finalReport?: ResearchReport;
  budget: BudgetConfig;
  errors: string[];
}

export const ResearchStateAnnotation = Annotation.Root({
  runId: Annotation<string>(),
  objective: Annotation<string>(),
  userId: Annotation<string | undefined>({
    reducer: (curr, update) => (update !== undefined ? update : curr),
    default: () => undefined,
  }),
  workspaceId: Annotation<string | undefined>({
    reducer: (curr, update) => (update !== undefined ? update : curr),
    default: () => undefined,
  }),
  dataClassification: Annotation<DataClassification | undefined>({
    reducer: (curr, update) => (update !== undefined ? update : curr),
    default: () => undefined,
  }),
  status: Annotation<AgentRunStatus>(),
  subQuestions: Annotation<string[]>({
    reducer: (curr, update) => (update !== undefined ? update : curr),
    default: () => [],
  }),
  searchStrategy: Annotation<SearchStrategy>({
    reducer: (curr, update) => (update !== undefined ? update : curr),
    default: () => ({ queries: [], synonyms: [], booleanFilters: {} }),
  }),
  candidatePapers: Annotation<CanonicalPaperDraft[]>({
    reducer: (curr, update) => {
      if (!update) return curr;
      const map = new Map<string, CanonicalPaperDraft>();
      curr.forEach(p => map.set(p.title.toLowerCase(), p));
      update.forEach(p => map.set(p.title.toLowerCase(), p));
      return Array.from(map.values());
    },
    default: () => [],
  }),
  triagedPaperIds: Annotation<string[]>({
    reducer: (curr, update) => Array.from(new Set([...(curr || []), ...(update || [])])),
    default: () => [],
  }),
  selectedPaperIds: Annotation<string[]>({
    reducer: (curr, update) => Array.from(new Set([...(curr || []), ...(update || [])])),
    default: () => [],
  }),
  ingestedPaperIds: Annotation<string[]>({
    reducer: (curr, update) => Array.from(new Set([...(curr || []), ...(update || [])])),
    default: () => [],
  }),
  citations: Annotation<CitationEdgeItem[]>({
    reducer: (curr, update) => [...(curr || []), ...(update || [])],
    default: () => [],
  }),
  evidenceRecords: Annotation<EvidenceRecord[]>({
    reducer: (curr, update) => [...(curr || []), ...(update || [])],
    default: () => [],
  }),
  counterEvidence: Annotation<CounterEvidenceItem[]>({
    reducer: (curr, update) => [...(curr || []), ...(update || [])],
    default: () => [],
  }),
  multimodalEvidence: Annotation<MultimodalEvidenceItem[]>({
    reducer: (curr, update) => [...(curr || []), ...(update || [])],
    default: () => [],
  }),
  researchGaps: Annotation<ResearchGapCandidate[]>({
    reducer: (curr, update) => (update !== undefined ? update : curr),
    default: () => [],
  }),
  verifiedCitations: Annotation<GroundedClaim[]>({
    reducer: (curr, update) => (update !== undefined ? update : curr),
    default: () => [],
  }),
  finalReport: Annotation<ResearchReport | undefined>({
    reducer: (curr, update) => (update !== undefined ? update : curr),
    default: () => undefined,
  }),
  budget: Annotation<BudgetConfig>({
    reducer: (curr, update) => ({ ...curr, ...update }),
    default: () => ({
      maxPapers: 10,
      maxCostUSD: 5.0,
      tokenBudget: 100000,
      tokensConsumed: 0,
    }),
  }),
  errors: Annotation<string[]>({
    reducer: (curr, update) => [...(curr || []), ...(update || [])],
    default: () => [],
  }),
});
