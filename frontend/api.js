import { approve, clearIdentity, currentIdentity } from './staff/session.js';
import { ApiError } from './errors.js';
import { roleNames } from '../shared/staff-policy.js';

function validPage(page) {
  return (
    Number.isSafeInteger(page?.page) &&
    page.page > 0 &&
    Number.isSafeInteger(page.pageSize) &&
    page.pageSize > 0 &&
    Number.isSafeInteger(page.total) &&
    page.total >= 0
  );
}

function validIdentity(data) {
  return (
    typeof data.login === 'string' &&
    data.login.length > 0 &&
    Array.isArray(data.roles) &&
    data.roles.length > 0 &&
    data.roles.every((role) => typeof role === 'string' && Object.hasOwn(roleNames, role))
  );
}

function validAmounts(data) {
  return (
    Number.isFinite(data?.taxRate) &&
    data.taxRate >= 0 &&
    ['baseCents', 'taxCents', 'totalCents'].every(
      (field) => Number.isSafeInteger(data[field]) && data[field] >= 0,
    ) &&
    data.baseCents + data.taxCents === data.totalCents &&
    (data.quote === undefined || validForeignQuote(data.quote))
  );
}

function validForeignQuote(quote) {
  return (
    typeof quote?.code === 'string' &&
    /^[A-Z]{3}$/.test(quote.code) &&
    quote.code !== 'EUR' &&
    Number.isInteger(quote.minorUnits) &&
    quote.minorUnits >= 0 &&
    quote.minorUnits <= 4 &&
    Number.isFinite(quote.unitsPerEuro) &&
    quote.unitsPerEuro > 0 &&
    ['baseMinor', 'taxMinor', 'totalMinor'].every(
      (field) => Number.isSafeInteger(quote[field]) && quote[field] >= 0,
    )
  );
}

function validResult(path, method, data, body) {
  if (!data || typeof data !== 'object') return false;
  if (path === '/auth/mode') {
    if (data.named === false) return true;
    const origin = typeof data.origin === 'string' && URL.parse(data.origin);
    return (
      data.named === true &&
      origin &&
      origin.origin === data.origin &&
      (origin.protocol === 'https:' ||
        (origin.protocol === 'http:' &&
          (origin.hostname === 'localhost' || origin.origin === location.origin)))
    );
  }
  if (path === '/catalog')
    return ['tariffs', 'plans', 'countries', 'currencies'].every((field) =>
      Array.isArray(data[field]),
    );
  if (method === 'GET') {
    if (path === '/auth/me') return validIdentity(data) && typeof data.email === 'string';
    if (path === '/admin/audit/verify')
      return (
        data.valid === true &&
        Number.isSafeInteger(data.count) &&
        data.count >= 0 &&
        Number.isSafeInteger(data.signatures) &&
        data.signatures >= 0 &&
        data.signatures <= data.count
      );
    if (path.startsWith('/customers?')) return validPage(data) && Array.isArray(data.items);
    const detail = /^\/customers\/(\d+)\?/.exec(path);
    if (detail)
      return (
        Number.isSafeInteger(data.id) &&
        data.id > 0 &&
        data.id === Number(detail[1]) &&
        validPage(data.historyPage) &&
        Array.isArray(data.pricingTiers) &&
        Number.isFinite(data.taxRate) &&
        Array.isArray(data.simulations) &&
        data.simulations.every((item) => item?.customerId === data.id && validAmounts(item))
      );
    return true;
  }
  if (
    ['/auth/login', '/auth/passkey/login', '/auth/confirm'].includes(path) &&
    data.flow !== undefined
  ) {
    return (
      typeof data.flow === 'string' &&
      /^[\w-]{43}$/.test(data.flow) &&
      ['register', 'authenticate'].includes(data.action) &&
      typeof data.options?.challenge === 'string'
    );
  }
  if (
    ['/auth/login', '/auth/passkey/login'].includes(path) ||
    (path === '/admin/session' && method === 'POST')
  ) {
    const validSession =
      typeof data.token === 'string' &&
      /^[\w-]{43}$/.test(data.token) &&
      Number.isSafeInteger(data.expiresInMs) &&
      data.expiresInMs > 0;
    return validSession && (path === '/admin/session' || validIdentity(data));
  }
  if (['/auth/confirm', '/auth/passkey/confirm'].includes(path))
    return typeof data.approval === 'string' && /^[\w-]{43}$/.test(data.approval);
  if (path === '/admin/accounts') return typeof data.login === 'string' && data.login.length > 0;
  if (path === '/customers') return Number.isSafeInteger(data.id) && data.id > 0;
  if (path === '/simulations') {
    return (
      Number.isSafeInteger(data.id) &&
      data.id > 0 &&
      ['customerId', 'activeUsers', 'storageGb', 'apiCalls'].every(
        (field) => data[field] === body[field],
      ) &&
      typeof data.createdAt === 'string' &&
      Number.isFinite(Date.parse(data.createdAt)) &&
      (!body.expectedQuote ||
        (data.baseCents === body.expectedQuote.baseCents &&
          data.taxRate === body.expectedQuote.taxRate)) &&
      (body.quoteCurrency
        ? ['code', 'minorUnits', 'unitsPerEuro'].every(
            (field) => data.quote?.[field] === body.quoteCurrency[field],
          )
        : data.quote === undefined) &&
      validAmounts(data)
    );
  }
  return data.ok === true;
}

