import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setImmediate as nextTurn } from 'node:timers/promises';
import test from 'node:test';
import nodemailer from 'nodemailer';
import { createApi } from '../backend/api.js';
import { makeStaffVerifier, makeVerifier } from '../backend/admin-password.js';
import { openStore } from '../backend/store.js';
import { hashText } from '../backend/staff-store.js';
import { createResetMailer } from '../backend/reset-mailer.js';
import { readStaffPassword } from '../shared/password-policy.js';
import { recoveryNotice } from '../shared/password-recovery.js';

const origin = 'https://panel.example.test';
const email = 'titular@example.test';
const password = () => `Ár9!${randomBytes(18).toString('hex')}`;

test('la política valida cada requisito, admite Unicode y cuenta caracteres completos', async () => {
  for (const invalid of [
    `Ab3!${'x'.repeat(11)}`,
    `Ab3!${'x'.repeat(253)}`,
    'solo-minusculas1234!',
    'SOLO-MAYUSCULAS1234!',
    'Sin números ni cifras!',
    'Sin símbolos con 1234',
    null,
  ]) {
    assert.throws(
      () => readStaffPassword(invalid),
      (e) => e.field === 'password',
    );
    await assert.rejects(
      makeStaffVerifier(invalid, { field: 'newPassword' }),
      (e) => e.field === 'newPassword',
    );
  }
  for (const size of [16, 256]) {
    const value = `Áñ٣${'🔐'.repeat(size - 3)}`;
    assert.equal(readStaffPassword(value), value);
  }
});

async function fixture(t, mailer) {
  const dir = mkdtempDisposableSync(join(tmpdir(), 'roams-reset-'));
  const file = join(dir.path, 'cuentas.sqlite');
  const store = openStore(file);
  const inspect = new DatabaseSync(file);
  const key = randomBytes(32).toString('hex');
  const logs = [];
  const previous = randomBytes(18).toString('hex');
  // Un verificador anterior a la política conserva el acceso hasta que el titular lo cambie.
  const verifier = await makeVerifier(previous);
  const login = store.write(() => {
    store.audit.initialize(key);
    store.staff.initialize();
    store.staff.setPassword('alba.demo', verifier, 1);
    store.staff.setEmail('bruno.demo', 'pendiente@example.test');
    const disabled = store.staff.createAccount('bloqueada@example.test', ['sales'], verifier);
    store.staff.disable(disabled);
    return store.staff.createAccount(email, ['audit'], verifier);
  });
  const server = createApi(store, (line) => logs.push(line), null, { key, origin }, mailer);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    inspect.close();
    store.close();
    dir.remove();
  });
  async function send(path, body, bearer) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/auth/${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(bearer && { Authorization: `Bearer ${bearer}` }),
      },
      body: JSON.stringify(body),
    });
    return {
      status: response.status,
      data: await response.json(),
      retry: response.headers.get('retry-after'),
    };
  }
  async function forgot(address) {
    const response = await send('forgot-password', { email: address });
    assert.deepEqual(response, {
      status: 202,
      data: { ok: true, message: recoveryNotice },
      retry: null,
    });
    await nextTurn();
  }
  return { store, inspect, key, logs, login, previous, send, forgot };
}

