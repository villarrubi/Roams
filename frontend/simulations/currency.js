import { convertCents } from '../../shared/billing.js';

export const CURRENCIES = ['EUR', 'USD', 'GBP'];
const formats = new Map(
  CURRENCIES.map((code) => [
    code,
    new Intl.NumberFormat('es-ES', { style: 'currency', currency: code }),
  ]),
);
let cached;

export function formatMoney(eurCents, currency, rate) {
  let cents;
  try {
    cents = currency === 'EUR' ? eurCents : convertCents(eurCents, rate);
  } catch (error) {
    if (error.field === 'rate') return `Fuera de rango en ${currency}`;
    throw error;
  }
  const digits = String(cents).padStart(3, '0');
  return formats.get(currency).format(`${digits.slice(0, -2)}.${digits.slice(-2)}`);
}

export async function getRates(signal) {
  if (cached && Date.now() < cached.expiresAt) return cached.rates;
  const response = await fetch('https://open.er-api.com/v6/latest/EUR', {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
  });
  if (!response.ok) throw new Error('Cambio no disponible');
  const data = await response.json();
  if (data.result !== 'success' || data.base_code !== 'EUR') {
    throw new Error('Cambio no disponible');
  }
  const rates = { EUR: 1 };
  for (const code of ['USD', 'GBP']) {
    const rate = data.rates?.[code];
    if (Number.isFinite(rate) && rate > 0) rates[code] = rate;
  }
  const expiresAt = data.time_next_update_unix * 1000;
  if (CURRENCIES.every((code) => rates[code]) && Number.isFinite(expiresAt)) {
    cached = { rates, expiresAt };
  }
  return rates;
}
