import { FieldError } from '../shared/errors.js';
import { readCustomer } from '../shared/customer-validation.js';
import { HttpError } from './http.js';

export function readVerifiedCustomer(body, lookup, identifiedTaxId) {
  const customer = readCustomer(body, lookup);
  if (customer.taxHolderName && customer.taxId !== identifiedTaxId)
    throw new HttpError(
      503,
      'census',
      'La verificación censal del NIF está pendiente. Vuelve a intentar el alta.',
    );
  return customer;
}

export function readConsumption(body) {
  const { customerId, activeUsers, storageGb, apiCalls } = body;
  if (!Number.isSafeInteger(customerId) || customerId < 1) {
    throw new FieldError('customerId', 'Introduce un identificador de cliente entero positivo.');
  }
  for (const [field, value] of Object.entries({ activeUsers, storageGb, apiCalls })) {
    if (typeof value !== 'number') {
      throw new FieldError(field, 'Introduce una cantidad numérica.');
    }
  }
  const expectedQuote = body.expectedQuote;
  if (expectedQuote !== undefined) {
    if (!expectedQuote || typeof expectedQuote !== 'object' || Array.isArray(expectedQuote)) {
      throw new FieldError(
        'expectedQuote',
        'Envía la base y el tipo impositivo de la vista previa.',
      );
    }
    if (!Number.isSafeInteger(expectedQuote.baseCents) || expectedQuote.baseCents < 0) {
      throw new FieldError(
        'expectedQuote.baseCents',
        'Introduce la base prevista en céntimos enteros no negativos.',
      );
    }
    if (!Number.isFinite(expectedQuote.taxRate) || expectedQuote.taxRate < 0) {
      throw new FieldError(
        'expectedQuote.taxRate',
        'Introduce el tipo impositivo previsto como fracción no negativa.',
      );
    }
  }
  const quoteCurrency = body.quoteCurrency;
  if (quoteCurrency !== undefined) {
    if (typeof quoteCurrency?.code !== 'string' || !/^[A-Z]{3}$/.test(quoteCurrency.code))
      throw new FieldError(
        'quoteCurrency.code',
        'Introduce un código de moneda de tres letras mayúsculas.',
      );
    if (
      !Number.isInteger(quoteCurrency.minorUnits) ||
      quoteCurrency.minorUnits < 0 ||
      quoteCurrency.minorUnits > 4
    )
      throw new FieldError(
        'quoteCurrency.minorUnits',
        'Introduce entre cero y cuatro decimales para la moneda.',
      );
    if (
      !Number.isFinite(quoteCurrency.unitsPerEuro) ||
      quoteCurrency.unitsPerEuro <= 0 ||
      (quoteCurrency.code === 'EUR' && quoteCurrency.unitsPerEuro !== 1)
    )
      throw new FieldError(
        'quoteCurrency.unitsPerEuro',
        'Introduce una cotización positiva en unidades por euro. Para EUR el cambio es 1.',
      );
  }
  return { customerId, activeUsers, storageGb, apiCalls, expectedQuote, quoteCurrency };
}
