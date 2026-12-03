export async function request(path, { body, signal } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error('No se pudo conectar con la API. Comprueba la conexión.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    const errors = Array.isArray(data?.errors) ? data.errors : [];
    const error = new Error(errors[0]?.message || 'La API no pudo completar la operación.');
    error.status = response.status;
    error.errors = errors;
    throw error;
  }
  return data;
}
