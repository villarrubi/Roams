import assert from 'node:assert/strict';
import { randomInt, randomUUID } from 'node:crypto';
import { lstatSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { credentialFile, loadVerifier, saveVerifier } from '../backend/admin-credential-file.js';
import { makeVerifier, matchesPassword, parseVerifier } from '../backend/admin-password.js';

test('la credencial se asocia a la base y se recupera tras una rotación sin guardar la clave', async () => {
  const temp = mkdtempDisposableSync(join(tmpdir(), 'roams-credencial-'));
  try {
    assert.notEqual(
      credentialFile(join(temp.path, 'uno.sqlite')),
      credentialFile(join(temp.path, 'dos.sqlite')),
    );
    const folder = join(temp.path, 'privado');
    const file = join(folder, 'admin.cred');
    const password = randomUUID();
    assert.equal(loadVerifier(file), null);
    const first = await makeVerifier(password);
    const second = await makeVerifier(password);
    assert.notEqual(first.salt, second.salt);
    assert.notEqual(first.hash, second.hash);
    saveVerifier(file, first);
    const stored = readFileSync(file, 'utf8');
    assert.equal(stored.includes(password), false);
    if (process.platform === 'win32') {
      assert.equal(stored.includes(first.hash), false);
      assert.equal(stored.includes(first.salt), false);
    } else {
      assert.equal(lstatSync(folder).mode & 0o777, 0o700);
      assert.equal(lstatSync(file).mode & 0o777, 0o600);
    }
    assert.ok(await matchesPassword(password, loadVerifier(file)));
    const pin = String(randomInt(100000, 1000000));
    saveVerifier(file, await makeVerifier(pin));
    const rotated = loadVerifier(file);
    assert.equal(rotated.localPin, true);
    assert.ok(await matchesPassword(pin, rotated));
    assert.equal(await matchesPassword(password, rotated), false);
    writeFileSync(file, 'registro dañado');
    assert.throws(() => loadVerifier(file));
  } finally {
    temp.remove();
  }
});

test('la configuración admite un PIN de seis cifras y mantiene la longitud mínima de las otras claves', async () => {
  for (const invalid of ['', 'abc123', '12345', '1'.repeat(7), 'a'.repeat(257)]) {
    await assert.rejects(makeVerifier(invalid), /seis cifras/);
  }
  assert.equal((await makeVerifier('A'.repeat(16))).localPin, false);
});

test('el verificador dañado devuelve un diagnóstico sin el contenido privado', async () => {
  const verifier = await makeVerifier('A'.repeat(16));
  for (const encoded of [
    'contenido privado incompleto',
    JSON.stringify({ ...verifier, demoOnly: 'false' }),
  ]) {
    assert.throws(() => parseVerifier(encoded), {
      message: 'El verificador de administración no es válido.',
    });
  }
});
