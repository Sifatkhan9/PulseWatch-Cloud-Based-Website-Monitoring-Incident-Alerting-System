import { apiClient } from './apiClient.js';

export async function fetchWebsites(params = {}) {
  const response = await apiClient.get('/websites', { params });
  return response.data?.data || { items: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 1 } };
}

export async function fetchWebsiteStats() {
  const response = await apiClient.get('/websites/stats');
  return (
    response.data?.data?.stats || {
      total: 0,
      active: 0,
      paused: 0,
      up: 0,
      down: 0,
      unknown: 0,
    }
  );
}

export async function fetchWebsiteById(id) {
  const response = await apiClient.get(`/websites/${id}`);
  return response.data?.data?.website || null;
}

export async function createWebsite(payload) {
  const response = await apiClient.post('/websites', payload);
  return response.data?.data?.website;
}

export async function updateWebsite(id, payload) {
  const response = await apiClient.patch(`/websites/${id}`, payload);
  return response.data?.data?.website;
}

export async function pauseWebsite(id) {
  const response = await apiClient.patch(`/websites/${id}/pause`);
  return response.data?.data?.website;
}

export async function resumeWebsite(id) {
  const response = await apiClient.patch(`/websites/${id}/resume`);
  return response.data?.data?.website;
}

export async function deleteWebsite(id) {
  const response = await apiClient.delete(`/websites/${id}`);
  return response.data?.data;
}

export async function runWebsiteHealthCheck(id) {
  const response = await apiClient.post(`/websites/${id}/check`);
  return response.data?.data;
}

export async function fetchWebsiteChecks(id, params = {}) {
  const response = await apiClient.get(`/websites/${id}/checks`, { params });
  return (
    response.data?.data || {
      items: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 1 },
    }
  );
}

export async function fetchLatestWebsiteCheck(id) {
  const response = await apiClient.get(`/websites/${id}/checks/latest`);
  return response.data?.data?.check || null;
}

export async function fetchMonitoringStatus() {
  const response = await apiClient.get('/monitoring/status');
  return response.data?.data || null;
}
