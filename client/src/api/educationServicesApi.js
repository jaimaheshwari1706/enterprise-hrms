import api from './axiosInstance';
const base = '/education';
export const educationServicesApi = {
  linkGuardian: (studentId) => api.post(`${base}/students/${studentId}/guardian-link`, {}),
  revokeGuardian: (id) => api.delete(`${base}/guardian-links/${id}`),
  parentChildren: () => api.get(`${base}/parent/children`),
  parentPerformance: (studentId) => api.get(`${base}/parent/children/${studentId}/performance`),
  invoices: (params = {}) => api.get(`${base}/fees/invoices`, { params }),
  createInvoice: (payload) => api.post(`${base}/fees/invoices`, payload),
  payments: (params = {}) => api.get(`${base}/fees/payments`, { params }),
  recordPayment: (id, payload) => api.post(`${base}/fees/invoices/${id}/payments`, payload),
  exams: (params = {}) => api.get(`${base}/exams`, { params }),
  createExam: (payload) => api.post(`${base}/exams`, payload),
  updateExamStatus: (id, status) => api.patch(`${base}/exams/${id}/status`, { status }),
  examResults: (id) => api.get(`${base}/exams/${id}/results`),
  examStudents: (id) => api.get(`${base}/exams/${id}/students`),
  saveExamResult: (id, payload) => api.put(`${base}/exams/${id}/results`, payload),
};
