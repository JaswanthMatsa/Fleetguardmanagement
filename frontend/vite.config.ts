import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const target = env.VITE_BACKEND_URL || 'http://localhost:5000';
  const proxy = { '/api': { target, changeOrigin: true }, '/socket.io': { target, ws: true } };
  return {
    plugins: [react()],
    server: { port: 5173, proxy },
    preview: { port: 4173, proxy },
    build: { chunkSizeWarningLimit: 900 } // three.js, loaded only after the page is usable
  };
});
