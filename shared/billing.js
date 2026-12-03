import { FieldError } from './errors.js';

function requireCount(value, field) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new FieldError(
      field,
      'Introduce un entero no negativo que se pueda representar con precisión.',
    );
  }
}

function requireSafeAmount(cents, field) {
  if (!Number.isSafeInteger(cents)) {
    throw new FieldError(field, 'El importe supera la precisión admitida en céntimos.');
  }
  return cents;
}

function roundedProduct(cents, rate) {
  // La representación decimal evita que un empate entre céntimos dependa del redondeo binario.
  const [mantissa, exponent = '0'] = rate.toString().toLowerCase().split('e');
  const [whole, fraction = ''] = mantissa.split('.');
  const numerator = BigInt(cents) * BigInt(whole + fraction);
  const scale = fraction.length - Number(exponent);
  if (scale <= 0) return Number(numerator * 10n ** BigInt(-scale));

  const denominator = 10n ** BigInt(scale);
  return Number((numerator + denominator / 2n) / denominator);
}

export function calculateInvoice(usage, taxRate) {
  const { activeUsers, storageGb, apiCalls } = usage ?? {};
  requireCount(activeUsers, 'activeUsers');
  requireCount(apiCalls, 'apiCalls');
  if (!Number.isFinite(storageGb) || storageGb < 0) {
    throw new FieldError('storageGb', 'Introduce una cantidad no negativa de GB.');
  }
  if (!Number.isFinite(taxRate) || taxRate < 0) {
    throw new FieldError('taxRate', 'Introduce un tipo impositivo finito mayor o igual que cero.');
  }

  const firstTierCents = Math.min(activeUsers, 10) * 1000;
  const secondTierCents = Math.min(Math.max(activeUsers - 10, 0), 40) * 800;
  const thirdTierCents = Math.max(activeUsers - 50, 0) * 500;
  const baseCents = requireSafeAmount(
    firstTierCents + secondTierCents + thirdTierCents,
    'activeUsers',
  );
  const taxCents = roundedProduct(baseCents, taxRate);
  const totalCents = requireSafeAmount(baseCents + taxCents, 'activeUsers');
  return { baseCents, taxCents, totalCents };
}

export function convertCents(eurCents, rate) {
  requireCount(eurCents, 'eurCents');
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new FieldError('rate', 'La cotización debe ser un número finito mayor que cero.');
  }
  return requireSafeAmount(roundedProduct(eurCents, rate), 'rate');
}
