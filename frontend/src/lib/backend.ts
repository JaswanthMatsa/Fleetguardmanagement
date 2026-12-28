/**
 * Where the backend lives. Locally and in Docker it shares this page's address. On Cloudflare Pages it is a separate
 * Render address, set at build time with VITE_API_URL=https://your-service.onrender.com/api
 */
export const API_URL: string = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
const absolute = /^https?:/.test(API_URL);
export const SOCKET_URL: string = absolute ? new URL(API_URL).origin : import.meta.env.VITE_BACKEND_URL || window.location.origin;
/** True when the backend may be asleep: a free server stops after 15 quiet minutes. */
export const REMOTE = absolute;
