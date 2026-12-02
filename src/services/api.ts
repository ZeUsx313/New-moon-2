/**
 * Central API configuration. All services go through src/lib/http.ts which
 * adds auth, timeouts, retries and safe JSON parsing on top of this.
 */
const getApiBaseUrl = () => {
  const envUrl = import.meta.env.VITE_API_URL;
  if (envUrl && envUrl !== 'undefined' && envUrl !== '') {
    return envUrl;
  }
  return 'https://c-floww-production.up.railway.app';
};

export const API_BASE_URL = getApiBaseUrl();

export const api = {
  baseUrl: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  getAuthHeader: () => {
    const token = localStorage.getItem('token');
    return token ? { Authorization: `Bearer ${token}` } : {};
  },
};
