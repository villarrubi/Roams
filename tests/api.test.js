import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempDisposableSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Readable } from 'node:stream';
import { json as readResponse } from 'node:stream/consumers';
import { test } from 'node:test';
import { createApi } from '../backend/api.js';
import { makeStaffVerifier } from '../backend/admin-password.js';
import { openStore } from '../backend/store.js';
import { FieldError } from '../shared/errors.js';

const company = {
  companyName: 'Órbita Industrial',
  taxId: '12345678Z',
  email: 'ventas@example.test',
  country: 'ES',
  plan: 'Esencial',
};
const usage = { activeUsers: 15, storageGb: 1.5, apiCalls: 9 };
const initialPricingTiers = [
  { fromUser: 1, unitCents: 1000 },
  { fromUser: 11, unitCents: 800 },
  { fromUser: 51, unitCents: 500 },
];

async function startApi(t, filename = ':memory:', config, verifyCensus) {
  const store = openStore(filename);
  const logs = [];
  if (config)
    store.write(() => {
      store.audit.initialize(config.key);
      store.staff.initialize();
    });
  const server = createApi(
    store,
    (line) => logs.push(JSON.parse(line)),
    null,
    config,
    null,
    verifyCensus,
  );
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  async function close() {
    if (!server.listening) return;
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    store.close();
  }
  t.after(close);
  const base = `http://127.0.0.1:${server.address().port}`;
  async function request(path, body) {
    const options =
      body === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: typeof body === 'string' ? body : JSON.stringify(body),
          };
    const response = await fetch(base + path, options);
    return {
      status: response.status,
      requestId: response.headers.get('x-request-id'),
      retryAfter: response.headers.get('retry-after'),
      data: await response.json(),
    };
  }
  return { base, request, close, logs, server, store };
}

async function startFileApi(t) {
  const directory = mkdtempDisposableSync(join(tmpdir(), 'roams-catalogo-'));
  const filename = join(directory.path, 'test.sqlite');
  const api = await startApi(t, filename);
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA foreign_keys = ON');
  t.after(async () => {
    await api.close();
    db.close();
    directory.remove();
  });
  return { ...api, db };
}

function assertError(response, status, field) {
  assert.equal(response.status, status);
  assert.equal(response.data.errors[0].field, field);
  assert.ok(response.data.errors[0].message);
  assert.ok(response.requestId);
}

test('un fallo al preparar la respuesta devuelve un error JSON y la API sigue disponible', async (t) => {
  const { store, request, logs } = await startApi(t);
  t.mock.method(store, 'catalog', () => ({ noSerializable: 1n }), { times: 1 });
  const failed = await request('/catalog');
  assertError(failed, 500, 'server');
  assert.doesNotMatch(JSON.stringify(failed.data), /BigInt|serializ/i);
  assert.deepEqual(
    logs.find((line) => line.requestId === failed.requestId),
    {
      operation: 'consultar_catalogo',
      requestId: failed.requestId,
      status: 500,
      failure: 'server',
    },
  );
  assert.equal((await request('/catalog')).status, 200);
});

