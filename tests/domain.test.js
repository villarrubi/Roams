import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateInvoice, convertCents } from '../shared/billing.js';
import { FieldError } from '../shared/errors.js';
import { normalizeTaxId, validateTaxId } from '../shared/tax-id.js';

const usage = { activeUsers: 15, storageGb: 1.5, apiCalls: 2000 };
const standardTiers = [
  { fromUser: 1, unitCents: 1000 },
  { fromUser: 11, unitCents: 800 },
  { fromUser: 51, unitCents: 500 },
];

function standardInvoice(consumption, taxRate) {
  return calculateInvoice(consumption, taxRate, standardTiers);
}

function assertFieldError(field, operation) {
  assert.throws(
    operation,
    (error) => error instanceof FieldError && error.field === field && error.message.length > 0,
  );
}

test('cada usuario ocupa un tramo y el impuesto grava la base completa', () => {
  for (const [activeUsers, baseCents] of [
    [0, 0],
    [1, 1000],
    [9, 9000],
    [10, 10000],
    [11, 10800],
    [15, 14000],
    [49, 41200],
    [50, 42000],
    [51, 42500],
  ]) {
    const invoice = standardInvoice({ ...usage, activeUsers }, 0.2);
    const taxCents = baseCents / 5;
    assert.deepEqual(invoice, { baseCents, taxCents, totalCents: baseCents + taxCents });
  }
});

test('el impuesto recibido grava la base y los consumos auxiliares conservan el precio', () => {
  for (const [taxRate, total] of [
    [0.21, 16940],
    [0.2, 16800],
  ]) {
    const invoice = standardInvoice(usage, taxRate);
    assert.equal(invoice.totalCents, total);
    assert.deepEqual(standardInvoice({ ...usage, storageGb: 0, apiCalls: 0 }, taxRate), invoice);
  }
});

test('los umbrales y precios recibidos definen la tarifa completa', () => {
  const tiers = [
    { fromUser: 1, unitCents: 0 },
    { fromUser: 3, unitCents: 150 },
    { fromUser: 4, unitCents: 25 },
  ];
  for (const [activeUsers, cents] of [
    [0, 0],
    [2, 0],
    [3, 150],
    [4, 175],
    [5, 200],
  ]) {
    assert.equal(calculateInvoice({ ...usage, activeUsers }, 0, tiers).baseCents, cents);
  }
  assert.equal(calculateInvoice(usage, 0, [{ fromUser: 1, unitCents: 5 }]).baseCents, 75);
  for (const invalid of [
    [],
    tiers.slice(1),
    [tiers[0], tiers[0]],
    [{ fromUser: 1, unitCents: -1 }],
  ]) {
    assertFieldError('pricing', () => calculateInvoice(usage, 0, invalid));
  }
});

test('redondea al céntimo más cercano y resuelve el medio céntimo hacia arriba', () => {
  const oneUser = { ...usage, activeUsers: 1 };
  assert.equal(standardInvoice(oneUser, 0.0105).taxCents, 11);
  assert.equal(standardInvoice(oneUser, 0.01049).taxCents, 10);
  assert.equal(standardInvoice(oneUser, 0).taxCents, 0);
  assert.equal(convertCents(16800, 1.1), 18480);
  assert.equal(convertCents(1, 1.5), 2);
  assert.equal(convertCents(100, 1.005), 101);
  assert.equal(convertCents(10_000_000, 1e-7), 1);
  assert.equal(convertCents(101, 150, 0), 152);
  assert.equal(convertCents(100, 0.3015, 3), 302);
  assert.equal(convertCents(1, 1.2345, 4), 123);
  assertFieldError('currency', () => convertCents(100, 1, -1));
});

