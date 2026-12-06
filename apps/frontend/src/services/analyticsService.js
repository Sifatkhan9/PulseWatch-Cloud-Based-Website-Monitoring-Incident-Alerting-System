import { apiClient } from './apiClient.js';

export async function fetchAnalyticsOverview(params = {}) {
  const response = await apiClient.get('/analytics/overview', { params });
  return response.data?.data || null;
}

export async function fetchWebsiteAnalytics(websiteId, params = {}) {
  const response = await apiClient.get(`/analytics/websites/${websiteId}`, { params });
  return response.data?.data || null;
}

export async function fetchWebsiteComparison(params = {}) {
  const response = await apiClient.get('/analytics/compare', { params });
  return response.data?.data || { items: [], rankings: null };
}

export async function downloadAnalyticsCsv(params = {}) {
  const response = await apiClient.get('/analytics/export', {
    params,
    responseType: 'blob',
  });

  const blob = new Blob([response.data], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const rangeLabel = params.range || '24h';
  link.href = url;
  link.setAttribute(
    'download',
    `pulsewatch-analytics-${rangeLabel}-${new Date().toISOString().slice(0, 10)}.csv`
  );
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