test('una desconexión a medio envío deja un único diagnóstico y conserva el directorio', async (t) => {
  const { base, request, logs, server } = await startApi(t);
  const received = once(server, 'request');
  const upload = httpRequest(`${base}/customers`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  const disconnected = once(upload, 'error');
  upload.write('{"companyName":"dato privado');
  const [, response] = await received;
  const closed = once(response, 'close');
  upload.destroy();
  await Promise.all([closed, disconnected]);
  assert.equal(logs.length, 1);
  assert.deepEqual(logs[0], {
    operation: 'crear_cliente',
    requestId: response.getHeader('X-Request-Id'),
    outcome: 'conexion_interrumpida',
  });
  assert.deepEqual((await request('/customers')).data, []);
});

test('la auditoría consulta los permisos vigentes al iniciar la lectura y al terminar la verificación', async (t) => {
  const key = randomBytes(32).toString('hex');
  const { base, store, request } = await startApi(t, ':memory:', {
    key,
    origin: 'http://localhost',
  });
  const password = `Az9!${randomBytes(18).toString('hex')}`;
  const credentials = { email: 'diego@roams.com', password };
  const verifier = await makeStaffVerifier(password);
  store.write(() => store.staff.setPassword('diego.demo', verifier, 1));
  async function login() {
    const result = await request('/auth/login', credentials);
    assert.equal(result.status, 200);
    return { Authorization: `Bearer ${result.data.token}` };
  }
  function setRoles(roles) {
    store.write(() => {
      const { generation } = store.staff.get('diego.demo');
      store.staff.setRoles('diego.demo', roles, `"${generation}"`);
    });
  }
  const first = await login();
  const read = store.read;
  t.mock.method(
    store,
    'read',
    (operation) => {
      setRoles(['catalog']);
      return read(operation);
    },
    { times: 1 },
  );
  const revoked = await fetch(`${base}/admin/audit`, { headers: first });
  assert.equal(revoked.status, 401);
  assert.equal((await revoked.json()).events, undefined);
  const catalog = await login();
  assert.equal((await fetch(`${base}/admin/audit`, { headers: catalog })).status, 403);
  assert.equal((await fetch(`${base}/catalog`, { headers: catalog })).status, 200);
  setRoles(['audit']);
  const auditor = await login();
  const verify = store.audit.verify;
  t.mock.method(
    store.audit,
    'verify',
    (auditKey) => {
      const chain = verify(auditKey);
      queueMicrotask(() => setRoles(['catalog']));
      return chain;
    },
    { times: 1 },
  );
  const result = await fetch(`${base}/admin/audit/verify`, { headers: auditor });
  assert.equal(result.status, 401);
  assert.equal((await result.json()).valid, undefined);
});

test('el límite de acceso devuelve el tiempo restante y admite la credencial después de la espera', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const key = randomBytes(32).toString('hex');
  const { store, request } = await startApi(t, ':memory:', { key, origin: 'http://localhost' });
  const credentials = {
    email: 'alba@roams.com',
    password: `Az9!${randomBytes(18).toString('hex')}`,
  };
  const verifier = await makeStaffVerifier(credentials.password);
  store.write(() => {
    store.staff.setPassword('alba.demo', verifier, 1);
    for (let i = 0; i < 8; i++) store.loginAttempts.reserve(key, credentials.email, '192.0.2.1');
  });
  const blocked = await request('/auth/login', credentials);
  assertError(blocked, 429, 'access');
  assert.equal(blocked.retryAfter, '300');
  t.mock.timers.tick(300_000);
  assertError(await request('/auth/login', credentials), 403, 'enrollmentCode');
});

test('el quinto fallo exige una contraseña distinta y bloquea tanto el acceso directo como las sesiones anteriores', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const key = randomBytes(32).toString('hex');
  const { base, store, request, logs } = await startApi(t, ':memory:', {
    key,
    origin: 'http://localhost',
  });
  const email = 'titular@example.test';
  const password = `Aa1!${randomBytes(18).toString('hex')}`;
  const newPassword = `Bb2!${randomBytes(18).toString('hex')}`;
  const verifier = await makeStaffVerifier(password);
  const id = store.write(() => store.staff.createAccount(email, ['sales'], verifier));
  const login = (value) => request('/auth/login', { email: email.toUpperCase(), password: value });
  const change = (current, next) =>
    request('/auth/required-password', { email, password: current, newPassword: next });
  assertError(await change(password, newPassword), 409, 'access');
  const unknown = await request('/auth/login', {
    email: 'nadie@example.test',
    password: 'incorrecta',
  });
  const wrong = () => login('incorrecta');
  for (let i = 0; i < 3; i++) assert.deepEqual((await wrong()).data, unknown.data);
  t.mock.timers.tick(299_999);
  assert.deepEqual((await wrong()).data, unknown.data);
  const valid = await login(password);
  assert.equal(valid.status, 200);
  const fifth = await wrong();
  assert.equal(fifth.status, 401);
  assert.deepEqual(fifth.data, unknown.data);
  assert.equal(store.staff.get(id).passwordChangeRequired, 1);
  const profile = () =>
    fetch(`${base}/auth/me`, { headers: { Authorization: `Bearer ${valid.data.token}` } });
  assert.equal((await profile()).status, 401);
  t.mock.timers.tick(5 * 60_000);
  const gate = await login(password);
  assertError(gate, 403, 'passwordChangeRequired');
  assert.equal(gate.data.token, undefined);
  assert.deepEqual((await change('incorrecta', newPassword)).data, unknown.data);
  assertError(await change(password, password), 422, 'newPassword');
  assertError(await change(password, 'corta'), 422, 'newPassword');
  assert.equal(store.staff.get(id).passwordChangeRequired, 1);
  const concurrent = await Promise.all([
    change(password, newPassword),
    change(password, newPassword),
  ]);
  assert.equal(concurrent.filter((r) => r.status === 200).length, 1);
  assert.ok(concurrent.some((r) => r.status === 401 || r.status === 409));
  assert.equal((await profile()).status, 401);
  assert.equal((await login(password)).status, 401);
  assert.equal((await login(newPassword)).data.login, id);
  const events = store.audit.page(Number.MAX_SAFE_INTEGER).events;
  assert.equal(
    events.filter((e) => e.operation === 'exigir_cambio_contrasena' && e.target === id).length,
    1,
  );
  for (const secret of [email, password, newPassword])
    assert.ok(!JSON.stringify([events, logs]).includes(secret));
});

