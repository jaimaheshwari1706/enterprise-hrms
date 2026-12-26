import api from './axiosInstance';

export const employeeApi = {
  getNextCode: (config) => api.get('/getemployeecode', config),
  list: (params, config) => api.get('/employees', { params, ...config }),
  options: (config) => api.get('/employees/options', config),
  search: (q, config) => api.get('/employees/search', { params: { q }, ...config }),
  get: (id, config) => api.get(`/employees/${id}`, config),
  create: (payload) => api.post('/addemployee', payload),
  update: (id, payload) => api.put(`/employees/${id}`, payload),
  remove: (id) => api.delete(`/employees/${id}`),
  restore: (id) => api.patch(`/employees/${id}/restore`),
  // exitDate (YYYY-MM-DD) is the last working day when deactivating.
  updateStatus: (id, status, exitDate) => api.patch(`/employees/${id}/status`, exitDate ? { status, exitDate } : { status }),
  resetPassword: (id, payload) => api.post(`/employees/${id}/reset-password`, payload),
  uploadProfileImage: (id, file) => {
    const formData = new FormData();
    formData.append('profileImage', file);

    return api.post(`/employees/${id}/profile-image`, formData);
  },

  stats: (config) => api.get("/employees/stats", config),
  charts: (config) => api.get('/employees/charts', config),

};
