import { ApiError } from '../errors.js';

export async function finishPasskey(send, path, step, signal, headers) {
  const api = globalThis.PublicKeyCredential;
  if (!api?.parseRequestOptionsFromJSON || !api.parseCreationOptionsFromJSON)
    throw new ApiError('Abre Roams en un navegador actualizado con soporte para llaves de acceso.');
  let response;
  try {
    if (step.action === 'register') {
      const publicKey = api.parseCreationOptionsFromJSON(step.options);
      response = await navigator.credentials.create({ publicKey, signal });
    } else {
      const publicKey = api.parseRequestOptionsFromJSON(step.options);
      response = await navigator.credentials.get({ publicKey, signal });
    }
    if (!response) throw new Error();
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(
      'No se completó la verificación de la llave. Vuelve a intentarlo con tu dispositivo.',
    );
  }
  return send(path, { body: { flow: step.flow, response: response.toJSON() }, headers, signal });
}
