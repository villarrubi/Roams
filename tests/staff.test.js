import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../backend/store.js';
import { createApi } from '../backend/api.js';
import { makeStaffVerifier, matchesPassword, parseVerifier } from '../backend/admin-password.js';
import { staffAccess } from '../backend/staff-auth.js';
import { hasRole, canWrite } from '../shared/staff-policy.js';

test('solo una lista de roles y un permiso conocido pueden autorizar una operación', () => {
  for (const roles of [undefined, 'admin', ['administracion'], { roles: ['admin'] }]) {
    assert.equal(hasRole(roles, 'admin'), false);
    assert.equal(canWrite(roles, 'customers', 'DELETE'), false);
  }
  assert.equal(hasRole(['admin'], 'desconocido'), false);
  assert.equal(canWrite(['catalog', 'sales'], 'tariffs', 'PUT'), true);
  assert.equal(canWrite(['catalog', 'sales'], 'customers', 'DELETE'), false);
  assert.equal(canWrite(['admin'], 'customers', 'DELETE'), true);
});

test('el alta persiste correo, roles y verificador juntos y rechaza el correo duplicado', async () => {
  using directory = mkdtempDisposableSync(join(tmpdir(), 'roams-alta-'));
  const file = join(directory.path, 'demo.sqlite');
  const email = 'equipo@example.test';
  const password = `Az9!${randomBytes(18).toString('hex')}`;
  const verifier = await makeStaffVerifier(password);
  const initial = openStore(file);
  let login;
  try {
    initial.write(() => initial.staff.initialize());
    login = initial.write(() => initial.staff.createAccount(email, ['catalog', 'sales'], verifier));
    assert.throws(
      () =>
        initial.write(() => initial.staff.createAccount(email.toUpperCase(), ['admin'], verifier)),
      (e) => e.status === 409 && e.field === 'email',
    );
  } finally {
    initial.close();
  }
  const reopened = openStore(file);
  try {
    const account = reopened.staff.byEmail(email);
    assert.equal(account.login, login);
    assert.deepEqual(account.roles, ['catalog', 'sales']);
    assert.equal(reopened.staff.list().length, 5);
    assert.ok(await matchesPassword(password, parseVerifier(account.passwordVerifier)));
  } finally {
    reopened.close();
  }
});

test('la contraseña corta de demo solo permite acceso local y limita los intentos fallidos', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const store = openStore(':memory:');
  const key = randomBytes(32).toString('hex');
  const verifier = await makeStaffVerifier('muestra', { demoOnly: true });
  const body = { email: 'alba@roams.com', password: 'muestra' };
  const request = {
    socket: { remoteAddress: '127.0.0.1' },
    headers: { host: 'localhost:5183', origin: 'http://localhost:5183' },
  };
  try {
    store.write(() => {
      store.audit.initialize(key);
      store.staff.initialize();
      store.staff.setPassword('alba.demo', verifier, 1);
    });
    const local = staffAccess(store, { key, origin: request.headers.origin });
    const hosted = staffAccess(store, { key, origin: 'https://panel.example.test' });
    const session = await local.login(request, body, 'prueba-local');
    assert.deepEqual(session.roles, ['admin']);
    assert.ok(session.token);
    await assert.rejects(hosted.login(request, body, 'dominio'), (e) => e.status === 401);
    await assert.rejects(
      local.login({ ...request, socket: { remoteAddress: '192.0.2.1' } }, body, 'red'),
      (e) => e.status === 401,
    );
    t.mock.timers.tick(5 * 60_000);
    for (const email of [body.email, 'sin-cuenta@example.test']) {
      const testAccess = staffAccess(store, { key, origin: request.headers.origin });
      for (let i = 0; i < 8; i++)
        await assert.rejects(
          testAccess.login(request, { email, password: 'incorrecta' }, 'intento'),
          (e) => e.status === 401,
        );
      await assert.rejects(
        testAccess.login(request, { ...body, email: email.toUpperCase() }, 'limite'),
        (e) => e.status === 429,
      );
    }
  } finally {
    store.close();
  }
});

