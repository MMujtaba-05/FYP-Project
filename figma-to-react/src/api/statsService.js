import api from './axios';

// Admin: live system overview (System Settings)
export const getSystemOverview = () => api.get('/stats/system').then((r) => r.data);

// Public headline numbers (no login needed)
export const getPublicStats = () => api.get('/stats/public').then((r) => r.data);

// Downloads the audit export as a JSON file
export const downloadAuditExport = async () => {
  const res = await api.get('/stats/export', { responseType: 'blob' });
  const disposition = res.headers['content-disposition'] || '';
  const name = /filename="([^"]+)"/.exec(disposition)?.[1] || 'mcms-audit.json';
  const url = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};
