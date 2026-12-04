import { userMessage } from '../errors.js';
import { request } from '../api.js';
import { back, escapeHtml, showPageError } from '../ui.js';
import { showSimulator } from '../simulations/simulator.js';

export async function showCustomer(root, id, signal, retry) {
  document.title = 'Ficha de empresa · Roams';
  root.innerHTML = `${back}<div class="panel empty"><p role="status">Cargando la ficha de empresa…</p></div>`;
  let customer;
  let catalog;
  try {
    [customer, catalog] = await Promise.all([
      request(`/customers/${id}?page=1`, { signal }),
      request('/catalog', { signal }),
    ]);
  } catch (error) {
    if (!signal.aborted) {
      showPageError(root, 'No se pudo abrir la ficha', userMessage(error), retry);
    }
    return;
  }
  if (signal.aborted) return;
  const country = catalog.countries.find(({ code }) => code === customer.country);
  const primaryCurrency = catalog.currencies.find(({ code }) => code === country?.currencyCode);
  document.title = `${customer.companyName} · Roams`;
  root.innerHTML = `${back}
    <header class="page-heading"><div><div class="heading-line"><h1>${escapeHtml(customer.companyName)}</h1>
    <span class="plan">${escapeHtml(customer.plan)}</span></div></div></header>
    <section class="panel company-info" aria-label="Datos de la empresa"><dl>
    <div><dt>Identificador fiscal</dt><dd>${escapeHtml(customer.taxId)}</dd></div>
    <div><dt>País</dt><dd>${escapeHtml(country?.name ?? customer.country)}</dd></div>
    <div><dt>Moneda principal</dt><dd>${primaryCurrency ? `${escapeHtml(primaryCurrency.name)} (${escapeHtml(primaryCurrency.code)})` : 'Sin datos'}</dd></div>
    <div><dt>Correo de contacto</dt><dd>${escapeHtml(customer.email)}</dd></div></dl></section>
    <div class="simulator"></div>`;
  showSimulator(root.querySelector('.simulator'), customer, signal, catalog.currencies);
}
