import { OperatorError } from '../shared/errors.js';
import { readFileSync } from 'node:fs';

const SQLITE_BUSY = 5;
const latestSchemaVersion = 13;

function sql(name) {
  return readFileSync(new URL(`./sql/${name}.sql`, import.meta.url), 'utf8');
}

export function inTransaction(db, begin, operation) {
  db.exec(begin);
  try {
    const result = operation();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}

export function isDatabaseBusy(error) {
  // Los códigos extendidos de SQLite conservan el código primario en el byte inferior.
  return error?.code === 'ERR_SQLITE_ERROR' && (error.errcode & 0xff) === SQLITE_BUSY;
}

export function preparePage(db, listSql, countSql) {
  const pageSize = 25;
  const count = db.prepare(countSql);
  const rows = db.prepare(`${listSql} LIMIT :limit OFFSET :offset`);
  return (params, requestedPage) => {
    const { total } = count.get(params);
    const page = Math.min(requestedPage, Math.max(1, Math.ceil(total / pageSize)));
    const items = rows.all({ ...params, limit: pageSize, offset: (page - 1) * pageSize });
    return { items, page, pageSize, total };
  };
}

function installSchema(db) {
  const legacyTables = db
    .prepare(
      `
    SELECT name FROM sqlite_schema WHERE type = 'table' AND name IN ('customers', 'simulations')
  `,
    )
    .all();
  if (legacyTables.length === 1)
    throw new OperatorError('El esquema anterior de SQLite está incompleto.');
  const migrate = legacyTables.length === 2;
  if (migrate) {
    const invalidTotal = db
      .prepare('SELECT 1 FROM simulations WHERE totalCents <> baseCents + taxCents LIMIT 1')
      .get();
    if (invalidTotal)
      throw new OperatorError('Hay un total histórico que no coincide con su desglose.');
    db.exec(`
      DROP INDEX IF EXISTS simulations_customer_history;
      ALTER TABLE simulations RENAME TO legacy_simulations;
      ALTER TABLE customers RENAME TO legacy_customers;
    `);
  }
  db.exec(sql('schema'));
  db.exec(sql('seed'));
  if (migrate) db.exec(sql('import-legacy'));
  if (db.prepare('PRAGMA foreign_key_check').get()) {
    throw new OperatorError('La migración contiene referencias que no se pueden resolver.');
  }
}

export function initializeDatabase(db) {
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA read_uncommitted = OFF');
  const { journal_mode: mode } = db.prepare('PRAGMA journal_mode = WAL').get();
  if (mode !== 'wal' && mode !== 'memory')
    throw new OperatorError('No se pudo activar WAL en SQLite.');
  db.exec('PRAGMA synchronous = FULL');
  const schemaVersion = db.prepare('PRAGMA user_version');
  if (schemaVersion.get().user_version === latestSchemaVersion) return;
  inTransaction(db, 'BEGIN IMMEDIATE', () => {
    // Otro proceso puede haber terminado la migración mientras esperábamos el bloqueo.
    const { user_version: version } = schemaVersion.get();
    if (version === latestSchemaVersion) return;
    if (version === 0) installSchema(db);
    else if (version < 1 || version > latestSchemaVersion)
      throw new OperatorError(`Versión del esquema SQLite no admitida: ${version}.`);
    if (version < 2) db.exec(sql('manual-rates'));
    if (version < 3) db.exec(sql('accounts'));
    if (version < 4) db.exec(sql('staff-email'));
    if (version < 5) db.exec(sql('staff-roles'));
    if (version < 6) db.exec(sql('staff-passwords'));
    if (version < 7) db.exec(sql('audit-actor-index'));
    if (version < 8) db.exec(sql('business-indexes'));
    if (version < 9) db.exec(sql('login-attempts'));
    if (version < 10) db.exec(sql('password-recovery'));
    if (version < 11) db.exec(sql('required-password-change'));
    if (version < 12) db.exec(sql('admin-passkeys'));
    if (version < 13) db.exec(sql('simulation-quotes'));
    db.exec(`PRAGMA user_version = ${latestSchemaVersion}`);
  });
}
