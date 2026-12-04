import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

export function prepareDatabaseDirectory(directory) {
  if (process.platform !== 'win32') {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    return;
  }
  if (existsSync(directory)) return;

  // La ACL se entrega al crear la carpeta para que SQLite y sus archivos auxiliares la hereden desde el principio.
  windowsDirectory(directory, false);
}

export function createPrivateDirectory(directory) {
  mkdirSync(directory, { mode: 0o700 });
  if (process.platform !== 'win32') return;
  try {
    windowsDirectory(directory, true);
  } catch (error) {
    rmdirSync(directory);
    throw error;
  }
}

function windowsDirectory(directory, created) {
  const script = `
    $ErrorActionPreference = 'Stop'
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $acl = [Security.AccessControl.DirectorySecurity]::new()
    $acl.SetSecurityDescriptorSddlForm("D:P(A;OICI;FA;;;$sid)(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)", [Security.AccessControl.AccessControlSections]::Access)
    if ($env:ROAMS_SET_ACL -eq '1') {
      [IO.Directory]::SetAccessControl($env:ROAMS_DATABASE_DIR, $acl)
    } else {
      [void][IO.Directory]::CreateDirectory($env:ROAMS_DATABASE_DIR, $acl)
    }`;
  execFileSync(
    join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-Command', script],
    {
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe'],
      env: {
        ...process.env,
        ROAMS_DATABASE_DIR: resolve(directory),
        ROAMS_SET_ACL: created ? '1' : '0',
      },
    },
  );
}
