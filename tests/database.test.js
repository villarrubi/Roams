import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdtempDisposableSync,
  mkdtempSync,
  readFileSync,
  rmdirSync,
  statSync,
  unlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { initializeDatabase } from '../backend/database.js';
import { openStore } from '../backend/store.js';

const legacySchema = readFileSync(new URL('./fixtures/legacy.sql', import.meta.url), 'utf8');

test('una carpeta de datos nueva protege SQLite y sus archivos auxiliares', () => {
  using temporary = mkdtempDisposableSync(join(tmpdir(), 'roams-permisos-'));
  const directory = join(temporary.path, 'datos');
  const filename = join(directory, 'datos.sqlite');
  const store = openStore(filename);
  try {
    if (process.platform !== 'win32') {
      assert.equal(statSync(directory).mode & 0o777, 0o700);
      return;
    }
    const script = `
      $ErrorActionPreference = 'Stop'
      $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
      $files = @($env:ROAMS_TEST_DB, ($env:ROAMS_TEST_DB + '-wal'), ($env:ROAMS_TEST_DB + '-shm'))
      $rules = foreach ($path in @([IO.Path]::GetDirectoryName($env:ROAMS_TEST_DB)) + $files) {
        $acl = Get-Acl -LiteralPath $path
        $access = $acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])
        [pscustomobject]@{
          protected = $acl.AreAccessRulesProtected
          grants = @($access | ForEach-Object { "$($_.IdentityReference.Value) $($_.AccessControlType) $($_.FileSystemRights)" })
        }
      }
      [pscustomobject]@{ sid = $sid; rules = $rules } | ConvertTo-Json -Depth 4 -Compress`;
    const powershell = join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0');
    const result = execFileSync(
      join(powershell, 'powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-Command', script],
      {
        encoding: 'utf8',
        windowsHide: true,
        env: { ...process.env, PSModulePath: join(powershell, 'Modules'), ROAMS_TEST_DB: filename },
      },
    );
    const { sid, rules } = JSON.parse(result);
    assert.equal(rules.length, 4);
    assert.equal(rules[0].protected, true);
    const expected = [sid, 'S-1-5-18', 'S-1-5-32-544']
      .map((id) => `${id} Allow FullControl`)
      .sort();
    for (const { grants } of rules) assert.deepEqual(grants.sort(), expected);
  } finally {
    store.close();
  }
});

test('la migración conserva correo, credencial, rol e historial de una cuenta existente', () => {
  const db = new DatabaseSync(':memory:');
  try {
    for (const name of ['schema', 'accounts', 'staff-email'])
      db.exec(readFileSync(new URL(`../backend/sql/${name}.sql`, import.meta.url), 'utf8'));
    db.exec(`PRAGMA user_version=4;
      INSERT INTO staff_accounts(login,handle,role,credentialId,publicKey,counter,generation) VALUES('persona','identificador','catalog','credencial','publica',8,3);
      INSERT INTO staff_addresses VALUES('persona','persona@example.test');
      INSERT INTO audit_entries VALUES(1,'{}','anterior');`);
    initializeDatabase(db);
    assert.deepEqual(
      {
        ...db
          .prepare(
            'SELECT login,role,email,credentialId,counter,generation FROM staff_accounts JOIN staff_roles USING(login) JOIN staff_addresses USING(login)',
          )
          .get(),
      },
      {
        login: 'persona',
        role: 'catalog',
        email: 'persona@example.test',
        credentialId: 'credencial',
        counter: 8,
        generation: 4,
      },
    );
    assert.equal(db.prepare('SELECT mac FROM audit_entries').get().mac, 'anterior');
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  } finally {
    db.close();
  }
});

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

test('una base de versión 8 gana el control de intentos sin cambiar el historial ni el catálogo', () => {
  const db = new DatabaseSync(':memory:');
  try {
    initializeDatabase(db);
    db.exec(
      "DROP TABLE simulation_quotes; DROP TABLE admin_passkeys; DROP TABLE staff_login_failures; ALTER TABLE staff_accounts DROP COLUMN passwordChangeRequired; DROP TABLE password_reset_requests; DROP TABLE password_reset_tokens; DROP TABLE login_attempts; PRAGMA user_version=8; INSERT INTO audit_entries VALUES(1,'{}','sello anterior')",
    );
    const catalog = db.prepare('SELECT * FROM plans ORDER BY id').all();
    initializeDatabase(db);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 13);
    assert.equal(db.prepare('SELECT mac FROM audit_entries').get().mac, 'sello anterior');
    assert.deepEqual(db.prepare('SELECT * FROM plans ORDER BY id').all(), catalog);
    assert.equal(db.prepare('SELECT count(*) AS n FROM login_attempts').get().n, 0);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  } finally {
    db.close();
  }
});

test('la versión 7 indexa los eventos existentes por actor y conserva su contenido y su MAC', () => {
  const db = new DatabaseSync(':memory:');
  try {
    for (const name of ['schema', 'accounts', 'staff-email', 'staff-roles', 'staff-passwords'])
      db.exec(readFileSync(new URL(`../backend/sql/${name}.sql`, import.meta.url), 'utf8'));
    db.exec(`PRAGMA user_version=6;
      INSERT INTO audit_entries VALUES (1,'{"actor":"bruno.demo"}','primero'),
        (2,'{}','histórico'), (3,'{"actor":"bruno.demo"}','último');`);
    const records = db.prepare('SELECT * FROM audit_entries ORDER BY seq');
    const original = records.all();
    initializeDatabase(db);
    initializeDatabase(db);
    assert.deepEqual(records.all(), original);
    const query = "SELECT seq FROM audit_entries WHERE payload ->> '$.actor' = ? ORDER BY seq DESC";
    assert.ok(
      db
        .prepare(`EXPLAIN QUERY PLAN ${query}`)
        .all('bruno.demo')
        .some((row) => row.detail.includes('audit_entries_actor')),
    );
    assert.deepEqual(
      db
        .prepare(query)
        .all('bruno.demo')
        .map((row) => row.seq),
      [3, 1],
    );
  } finally {
    db.close();
  }
});

test('migra una base anterior en disco sin recalcular el historial ni cambiar identificadores', () => {
  const directory = mkdtempSync(join(tmpdir(), 'roams-migracion-'));
  const filename = join(directory, 'original.sqlite');
  try {
    const old = new DatabaseSync(filename);
    let previous;
    try {
      installLegacy(old);
      previous = old
        .prepare('SELECT * FROM simulations ORDER BY createdAt DESC, id DESC')
        .all()
        .map((row) => ({ ...row }));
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
      assert.equal(db.prepare('PRAGMA user_version').get().user_version, 13);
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
