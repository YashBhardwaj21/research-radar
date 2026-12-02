import { apiClient } from './api';
import { TrendResultSchema } from './schemas';
import type { TrendResult } from '../types/intelligence';

export const trendService = {
  async getTrends(topic: string, signal?: AbortSignal): Promise<TrendResult> {
    const response = await apiClient.get<unknown>('/trends', {
      params: { topic },
      signal,
    });
    const parsed = TrendResultSchema.safeParse(response.data);
    if (!parsed.success) {
      throw new Error('Received unexpected trend structure from service.');
    }
    return parsed.data;
  },
};
