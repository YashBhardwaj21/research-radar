import { z } from 'zod';

export enum DataClassification {
  PUBLIC_SOURCE = 'PUBLIC_SOURCE',
  PRIVATE_UPLOAD = 'PRIVATE_UPLOAD',
  UNPUBLISHED_WORK = 'UNPUBLISHED_WORK',
  SENSITIVE_QUERY = 'SENSITIVE_QUERY',
  SYNTHETIC_TEST = 'SYNTHETIC_TEST',
}

export enum InferenceMode {
  PRIVATE_LOCAL = 'PRIVATE_LOCAL',
  CLOUD_ASSISTED = 'CLOUD_ASSISTED',
}

export enum ClaimType {
  AUTHOR_REPORTED = 'AUTHOR_REPORTED',
  CROSS_PAPER_SYNTHESIS = 'CROSS_PAPER_SYNTHESIS',
  SYSTEM_INFERENCE = 'SYSTEM_INFERENCE',
  CANDIDATE_RESEARCH_GAP = 'CANDIDATE_RESEARCH_GAP',
}

export enum ProvenanceType {
  TABLE_EXTRACTED = 'TABLE_EXTRACTED',
  TEXT_REPORTED = 'TEXT_REPORTED',
  VLM_APPROXIMATE = 'VLM_APPROXIMATE',
}

export enum VerificationStatus {
  SUPPORTED = 'SUPPORTED',
  OVERSTATED = 'OVERSTATED',
  CONFLICTING = 'CONFLICTING',
  UNSUPPORTED = 'UNSUPPORTED',
  REJECTED_INVALID_EVIDENCE = 'REJECTED_INVALID_EVIDENCE',
}

export interface SecurityUserContext {
  userId: string;
  workspaceId?: string;
  cloudProcessingAllowed: boolean;
  defaultMode: InferenceMode;
}

export interface GatewayBudget {
  maxPapers: number;
  maxCostUSD: number;
  tokenBudget: number;
}

export interface ExecutionRequest {
  userContext: SecurityUserContext;
  objective: string;
  dataClassification: DataClassification;
  budget?: Partial<GatewayBudget>;
  requestedTools?: string[];
}

export interface ModelInferencePayload {
  prompt: string;
  systemPrompt?: string;
  dataClassification: DataClassification;
  allowCloud?: boolean;
  modelTarget?: 'reasoning' | 'embedding' | 'vision';
}
