import { z } from 'zod';

export const ResearchObjectivePlanSchema = z.object({
  subQuestions: z.array(z.string()).min(2).max(8),
  targetDomains: z.array(z.string()).min(1),
  temporalConstraints: z
    .object({
      startYear: z.number().int().min(1950).max(2100).optional(),
      endYear: z.number().int().min(1950).max(2100).optional(),
    })
    .optional(),
  hypotheses: z.array(z.string()).optional(),
});

export const SearchStrategySchema = z.object({
  primaryQueries: z.array(z.string()).min(1),
  synonyms: z.array(z.string()).default([]),
  booleanQueries: z.array(z.string()).default([]),
  openAccessOnly: z.boolean().default(false),
});

export const PaperTriageScoreSchema = z.object({
  paperId: z.string(),
  relevanceScore: z.number().min(0).max(1),
  triageDecision: z.enum(['INCLUDE', 'EXCLUDE', 'UNCERTAIN']),
  rationale: z.string(),
  matchingSubQuestions: z.array(z.string()),
});

export const PaperAnalysisSchema = z.object({
  paperId: z.string(),
  researchProblem: z.string(),
  keyContributions: z.array(z.string()),
  methodologyOverview: z.string(),
  empiricalBenchmarks: z.array(
    z.object({
      metricName: z.string(),
      dataset: z.string().optional(),
      scoreOrValue: z.string(),
    })
  ),
  reportedLimitations: z.array(z.string()),
  visualElementsToInspect: z.array(
    z.object({
      elementId: z.string(),
      type: z.enum(['figure', 'table']),
      inspectionQuestion: z.string(),
    })
  ),
});

export const CounterEvidenceFormulationSchema = z.object({
  candidateContradictions: z.array(
    z.object({
      coreFinding: z.string(),
      adversarialQuery: z.string(),
      targetAspect: z.enum(['methodology', 'benchmark', 'generalizability', 'failure_case']),
    })
  ),
});

export const ResearchGapCandidateSchema = z.object({
  gapTitle: z.string(),
  description: z.string(),
  searchBounds: z.array(z.string()),
  existingApproaches: z.array(z.string()),
  proposedDirection: z.string(),
  estimatedFeasibility: z.number().min(0).max(1),
});

export const SynthesizedReportSectionSchema = z.object({
  tldr: z.string(),
  keyTakeaways: z.array(z.string()),
  methodologyComparison: z.array(
    z.object({
      dimension: z.string(),
      papers: z.array(
        z.object({
          paperId: z.string(),
          paperTitle: z.string(),
          approach: stringOrAny(),
          strengths: z.array(z.string()),
          weaknesses: z.array(z.string()),
        })
      ),
    })
  ),
  researchGaps: z.array(ResearchGapCandidateSchema),
});

function stringOrAny() {
  return z.string();
}
