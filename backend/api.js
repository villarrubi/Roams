import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { calculateInvoice, convertInvoice } from '../shared/billing.js';
import { cleanText, readCustomer, readEmail, searchLimit } from '../shared/customer-validation.js';
import { FieldError, OperatorError } from '../shared/errors.js';
import { adminAccess, localRequest } from './admin-auth.js';
import { isDatabaseBusy } from './database.js';
import { HttpError, securityHeaders } from './http.js';
import { readConsumption, readVerifiedCustomer } from './validation.js';
import { canWrite, hasRole, readStaffRoles } from '../shared/staff-policy.js';
import { makeStaffVerifier } from './admin-password.js';
import { staffAccess } from './staff-auth.js';
import { passwordRecovery } from './password-recovery.js';
import { recoveryNotice } from '../shared/password-recovery.js';
import { spanishCensusTaxId } from '../shared/tax-id.js';

const maxBodyBytes = 64 * 1024;
const httpLimits = {
  headersTimeout: 10_000,
  requestTimeout: 30_000,
  connectionsCheckingInterval: 1_000,
};

function declaredBodyTooLarge(request) {
  return Number(request.headers['content-length']) > maxBodyBytes;
}

function bodyTooLarge() {
  return new HttpError(413, 'body', 'La petición supera los 64 KiB.');
}

async function readJson(request) {
  if (request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new HttpError(415, 'body', 'Envía los datos como application/json.');
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > maxBodyBytes) throw bodyTooLarge();
    chunks.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new HttpError(400, 'body', 'Envía un documento JSON válido en UTF-8.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new FieldError('body', 'Envía un objeto JSON con los campos de la operación.');
  }
  return body;
}

function customerWithPricing(store, id) {
  const record = Number.isSafeInteger(id) && id > 0 && store.getCustomer(id);
  if (!record) throw new HttpError(404, 'customerId', 'El cliente no existe.');
  const { tariffId, ...customer } = record;
  return { ...customer, pricingTiers: store.pricingTiers(tariffId) };
}

function priceInQuoteCurrency(store, invoice, currency) {
  if (!currency) return;
  const { code, minorUnits, unitsPerEuro } = currency;
  const current = store.currency(code);
  if (!current)
    throw new FieldError(
      'quoteCurrency.code',
      'Moneda fuera del catálogo. Vuelve a abrir la ficha.',
    );
  if (
    minorUnits !== current.minorUnits ||
    (current.manualRate != null && unitsPerEuro !== current.manualRate)
  )
    throw new HttpError(
      409,
      'quoteCurrency',
      'El cambio manual o los decimales de la moneda han cambiado. Vuelve a abrir la ficha y revisa el presupuesto.',
    );
  if (code === 'EUR') return;
  return convertInvoice(invoice, currency);
}

