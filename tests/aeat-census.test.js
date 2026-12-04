import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempDisposableSync } from 'node:fs';
import { Agent, createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import {
  censusEnvelope,
  checkCensusResponse,
  createCensusVerifier,
} from '../backend/aeat-census.js';
import { createCensusCertificates } from './fixtures/census-certificate.js';

const soap = 'http://schemas.xmlsoap.org/soap/envelope/';
const schema =
  'https://www2.agenciatributaria.gob.es/static_files/common/internet/dep/aplicaciones/es/aeat/burt/jdit/ws/';
const id = 'KA234567L';
const holder = 'Muñoz & Peña <Prueba>';
const row = (result, nif = id) =>
  `<Contribuyente><Nif>${nif}</Nif><Nombre>Nombre censal</Nombre><Resultado>${result}</Resultado></Contribuyente>`;
const envelope = (rows) =>
  `<s:Envelope xmlns:s="${soap}"><s:Body><VNifV2Sal xmlns="${schema}VNifV2Sal.xsd">${rows}</VNifV2Sal></s:Body></s:Envelope>`;

test('VNifV2 envía un único titular con el nombre literal y el NIF', () => {
  const xml = new DOMParser().parseFromString(censusEnvelope(id, holder), 'application/xml');
  const ns = `${schema}VNifV2Ent.xsd`;
  assert.equal(xml.getElementsByTagNameNS(ns, 'Contribuyente').length, 1);
  assert.equal(xml.getElementsByTagNameNS(ns, 'Nif')[0].textContent, id);
  assert.equal(xml.getElementsByTagNameNS(ns, 'Nombre')[0].textContent, holder);
});

test('VNifV2 exige una identificación positiva del mismo NIF y separa los fallos de servicio', () => {
  assert.equal(checkCensusResponse(envelope(row('Identificado')), id), id);
  for (const result of ['No identificado', 'No identificado-similar'])
    assert.throws(() => checkCensusResponse(envelope(row(result)), id), {
      name: 'FieldError',
      field: 'taxHolderName',
    });
  for (const xml of [
    envelope(row('Identificado', 'MA234567L')),
    envelope(row('No procesado')),
    envelope(row('Identificado-Baja')),
    envelope(row('Identificado') + row('Identificado')),
    envelope(row('Identificado')).replace('VNifV2Sal.xsd', 'VNifV2Ent.xsd'),
    '<html/>',
    '<broken>',
    `<!DOCTYPE response>${envelope(row('Identificado'))}`,
    `<s:Envelope xmlns:s="${soap}"><s:Body><s:Fault/></s:Body></s:Envelope>`,
  ])
    assert.throws(() => checkCensusResponse(xml, id), { status: 503, field: 'census' });
});

test('la integración es opcional y diagnostica una configuración incompleta sin mostrar secretos', () => {
  assert.equal(createCensusVerifier({}), null);
  assert.throws(() => createCensusVerifier({ ROAMS_AEAT_CERT_TYPE: 'otro' }), /tipo/);
  assert.throws(
    () =>
      createCensusVerifier({
        ROAMS_AEAT_PFX_PATH: 'archivo-inexistente.pfx',
        ROAMS_AEAT_PFX_PASSWORD: 'secreto-de-prueba',
      }),
    (error) => /PKCS#12/.test(error.message) && !error.message.includes('secreto-de-prueba'),
  );
});

test('VNifV2 consulta con certificado de cliente y distingue los fallos de transporte', async (t) => {
  const directory = mkdtempDisposableSync(join(tmpdir(), 'roams-censo-'));
  t.after(() => directory.remove());
  const { env, serverOptions } = createCensusCertificates(directory.path);
  const server = createServer(serverOptions);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));

  // Solo se redirige el socket. La petición conserva la ruta, las cabeceras y el certificado del cliente.
  const connect = Agent.prototype.createConnection;
  let servername = 'localhost';
  t.mock.method(Agent.prototype, 'createConnection', function (options, callback) {
    return connect.call(
      this,
      { ...options, host: '127.0.0.1', port: server.address().port, servername },
      callback,
    );
  });

  const verified = envelope(row('Identificado'));
  const xmlAtLimit = verified.padEnd(64 * 1024, ' ');
  const verify = createCensusVerifier(env);
  for (const [type, host] of [
    [undefined, 'www1'],
    ['sello', 'www10'],
  ]) {
    await t.test(`envía la consulta al servicio de ${type ?? 'representante'}`, async () => {
      const received = once(server, 'request').then(async ([req, res]) => {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        res.write(xmlAtLimit.slice(0, 1024));
        res.end(xmlAtLimit.slice(1024));
        return { req, body: Buffer.concat(chunks) };
      });
      const consult = createCensusVerifier({ ...env, ROAMS_AEAT_CERT_TYPE: type });
      assert.equal(await consult(id, holder), id);
      const { req, body } = await received;
      assert.equal(req.socket.authorized, true);
      assert.equal(req.method, 'POST');
      assert.equal(req.url, '/wlpl/BURT-JDIT/ws/VNifV2SOAP');
      assert.equal(req.headers.host, `${host}.agenciatributaria.gob.es`);
      assert.equal(req.headers.soapaction, '""');
      assert.equal(req.headers['content-type'], 'text/xml; charset=utf-8');
      assert.equal(Number(req.headers['content-length']), body.length);
      assert.equal(body.toString('utf8'), censusEnvelope(id, holder));
    });
  }

  const [beforeName, afterName] = verified.split('Nombre censal');
  const invalidUtf8 = Buffer.concat([
    Buffer.from(beforeName),
    Buffer.from([0xff]),
    Buffer.from(afterName),
  ]);
  for (const [name, respond] of [
    ['respuesta HTTP 502', (_req, res) => res.writeHead(502).end(verified)],
    ['respuesta de más de 64 KiB', (_req, res) => res.end(`${xmlAtLimit} `)],
    ['nombre con UTF-8 inválido', (_req, res) => res.end(invalidUtf8)],
    ['conexión interrumpida', (req) => req.socket.destroy()],
  ]) {
    await t.test(`devuelve un fallo censal temporal ante ${name}`, async () => {
      server.once('request', respond);
      await assert.rejects(verify(id, holder), { status: 503, field: 'census' });
    });
  }

  await t.test('rechaza un certificado emitido para otro servidor', async () => {
    servername = 'otro-servidor.invalid';
    server.once('request', (_req, res) => res.end(verified));
    await assert.rejects(verify(id, holder), { status: 503, field: 'census' });
  });
});
