import api from './axios';

// Public: works for guests; logged-in users are linked to the request automatically
export const createSupportRequest = (payload) => api.post('/support', payload).then((r) => r.data);
export const getMySupportRequests = () => api.get('/support/mine').then((r) => r.data.requests);
export const getSupportRequests = (status = 'open', source = 'all') =>
  api.get('/support', { params: { status, source } }).then((r) => r.data);
// Returns { request, emailedGuest }
export const updateSupportRequest = (id, payload) => api.put(`/support/${id}`, payload).then((r) => r.data);
