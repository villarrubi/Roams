import { OperatorError } from '../shared/errors.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { userInfo } from 'node:os';
import { credentialFile, loadProtected, saveProtected } from './admin-credential-file.js';
import { demoAccounts } from './staff-store.js';

function validateOrigin(value) {
  const url = URL.parse(value);
  if (
    !url ||
    url.origin !== value ||
    !(url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === 'localhost'))
  )
    throw new OperatorError(
      'Indica el origen exacto del panel con HTTPS o http://localhost y su puerto.',
    );
  return value;
}
export function loadStaffConfig(database) {
  const raw = loadProtected(`${credentialFile(database)}.staff`);
  if (raw === null) return null;
  return parseStaffConfig(raw);
}
export function parseStaffConfig(raw) {
  let config;
  try {
    config = JSON.parse(raw);
  } catch {
    throw new OperatorError('La configuración protegida de las cuentas está dañada.');
  }
  if (typeof config?.origin !== 'string' || typeof config.key !== 'string')
    throw new OperatorError('La configuración protegida de las cuentas está incompleta.');
  validateOrigin(config.origin);
  if (!/^[a-f0-9]{64}$/.test(config.key))
    throw new OperatorError('La clave de auditoría no es válida.');
  return { origin: config.origin, key: config.key };
}
export function systemEvent(store, key, operation, target) {
  store.audit.append(key, {
    actor: `so:${userInfo().username}`,
    role: 'system',
    requestId: randomUUID(),
    operation,
    target,
    outcome: 'ok',
  });
}
export function setupAccounts(store, database, origin, initialPasswords = new Map()) {
  validateOrigin(origin);
  store.write(() => {
    let config = loadStaffConfig(database);
    if (config && config.origin !== origin)
      throw new OperatorError('Esta instalación ya tiene otro origen configurado.');
    if (store.audit.active()) {
      if (!config) throw new OperatorError('Falta la clave original de auditoría.');
      store.audit.verify(config.key);
      return;
    }
    if (!config) {
      config = { origin, key: randomBytes(32).toString('hex') };
      saveProtected(`${credentialFile(database)}.staff`, config);
    }
    store.audit.initialize(config.key);
    store.staff.initialize();
    for (const [login] of demoAccounts) {
      systemEvent(store, config.key, 'crear_cuenta', login);
      if (initialPasswords.has(login)) {
        store.staff.setPassword(
          login,
          initialPasswords.get(login),
          store.staff.get(login).generation,
        );
        systemEvent(store, config.key, 'clave', login);
      }
    }
  });
}
