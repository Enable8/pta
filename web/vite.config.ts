import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const target = 'http://127.0.0.1:4320';
const proxy = { target, changeOrigin: true, headers: { origin: target } };
export default defineConfig({
  plugins: [react()],
  server: { host: '127.0.0.1', proxy: { '/api': proxy, '/logos': proxy } },
});
