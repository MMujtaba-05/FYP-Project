import api, { replaceToken } from './axios';

export const login = (email, password, role) => api.post('/auth/login', { email, password, role }).then((r) => r.data);
export const register = (payload) => api.post('/auth/register', payload).then((r) => r.data);
export const getMe = () => api.get('/auth/me').then((r) => r.data.user);
export const forgotPassword = (email) => api.post('/auth/forgot-password', { email }).then((r) => r.data);
export const resetPassword = (token, password) => api.put(`/auth/reset-password/${token}`, { password }).then((r) => r.data);
export const updateProfile = (payload) => api.put('/auth/profile', payload).then((r) => r.data.user);
// The server signs out every other session and returns a fresh token for this device
export const updatePassword = (currentPassword, newPassword) =>
  api.put('/auth/password', { currentPassword, newPassword }).then((r) => {
    if (r.data.token) replaceToken(r.data.token);
    return r.data;
  });
export const updatePreferences = (payload) => api.put('/auth/preferences', payload).then((r) => r.data.preferences);

export const uploadAvatar = (file) => {
  const form = new FormData();
  form.append('avatar', file);
  return api.post('/auth/avatar', form).then((r) => r.data.user);
};
export const removeAvatar = () => api.delete('/auth/avatar').then((r) => r.data.user);
export const deleteAccount = (password) => api.delete('/auth/me', { data: { password } }).then((r) => r.data);
export const updateShift = (clockedIn) => api.put('/auth/shift', { clockedIn }).then((r) => r.data.user);
export const shareLocation = (pos) => api.put('/auth/location', pos).then((r) => r.data);

// Downloads everything linked to the account as a JSON file
export const downloadMyData = async () => {
  const res = await api.get('/auth/export', { responseType: 'blob' });
  const name = /filename="([^"]+)"/.exec(res.headers['content-disposition'] || '')?.[1] || 'mcms-my-data.json';
  const url = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

// Administrators (admin only)
export const getAdmins = () => api.get('/admins').then((r) => r.data.admins);
export const createAdmin = (payload) => api.post('/admins', payload).then((r) => r.data);
