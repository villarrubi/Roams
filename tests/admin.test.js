import assert from 'node:assert/strict';
import { randomBytes, randomInt } from 'node:crypto';
import { once } from 'node:events';
import { get } from 'node:http';
import { mkdtempDisposableSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createApi } from '../backend/api.js';
import { adminAccess } from '../backend/admin-auth.js';
import { makeVerifier } from '../backend/admin-password.js';
import { openStore } from '../backend/store.js';
import { readAdminValues } from '../shared/admin-validation.js';

const company = {
  companyName: "L'Atelier & Associés",
  country: 'FR',
  taxId: '422260208',
  email: "o'brien+ventas@example.test",
  plan: 'Esencial',
};

async function server(
  t,
  filename = ':memory:',
  password = randomBytes(24).toString('hex'),
  verifyCensus,
) {
  const store = openStore(filename);
  const logs = [];
  const api = createApi(
    store,
    (line) => logs.push(line),
    password ? await makeVerifier(password) : null,
    null,
    null,
    verifyCensus,
  );
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
  t.after(async () => {
    await new Promise((resolve) => api.close(resolve));
    store.close();
  });
  const base = `http://127.0.0.1:${api.address().port}`;
  let token;
  async function send(path, method = 'GET', body, revision) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (revision) headers['If-Match'] = `"${revision}"`;
    const r = await fetch(base + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: r.status, data: await r.json() };
  }
  async function login() {
    const r = await send('/admin/session', 'POST', { password });
    assert.equal(r.status, 200);
    token = r.data.token;
  }
  async function row(section, key) {
    const state = await send('/admin/data');
    assert.equal(state.status, 200);
    return state.data[section].find((r) => String(r.id ?? r.code) === String(key));
  }
  return { send, login, row, store, logs, base };
}

test('Control verifica el NIF censal antes de crear o editar una empresa', async (t) => {
  const queries = [];
  const { send, login, row } = await server(t, ':memory:', undefined, async (id, name) => {
    queries.push([id, name]);
    return id === 'KA234567L' ? id : undefined;
  });
  await login();
  const body = {
    ...company,
    country: 'ES',
    taxId: 'KA234567L',
    taxHolderName: 'Censal Prueba Ana',
  };
  assert.equal((await send('/admin/customers', 'POST', body)).status, 201);
  const before = await row('customers', 1);
  assert.equal(Object.hasOwn(before, 'taxHolderName'), false);
  assert.equal(
    (await send('/admin/customers/1', 'PUT', { ...body, taxId: 'MA234567L' }, before.revision))
      .status,
    503,
  );
  assert.deepEqual(await row('customers', 1), before);
  assert.deepEqual(queries, [
    ['KA234567L', body.taxHolderName],
    ['MA234567L', body.taxHolderName],
  ]);
});

test('una sesión administrativa caduca a los treinta minutos', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1 });
  const password = randomBytes(24).toString('hex');
  const access = adminAccess(await makeVerifier(password));
  const { token } = await access.login(password, 'local');
  const header = `Bearer ${token}`;
  t.mock.timers.tick(30 * 60_000 - 1);
  assert.equal(access.require(header), token);
  t.mock.timers.tick(1);
  assert.throws(
    () => access.require(header),
    (error) => error.status === 401,
  );
});

test('la administración local comprueba la caducidad dentro de la escritura', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const a = await server(t);
  await a.login();
  const write = a.store.write;
  t.mock.method(
    a.store,
    'write',
    (operation) => {
      t.mock.timers.tick(30 * 60_000);
      return write(operation);
    },
    { times: 1 },
  );
  assert.equal((await a.send('/admin/customers', 'POST', company)).status, 401);
  assert.equal(a.store.search('').length, 0);
});

test('la administración exige acceso configurado, limita intentos y revoca la sesión', async (t) => {
  const disabled = await server(t, ':memory:', '');
  assert.equal((await disabled.send('/admin/data')).status, 503);
  const a = await server(t);
  for (const [path, method] of [
    ['/admin/data', 'GET'],
    ['/admin/countries', 'POST'],
    ['/admin/tariffs/1', 'PUT'],
    ['/admin/customers/1', 'DELETE'],
  ]) {
    assert.equal((await a.send(path, method)).status, 401);
  }
  await a.login();
  assert.equal((await a.send('/admin/data')).status, 200);
  assert.equal((await a.send('/admin/session', 'DELETE')).status, 200);
  assert.equal((await a.send('/admin/data')).status, 401);
  const invalid = 'clave errónea';
  for (let i = 0; i < 8; i++)
    assert.equal((await a.send('/admin/session', 'POST', { password: invalid })).status, 401);
  assert.equal((await a.send('/admin/session', 'POST', { password: invalid })).status, 429);
  assert.ok(a.logs.every((line) => !line.includes(invalid) && !line.includes('Bearer')));
});

