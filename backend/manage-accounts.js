import { OperatorError } from '../shared/errors.js';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { openStore } from './store.js';
import { loadStaffConfig, setupAccounts, systemEvent } from './staff-config.js';
import { makeStaffVerifier } from './admin-password.js';
import { readNewPassword } from './password-prompt.js';
import { passwordRequirements } from '../shared/password-policy.js';
import { demoAccounts } from './staff-store.js';
import { reportCommandFailure } from './command.js';
const database = resolve(process.env.DB_PATH || 'data/saas-o-matic.sqlite');
const [command, argument] = process.argv.slice(2);
let store;
try {
  store = openStore(database);
  if (command === 'iniciar') {
    setupAccounts(store, database, argument);
    console.info('Cuentas configuradas. Reinicia la API para habilitar el acceso personal.');
  } else {
    const config = loadStaffConfig(database);
    if (!config || !store.audit.active())
      throw new OperatorError('Primero inicializa las cuentas en esta base.');
    if (command === 'verificar') {
      const { count } = store.read(() => store.audit.verify(config.key));
      console.info(`Cadena íntegra: ${count} eventos.`);
    } else {
      const linking = ['vincular-llave', 'reponer-llave'].includes(command);
      if (!linking && !['clave', 'bloquear', 'recuperar', 'asociar'].includes(command))
        throw new OperatorError(
          'Usa iniciar, clave, asociar, bloquear, recuperar, vincular-llave, reponer-llave o verificar.',
        );
      if (linking && !process.stdout.isTTY)
        throw new OperatorError(
          'Abre una terminal interactiva para recibir el código privado de vinculación.',
        );
      let login = argument;
      if (!login && process.stdin.isTTY) {
        const prompt = createInterface({ input: process.stdin, output: process.stdout });
        try {
          login = (
            await prompt.question(
              `Correo o identificador (${demoAccounts.map(([id]) => id).join(', ')}): `,
            )
          ).trim();
        } finally {
          prompt.close();
        }
      }
      if (login?.includes('@')) login = store.staff.byEmail(login)?.login;
      if (!login || !store.staff.get(login)) throw new OperatorError('Cuenta desconocida.');
      const account = store.staff.get(login);
      const verifier =
        command === 'clave'
          ? await makeStaffVerifier(await readNewPassword(passwordRequirements), {
              previousVerifier: account.passwordVerifier,
            })
          : null;
      const result = store.write(() => {
        store.audit.verify(config.key);
        const actions = {
          clave: () => {
            store.staff.setPassword(login, verifier, account.generation);
            return true;
          },
          bloquear: () => store.staff.disable(login),
          recuperar: () => store.staff.recover(login),
          asociar: () => store.staff.setEmail(login, process.argv[4]),
        };
        const value = linking
          ? store.passkeys.invite(store.staff.get(login), command === 'reponer-llave')
          : actions[command]();
        if (!value) throw new OperatorError('La cuenta ya se encuentra en ese estado.');
        systemEvent(store, config.key, command, login);
        return value;
      });
      if (linking) console.info(`Código privado de vinculación (15 minutos): ${result}`);
      else console.info('Cuenta actualizada.');
    }
  }
} catch (error) {
  reportCommandFailure('No se pudo completar la operación de cuentas.', error);
} finally {
  store?.close();
}
