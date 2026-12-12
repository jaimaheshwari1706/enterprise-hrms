import api from './axiosInstance';
const base = '/education';
export const educationAttendanceApi = {
  assignments: (params = {}) => api.get(`${base}/attendance/assignments`, { params }),
  createAssignment: (payload) => api.post(`${base}/attendance/assignments`, payload),
  updateAssignment: (id, status) => api.patch(`${base}/attendance/assignments/${id}/status`, { status }),
  sessions: (params = {}) => api.get(`${base}/attendance/sessions`, { params }),
  createSession: (payload) => api.post(`${base}/attendance/sessions`, payload),
  openSession: (id) => api.post(`${base}/attendance/sessions/${id}/open`),
  closeSession: (id) => api.post(`${base}/attendance/sessions/${id}/close`),
  publishSession: (id) => api.post(`${base}/attendance/sessions/${id}/publish`),
  records: (id) => api.get(`${base}/attendance/sessions/${id}/records`),
  markManual: (id, payload) => api.post(`${base}/attendance/sessions/${id}/manual`, payload),
  dynamicQr: (id) => api.post(`${base}/attendance/sessions/${id}/dynamic-qr`),
  scanIdCard: (payload) => api.post(`${base}/attendance/scan/id-card`, payload),
  scanDynamic: (token) => api.post(`${base}/attendance/scan/dynamic`, { token }),
  myHistory: () => api.get(`${base}/attendance/me/history`),
  linkStudentAccount: (studentId, userId) => api.post(`${base}/students/${studentId}/link-account`, { userId }),
  issueStudentQr: (studentId) => api.post(`${base}/students/${studentId}/qr-credential`),
  revokeStudentQr: (studentId) => api.delete(`${base}/students/${studentId}/qr-credential`),
};
