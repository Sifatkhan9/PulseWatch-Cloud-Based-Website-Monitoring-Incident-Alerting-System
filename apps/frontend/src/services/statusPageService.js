import axios from 'axios';
import { apiClient } from './apiClient.js';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1';

const publicClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
});

// --- Public unauthenticated endpoints ---

export async function fetchPublicStatus(slug) {
  const response = await publicClient.get(`/public/status/${encodeURIComponent(slug)}`);
  return response.data?.data || null;
}

export async function fetchPublicUptime(slug) {
  const response = await publicClient.get(`/public/status/${encodeURIComponent(slug)}/uptime`);
  return response.data?.data || { series: [] };
}

// --- Authenticated management endpoints ---

export async function fetchStatusPages() {
  const response = await apiClient.get('/status-pages');
  return response.data?.data?.items || [];
}

export async function createStatusPage(payload) {
  const response = await apiClient.post('/status-pages', payload);
  return response.data?.data?.statusPage;
}

export async function updateStatusPage(id, payload) {
  const response = await apiClient.patch(`/status-pages/${id}`, payload);
  return response.data?.data?.statusPage;
}

export async function deleteStatusPage(id) {
  const response = await apiClient.delete(`/status-pages/${id}`);
  return response.data?.data;
}

export async function addWebsiteToStatusPage(pageId, payload) {
  const response = await apiClient.post(`/status-pages/${pageId}/websites`, payload);
  return response.data?.data?.statusPage;
}

export async function removeWebsiteFromStatusPage(pageId, websiteId) {
  const response = await apiClient.delete(`/status-pages/${pageId}/websites/${websiteId}`);
  return response.data?.data?.statusPage;
}

export async function reorderStatusPageWebsites(pageId, websiteIds) {
  const response = await apiClient.patch(`/status-pages/${pageId}/websites/reorder`, { websiteIds });
  return response.data?.data?.statusPage;
}

export async function publishStatusPage(pageId) {
  const response = await apiClient.patch(`/status-pages/${pageId}/publish`);
  return response.data?.data?.statusPage;
}

export async function unpublishStatusPage(pageId) {
  const response = await apiClient.patch(`/status-pages/${pageId}/unpublish`);
  return response.data?.data?.statusPage;
}

export async function verifyCustomDomain(pageId) {
  const response = await apiClient.post(`/status-pages/${pageId}/verify-domain`);
  return response.data?.data?.statusPage;
}

export async function fetchMaintenances(pageId) {
  const response = await apiClient.get(`/status-pages/${pageId}/maintenances`);
  return response.data?.data?.items || [];
}

export async function createMaintenance(pageId, payload) {
  const response = await apiClient.post(`/status-pages/${pageId}/maintenances`, payload);
  return response.data?.data?.maintenance;
}

export async function updateMaintenance(pageId, maintenanceId, payload) {
  const response = await apiClient.patch(
    `/status-pages/${pageId}/maintenances/${maintenanceId}`,
    payload
  );
  return response.data?.data?.maintenance;
}

export async function deleteMaintenance(pageId, maintenanceId) {
  const response = await apiClient.delete(
    `/status-pages/${pageId}/maintenances/${maintenanceId}`
  );
  return response.data?.data;
}