test('el PIN local comprueba el origen de la petición incluso con una sesión válida', async (t) => {
  const password = String(randomInt(100000, 1000000));
  const a = await server(t, ':memory:', password);
  const login = await a.send('/admin/session', 'POST', { password });
  assert.equal(login.status, 200);
  const token = login.data.token;
  for (const headers of [{ Origin: 'https://example.test' }, { Host: 'example.test' }]) {
    const request = get(`${a.base}/admin/data`, {
      headers: { ...headers, Authorization: `Bearer ${token}` },
    });
    const [response] = await once(request, 'response');
    response.resume();
    assert.equal(response.statusCode, 403);
  }
});

test('la validación comercial conserva apóstrofos y rechaza campos fuera de formato sin escribir', async (t) => {
  const a = await server(t);
  const registered = await a.send('/customers', 'POST', company);
  assert.equal(registered.status, 201);
  const matches = await a.send(`/customers?q=${encodeURIComponent("L'Atelier &")}`);
  assert.deepEqual(matches.data, [registered.data]);
  for (const [field, value] of [
    ['companyName', 'a'.repeat(161)],
    ['companyName', 'empresa\nnorte'],
    ['email', `${'a'.repeat(65)}@example.test`],
    ['email', 'a@dominio'],
    ['email', 'ventas@mal..es'],
    ['taxId', '1'.repeat(65)],
    ['plan', 123],
    ['country', 'FRA'],
  ]) {
    const r = await a.send('/customers', 'POST', { ...company, [field]: value });
    assert.equal(r.status, 422);
    assert.equal(r.data.errors[0].field, field);
  }
  assert.equal((await a.send(`/customers?q=${'a'.repeat(161)}`)).status, 422);
  const simple = await fetch(`${a.base}/customers`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify(company),
  });
  assert.equal(simple.status, 415);
  assert.equal((await a.send('/customers')).data.length, 1);
});

test('cada campo de parametría identifica el error antes de escribir', () => {
  const catalog = { currencies: [{ code: 'EUR' }], tariffs: [{ id: 1 }] };
  const country = {
    name: 'España',
    code: 'ES',
    currencyCode: 'EUR',
    taxRate: 0.21,
    taxIdScheme: 'ES_NIF',
  };
  const currency = { code: 'USD', name: 'Dólar', minorUnits: 2 };
  for (const [resource, body, field] of [
    ['countries', { ...country, code: '1E' }, 'code'],
    ['countries', { ...country, name: '  ' }, 'name'],
    ['countries', { ...country, currencyCode: 'ZZZ' }, 'currencyCode'],
    ['countries', { ...country, taxRate: -1 }, 'taxRate'],
    ['countries', { ...country, taxIdScheme: '?' }, 'taxIdScheme'],
    ['currencies', { ...currency, code: 'EU' }, 'code'],
    ['currencies', { ...currency, minorUnits: 0.5 }, 'minorUnits'],
    ['currencies', { ...currency, manualRate: 0 }, 'manualRate'],
    ['currencies', { ...currency, code: 'EUR', manualRate: 1.1 }, 'manualRate'],
    ['plans', { name: 'Plan', tariffId: 99 }, 'tariffId'],
    ['tariffs', { name: 'Tarifa', tiers: [] }, 'tiers'],
    ['tariffs', { name: 'Tarifa', tiers: [{ fromUser: 2, unitCents: 0 }] }, 'tiers.0.fromUser'],
    ['tariffs', { name: 'Tarifa', tiers: [{ fromUser: 1, unitCents: 1.1 }] }, 'tiers.0.unitCents'],
    [
      'tariffs',
      {
        name: 'Tarifa',
        tiers: [
          { fromUser: 1, unitCents: 0 },
          { fromUser: 1, unitCents: 0 },
        ],
      },
      'tiers.1.fromUser',
    ],
  ])
    assert.throws(
      () => readAdminValues(resource, body, catalog),
      (e) => e.field === field,
    );
});

