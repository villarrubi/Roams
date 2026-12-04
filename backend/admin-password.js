import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { FieldError, OperatorError } from '../shared/errors.js';
import { readStaffPassword } from '../shared/password-policy.js';
import { HttpError } from './http.js';

const scryptAsync = promisify(scrypt);
// La versión del registro fija el coste de scrypt para poder leerlo también tras futuras rotaciones.
const options = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

// El acceso, las altas y la recuperación comparten la memoria y los hilos del mismo proceso.
let activeDerivations = 0;
async function derive(password, salt) {
  if (activeDerivations >= 4)
    throw new HttpError(
      429,
      'access',
      'Hay varias operaciones con contraseña en curso. Inténtalo en unos segundos.',
    );
  activeDerivations++;
  try {
    return await scryptAsync(password, salt, 32, options);
  } finally {
    activeDerivations--;
  }
}

export async function makeStaffVerifier(
  password,
  { demoOnly = false, field = 'password', previousVerifier } = {},
) {
  if (demoOnly) {
    if (typeof password !== 'string' || !password.length || password.length > 256)
      throw new FieldError(field, 'La contraseña de demo no es válida.');
  } else readStaffPassword(password, field);
  if (previousVerifier && (await matchesPassword(password, parseVerifier(previousVerifier))))
    throw new FieldError(field, 'Elige una contraseña distinta de la actual.');
  const verifier = await deriveVerifier(password, false);
  return demoOnly ? { ...verifier, demoOnly: true } : verifier;
}

export async function makeVerifier(password) {
  const localPin = /^\d{6}$/.test(password);
  if (
    typeof password !== 'string' ||
    password.length > 256 ||
    (!localPin && password.length < 16)
  ) {
    throw new OperatorError(
      'Introduce un PIN local de seis cifras o una clave de entre 16 y 256 caracteres.',
    );
  }
  return deriveVerifier(password, localPin);
}

async function deriveVerifier(password, localPin) {
  const salt = randomBytes(16);
  const hash = await derive(password, salt);
  return { version: 1, localPin, salt: salt.toString('hex'), hash: hash.toString('hex') };
}

export function parseVerifier(encoded) {
  let data;
  try {
    data = JSON.parse(encoded);
  } catch {
    throw new OperatorError('El verificador de administración no es válido.');
  }
  if (
    data?.version !== 1 ||
    typeof data.localPin !== 'boolean' ||
    (data.demoOnly !== undefined && typeof data.demoOnly !== 'boolean') ||
    typeof data.salt !== 'string' ||
    !/^[a-f0-9]{32}$/.test(data.salt) ||
    typeof data.hash !== 'string' ||
    !/^[a-f0-9]{64}$/.test(data.hash)
  ) {
    throw new OperatorError('El verificador de administración no es válido.');
  }
  return data;
}

export async function matchesPassword(password, verifier) {
  if (
    typeof password !== 'string' ||
    !password.length ||
    password.length > 512 ||
    [...password].length > 256
  )
    return false;
  const candidate = await derive(password, Buffer.from(verifier.salt, 'hex'));
  return timingSafeEqual(candidate, Buffer.from(verifier.hash, 'hex'));
}
