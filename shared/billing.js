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

function roundedProduct(cents, rate, decimalShift = 0) {
  // La representación decimal evita que un empate entre céntimos dependa del redondeo binario.
  const [mantissa, exponent = '0'] = rate.toString().toLowerCase().split('e');
  const [whole, fraction = ''] = mantissa.split('.');
  const numerator = BigInt(cents) * BigInt(whole + fraction);
  const scale = fraction.length - Number(exponent) - decimalShift;
  if (scale <= 0) return Number(numerator * 10n ** BigInt(-scale));

  const denominator = 10n ** BigInt(scale);
  return Number((numerator + denominator / 2n) / denominator);
}

function tieredBaseCents(activeUsers, tiers) {
  if (!Array.isArray(tiers) || tiers[0]?.fromUser !== 1) {
    throw new FieldError('pricing', 'La tarifa debe empezar en el primer usuario.');
  }
  let baseCents = 0;
  let previousStart = 0;
  for (const [index, tier] of tiers.entries()) {
    const { fromUser, unitCents } = tier ?? {};
    if (
      !Number.isSafeInteger(fromUser) ||
      fromUser <= previousStart ||
      !Number.isSafeInteger(unitCents) ||
      unitCents < 0
    ) {
      throw new FieldError('pricing', 'Revisa los límites y los precios de los tramos.');
    }
    const nextStart = tiers[index + 1]?.fromUser ?? Infinity;
    const lastUser = Math.min(activeUsers, nextStart - 1);
    const usersInTier = Math.max(lastUser - fromUser + 1, 0);
    baseCents += usersInTier * unitCents;
    previousStart = fromUser;
  }
  return requireSafeAmount(baseCents, 'activeUsers');
}

export function calculateInvoice(usage, taxRate, tiers) {
  const { activeUsers, storageGb, apiCalls } = usage ?? {};
  requireCount(activeUsers, 'activeUsers');
  requireCount(apiCalls, 'apiCalls');
  if (!Number.isFinite(storageGb) || storageGb < 0) {
    throw new FieldError('storageGb', 'Introduce una cantidad no negativa de GB.');
  }
  if (!Number.isFinite(taxRate) || taxRate < 0) {
    throw new FieldError('taxRate', 'Introduce un tipo impositivo finito mayor o igual que cero.');
  }

  const baseCents = tieredBaseCents(activeUsers, tiers);
  const taxCents = roundedProduct(baseCents, taxRate);
  const totalCents = requireSafeAmount(baseCents + taxCents, 'activeUsers');
  return { baseCents, taxCents, totalCents };
}

export function convertCents(eurCents, rate, minorUnits = 2) {
  requireCount(eurCents, 'eurCents');
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new FieldError('rate', 'La cotización debe ser un número finito mayor que cero.');
  }
  if (!Number.isInteger(minorUnits) || minorUnits < 0 || minorUnits > 4) {
    throw new FieldError('currency', 'Revisa los decimales configurados para la moneda.');
  }
  return requireSafeAmount(roundedProduct(eurCents, rate, minorUnits - 2), 'rate');
}

export function convertInvoice(invoice, { code, minorUnits, unitsPerEuro }) {
  return {
    code,
    minorUnits,
    unitsPerEuro,
    baseMinor: convertCents(invoice.baseCents, unitsPerEuro, minorUnits),
    taxMinor: convertCents(invoice.taxCents, unitsPerEuro, minorUnits),
    totalMinor: convertCents(invoice.totalCents, unitsPerEuro, minorUnits),
  };
}
