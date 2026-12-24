import api from './axiosInstance';

export const shiftApi = {
  getAllShift: (config) => api.get('/getallshift', config),
  list: (params, config) => api.get('/shifts', { params, ...config }),
};