test('el servidor admite cuatro verificaciones simultáneas y recupera las plazas al terminar', async () => {
  const store = openStore(':memory:');
  const key = randomBytes(32).toString('hex');
  const origin = 'http://localhost';
  const body = { email: 'bruno@roams.com', password: `Az9!${randomBytes(18).toString('hex')}` };
  const request = {
    socket: { remoteAddress: '127.0.0.1' },
    headers: { host: 'localhost', origin },
  };
  try {
    const verifier = await makeStaffVerifier(body.password);
    store.write(() => {
      store.audit.initialize(key);
      store.staff.initialize();
      store.staff.setPassword('bruno.demo', verifier, 1);
    });
    const access = staffAccess(store, { key, origin });
    const admitted = Array.from({ length: 4 }, (_, i) =>
      access.login(request, body, `fixture-${i}`),
    );
    const limited = assert.rejects(
      access.login(request, body, 'sin-plaza'),
      (error) => error.status === 429,
    );
    const [sessions] = await Promise.all([Promise.all(admitted), limited]);
    assert.equal(new Set(sessions.map((session) => session.token)).size, 4);
    assert.equal((await access.login(request, body, 'plaza-libre')).login, 'bruno.demo');
  } finally {
    store.close();
  }
});

test('el cálculo de altas y accesos comparte capacidad y un rechazo por carga no consume intentos', async () => {
  const store = openStore(':memory:');
  const key = randomBytes(32).toString('hex');
  const email = 'prueba@example.test';
  const password = `Aa1!${randomBytes(18).toString('hex')}`;
  const request = { socket: { remoteAddress: '127.0.0.1' }, headers: { host: 'localhost' } };
  try {
    const verifier = await makeStaffVerifier(password);
    const login = store.write(() => {
      store.audit.initialize(key);
      return store.staff.createAccount(email, ['sales'], verifier);
    });
    const access = staffAccess(store, { key, origin: 'http://localhost' });
    const busy = Promise.all(Array.from({ length: 4 }, () => makeStaffVerifier(password)));
    try {
      for (let i = 0; i < 9; i++)
        await assert.rejects(
          access.login(request, { email, password }, 'prueba'),
          (e) => e.status === 429 && !e.retryAfterSeconds,
        );
    } finally {
      await busy;
    }
    assert.equal((await access.login(request, { email, password }, 'admitido')).login, login);
    assert.equal(store.staff.get(login).passwordChangeRequired, 0);
  } finally {
    store.close();
  }
});

test('las reservas de contraseña se comparten entre conexiones, sobreviven al cierre y caducan', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  using dir = mkdtempDisposableSync(join(tmpdir(), 'roams-intentos-'));
  const file = join(dir.path, 'limites.sqlite');
  const key = randomBytes(32).toString('hex');
  const email = 'pruebas@example.test';
  const ip = '192.0.2.10';
  const reserve = (store, account = email, source = ip) =>
    store.write(() => store.loginAttempts.reserve(key, account, source));
  const one = openStore(file);
  const two = openStore(file);
  try {
    const released = reserve(one);
    two.write(() => two.loginAttempts.release(released));
    for (let i = 0; i < 8; i++) reserve(i % 2 ? one : two);
    assert.throws(
      () => reserve(two, email, '192.0.2.11'),
      (e) => e.status === 429 && e.retryAfterSeconds === 300,
    );
  } finally {
    one.close();
    two.close();
  }
  const reopened = openStore(file);
  try {
    assert.throws(
      () => reserve(reopened),
      (e) => e.status === 429,
    );
    for (let i = 0; i < 24; i++) reserve(reopened, `fixture-${i}`);
    assert.throws(
      () => reserve(reopened, 'otra-fixture'),
      (e) => e.status === 429,
    );
    const raw = new DatabaseSync(file, { readOnly: true });
    try {
      const rows = raw.prepare('SELECT * FROM login_attempts').all();
      assert.equal(rows.length, 32);
      for (const row of rows) {
        assert.match(row.accountKey, /^[a-f0-9]{64}$/);
        assert.match(row.sourceKey, /^[a-f0-9]{64}$/);
      }
    } finally {
      raw.close();
    }
    t.mock.timers.tick(299_999);
    assert.throws(
      () => reserve(reopened),
      (e) => e.status === 429 && e.retryAfterSeconds === 1,
    );
    t.mock.timers.tick(1);
    assert.ok(reserve(reopened));
  } finally {
    reopened.close();
  }
});

