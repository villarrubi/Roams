import { Decrypter, Encrypter, generateIdentity, identityToRecipient } from 'age-encryption';
import { randomUUID } from 'node:crypto';
import {
  createReadStream,
  createWriteStream,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { open } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { OperatorError } from '../shared/errors.js';
import { credentialFile, saveProtected } from './admin-credential-file.js';
import { prepareAuditVerification } from './audit.js';
import { reportCommandFailure } from './command.js';
import { createPrivateDirectory } from './database-directory.js';
import { loadStaffConfig, parseStaffConfig } from './staff-config.js';

function verifySnapshot(path, key) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    if (
      db.prepare('PRAGMA quick_check').get().quick_check !== 'ok' ||
      db.prepare('PRAGMA foreign_key_check').get()
    )
      throw new OperatorError('La copia contiene una base SQLite dañada.');
    return prepareAuditVerification(db)(key).count;
  } finally {
    db.close();
  }
}

export async function makeRecoveryIdentity(directory) {
  const identity = await generateIdentity();
  const recipient = await identityToRecipient(identity);
  createPrivateDirectory(directory);
  writeFileSync(join(directory, 'recuperacion.agekey'), `${identity}\n`, {
    flag: 'wx',
    mode: 0o600,
  });
  return recipient;
}

export async function createBackup(database, output, recipient) {
  const config = loadStaffConfig(database);
  if (!config)
    throw new OperatorError('Falta la configuración protegida de las cuentas en origen.');
  const encrypter = new Encrypter();
  encrypter.addRecipient(recipient);
  const directory = join(tmpdir(), `roams-copia-${randomUUID()}`);
  createPrivateDirectory(directory);
  const snapshot = join(directory, 'instantanea.sqlite');
  try {
    const source = new DatabaseSync(database, { readOnly: true });
    try {
      await backup(source, snapshot);
    } finally {
      source.close();
    }
    const count = verifySnapshot(snapshot, config.key);
    async function* contents() {
      yield Buffer.from(`${JSON.stringify({ version: 1, ...config })}\n`);
      yield* createReadStream(snapshot);
    }
    const file = await open(output, 'wx', 0o600);
    const stream = Readable.from(contents(), { objectMode: false });
    try {
      const encrypted = await encrypter.encrypt(Readable.toWeb(stream));
      await pipeline(encrypted, file.createWriteStream({ flush: true }));
    } catch (error) {
      await file.close();
      rmSync(output, { force: true });
      throw error;
    } finally {
      stream.destroy();
    }
    return count;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

// La primera línea viaja dentro del cifrado autenticado. Solo SQLite se escribe en la zona temporal.
async function* unpack(stream, receiveConfig) {
  let header = Buffer.alloc(0);
  for await (const chunk of stream) {
    if (header === null) {
      yield chunk;
      continue;
    }
    const end = chunk.indexOf(10);
    const prefix = end < 0 ? chunk : chunk.subarray(0, end);
    if (header.length + prefix.length > 8192)
      throw new OperatorError('Cabecera de copia inválida.');
    header = Buffer.concat([header, prefix]);
    if (end < 0) continue;
    const json = header.toString('utf8');
    const config = parseStaffConfig(json);
    if (JSON.parse(json).version !== 1) throw new OperatorError('Versión de copia no admitida.');
    receiveConfig(config);
    header = null;
    yield chunk.subarray(end + 1);
  }
  if (header !== null) throw new OperatorError('La copia está incompleta.');
}

export async function restoreBackup(input, directory, identityFile) {
  const decrypter = new Decrypter();
  const identity = readFileSync(identityFile, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
  if (identity.length !== 1)
    throw new OperatorError('Se requiere una identidad age de recuperación.');
  decrypter.addIdentity(identity[0]);
  // Reservar un destino nuevo permite restaurar sin tocar otra base abierta o sus archivos WAL.
  createPrivateDirectory(directory);
  const database = join(directory, 'saas-o-matic.sqlite');
  const staging = join(directory, 'restauracion.sqlite');
  const protectedFile = `${credentialFile(database)}.staff`;
  let savedConfig = false;
  try {
    let config;
    const source = createReadStream(input);
    try {
      const clear = await decrypter.decrypt(Readable.toWeb(source));
      await pipeline(
        unpack(clear, (value) => {
          config = value;
        }),
        createWriteStream(staging, { flags: 'wx', mode: 0o600, flush: true }),
      );
    } finally {
      source.destroy();
    }
    const count = verifySnapshot(staging, config.key);
    // SQLite también puede crear índices WAL al abrir una instantánea en modo de solo lectura.
    for (const suffix of ['-wal', '-shm']) rmSync(staging + suffix, { force: true });
    saveProtected(protectedFile, config, { exclusive: true });
    savedConfig = true;
    renameSync(staging, database);
    return { database, count };
  } catch (error) {
    if (savedConfig) rmSync(protectedFile, { force: true });
    for (const suffix of ['', '-wal', '-shm']) rmSync(staging + suffix, { force: true });
    rmdirSync(directory);
    throw error;
  }
}

if (import.meta.main) {
  const [action, ...args] = process.argv.slice(2);
  try {
    if (action === 'identidad' && args.length === 1) {
      console.info(`Destinatario público: ${await makeRecoveryIdentity(resolve(args[0]))}`);
    } else if (action === 'crear' && args.length === 2) {
      const count = await createBackup(
        resolve(process.env.DB_PATH || 'data/saas-o-matic.sqlite'),
        resolve(args[0]),
        args[1],
      );
      console.info(`Copia cifrada. Cadena íntegra: ${count} eventos.`);
    } else if (action === 'restaurar' && args.length === 3) {
      const { database, count } = await restoreBackup(...args.map((path) => resolve(path)));
      console.info(`Base restaurada en ${database}. Cadena íntegra: ${count} eventos.`);
    } else {
      throw new OperatorError(
        'Usa identidad DIRECTORIO_NUEVO, crear ARCHIVO.age DESTINATARIO o restaurar ARCHIVO.age DIRECTORIO_NUEVO IDENTIDAD.agekey.',
      );
    }
  } catch (error) {
    reportCommandFailure('No se pudo completar la copia o restauración.', error);
  }
}
