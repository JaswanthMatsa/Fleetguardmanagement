import axios from 'axios';
import { API_URL } from '../lib/backend';

const api = axios.create({ baseURL: API_URL, timeout: 75_000 }); // long enough for a sleeping server and for the copilot

export const signOut = () => {
  const door = localStorage.getItem('user')?.includes('"GUEST"') ? '/welcome' : '/login';
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  if (!['/login', '/signup', '/welcome'].includes(window.location.pathname)) window.location.href = door;
};

/** Renews a session that is more than six hours old, so a long shift is never signed out mid-trip. */
export const keepSignedIn = async () => {
  const token = localStorage.getItem('token');
  if (!token) return;
  try {
    const { iat } = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (Date.now() / 1000 - iat < 6 * 3600) return;
    const { data } = await api.post('/auth/refresh');
    if (localStorage.getItem('token') !== token) return; // signed out or switched user meanwhile
    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));
  } catch { /* offline: try again later */ }
};

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// 401 = session over. 403 only means this role can't do that, so stay signed in.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && !error.config?.url?.includes('/auth/login')) signOut();
    if (error.response?.status === 403 && localStorage.getItem('user')?.includes('"GUEST"')) window.dispatchEvent(new Event('need-account'));
    return Promise.reject(error);
  }
);

export const errorText = (e: any): string => e?.response?.data?.error || 'Something went wrong';

/** Fetches a file with the session token and saves it. */
export const download = async (url: string, filename: string) => {
  const { data } = await api.get(url, { responseType: 'blob' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(data), download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

export default api;