test('un acierto limpia los fallos de la cuenta y conserva el límite de red y las reservas pendientes', () => {
  const store = openStore(':memory:');
  const key = randomBytes(32).toString('hex');
  const reserve = (account) =>
    store.write(() => store.loginAttempts.reserve(key, account, 'red de prueba'));
  try {
    const email = 'pruebas@example.test';
    const pending = reserve(email);
    const failure = reserve(email);
    store.write(() => store.loginAttempts.fail(failure));
    const success = reserve(email);
    store.write(() => store.loginAttempts.release(success));
    for (let i = 0; i < 7; i++) reserve(email);
    assert.throws(
      () => reserve(email),
      (error) => error.status === 429,
    );
    store.write(() => store.loginAttempts.release(pending));
    for (let i = 0; i < 24; i++) reserve(`fixture-${i}`);
    assert.throws(
      () => reserve('otra'),
      (error) => error.status === 429,
    );
  } finally {
    store.close();
  }
});

test('los fallos caducan exactamente a los cinco minutos, se comparten por cuenta y la obligación persiste al reiniciar', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  using dir = mkdtempDisposableSync(join(tmpdir(), 'roams-cambio-'));
  const file = join(dir.path, 'cuentas.sqlite');
  const one = openStore(file);
  const two = openStore(file);
  try {
    const verifier = await makeStaffVerifier(`Az1!${randomBytes(18).toString('hex')}`);
    one.write(() => {
      one.staff.initialize();
      one.staff.setPassword('alba.demo', verifier, 1);
      one.staff.setPassword('bruno.demo', verifier, 1);
    });
    const account = one.staff.get('alba.demo');
    const fail = (store, a = account) => store.write(() => store.staff.noteFailedLogin(a));
    assert.equal(fail(one), false);
    t.mock.timers.tick(300_000);
    for (let i = 0; i < 4; i++) assert.equal(fail(i % 2 ? one : two), false);
    assert.equal(one.staff.get('alba.demo').passwordChangeRequired, 0);
    assert.equal(fail(two, two.staff.get('bruno.demo')), false);
    assert.equal(fail(two), true);
    assert.equal(fail(one), false);
    assert.equal(two.staff.get('bruno.demo').passwordChangeRequired, 0);
  } finally {
    one.close();
    two.close();
  }
  const reopened = openStore(file);
  try {
    const account = reopened.staff.get('alba.demo');
    assert.equal(account.passwordChangeRequired, 1);
    const next = await makeStaffVerifier(`Az2!${randomBytes(18).toString('hex')}`);
    reopened.write(() => reopened.staff.setPassword(account.login, next, account.generation));
    const current = reopened.staff.get(account.login);
    assert.equal(current.passwordChangeRequired, 0);
    reopened.write(() => {
      for (let i = 0; i < 5; i++) assert.equal(reopened.staff.noteFailedLogin(account), false);
      assert.equal(reopened.staff.noteFailedLogin(current), false);
    });
  } finally {
    reopened.close();
  }
});

test('las asignaciones acumulan permisos, conservan un maestro y detectan una revisión obsoleta', () => {
  const store = openStore(':memory:');
  try {
    store.write(() => store.staff.initialize());
    const change = (login, roles, revision = '"1"') =>
      store.write(() => store.staff.setRoles(login, roles, revision));
    assert.throws(() => change('alba.demo', ['sales']), /otra cuenta/);
    assert.throws(() => store.write(() => store.staff.disable('alba.demo')), /otra cuenta/);
    for (const roles of [[], ['desconocido'], ['admin', 'admin']])
      assert.throws(() => change('bruno.demo', roles), /roles válidos/);
    change('bruno.demo', ['catalog', 'admin']);
    assert.throws(() => change('bruno.demo', ['sales']), /Recarga/);
    change('alba.demo', ['catalog', 'sales']);
    assert.deepEqual(store.staff.get('alba.demo').roles, ['catalog', 'sales']);
    assert.deepEqual(store.staff.get('bruno.demo').roles, ['admin', 'catalog']);
  } finally {
    store.close();
  }
});

