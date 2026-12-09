import { escapeHtml } from '../ui.js';
import { formatMinorAmount, formatMoney } from './currency.js';

const dateFormat = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short' });
const quantity = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 12 });
const eur = { code: 'EUR', minorUnits: 2 };
const exchangeRate = new Intl.NumberFormat('es-ES', { maximumSignificantDigits: 17 });

export function renderHistory(root, simulations, currency, rate) {
  if (!simulations.length) {
    root.innerHTML =
      '<div class="empty history-empty"><h3>Aún no hay simulaciones guardadas</h3><p>Guarda un presupuesto para consultarlo en esta ficha.</p></div>';
    return;
  }
  root.innerHTML = `<ul class="history-list">${simulations
    .map((item) => {
      const date = typeof item.createdAt === 'string' ? Date.parse(item.createdAt) : NaN;
      const recordedAt = Number.isFinite(date)
        ? `<time datetime="${escapeHtml(item.createdAt)}">${dateFormat.format(date)}</time>`
        : '<span>Fecha no disponible</span>';
      const quote = item.quote;
      const originalCurrency = quote ?? eur;
      const amounts = [
        ['Base', 'base'],
        [`Impuesto (${quantity.format(item.taxRate * 100)} %)`, 'tax'],
        ['Total mensual', 'total'],
      ];
      const breakdown = (format) =>
        `<dl class="history-amounts">${amounts
          .map(
            ([label, key]) =>
              `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(format(key))}</dd></div>`,
          )
          .join('')}</dl>`;
      const showEquivalent =
        currency.code !== originalCurrency.code ||
        (quote && (rate !== quote.unitsPerEuro || currency.minorUnits !== quote.minorUnits));
      return `<li><div class="history-meta">
      ${recordedAt}
      <span>${quantity.format(item.activeUsers)} usuarios · ${quantity.format(item.storageGb)} GB · ${quantity.format(item.apiCalls)} llamadas</span>
      <strong>Presupuesto guardado en ${escapeHtml(originalCurrency.code)}</strong>
      ${quote ? `<span>Cambio aplicado: 1 EUR = ${exchangeRate.format(quote.unitsPerEuro)} ${escapeHtml(quote.code)}</span>` : ''}</div>
      <div>${breakdown((key) => formatMinorAmount(quote ? quote[`${key}Minor`] : item[`${key}Cents`], originalCurrency))}
      ${
        showEquivalent
          ? `<details><summary>Equivalente actual del total: ${escapeHtml(formatMoney(item.totalCents, currency, rate))}</summary>
      ${breakdown((key) => formatMoney(item[`${key}Cents`], currency, rate))}</details>`
          : ''
      }</div></li>`;
    })
    .join('')}</ul>`;
}