test('la parametría modifica el presupuesto vigente, protege las referencias y persiste tras reabrir SQLite', async (t) => {
  const dir = mkdtempDisposableSync(join(tmpdir(), 'roams-control-'));
  // La subprueba cierra la API antes de reabrir el mismo archivo.
  const filename = join(dir.path, 'control.sqlite');
  try {
    await t.test('edición con control de versión', async (ctx) => {
      const a = await server(ctx, filename);
      await a.login();
      const add = async (resource, body) =>
        assert.equal((await a.send(`/admin/${resource}`, 'POST', body)).status, 201);
      await add('currencies', {
        code: 'CAD',
        name: 'Dólar canadiense',
        minorUnits: 2,
        manualRate: 1.5,
      });
      await add('countries', {
        code: 'CA',
        name: 'Canadá',
        currencyCode: 'CAD',
        taxIdScheme: 'ALPHANUMERIC',
        taxRate: 0.2,
      });
      await add('tariffs', {
        name: 'Equipo',
        tiers: [
          { fromUser: 1, unitCents: 1250 },
          { fromUser: 6, unitCents: 900 },
        ],
      });
      const tariff = (await a.send('/admin/data')).data.tariffs.find((t) => t.name === 'Equipo');
      await add('plans', { name: 'Equipo', tariffId: tariff.id });
      await add('customers', { ...company, plan: 'Equipo', country: 'CA', taxId: 'CA123' });
      const customer = (await a.send('/customers')).data[0];
      const usage = { customerId: customer.id, activeUsers: 7, storageGb: 1, apiCalls: 0 };
      const saved = await a.send('/simulations', 'POST', usage);
      assert.equal(saved.data.totalCents, 9660);
      const revised = { ...tariff, tiers: [tariff.tiers[0], { fromUser: 6, unitCents: 850 }] };
      const path = `/admin/tariffs/${tariff.id}`;
      assert.equal((await a.send(path, 'PUT', revised)).status, 409);
      assert.equal((await a.send(path, 'PUT', revised, tariff.revision)).status, 200);
      assert.equal((await a.send(path, 'PUT', tariff, tariff.revision)).status, 409);
      assert.equal((await a.send('/simulations', 'POST', usage)).data.totalCents, 9540);
      assert.equal(
        (await a.send(`/customers/${customer.id}`)).data.simulations[1].totalCents,
        9660,
      );
      const plan = (await a.send('/admin/data')).data.plans.find((p) => p.name === 'Equipo');
      for (const [section, key] of [
        ['countries', 'CA'],
        ['currencies', 'CAD'],
        ['tariffs', tariff.id],
        ['plans', plan.id],
        ['currencies', 'EUR'],
      ]) {
        const record = await a.row(section, key);
        const status = (
          await a.send(`/admin/${section}/${key}`, 'DELETE', undefined, record.revision)
        ).status;
        assert.equal(status, 409);
      }
      const c = await a.row('countries', 'CA');
      assert.equal(
        (await a.send('/admin/countries/CA', 'PUT', { ...c, taxIdScheme: 'ES_NIF' }, c.revision))
          .status,
        409,
      );
      const fx = await a.row('currencies', 'CAD');
      assert.equal(
        (await a.send('/admin/currencies/CAD', 'PUT', { ...fx, manualRate: 1.25 }, fx.revision))
          .status,
        200,
      );
    });
    const reopened = openStore(filename);
    try {
      assert.equal(reopened.catalog().currencies.find((c) => c.code === 'CAD').manualRate, 1.25);
      assert.equal(reopened.history(1).length, 2);
    } finally {
      reopened.close();
    }
  } finally {
    dir.remove();
  }
});

test('borrar una empresa exige la versión vigente y elimina su historial sin reutilizar su identificador', async (t) => {
  const a = await server(t);
  await a.login();
  const old = (await a.send('/customers', 'POST', company)).data;
  const path = `/admin/customers/${old.id}`;
  const row = await a.row('customers', old.id);
  assert.equal((await a.send(path, 'PUT', { ...old, email: 'mal' }, row.revision)).status, 422);
  assert.equal(
    (await a.send(path, 'PUT', { ...old, companyName: 'Cambio' }, row.revision)).status,
    200,
  );
  const before = await a.row('customers', old.id);
  const usage = { customerId: old.id, activeUsers: 1, storageGb: 1, apiCalls: 0 };
  await a.send('/simulations', 'POST', usage);
  assert.equal((await a.send(path, 'DELETE', undefined, before.revision)).status, 409);
  const current = await a.row('customers', old.id);
  assert.equal(current.simulationCount, 1);
  assert.equal((await a.send(path, 'DELETE', undefined, current.revision)).status, 200);
  assert.equal((await a.send(`/customers/${old.id}`)).status, 404);
  assert.deepEqual(a.store.history(old.id), []);
  assert.notEqual((await a.send('/customers', 'POST', company)).data.id, old.id);
  assert.equal((await a.send('/simulations', 'POST', usage)).status, 404);
});

test('la migración desde la versión 1 conserva las empresas y activa las cotizaciones manuales', () => {
  const dir = mkdtempDisposableSync(join(tmpdir(), 'roams-v1-'));
  try {
    const file = join(dir.path, 'v1.sqlite');
    const old = new DatabaseSync(file);
    try {
      for (const script of ['schema', 'seed'])
        old.exec(readFileSync(new URL(`../backend/sql/${script}.sql`, import.meta.url), 'utf8'));
      old
        .prepare('INSERT INTO customers VALUES(8,?,?,?,?,?)')
        .run(company.companyName, company.taxId, company.email, 'FR', 1);
      old.exec('PRAGMA user_version=1');
    } finally {
      old.close();
    }
    const migrated = openStore(file);
    try {
      assert.equal(migrated.getCustomer(8).email, company.email);
      assert.deepEqual(
        migrated.catalog().currencies.find((c) => c.code === 'EUR'),
        { code: 'EUR', name: 'Euro', minorUnits: 2 },
      );
    } finally {
      migrated.close();
    }
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      assert.equal(db.prepare('PRAGMA user_version').get().user_version, 12);
      assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
    } finally {
      db.close();
    }
  } finally {
    dir.remove();
  }
});
