import { escapeHtml } from '../ui.js';
import { formatMoney } from './currency.js';

function rangeLabel(first, next) {
  if (!next) return `Desde el usuario ${first}`;
  if (next === first + 1) return `Usuario ${first}`;
  return `Usuarios ${first}–${next - 1}`;
}

export function renderTariffs({ plans, tariffs, currencies }) {
  const euro = currencies.find(({ code }) => code === 'EUR');
  const sections = [];
  for (const tariff of tariffs) {
    const assigned = plans.filter((plan) => plan.tariffId === tariff.id);
    if (!assigned.length) continue;
    const tiers = tariff.tiers.map(({ fromUser, unitCents }, index) => {
      const label = rangeLabel(fromUser, tariff.tiers[index + 1]?.fromUser);
      return `<div><dt>${label}</dt><dd>${formatMoney(unitCents, euro, 1)} <small>/ usuario</small></dd></div>`;
    });
    sections.push(`<section class="tariff"><h3>${escapeHtml(tariff.name)}</h3>
      <p>${assigned.map(({ name }) => escapeHtml(name)).join(' · ')}</p>
      <dl class="tiers">${tiers.join('')}</dl></section>`);
  }
  return sections.join('') || '<p>Todavía no hay planes con tarifas disponibles.</p>';
}
