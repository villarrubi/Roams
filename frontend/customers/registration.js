import { COUNTRIES, PLANS } from '../../shared/catalog.js';
import { request } from '../api.js';
import { back, clearErrors, displayErrors, escapeHtml, fieldError } from '../ui.js';

export function showRegistration(root, signal) {
  document.title = 'Nueva empresa · SaaS-O-Matic';
  root.innerHTML = `${back}
    <div class="page-heading"><div><h1>Nueva empresa</h1><p>Registra sus datos para preparar y guardar presupuestos.</p></div></div>
    <section class="panel registration"><form>
    <div class="panel-heading"><h2>Datos de la empresa</h2></div>
    <div class="form-grid">
      <label class="wide">Razón social<input name="companyName" autocomplete="organization" required aria-describedby="companyName-error" />${fieldError('companyName')}</label>
      <label>País<select name="country" required aria-describedby="country-error">
      ${COUNTRIES.map(({ code, name }) => `<option value="${escapeHtml(code)}">${escapeHtml(name)}</option>`).join('')}</select>${fieldError('country')}</label>
      <label>Identificador fiscal<input name="taxId" required spellcheck="false" aria-describedby="taxId-hint taxId-error" />
      <span class="hint" id="taxId-hint"></span>${fieldError('taxId')}</label>
      <label>Correo de contacto<input name="email" type="email" autocomplete="email" required aria-describedby="email-error" />${fieldError('email')}</label>
      <label>Plan<select name="plan" required aria-describedby="plan-error">
      ${PLANS.map((name) => `<option>${escapeHtml(name)}</option>`).join('')}</select>${fieldError('plan')}</label>
    </div>
    <p class="error" data-error="form" role="alert"></p>
    <div class="form-actions"><a class="button secondary" href="#/clientes">Cancelar</a>
    <button class="button primary" type="submit">Registrar empresa</button></div>
    </form></section>`;
  const form = root.querySelector('form');
  const button = form.querySelector('button');
  function showHint() {
    root.querySelector('#taxId-hint').textContent =
      form.elements.country.value === 'ES'
        ? 'DNI, NIE o NIF español.'
        : 'SIREN francés de nueve cifras.';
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
      const customer = await request('/customers', {
        body: Object.fromEntries(new FormData(form)),
      });
      if (!signal.aborted) location.hash = `/clientes/${encodeURIComponent(customer.id)}`;
    } catch (error) {
      if (!signal.aborted) displayErrors(form, error);
    } finally {
      button.disabled = false;
      button.textContent = 'Registrar empresa';
    }
  });
}
