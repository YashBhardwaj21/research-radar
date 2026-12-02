import { ExtractionQualityManifest } from '../parsers/types';

export interface GroundedClaim {
  claimId: string;
  statement: string;
  evidenceChunkId: string;
  paperId: string;
  paperTitle: string;
  exactQuote: string;
  pageNumber?: number;
  confidence: number;
}

export interface MultimodalEvidenceItem {
  elementId: string;
  paperId: string;
  paperTitle: string;
  type: 'figure' | 'table';
  label: string;
  caption: string;
  analysis: string;
  storageKey?: string;
  pageNumber?: number;
  normalizedBox?: { top: number; left: number; width: number; height: number };
}

export interface CounterEvidenceItem {
  findingStatement: string;
  counterClaim: string;
  opposingPaperId: string;
  opposingPaperTitle: string;
  opposingChunkId: string;
  severity: 'contradiction' | 'qualification' | 'negative_result';
  notes: string;
}

export interface ResearchGapCandidate {
  gapId: string;
  title: string;
  description: string;
  searchBounds: string[];
  existingApproaches: string[];
  suggestedMethodology: string;
  feasibilityScore: number;
}

export interface MethodologyComparison {
  dimension: string;
  papers: {
    paperId: string;
    paperTitle: string;
    approach: string;
    strengths: string[];
    weaknesses: string[];
  }[];
}

export interface ResearchReport {
  id: string;
  runId: string;
  objective: string;
  generatedAt: string;
  version: number;

  // 13 Standardized Sections
  section1_ExecutiveSummary: {
    tldr: string;
    keyTakeaways: string[];
    synthesisNarrative: string;
  };
  section2_ObjectiveAndScope: {
    primaryObjective: string;
    subQuestions: string[];
    targetDomains: string[];
    searchConstraints: Record<string, unknown>;
  };
  section3_LandscapeOverview: {
    totalCandidatePapers: number;
    triagedPapersCount: number;
    synthesizedPapersCount: number;
    temporalRange: { startYear: number; endYear: number };
    thematicClusters: { theme: string; paperCount: number; summary: string }[];
  };
  section4_CoreMethodologies: {
    paradigms: { name: string; description: string; dominantPapers: string[] }[];
    algorithmicTrends: string[];
  };
  section5_ComparativeAnalysisMatrix: MethodologyComparison[];
  section6_EmpiricalFindings: {
    metric: string;
    benchmarkName?: string;
    reportedValues: { paperTitle: string; value: string; notes?: string }[];
  }[];
  section7_MultimodalEvidence: MultimodalEvidenceItem[];
  section8_CounterEvidence: CounterEvidenceItem[];
  section9_ChallengesAndLimitations: {
    category: string;
    description: string;
    affectedPapers: string[];
  }[];
  section10_ResearchGaps: ResearchGapCandidate[];
  section11_VerifiedCitations: GroundedClaim[];
  section12_QualityManifest: {
    manifests: Record<string, ExtractionQualityManifest>;
    overallCoverageRatio: number;
    unparsedReferencesCount: number;
  };
  section13_AuditTrail: {
    runId: string;
    timestamp: string;
    modelPlanner: string;
    modelSynthesizer: string;
    tokensConsumed: number;
    executionDurationMs: number;
    budgetLimit: number;
  };
}
