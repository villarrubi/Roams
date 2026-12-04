import { catalogLookup, cleanText, readCustomer } from './customer-validation.js';
import { FieldError } from './errors.js';

export const taxSchemes = {
  ES_NIF: 'DNI, NIE o NIF español',
  FR_SIREN: 'SIREN francés',
  ALPHANUMERIC: 'Identificador alfanumérico',
};

function code(value, field, length) {
  const result = cleanText(value, field, length);
  if (result.length !== length || !/^[A-Za-z]+$/.test(result)) {
    throw new FieldError(field, `Introduce un código de ${length} letras.`);
  }
  return result.toUpperCase();
}

function integer(value, field, min, max = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new FieldError(field, `Introduce un entero entre ${min} y ${max}.`);
  }
  return value;
}

function readTiers(tiers) {
  if (!Array.isArray(tiers) || !tiers.length)
    throw new FieldError('tiers', 'Añade el tramo del primer usuario.');
  let previous = 0;
  return tiers.map((tier, i) => {
    const fromUser = integer(tier?.fromUser, `tiers.${i}.fromUser`, 1);
    const unitCents = integer(tier?.unitCents, `tiers.${i}.unitCents`, 0);
    if ((i === 0 && fromUser !== 1) || fromUser <= previous) {
      throw new FieldError(
        `tiers.${i}.fromUser`,
        'Empieza en el usuario 1 y ordena los tramos de menor a mayor.',
      );
    }
    previous = fromUser;
    return { fromUser, unitCents };
  });
}

export function readAdminValues(resource, body, catalog) {
  return readAdminValuesWithLookup(resource, body, {
    ...catalogLookup(catalog),
    hasTariff: (id) => catalog.tariffs.some((tariff) => tariff.id === id),
    hasCurrency: (code) => catalog.currencies.some((currency) => currency.code === code),
  });
}

export function readAdminValuesWithLookup(resource, body, lookup) {
  if (resource === 'customers') return readCustomer(body, lookup);
  const name = cleanText(body.name, 'name', 160);
  if (resource === 'tariffs') return { name, tiers: readTiers(body.tiers) };
  if (resource === 'plans') {
    const tariffId = integer(body.tariffId, 'tariffId', 1);
    if (!lookup.hasTariff(tariffId))
      throw new FieldError('tariffId', 'Selecciona una tarifa vigente.');
    return { name, tariffId };
  }
  if (resource === 'countries') {
    const country = code(body.code, 'code', 2);
    const currencyCode = code(body.currencyCode, 'currencyCode', 3);
    if (!lookup.hasCurrency(currencyCode))
      throw new FieldError('currencyCode', 'Selecciona una moneda vigente.');
    if (typeof body.taxIdScheme !== 'string' || !Object.hasOwn(taxSchemes, body.taxIdScheme))
      throw new FieldError('taxIdScheme', 'Selecciona un método de validación fiscal.');
    if (!Number.isFinite(body.taxRate) || body.taxRate < 0)
      throw new FieldError('taxRate', 'Introduce un impuesto finito mayor o igual que cero.');
    return {
      code: country,
      name,
      currencyCode,
      taxRate: body.taxRate,
      taxIdScheme: body.taxIdScheme,
    };
  }
  if (resource !== 'currencies') throw new FieldError('resource', 'Selecciona una sección válida.');
  const currency = code(body.code, 'code', 3);
  const minorUnits = integer(body.minorUnits, 'minorUnits', 0, 4);
  const manualRate = body.manualRate ?? null;
  if (manualRate !== null && (!Number.isFinite(manualRate) || manualRate <= 0))
    throw new FieldError(
      'manualRate',
      'Introduce un cambio positivo o deja el campo vacío para usar el proveedor.',
    );
  if (currency === 'EUR' && minorUnits !== 2)
    throw new FieldError('minorUnits', 'El euro se expresa con dos decimales.');
  if (currency === 'EUR' && manualRate !== null)
    throw new FieldError('manualRate', 'El euro es la moneda base.');
  return { code: currency, name, minorUnits, manualRate };
}
