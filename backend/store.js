import { OperatorError } from '../shared/errors.js';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { normalizeTaxId } from '../shared/tax-id.js';
import { prepareAdminData, auditValues, changeAdminData } from './admin-store.js';
import { makeStaffStore } from './staff-store.js';
import { makeAudit } from './audit.js';
import { prepareCustomerInsert } from './customer-insert.js';
import { readCatalog, readCatalogRecord, readPricingTiers, updateCatalogValue } from './catalog.js';
import { initializeDatabase, inTransaction, preparePage } from './database.js';
import { prepareDatabaseDirectory } from './database-directory.js';
import { prepareLoginAttempts } from './login-attempts.js';
import { preparePasswordResets } from './password-reset-store.js';
import { preparePasskeys } from './passkey-store.js';

function foldName(name) {
  return name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function simulationRecord({
  code,
  minorUnits,
  unitsPerEuro,
  baseMinor,
  taxMinor,
  totalMinor,
  ...row
}) {
  if (code) row.quote = { code, minorUnits, unitsPerEuro, baseMinor, taxMinor, totalMinor };
  return row;
}

export function openStore(filename) {
  if (filename !== ':memory:') prepareDatabaseDirectory(dirname(filename));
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
    const directoryOrder = 'ORDER BY fold_name(c.companyName), c.id';
    const directorySql = `SELECT ${customerFields} ${customerTables}`;
    // CROSS JOIN normaliza el identificador una vez por país. IN evita repetir las fichas que coinciden por ambas vías.
    const matchFilter = `WHERE c.id IN (
        SELECT id FROM customers WHERE instr(fold_name(companyName), :name) > 0
        UNION ALL
        SELECT candidate.id FROM countries country CROSS JOIN customers candidate
        WHERE candidate.countryCode = country.code AND candidate.taxId = normalize_tax_id(:query, country.taxIdScheme)
      )`;
    const allSql = `${directorySql} ${directoryOrder}`;
    const searchSql = `${directorySql} ${matchFilter} ${directoryOrder}`;
    const directory = db.prepare(allSql);
    const search = db.prepare(searchSql);
    const directoryPage = preparePage(db, allSql, 'SELECT count(*) AS total FROM customers');
    const matchesPage = preparePage(
      db,
      searchSql,
      `SELECT count(*) AS total FROM customers c ${matchFilter}`,
    );
    const getCustomer = db.prepare(`
      SELECT ${customerFields}, co.taxRate, p.tariffId ${customerTables} WHERE c.id = ?
    `);
    const getCountry = db.prepare(
      'SELECT code, taxRate, taxIdScheme FROM countries WHERE code = ?',
    );
    const getPlan = db.prepare('SELECT id, name FROM plans WHERE name = ?');
    const getTariffId = db.prepare('SELECT id FROM tariffs WHERE id = ?');
    const getCurrencyCode = db.prepare('SELECT code FROM currencies WHERE code = ?');
    const lookup = {
      country: (code) => getCountry.get(code),
      plan: (name) => getPlan.get(name),
      hasTariff: (id) => Boolean(getTariffId.get(id)),
      hasCurrency: (code) => Boolean(getCurrencyCode.get(code)),
    };
    const addCustomer = prepareCustomerInsert(db);
    const simulationTables = `FROM simulations s
      JOIN simulation_amounts base ON base.simulationId = s.id AND base.kind = 'base'
      JOIN simulation_amounts tax ON tax.simulationId = s.id AND tax.kind = 'tax'`;
    const simulationFields = `SELECT s.id, s.customerId, s.createdAt, s.activeUsers, s.storageGb, s.apiCalls, s.taxRate,
             base.amountCents AS baseCents, tax.amountCents AS taxCents,
             base.amountCents + tax.amountCents AS totalCents,
             q.code, q.minorUnits, q.unitsPerEuro, q.baseMinor, q.taxMinor, q.totalMinor
             ${simulationTables} LEFT JOIN simulation_quotes q ON q.simulationId = s.id`;
    const historySql = `${simulationFields} WHERE s.customerId = :customerId ORDER BY s.createdAt DESC, s.id DESC`;
    const history = db.prepare(historySql);
    const historyPage = preparePage(
      db,
      historySql,
      `SELECT count(*) AS total ${simulationTables} WHERE s.customerId = :customerId`,
    );
    const getSimulation = db.prepare(`${simulationFields} WHERE s.id = ?`);
    const addSimulation = db.prepare(`
      INSERT INTO simulations (customerId, activeUsers, storageGb, apiCalls, taxRate)
      VALUES (?, ?, ?, ?, ?) RETURNING id
    `);
    const addAmounts = db.prepare(`
      INSERT INTO simulation_amounts (simulationId, kind, amountCents)
      VALUES (?, 'base', ?), (?, 'tax', ?)
    `);
    const addQuote = db.prepare(`
      INSERT INTO simulation_quotes (simulationId, code, minorUnits, unitsPerEuro, baseMinor, taxMinor, totalMinor)
      VALUES (:simulationId, :code, :minorUnits, :unitsPerEuro, :baseMinor, :taxMinor, :totalMinor)
    `);

    const audit = makeAudit(db);
    return {
      audit,
      staff: makeStaffStore(db),
      passkeys: preparePasskeys(db),
      loginAttempts: prepareLoginAttempts(db),
      passwordResets: preparePasswordResets(db),
      read(operation) {
        return inTransaction(db, 'BEGIN', operation);
      },
      write(operation) {
        return inTransaction(db, 'BEGIN IMMEDIATE', operation);
      },
      catalog: () => readCatalog(db),
      adminData: prepareAdminData(db),
      auditValues: (resource, target) => auditValues(db, resource, target),
      changeAdminData: (...args) => changeAdminData(db, addCustomer, lookup, ...args),
      updateParameter: (table, keys, field, previousValue, nextValue) => {
        return inTransaction(db, 'BEGIN IMMEDIATE', () => {
          if (audit.active())
            throw new OperatorError(
              'Modifica la parametría desde el panel con tu cuenta personal.',
            );
          return updateCatalogValue(db, table, keys, field, previousValue, nextValue);
        });
      },
      pricingTiers: (tariffId) => readPricingTiers(db, tariffId),
      country: lookup.country,
      currency: (code) => readCatalogRecord(db, 'currencies', code),
      plan: lookup.plan,
      addCustomer,
      search: (query) => (query ? search.all({ name: foldName(query), query }) : directory.all()),
      searchPage: (query, page) =>
        query ? matchesPage({ name: foldName(query), query }, page) : directoryPage({}, page),
      getCustomer: (id) => getCustomer.get(id),
      history: (customerId) => history.all({ customerId }).map(simulationRecord),
      historyPage(customerId, page) {
        const result = historyPage({ customerId }, page);
        return { ...result, items: result.items.map(simulationRecord) };
      },
      addSimulation({ customerId, activeUsers, storageGb, apiCalls }, taxRate, invoice, quote) {
        const { id } = addSimulation.get(customerId, activeUsers, storageGb, apiCalls, taxRate);
        addAmounts.run(id, invoice.baseCents, id, invoice.taxCents);
        if (quote) addQuote.run({ simulationId: id, ...quote });
        return simulationRecord(getSimulation.get(id));
      },
      close: () => db.close(),
    };
  } catch (error) {
    db.close();
    throw error;
  }
}
