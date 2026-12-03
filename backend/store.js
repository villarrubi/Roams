import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { normalizeTaxId } from '../shared/tax-id.js';

function foldName(name) {
  return name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function openStore(filename) {
  if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);
  try {
    db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;
      BEGIN;
      CREATE TABLE IF NOT EXISTS customers (
        id INTEGER PRIMARY KEY,
        companyName TEXT NOT NULL,
        taxId TEXT NOT NULL,
        email TEXT NOT NULL,
        country TEXT NOT NULL,
        plan TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS simulations (
        id INTEGER PRIMARY KEY,
        customerId INTEGER NOT NULL REFERENCES customers(id),
        createdAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        activeUsers INTEGER NOT NULL CHECK (activeUsers >= 0),
        storageGb REAL NOT NULL CHECK (storageGb >= 0),
        apiCalls INTEGER NOT NULL CHECK (apiCalls >= 0),
        taxRate REAL NOT NULL CHECK (taxRate >= 0),
        baseCents INTEGER NOT NULL CHECK (baseCents >= 0),
        taxCents INTEGER NOT NULL CHECK (taxCents >= 0),
        totalCents INTEGER NOT NULL CHECK (totalCents = baseCents + taxCents)
      ) STRICT;
      CREATE INDEX IF NOT EXISTS simulations_customer_history
        ON simulations (customerId, createdAt DESC, id DESC);
      COMMIT;
    `);
    db.function('fold_name', { deterministic: true }, foldName);
    db.function('normalize_tax_id', { deterministic: true }, (query, country) =>
      normalizeTaxId(query, country),
    );

    const addCustomer = db.prepare(`
      INSERT INTO customers (companyName, taxId, email, country, plan)
      VALUES (?, ?, ?, ?, ?) RETURNING *
    `);
    const search = db.prepare(`
      SELECT * FROM customers
      WHERE instr(fold_name(companyName), fold_name(?)) > 0
         OR taxId = normalize_tax_id(?, country)
      ORDER BY fold_name(companyName), id
    `);
    const getCustomer = db.prepare('SELECT * FROM customers WHERE id = ?');
    const history = db.prepare(`
      SELECT * FROM simulations WHERE customerId = ? ORDER BY createdAt DESC, id DESC
    `);
    const addSimulation = db.prepare(`
      INSERT INTO simulations (customerId, activeUsers, storageGb, apiCalls, taxRate, baseCents, taxCents, totalCents)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING *
    `);

    return {
      addCustomer({ companyName, taxId, email, country, plan }) {
        return addCustomer.get(companyName, taxId, email, country, plan);
      },
      search(query) {
        return search.all(query, query);
      },
      getCustomer(id) {
        return getCustomer.get(id);
      },
      history(customerId) {
        return history.all(customerId);
      },
      addSimulation(customerId, { activeUsers, storageGb, apiCalls }, taxRate, invoice) {
        return addSimulation.get(
          customerId,
          activeUsers,
          storageGb,
          apiCalls,
          taxRate,
          invoice.baseCents,
          invoice.taxCents,
          invoice.totalCents,
        );
      },
      close() {
        db.close();
      },
    };
  } catch (error) {
    db.close();
    throw error;
  }
}
