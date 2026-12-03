import { resolve } from 'node:path';
import { createApi } from './api.js';
import { openStore } from './store.js';

const port = Number(process.env.PORT ?? 3001);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  throw new Error('PORT debe ser un puerto entre 0 y 65535.');
}
const host = process.env.HOST ?? '127.0.0.1';
const store = openStore(process.env.DB_PATH ?? resolve('data', 'saas-o-matic.sqlite'));
const server = createApi(store);
server.once('close', () => store.close());
server.listen(port, host, () => {
  console.info(`API disponible en http://${host}:${server.address().port}`);
});
process.once('SIGINT', () => server.close());
process.once('SIGTERM', () => server.close());
