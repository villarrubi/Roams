import { FieldError } from './errors.js';
import { spanishCensusTaxId, validateTaxId } from './tax-id.js';

export const customerLimits = { companyName: 160, taxId: 64, email: 254, country: 2, plan: 160 };
export const searchLimit = 160;

export function cleanText(value, field, limit, required = true) {
  if (typeof value !== 'string' || (required && !value.trim())) {
    throw new FieldError(field, 'Introduce un texto con contenido.');
  }
  if (value.length > limit)
    throw new FieldError(field, `Introduce como máximo ${limit} caracteres.`);
  if (!value.isWellFormed())
    throw new FieldError(field, 'El texto contiene un carácter Unicode incompleto.');
  if (/\p{Cc}/u.test(value))
    throw new FieldError(field, 'El texto contiene un carácter de control.');
  return value.trim();
}

function isContactEmail(email) {
  const [local, domain, extra] = email.split('@');
  if (!domain || extra !== undefined || local.length > 64) return false;
  const atom = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+$/i;
  const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
  const labels = domain.split('.');
  return (
    local.split('.').every((part) => atom.test(part)) &&
    labels.length > 1 &&
    labels.every((part) => label.test(part))
  );
}

export function readCustomer(body, lookup) {
  const text = (field) => cleanText(body[field], field, customerLimits[field]);
  const companyName = text('companyName');
  const countryInput = text('country');
  if (!/^[A-Za-z]{2}$/.test(countryInput))
    throw new FieldError('country', 'Selecciona un código de país de dos letras.');
  const country = countryInput.toUpperCase();
  const entry = lookup.country(country);
  if (!Number.isFinite(entry?.taxRate) || entry.taxRate < 0) {
    throw new FieldError('country', 'Selecciona un país con impuesto configurado.');
  }
  const inputTaxId = text('taxId');
  const censusId = country === 'ES' && spanishCensusTaxId(inputTaxId);
  const taxId = censusId || validateTaxId(inputTaxId, entry.taxIdScheme);
  const email = readEmail(body.email);
  const plan = lookup.plan(text('plan'));
  if (!plan) throw new FieldError('plan', 'Selecciona uno de los planes disponibles.');
  const values = { companyName, country, taxId, email, plan: plan.name, planId: plan.id };
  if (censusId) {
    if (typeof body.taxHolderName !== 'string' || !body.taxHolderName.trim())
      throw new FieldError(
        'taxHolderName',
        'Introduce los apellidos y el nombre del titular para la consulta censal.',
      );
    values.taxHolderName = cleanText(body.taxHolderName, 'taxHolderName', 160);
    if (/[\uFFFE\uFFFF]/u.test(values.taxHolderName))
      throw new FieldError(
        'taxHolderName',
        'El nombre contiene un carácter incompatible con la consulta censal.',
      );
  }
  return values;
}

export function readEmail(value) {
  const email = cleanText(value, 'email', customerLimits.email);
  if (!isContactEmail(email))
    throw new FieldError(
      'email',
      'Introduce un correo con un dominio válido, por ejemplo ventas@empresa.es.',
    );
  return email;
}

export function catalogLookup(catalog) {
  return {
    country: (code) => catalog.countries.find((country) => country.code === code),
    plan: (name) => catalog.plans.find((plan) => plan.name === name),
  };
}
