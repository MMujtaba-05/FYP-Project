import api from './axios';

export const getTickets = (filters = {}) => api.get('/tickets', { params: filters }).then((r) => r.data.tickets);
// Full response, for the store's sync: { tickets, serverTime } or, with { since }, { delta, tickets, ids, serverTime }
export const syncTickets = (since) => api.get('/tickets', { params: since ? { since } : {} }).then((r) => r.data);
export const getTicketById = (id) => api.get(`/tickets/${encodeURIComponent(id)}`).then((r) => r.data.ticket);
export const createTicket = (formData) => api.post('/tickets', formData).then((r) => r.data.ticket);
// Citizen severity vote: level = 'minor' | 'moderate' | 'urgent' | 'critical'
export const voteTicket = (id, level) => api.post(`/tickets/${id}/vote`, { level }).then((r) => r.data);
// Worker job requests (admin approves / declines)
export const requestClaim = (id, note = '') => api.post(`/tickets/${id}/claim`, { note }).then((r) => r.data.ticket);
export const withdrawClaim = (id) => api.delete(`/tickets/${id}/claim`).then((r) => r.data.ticket);
export const approveClaim = (id, workerId) => api.put(`/tickets/${id}/claim/${workerId}/approve`).then((r) => r.data.ticket);
export const rejectClaim = (id, workerId, reason = '') => api.put(`/tickets/${id}/claim/${workerId}/reject`, { reason }).then((r) => r.data.ticket);
export const assignTicket = (id, body = {}) => api.put(`/tickets/${id}/assign`, body).then((r) => r.data.ticket);
export const autoAssignTickets = () => api.post('/tickets/auto-assign').then((r) => r.data);
export const startTicket = (id, gps = {}) => api.put(`/tickets/${id}/start`, gps).then((r) => r.data.ticket);
export const updateGear = (id, items) => api.put(`/tickets/${id}/gear`, { items }).then((r) => r.data.ticket);
export const respondEscalation = (id, escalationId, response) =>
  api.put(`/tickets/${id}/escalations/${escalationId}`, { response }).then((r) => r.data.ticket);
export const completeTicket = (id, formData) => api.put(`/tickets/${id}/complete`, formData).then((r) => r.data.ticket);
export const resolveTicket = (id, rating, feedbackText) =>
  api.put(`/tickets/${id}/resolve`, { rating, feedbackText }).then((r) => r.data.ticket);
export const reopenTicket = (id, reason) => api.put(`/tickets/${id}/reopen`, { reason }).then((r) => r.data.ticket);
// body: { spam: true } (admin) removes it as fake / spam and gives the reporter a strike
export const deleteTicket = (id, body = {}) => api.delete(`/tickets/${id}`, { data: body }).then((r) => r.data);
export const escalateTicket = (id, payload) => api.post(`/tickets/${id}/escalate`, payload).then((r) => r.data.ticket);
export const remindWorker = (id) => api.post(`/tickets/${id}/remind`).then((r) => r.data.ticket);
