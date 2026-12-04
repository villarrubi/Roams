import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { securityHeaders } from './backend/http.js';

const directory = (path) => fileURLToPath(new URL(path, import.meta.url));
const panelPolicy = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "font-src 'self'",
  "connect-src 'self' https://open.er-api.com/v6/latest/EUR",
  "worker-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');
const panelHeaders = {
  ...securityHeaders,
  'Content-Security-Policy': `${panelPolicy}; frame-ancestors 'none'`,
};
const proxy = {
  '/api/': {
    target: process.env.API_ORIGIN || 'http://127.0.0.1:3001',
    rewrite: (path) => path.slice('/api'.length),
  },
};

export default defineConfig({
  root: directory('./frontend/'),
  plugins: [
    {
      name: 'politica-html-estatico',
      apply: 'build',
      transformIndexHtml() {
        return [
          {
            tag: 'meta',
            attrs: { 'http-equiv': 'Content-Security-Policy', content: panelPolicy },
            injectTo: 'head-prepend',
          },
        ];
      },
    },
  ],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    cors: false,
    headers: {
      ...panelHeaders,
      // Vite inserta las hojas de estilo en el documento durante la recarga en desarrollo.
      'Content-Security-Policy': `${panelHeaders['Content-Security-Policy']}; style-src-elem 'self' 'unsafe-inline'`,
    },
    fs: { allow: ['frontend', 'shared', 'node_modules'].map((name) => directory(`./${name}`)) },
    proxy,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
    cors: false,
    headers: panelHeaders,
    proxy,
  },
  build: { outDir: directory('./dist/'), emptyOutDir: true },
});