test('un fallo de auditoría impide confirmar el acceso y distingue el bloqueo temporal de SQLite', async (t) => {
  const key = randomBytes(32).toString('hex');
  const { store, request, logs } = await startApi(t, ':memory:', {
    key,
    origin: 'http://localhost',
  });
  const password = `Az9!${randomBytes(18).toString('hex')}`;
  const verifier = await makeStaffVerifier(password);
  store.write(() => store.staff.setPassword('diego.demo', verifier, 1));
  const credentials = { email: 'diego@roams.com', password };
  function failAudit(code) {
    t.mock.method(
      store.audit,
      'append',
      () => {
        throw Object.assign(new Error('detalle privado de prueba'), {
          code: 'ERR_SQLITE_ERROR',
          errcode: code,
        });
      },
      { times: 1 },
    );
  }
  failAudit(5);
  const busy = await request('/customers');
  assertError(busy, 503, 'database');
  assert.equal(busy.retryAfter, '1');
  const events = store.audit.verify(key).count;
  failAudit(10);
  const failed = await request('/auth/login', credentials);
  assertError(failed, 503, 'audit');
  assert.equal(failed.data.token, undefined);
  assert.equal(store.audit.verify(key).count, events);
  assert.equal(logs.find((line) => line.requestId === failed.requestId).sqliteCode, 10);
  assert.doesNotMatch(JSON.stringify([logs, failed.data]), /detalle privado|diego@/);
  assert.equal((await request('/auth/login', credentials)).status, 200);
  assert.equal(store.audit.verify(key).count, events + 1);
});

