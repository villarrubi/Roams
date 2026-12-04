import { OperatorError } from '../shared/errors.js';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';

export async function readNewPassword(hint) {
  if (!process.stdin.isTTY)
    throw new OperatorError('Introduce la contraseña desde una terminal interactiva.');
  const hidden = new Writable({
    write(_chunk, _encoding, done) {
      done();
    },
  });
  const reader = createInterface({
    input: process.stdin,
    output: hidden,
    terminal: true,
    historySize: 0,
  });
  const cancel = new AbortController();
  reader.on('SIGINT', () => cancel.abort());
  try {
    if (hint) process.stderr.write(`${hint}\n`);
    process.stderr.write('Nueva contraseña (entrada oculta): ');
    const first = await reader.question('', { signal: cancel.signal });
    process.stderr.write('\nRepite la contraseña: ');
    const second = await reader.question('', { signal: cancel.signal });
    if (first !== second) throw new OperatorError('Las contraseñas no coinciden.');
    return first;
  } finally {
    reader.close();
    process.stderr.write('\n');
  }
}
