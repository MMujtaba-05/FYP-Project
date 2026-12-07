import api from './axios';

export const getWorkers = (filters = {}) => api.get('/workers', { params: filters }).then((r) => r.data);
export const createWorker = (payload) => api.post('/workers', payload).then((r) => r.data);
export const updateWorker = (id, payload) => api.put(`/workers/${id}`, payload).then((r) => r.data.worker);
export const getPendingApprovals = (status = 'pending') =>
  api.get('/workers/approvals', { params: { status } }).then((r) => r.data.applicants);
export const approveWorker = (id) => api.put(`/workers/approvals/${id}/approve`).then((r) => r.data);
export const rejectWorker = (id) => api.put(`/workers/approvals/${id}/reject`).then((r) => r.data);
