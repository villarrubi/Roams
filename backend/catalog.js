const tiersSql = `
  SELECT id AS tariffId, 1 AS fromUser, firstUnitCents AS unitCents FROM tariffs
  UNION ALL
  SELECT tariffId, fromUser, unitCents FROM tariff_tiers
`;

const catalogTables = new Set([
  'currencies',
  'tax_id_schemes',
  'countries',
  'tariffs',
  'tariff_tiers',
  'plans',
]);

export function updateCatalogValue(db, table, keys, field, previousValue, nextValue) {
  if (!catalogTables.has(table)) throw new Error('Selecciona una tabla de parametría.');
  const columns = db.prepare('SELECT name, pk FROM pragma_table_info(?) ORDER BY pk').all(table);
  const primaryKey = columns.filter((column) => column.pk > 0);
  if (primaryKey.length !== keys.length) {
    throw new Error(
      `Indica la clave en este orden: ${primaryKey.map(({ name }) => name).join(', ')}.`,
    );
  }
  if (!columns.some((column) => column.name === field && column.pk === 0)) {
    throw new Error('Selecciona una columna editable del catálogo.');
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
  const currencies = db
    .prepare('SELECT code, name, minorUnits FROM currencies ORDER BY code')
    .all();
  const countries = db
    .prepare(
      `
    SELECT c.code, c.name, c.currencyCode, c.taxRate, c.taxIdScheme, s.hint AS taxIdHint
    FROM countries AS c JOIN tax_id_schemes AS s ON s.code = c.taxIdScheme
    ORDER BY c.name, c.code
  `,
    )
    .all();
  const plans = db.prepare('SELECT id, name, tariffId FROM plans ORDER BY name').all();
  const tariffs = db.prepare('SELECT id, name FROM tariffs ORDER BY name').all();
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
