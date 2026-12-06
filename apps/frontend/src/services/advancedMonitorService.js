import { apiClient } from './apiClient.js';

const BASE_PATHS = {
  SSL: '/ssl-monitors',
  KEYWORD: '/keyword-monitors',
  API: '/api-monitors',
};

export const advancedMonitorService = {
  async list(type) {
    const res = await apiClient.get(BASE_PATHS[type]);
    return res.data.data.items;
  },

  async getById(type, id) {
    const res = await apiClient.get(`${BASE_PATHS[type]}/${id}`);
    return res.data.data;
  },

  async create(type, payload) {
    const res = await apiClient.post(BASE_PATHS[type], payload);
    return res.data.data;
  },

  async update(type, id, payload) {
    const res = await apiClient.patch(`${BASE_PATHS[type]}/${id}`, payload);
    return res.data.data;
  },

  async remove(type, id) {
    const res = await apiClient.delete(`${BASE_PATHS[type]}/${id}`);
    return res.data.data;
  },

  async checkNow(type, id) {
    const res = await apiClient.post(`${BASE_PATHS[type]}/${id}/check`);
    return res.data.data;
  },

  async history(type, id, params = { page: 1, limit: 20 }) {
    const res = await apiClient.get(`${BASE_PATHS[type]}/${id}/checks`, { params });
    return res.data.data;
  },

  async getAnalytics(range = '7d') {
    const res = await apiClient.get('/analytics/advanced', { params: { range } });
    return res.data.data;
  },
};
