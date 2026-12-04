import { readFileSync } from 'node:fs';
import { request } from 'node:https';
import { createSecureContext } from 'node:tls';
import { DOMParser } from '@xmldom/xmldom';
import { FieldError, OperatorError } from '../shared/errors.js';
import { HttpError } from './http.js';

const soap = 'http://schemas.xmlsoap.org/soap/envelope/';
const schema =
  'https://www2.agenciatributaria.gob.es/static_files/common/internet/dep/aplicaciones/es/aeat/burt/jdit/ws/';
const output = `${schema}VNifV2Sal.xsd`;

function unavailable() {
  return new HttpError(
    503,
    'census',
    'La AEAT no ha podido confirmar la consulta censal. Vuelve a intentarlo más tarde.',
  );
}

function child(parent, namespace, name) {
  const matches = Array.from(parent.children).filter(
    (node) => node.namespaceURI === namespace && node.localName === name,
  );
  if (matches.length !== 1) throw unavailable();
  return matches[0];
}

export function checkCensusResponse(xml, taxId) {
  if (/<!DOCTYPE/i.test(xml)) throw unavailable();
  let envelope;
  try {
    envelope = new DOMParser({
      onError() {
        throw unavailable();
      },
    }).parseFromString(xml, 'application/xml').documentElement;
  } catch {
    throw unavailable();
  }
  if (envelope?.namespaceURI !== soap || envelope.localName !== 'Envelope') throw unavailable();
  const body = child(envelope, soap, 'Body');
  const result = child(body, output, 'VNifV2Sal');
  const row = child(result, output, 'Contribuyente');
  const id = child(row, output, 'Nif');
  child(row, output, 'Nombre');
  const status = child(row, output, 'Resultado');
  if (
    body.children.length !== 1 ||
    result.children.length !== 1 ||
    id.children.length ||
    status.children.length ||
    id.textContent.trim() !== taxId
  )
    throw unavailable();
  const verdict = status.textContent.trim().toLowerCase();
  if (verdict === 'identificado') return taxId;
  if (verdict === 'no identificado' || verdict === 'no identificado-similar')
    throw new FieldError(
      'taxHolderName',
      'La AEAT no identifica al titular con esos datos. Revisa el NIF y los apellidos y nombre.',
    );
  throw unavailable();
}

export function censusEnvelope(taxId, holderName) {
  const escapeXml = (value) =>
    value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return `<s:Envelope xmlns:s="${soap}"><s:Body><VNifV2Ent xmlns="${schema}VNifV2Ent.xsd"><Contribuyente><Nif>${escapeXml(taxId)}</Nif><Nombre>${escapeXml(holderName)}</Nombre></Contribuyente></VNifV2Ent></s:Body></s:Envelope>`;
}

function postCensus(url, secureContext, xml) {
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        method: 'POST',
        agent: false,
        secureContext,
        rejectUnauthorized: true,
        signal: AbortSignal.timeout(10_000),
        headers: {
          'Content-Type': 'text/xml; charset=utf-8',
          SOAPAction: '""',
          'Content-Length': Buffer.byteLength(xml),
        },
      },
      async (response) => {
        try {
          if (response.statusCode !== 200) throw unavailable();
          const chunks = [];
          let bytes = 0;
          for await (const chunk of response) {
            bytes += chunk.length;
            if (bytes > 64 * 1024) throw unavailable();
            chunks.push(chunk);
          }
          resolve(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
        } catch {
          response.destroy();
          reject(unavailable());
        }
      },
    );
    req.once('error', () => reject(unavailable()));
    req.end(xml);
  });
}

export function createCensusVerifier(env) {
  const {
    ROAMS_AEAT_PFX_PATH: path,
    ROAMS_AEAT_PFX_PASSWORD: passphrase,
    ROAMS_AEAT_CERT_TYPE: type = 'representante',
  } = env;
  if (!path && !passphrase && !env.ROAMS_AEAT_CERT_TYPE) return null;
  if (!path || !['representante', 'sello'].includes(type))
    throw new OperatorError(
      'Revisa la ruta del certificado censal y su tipo (representante o sello).',
    );
  const host = type === 'sello' ? 'www10' : 'www1';
  const url = `https://${host}.agenciatributaria.gob.es/wlpl/BURT-JDIT/ws/VNifV2SOAP`;
  let context;
  try {
    context = createSecureContext({ pfx: readFileSync(path), passphrase, minVersion: 'TLSv1.2' });
  } catch {
    throw new OperatorError(
      'No se pudo abrir el certificado censal. Revisa el archivo PKCS#12, sus permisos y su contraseña.',
    );
  }
  return async (taxId, holderName) => {
    const xml = await postCensus(url, context, censusEnvelope(taxId, holderName));
    return checkCensusResponse(xml, taxId);
  };
}
