import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { normalizeTaxId } from '../shared/tax-id.js';
import { readCatalog, readPricingTiers, updateCatalogValue } from './catalog.js';
import { initializeDatabase, inTransaction } from './database.js';

function foldName(name) {
  return name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function openStore(filename) {
  if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);
  try {
    initializeDatabase(db);
    db.function('fold_name', { deterministic: true }, foldName);
    db.function('normalize_tax_id', { deterministic: true }, normalizeTaxId);

    const customerFields = `
      c.id, c.companyName, c.taxId, c.email, c.countryCode AS country, p.name AS plan`;
    const customerTables = `
      FROM customers c JOIN plans p ON p.id = c.planId
      JOIN countries co ON co.code = c.countryCode`;
    const search = db.prepare(`
      SELECT ${customerFields} ${customerTables}
      WHERE instr(fold_name(c.companyName), fold_name(?)) > 0
         OR c.taxId = normalize_tax_id(?, co.taxIdScheme)
      ORDER BY fold_name(c.companyName), c.id
    `);
    const getCustomer = db.prepare(`
      SELECT ${customerFields}, co.taxRate, p.tariffId ${customerTables} WHERE c.id = ?
    `);
    const getCountry = db.prepare(
      'SELECT code, taxRate, taxIdScheme FROM countries WHERE code = ?',
    );
    const getPlan = db.prepare('SELECT id, name FROM plans WHERE name = ?');
    const addCustomer = db.prepare(`
      INSERT INTO customers (companyName, taxId, email, countryCode, planId)
      VALUES (?, ?, ?, ?, ?) RETURNING id
    `);
    const simulationFields = `
      SELECT s.id, s.customerId, s.createdAt, s.activeUsers, s.storageGb, s.apiCalls, s.taxRate,
             base.amountCents AS baseCents, tax.amountCents AS taxCents,
             base.amountCents + tax.amountCents AS totalCents
      FROM simulations s
      JOIN simulation_amounts base ON base.simulationId = s.id AND base.kind = 'base'
      JOIN simulation_amounts tax ON tax.simulationId = s.id AND tax.kind = 'tax'`;
    const history = db.prepare(`
      ${simulationFields} WHERE s.customerId = ? ORDER BY s.createdAt DESC, s.id DESC
    `);
    const getSimulation = db.prepare(`${simulationFields} WHERE s.id = ?`);
    const addSimulation = db.prepare(`
      INSERT INTO simulations (customerId, activeUsers, storageGb, apiCalls, taxRate)
      VALUES (?, ?, ?, ?, ?) RETURNING id
    `);
    const addAmounts = db.prepare(`
      INSERT INTO simulation_amounts (simulationId, kind, amountCents)
      VALUES (?, 'base', ?), (?, 'tax', ?)
    `);

    return {
      read(operation) {
        return inTransaction(db, 'BEGIN', operation);
      },
      write(operation) {
        return inTransaction(db, 'BEGIN IMMEDIATE', operation);
      },
      catalog: () => readCatalog(db),
      updateParameter: (table, keys, field, previousValue, nextValue) =>
        updateCatalogValue(db, table, keys, field, previousValue, nextValue),
      pricingTiers: (tariffId) => readPricingTiers(db, tariffId),
      country: (code) => getCountry.get(code),
      plan: (name) => getPlan.get(name),
      addCustomer({ companyName, taxId, email, country, plan, planId }) {
        const { id } = addCustomer.get(companyName, taxId, email, country, planId);
        return { id, companyName, taxId, email, country, plan };
      },
      search: (query) => search.all(query, query),
      getCustomer: (id) => getCustomer.get(id),
      history: (customerId) => history.all(customerId),
      addSimulation({ customerId, activeUsers, storageGb, apiCalls }, taxRate, invoice) {
        const { id } = addSimulation.get(customerId, activeUsers, storageGb, apiCalls, taxRate);
        addAmounts.run(id, invoice.baseCents, id, invoice.taxCents);
        return getSimulation.get(id);
      },
      close: () => db.close(),
    };
  } catch (error) {
    db.close();
    throw error;
  }
}
