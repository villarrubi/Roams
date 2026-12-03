import { COUNTRIES, PLANS } from '../shared/catalog.js';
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

export function taxRateFor(country) {
  const entry = COUNTRIES.find(({ code }) => code === country);
  if (!Number.isFinite(entry?.taxRate) || entry.taxRate < 0) {
    throw new FieldError('country', 'Selecciona un país con impuesto configurado.');
  }
  return entry.taxRate;
}

export function readCustomer(body) {
  const companyName = requiredText(body, 'companyName');
  const country = requiredText(body, 'country').toUpperCase();
  taxRateFor(country);
  const taxId = validateTaxId(requiredText(body, 'taxId'), country);
  const email = requiredText(body, 'email');
  if (!isContactEmail(email)) {
    throw new FieldError('email', 'Introduce un correo con un dominio válido.');
  }
  const plan = requiredText(body, 'plan');
  if (!PLANS.includes(plan)) {
    throw new FieldError('plan', 'Selecciona uno de los planes disponibles.');
  }
  return { companyName, country, taxId, email, plan };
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
  return { customerId, activeUsers, storageGb, apiCalls };
}
