import assert from 'node:assert/strict';
import { setupAccounts, loadStaffConfig } from '../../backend/staff-config.js';
import { calculateInvoice } from '../../shared/billing.js';

const company = {
  companyName: 'Taller Boreal de ensayo',
  taxId: '422260208',
  email: 'ventas@example.test',
  country: 'FR',
  plan: 'Esencial',
};
const usage = { activeUsers: 15, storageGb: 2.5, apiCalls: 250 };
const origin = 'https://panel.example.test';

export function seedRecoveryData(store, database) {
  setupAccounts(store, database, origin);
  const { key } = loadStaffConfig(database);
  store.write(() => {
    const plan = store.plan(company.plan);
    const { id } = store.addCustomer({ ...company, planId: plan.id });
    const { taxRate } = store.country(company.country);
    const invoice = calculateInvoice(
      usage,
      taxRate,
      store.pricingTiers(store.getCustomer(id).tariffId),
    );
    store.audit.append(key, { actor: 'bruno.demo', operation: 'alta_empresa', target: String(id) });
    const simulation = store.addSimulation({ customerId: id, ...usage }, taxRate, invoice);
    store.audit.append(key, {
      actor: 'bruno.demo',
      operation: 'simulacion',
      target: String(simulation.id),
    });
  });
}

export function verifyRecoveryData(store, database) {
  const config = loadStaffConfig(database);
  assert.equal(config.origin, origin);
  const customers = store.search('Boreal');
  assert.equal(customers.length, 1);
  assert.deepEqual({ ...customers[0] }, { id: 1, ...company });
  const history = store.history(1);
  assert.equal(history.length, 1);
  const [quote] = history;
  assert.ok(Date.parse(quote.createdAt));
  assert.deepEqual(
    { ...quote },
    {
      id: 1,
      customerId: 1,
      createdAt: quote.createdAt,
      ...usage,
      taxRate: 0.2,
      baseCents: 14000,
      taxCents: 2800,
      totalCents: 16800,
    },
  );
  assert.equal(store.staff.list().length, 4);
  assert.equal(store.audit.verify(config.key).count, 6);
  store.write(() =>
    store.audit.append(config.key, { actor: 'alba.demo', operation: 'ensayo_restauracion' }),
  );
  assert.equal(store.audit.verify(config.key).count, 7);
}
