import { OperatorError } from '../shared/errors.js';
import { realpathSync } from 'node:fs';
import { reportCommandFailure } from './command.js';
import { openStore } from './store.js';

function editParameter(args) {
  if (args.length < 5) {
    throw new OperatorError(
      'Uso: npm run parametro -- tabla clave [clave2] campo valorLeído valorNuevo',
    );
  }
  const table = args[0];
  const keys = args.slice(1, -3);
  const [field, previousValue, nextValue] = args.slice(-3);
  const filename = realpathSync(process.env.DB_PATH ?? 'data/saas-o-matic.sqlite');
  const store = openStore(filename);
  try {
    if (!store.updateParameter(table, keys, field, previousValue, nextValue)) {
      console.error(
        'Conflicto: el valor ha cambiado o la fila ya no existe. Consulta el dato vigente.',
      );
      return 2;
    }
    console.info('Cambio guardado.');
    return 0;
  } finally {
    store.close();
  }
}

try {
  process.exitCode = editParameter(process.argv.slice(2));
} catch (error) {
  reportCommandFailure('No se pudo editar el parámetro.', error);
}
