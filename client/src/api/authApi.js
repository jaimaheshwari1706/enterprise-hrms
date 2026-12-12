import api from './axiosInstance';

export const authApi = {
  login: (credentials) => api.post('/auth/login', credentials),
  register: ({ fullName, email, password }) => api.post('/auth/register', { fullName, email, password }),
  selectTenant: ({ selectionToken, tenantId }) => api.post('/auth/select-tenant', { selectionToken, tenantId }),
  tenants: (config) => api.get('/auth/tenants', config),
  switchTenant: ({ tenantId }) => api.post('/auth/switch-tenant', { tenantId }),
  logout: () => api.post('/auth/logout'),
  logoutAll: (scope = 'all') => api.post('/auth/logout-all', null, { params: { scope } }),
  sessions: (config) => api.get('/auth/sessions', config),
  revokeSession: (id) => api.delete(`/auth/sessions/${id}`),
  refreshToken: () => api.post('/auth/refresh-token'),
  me: () => api.get('/auth/me'),
  forgotPassword: (email) => api.post('/auth/forgot-password', { email }),
  resetPassword: (token, password) => api.post('/auth/reset-password', { token, password }),
};
