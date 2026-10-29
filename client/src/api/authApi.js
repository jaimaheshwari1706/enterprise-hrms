import api from './axiosInstance';

export const authApi = {
  login: (credentials) => api.post('/auth/login', credentials),
  register: ({ fullName, email, password, organizationName }) =>
    api.post('/auth/register', { fullName, email, password, organizationName }),
  loginWithGoogle: ({ email, name, token }) =>
    api.post('/auth/oauth/google', { email, name, token }),
  loginWithMicrosoft: ({ email, name, token }) =>
    api.post('/auth/oauth/microsoft', { email, name, token }),
  loginWithFace: ({ email, confidenceScore, faceData }) =>
    api.post('/auth/face-login', { email, confidenceScore, faceData }),
  logout: () => api.post('/auth/logout'),
  // Revokes every session for the account, including this one.
  logoutAll: () => api.post('/auth/logout-all'),
  sessions: (config) => api.get('/auth/sessions', config),
  revokeSession: (id) => api.delete(`/auth/sessions/${id}`),
  refreshToken: () => api.post('/auth/refresh-token'),
  me: () => api.get('/auth/me'),
  forgotPassword: (email) => api.post('/auth/forgot-password', { email }),
  resetPassword: (token, password) => api.post('/auth/reset-password', { token, password }),
};
