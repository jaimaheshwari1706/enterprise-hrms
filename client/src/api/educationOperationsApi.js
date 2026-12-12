import api from './axiosInstance';

const base = '/education';
export const educationOperationsApi = {
  timetable: (params = {}) => api.get(`${base}/timetable`, { params }),
  createTimetableEntry: (payload) => api.post(`${base}/timetable`, payload),
  updateTimetableStatus: (id, status) => api.patch(`${base}/timetable/${id}/status`, { status }),
  attendanceReport: (params = {}) => api.get(`${base}/attendance/reports`, { params }),
  correctionRequests: (params = {}) => api.get(`${base}/attendance/correction-requests`, { params }),
  requestCorrection: (recordId, payload) => api.post(`${base}/attendance/records/${recordId}/correction-requests`, payload),
  reviewCorrection: (id, payload) => api.patch(`${base}/attendance/correction-requests/${id}/review`, payload),
};
