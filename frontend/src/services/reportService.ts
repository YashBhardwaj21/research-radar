import { apiClient } from './api';

export interface GenerateReportPayload {
  objective: string;
  userId?: string;
  workspaceId?: string;
  dataClassification?: 'PUBLIC_SOURCE' | 'PRIVATE_UPLOAD' | 'UNPUBLISHED_WORK' | 'SENSITIVE_QUERY' | 'SYNTHETIC_TEST';
  budget?: { maxPapers?: number; maxCostUSD?: number; tokenBudget?: number };
}

export interface ReportGenerationResponse {
  reportId: string;
  runId: string;
  status: string;
  report: any;
}

export const reportService = {
  generateReport: async (payload: GenerateReportPayload): Promise<ReportGenerationResponse> => {
    const res = await apiClient.post<ReportGenerationResponse>('/reports/generate', payload, {
      timeout: 120000, // Agent workflows can take up to 2 minutes
    });
    return res.data;
  },

  getReport: async (reportId: string): Promise<any> => {
    const res = await apiClient.get(`/reports/${reportId}`);
    return res.data;
  },

  getExportUrl: (reportId: string, format: 'markdown' | 'json' = 'markdown'): string => {
    return `/api/reports/${reportId}/export?format=${format}`;
  },

  submitReportFeedback: async (payload: {
    runId?: string;
    rating: 'HELPFUL' | 'PARTIALLY_HELPFUL' | 'NOT_USEFUL';
    notes?: string;
  }): Promise<{ status: string; feedbackId: string }> => {
    const res = await apiClient.post<{ status: string; feedbackId: string }>('/feedback/report', payload);
    return res.data;
  },

  submitClaimFeedback: async (payload: {
    runId?: string;
    claimId: string;
    feedbackType:
      | 'INCORRECT_STATEMENT'
      | 'UNSUPPORTED_CITATION'
      | 'MISSING_PAPER'
      | 'WRONG_VERSION'
      | 'INCORRECT_FIGURE_TABLE_INTERPRETATION'
      | 'OTHER';
    notes?: string;
  }): Promise<{ status: string; feedbackId: string }> => {
    const res = await apiClient.post<{ status: string; feedbackId: string }>('/feedback/claim', payload);
    return res.data;
  },
};
