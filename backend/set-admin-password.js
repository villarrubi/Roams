import { OperatorError } from '../shared/errors.js';
import { readNewPassword } from './password-prompt.js';
import { credentialFile, saveVerifier } from './admin-credential-file.js';
import { makeVerifier } from './admin-password.js';
import { loadStaffConfig } from './staff-config.js';
import { reportCommandFailure } from './command.js';

async function configure() {
  if (loadStaffConfig(process.env.DB_PATH ?? 'data/saas-o-matic.sqlite'))
    throw new OperatorError(
      'Esta instalación utiliza cuentas personales. Usa npm run cuentas -- clave.',
    );
  const verifier = await makeVerifier(await readNewPassword());
  saveVerifier(credentialFile(process.env.DB_PATH ?? 'data/saas-o-matic.sqlite'), verifier);
  console.info('Credencial guardada. Reinicia la API para aplicarla.');
}

try {
  await configure();
} catch (error) {
  reportCommandFailure('No se pudo configurar la credencial.', error);
}