test('la petición es indistinguible con direcciones desconocidas, inactivas o limitadas y con SMTP lento o fallido', async (t) => {
  const messages = [];
  const delivery = Promise.withResolvers();
  const f = await fixture(t, {
    async send(address, url) {
      messages.push({ address, url });
      await delivery.promise;
      throw new Error(`detalle privado ${address} ${url}`);
    },
  });
  for (const address of [
    email.toUpperCase(),
    'nadie@example.test',
    'pendiente@example.test',
    'bloqueada@example.test',
    'alba@roams.com',
    'invalida',
    email,
    email,
    email,
  ])
    await f.forgot(address);
  assert.equal(messages.length, 3);
  assert.ok(messages.every((m) => m.address === email));
  assert.equal(f.inspect.prepare('SELECT count(*) AS n FROM password_reset_tokens').get().n, 3);
  delivery.resolve();
  await nextTurn();
  assert.equal(f.inspect.prepare('SELECT count(*) AS n FROM password_reset_tokens').get().n, 0);
  assert.equal(f.logs.filter((line) => line.includes('enviar_recuperacion')).length, 3);
  await f.forgot(email);
  assert.equal(messages.length, 3);
  assert.equal((await f.send('login', { email, password: f.previous })).status, 200);
  assert.doesNotMatch(f.logs.join(''), /@|detalle privado|restablecer\//);
});

test('solo un canje concurrente cambia la clave, revoca las sesiones y consume los demás enlaces', async (t) => {
  const urls = [];
  const f = await fixture(t, { send: async (_, url) => urls.push(url) });
  const session = (await f.send('login', { email, password: f.previous })).data;
  assert.equal(session.login, f.login);
  await f.forgot(email);
  await f.forgot(email);
  const [token, sibling] = urls.map((url) => {
    assert.ok(url.startsWith(`${origin}/#/restablecer/`));
    return url.split('/').at(-1);
  });
  const stored = f.inspect.prepare('SELECT * FROM password_reset_tokens').all();
  assert.ok(stored.some((row) => row.digest === hashText(token)));
  assert.ok(!JSON.stringify(stored).includes(token));
  const weak = await f.send('reset-password', { token, newPassword: 'sintodoslosrequisitos' });
  assert.equal(weak.status, 422);
  assert.equal(weak.data.errors[0].field, 'newPassword');
  for (let i = 0; i < 8; i++) await f.send('login', { email, password: 'incorrecta' });
  assert.equal((await f.send('login', { email, password: f.previous })).status, 429);
  assert.equal(f.store.staff.get(f.login).passwordChangeRequired, 1);
  const next = password();
  const redeem = (value) => f.send('reset-password', { token: value, newPassword: next });
  const responses = await Promise.all([redeem(token), redeem(token)]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 400]);
  assert.equal(
    f.inspect.prepare("SELECT count(*) AS n FROM login_attempts WHERE state='cleared'").get().n,
    8,
  );
  const invalid = await redeem('incorrecto');
  assert.deepEqual(await redeem(sibling), invalid);
  assert.deepEqual(await redeem(token), invalid);
  assert.equal((await f.send('me', undefined, session.token)).status, 401);
  assert.equal((await f.send('login', { email, password: f.previous })).status, 401);
  assert.equal((await f.send('login', { email, password: next })).data.login, f.login);
  const events = f.store.audit.page(Number.MAX_SAFE_INTEGER).events;
  assert.equal(
    events.filter(
      (e) => e.operation === 'restablecer_contrasena' && e.outcome === 'ok' && e.actor === f.login,
    ).length,
    1,
  );
  const records = f.logs.join('') + JSON.stringify(events);
  for (const secret of [email, token, sibling, next, f.previous])
    assert.ok(!records.includes(secret));
});

test('caducidad, bloqueo y cambio de roles invalidan el enlace, y un fallo de auditoría revierte el cambio', async (t) => {
  const urls = [];
  const f = await fixture(t, { send: async (_, url) => urls.push(url) });
  const next = password();
  async function issue() {
    await f.forgot(email);
    return urls.at(-1).split('/').at(-1);
  }
  const redeem = (token) => f.send('reset-password', { token, newPassword: next });
  const expired = await issue();
  f.inspect.prepare('UPDATE password_reset_tokens SET expiresAtMs=?').run(Date.now());
  const invalid = await redeem(expired);
  assert.equal(invalid.status, 400);
  const priorRoles = await issue();
  f.store.write(() => f.store.staff.setRoles(f.login, ['sales'], '"1"'));
  assert.deepEqual(await redeem(priorRoles), invalid);
  const token = await issue();
  const generation = f.store.staff.get(f.login).generation;
  const mock = t.mock.method(f.store.audit, 'append', () => {
    throw new Error('fallo privado');
  });
  assert.equal((await redeem(token)).status, 503);
  mock.mock.restore();
  assert.equal(f.store.staff.get(f.login).generation, generation);
  assert.equal(f.store.passwordResets.login(hashText(token)), f.login);
  f.store.write(() => f.store.staff.disable(f.login));
  assert.deepEqual(await redeem(token), invalid);
});

