import { FieldError } from '../shared/errors.js';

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
  return { customerId, activeUsers, storageGb, apiCalls, expectedQuote };
}
