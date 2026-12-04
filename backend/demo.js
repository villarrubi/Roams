import { once } from 'node:events';
import { resolve } from 'node:path';
import { startServer } from './server.js';
import { openStore } from './store.js';
import { setupAccounts } from './staff-config.js';
import { demoAccounts } from './staff-store.js';
import { makeStaffVerifier } from './admin-password.js';
import { reportCommandFailure } from './command.js';

async function runDemo() {
  process.env.HOST = '127.0.0.1';
  process.env.PORT = '3011';
  process.env.API_ORIGIN = 'http://127.0.0.1:3011';
  process.env.ROAMS_ORIGIN = 'http://localhost:5183';
  const database = resolve('data', 'roams-demo.sqlite');
  const store = openStore(database);
  try {
    if (!store.audit.active()) {
      const verifiers = new Map();
      for (const [login] of demoAccounts) {
        const firstName = login.split('.')[0];
        verifiers.set(login, await makeStaffVerifier(firstName, { demoOnly: true }));
      }
      setupAccounts(store, database, process.env.ROAMS_ORIGIN, verifiers);
    }
  } finally {
    store.close();
  }
  const api = startServer(database, undefined, { useCensus: false });
  await once(api, 'listening');
  const closed = new Promise((resolve) => api.once('close', resolve));
  try {
    const { preview } = await import('vite');
    const web = await preview({ preview: { host: '127.0.0.1', port: 5183, strictPort: true } });
    if (api.listening) console.info('Demo de Roams disponible en http://localhost:5183/#/clientes');
    await closed;
    await web.close();
  } catch (error) {
    if (api.listening) api.close();
    throw error;
  }
}

try {
  await runDemo();
} catch (error) {
  reportCommandFailure('No se pudo iniciar la demo.', error);
}