test('la auditoría filtra todo el historial y conserva el orden al paginar mientras entran eventos', () => {
  const store = openStore(':memory:');
  const key = randomBytes(32).toString('hex');
  const append = (operation, extra = {}) =>
    store.audit.append(key, { operation, outcome: 'ok', ...extra });
  const first = Number.MAX_SAFE_INTEGER;
  try {
    store.write(() => {
      store.audit.initialize(key);
      append('admin_PUT_tariffs', { actor: 'carla.demo', target: 7, requestId: 'ref-unica' });
      append('asignar_roles');
      append('asignar_roles', { outcome: 'rechazado' });
      append('evento_antiguo');
      for (let i = 0; i < 44; i++) append('administracion');
    });
    const { counts, snapshot, events, next } = store.audit.page(first, {
      scope: 'changes',
      limit: 1,
    });
    assert.deepEqual(counts, { changes: 2, activity: 44, denied: 1, all: 48 });
    assert.deepEqual(
      events.map((e) => e.seq),
      [2],
    );
    store.write(() => append('crear_cuenta'));
    const older = store.audit.page(next, { scope: 'changes', limit: 1, snapshot });
    assert.equal(older.events[0].seq, 1);
    assert.equal(older.next, null);
    assert.deepEqual(older.counts, counts);
    assert.equal(
      store.audit.page(first, { scope: 'changes', snapshot, limit: 1 }).events[0].seq,
      2,
    );
    const latest = store.audit.page(first);
    assert.equal(latest.events.length, 40);
    assert.equal(latest.counts.all, 49);
    assert.equal(store.audit.page(latest.next).events.length, 9);
    for (const q of ['edicion de tarifa', 'CARLA', 'ref-unica', '#1']) {
      const found = store.audit.page(first, { q });
      assert.equal(found.counts.all, 1);
      assert.equal(found.events[0].title, 'Edición de tarifa');
    }
    assert.equal(store.audit.page(first, { scope: 'denied' }).events[0].seq, 3);
    assert.equal(store.audit.page(first, { q: 'evento_antiguo' }).counts.all, 1);
    assert.equal(store.audit.page(first, { q: 'desconocido' }).counts.all, 0);
    assert.equal(store.audit.verify(key).count, 49);
  } finally {
    store.close();
  }
});

test('el historial personal limita los eventos, los recuentos y la paginación al actor', () => {
  const store = openStore(':memory:');
  const key = randomBytes(32).toString('hex');
  const first = Number.MAX_SAFE_INTEGER;
  const mine = (before, options = {}) =>
    store.audit.page(before, { actorLogin: 'bruno.demo', limit: 1, ...options });
  try {
    store.write(() => {
      store.audit.initialize(key);
      store.audit.append(key, { actor: 'bruno.demo', operation: 'iniciar_sesion', outcome: 'ok' });
      store.audit.append(key, {
        actor: 'alba.demo',
        target: 'bruno.demo',
        operation: 'asignar_roles',
        outcome: 'ok',
      });
      store.audit.append(key, {
        actor: 'bruno.demo',
        operation: 'administracion',
        outcome: 'rechazado',
      });
      store.audit.append(key, {
        actor: 'sin_autenticar',
        operation: 'iniciar_sesion',
        outcome: 'rechazado',
      });
    });
    const page = mine(first);
    assert.deepEqual(page.counts, { all: 2, activity: 1, changes: 0, denied: 1 });
    assert.equal(page.snapshot, 3);
    assert.equal(page.events[0].seq, 3);
    const older = mine(page.next, { snapshot: page.snapshot });
    assert.deepEqual(
      older.events.map((event) => event.seq),
      [1],
    );
    assert.equal(older.next, null);
    assert.equal(mine(first, { q: 'cambio de roles', snapshot: first }).counts.all, 0);
    assert.deepEqual(mine(first, { actorLogin: 'sin-actividad' }), {
      counts: { all: 0, changes: 0, activity: 0, denied: 0 },
      events: [],
      next: null,
      snapshot: 0,
    });
  } finally {
    store.close();
  }
});

