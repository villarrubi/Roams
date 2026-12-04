import { OperatorError } from '../shared/errors.js';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  chmodSync,
  linkSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { parseVerifier } from './admin-password.js';

const windows = process.platform === 'win32';

export function credentialFile(database) {
  const profile = windows
    ? process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local')
    : process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
  const path = resolve(database);
  const id = createHash('sha256')
    .update(windows ? path.toLowerCase() : path)
    .digest('hex');
  return join(profile, 'Roams', 'credenciales', `${id}.cred`);
}

function windowsProtection(action, input, directory) {
  const protect = `
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
    $acl = New-Object Security.AccessControl.DirectorySecurity
    $acl.SetAccessRuleProtection($true, $false)
    $rule = [Security.AccessControl.FileSystemAccessRule]::new($sid, 'FullControl', 'ContainerInherit, ObjectInherit', 'None', 'Allow')
    $acl.AddAccessRule($rule)
    [IO.Directory]::SetAccessControl($env:ROAMS_PRIVATE_DIR, $acl)
    $bytes = [Text.Encoding]::UTF8.GetBytes([Console]::In.ReadToEnd())
    $protected = [Security.Cryptography.ProtectedData]::Protect($bytes, $null, 'CurrentUser')
    [Console]::Out.Write([Convert]::ToBase64String($protected))`;
  const unprotect = `
    $bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd())
    $plain = [Security.Cryptography.ProtectedData]::Unprotect($bytes, $null, 'CurrentUser')
    [Console]::Out.Write([Text.Encoding]::UTF8.GetString($plain))`;
  const script =
    "$ErrorActionPreference = 'Stop'\nAdd-Type -AssemblyName System.Security\n" +
    (action === 'save' ? protect : unprotect);
  try {
    return execFileSync(
      join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-Command', script],
      {
        input,
        encoding: 'utf8',
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...process.env, ROAMS_PRIVATE_DIR: directory },
      },
    );
  } catch {
    throw new OperatorError(
      'No se pudo proteger o abrir la credencial con la cuenta actual de Windows.',
    );
  }
}

function privateEntry(path, directory) {
  const info = lstatSync(path);
  if (
    !(directory ? info.isDirectory() : info.isFile()) ||
    (!windows && (info.uid !== process.getuid() || (info.mode & 0o077) !== 0))
  ) {
    throw new OperatorError(
      'La credencial requiere un directorio privado y un archivo propiedad de la cuenta que ejecuta la API.',
    );
  }
}

export function saveProtected(file, value, { exclusive = false } = {}) {
  const directory = dirname(file);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  privateEntry(directory, true);
  const encoded = JSON.stringify(value);
  const content = windows ? windowsProtection('save', encoded, directory) : encoded;
  const temp = join(directory, `${randomUUID()}.tmp`);
  try {
    writeFileSync(temp, content, { flag: 'wx', mode: 0o600 });
    if (!windows) chmodSync(temp, 0o600);
    if (exclusive) linkSync(temp, file);
    else renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

export function loadProtected(file) {
  const directory = dirname(file);
  let stored;
  try {
    privateEntry(directory, true);
    privateEntry(file, false);
    stored = readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  return windows ? windowsProtection('load', stored, directory) : stored;
}

export const saveVerifier = saveProtected;
export function loadVerifier(file) {
  const stored = loadProtected(file);
  return stored === null ? null : parseVerifier(stored);
}
