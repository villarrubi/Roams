import { resolve } from 'node:path';
import { once } from 'node:events';
import { OperatorError } from '../shared/errors.js';
import { reportCommandFailure } from './command.js';
import { createApi } from './api.js';
import { openStore } from './store.js';
import { loadStaffConfig, setupAccounts } from './staff-config.js';
import { createResetMailer } from './reset-mailer.js';
import { createCensusVerifier } from './aeat-census.js';

export function startServer(database, verifier, { useCensus = true } = {}) {
  const port = Number(process.env.PORT ?? 3001);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new OperatorError('PORT debe ser un puerto entre 0 y 65535.');
  }
  const host = process.env.HOST ?? '127.0.0.1';
  const store = openStore(database);
  try {
    let config = null;
    if (database !== ':memory:') {
      config = loadStaffConfig(database);
      if (!config && !store.audit.active()) {
        setupAccounts(store, database, process.env.ROAMS_ORIGIN ?? 'http://localhost:5173');
        config = loadStaffConfig(database);
      }
    } else if (!verifier)
      throw new OperatorError('Las cuentas personales requieren una base persistente.');
    const mailer = config && createResetMailer(process.env);
    if (config && !mailer) console.info('Recuperación por correo pendiente de configuración SMTP.');
    const census = config && useCensus ? createCensusVerifier(process.env) : null;
    const server = createApi(store, console.info, verifier, config, mailer, census);
    const shutdown = () => server.close();
    function stopOnError(error) {
      reportCommandFailure('La API se ha detenido por un fallo del servidor HTTP.', error);
      if (server.listening) shutdown();
    }
    function release() {
      server.off('close', release);
      server.off('error', release);
      server.off('error', stopOnError);
      process.off('SIGINT', shutdown);
      process.off('SIGTERM', shutdown);
      store.close();
    }
    server.once('error', release);
    server.once('close', release);
    server.listen(port, host, () => {
      server.off('error', release);
      server.on('error', stopOnError);
      process.once('SIGINT', shutdown);
      process.once('SIGTERM', shutdown);
      console.info(`API disponible en http://${host}:${server.address().port}`);
    });
    return server;
  } catch (error) {
    store.close();
    throw error;
  }
}

if (import.meta.main) {
  const database = process.env.DB_PATH ?? resolve('data', 'saas-o-matic.sqlite');
  try {
    await once(startServer(database), 'listening');
  } catch (error) {
    reportCommandFailure('No se pudo iniciar la API.', error);
  }
}