test('la cadena persiste, detecta modificaciones y revierte los cambios si no puede auditarlos', async () => {
  using folder = mkdtempDisposableSync(join(tmpdir(), 'roams-audit-'));
  const file = join(folder.path, 'test.sqlite');
  const key = randomBytes(32).toString('hex');
  const store = openStore(file);
  const raw = new DatabaseSync(file);
  try {
    store.write(() => {
      store.audit.initialize(key);
      store.staff.initialize();
      store.audit.append(key, { operation: 'inicializar' });
    });
    assert.throws(() => createApi(store, () => {}, null), /configuración/);
    assert.throws(
      () =>
        store.write(() =>
          store.audit.append(randomBytes(32).toString('hex'), { operation: 'otra_clave' }),
        ),
      /integridad/,
    );
    assert.equal(store.audit.verify(key).count, 1);
    const password = `Az9!${randomBytes(18).toString('hex')}`;
    const verifier = await makeStaffVerifier(password);
    await assert.rejects(makeStaffVerifier('123456'), /contraseña/);
    const original = store.staff.get('alba.demo');
    store.write(() => store.staff.setPassword(original.login, verifier, original.generation));
    const stored = raw
      .prepare('SELECT passwordVerifier FROM staff_accounts WHERE login=?')
      .get(original.login).passwordVerifier;
    assert.ok(!stored.includes(password));
    assert.ok(await matchesPassword(password, parseVerifier(stored)));
    assert.notEqual((await makeStaffVerifier(password)).salt, verifier.salt);
    assert.throws(
      () =>
        store.write(() => store.staff.setPassword(original.login, verifier, original.generation)),
      /ha cambiado/,
    );
    assert.equal(store.staff.byEmail(' ALBA@ROAMS.COM ').login, 'alba.demo');
    assert.throws(
      () => store.write(() => store.staff.setEmail('bruno.demo', 'alba@roams.com')),
      /otra cuenta/,
    );
    assert.throws(
      () => store.write(() => store.staff.setEmail('bruno.demo', 'sin-dominio')),
      /correo/,
    );
    store.write(() => store.staff.setEmail('bruno.demo', 'comercial@example.test'));
    assert.equal(store.staff.byEmail('bruno@roams.com'), undefined);
    assert.equal(store.staff.byEmail('comercial@example.test').login, 'bruno.demo');
    assert.throws(
      () => store.updateParameter('countries', ['FR'], 'taxRate', 0.2, 0.3),
      /cuenta personal/,
    );
    assert.throws(() => raw.exec("UPDATE audit_entries SET payload='{}'"), /inmutable/);
    assert.throws(() => raw.exec('DELETE FROM audit_entries'), /inmutable/);
    raw.exec(
      "CREATE TRIGGER audit_unavailable BEFORE INSERT ON audit_entries BEGIN SELECT RAISE(ABORT,'fallo simulado'); END",
    );
    assert.throws(
      () =>
        store.write(() => {
          store.staff.disable('bruno.demo');
          store.audit.append(key, { operation: 'bloquear' });
        }),
      /fallo simulado/,
    );
    assert.equal(store.staff.get('bruno.demo').enabled, 1);
    assert.equal(store.audit.verify(key).count, 1);
    raw.exec("DROP TRIGGER audit_no_update; UPDATE audit_entries SET payload='{}'");
    assert.throws(
      () =>
        store.write(() => {
          store.staff.disable('bruno.demo');
          store.audit.append(key, { operation: 'bloquear' });
        }),
      /integridad/,
    );
    assert.equal(store.staff.get('bruno.demo').enabled, 1);
    assert.throws(() => store.audit.verify(key), /integridad/);
    const reopened = openStore(file);
    try {
      assert.throws(
        () => createApi(reopened, () => {}, null, { key, origin: 'http://localhost' }),
        /integridad/,
      );
    } finally {
      reopened.close();
    }
  } finally {
    raw.close();
    store.close();
  }
});
