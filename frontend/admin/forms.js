import { readAdminValues, taxSchemes } from '../../shared/admin-validation.js';
import { censusField } from '../customers/census-field.js';
import { customerLimits } from '../../shared/customer-validation.js';
import { FieldError } from '../../shared/errors.js';
import { escapeHtml, fieldError } from '../ui.js';

export const sections = {
  customers: ['Empresas', 'empresa'],
  tariffs: ['Tarifas', 'tarifa'],
  plans: ['Planes', 'plan'],
  countries: ['Países', 'país'],
  currencies: ['Monedas', 'moneda'],
};

function input(name, label, value = '', attributes = 'required maxlength="160"') {
  return `<label><span id="${name}-label">${label}</span><input name="${name}" value="${escapeHtml(value ?? '')}" ${attributes} aria-labelledby="${name}-label" aria-describedby="${name}-error">${fieldError(name)}</label>`;
}

function select(name, label, options, value) {
  return `<label><span id="${name}-label">${label}</span><select name="${name}" required aria-labelledby="${name}-label" aria-describedby="${name}-error">
    ${options.map(([key, text]) => `<option value="${escapeHtml(key)}" ${String(key) === String(value) ? 'selected' : ''}>${escapeHtml(text)}</option>`).join('')}
    </select>${fieldError(name)}</label>`;
}

const numberAttrs = 'type="number" required min="0"';
function eurosFromCents(cents) {
  const digits = String(cents).padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}
function tierRow(tier, i) {
  return `<div class="tier-row">
    ${input(`tiers.${i}.fromUser`, 'Desde el usuario', tier.fromUser, `type="number" min="1" step="1" required ${i === 0 ? 'readonly' : ''}`)}
    ${input(`tiers.${i}.unitCents`, 'Precio por usuario (€)', tier.euros, `${numberAttrs} step="0.01"`)}
    ${i ? '<button type="button" class="button secondary" data-remove>Quitar tramo</button>' : ''}
  </div>`;
}

export function editFields(resource, item, data) {
  if (resource === 'customers')
    return [
      input(
        'companyName',
        'Razón social',
        item.companyName,
        `required maxlength="${customerLimits.companyName}"`,
      ),
      input(
        'email',
        'Correo de contacto',
        item.email,
        `type="email" required maxlength="${customerLimits.email}"`,
      ),
      select(
        'country',
        'País',
        data.countries.map((c) => [c.code, c.name]),
        item.country,
      ),
      input(
        'taxId',
        'Identificador fiscal',
        item.taxId,
        `required maxlength="${customerLimits.taxId}"`,
      ),
      censusField,
      select(
        'plan',
        'Plan',
        data.plans.map((p) => [p.name, p.name]),
        item.plan,
      ),
    ].join('');
  const name = input('name', 'Nombre', item.name);
  if (resource === 'plans')
    return (
      name +
      select(
        'tariffId',
        'Tarifa',
        data.tariffs.map((t) => [t.id, t.name]),
        item.tariffId,
      )
    );
  if (resource === 'tariffs')
    return (
      name +
      `<fieldset class="wide tiers-editor"><legend>Tramos mensuales</legend>
    <div data-tiers>${(item.tiers ?? [{ fromUser: 1, unitCents: 0 }]).map((t, i) => tierRow({ fromUser: t.fromUser, euros: eurosFromCents(t.unitCents) }, i)).join('')}</div>
    <button class="button secondary" type="button" data-add-tier>Añadir tramo</button>${fieldError('tiers')}</fieldset>`
    );
  const length = resource === 'countries' ? 2 : 3;
  const identifier = input(
    'code',
    resource === 'countries' ? 'Código de país' : 'Código de moneda',
    item.code,
    `required minlength="${length}" maxlength="${length}" pattern="[A-Za-z]{${length}}" ${item.code ? 'readonly' : ''}`,
  );
  if (resource === 'countries')
    return (
      identifier +
      name +
      select(
        'currencyCode',
        'Moneda principal',
        data.currencies.map((c) => [c.code, `${c.name} (${c.code})`]),
        item.currencyCode,
      ) +
      input(
        'taxRate',
        'Impuesto (%)',
        item.taxRate == null ? '' : Number((item.taxRate * 100).toPrecision(15)),
        `${numberAttrs} step="any"`,
      ) +
      select(
        'taxIdScheme',
        'Validación fiscal',
        Object.entries(taxSchemes),
        item.taxIdScheme ?? 'ALPHANUMERIC',
      )
    );
  return (
    identifier +
    name +
    input('minorUnits', 'Decimales', item.minorUnits ?? 2, `${numberAttrs} step="1" max="4"`) +
    input(
      'manualRate',
      'Cambio manual (unidades por euro)',
      item.manualRate,
      'type="number" min="0" step="any"',
    ) +
    '<p class="hint wide">Deja el cambio vacío para usar la cotización del proveedor. El euro es la moneda base.</p>'
  );
}

export function bindTierEditor(form) {
  const list = form.querySelector('[data-tiers]');
  if (!list) return;
  function rows() {
    return [...list.children].map((row) => {
      const [start, price] = row.querySelectorAll('input');
      return { fromUser: start.value, euros: price.value };
    });
  }
  form.querySelector('[data-add-tier]').onclick = () => {
    const current = rows();
    const start = Number(current.at(-1)?.fromUser) + 1;
    list.insertAdjacentHTML('beforeend', tierRow({ fromUser: start, euros: '' }, current.length));
    list.lastElementChild.querySelector('input').focus();
  };
  list.onclick = (event) => {
    const button = event.target.closest('[data-remove]');
    if (!button) return;
    button.parentElement.remove();
    list.innerHTML = rows().map(tierRow).join('');
  };
}

export function formValues(form, resource, data) {
  const values = Object.fromEntries(new FormData(form));
  if (resource === 'tariffs') {
    values.tiers = [...form.querySelectorAll('.tier-row')].map((row, i) => {
      const [start, price] = row.querySelectorAll('input');
      const match = /^(\d*)(?:\.(\d{0,2}))?$/.exec(price.value);
      if (!match || !price.value)
        throw new FieldError(
          `tiers.${i}.unitCents`,
          'Introduce euros con un máximo de dos decimales.',
        );
      const cents = Number(match[1] + (match[2] ?? '').padEnd(2, '0'));
      delete values[`tiers.${i}.fromUser`];
      delete values[`tiers.${i}.unitCents`];
      return { fromUser: start.valueAsNumber, unitCents: cents };
    });
  }
  if (resource === 'countries') values.taxRate = form.elements.taxRate.valueAsNumber / 100;
  if (resource === 'currencies') {
    values.minorUnits = form.elements.minorUnits.valueAsNumber;
    values.manualRate = values.manualRate === '' ? null : form.elements.manualRate.valueAsNumber;
  }
  if (resource === 'plans') values.tariffId = Number(values.tariffId);
  readAdminValues(resource, values, data);
  return values;
}
