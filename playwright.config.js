import { defineConfig, devices } from '@playwright/test';
import { randomBytes } from 'node:crypto';

const api = 'http://127.0.0.1:4311';
const web = 'http://127.0.0.1:4312';
const dev = 'http://127.0.0.1:4313';
process.env.ROAMS_E2E_PASSWORD ??= randomBytes(24).toString('hex');

export default defineConfig({
  testDir: './tests/e2e',
  use: { baseURL: web, trace: 'retain-on-failure' },
  projects: [
    { name: 'escritorio', use: { ...devices['Desktop Chrome'], locale: 'es-ES' } },
    { name: 'movil', use: { ...devices['Pixel 7'], locale: 'es-ES' } },
    {
      name: 'desarrollo',
      grep: /@directorio/,
      use: { ...devices['Desktop Chrome'], baseURL: dev },
    },
  ],
  webServer: [
    {
      command: 'node tests/fixtures/browser-api.js',
      env: {
        HOST: '127.0.0.1',
        PORT: '4311',
      },
      url: `${api}/customers`,
    },
    {
      command: 'npm run preview -- --port 4312',
      env: { API_ORIGIN: api },
      url: web,
    },
    {
      command: 'npm run dev:web -- --port 4313',
      env: { API_ORIGIN: api },
      url: dev,
    },
  ],
});
