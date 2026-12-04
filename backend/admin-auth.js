import { randomBytes } from 'node:crypto';
import { matchesPassword } from './admin-password.js';
import { HttpError } from './http.js';

const sessionAge = 30 * 60_000;
const retryWindow = 5 * 60_000;
const loopback = new Set(['127.0.0.1', 'localhost', '::1', '[::1]', '::ffff:127.0.0.1']);

export function localRequest(request) {
  const origin = request.headers.origin;
  const browser = origin === undefined ? null : URL.parse(origin);
  if (
    origin !== undefined &&
    (!browser || !['http:', 'https:'].includes(browser.protocol) || browser.origin !== origin)
  )
    return false;
  const target = URL.parse(`${browser?.protocol ?? 'http:'}//${request.headers.host}`);
  return (
    loopback.has(request.socket.remoteAddress) &&
    loopback.has(target?.hostname) &&
    (!browser || browser.host === target.host)
  );
}

export function adminAccess(verifier) {
  const sessions = new Map();
  const failures = new Map();
  let pending = 0;
  function requireEnabled() {
    if (!verifier)
      throw new HttpError(503, 'access', 'El acceso administrativo no está configurado en la API.');
  }
  return {
    async login(value, address) {
      requireEnabled();
      const now = Date.now();
      for (const [ip, entry] of failures)
        if (!entry.pending && entry.until <= now) failures.delete(ip);
      for (const [key, until] of sessions) if (until <= now) sessions.delete(key);
      const entry = failures.get(address) ?? { count: 0, pending: 0, until: now + retryWindow };
      if (entry.count + entry.pending >= 8)
        throw new HttpError(429, 'password', 'Demasiados intentos. Espera cinco minutos.');
      if (pending >= 4)
        throw new HttpError(
          429,
          'password',
          'Hay varios accesos en curso. Vuelve a intentarlo en unos segundos.',
        );
      failures.set(address, entry);
      pending++;
      entry.pending++;
      try {
        if (!(await matchesPassword(value, verifier))) {
          entry.count++;
          throw new HttpError(401, 'password', 'Clave de administración incorrecta.');
        }
        entry.count = 0;
      } finally {
        pending--;
        entry.pending--;
        if (!entry.count && !entry.pending) failures.delete(address);
      }
      const token = randomBytes(32).toString('base64url');
      sessions.set(token, now + sessionAge);
      return { token, expiresInMs: sessionAge };
    },
    require(header) {
      requireEnabled();
      const token = /^Bearer ([\w-]{43})$/.exec(header ?? '')?.[1];
      if (!(sessions.get(token) > Date.now())) {
        sessions.delete(token);
        throw new HttpError(401, 'access', 'Inicia sesión para continuar.');
      }
      return token;
    },
    logout(token) {
      sessions.delete(token);
    },
  };
}
