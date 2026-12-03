import { calculateInvoice } from '../../shared/billing.js';
import { request } from '../api.js';
import { clearErrors, displayErrors, escapeHtml, fieldError } from '../ui.js';
import { formatMoney, getRates } from './currency.js';
import { renderHistory } from './history.js';

const fields = ['activeUsers', 'storageGb', 'apiCalls'];
const percent = new Intl.NumberFormat('es-ES', { style: 'percent', maximumFractionDigits: 4 });

export function showSimulator(root, customer, signal, currencies) {
  root.innerHTML = `<form class="sim-grid">
    <section class="panel controls" aria-labelledby="sim-title">
    <h2 id="sim-title">Simulador de consumo</h2>
    <div class="user-control"><label for="activeUsers">Usuarios activos</label>
    <input type="number" id="activeUsers" name="activeUsers" min="0" step="1" value="15" required aria-describedby="activeUsers-error" /></div>
    <input type="range" min="0" max="100" step="1" value="15" aria-label="Ajustar usuarios activos" />
    <div class="range-scale" aria-hidden="true"><span>0</span><span id="range-max">100</span></div>${fieldError('activeUsers')}
    <div class="form-grid usage-grid">
    <label>Almacenamiento (GB)<input type="number" name="storageGb" min="0" step="any" value="0" required aria-describedby="storageGb-error" />${fieldError('storageGb')}</label>
    <label>Llamadas a la API<input type="number" name="apiCalls" min="0" step="1" value="0" required aria-describedby="apiCalls-error" />${fieldError('apiCalls')}</label></div>
    <p class="hint">El almacenamiento y las llamadas se guardan como referencia para este presupuesto.</p></section>
    <section class="estimate" aria-labelledby="estimate-title"><div class="estimate-heading"><h2 id="estimate-title">Presupuesto mensual</h2>
    <select name="currency" aria-label="Divisa de visualización">${currencies
      .map(
        ({ code }) =>
          `<option value="${escapeHtml(code)}" ${code === 'EUR' ? 'selected' : 'disabled'}>${escapeHtml(code)}</option>`,
      )
      .join('')}</select></div>
    <dl class="breakdown"><div><dt>Base mensual</dt><dd><output id="base"></output></dd></div>
    <div><dt>Impuesto (<span data-tax-rate>${percent.format(customer.taxRate)}</span>)</dt><dd><output id="tax"></output></dd></div>
    <div class="total-row"><dt>Total mensual</dt><dd><output id="total" aria-live="polite"></output></dd></div></dl>
    <button class="button save" type="submit">Guardar simulación</button>
    <p class="feedback" data-error="form" role="alert"></p>
    <p class="feedback" data-save-status role="status"></p>
    <div class="fx"><span data-rates-status role="status"></span> <button type="button" class="inline-button" hidden>Reintentar</button>
    <a class="attribution" href="https://www.exchangerate-api.com">Rates By Exchange Rate API</a></div>
    </section></form>
    <section class="panel history" aria-labelledby="history-title"><header class="panel-heading"><h2 id="history-title">Historial de simulaciones</h2></header>
    <div data-history></div></section>`;
  const form = root.querySelector('form');
  const currency = form.elements.currency;
  const users = form.elements.activeUsers;
  const slider = form.querySelector('[type="range"]');
  const save = form.querySelector('[type="submit"]');
  const saveStatus = form.querySelector('[data-save-status]');
  const notice = form.querySelector('[data-error=form]');
  const rateStatus = form.querySelector('[data-rates-status]');
  const retry = form.querySelector('.inline-button');
  const history = root.querySelector('[data-history]');
  let rates = { EUR: 1 };

  function displayHistory() {
    renderHistory(
      history,
      customer.simulations,
      currencies[currency.selectedIndex],
      rates[currency.value],
    );
  }
  function usage() {
    return Object.fromEntries(fields.map((field) => [field, form.elements[field].valueAsNumber]));
  }
  function renderEstimate() {
    let amounts;
    try {
      amounts = calculateInvoice(usage(), customer.taxRate, customer.pricingTiers);
    } catch (error) {
      const field = form.elements.namedItem(error.field);
      if (field && field.value !== '') {
        form.querySelector(`[data-error="${CSS.escape(error.field)}"]`).textContent = error.message;
        field.setAttribute('aria-invalid', 'true');
      }
    }
    for (const id of ['base', 'tax', 'total']) {
      form.querySelector(`#${id}`).value = amounts
        ? formatMoney(
            amounts[`${id}Cents`],
            currencies[currency.selectedIndex],
            rates[currency.value],
          )
        : '—';
    }
  }
  function renderPrices() {
    renderEstimate();
    displayHistory();
  }
  async function refreshPricing() {
    try {
      const updated = await request(`/customers/${customer.id}`, { signal });
      if (signal.aborted) return;
      customer.pricingTiers = updated.pricingTiers;
      customer.taxRate = updated.taxRate;
      customer.simulations = updated.simulations;
      form.querySelector('[data-tax-rate]').textContent = percent.format(customer.taxRate);
      renderPrices();
      notice.textContent =
        'El precio ha cambiado. Revisa el presupuesto actualizado y vuelve a guardarlo si estás de acuerdo.';
    } catch (error) {
      if (!signal.aborted)
        notice.textContent = `El precio ha cambiado y no se ha guardado la simulación. ${error.message} Vuelve a intentarlo.`;
    }
  }
  async function loadRates() {
    retry.hidden = true;
    rateStatus.textContent = 'Cargando tipos de cambio…';
    try {
      rates = await getRates(currencies, signal);
    } catch {
      rates = { EUR: 1 };
    }
    if (signal.aborted) return;
    for (const option of currency.options) option.disabled = !rates[option.value];
    if (!rates[currency.value]) currency.value = 'EUR';
    const missing = currencies.map(({ code }) => code).filter((code) => !rates[code]);
    rateStatus.textContent = missing.length
      ? `Cambio no disponible para ${missing.join(' y ')}.`
      : '';
    retry.hidden = missing.length === 0;
    renderPrices();
  }
  retry.addEventListener('click', loadRates);
  currency.addEventListener('change', renderPrices);
  slider.addEventListener('input', () => {
    users.value = slider.value;
  });
  form.addEventListener('input', (event) => {
    if (event.target === currency) return;
    clearErrors(form);
    saveStatus.textContent = '';
    if (
      event.target === users &&
      Number.isSafeInteger(users.valueAsNumber) &&
      users.valueAsNumber >= 0
    ) {
      slider.max = String(Math.max(100, users.valueAsNumber));
      slider.value = users.value;
      form.querySelector('#range-max').textContent = slider.max;
    }
    renderEstimate();
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    save.textContent = 'Guardando…';
    clearErrors(form);
    saveStatus.textContent = '';
    try {
      const values = usage();
      const { baseCents } = calculateInvoice(values, customer.taxRate, customer.pricingTiers);
      const expectedQuote = { baseCents, taxRate: customer.taxRate };
      const saved = await request('/simulations', {
        body: { customerId: customer.id, ...values, expectedQuote },
      });
      if (signal.aborted) return;
      customer.simulations.unshift(saved);
      displayHistory();
      saveStatus.textContent = 'Simulación guardada.';
    } catch (error) {
      if (signal.aborted) return;
      if (error.status === 409 && error.errors.some(({ field }) => field === 'pricing')) {
        await refreshPricing();
      } else {
        displayErrors(form, error);
      }
    } finally {
      save.disabled = false;
      save.textContent = 'Guardar simulación';
    }
  });
  renderPrices();
  loadRates();
}
