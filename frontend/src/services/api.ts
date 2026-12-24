import axios from 'axios';

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api' });

export const signOut = () => {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  if (window.location.pathname !== '/login') window.location.href = '/login';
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