test('la API limita la recepción y decide por las cabeceras si acepta una subida', async (t) => {
  const { base, request, server } = await startApi(t);
  assert.equal(server.headersTimeout, 10_000);
  assert.equal(server.requestTimeout, 30_000);
  assert.equal(server.connectionsCheckingInterval, 1_000);

  const json = JSON.stringify(company);
  const limit = 64 * 1024;
  const full = json + ' '.repeat(limit - Buffer.byteLength(json));
  for (const [body, accepted] of [
    [full, true],
    [`${full} `, false],
  ]) {
    const upload = httpRequest(`${base}/customers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        Expect: '100-continue',
      },
    });
    let continued = false;
    upload.on('continue', () => {
      continued = true;
      upload.end(body);
    });
    try {
      const received = once(upload, 'response');
      upload.flushHeaders();
      const [response] = await received;
      assert.equal(continued, accepted);
      assert.equal(response.statusCode, accepted ? 201 : 413);
      const record = await readResponse(response);
      if (accepted) assert.equal(record.companyName, company.companyName);
      else {
        assert.equal(record.errors[0].field, 'body');
        assert.equal(response.headers.connection, 'close');
      }
    } finally {
      upload.destroy();
    }
  }
  const streamed = await fetch(`${base}/customers`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: Readable.from([full, ' ']),
    duplex: 'half',
  });
  assert.equal(streamed.status, 413);
  assert.equal(streamed.headers.get('connection'), 'close');
  assert.equal((await streamed.json()).errors[0].field, 'body');
  assert.equal((await request('/customers')).data.length, 1);
});

test('la API local restringe el origen y protege las respuestas JSON de éxito y error', async (t) => {
  const { base, request } = await startApi(t);
  const customer = await request('/customers', company);
  assert.equal(customer.status, 201);
  for (const [headers, expected] of [
    [{ Origin: base }, 200],
    [{ Origin: 'https://otro.example' }, 403],
    [{ Origin: 'http://127.0.0.1:1' }, 403],
    [{ Origin: 'null' }, 403],
    [{ 'Sec-Fetch-Site': 'cross-site' }, 403],
  ]) {
    const response = await fetch(`${base}/customers`, { headers });
    assert.equal(response.status, expected);
    assert.match(response.headers.get('content-type'), /^application\/json/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('cross-origin-resource-policy'), 'same-origin');
    assert.match(response.headers.get('content-security-policy'), /default-src 'none'/);
    const data = await response.json();
    if (expected === 200) assert.deepEqual(data, [customer.data]);
    else assert.ok(data.errors[0].message);
  }
});

test('SQLite conserva los signos del nombre y busca cada fragmento literalmente', async (t) => {
  const { request } = await startApi(t);
  const companyName = `L'Atelier "Norte" 100%_A; SELECT`;
  const saved = await request('/customers', { ...company, companyName });
  assert.equal(saved.status, 201);
  assert.equal(
    (await request('/customers', { ...company, companyName: 'LAtelier 100xBA' })).status,
    201,
  );
  assert.equal((await request(`/customers/${saved.data.id}`)).data.companyName, companyName);
  for (const query of ["L'Atelier", '100%_A', '; SELECT']) {
    const path = `/customers?q=${encodeURIComponent(query)}`;
    assert.deepEqual((await request(path)).data, [saved.data]);
    const { items, total } = (await request(`${path}&page=1`)).data;
    assert.deepEqual(items, [saved.data]);
    assert.equal(total, 1);
  }
});

test('el alta y el buscador comparten el identificador fiscal normalizado', async (t) => {
  const { request } = await startApi(t);
  const dni = await request('/customers', { ...company, taxId: '12 345 678-z' });
  assert.equal(dni.status, 201);
  assert.deepEqual(dni.data, { ...company, id: 1 });
  const entity = await request('/customers', {
    ...company,
    companyName: 'Soluciones del Norte',
    taxId: 'B12345674',
    plan: 'Profesional',
  });
  assert.equal(entity.status, 201);
  assert.deepEqual((await request('/customers?q=orbit')).data, [dni.data]);
  assert.deepEqual((await request('/customers?q=12.345.678-z')).data, [dni.data]);
  for (const q of ['Sin coincidencias', '345678', '%', '_']) {
    assert.deepEqual((await request(`/customers?q=${encodeURIComponent(q)}`)).data, []);
  }
  const list = await request('/customers');
  assert.equal(list.status, 200);
  assert.deepEqual(list.data, [dni.data, entity.data]);
  const detail = await request(`/customers/${dni.data.id}`);
  assert.equal(detail.status, 200);
  assert.deepEqual(detail.data, {
    ...dni.data,
    taxRate: 0.21,
    pricingTiers: initialPricingTiers,
    simulations: [],
  });
  assertError(await request('/customers/999'), 404, 'customerId');
});

test('el alta verifica solo las series alfanuméricas españolas con el nombre del titular antes de escribir', async (t) => {
  const queries = [];
  const { request, logs } = await startApi(t, ':memory:', null, async (id, name) => {
    queries.push([id, name]);
    if (id === 'KA234567L') return id;
    if (id === 'MA234567L') return 'KA234567L';
    throw new FieldError('taxHolderName', 'La AEAT no identifica al titular con esos datos.');
  });
  const accepted = await request('/customers', { ...company, taxId: 'ES k-1234567-l' });
  assert.equal(accepted.status, 201);
  const body = { ...company, taxId: 'ES K-A234567-L', taxHolderName: 'Prueba Censal Alba' };
  assertError(await request('/customers', { ...body, taxId: 'K1234567A' }), 422, 'taxId');
  assertError(await request('/customers', { ...body, taxHolderName: ' ' }), 422, 'taxHolderName');
  assertError(await request('/customers', { ...body, country: 'FR' }), 422, 'taxId');
  assert.deepEqual(queries, []);
  const identified = await request('/customers', body);
  assert.equal(identified.status, 201);
  assert.equal(identified.data.taxId, 'KA234567L');
  assert.equal(Object.hasOwn(identified.data, 'taxHolderName'), false);
  assert.deepEqual(queries, [['KA234567L', body.taxHolderName]]);
  assertError(await request('/customers', { ...body, taxId: 'KA234567A' }), 422, 'taxHolderName');
  assertError(await request('/customers', { ...body, taxId: 'MA234567L' }), 503, 'census');
  assert.deepEqual((await request('/customers')).data, [accepted.data, identified.data]);
  assert.equal(JSON.stringify(logs).includes('KA234567L'), false);
  assert.equal(JSON.stringify(logs).includes(body.taxHolderName), false);
  const offline = await startApi(t);
  assertError(await offline.request('/customers', body), 503, 'census');
  assert.deepEqual((await offline.request('/customers')).data, []);
});

test('el directorio combina identificador y nombre parcial sin duplicar fichas y conserva los empates por id', async (t) => {
  const { request } = await startApi(t);
  const add = async (companyName, taxId) => {
    const saved = await request('/customers', { ...company, companyName, taxId });
    assert.equal(saved.status, 201);
    return saved.data;
  };
  const both = await add('Órbita 12345678Z', '12345678Z');
  const named = await add('orbita 12345678z', 'B12345674');
  const sameTaxId = await add('Álamo', '12345678Z');
  assert.deepEqual((await request('/customers?q=12345678z')).data, [sameTaxId, both, named]);
  assert.deepEqual((await request('/customers?q=es12.345.678-z')).data, [sameTaxId, both]);
  assert.deepEqual((await request('/customers?q=RBIT')).data, [both, named]);
});

test('el directorio y las simulaciones paginan en el mismo orden que las consultas completas', async (t) => {
  const { request } = await startApi(t);
  const empty = await request('/customers?page=2');
  assert.deepEqual(empty.data, { items: [], page: 1, pageSize: 25, total: 0 });
  for (let i = 0; i < 27; i++) {
    await request('/customers', { ...company, companyName: i ? 'Empresa' : 'Primera' });
    await request('/simulations', { ...usage, customerId: 1 });
  }
  const all = (await request('/customers?q=EMPRESA')).data;
  const first = (await request('/customers?q=empresa&page=1')).data;
  const last = (await request('/customers?q=empresa&page=999')).data;
  assert.equal(first.total, 26);
  assert.equal(first.items.length, 25);
  assert.equal(last.page, 2);
  assert.deepEqual([...first.items, ...last.items], all);
  const history = (await request('/customers/1')).data.simulations;
  const head = (await request('/customers/1?page=1')).data;
  const tail = (await request('/customers/1?page=2')).data;
  assert.deepEqual(tail.historyPage, { page: 2, pageSize: 25, total: 27 });
  assert.deepEqual([...head.simulations, ...tail.simulations], history);
  for (const value of ['0', '-1', 'abc', '1.5', '9007199254740992']) {
    assertError(await request(`/customers?page=${value}`), 422, 'page');
    assertError(await request(`/customers/1?page=${value}`), 422, 'page');
  }
});

test('las altas rechazadas conservan los clientes previos y los logs omiten datos personales', async (t) => {
  const { request, logs } = await startApi(t);
  const saved = await request('/customers', company);
  for (const [field, value] of [
    ['companyName', '   '],
    ['companyName', 'Empresa\uD800'],
    ['taxId', '12345678A'],
    ['taxId', 'B12345675'],
    ['email', 'equipo@@example.test'],
    ['email', 'equipo@-example.test'],
    ['email', 'ventas..europa@example.test'],
    ['country', 'ZZ'],
    ['plan', 'Desconocido'],
  ]) {
    assertError(await request('/customers', { ...company, [field]: value }), 422, field);
  }
  for (const field of Object.keys(company)) {
    const body = { ...company };
    delete body[field];
    assertError(await request('/customers', body), 422, field);
  }
  assertError(await request('/customers', '{'), 400, 'body');
  assertError(await request('/customers', []), 422, 'body');
  assertError(await request('/customers', 'x'.repeat(65 * 1024)), 413, 'body');
  assert.deepEqual((await request('/customers')).data, [saved.data]);
  const lookup = await request(`/customers?q=${company.taxId}`);
  assert.deepEqual(logs.at(-1), {
    operation: 'buscar_clientes',
    requestId: lookup.requestId,
    status: 200,
  });
  assert.equal(new Set(logs.map(({ requestId }) => requestId)).size, logs.length);
  for (const sensitive of [company.email, company.companyName, company.taxId, 'B12345675']) {
    assert.equal(JSON.stringify(logs).includes(sensitive), false);
  }
});

test('el guardado valida los consumos y conserva la simulación anterior ante cada rechazo', async (t) => {
  const { request } = await startApi(t);
  const customerId = (await request('/customers', company)).data.id;
  const body = { customerId, ...usage };
  const saved = await request('/simulations', {
    ...body,
    baseCents: 0,
    taxCents: 0,
    totalCents: 0,
    taxRate: 0,
  });
  assert.equal(saved.status, 201);
  assert.deepEqual(saved.data, {
    id: 1,
    createdAt: saved.data.createdAt,
    ...body,
    taxRate: 0.21,
    baseCents: 14000,
    taxCents: 2940,
    totalCents: 16940,
  });
  assert.equal(new Date(saved.data.createdAt).toISOString(), saved.data.createdAt);
  for (const [field, value] of [
    ['customerId', '1'],
    ['activeUsers', -1],
    ['activeUsers', 1.5],
    ['activeUsers', '15'],
    ['storageGb', -0.5],
    ['apiCalls', 0.5],
    ['apiCalls', -1],
  ]) {
    assertError(await request('/simulations', { ...body, [field]: value }), 422, field);
  }
  for (const field of Object.keys(body)) {
    const incomplete = { ...body };
    delete incomplete[field];
    assertError(await request('/simulations', incomplete), 422, field);
  }
  for (const [expectedQuote, field] of [
    [null, 'expectedQuote'],
    [{ baseCents: 2.5, taxRate: 0.21 }, 'expectedQuote.baseCents'],
    [{ baseCents: 14000, taxRate: '0.21' }, 'expectedQuote.taxRate'],
  ]) {
    assertError(await request('/simulations', { ...body, expectedQuote }), 422, field);
  }
  assertError(await request('/simulations', '{'), 400, 'body');
  assertError(await request('/simulations', { ...body, customerId: 999 }), 404, 'customerId');
  assert.deepEqual((await request(`/customers/${customerId}`)).data.simulations, [saved.data]);
});

test('una SQLite reabierta mantiene el historial, el consumo y el impuesto originales', async (t) => {
  const directory = mkdtempDisposableSync(join(tmpdir(), 'roams-api-'));
  const filename = join(directory.path, 'test.sqlite');
  let running;
  try {
    const first = await startApi(t, filename);
    running = first;
    const customer = await first.request('/customers', {
      ...company,
      country: 'FR',
      taxId: '732829320',
    });
    assert.equal(customer.status, 201);
    const customerId = customer.data.id;
    const quoteCurrency = { code: 'USD', minorUnits: 2, unitsPerEuro: 1.1 };
    const earlier = await first.request('/simulations', { customerId, ...usage, quoteCurrency });
    assert.equal(earlier.status, 201);
    assert.deepEqual(earlier.data.quote, {
      ...quoteCurrency,
      baseMinor: 15400,
      taxMinor: 3080,
      totalMinor: 18480,
    });
    assert.deepEqual(
      [earlier.data.baseCents, earlier.data.taxCents, earlier.data.totalCents],
      [14000, 2800, 16800],
    );
    const latest = await first.request('/simulations', { customerId, ...usage, activeUsers: 51 });
    assert.equal(latest.status, 201);
    const spanish = await first.request('/customers', company);
    assert.deepEqual((await first.request(`/customers/${spanish.data.id}`)).data.simulations, []);
    await first.close();
    const db = new DatabaseSync(filename);
    try {
      assert.deepEqual(
        Array.from(db.prepare('PRAGMA foreign_key_list(simulations)').all(), (row) => [
          row.from,
          row.table,
          row.to,
        ]),
        [['customerId', 'customers', 'id']],
      );
      db.exec('PRAGMA foreign_keys = ON');
      db.prepare('UPDATE countries SET taxRate = ? WHERE code = ?').run(0.25, 'FR');
      db.exec("DELETE FROM currencies WHERE code = 'USD'");
      assert.throws(
        () =>
          db
            .prepare('UPDATE customers SET countryCode = ? WHERE id = ?')
            .run('ZZ', spanish.data.id),
        /FOREIGN KEY/,
      );
    } finally {
      db.close();
    }
    const reopened = await startApi(t, filename);
    running = reopened;
    const detail = await reopened.request(`/customers/${customerId}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.data.taxRate, 0.25);
    assert.deepEqual(detail.data.simulations, [latest.data, earlier.data]);
    await reopened.close();
    const recovered = new DatabaseSync(filename, { readOnly: true });
    try {
      assert.equal(recovered.prepare('SELECT count(*) AS n FROM simulations').get().n, 2);
    } finally {
      recovered.close();
    }
  } finally {
    await running?.close();
    directory.remove();
  }
});

test('el guardado comprueba la moneda y el cambio manual antes de registrar la oferta', async (t) => {
  const { request, db } = await startFileApi(t);
  const customerId = (await request('/customers', company)).data.id;
  const quoteCurrency = { code: 'USD', minorUnits: 2, unitsPerEuro: 1.1 };
  db.exec("INSERT INTO currency_rates VALUES ('USD', 1.1)");
  const body = { customerId, ...usage, quoteCurrency };
  const saved = await request('/simulations', body);
  assert.equal(saved.status, 201);
  assert.equal(saved.data.quote.totalMinor, 18634);
  db.exec("UPDATE currency_rates SET unitsPerEuro = 1.25 WHERE currencyCode = 'USD'");
  for (const [invalid, status, field] of [
    [null, 422, 'quoteCurrency.code'],
    [{ ...quoteCurrency, code: 'ZZZ' }, 422, 'quoteCurrency.code'],
    [{ ...quoteCurrency, unitsPerEuro: 0 }, 422, 'quoteCurrency.unitsPerEuro'],
    [{ ...quoteCurrency, code: 'EUR' }, 422, 'quoteCurrency.unitsPerEuro'],
    [{ ...quoteCurrency, minorUnits: 0.5 }, 422, 'quoteCurrency.minorUnits'],
    [{ ...quoteCurrency, minorUnits: 3, unitsPerEuro: 1.25 }, 409, 'quoteCurrency'],
    [quoteCurrency, 409, 'quoteCurrency'],
    [{ ...quoteCurrency, code: 'GBP', unitsPerEuro: Number.MAX_VALUE }, 422, 'rate'],
  ]) {
    assertError(await request('/simulations', { ...body, quoteCurrency: invalid }), status, field);
  }
  assert.deepEqual((await request(`/customers/${customerId}?page=1`)).data.simulations, [
    saved.data,
  ]);
  const fresh = await request('/simulations', {
    ...body,
    quoteCurrency: { ...quoteCurrency, unitsPerEuro: 1.25 },
  });
  assert.equal(fresh.data.quote.totalMinor, 21175);
});

test('cambios de parametría en SQLite se aplican al catálogo, al alta y a nuevos presupuestos', async (t) => {
  const { request, db } = await startFileApi(t);
  const initial = await request('/catalog');
  assert.equal(initial.status, 200);
  const essential = initial.data.plans.find((plan) => plan.name === 'Esencial');
  const professional = initial.data.plans.find((plan) => plan.name === 'Profesional');
  assert.equal(essential.tariffId, professional.tariffId);
  assert.deepEqual(
    initial.data.tariffs.find((tariff) => tariff.id === essential.tariffId).tiers,
    initialPricingTiers,
  );
  assert.equal(initial.data.countries.find((country) => country.code === 'ES').currencyCode, 'EUR');

  db.exec(`
    BEGIN;
    INSERT INTO currencies (code, name, minorUnits) VALUES ('JPY', 'Yen', 0);
    INSERT INTO countries (code, name, currencyCode, taxRate, taxIdScheme)
      VALUES ('JP', 'Japón', 'JPY', 0.10, 'ALPHANUMERIC');
    INSERT INTO tariffs (name, firstUnitCents) VALUES ('Por volumen', 1000);
    INSERT INTO tariff_tiers (tariffId, fromUser, unitCents)
      SELECT id, 3, 500 FROM tariffs WHERE name = 'Por volumen';
    INSERT INTO tariff_tiers (tariffId, fromUser, unitCents)
      SELECT id, 7, 200 FROM tariffs WHERE name = 'Por volumen';
    INSERT INTO plans (name, tariffId) SELECT 'Industrial', id FROM tariffs WHERE name = 'Por volumen';
    COMMIT;
  `);
  const { countries, currencies, plans, tariffs } = (await request('/catalog')).data;
  const country = countries.find(({ code }) => code === 'JP');
  assert.deepEqual(
    { ...country, taxIdHint: Boolean(country.taxIdHint) },
    {
      code: 'JP',
      name: 'Japón',
      currencyCode: 'JPY',
      taxRate: 0.1,
      taxIdScheme: 'ALPHANUMERIC',
      taxIdHint: true,
    },
  );
  assert.deepEqual(
    currencies.find(({ code }) => code === 'JPY'),
    { code: 'JPY', name: 'Yen', minorUnits: 0 },
  );
  const plan = plans.find(({ name }) => name === 'Industrial');
  const tariff = tariffs.find(({ id }) => id === plan.tariffId);
  assert.equal(tariff.name, 'Por volumen');
  assert.deepEqual(tariff.tiers, [
    { fromUser: 1, unitCents: 1000 },
    { fromUser: 3, unitCents: 500 },
    { fromUser: 7, unitCents: 200 },
  ]);
  const registered = await request('/customers', {
    ...company,
    country: 'jp',
    taxId: 'JP1234567',
    plan: plan.name,
  });
  assert.equal(registered.status, 201);
  const customerId = registered.data.id;
  assert.deepEqual((await request('/customers?q=JP1234567')).data, [registered.data]);
  const detail = await request(`/customers/${customerId}`);
  assert.deepEqual(detail.data.pricingTiers, tariff.tiers);
  assert.equal(detail.data.taxRate, 0.1);
  for (const [activeUsers, baseCents] of [
    [2, 2000],
    [3, 2500],
    [6, 4000],
    [7, 4200],
  ]) {
    const saved = await request('/simulations', { ...usage, customerId, activeUsers });
    assert.equal(saved.status, 201);
    assert.equal(saved.data.baseCents, baseCents);
    assert.equal(saved.data.taxCents, baseCents / 10);
  }
  const previous = (await request(`/customers/${customerId}`)).data.simulations;
  db.exec('BEGIN');
  db.prepare('UPDATE tariffs SET firstUnitCents = 1200 WHERE id = ?').run(tariff.id);
  db.prepare(
    'UPDATE tariff_tiers SET fromUser = 4, unitCents = 400 WHERE tariffId = ? AND fromUser = 3',
  ).run(tariff.id);
  db.prepare('UPDATE countries SET taxRate = 0.15 WHERE code = ?').run('JP');
  db.exec('COMMIT');
  const updated = (await request(`/customers/${customerId}`)).data;
  assert.deepEqual(updated.simulations, previous);
  assert.deepEqual(updated.pricingTiers, [
    { fromUser: 1, unitCents: 1200 },
    { fromUser: 4, unitCents: 400 },
    { fromUser: 7, unitCents: 200 },
  ]);
  assert.equal(updated.taxRate, 0.15);
  for (const expectedQuote of [
    { baseCents: 4200, taxRate: 0.15 },
    { baseCents: 5000, taxRate: 0.1 },
  ]) {
    const stale = await request('/simulations', {
      ...usage,
      customerId,
      activeUsers: 7,
      expectedQuote,
    });
    assertError(stale, 409, 'pricing');
  }
  assert.deepEqual((await request(`/customers/${customerId}`)).data.simulations, previous);
  const { data: current, status } = await request('/simulations', {
    ...usage,
    customerId,
    activeUsers: 7,
    expectedQuote: { baseCents: 5000, taxRate: 0.15 },
  });
  assert.equal(status, 201);
  assert.deepEqual([current.baseCents, current.taxCents, current.totalCents], [5000, 750, 5750]);
  assert.deepEqual((await request(`/customers/${customerId}`)).data.simulations, [
    current,
    ...previous,
  ]);
});

test('un fallo al insertar un importe revierte también el consumo y permite repetir el guardado', async (t) => {
  const { db, request, logs } = await startFileApi(t);
  const customerId = (await request('/customers', company)).data.id;
  db.exec(`CREATE TRIGGER rechazo_importe BEFORE INSERT ON simulation_amounts WHEN NEW.kind = 'tax'
    BEGIN SELECT RAISE(ABORT, 'fallo de prueba'); END;`);
  const failed = await request('/simulations', { ...usage, customerId });
  assertError(failed, 500, 'server');
  const diagnostic = logs.find((line) => line.requestId === failed.requestId);
  assert.equal(diagnostic.failure, 'server');
  assert.equal(diagnostic.sqliteCode & 0xff, 19);
  assert.doesNotMatch(
    JSON.stringify([diagnostic, failed.data]),
    /fallo de prueba|simulation_amounts/,
  );
  assert.equal(db.prepare('SELECT count(*) AS n FROM simulations').get().n, 0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM simulation_amounts').get().n, 0);
  db.exec('DROP TRIGGER rechazo_importe');
  const saved = await request('/simulations', { ...usage, customerId });
  assert.equal(saved.status, 201);
  assert.deepEqual((await request(`/customers/${customerId}`)).data.simulations, [saved.data]);
});

test('un escritor ocupado permite leer y el guardado se puede reintentar sin dejar importes parciales', async (t) => {
  const { db, request } = await startFileApi(t);
  const customerId = (await request('/customers', company)).data.id;
  db.exec('BEGIN IMMEDIATE; UPDATE tariffs SET firstUnitCents = 900 WHERE id = 1');
  try {
    const detail = await request(`/customers/${customerId}`);
    assert.equal(detail.status, 200);
    assert.deepEqual(detail.data.pricingTiers, initialPricingTiers);
    const blocked = await request('/simulations', { ...usage, customerId });
    assertError(blocked, 503, 'database');
    assert.equal(blocked.retryAfter, '1');
    assert.equal(db.prepare('SELECT count(*) AS n FROM simulations').get().n, 0);
    assert.equal(db.prepare('SELECT count(*) AS n FROM simulation_amounts').get().n, 0);
  } finally {
    db.exec('ROLLBACK');
  }
  const saved = await request('/simulations', { ...usage, customerId });
  assert.equal(saved.status, 201);
  assert.deepEqual((await request(`/customers/${customerId}`)).data.simulations, [saved.data]);
});
