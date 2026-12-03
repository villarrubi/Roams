import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync, mkdtempSync, rmdirSync, unlinkSync } from 'node:fs';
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
      data: await response.json(),
    };
  }
  return { request, close, logs };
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
  assert.deepEqual(detail.data, { ...dni.data, taxRate: 0.21, simulations: [] });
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
  assertError(await request('/simulations', '{'), 400, 'body');
  assertError(await request('/simulations', { ...body, customerId: 999 }), 404, 'customerId');
  assert.deepEqual((await request(`/customers/${customerId}`)).data.simulations, [saved.data]);
});

test('una SQLite reabierta mantiene el historial, el consumo y el impuesto originales', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'roams-api-'));
  const filename = join(directory, 'test.sqlite');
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
      db.prepare('UPDATE customers SET country = ? WHERE id = ?').run('ES', customerId);
      db.prepare('UPDATE customers SET country = ? WHERE id = ?').run('ZZ', spanish.data.id);
    } finally {
      db.close();
    }
    const reopened = await startApi(t, filename);
    running = reopened;
    const detail = await reopened.request(`/customers/${customerId}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.data.taxRate, 0.21);
    assert.deepEqual(detail.data.simulations, [latest.data, earlier.data]);
    assertError(
      await reopened.request('/simulations', { customerId: spanish.data.id, ...usage }),
      422,
      'country',
    );
    await reopened.close();
    const recovered = new DatabaseSync(filename, { readOnly: true });
    try {
      assert.equal(recovered.prepare('SELECT count(*) AS n FROM simulations').get().n, 2);
    } finally {
      recovered.close();
    }
  } finally {
    await running?.close();
    if (existsSync(filename)) unlinkSync(filename);
    rmdirSync(directory);
  }
});
