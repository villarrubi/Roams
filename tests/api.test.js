import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createApi } from '../backend/api.js';
import { openStore } from '../backend/store.js';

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

async function startApi(t, filename = ':memory:') {
  const store = openStore(filename);
  const logs = [];
  const server = createApi(store, (line) => logs.push(JSON.parse(line)));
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
  return { request, close, logs };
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

test('las altas rechazadas conservan los clientes previos y los logs omiten datos personales', async (t) => {
  const { request, logs } = await startApi(t);
  const saved = await request('/customers', company);
  for (const [field, value] of [
    ['companyName', '   '],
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
    const earlier = await first.request('/simulations', { customerId, ...usage });
    assert.equal(earlier.status, 201);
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
  const { db, request } = await startFileApi(t);
  const customerId = (await request('/customers', company)).data.id;
  db.exec(`CREATE TRIGGER rechazo_importe BEFORE INSERT ON simulation_amounts WHEN NEW.kind = 'tax'
    BEGIN SELECT RAISE(ABORT, 'fallo de prueba'); END;`);
  assertError(await request('/simulations', { ...usage, customerId }), 500, 'server');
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
