import api from './axiosInstance';

export const educationAnalyticsApi = {
  summary: (params = {}) => api.get('/education/analytics', { params }),
};
