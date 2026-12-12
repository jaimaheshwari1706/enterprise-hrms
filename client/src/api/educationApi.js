import api from './axiosInstance';

const base = '/education';

export const educationApi = {
  overview: (config = {}) => api.get(`${base}/overview`, config),
  list: (resource, params = {}, config = {}) => api.get(`${base}${resource}`, { params, ...config }),
  create: (resource, payload, config = {}) => api.post(`${base}${resource}`, payload, config),
  update: (resource, id, payload, config = {}) => api.patch(`${base}${resource}/${id}`, payload, config),
  updateStatus: (resource, id, status, config = {}) => api.patch(`${base}${resource}/${id}/status`, { status }, config),
  setCurrentAcademicYear: (id, config = {}) => api.post(`${base}/academic-years/${id}/set-current`, {}, config),
};
