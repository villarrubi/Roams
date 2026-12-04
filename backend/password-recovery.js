import { randomBytes } from 'node:crypto';
import { readEmail } from '../shared/customer-validation.js';
import { FieldError } from '../shared/errors.js';
import { makeStaffVerifier } from './admin-password.js';
import { demoAccounts, demoEmail, hashText } from './staff-store.js';
import { HttpError } from './http.js';

const invalidLink = () =>
  new HttpError(400, 'token', 'El enlace ha caducado o ya no es válido. Solicita otro.');

export function passwordRecovery(store, { key, origin }, mailer, record, log) {
  const resets = store.passwordResets;
  let closed = false;
  let pendingResets = 0;
  async function deliver(value, source) {
    if (closed || !mailer) return;
    let email;
    try {
      email = readEmail(value).toLowerCase();
    } catch (error) {
      if (error instanceof FieldError) return;
      throw error;
    }
    const delivery = store.write(() => {
      if (!resets.reserve(key, email, source)) return;
      const account = store.staff.byEmail(email);
      if (!account?.enabled || !account.passwordVerifier) return;
      if (demoAccounts.some(([login]) => account.login === login && email === demoEmail(login)))
        return;
      const token = randomBytes(32).toString('base64url');
      const digest = hashText(token);
      resets.issue(digest, account);
      return { recipient: account.email, token, digest };
    });
    if (!delivery) return;
    const { recipient, token, digest } = delivery;
    try {
      await mailer.send(recipient, new URL(`/#/restablecer/${token}`, origin).href);
    } catch (error) {
      if (!closed) store.write(() => resets.remove(digest));
      throw error;
    }
  }
  function accountFor(digest) {
    const login = resets.login(digest);
    if (!login) throw invalidLink();
    return store.staff.get(login);
  }
  return {
    queue(email, source, requestId) {
      // La consulta de la cuenta y cualquier espera de SMTP ocurren después de responder.
      setImmediate(() => {
        deliver(email, source).catch(() =>
          log(JSON.stringify({ operation: 'enviar_recuperacion', requestId, outcome: 'fallido' })),
        );
      });
    },
    async reset({ token, newPassword }, requestId) {
      if (typeof token !== 'string' || token.length !== 43 || !/^[\w-]+$/.test(token))
        throw invalidLink();
      const digest = hashText(token);
      const previousVerifier = store.read(() => accountFor(digest).passwordVerifier);
      if (pendingResets >= 4)
        throw new HttpError(
          429,
          'access',
          'Hay varios cambios en curso. Inténtalo en unos segundos.',
        );
      pendingResets++;
      try {
        const verifier = await makeStaffVerifier(newPassword, {
          field: 'newPassword',
          previousVerifier,
        });
        store.write(() => {
          const account = accountFor(digest);
          store.staff.setPassword(account.login, verifier, account.generation);
          store.loginAttempts.clearAccount(key, account.email);
          resets.revoke(account.login);
          record(account, 'restablecer_contrasena', requestId);
        });
      } finally {
        pendingResets--;
      }
    },
    close() {
      closed = true;
      mailer?.close?.();
    },
  };
}
