import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { openStore } from '../backend/store.js';

function openTestDatabase(t) {
  const directory = mkdtempDisposableSync(join(tmpdir(), 'roams-concurrencia-'));
  const filename = join(directory.path, 'test.sqlite');
  const store = openStore(filename);
  const writer = new DatabaseSync(filename);
  t.after(() => {
    writer.close();
    store.close();
    directory.remove();
  });
  return { filename, store, writer };
}

test('una lectura mantiene precios y filas estables aunque otro escritor confirme o revierta cambios', (t) => {
  const { store, writer } = openTestDatabase(t);
  const price = () => store.pricingTiers(1)[0].unitCents;
  const plans = () => store.catalog().plans.map(({ name }) => name);
  const initialPlans = plans();
  assert.equal(writer.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
  writer.exec('BEGIN IMMEDIATE; UPDATE tariffs SET firstUnitCents = 600 WHERE id = 1');
  assert.equal(store.read(price), 1000);
  writer.exec('ROLLBACK');
  assert.equal(store.read(price), 1000);

  store.read(() => {
    assert.equal(price(), 1000);
    assert.deepEqual(plans(), initialPlans);
    writer.exec(`
      BEGIN IMMEDIATE;
      UPDATE tariffs SET firstUnitCents = 850 WHERE id = 1;
      INSERT INTO plans (name, tariffId) VALUES ('Equipo', 1);
      COMMIT;
    `);
    assert.equal(price(), 1000);
    assert.deepEqual(plans(), initialPlans);
  });
  assert.equal(store.read(price), 850);
  assert.ok(store.read(plans).includes('Equipo'));
});

test('dos operadores que editan el mismo precio conservan el primer cambio confirmado', async (t) => {
  const { filename, store } = openTestDatabase(t);
  const edit = fileURLToPath(new URL('../backend/edit-parameter.js', import.meta.url));
  const run = promisify(execFile);
  const results = await Promise.allSettled(
    [850, 900].map((price) =>
      run(process.execPath, [edit, 'tariff_tiers', '1', '11', 'unitCents', '800', String(price)], {
        env: { ...process.env, DB_PATH: filename },
      }),
    ),
  );
  const winningIndex = results.findIndex((result) => result.status === 'fulfilled');
  assert.notEqual(winningIndex, -1);
  const conflict = results[1 - winningIndex];
  assert.equal(conflict.status, 'rejected');
  assert.equal(conflict.reason.code, 2);
  assert.match(conflict.reason.stderr, /Conflicto/);
  const storedPrice = store.pricingTiers(1).find(({ fromUser }) => fromUser === 11).unitCents;
  assert.equal(storedPrice, [850, 900][winningIndex]);
  assert.equal(store.updateParameter('tariff_tiers', [1, 11], 'unitCents', storedPrice, 700), true);
  assert.equal(store.pricingTiers(1)[1].unitCents, 700);
});

test('la edición de un parámetro exige la clave completa y conserva los demás campos', (t) => {
  const { store } = openTestDatabase(t);
  assert.throws(() => store.updateParameter('tariff_tiers', [1], 'unitCents', 800, 1), /clave/);
  assert.throws(() => store.updateParameter('customers', [1], 'email', 'a', 'b'), /tabla/);
  assert.throws(() => store.updateParameter('countries', ['FR'], 'code', 'FR', 'ES'), /columna/);
  assert.equal(store.updateParameter('countries', ['ZZ'], 'taxRate', '0.2', '0.15'), false);
  assert.equal(store.updateParameter('countries', ['FR'], 'taxRate', '0.2', '0.15'), true);
  assert.equal(store.updateParameter('countries', ['FR'], 'name', 'Francia', 'France'), true);
  const france = store.catalog().countries.find(({ code }) => code === 'FR');
  assert.equal(france.name, 'France');
  assert.equal(france.taxRate, 0.15);
});
