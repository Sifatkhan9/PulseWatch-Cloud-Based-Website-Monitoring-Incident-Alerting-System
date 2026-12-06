import { apiClient } from './apiClient.js';

export async function fetchIncidents(params = {}) {
  const response = await apiClient.get('/incidents', { params });
  return (
    response.data?.data || {
      items: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    }
  );
}

export async function fetchActiveIncidents() {
  const response = await apiClient.get('/incidents/active');
  return response.data?.data?.items || [];
}

export async function fetchIncidentStats() {
  const response = await apiClient.get('/incidents/stats');
  return (
    response.data?.data?.stats || {
      total: 0,
      open: 0,
      resolved: 0,
      bySeverity: { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 },
      averageDurationSeconds: null,
    }
  );
}

export async function fetchIncidentById(id) {
  const response = await apiClient.get(`/incidents/${id}`);
  return response.data?.data || null;
}

export async function fetchWebsiteIncidents(websiteId, params = {}) {
  const response = await apiClient.get(`/websites/${websiteId}/incidents`, { params });
  return (
    response.data?.data || {
      items: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    }
  );
}

export function formatDurationSeconds(seconds, startedAt = null, status = 'RESOLVED') {
  let totalSec = seconds;
  if (totalSec == null && status === 'OPEN' && startedAt) {
    totalSec = Math.max(0, Math.round((Date.now() - new Date(startedAt).getTime()) / 1000));
  }
  if (totalSec == null) return '—';
  if (totalSec < 60) return `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const remSec = totalSec % 60;
  if (mins < 60) return remSec > 0 ? `${mins}m ${remSec}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMin = mins % 60;
  return remMin > 0 ? `${hrs}h ${remMin}m` : `${hrs}h`;
}
