import {
  apiClient,
  clearAccessToken,
  performTokenRefresh,
  setAccessToken,
} from './apiClient.js';

export function extractApiError(error, fallback = 'Something went wrong. Please try again.') {
  const data = error?.response?.data;
  if (Array.isArray(data?.details) && data.details.length > 0) {
    return data.details[0].message || data.message || fallback;
  }
  return data?.message || error?.message || fallback;
}

export async function registerAccount({ name, email, password }) {
  const response = await apiClient.post('/auth/register', { name, email, password });
  const payload = response.data?.data;
  if (payload?.accessToken) {
    setAccessToken(payload.accessToken);
  }
  return payload;
}

export async function loginAccount({ email, password }) {
  const response = await apiClient.post('/auth/login', { email, password });
  const payload = response.data?.data;
  if (payload?.accessToken) {
    setAccessToken(payload.accessToken);
  }
  return payload;
}

export async function restoreSession() {
  return performTokenRefresh();
}

export async function logoutAccount() {
  try {
    await apiClient.post('/auth/logout');
  } finally {
    clearAccessToken();
  }
}

export async function logoutAllDevices() {
  try {
    await apiClient.post('/auth/logout-all');
  } finally {
    clearAccessToken();
  }
}

export async function fetchCurrentUser() {
  const response = await apiClient.get('/auth/me');
  return response.data?.data?.user || null;
}

export async function updatePassword({ currentPassword, newPassword }) {
  const response = await apiClient.patch('/auth/change-password', {
    currentPassword,
    newPassword,
  });
  clearAccessToken();
  return response.data;
}
