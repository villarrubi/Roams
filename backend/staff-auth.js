import { randomBytes } from 'node:crypto';
import { verifyAuthenticationResponse } from '@simplewebauthn/server';
import { makeStaffVerifier, matchesPassword, parseVerifier } from './admin-password.js';
import { operationText } from '../shared/staff-policy.js';
import { HttpError } from './http.js';
import { hashText } from './staff-store.js';
import { localRequest } from './admin-auth.js';
import { isDatabaseBusy } from './database.js';
import { adminPasskeys } from './admin-passkeys.js';

const sessionAge = 30 * 60_000;
const denied = () => new HttpError(401, 'access', 'La sesión no es válida. Vuelve a entrar.');
const invalidApproval = () =>
  new HttpError(403, 'approval', 'Confirma esta operación con tu contraseña.');
const token = () => randomBytes(32).toString('base64url');
const adminRecoveryRequired = () =>
  new HttpError(
    403,
    'recovery',
    'Recupera tu contraseña con el enlace del buzón o pide ayuda al operador del servidor. Tu llave seguirá siendo obligatoria.',
  );

function temporaryEntries() {
  const entries = new Map();
  return {
    put(id, value, age) {
      const now = Date.now();
      for (const [key, entry] of entries) if (entry.until <= now) entries.delete(key);
      if (entries.size >= 4096)
        throw new HttpError(429, 'access', 'Hay demasiadas solicitudes en curso.');
      entries.set(id, { value, until: now + age });
    },
    get(id, consume = false) {
      const entry = entries.get(id);
      if (consume || entry?.until <= Date.now()) entries.delete(id);
      return entry?.until > Date.now() ? entry.value : null;
    },
  };
}

function credential(account) {
  return {
    id: account.credentialId,
    publicKey: Buffer.from(account.publicKey, 'base64url'),
    counter: account.counter,
  };
}
export async function verifyProof(proof, origin) {
  const challenge = Buffer.from(proof.challenge, 'base64url');
  if (challenge.length !== 64 || challenge.subarray(32).toString('hex') !== proof.digest)
    throw invalidApproval();
  const result = await verifyAuthenticationResponse({
    response: proof.assertion,
    expectedOrigin: origin,
    expectedRPID: new URL(origin).hostname,
    expectedChallenge: proof.challenge,
    requireUserVerification: true,
    credential: credential({ ...proof, counter: 0 }),
  });
  if (!result.verified || proof.assertion.id !== proof.credentialId) throw invalidApproval();
}

