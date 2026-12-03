import { FieldError } from '../shared/errors.js';
import { validateTaxId } from '../shared/tax-id.js';

function requiredText(body, field) {
  const value = body[field];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new FieldError(field, 'Introduce un texto con contenido.');
  }
  return value.trim();
}

function isContactEmail(email) {
  const [local, domain, extra] = email.split('@');
  if (!domain || extra !== undefined) return false;
  const localAtom = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+$/i;
  const domainLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
  const labels = domain.split('.');
  return (
    local.split('.').every((atom) => localAtom.test(atom)) &&
    labels.length > 1 &&
    labels.every((label) => domainLabel.test(label))
  );
}

export function readCustomer(body, store) {
  const companyName = requiredText(body, 'companyName');
  const country = requiredText(body, 'country').toUpperCase();
  const countryEntry = store.country(country);
  if (!Number.isFinite(countryEntry?.taxRate) || countryEntry.taxRate < 0) {
    throw new FieldError('country', 'Selecciona un país con impuesto configurado.');
  }
  const taxId = validateTaxId(requiredText(body, 'taxId'), countryEntry.taxIdScheme);
  const email = requiredText(body, 'email');
  if (!isContactEmail(email)) {
    throw new FieldError('email', 'Introduce un correo con un dominio válido.');
  }
  const plan = store.plan(requiredText(body, 'plan'));
  if (!plan) {
    throw new FieldError('plan', 'Selecciona uno de los planes disponibles.');
  }
  return { companyName, country, taxId, email, plan: plan.name, planId: plan.id };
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
  return { customerId, activeUsers, storageGb, apiCalls, expectedQuote };
}
