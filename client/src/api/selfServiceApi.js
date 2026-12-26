import api from './axiosInstance';

export const selfServiceApi = {
  myRequests: (type, config) =>
    api.get('/self-service/requests', { params: type ? { type } : {}, ...config }),
  createRequest: (payload) => api.post('/self-service/requests', payload),
  cancelRequest: (id) => api.patch(`/self-service/requests/${id}/cancel`),
  attendanceDashboard: (params, config) =>
    api.get('/self-service/attendance-dashboard', { params, ...config }),
  leaveDashboard: (config) => api.get('/self-service/leave-dashboard', config),
  performance: (config) => api.get('/self-service/performance', config),
  myApprovals: (config) => api.get('/self-service/my-approvals', config),
  approvals: (params, config) => api.get('/self-service/approvals', { params, ...config }),
  decide: (id, status, note = '') =>
    api.patch(`/self-service/requests/${id}/decide`, { status, note }),
};
