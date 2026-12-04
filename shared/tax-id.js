import { FieldError } from './errors.js';

const personalLetters = 'TRWAGMYFPDXBNJZSQVHLCKE';
const entityLetters = 'JABCDEFGHI';

export function normalizeTaxId(taxId, scheme) {
  if (typeof taxId !== 'string') return '';
  const compact = taxId.replace(/[\s.-]/g, '').replace(/[a-z]/g, (letter) => letter.toUpperCase());
  if (scheme === 'ES_NIF') {
    return compact.replace(/^ES/, '').replace(/^X0(?=\d{7}[A-Z]$)/, 'X');
  }
  return compact;
}

function luhnSum(digits, firstDoubledIndex) {
  let sum = 0;
  for (let index = 0; index < digits.length; index++) {
    const digit = Number(digits[index]);
    const weighted = index % 2 === firstDoubledIndex ? digit * 2 : digit;
    sum += weighted > 9 ? weighted - 9 : weighted;
  }
  return sum;
}

export function spanishCensusTaxId(value) {
  const id = normalizeTaxId(value, 'ES_NIF');
  return /^[KLM][A-Z0-9]{7}[A-Z]$/.test(id) && /[A-Z]/.test(id.slice(1, 8)) ? id : null;
}

function spanishControl(taxId) {
  if (/^\d{8}[A-Z]$/.test(taxId)) {
    return personalLetters[Number(taxId.slice(0, 8)) % 23];
  }
  const prefix = taxId[0];
  const digits = taxId.slice(1, 8);
  if (/^[KLMXYZ]\d{7}[A-Z]$/.test(taxId)) {
    const series = { Y: 1, Z: 2 }[prefix] ?? 0;
    const number = series * 10_000_000 + Number(digits);
    return personalLetters[number % 23];
  }
  if (spanishCensusTaxId(taxId)) {
    throw new FieldError('taxId', 'Este NIF con letras intermedias requiere verificación censal.');
  }
  if (/^[ABCDEFGHJNPQRSUVW]\d{7}[0-9A-J]$/.test(taxId)) {
    const checkDigit = (10 - (luhnSum(digits, 0) % 10)) % 10;
    return 'NPQRSW'.includes(prefix) ? entityLetters[checkDigit] : String(checkDigit);
  }
  throw new FieldError('taxId', 'Introduce un DNI, NIE o NIF español con su carácter de control.');
}

export function validateTaxId(taxId, scheme) {
  const normalized = normalizeTaxId(taxId, scheme);
  if (scheme === 'ES_NIF') {
    if (spanishControl(normalized) !== normalized.at(-1)) {
      throw new FieldError('taxId', 'Revisa el carácter de control del identificador fiscal.');
    }
  } else if (scheme === 'FR_SIREN') {
    if (!/^\d{9}$/.test(normalized)) {
      throw new FieldError('taxId', 'Introduce las nueve cifras del SIREN.');
    }
    if (luhnSum(normalized, 1) % 10 !== 0) {
      throw new FieldError('taxId', 'Revisa el dígito de control del SIREN.');
    }
  } else if (scheme === 'ALPHANUMERIC') {
    if (!/^[A-Z0-9]+$/.test(normalized)) {
      throw new FieldError('taxId', 'Introduce un identificador fiscal con letras o cifras.');
    }
  } else {
    throw new FieldError('country', 'El país requiere un método de validación fiscal compatible.');
  }
  return normalized;
}
