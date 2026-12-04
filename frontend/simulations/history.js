import { escapeHtml } from '../ui.js';
import { formatMoney } from './currency.js';

const dateFormat = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short' });
const quantity = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 12 });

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
      const amounts = [
        ['Base', item.baseCents],
        [`Impuesto (${quantity.format(item.taxRate * 100)} %)`, item.taxCents],
        ['Total mensual', item.totalCents],
      ];
      return `<li><div class="history-meta">
      ${recordedAt}
      <span>${quantity.format(item.activeUsers)} usuarios · ${quantity.format(item.storageGb)} GB · ${quantity.format(item.apiCalls)} llamadas</span></div>
      <dl class="history-amounts">${amounts
        .map(
          ([label, cents]) =>
            `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(formatMoney(cents, currency, rate))}</dd></div>`,
        )
        .join('')}</dl></li>`;
    })
    .join('')}</ul>`;
}
