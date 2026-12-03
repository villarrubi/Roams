import { readFileSync } from 'node:fs';

const SQLITE_BUSY = 5;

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

function installSchema(db) {
  const legacyTables = db
    .prepare(
      `
    SELECT name FROM sqlite_schema WHERE type = 'table' AND name IN ('customers', 'simulations')
  `,
    )
    .all();
  if (legacyTables.length === 1) throw new Error('El esquema anterior de SQLite está incompleto.');
  const migrate = legacyTables.length === 2;
  if (migrate) {
    const invalidTotal = db
      .prepare('SELECT 1 FROM simulations WHERE totalCents <> baseCents + taxCents LIMIT 1')
      .get();
    if (invalidTotal) throw new Error('Hay un total histórico que no coincide con su desglose.');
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
    throw new Error('La migración contiene referencias que no se pueden resolver.');
  }
  db.exec('PRAGMA user_version = 1');
}

export function initializeDatabase(db) {
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA read_uncommitted = OFF');
  const { journal_mode: mode } = db.prepare('PRAGMA journal_mode = WAL').get();
  if (mode !== 'wal' && mode !== 'memory') throw new Error('No se pudo activar WAL en SQLite.');
  db.exec('PRAGMA synchronous = FULL');
  const schemaVersion = db.prepare('PRAGMA user_version');
  if (schemaVersion.get().user_version === 1) return;
  inTransaction(db, 'BEGIN IMMEDIATE', () => {
    // Otro proceso puede haber terminado la migración mientras esperábamos el bloqueo.
    const { user_version: version } = schemaVersion.get();
    if (version === 0) installSchema(db);
    else if (version !== 1) throw new Error(`Versión del esquema SQLite no admitida: ${version}.`);
  });
}
