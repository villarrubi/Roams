import { OperatorError } from '../shared/errors.js';
const tiersSql = `
  SELECT id AS tariffId, 1 AS fromUser, firstUnitCents AS unitCents FROM tariffs
  UNION ALL
  SELECT tariffId, fromUser, unitCents FROM tariff_tiers
`;

const currenciesSql = `SELECT c.code, c.name, c.minorUnits, r.unitsPerEuro AS manualRate
  FROM currencies c LEFT JOIN currency_rates r ON r.currencyCode = c.code`;
const countriesSql = `SELECT c.code, c.name, c.currencyCode, c.taxRate, c.taxIdScheme, s.hint AS taxIdHint
  FROM countries c JOIN tax_id_schemes s ON s.code = c.taxIdScheme`;
const plansSql = 'SELECT id, name, tariffId FROM plans';
const tariffsSql = 'SELECT id, name FROM tariffs';

function currencyRecord({ manualRate, ...currency }) {
  return manualRate === null ? currency : { ...currency, manualRate };
}

const catalogTables = new Set([
  'currencies',
  'tax_id_schemes',
  'countries',
  'tariffs',
  'tariff_tiers',
  'plans',
]);

export function updateCatalogValue(db, table, keys, field, previousValue, nextValue) {
  if (!catalogTables.has(table)) throw new OperatorError('Selecciona una tabla de parametría.');
  const columns = db.prepare('SELECT name, pk FROM pragma_table_info(?) ORDER BY pk').all(table);
  const primaryKey = columns.filter((column) => column.pk > 0);
  if (primaryKey.length !== keys.length) {
    throw new OperatorError(
      `Indica la clave en este orden: ${primaryKey.map(({ name }) => name).join(', ')}.`,
    );
  }
  if (!columns.some((column) => column.name === field && column.pk === 0)) {
    throw new OperatorError('Selecciona una columna editable del catálogo.');
  }
  const matchKey = primaryKey.map(({ name }) => `"${name}" = ?`).join(' AND ');
  const statement = db.prepare(
    `UPDATE "${table}" SET "${field}" = ? WHERE ${matchKey} AND "${field}" = ?`,
  );
  return statement.run(nextValue, ...keys, previousValue).changes === 1;
}

export function readPricingTiers(db, tariffId) {
  return db
    .prepare(
      `
    SELECT fromUser, unitCents FROM (${tiersSql}) WHERE tariffId = ? ORDER BY fromUser
  `,
    )
    .all(tariffId);
}

export function readCatalog(db) {
  const currencies = db.prepare(`${currenciesSql} ORDER BY c.code`).all().map(currencyRecord);
  const countries = db.prepare(`${countriesSql} ORDER BY c.name, c.code`).all();
  const plans = db.prepare(`${plansSql} ORDER BY name`).all();
  const tariffs = db.prepare(`${tariffsSql} ORDER BY name`).all();
  const tiersByTariff = new Map(tariffs.map((tariff) => [tariff.id, []]));
  for (const { tariffId, fromUser, unitCents } of db
    .prepare(`${tiersSql} ORDER BY tariffId, fromUser`)
    .all()) {
    tiersByTariff.get(tariffId).push({ fromUser, unitCents });
  }
  return {
    countries,
    currencies,
    plans,
    tariffs: tariffs.map((tariff) => ({ ...tariff, tiers: tiersByTariff.get(tariff.id) })),
  };
}

export function readCatalogRecord(db, resource, key) {
  if (resource === 'countries') return db.prepare(`${countriesSql} WHERE c.code=?`).get(key);
  if (resource === 'plans') return db.prepare(`${plansSql} WHERE id=?`).get(key);
  if (resource === 'currencies') {
    const row = db.prepare(`${currenciesSql} WHERE c.code=?`).get(key);
    return row && currencyRecord(row);
  }
  if (resource === 'tariffs') {
    const row = db.prepare(`${tariffsSql} WHERE id=?`).get(key);
    return row && { ...row, tiers: readPricingTiers(db, row.id) };
  }
}