function sendJson(response, status, value) {
  const json = JSON.stringify(value);
  const request = response.req;
  const hasBody =
    request.headers['transfer-encoding'] || Number(request.headers['content-length']) > 0;
  if (status === 413 || (hasBody && !request.complete)) response.shouldKeepAlive = false;
  response.writeHead(status, {
    ...securityHeaders,
    'Content-Security-Policy':
      "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(json);
}

function publicFailure(error) {
  if (error instanceof FieldError) return new HttpError(422, error.field, error.message);
  if (error instanceof HttpError) return error;
  if (isDatabaseBusy(error))
    return new HttpError(503, 'database', 'La base de datos está ocupada. Reintenta la operación.');
  return new HttpError(500, 'server', 'No se pudo completar la operación.');
}

function pageInteger(params, field, fallback, min, max = Number.MAX_SAFE_INTEGER) {
  if (!params.has(field)) return fallback;
  const raw = params.get(field);
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < min || value > max)
    throw new FieldError(field, 'Indica un valor de paginación válido.');
  return value;
}
function auditPageOptions(params) {
  const scope = params.get('scope') ?? 'all';
  if (!['all', 'changes', 'activity', 'denied'].includes(scope))
    throw new FieldError('scope', 'Selecciona una categoría de auditoría válida.');
  return {
    before: pageInteger(params, 'before', Number.MAX_SAFE_INTEGER, 1),
    snapshot: pageInteger(params, 'snapshot', undefined, 0),
    limit: pageInteger(params, 'limit', 40, 1, 40),
    q: cleanText(params.get('q') ?? '', 'q', searchLimit, false),
    scope,
  };
}

function auditPage(store, params, actorLogin) {
  const { before, ...filters } = auditPageOptions(params);
  return store.audit.page(before, { ...filters, actorLogin });
}

export function createApi(
  store,
  log = console.info,
  adminVerifier,
  config = null,
  mailer = null,
  verifyCensus = null,
) {
  if (Boolean(config) !== store.audit.active())
    throw new OperatorError(
      'Revisa la configuración protegida de las cuentas y la base seleccionada.',
    );
  if (config) store.read(() => store.audit.verify(config.key));
  const staff = config && staffAccess(store, config);
  const recovery = staff && passwordRecovery(store, config, mailer, staff.record, log);
  const access = adminAccess(adminVerifier);
  const server = createServer(httpLimits, async (request, response) => {
    const requestId = randomUUID();
    response.setHeader('X-Request-Id', requestId);
    let operation = 'ruta_desconocida';
    let diagnostic;
    let actor;
    let localAdminToken;
    function checkMode() {
      if (Boolean(staff) !== store.audit.active())
        throw new HttpError(503, 'access', 'El modo de acceso ha cambiado. Reinicia la API.');
    }
    function authorize(allowed) {
      if (!allowed)
        throw new HttpError(403, 'access', 'Tu cuenta no tiene permiso para esta operación.');
    }
    // La autorización y los datos deben pertenecer a la misma versión de SQLite.
    function checkAccess() {
      checkMode();
      if (staff) staff.current(actor);
      else if (localAdminToken) access.require(request.headers.authorization);
    }
    function read(action) {
      return store.read(() => {
        checkAccess();
        return action();
      });
    }
    function write(action, details = () => ({})) {
      return store.write(() => {
        checkAccess();
        const result = action();
        if (staff) staff.record(actor, operation, requestId, details(result));
        return result;
      });
    }
    function auditedRead(action, details) {
      return staff ? write(action, details) : read(action);
    }
    async function identifyCustomer(body) {
      if (!spanishCensusTaxId(body.taxId)) return;
      const { taxId, taxHolderName } = read(() => readCustomer(body, store));
      if (!taxHolderName) return;
      if (!verifyCensus)
        throw new HttpError(503, 'census', 'La consulta censal de la AEAT no está configurada.');
      // La consulta de red termina antes de reservar la escritura en SQLite.
      return verifyCensus(taxId, taxHolderName);
    }
    response.once('finish', () =>
      log(JSON.stringify({ operation, requestId, status: response.statusCode, ...diagnostic })),
    );
    response.once('close', () => {
      if (!response.writableFinished)
        log(JSON.stringify({ operation, requestId, outcome: 'conexion_interrumpida' }));
    });
    try {
      const url = URL.parse(request.url, 'http://localhost');
      if (!staff && !localRequest(request))
        throw new HttpError(403, 'access', 'El modo sin cuentas personales requiere acceso local.');
      if (
        request.headers['sec-fetch-site'] === 'cross-site' ||
        (staff && request.headers.origin !== undefined && request.headers.origin !== config.origin)
      )
        throw new HttpError(403, 'origin', 'Origen de acceso no permitido.');
      if (declaredBodyTooLarge(request)) throw bodyTooLarge();
      checkMode();
      if (url?.pathname === '/auth/mode' && request.method === 'GET') {
        operation = 'consultar_modo_de_acceso';
        sendJson(response, 200, { named: Boolean(staff), origin: config?.origin });
        return;
      }
      if (staff) {
        if (
          request.method === 'POST' &&
          ['/auth/passkey/login', '/auth/passkey/confirm'].includes(url?.pathname)
        ) {
          const confirm = url.pathname.endsWith('/confirm');
          operation = confirm ? 'confirmar_operacion' : 'iniciar_sesion';
          if (confirm) actor = staff.identify(request);
          const result = await staff.finishPasskey(await readJson(request), actor, requestId);
          sendJson(response, result.flow ? 202 : 200, result);
          return;
        }
        if (request.method === 'POST' && url?.pathname === '/auth/required-password') {
          operation = 'cambiar_contrasena';
          sendJson(
            response,
            200,
            await staff.changePassword(request, null, await readJson(request), requestId),
          );
          return;
        }
        if (request.method === 'POST' && url?.pathname === '/auth/forgot-password') {
          operation = 'solicitar_recuperacion';
          const { email } = await readJson(request);
          const source = request.socket.remoteAddress;
          response.once('finish', () => recovery.queue(email, source, requestId));
          sendJson(response, 202, { ok: true, message: recoveryNotice });
          return;
        }
        if (request.method === 'POST' && url?.pathname === '/auth/reset-password') {
          operation = 'restablecer_contrasena';
          await recovery.reset(await readJson(request), requestId);
          sendJson(response, 200, { ok: true });
          return;
        }
        if (
          request.method === 'POST' &&
          ['/auth/login', '/auth/confirm', '/auth/password', '/auth/logout'].includes(url?.pathname)
        ) {
          operation = {
            '/auth/login': 'iniciar_sesion',
            '/auth/confirm': 'confirmar_operacion',
            '/auth/password': 'cambiar_contrasena',
            '/auth/logout': 'cerrar_sesion',
          }[url.pathname];
          if (url.pathname === '/auth/login') {
            const result = await staff.login(request, await readJson(request), requestId);
            sendJson(response, result.flow ? 202 : 200, result);
          } else {
            actor = staff.identify(request);
            if (url.pathname === '/auth/logout') {
              staff.logout(actor, requestId);
              sendJson(response, 200, { ok: true });
            } else {
              const body = await readJson(request);
              const result =
                url.pathname === '/auth/confirm'
                  ? await staff.confirm(request, actor, body)
                  : await staff.changePassword(request, actor, body, requestId);
              sendJson(response, result.flow ? 202 : 200, result);
            }
          }
          return;
        }
        if (request.method === 'GET' && ['/auth/me', '/auth/me/audit'].includes(url?.pathname)) {
          const personalHistory = url.pathname.endsWith('/audit');
          operation = personalHistory ? 'consultar_actividad_propia' : 'consultar_perfil';
          actor = staff.identify(request);
          if (personalHistory)
            sendJson(
              response,
              200,
              read(() => auditPage(store, url.searchParams, actor.login)),
            );
          else {
            const profile = auditedRead(() => {
              const { login, email, roles } = staff.current(actor);
              return { login, email, roles };
            });
            sendJson(response, 200, profile);
          }
          return;
        }
        operation = url?.pathname.startsWith('/admin/')
          ? 'administracion'
          : 'acceder_area_comercial';
        actor = staff.identify(request);
        if (url?.pathname === '/catalog')
          authorize(hasRole(actor.roles, 'sales') || hasRole(actor.roles, 'catalog'));
        if (!url?.pathname.startsWith('/admin/') && url?.pathname !== '/catalog') {
          operation = 'acceder_area_comercial';
          authorize(hasRole(actor.roles, 'sales'));
        }
      }
      if (url?.pathname.startsWith('/admin/')) {
        operation = 'administracion';
        const method = request.method;
        if (staff && url.pathname === '/admin/session')
          throw new HttpError(403, 'access', 'Usa tu cuenta personal.');
        if (!staff && url.pathname === '/admin/session' && method === 'POST') {
          operation = 'iniciar_sesion_admin';
          const body = await readJson(request);
          sendJson(response, 200, await access.login(body.password, request.socket.remoteAddress));
          return;
        }
        if (!staff) localAdminToken = access.require(request.headers.authorization);
        if (url.pathname === '/admin/session' && method === 'DELETE') {
          access.logout(localAdminToken);
          sendJson(response, 200, { ok: true });
        } else if (url.pathname === '/admin/data' && method === 'GET') {
          const page = pageInteger(url.searchParams, 'page', undefined, 1);
          const data = auditedRead(() => {
            if (!staff) return store.adminData(true, page);
            if (hasRole(actor.roles, 'admin'))
              return { ...store.adminData(true, page), accounts: store.staff.list() };
            if (hasRole(actor.roles, 'sales')) return store.adminData(true, page);
            if (hasRole(actor.roles, 'catalog')) return store.adminData(false);
            return {};
          });
          sendJson(response, 200, data);
        } else if (
          staff &&
          method === 'GET' &&
          ['/admin/audit', '/admin/audit/verify'].includes(url.pathname)
        ) {
          operation = 'consultar_auditoria';
          authorize(hasRole(actor.roles, 'audit'));
          if (url.pathname.endsWith('/verify')) {
            const chain = read(() => store.audit.verify(config.key));
            const result = await staff.verifySignatures(chain);
            checkAccess();
            sendJson(response, 200, result);
          } else
            sendJson(
              response,
              200,
              read(() => auditPage(store, url.searchParams, null)),
            );
        } else if (staff && method === 'POST' && url.pathname === '/admin/accounts') {
          operation = 'crear_cuenta';
          authorize(hasRole(actor.roles, 'admin'));
          const body = await readJson(request);
          const { method: confirmationMethod } = staff.takeApproval(
            request,
            actor,
            url.pathname,
            body,
          );
          const email = readEmail(body.email).toLowerCase();
          const roles = readStaffRoles(body.roles);
          const verifier = await makeStaffVerifier(body.password);
          // La huella de esta petición incluye la contraseña inicial y debe quedar fuera del historial.
          const login = write(
            () => store.staff.createAccount(email, roles, verifier),
            (target) => ({
              resource: 'accounts',
              target,
              current: { roles },
              confirmation: { method: confirmationMethod },
            }),
          );
          sendJson(response, 201, { login });
        } else if (
          staff &&
          method === 'PUT' &&
          /^\/admin\/accounts\/[a-z0-9._-]{1,80}\/roles$/.test(url.pathname)
        ) {
          operation = 'asignar_roles';
          authorize(hasRole(actor.roles, 'admin'));
          const login = url.pathname.split('/')[3];
          const body = await readJson(request);
          const confirmation = staff.takeApproval(request, actor, url.pathname, body);
          write(
            () => store.staff.setRoles(login, body.roles, request.headers['if-match']),
            (result) => ({ ...result, resource: 'accounts', confirmation }),
          );
          sendJson(response, 200, { ok: true });
        } else {
          const match =
            /^\/admin\/(customers|countries|currencies|tariffs|plans)(?:\/([A-Z]{2,3}|[1-9]\d*))?$/.exec(
              url.pathname,
            );
          if (
            !match ||
            !((method === 'POST' && !match[2]) || (['PUT', 'DELETE'].includes(method) && match[2]))
          ) {
            throw new HttpError(404, 'path', 'La operación solicitada no existe.');
          }
          const [, resource, key] = match;
          operation = `admin_${method}_${resource}`;
          if (staff) authorize(canWrite(actor.roles, resource, method));
          const body = method === 'DELETE' ? null : await readJson(request);
          const confirmation = staff?.takeApproval(request, actor, url.pathname, body);
          const identifiedTaxId =
            resource === 'customers' && body ? await identifyCustomer(body) : undefined;
          let previous;
          write(
            () => {
              if (staff) previous = store.auditValues(resource, key);
              return store.changeAdminData(
                resource,
                key,
                method,
                body,
                request.headers['if-match'],
                identifiedTaxId,
              );
            },
            (target) => ({
              target,
              resource,
              confirmation,
              ...(resource !== 'customers' && {
                previous,
                current: store.auditValues(resource, target),
              }),
              revision: request.headers['if-match'] ?? null,
            }),
          );
          sendJson(response, method === 'POST' ? 201 : 200, { ok: true });
        }
      } else if (request.method === 'GET' && url?.pathname === '/catalog') {
        operation = 'consultar_catalogo';
        sendJson(response, 200, read(store.catalog));
      } else if (request.method === 'POST' && url?.pathname === '/customers') {
        operation = 'crear_cliente';
        const body = await readJson(request);
        const identifiedTaxId = await identifyCustomer(body);
        const customer = write(
          () => store.addCustomer(readVerifiedCustomer(body, store, identifiedTaxId)),
          (row) => ({ target: row.id, resource: 'customers' }),
        );
        sendJson(response, 201, customer);
      } else if (request.method === 'GET' && url?.pathname === '/customers') {
        operation = 'buscar_clientes';
        const query = cleanText(url.searchParams.get('q') ?? '', 'q', searchLimit, false);
        const page = pageInteger(url.searchParams, 'page', undefined, 1);
        sendJson(
          response,
          200,
          auditedRead(() =>
            page === undefined ? store.search(query) : store.searchPage(query, page),
          ),
        );
      } else if (request.method === 'GET' && /^\/customers\/\d+$/.test(url?.pathname)) {
        operation = 'consultar_cliente';
        const id = Number(url.pathname.slice('/customers/'.length));
        const page = pageInteger(url.searchParams, 'page', undefined, 1);
        const detail = auditedRead(
          () => {
            const customer = customerWithPricing(store, id);
            if (page === undefined) return { ...customer, simulations: store.history(customer.id) };
            const { items, ...historyPage } = store.historyPage(customer.id, page);
            return { ...customer, simulations: items, historyPage };
          },
          () => ({ target: id, resource: 'customers' }),
        );
        sendJson(response, 200, detail);
      } else if (request.method === 'POST' && url?.pathname === '/simulations') {
        operation = 'guardar_simulacion';
        const { expectedQuote, quoteCurrency, ...consumption } = readConsumption(
          await readJson(request),
        );
        const saved = write(
          () => {
            const { taxRate, pricingTiers } = customerWithPricing(store, consumption.customerId);
            const invoice = calculateInvoice(consumption, taxRate, pricingTiers);
            if (
              expectedQuote &&
              (expectedQuote.baseCents !== invoice.baseCents || expectedQuote.taxRate !== taxRate)
            ) {
              throw new HttpError(
                409,
                'pricing',
                'La tarifa o el impuesto han cambiado. Revisa el presupuesto antes de guardar.',
              );
            }
            const quote = priceInQuoteCurrency(store, invoice, quoteCurrency);
            return store.addSimulation(consumption, taxRate, invoice, quote);
          },
          (row) => ({ target: row.id, resource: 'simulations' }),
        );
        sendJson(response, 201, saved);
      } else {
        throw new HttpError(404, 'path', 'La ruta solicitada no existe.');
      }
    } catch (error) {
      let cause = error;
      let failure = publicFailure(error);
      if (
        staff &&
        (error instanceof FieldError || error instanceof HttpError) &&
        error.field !== 'audit' &&
        !(operation === 'restablecer_contrasena' && error.field === 'token')
      ) {
        try {
          store.write(() =>
            staff.record(actor, operation, requestId, {
              outcome: 'rechazado',
              status: failure.status,
            }),
          );
        } catch (auditError) {
          cause = auditError;
          failure = isDatabaseBusy(auditError)
            ? publicFailure(auditError)
            : new HttpError(503, 'audit', 'El registro de auditoría no está disponible.');
        }
      }
      if (response.destroyed || response.writableEnded) return;
      if (failure.status >= 500) {
        diagnostic = { failure: failure.field };
        const source = cause instanceof HttpError ? cause.cause : cause;
        if (source?.code === 'ERR_SQLITE_ERROR' && Number.isInteger(source.errcode))
          diagnostic.sqliteCode = source.errcode;
      }
      if (isDatabaseBusy(cause)) response.setHeader('Retry-After', '1');
      if (failure.status === 429 && failure.retryAfterSeconds)
        response.setHeader('Retry-After', String(failure.retryAfterSeconds));
      sendJson(response, failure.status, {
        errors: [{ field: failure.field, message: failure.message }],
      });
    }
  });
  server.on('checkContinue', (request, response) => {
    if (!declaredBodyTooLarge(request)) response.writeContinue();
    server.emit('request', request, response);
  });
  if (recovery) server.once('close', recovery.close);
  return server;
}
