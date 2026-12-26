import api from './axiosInstance';

export const profileApi = {
  get: (config) => api.get('/profile/me', config),
  update: (payload) => api.put('/profile/me', payload),
  linkEmployee: (employeeId) => api.post('/profile/link-employee', { employeeId }),
  changePassword: (payload) => api.put('/profile/me/password', payload),
  uploadAvatar: (file) => {
    const formData = new FormData();
    formData.append('avatar', file);
    // Leave Content-Type unset so axios/XHR can generate the multipart
    // boundary itself — see the comment in employeeApi.uploadProfileImage.
    return api.post('/profile/me/avatar', formData);
  },
};
