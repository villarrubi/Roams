import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const directory = (path) => fileURLToPath(new URL(path, import.meta.url));
const proxy = {
  '/api': {
    target: process.env.API_ORIGIN || 'http://127.0.0.1:3001',
    rewrite: (path) => path.replace(/^\/api\b/, ''),
  },
};

export default defineConfig({
  root: directory('./frontend/'),
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    fs: { allow: ['frontend', 'shared', 'node_modules'].map((name) => directory(`./${name}`)) },
    proxy,
  },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true, proxy },
  build: { outDir: directory('./dist/'), emptyOutDir: true },
});
