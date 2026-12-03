import { request } from '../api.js';
import { back, countryName, escapeHtml, showPageError } from '../ui.js';
import { showSimulator } from '../simulations/simulator.js';

export async function showCustomer(root, id, signal) {
  document.title = 'Ficha de empresa · SaaS-O-Matic';
  root.innerHTML = `${back}<div class="panel empty"><p role="status">Cargando la ficha de empresa…</p></div>`;
  let customer;
  try {
    customer = await request(`/customers/${id}`, { signal });
  } catch (error) {
    if (!signal.aborted) {
      showPageError(root, 'No se pudo abrir la ficha', error.message, () =>
        showCustomer(root, id, signal),
      );
    }
    return;
  }
  if (signal.aborted) return;
  document.title = `${customer.companyName} · SaaS-O-Matic`;
  root.innerHTML = `${back}
    <header class="page-heading"><div><div class="heading-line"><h1>${escapeHtml(customer.companyName)}</h1>
    <span class="plan">${escapeHtml(customer.plan)}</span></div></div></header>
    <section class="panel company-info" aria-label="Datos de la empresa"><dl>
    <div><dt>Identificador fiscal</dt><dd>${escapeHtml(customer.taxId)}</dd></div>
    <div><dt>País</dt><dd>${escapeHtml(countryName(customer.country))}</dd></div>
    <div><dt>Correo de contacto</dt><dd>${escapeHtml(customer.email)}</dd></div></dl></section>
    <div class="simulator"></div>`;
  showSimulator(root.querySelector('.simulator'), customer, signal);
}
