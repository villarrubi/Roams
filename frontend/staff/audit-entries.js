import { roleNames } from '../../shared/staff-policy.js';
import { taxSchemes } from '../../shared/admin-validation.js';
import { escapeHtml } from '../ui.js';

const day = new Intl.DateTimeFormat('es-ES', { dateStyle: 'long' });
const time = new Intl.DateTimeFormat('es-ES', { timeStyle: 'short' });
const fullDate = new Intl.DateTimeFormat('es-ES', { dateStyle: 'long', timeStyle: 'medium' });
const euro = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
const percent = new Intl.NumberFormat('es-ES', { style: 'percent', maximumFractionDigits: 4 });
const fieldLabels = {
  roles: 'Roles',
  tiers: 'Tramos',
  taxRate: 'Impuesto',
  currencyCode: 'Moneda',
  taxIdScheme: 'Validación fiscal',
  minorUnits: 'Decimales',
  manualRate: 'Cambio por euro',
  tariffId: 'Tarifa',
};
function fieldValue(key, value) {
  if (value === undefined) return '—';
  if (value === null) return key === 'manualRate' ? 'Automático' : 'Sin valor';
  if (key === 'taxIdScheme') return taxSchemes[value] ?? value;
  if (key === 'roles' && Array.isArray(value))
    return value.map((role) => roleNames[role] ?? role).join(', ');
  if (key === 'tiers' && Array.isArray(value))
    return value
      .map((t) => `Desde ${t.fromUser}: ${euro.format(t.unitCents / 100)} por usuario`)
      .join('\n');
  if (key === 'taxRate' && typeof value === 'number') return percent.format(value);
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}
function changeTable({ previous, current }) {
  const keys = new Set([...Object.keys(previous ?? {}), ...Object.keys(current ?? {})]);
  const rows = [...keys].filter(
    (key) => JSON.stringify(previous?.[key]) !== JSON.stringify(current?.[key]),
  );
  if (!rows.length) return '';
  return `<table class="audit-changes" aria-label="Valores modificados"><thead><tr><th>Campo</th><th>Antes</th><th>Después</th></tr></thead>
  <tbody>${rows.map((key) => `<tr><th scope="row">${escapeHtml(fieldLabels[key] ?? key)}</th><td>${escapeHtml(fieldValue(key, previous?.[key]))}</td><td>${escapeHtml(fieldValue(key, current?.[key]))}</td></tr>`).join('')}</tbody></table>`;
}
function eventRow(event, date) {
  const denied = event.outcome === 'rechazado';
  const recordedRoles = event.roles ?? (event.role ? [event.role] : []);
  const fields = [
    ['Evento', `#${event.seq}`],
    ['Identificador del actor', event.actor],
    ['Fecha y hora', date ? fullDate.format(date) : 'Fecha no disponible'],
    ['Resultado', denied ? 'Rechazado' : event.outcome === 'ok' ? 'Correcto' : event.outcome],
    [
      'Roles del actor',
      recordedRoles.map((r) => (r === 'system' ? 'Sistema' : (roleNames[r] ?? r))).join(', '),
    ],
    ['Código HTTP', event.status],
    ['Petición', event.requestId],
    [
      'Confirmación',
      event.signed
        ? 'Firma histórica con llave'
        : event.confirmation?.method === 'password'
          ? 'Contraseña'
          : event.confirmation?.method === 'password+webauthn'
            ? 'Contraseña y llave de acceso'
            : event.confirmation?.method,
    ],
    ['Huella SHA-256', event.digest],
  ];
  return `<li><details class="audit-event" name="audit-event">
    <summary>${date ? `<time datetime="${escapeHtml(event.at)}">${escapeHtml(time.format(date))}</time>` : '<span>Sin hora</span>'}
      <span class="audit-action"><strong>${escapeHtml(event.title)}</strong>${event.target != null ? `<span class="audit-target">${escapeHtml(event.target)}</span>` : ''}${denied ? '<span class="audit-denied">Rechazado</span>' : ''}</span>
      <span class="audit-actor">Autor · ${escapeHtml(event.actorLabel)}</span></summary>
    <div class="audit-expanded">${changeTable(event)}
      <dl>${fields
        .filter(([, value]) => value != null && value !== '')
        .map(([name, value]) => `<div><dt>${name}</dt><dd>${escapeHtml(value)}</dd></div>`)
        .join('')}</dl>
    </div></details></li>`;
}
export function eventGroups(events) {
  const groups = new Map();
  for (const event of events) {
    const timestamp = Date.parse(event.at);
    const date = Number.isFinite(timestamp) ? new Date(timestamp) : null;
    const heading = date ? day.format(date) : 'Fecha no disponible';
    if (!groups.has(heading)) groups.set(heading, []);
    groups.get(heading).push(eventRow(event, date));
  }
  return [...groups]
    .map(
      ([heading, rows]) =>
        `<section class="audit-day"><h3>${escapeHtml(heading)}</h3><ul>${rows.join('')}</ul></section>`,
    )
    .join('');
}
