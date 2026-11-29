import axios from 'axios';

const host = typeof window !== 'undefined' ? window.location.hostname || 'localhost' : 'localhost';
const local = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';

export const API_ORIGIN = (
  local ? `http://${host}:5000` : import.meta.env.VITE_API_BASE || ''
).replace(/\/$/, '');

export const PUBLIC_WEB_ORIGIN = (
  import.meta.env.VITE_PUBLIC_WEB_ORIGIN || 'https://zenithflix-stream.vercel.app'
).replace(/\/$/, '');

const TOKEN_KEY = 'zf_admin_token';
const ADMIN_KEY = 'zf_admin_profile';

export const getToken = () => localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || '';
export const setSession = (token, admin) => {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(ADMIN_KEY, JSON.stringify(admin));
  sessionStorage.setItem(TOKEN_KEY, token);
  sessionStorage.setItem(ADMIN_KEY, JSON.stringify(admin));
};
export const clearSession = () => {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(ADMIN_KEY);
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(ADMIN_KEY);
};
export const getStoredAdmin = () => {
  try {
    return JSON.parse(localStorage.getItem(ADMIN_KEY) || sessionStorage.getItem(ADMIN_KEY) || 'null');
  } catch {
    return null;
  }
};

export const hasPerm = (admin, perm) => Array.isArray(admin?.permissions) && admin.permissions.includes(perm);

const http = axios.create({
  baseURL: `${API_ORIGIN}/api/admin`,
  timeout: 15000,
});

http.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

http.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && !err.config?.url?.endsWith('/login')) {
      clearSession();
      window.dispatchEvent(new Event('zf-admin-unauthorized'));
    }
    return Promise.reject(err);
  }
);

export const adminApi = {
  login: (email, password) => http.post('/login', { email, password }).then((r) => r.data),
  logout: () => http.post('/logout').then((r) => r.data),
  me: () => http.get('/me').then((r) => r.data),
  dashboard: () => http.get('/dashboard').then((r) => r.data),
  users: (params) => http.get('/users', { params }).then((r) => r.data),
  userDetails: (id) => http.get(`/users/${id}`).then((r) => r.data),
  setUserStatus: (id, status, reason) => http.patch(`/users/${id}/status`, { status, reason }).then((r) => r.data),
  setUserRole: (id, role) => http.patch(`/users/${id}/role`, { role }).then((r) => r.data),
  groups: (params) => http.get('/groups', { params }).then((r) => r.data),
  groupDetails: (id) => http.get(`/groups/${id}`).then((r) => r.data),
  setGroupStatus: (id, status, reason) => http.patch(`/groups/${id}/status`, { status, reason }).then((r) => r.data),
  reports: (params) => http.get('/reports', { params }).then((r) => r.data),
  updateReport: (id, payload) => http.patch(`/reports/${id}`, payload).then((r) => r.data),
  deleteReport: (id) => http.delete(`/reports/${id}`).then((r) => r.data),
  auditLogs: (params) => http.get('/audit-logs', { params }).then((r) => r.data),
  settings: () => http.get('/settings').then((r) => r.data),
  clearCache: () => http.post('/settings/cache/clear').then((r) => r.data),
  serverHealth: () => http.get('/servers/health', { timeout: 30000 }).then((r) => r.data),
  siteState: () => http.get('/site-state').then((r) => r.data),
  setMaintenance: (payload) => http.patch('/site-state/maintenance', payload).then((r) => r.data),
  setSiteConfig: (payload) => http.patch('/site-state/config', payload).then((r) => r.data),
  pushUpdate: () => http.post('/site-state/push-update').then((r) => r.data),
  toggleServer: (id, enabled) => http.patch(`/servers/${id}/toggle`, { enabled }).then((r) => r.data),
  deleteGroup: (id) => http.delete(`/groups/${id}`).then((r) => r.data),
  announceGroup: (id, message) => http.post(`/groups/${id}/announce`, { message }).then((r) => r.data),
};

export default http;
