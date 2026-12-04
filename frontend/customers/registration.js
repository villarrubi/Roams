import { request } from '../api.js';
import { catalogLookup, customerLimits, readCustomer } from '../../shared/customer-validation.js';
import { back, clearErrors, displayErrors, escapeHtml, fieldError } from '../ui.js';
import { bindCensusField, censusField } from './census-field.js';

export function showRegistration(root, signal, { countries, plans }) {
  document.title = 'Nueva empresa · Roams';
  if (!countries.length || !plans.length) {
    const missing = [!countries.length && 'un país', !plans.length && 'un plan']
      .filter(Boolean)
      .join(' y ');
    root.innerHTML = `${back}<section class="panel empty"><h1>Alta no disponible</h1>
      <p role="status">Falta configurar ${missing} para poder registrar empresas.</p></section>`;
    return;
  }
  root.innerHTML = `${back}
    <div class="page-heading"><div><h1>Nueva empresa</h1><p>Registra sus datos para preparar y guardar presupuestos.</p></div></div>
    <section class="panel registration"><form>
    <div class="panel-heading"><h2>Datos de la empresa</h2></div>
    <div class="form-grid">
      <label class="wide">Razón social<input name="companyName" autocomplete="organization" required aria-describedby="companyName-error" />${fieldError('companyName')}</label>
      <label>País<select name="country" required aria-describedby="country-error">
      ${countries.map(({ code, name }) => `<option value="${escapeHtml(code)}">${escapeHtml(name)}</option>`).join('')}</select>${fieldError('country')}</label>
      <label>Identificador fiscal<input name="taxId" required spellcheck="false" aria-describedby="taxId-hint taxId-error" />
      <span class="hint" id="taxId-hint"></span>${fieldError('taxId')}</label>
      ${censusField}
      <label>Correo de contacto<input name="email" type="email" autocomplete="email" required aria-describedby="email-error" />${fieldError('email')}</label>
      <label>Plan<select name="plan" required aria-describedby="plan-error">
      ${plans.map(({ name }) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('')}</select>${fieldError('plan')}</label>
    </div>
    <p class="error" data-error="form" role="alert"></p>
    <div class="form-actions"><a class="button secondary" href="#/clientes">Cancelar</a>
    <button class="button primary" type="submit">Registrar empresa</button></div>
    </form></section>`;
  const form = root.querySelector('form');
  bindCensusField(form);
  for (const name of ['companyName', 'taxId', 'email'])
    form.elements[name].maxLength = customerLimits[name];
  const button = form.querySelector('button');
  function showHint() {
    const country = countries.find(({ code }) => code === form.elements.country.value);
    root.querySelector('#taxId-hint').textContent = country?.taxIdHint ?? '';
  }
  form.elements.country.addEventListener('change', showHint);
  showHint();
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    clearErrors(form);
    button.disabled = true;
    button.textContent = 'Registrando…';
    try {
      const body = Object.fromEntries(new FormData(form));
      readCustomer(body, catalogLookup({ countries, plans }));
      const customer = await request('/customers', { body });
      if (!signal.aborted) location.hash = `/clientes/${encodeURIComponent(customer.id)}`;
    } catch (error) {
      if (!signal.aborted) displayErrors(form, error);
    } finally {
      button.disabled = false;
      button.textContent = 'Registrar empresa';
    }
  });
}
