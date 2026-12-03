import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { initializeDatabase } from '../backend/database.js';
import { openStore } from '../backend/store.js';

const legacySchema = readFileSync(new URL('./fixtures/legacy.sql', import.meta.url), 'utf8');

function installLegacy(db) {
  db.exec(legacySchema);
  db.exec(`
    INSERT INTO customers VALUES
      (8, 'Taller Boreal', '422260208', 'ventas@example.test', 'FR', 'Esencial'),
      (12, 'Oficina', '12345678Z', 'equipo@example.test', 'ES', 'Profesional');
    INSERT INTO simulations VALUES
      (42, 8, '2026-01-02T03:04:05.001Z', 15, 2.5, 250, 0.1, 12345, 1235, 13580),
      (43, 8, '2026-01-02T03:04:05.001Z', 0, 0, 0, 0.1, 0, 0, 0);
  `);
}

test('migra una base anterior en disco sin recalcular el historial ni cambiar identificadores', () => {
  const directory = mkdtempSync(join(tmpdir(), 'roams-migracion-'));
  const filename = join(directory, 'original.sqlite');
  try {
    const old = new DatabaseSync(filename);
    let previous;
    try {
      installLegacy(old);
      previous = old.prepare('SELECT * FROM simulations ORDER BY createdAt DESC, id DESC').all();
    } finally {
      old.close();
    }
    const migrated = openStore(filename);
    try {
      assert.deepEqual(migrated.history(8), previous);
      assert.deepEqual(migrated.history(12), []);
      assert.deepEqual(
        migrated.search('').map(({ id, country, plan }) => [id, country, plan]),
        [
          [12, 'ES', 'Profesional'],
          [8, 'FR', 'Esencial'],
        ],
      );
    } finally {
      migrated.close();
    }
    const db = new DatabaseSync(filename);
    try {
      assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
      assert.equal(db.prepare('PRAGMA user_version').get().user_version, 1);
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM simulation_amounts').get().n, 4);
      db.exec(
        "UPDATE tariffs SET firstUnitCents = 600 WHERE id = 1; UPDATE plans SET name = 'Inicial' WHERE id = 1",
      );
    } finally {
      db.close();
    }
    const reopened = openStore(filename);
    try {
      assert.deepEqual(reopened.history(8), previous);
      assert.equal(reopened.getCustomer(8).plan, 'Inicial');
      assert.equal(reopened.pricingTiers(1)[0].unitCents, 600);
    } finally {
      reopened.close();
    }
  } finally {
    unlinkSync(filename);
    rmdirSync(directory);
  }
});

test('la migración revierte todo ante un dato antiguo sin correspondencia y permite reintentar', () => {
  const db = new DatabaseSync(':memory:');
  try {
    installLegacy(db);
    db.exec("UPDATE customers SET plan = 'Sin asignar' WHERE id = 8");
    assert.throws(() => initializeDatabase(db), /NOT NULL/);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 0);
    assert.deepEqual(
      db
        .prepare("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name")
        .all()
        .map((row) => row.name),
      ['customers', 'simulations'],
    );
    assert.equal(
      db.prepare('SELECT totalCents FROM simulations WHERE id = 42').get().totalCents,
      13580,
    );
    db.exec("UPDATE customers SET plan = 'Esencial' WHERE id = 8");
    initializeDatabase(db);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM simulations').get().n, 2);
  } finally {
    db.close();
  }
});

test('SQLite impone las dependencias de catálogo y admite tramos adicionales sin huecos', () => {
  const db = new DatabaseSync(':memory:');
  try {
    initializeDatabase(db);
    assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
    for (const [statement, reason] of [
      ["INSERT INTO plans(name, tariffId) VALUES ('Nuevo', 999)", /FOREIGN KEY/],
      ["UPDATE countries SET currencyCode = 'ZZZ' WHERE code = 'ES'", /FOREIGN KEY/],
      ["UPDATE countries SET taxIdScheme = 'desconocido' WHERE code = 'ES'", /FOREIGN KEY/],
      ["UPDATE countries SET taxRate = -0.01 WHERE code = 'ES'", /CHECK/],
      ["INSERT INTO currencies VALUES ('eUr', 'Duplicado', 2)", /CHECK/],
      ["UPDATE currencies SET minorUnits = 3 WHERE code = 'EUR'", /CHECK/],
      ["DELETE FROM currencies WHERE code = 'EUR'", /facturación/],
      ["UPDATE currencies SET code = 'XXX' WHERE code = 'EUR'", /facturación/],
      ['INSERT INTO tariff_tiers VALUES (1, 11, 999)', /UNIQUE/],
      ['INSERT INTO tariff_tiers VALUES (1, 1, 999)', /CHECK/],
      ['INSERT INTO tariff_tiers VALUES (1, 9, -1)', /CHECK/],
      ['INSERT INTO tariff_tiers VALUES (1, 9.5, 12)', /INTEGER/],
    ]) {
      assert.throws(() => db.exec(statement), reason);
    }
    db.exec('INSERT INTO tariff_tiers VALUES (1, 20, 650)');
    assert.equal(
      db.prepare('SELECT unitCents FROM tariff_tiers WHERE tariffId = 1 AND fromUser = 20').get()
        .unitCents,
      650,
    );
  } finally {
    db.close();
  }
});