export function staffAccess(store, { origin, key }) {
  const dummy = { salt: randomBytes(16).toString('hex'), hash: randomBytes(32).toString('hex') };
  const sessions = temporaryEntries();
  let pending = 0;
  const approvals = temporaryEntries();
  const passkeys = adminPasskeys(store, origin, temporaryEntries());
  function current(actor) {
    const account = store.staff.get(actor.login);
    if (
      !account?.enabled ||
      account.passwordChangeRequired ||
      account.generation !== actor.generation ||
      sessions.get(actor.token) !== actor ||
      account.roles.length !== actor.roles.length ||
      account.roles.some((role, index) => role !== actor.roles[index])
    )
      throw denied();
    return account;
  }
  function identify(request) {
    const bearer = /^Bearer ([\w-]{43})$/.exec(request.headers.authorization ?? '')?.[1];
    const actor = sessions.get(bearer);
    if (!actor) throw denied();
    current(actor);
    return actor;
  }
  function record(actor, operation, requestId, more = {}) {
    try {
      store.audit.append(key, {
        actor: actor?.login ?? 'sin_autenticar',
        roles: actor?.roles ?? [],
        operation,
        requestId,
        outcome: 'ok',
        ...more,
      });
    } catch (error) {
      if (error instanceof HttpError || isDatabaseBusy(error)) throw error;
      throw new HttpError(503, 'audit', 'El registro de auditoría no está disponible.', {
        cause: error,
      });
    }
  }
  function session(account) {
    const actor = {
      login: account.login,
      roles: account.roles,
      generation: account.generation,
      token: token(),
    };
    sessions.put(actor.token, actor, sessionAge);
    return { login: actor.login, roles: actor.roles, token: actor.token, expiresInMs: sessionAge };
  }
  async function checkPassword(request, { email, password }, actor, requestId) {
    const account = actor ? current(actor) : store.staff.byEmail(email);
    if (pending >= 4)
      throw new HttpError(
        429,
        'access',
        'Hay varios accesos en curso. Inténtalo en unos segundos.',
      );
    const address = (account?.email ?? email).trim().toLowerCase();
    const attempt = store.write(() =>
      store.loginAttempts.reserve(key, address, request.socket.remoteAddress),
    );
    pending++;
    let settled = false;
    try {
      const verifier = account?.passwordVerifier ? parseVerifier(account.passwordVerifier) : dummy;
      const matches = await matchesPassword(password, verifier);
      const allowedHere =
        !verifier.demoOnly || (new URL(origin).hostname === 'localhost' && localRequest(request));
      if (!matches || !account?.enabled || !account.passwordVerifier || !allowedHere) {
        store.write(() => {
          store.loginAttempts.fail(attempt);
          if (
            !actor &&
            !matches &&
            allowedHere &&
            account?.passwordVerifier &&
            typeof password === 'string' &&
            password.length > 0 &&
            store.staff.noteFailedLogin(account)
          )
            record(null, 'exigir_cambio_contrasena', requestId, {
              resource: 'accounts',
              target: account.login,
            });
        });
        settled = true;
        throw new HttpError(
          actor ? 403 : 401,
          'password',
          actor
            ? 'La contraseña actual es incorrecta.'
            : 'El correo o la contraseña son incorrectos.',
        );
      }
      if (actor) current(actor);
      const latest = store.staff.get(account.login);
      if (!latest?.enabled || latest.generation !== account.generation) throw denied();
      store.write(() => store.loginAttempts.release(attempt));
      settled = true;
      return latest;
    } finally {
      pending--;
      if (!settled) store.write(() => store.loginAttempts.cancel(attempt));
    }
  }
  async function login(request, credentials, requestId) {
    const account = await checkPassword(request, credentials, null, requestId);
    if (account.roles.includes('admin')) {
      if (account.passwordChangeRequired) throw adminRecoveryRequired();
      return passkeys.begin(account, { enrollmentCode: credentials.enrollmentCode });
    }
    let issued;
    try {
      store.write(() => {
        const latest = store.staff.get(account.login);
        if (latest?.generation !== account.generation) throw denied();
        if (latest.passwordChangeRequired)
          throw new HttpError(
            403,
            'passwordChangeRequired',
            'Se han registrado cinco intentos fallidos. Cambia tu contraseña para entrar.',
          );
        record(account, 'iniciar_sesion', requestId);
        issued = session(account);
      });
      return issued;
    } catch (error) {
      if (issued) sessions.get(issued.token, true);
      throw error;
    }
  }
  function grantApproval(actor, digest) {
    current(actor);
    const approval = token();
    approvals.put(approval, { bearer: actor.token, digest }, 60_000);
    return { approval };
  }
  async function confirm(request, actor, { password, digest }) {
    if (typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest)) throw invalidApproval();
    const account = await checkPassword(request, { password }, actor);
    if (account.roles.includes('admin')) return passkeys.begin(account, { actor, digest });
    return grantApproval(actor, digest);
  }
  async function finishPasskey(body, actor, requestId) {
    let issued;
    try {
      const result = await passkeys.finish(body, actor, (account, digest, registered) => {
        if (actor) return grantApproval(actor, digest);
        if (registered) {
          record(account, 'vincular_llave', requestId);
          return { registeredAccount: account };
        }
        record(account, 'iniciar_sesion', requestId);
        issued = session(account);
        return issued;
      });
      // Con atestación «none», el primer acceso exige además una firma de la llave recién registrada.
      if (result.registeredAccount) return passkeys.begin(result.registeredAccount);
      return result;
    } catch (error) {
      if (issued) sessions.get(issued.token, true);
      throw error;
    }
  }
  async function changePassword(request, actor, { email, password, newPassword }, requestId) {
    const account = await checkPassword(request, { email, password }, actor, requestId);
    if (!actor && account.roles.includes('admin')) throw adminRecoveryRequired();
    if (!actor && !account.passwordChangeRequired)
      throw new HttpError(409, 'access', 'Ya puedes entrar con tu contraseña actual.');
    const verifier = await makeStaffVerifier(newPassword, {
      field: 'newPassword',
      previousVerifier: account.passwordVerifier,
    });
    store.write(() => {
      if (actor) current(actor);
      store.staff.setPassword(account.login, verifier, account.generation);
      record(account, 'cambiar_contrasena', requestId);
    });
    if (actor) sessions.get(actor.token, true);
    return { ok: true };
  }
  return {
    identify,
    current,
    record,
    login,
    confirm,
    finishPasskey,
    changePassword,
    logout(actor, requestId) {
      store.write(() => record(actor, 'cerrar_sesion', requestId));
      sessions.get(actor.token, true);
    },
    takeApproval(request, actor, path, body) {
      const entry = approvals.get(request.headers['x-roams-approval'], true);
      const digest = hashText(
        operationText(request.method, path, request.headers['if-match'], body),
      );
      if (!entry || entry.bearer !== actor.token || entry.digest !== digest)
        throw invalidApproval();
      return { method: actor.roles.includes('admin') ? 'password+webauthn' : 'password', digest };
    },
    async verifySignatures({ count, proofs }) {
      try {
        for (const proof of proofs) await verifyProof(proof, origin);
      } catch {
        throw new HttpError(409, 'audit', 'No se ha podido verificar la firma de una operación.');
      }
      return { valid: true, count, signatures: proofs.length };
    },
  };
}
