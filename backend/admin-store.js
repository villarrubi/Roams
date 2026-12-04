import { createHash } from 'node:crypto';
import { readAdminValuesWithLookup } from '../shared/admin-validation.js';
import { FieldError } from '../shared/errors.js';
import { readCatalog, readCatalogRecord } from './catalog.js';
import { preparePage } from './database.js';
import { HttpError } from './http.js';
import { readVerifiedCustomer } from './validation.js';

const resources = {
  customers: { key: 'id', columns: ['companyName', 'taxId', 'email', 'countryCode', 'planId'] },
  tariffs: { key: 'id', columns: ['name', 'firstUnitCents'] },
  plans: { key: 'id', columns: ['name', 'tariffId'] },
  countries: { key: 'code', columns: ['name', 'currencyCode', 'taxRate', 'taxIdScheme'] },
  currencies: { key: 'code', columns: ['name', 'minorUnits'] },
};

function revision(row) {
  return createHash('sha256').update(JSON.stringify(row)).digest('base64url');
}

const customersSql = `SELECT c.id, c.companyName, c.taxId, c.email, c.countryCode AS country, p.name AS plan,
    (SELECT COUNT(*) FROM simulations s WHERE s.customerId=c.id) AS simulationCount
    FROM customers c JOIN plans p ON p.id=c.planId`;

export function prepareAdminData(db) {
  const sql = `${customersSql} ORDER BY c.companyName, c.id`;
  const allCustomers = db.prepare(sql);
  const customersPage = preparePage(db, sql, 'SELECT count(*) AS total FROM customers');
  return (includeCustomers = true, page) => {
    const data = readCatalog(db);
    let customerPage;
    if (includeCustomers) {
      if (page === undefined) data.customers = allCustomers.all();
      else {
        const { items, ...info } = customersPage({}, page);
        data.customers = items;
        customerPage = info;
      }
    }
    for (const resource of Object.keys(data))
      data[resource] = data[resource].map((row) => ({ ...row, revision: revision(row) }));
    if (customerPage) data.customerPage = customerPage;
    return data;
  };
}

export function auditValues(db, resource, target) {
  if (resource === 'customers' || target == null) return {};
  const row = readCatalogRecord(db, resource, target);
  if (!row) return {};
  const fields = {
    countries: ['taxRate', 'currencyCode', 'taxIdScheme'],
    currencies: ['minorUnits', 'manualRate'],
    tariffs: ['tiers'],
    plans: ['tariffId'],
  };
  return Object.fromEntries(fields[resource].map((field) => [field, row[field] ?? null]));
}

function writeRelated(db, resource, key, values) {
  if (resource === 'tariffs') {
    db.prepare('DELETE FROM tariff_tiers WHERE tariffId=?').run(key);
    const insert = db.prepare(
      'INSERT INTO tariff_tiers(tariffId,fromUser,unitCents) VALUES(?,?,?)',
    );
    for (const tier of values.tiers.slice(1)) insert.run(key, tier.fromUser, tier.unitCents);
  }
  if (resource === 'currencies') {
    db.prepare('DELETE FROM currency_rates WHERE currencyCode=?').run(key);
    if (values.manualRate !== null)
      db.prepare('INSERT INTO currency_rates(currencyCode,unitsPerEuro) VALUES(?,?)').run(
        key,
        values.manualRate,
      );
  }
}

export function changeAdminData(
  db,
  addCustomer,
  lookup,
  resource,
  key,
  method,
  body,
  previousRevision,
  identifiedTaxId,
) {
  // Los identificadores SQL proceden exclusivamente de esta lista cerrada; todos los valores se enlazan.
  if (!Object.hasOwn(resources, resource))
    throw new HttpError(404, 'resource', 'La sección no existe.');
  const config = resources[resource];
  let current;
  if (method !== 'POST') {
    current =
      resource === 'customers'
        ? db.prepare(`${customersSql} WHERE c.id=?`).get(key)
        : readCatalogRecord(db, resource, key);
    if (!current || String(current[config.key]) !== key)
      throw new HttpError(404, 'record', 'El registro ya no existe.');
    if (`"${revision(current)}"` !== previousRevision)
      throw new HttpError(
        409,
        'revision',
        'El registro ha cambiado. Recarga los datos antes de continuar.',
      );
  }
  try {
    if (method === 'DELETE') {
      if (resource === 'currencies' && key === 'EUR')
        throw new HttpError(409, 'code', 'El euro es la moneda base y debe conservarse.');
      if (resource === 'customers')
        db.prepare('DELETE FROM simulations WHERE customerId=?').run(key);
      db.prepare(`DELETE FROM ${resource} WHERE ${config.key}=?`).run(key);
      return key;
    }
    const values =
      resource === 'customers'
        ? readVerifiedCustomer(body, lookup, identifiedTaxId)
        : readAdminValuesWithLookup(resource, body, lookup);
    if (resource === 'customers' && method === 'POST') {
      return addCustomer(values).id;
    }
    if (current && config.key === 'code' && key !== values.code)
      throw new FieldError('code', 'El código de un registro existente es fijo.');
    if (
      resource === 'countries' &&
      current &&
      current.taxIdScheme !== values.taxIdScheme &&
      db.prepare('SELECT 1 FROM customers WHERE countryCode=? LIMIT 1').get(key)
    ) {
      throw new HttpError(
        409,
        'taxIdScheme',
        'Hay empresas registradas con el método fiscal actual.',
      );
    }
    const row = { ...values };
    if (resource === 'customers') row.countryCode = values.country;
    if (resource === 'tariffs') row.firstUnitCents = values.tiers[0].unitCents;
    const columns = config.columns;
    const parameters = columns.map((column) => row[column]);
    if (method === 'POST') {
      const insertColumns = [...columns];
      if (config.key === 'code') {
        insertColumns.push('code');
        parameters.push(values.code);
      }
      const placeholders = insertColumns.map(() => '?').join(',');
      key = db
        .prepare(
          `INSERT INTO ${resource}(${insertColumns.join(',')}) VALUES(${placeholders}) RETURNING ${config.key}`,
        )
        .get(...parameters)[config.key];
    } else {
      const assignments = columns.map((column) => `${column}=?`).join(',');
      db.prepare(`UPDATE ${resource} SET ${assignments} WHERE ${config.key}=?`).run(
        ...parameters,
        key,
      );
    }
    writeRelated(db, resource, key, values);
    return key;
  } catch (error) {
    if (error.errcode === 787)
      throw new HttpError(
        409,
        'record',
        'Otro registro utiliza este dato. Reasigna sus referencias antes de eliminarlo.',
      );
    if ([1555, 2067].includes(error.errcode)) {
      const field = config.key === 'code' ? 'code' : 'name';
      throw new HttpError(409, field, 'Ya existe un registro con ese valor.');
    }
    throw error;
  }
}
