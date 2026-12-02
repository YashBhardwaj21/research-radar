import { apiClient } from './api';
import { AnalysisResultSchema, CitationNetworkSchema, CitationNodeSchema } from './schemas';
import { z } from 'zod';
import type { AnalysisResult, CitationNode, CitationNetwork } from '../types/intelligence';

export const paperService = {
  async analyzePaper(title: string, abstract: string, signal?: AbortSignal): Promise<AnalysisResult> {
    // 60-second timeout override to accommodate local Ollama LLM execution
    const response = await apiClient.post<unknown>(
      '/analyze',
      { title, abstract },
      { timeout: 60000, signal }
    );
    const parsed = AnalysisResultSchema.safeParse(response.data);
    if (!parsed.success) {
      throw new Error('Received invalid analysis structure from LLM analyzer.');
    }
    return parsed.data;
  },

  async getCitations(
    paperId: string,
    direction: 'cited_by' | 'references' = 'cited_by',
    signal?: AbortSignal
  ): Promise<{ paperId: string; direction: string; count: number; citations: CitationNode[] }> {
    const response = await apiClient.get<unknown>(`/paper/${paperId}/citations`, {
      params: { direction },
      signal,
    });
    const CitationsEnvelopeSchema = z.object({
      paperId: z.string(),
      direction: z.enum(['cited_by', 'references']).default('cited_by'),
      count: z.number().default(0),
      citations: z.array(CitationNodeSchema).default([]),
    });
    const parsed = CitationsEnvelopeSchema.safeParse(response.data);
    if (!parsed.success) {
      throw new Error('Received invalid citation envelope from server.');
    }
    return parsed.data;
  },

  async getNetwork(paperId: string, depth = 1, signal?: AbortSignal): Promise<CitationNetwork> {
    const response = await apiClient.get<unknown>(`/paper/${paperId}/network`, {
      params: { depth },
      signal,
    });
    const parsed = CitationNetworkSchema.safeParse(response.data);
    if (!parsed.success) {
      throw new Error('Received invalid citation network from server.');
    }
    return parsed.data;
  },
};