function missingConfirmation(path, method, fallback) {
  if (method === 'GET') return fallback;
  if (path === '/simulations')
    return 'No se pudo confirmar el guardado. Comprueba el historial antes de volver a guardar la simulación.';
  if (path === '/customers')
    return 'No se pudo confirmar el alta. Busca la empresa en el directorio antes de volver a registrarla.';
  if (['/auth/password', '/auth/reset-password', '/auth/required-password'].includes(path))
    return 'No se pudo confirmar el cambio de contraseña. Comprueba el acceso con la nueva contraseña antes de repetir el cambio.';
  if (path.startsWith('/admin/') && path !== '/admin/session')
    return 'No se pudo confirmar el cambio. Consulta el listado antes de repetir la operación.';
  return fallback;
}

export async function request(path, options = {}) {
  const identity = currentIdentity();
  if (!identity || path === '/auth/forgot-password' || path === '/auth/reset-password')
    return send(path, options);
  const headers = { ...options.headers, Authorization: `Bearer ${identity.token}` };
  const method = options.method ?? (options.body === undefined ? 'GET' : 'POST');
  try {
    if (path.startsWith('/admin/') && ['POST', 'PUT', 'DELETE'].includes(method)) {
      headers['X-Roams-Approval'] = await approve(
        send,
        method,
        path,
        headers['If-Match'],
        options.body,
        options.signal,
        headers,
      );
    }
    return await send(path, { ...options, headers });
  } catch (error) {
    if (error.status === 401 && currentIdentity() === identity)
      clearIdentity('La sesión ya no es válida. Vuelve a entrar.');
    throw error;
  }
}

async function send(
  path,
  { body, signal, method = body === undefined ? 'GET' : 'POST', headers = {} } = {},
) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      mode: 'same-origin',
      redirect: 'error',
      headers: body === undefined ? headers : { 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(
      missingConfirmation(path, method, 'No se pudo conectar con la API. Comprueba la conexión.'),
      { unconfirmed: method !== 'GET' },
    );
  }
  let data;
  try {
    data = await response.json();
  } catch (error) {
    if (signal?.aborted) throw error;
  }
  if (response.ok && validResult(path, method, data, body)) return data;

  const { status } = response;
  const errors = Array.isArray(data?.errors)
    ? data.errors.filter(
        (entry) =>
          typeof entry?.field === 'string' &&
          typeof entry.message === 'string' &&
          entry.message.trim(),
      )
    : [];
  if (!response.ok && status < 500 && errors.length)
    throw new ApiError(errors[0].message, { status, errors });

  let message = 'La API no pudo completar la operación.';
  let unconfirmed = false;
  if (status === 503 && errors[0]?.field === 'database')
    message = 'La base de datos está ocupada. Reintenta la operación.';
  else if (status === 503 && errors[0]?.field === 'audit')
    message = 'El registro de auditoría no está disponible.';
  else if (status === 503 && errors[0]?.field === 'census')
    message =
      'No se ha podido verificar el NIF con la AEAT. Conserva los datos y consulta al responsable del servicio antes de reintentar.';
  else if (status === 503 && errors[0]?.field === 'access')
    message =
      'El acceso no está disponible. Pide al administrador que revise la configuración de la API.';
  else if (response.ok || status >= 500) {
    unconfirmed = method !== 'GET';
    const fallback = response.ok ? 'No se recibió una respuesta válida de la API.' : message;
    message = missingConfirmation(path, method, fallback);
  }
  const requestId = response.headers.get('X-Request-Id');
  if (/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(requestId ?? '')) {
    message += ` Referencia de la petición: ${requestId}.`;
  }
  throw new ApiError(message, { status, unconfirmed });
}