test('recuperar la contraseña de administración conserva la llave y exige una firma antes de emitir sesión', async (t) => {
  const messages = [];
  const f = await fixture(t, { send: async (_, url) => messages.push(url) });
  const account = () => f.store.staff.get(f.login);
  f.store.write(() =>
    f.store.staff.setRoles(f.login, ['admin', 'sales'], `"${account().generation}"`),
  );
  const credentials = { email, password: f.previous };
  const invite = () => f.store.write(() => f.store.passkeys.invite(account()));
  const expiredCode = invite();
  f.inspect
    .prepare('UPDATE admin_passkeys SET expiresAtMs=? WHERE login=?')
    .run(Date.now(), f.login);
  assert.equal(
    (await f.send('login', { ...credentials, enrollmentCode: expiredCode })).data.errors[0].field,
    'enrollmentCode',
  );
  const unused = invite();
  const code = invite();
  assert.equal((await f.send('login', { ...credentials, enrollmentCode: unused })).status, 403);
  const start = await f.send('login', { ...credentials, enrollmentCode: code });
  assert.equal(start.status, 202);
  assert.equal(start.data.action, 'register');
  assert.equal(start.data.token, undefined);
  const factor = {
    id: randomBytes(32).toString('base64url'),
    publicKey: randomBytes(64),
    counter: 0,
  };
  f.store.write(() => assert.ok(f.store.passkeys.enroll(f.login, hashText(code), factor)));
  const stale = await f.send('passkey/login', { flow: start.data.flow, response: {} });
  assert.equal(stale.status, 403);
  assert.equal(stale.data.token, undefined);
  for (let i = 0; i < 5; i++) await f.send('login', { email, password: 'incorrecta' });
  const next = password();
  assert.equal(
    (await f.send('required-password', { ...credentials, newPassword: next })).data.errors[0].field,
    'recovery',
  );
  await f.forgot(email);
  const token = messages[0].split('/').at(-1);
  assert.equal((await f.send('reset-password', { token, newPassword: next })).status, 200);
  const second = await f.send('login', { email, password: next });
  assert.equal(second.status, 202);
  assert.equal(second.data.action, 'authenticate');
  assert.equal(second.data.options.allowCredentials[0].id, factor.id);
  assert.equal(second.data.token, undefined);
  assert.equal(
    (await f.send('passkey/login', { flow: second.data.flow, response: {} })).status,
    403,
  );
  assert.throws(invite, /reponer-llave/);
  f.store.write(() => f.store.passkeys.invite(account(), true));
  assert.equal(f.store.passkeys.get(f.login).credentialId, null);
  assert.equal(
    (await f.send('login', { email, password: next })).data.errors[0].field,
    'enrollmentCode',
  );
  const records = JSON.stringify([f.logs, f.store.audit.page(Number.MAX_SAFE_INTEGER)]);
  for (const secret of [unused, code, token, f.previous, next])
    assert.ok(!records.includes(secret));
});

test('el límite por origen se comparte entre conexiones SQLite y expira al cabo de una hora', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const f = await fixture(t, null);
  await f.forgot(email);
  const second = openStore(f.inspect.location());
  try {
    const reserve = (store, i) =>
      store.write(() => store.passwordResets.reserve(f.key, `p${i}@example.test`, '192.0.2.1'));
    for (let i = 0; i < 20; i++) assert.equal(reserve(i % 2 === 0 ? f.store : second, i), true);
    assert.equal(reserve(second, 20), false);
    assert.doesNotMatch(
      JSON.stringify(f.inspect.prepare('SELECT * FROM password_reset_requests').all()),
      /@|192\.0\.2/,
    );
    t.mock.timers.tick(60 * 60_000);
    assert.equal(reserve(second, 20), true);
  } finally {
    second.close();
  }
});

test('el adaptador compone el correo y exige TLS en ambos modos de conexión', async () => {
  assert.equal(createResetMailer({}), null);
  assert.throws(() => createResetMailer({ ROAMS_SMTP_HOST: 'smtp.example.test' }));
  for (const port of ['465', '587']) {
    const sink = nodemailer.createTransport({ jsonTransport: true });
    let message;
    const mailer = createResetMailer(
      {
        ROAMS_SMTP_HOST: 'smtp.example.test',
        ROAMS_SMTP_PORT: port,
        ROAMS_MAIL_FROM: 'avisos@example.test',
      },
      (options) => {
        assert.equal(options.secure, port === '465');
        assert.equal(options.requireTLS, true);
        assert.equal(options.tls.minVersion, 'TLSv1.2');
        return {
          sendMail: async (mail) => {
            message = JSON.parse((await sink.sendMail(mail)).message);
          },
          close: () => sink.close(),
        };
      },
    );
    const url = `${origin}/#/restablecer/${randomBytes(32).toString('base64url')}`;
    await mailer.send(email, url);
    assert.equal(message.to[0].address, email);
    assert.equal(message.from.address, 'avisos@example.test');
    assert.ok(message.text.includes(url));
    assert.match(message.text, /15 minutos/);
    mailer.close();
  }
});
