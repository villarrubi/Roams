import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { calculateInvoice } from '../shared/billing.js';
import { FieldError } from '../shared/errors.js';
import { readConsumption, readCustomer, taxRateFor } from './validation.js';

class HttpError extends Error {
  constructor(status, field, message) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

async function readJson(request) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > 64 * 1024) {
      request.resume();
      throw new HttpError(413, 'body', 'La petición supera los 64 KiB.');
    }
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

function findCustomer(store, id) {
  const customer = Number.isSafeInteger(id) && id > 0 && store.getCustomer(id);
  if (!customer) throw new HttpError(404, 'customerId', 'El cliente no existe.');
  return customer;
}

function sendJson(response, status, value) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(value));
}

export function createApi(store, log = console.info) {
  return createServer(async (request, response) => {
    const requestId = randomUUID();
    response.setHeader('X-Request-Id', requestId);
    let operation = 'ruta_desconocida';
    response.on('finish', () =>
      log(JSON.stringify({ operation, requestId, status: response.statusCode })),
    );
    try {
      const url = URL.parse(request.url, 'http://localhost');
      if (request.method === 'POST' && url?.pathname === '/customers') {
        operation = 'crear_cliente';
        const customer = readCustomer(await readJson(request));
        sendJson(response, 201, store.addCustomer(customer));
      } else if (request.method === 'GET' && url?.pathname === '/customers') {
        operation = 'buscar_clientes';
        const query = url.searchParams.get('q')?.trim() ?? '';
        sendJson(response, 200, store.search(query));
      } else if (request.method === 'GET' && /^\/customers\/\d+$/.test(url?.pathname)) {
        operation = 'consultar_cliente';
        const customer = findCustomer(store, Number(url.pathname.slice('/customers/'.length)));
        sendJson(response, 200, {
          ...customer,
          taxRate: taxRateFor(customer.country),
          simulations: store.history(customer.id),
        });
      } else if (request.method === 'POST' && url?.pathname === '/simulations') {
        operation = 'guardar_simulacion';
        const consumption = readConsumption(await readJson(request));
        const customer = findCustomer(store, consumption.customerId);
        const taxRate = taxRateFor(customer.country);
        const invoice = calculateInvoice(consumption, taxRate);
        sendJson(response, 201, store.addSimulation(customer.id, consumption, taxRate, invoice));
      } else {
        throw new HttpError(404, 'path', 'La ruta solicitada no existe.');
      }
    } catch (error) {
      if (error instanceof FieldError || error instanceof HttpError) {
        sendJson(response, error instanceof FieldError ? 422 : error.status, {
          errors: [{ field: error.field, message: error.message }],
        });
      } else {
        sendJson(response, 500, {
          errors: [{ field: 'server', message: 'No se pudo completar la operación.' }],
        });
      }
    }
  });
}
