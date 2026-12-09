import { convertCents } from '../../shared/billing.js';

const formats = new WeakMap();
let cached;

export function formatMoney(eurCents, currency, rate) {
  const { code, minorUnits } = currency;
  let amount;
  try {
    amount = code === 'EUR' ? eurCents : convertCents(eurCents, rate, minorUnits);
  } catch (error) {
    if (error.field === 'rate') return `Fuera de rango en ${code}`;
    throw error;
  }
  return formatMinorAmount(amount, currency);
}

export function formatMinorAmount(amount, currency) {
  const { code, minorUnits } = currency;
  if (!formats.has(currency)) {
    formats.set(
      currency,
      new Intl.NumberFormat('es-ES', {
        style: 'currency',
        currency: code,
        minimumFractionDigits: minorUnits,
        maximumFractionDigits: minorUnits,
      }),
    );
  }
  const digits = String(amount).padStart(minorUnits + 1, '0');
  const decimal = minorUnits
    ? `${digits.slice(0, -minorUnits)}.${digits.slice(-minorUnits)}`
    : digits;
  return formats.get(currency).format(decimal);
}

async function providerRates(foreign, signal) {
  if (!foreign.length) return { EUR: 1 };
  if (cached && Date.now() < cached.expiresAt && foreign.every(({ code }) => cached.rates[code]))
    return cached.rates;
  const response = await fetch('https://open.er-api.com/v6/latest/EUR', {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
  });
  if (!response.ok) throw new Error('Cambio no disponible');
  const data = await response.json();
  if (data.result !== 'success' || data.base_code !== 'EUR') {
    throw new Error('Cambio no disponible');
  }
  const rates = { EUR: 1 };
  for (const { code } of foreign) {
    const rate = data.rates?.[code];
    if (Number.isFinite(rate) && rate > 0) rates[code] = rate;
  }
  const expiresAt = data.time_next_update_unix * 1000;
  if (foreign.every(({ code }) => rates[code]) && Number.isFinite(expiresAt)) {
    cached = { rates, expiresAt };
  }
  return rates;
}

export async function getRates(currencies, signal) {
  const foreign = currencies.filter(({ code }) => code !== 'EUR');
  const automatic = foreign.filter((currency) => currency.manualRate == null);
  const rates = { EUR: 1 };
  try {
    const quotes = await providerRates(automatic, signal);
    for (const { code } of automatic) if (quotes[code]) rates[code] = quotes[code];
  } catch (error) {
    if (signal.aborted) throw error;
  }
  for (const { code, manualRate } of foreign) if (manualRate != null) rates[code] = manualRate;
  return rates;
}
