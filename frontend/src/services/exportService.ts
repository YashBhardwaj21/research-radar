import { apiClient } from './api';

export const exportService = {
  async exportData(format: 'csv' | 'json' | 'bibtex' | 'vectors', limit = 100): Promise<Blob> {
    const response = await apiClient.post(
      '/export',
      { format, limit },
      { responseType: 'blob' }
    );
    return response.data;
  },

  downloadBlob(blob: Blob, filename: string) {
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    link.parentNode?.removeChild(link);
    window.URL.revokeObjectURL(url);
  },
};