test('los errores del cálculo identifican el campo que debe corregirse', () => {
  for (const field of ['activeUsers', 'apiCalls']) {
    for (const invalid of [-1, 1.5, undefined, '15', Number.MAX_SAFE_INTEGER + 1]) {
      assertFieldError(field, () => standardInvoice({ ...usage, [field]: invalid }, 0.2));
    }
  }
  for (const invalid of [-1, undefined, '0', Number.NaN, Number.POSITIVE_INFINITY]) {
    assertFieldError('storageGb', () => standardInvoice({ ...usage, storageGb: invalid }, 0.2));
    assertFieldError('taxRate', () => standardInvoice(usage, invalid));
  }
  assertFieldError('activeUsers', () =>
    standardInvoice({ ...usage, activeUsers: Number.MAX_SAFE_INTEGER }, 0.2),
  );
  assertFieldError('eurCents', () => convertCents(1.5, 1));
  for (const rate of [0, -1, '1.1', undefined, Number.NaN, Number.MAX_VALUE]) {
    assertFieldError('rate', () => convertCents(100, rate));
  }
});

test('España comprueba los controles de DNI, NIE, NIF personales y entidades', () => {
  for (const valid of [
    '12345678Z',
    '01234567L',
    'X1234567L',
    'Y1234567X',
    'Z1234567R',
    'K1234567L',
    'L1234567L',
    'M1234567L',
    'B12345674',
    'P2807900B',
    'Q2826000H',
    'N1234567D',
    'R1234567D',
    'W1234567D',
    'G12345674',
    'V12345674',
  ]) {
    assert.equal(validateTaxId(valid, 'ES_NIF'), valid);
    const wrongCheck = valid.slice(0, -1) + (/\d$/.test(valid) ? '5' : 'A');
    assertFieldError('taxId', () => validateTaxId(wrongCheck, 'ES_NIF'));
  }
  for (const invalid of [
    'B1234567D',
    'P28079002',
    'N12345674',
    'G1234567D',
    'I12345674',
    'X11234567L',
    '1.2',
    false,
    undefined,
  ]) {
    assertFieldError('taxId', () => validateTaxId(invalid, 'ES_NIF'));
  }
});

test('distingue un NIF personal con letras interiores de un control erróneo o un formato desconocido', () => {
  for (const taxId of ['es k-a234567-l', 'L123A567Z', 'M123456AB']) {
    assert.throws(() => validateTaxId(taxId, 'ES_NIF'), {
      name: 'FieldError',
      field: 'taxId',
      message: /letras intermedias.*verificación censal/i,
    });
  }
  assert.throws(() => validateTaxId('K1234567A', 'ES_NIF'), /Revisa el carácter de control/);
  for (const taxId of ['XA234567L', 'KA2345671', 'K123!567L']) {
    assert.throws(() => validateTaxId(taxId, 'ES_NIF'), /Introduce un DNI, NIE o NIF/);
  }
});

test('la normalización se comparte entre el alta y la búsqueda', () => {
  assert.equal(validateTaxId(' ES b-12.345.67-4 ', 'ES_NIF'), 'B12345674');
  assert.equal(validateTaxId('x0 1234567l', 'ES_NIF'), 'X1234567L');
  assert.equal(normalizeTaxId('422 260 208', 'FR_SIREN'), '422260208');
  assert.equal(normalizeTaxId(null, 'ES_NIF'), '');
  assertFieldError('country', () => validateTaxId('422260208', 'PT'));
});

test('Francia acepta el SIREN de nueve cifras si concuerda el dígito de control', () => {
  assert.equal(validateTaxId('422 260 208', 'FR_SIREN'), '422260208');
  assert.equal(validateTaxId('356000000', 'FR_SIREN'), '356000000');
  for (const invalid of ['422260209', '42226020A', '42226020800015', 'FR05422260208', '']) {
    assertFieldError('taxId', () => validateTaxId(invalid, 'FR_SIREN'));
  }
});

test('un país configurado con identificación alfanumérica usa su validador', () => {
  assert.equal(validateTaxId(' ab-012.35 ', 'ALPHANUMERIC'), 'AB01235');
  for (const invalid of [' .-', 'A/123', undefined]) {
    assertFieldError('taxId', () => validateTaxId(invalid, 'ALPHANUMERIC'));
  }
});
