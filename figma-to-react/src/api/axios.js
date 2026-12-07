import axios from 'axios';

export const TOKEN_KEY = 'mcms_token';
export const ROLE_KEY = 'mcms_role';

// "Keep me signed in" -> localStorage (survives browser restarts); otherwise sessionStorage
export const getToken = () => localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
export const setToken = (token, remember = true) => {
  clearToken();
  (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
};
// Swaps in a new token, keeping the user's "keep me signed in" choice (same storage as before)
export const replaceToken = (token) => {
  const remembered = Boolean(localStorage.getItem(TOKEN_KEY));
  setToken(token, remembered);
};
export const clearToken = () => {
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(ROLE_KEY);
};

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  headers: { 'Content-Type': 'application/json' },
});

// Attach the JWT from localStorage to every request
api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  // Let the browser set the multipart boundary for file uploads
  if (config.data instanceof FormData) delete config.headers['Content-Type'];
  return config;
});

// Expired/invalid session: clear it and send the user back to login
api.interceptors.response.use(
  (res) => res,
  (error) => {
    const status = error.response?.status;
    const url = error.config?.url || '';
    if (status === 401 && getToken() && !url.startsWith('/auth/login')) {
      clearToken();
      if (!window.location.pathname.startsWith('/login')) window.location.assign('/login');
    }
    return Promise.reject(error);
  }
);

// Human-readable message from an axios error
export const getErrorMessage = (error, fallback = 'Something went wrong. Please try again.') => {
  if (error?.response?.data?.message) return error.response.data.message;
  if (error?.code === 'ERR_NETWORK') return 'Cannot reach the MCMS server. Make sure the backend is running on port 5000.';
  return error?.message || fallback;
};

const IMAGE_BASE = (import.meta.env.VITE_IMAGE_BASE_URL || 'http://localhost:5000').replace(/\/$/, '');

// Turns server-relative upload paths (/uploads/x.jpg) into absolute URLs
export const resolveImageUrl = (url) => (url && url.startsWith('/uploads/') ? `${IMAGE_BASE}${url}` : url);

export default api;
