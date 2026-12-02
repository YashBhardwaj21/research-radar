import axios from 'axios';

export const apiClient = axios.create({
  baseURL: '/api',
  timeout: 20000, // 20s default timeout
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    let message = 'Unknown network error';
    if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
      message = 'Request timed out. The server took too long to respond.';
    } else if (error.response?.data?.error) {
      message = error.response.data.error;
    } else if (error.message) {
      message = error.message;
    }

    if (import.meta.env.DEV) {
      console.warn('API Client Request Failed:', message);
    }
    return Promise.reject(new Error(message));
  }
);
