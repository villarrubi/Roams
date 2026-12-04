import { FieldError, OperatorError } from '../shared/errors.js';
import { isDatabaseBusy } from './database.js';
import { HttpError } from './http.js';

const systemMessages = new Map([
  ['EADDRINUSE', 'El puerto ya está en uso. Comprueba qué instancia está abierta.'],
  ['EACCES', 'Revisa los permisos de la cuenta que ejecuta el comando.'],
  ['EPERM', 'Revisa los permisos de la cuenta que ejecuta el comando.'],
  ['ENOENT', 'Comprueba que la ruta configurada existe.'],
  ['ENOSPC', 'Libera espacio en el disco antes de continuar.'],
]);

export function reportCommandFailure(operation, error) {
  let message = 'Revisa la configuración y el estado de la base de datos.';
  if (error instanceof OperatorError || error instanceof FieldError || error instanceof HttpError)
    message = error.message;
  else if (error?.name === 'AbortError') message = 'Operación cancelada.';
  else if (isDatabaseBusy(error)) message = 'La base está ocupada. Vuelve a intentarlo.';
  else if (error?.code === 'ERR_SQLITE_ERROR' && (error.errcode & 0xff) === 26)
    message = 'El archivo seleccionado no es una base SQLite válida.';
  else if (error?.code === 'ERR_SQLITE_ERROR' && (error.errcode & 0xff) === 19)
    message =
      'El valor incumple una restricción de SQLite. Revisa las claves y los límites del campo.';
  else if (systemMessages.has(error?.code)) message = systemMessages.get(error.code);
  console.error(`${operation} ${message}`);
  process.exitCode = 1;
}
