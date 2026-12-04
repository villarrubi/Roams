import { createHmac, randomUUID } from 'node:crypto';
import { HttpError } from './http.js';

const windowMs = 5 * 60_000;

export function prepareLoginAttempts(db) {
  const expire = db.prepare('DELETE FROM login_attempts WHERE expiresAtMs <= ?');
  const byAccount = db.prepare(
    "SELECT count(*) AS attempts, min(expiresAtMs) AS firstExpiry FROM login_attempts WHERE accountKey=? AND state <> 'cleared'",
  );
  const bySource = db.prepare(
    'SELECT count(*) AS attempts, min(expiresAtMs) AS firstExpiry FROM login_attempts WHERE sourceKey=?',
  );
  const capacity = db.prepare('SELECT count(*) AS attempts FROM login_attempts');
  const insert = db.prepare(
    'INSERT INTO login_attempts(id,accountKey,sourceKey,expiresAtMs) VALUES(?,?,?,?)',
  );
  const markFailed = db.prepare("UPDATE login_attempts SET state='failed' WHERE id=?");
  const release = db.prepare('DELETE FROM login_attempts WHERE id=? RETURNING accountKey');
  const cancel = db.prepare("DELETE FROM login_attempts WHERE id=? AND state='pending'");
  const clearFailures = db.prepare(
    "UPDATE login_attempts SET state='cleared' WHERE accountKey=? AND state='failed'",
  );
  function fingerprint(key, scope, value) {
    return createHmac('sha256', key).update(`login-attempt/${scope}/${value}`).digest('hex');
  }
  return {
    // La reserva se confirma antes de calcular scrypt. Si el proceso cae, caduca por sí sola.
    reserve(key, email, address) {
      const now = Date.now();
      const accountKey = fingerprint(key, 'account', email);
      const sourceKey = fingerprint(key, 'source', address);
      expire.run(now);
      const account = byAccount.get(accountKey);
      const source = bySource.get(sourceKey);
      const until = Math.max(
        account.attempts >= 8 ? account.firstExpiry : 0,
        source.attempts >= 32 ? source.firstExpiry : 0,
      );
      if (until > now) {
        const error = new HttpError(
          429,
          'access',
          'Demasiados intentos. Espera antes de volver a intentarlo.',
        );
        error.retryAfterSeconds = Math.ceil((until - now) / 1000);
        throw error;
      }
      if (capacity.get().attempts >= 4096)
        throw new HttpError(429, 'access', 'Hay demasiadas solicitudes en curso.');
      const id = randomUUID();
      insert.run(id, accountKey, sourceKey, now + windowMs);
      return id;
    },
    fail(id) {
      markFailed.run(id);
    },
    cancel(id) {
      cancel.run(id);
    },
    clearAccount(key, email) {
      clearFailures.run(fingerprint(key, 'account', email));
    },
    release(id) {
      const attempt = release.get(id);
      // Un acierto limpia los fallos anteriores de la cuenta. El límite de red y las verificaciones en curso siguen contando.
      if (attempt) clearFailures.run(attempt.accountKey);
    },
  };
}
