import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempDisposableSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { startServer } from '../backend/server.js';

const run = promisify(execFile);

test('un fallo del servidor activo cierra la API, retira las señales y protege el diagnóstico', async (t) => {
  const previousPort = process.env.PORT;
  const previousHost = process.env.HOST;
  const previousCode = process.exitCode;
  const previousSignals = process.listenerCount('SIGTERM');
  const messages = [];
  t.mock.method(console, 'info', () => {});
  t.mock.method(console, 'error', (message) => messages.push(message));
  let server;
  try {
    process.env.PORT = '0';
    process.env.HOST = '127.0.0.1';
    server = startServer(':memory:', {});
    await once(server, 'listening');
    const closed = new Promise((resolve) => server.once('close', resolve));
    server.emit('error', new Error('detalle privado de prueba'));
    await closed;
    assert.equal(process.exitCode, 1);
    assert.equal(process.listenerCount('SIGTERM'), previousSignals);
    assert.equal(messages.length, 1);
    assert.match(messages[0], /fallo del servidor HTTP/);
    assert.doesNotMatch(messages[0], /detalle privado/);
  } finally {
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    if (previousPort === undefined) delete process.env.PORT;
    else process.env.PORT = previousPort;
    if (previousHost === undefined) delete process.env.HOST;
    else process.env.HOST = previousHost;
    process.exitCode = previousCode;
  }
});

test('el comando de cuentas informa de una base ilegible sin volcar datos ni trazas', async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'roams-comando-'));
  const database = join(dir.path, 'base-privada.sqlite');
  writeFileSync(database, 'contenido privado de prueba'.repeat(25));
  const file = fileURLToPath(new URL('../backend/manage-accounts.js', import.meta.url));
  await assert.rejects(
    run(process.execPath, [file, 'verificar'], {
      env: { ...process.env, DB_PATH: database, LOCALAPPDATA: dir.path, XDG_CONFIG_HOME: dir.path },
    }),
    (error) => {
      assert.equal(error.code, 1);
      assert.match(error.stderr, /No se pudo completar la operación de cuentas/);
      assert.match(error.stderr, /no es una base SQLite válida/);
      assert.doesNotMatch(error.stderr, /base-privada|contenido privado|\n\s+at /);
      return true;
    },
  );
});

test('el arranque libera SQLite y termina con un diagnóstico cuando el puerto está ocupado', async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'roams-puerto-'));
  const listener = createServer().listen(0, '127.0.0.1');
  try {
    await once(listener, 'listening');
    const file = fileURLToPath(new URL('../backend/server.js', import.meta.url));
    await assert.rejects(
      run(process.execPath, [file], {
        env: {
          ...process.env,
          DB_PATH: join(dir.path, 'demo.sqlite'),
          HOST: '127.0.0.1',
          PORT: String(listener.address().port),
          LOCALAPPDATA: dir.path,
          XDG_CONFIG_HOME: dir.path,
          ROAMS_ORIGIN: 'http://localhost',
        },
        timeout: 20_000,
      }),
      (error) => {
        assert.equal(error.code, 1);
        assert.match(error.stderr, /El puerto ya está en uso/);
        assert.doesNotMatch(error.stderr, /demo\.sqlite|\n\s+at /);
        return true;
      },
    );
  } finally {
    await new Promise((resolve) => listener.close(resolve));
  }
});
