import { apiClient } from './apiClient.js';

export async function fetchNotificationPreferences() {
  const response = await apiClient.get('/notifications/preferences');
  return response.data?.data?.preferences || null;
}

export async function saveNotificationPreferences(payload) {
  const response = await apiClient.patch('/notifications/preferences', payload);
  return response.data?.data?.preferences || null;
}

export async function fetchNotifications(params = {}) {
  const response = await apiClient.get('/notifications', { params });
  return (
    response.data?.data || {
      items: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    }
  );
}

export async function sendTestEmail() {
  const response = await apiClient.post('/notifications/test-email');
  return response.data;
}
