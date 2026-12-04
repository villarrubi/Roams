import assert from 'node:assert/strict';
import {
  existsSync,
  mkdtempDisposableSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { credentialFile } from '../backend/admin-credential-file.js';
import { createBackup, makeRecoveryIdentity, restoreBackup } from '../backend/recovery-backup.js';
import { loadStaffConfig } from '../backend/staff-config.js';
import { openStore } from '../backend/store.js';
import { seedRecoveryData, verifyRecoveryData } from './fixtures/recovery-data.js';

test('una copia portátil recupera empresas, presupuestos y la cadena sin el perfil original', async (t) => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'roams-recuperacion-'));
  const profile = process.platform === 'win32' ? 'LOCALAPPDATA' : 'XDG_CONFIG_HOME';
  const previous = process.env[profile];
  t.after(() => {
    if (previous === undefined) delete process.env[profile];
    else process.env[profile] = previous;
  });
  process.env[profile] = join(dir.path, 'perfil-origen');
  const source = join(dir.path, 'origen.sqlite');
  const copy = join(dir.path, 'copia.age');
  const offline = join(dir.path, 'custodia');
  const identity = join(offline, 'recuperacion.agekey');
  const recipient = await makeRecoveryIdentity(offline);
  const store = openStore(source);
  let original;
  let history;
  try {
    seedRecoveryData(store, source);
    original = loadStaffConfig(source);
    history = store.history(1);
    assert.ok(existsSync(`${source}-wal`));
    assert.equal(await createBackup(source, copy, recipient), 6);
    await assert.rejects(createBackup(source, copy, recipient), { code: 'EEXIST' });
  } finally {
    store.close();
  }
  rmSync(source);
  rmSync(`${credentialFile(source)}.staff`);
  process.env[profile] = join(dir.path, 'perfil-destino');
  const destination = join(dir.path, 'restaurada');
  const archive = readFileSync(copy);
  assert.ok(!archive.includes(original.key) && !archive.includes('Taller Boreal'));
  const damaged = join(dir.path, 'incompleta.age');
  writeFileSync(damaged, archive.subarray(0, -1));
  await assert.rejects(restoreBackup(damaged, destination, identity));
  assert.ok(!existsSync(destination));
  assert.equal(loadStaffConfig(join(destination, 'saas-o-matic.sqlite')), null);
  const other = join(dir.path, 'otra-identidad');
  await makeRecoveryIdentity(other);
  await assert.rejects(restoreBackup(copy, destination, join(other, 'recuperacion.agekey')));
  assert.ok(!existsSync(destination));
  const { database, count } = await restoreBackup(copy, destination, identity);
  assert.equal(count, 6);
  assert.deepEqual(readdirSync(destination), ['saas-o-matic.sqlite']);
  assert.deepEqual(loadStaffConfig(database), original);
  await assert.rejects(restoreBackup(copy, destination, identity), { code: 'EEXIST' });
  const restored = openStore(database);
  try {
    assert.deepEqual(restored.history(1), history);
    verifyRecoveryData(restored, database);
  } finally {
    restored.close();
  }
});
