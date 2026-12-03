import { request } from '../api.js';
import { renderTariffs } from '../simulations/tariffs.js';
import { escapeHtml } from '../ui.js';

let query = '';

function customerRow(customer, countries) {
  const country = countries.find(({ code }) => code === customer.country);
  const initials = customer.companyName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('');
  return `<li class="customer-row">
    <span class="avatar" aria-hidden="true">${escapeHtml(initials)}</span>
    <div><a class="company-link" href="#/clientes/${encodeURIComponent(customer.id)}">${escapeHtml(customer.companyName)}</a>
    <div class="metadata">${escapeHtml(customer.taxId)} <span aria-hidden="true">·</span> ${escapeHtml(country?.name ?? customer.country)}</div></div>
    <span class="plan">${escapeHtml(customer.plan)}</span></li>`;
}

export function showDirectory(root, signal, catalog) {
  document.title = 'Clientes · SaaS-O-Matic';
  root.innerHTML = `<div class="page-heading"><div><h1>Cartera de clientes</h1>
    <p>Encuentra una empresa para preparar su presupuesto.</p></div>
    <a class="button primary new" href="#/clientes/nuevo"><span aria-hidden="true">+</span> Nueva empresa</a></div>
    <div class="dashboard-grid"><section class="panel directory" aria-labelledby="directory-title">
    <header class="panel-heading"><h2 id="directory-title">Directorio</h2><span class="count"></span></header>
    <label class="search"><span class="search-icon" aria-hidden="true"></span>
    <input type="search" aria-label="Buscar empresas" placeholder="Buscar por nombre o identificador fiscal" /></label>
    <div class="results" aria-live="polite"></div></section>
    <aside class="tariffs" aria-labelledby="tariff-title"><div class="tariff-symbol" aria-hidden="true"><i></i><i></i><i></i></div>
    <h2 id="tariff-title">Tarifas mensuales</h2><p>Cada usuario se factura al precio de su tramo.</p>
    ${renderTariffs(catalog)}
    <p class="tariff-note">Precios antes de impuestos.</p></aside></div>`;
  const field = root.querySelector('input');
  const results = root.querySelector('.results');
  const count = root.querySelector('.count');
  field.value = query;
  let current;
  let timer;
  signal.addEventListener(
    'abort',
    () => {
      clearTimeout(timer);
      current?.abort();
    },
    { once: true },
  );

  function loading() {
    count.textContent = '';
    results.innerHTML = '<div class="empty"><p role="status">Cargando empresas…</p></div>';
  }
  async function search() {
    current?.abort();
    const attempt = new AbortController();
    current = attempt;
    loading();
    try {
      const customers = await request(`/customers?q=${encodeURIComponent(query.trim())}`, {
        signal: attempt.signal,
      });
      if (attempt.signal.aborted) return;
      count.textContent = `${customers.length} ${customers.length === 1 ? 'empresa' : 'empresas'}`;
      if (customers.length) {
        results.innerHTML = `<ul class="customer-list">${customers.map((customer) => customerRow(customer, catalog.countries)).join('')}</ul>`;
      } else {
        results.innerHTML = `<div class="empty"><div class="file-icon" aria-hidden="true"></div>
          <h3>${query.trim() ? 'Sin coincidencias' : 'Todavía no hay empresas'}</h3>
          <p>${query.trim() ? 'Prueba con otro nombre o con el identificador fiscal completo.' : 'Registra la primera empresa para empezar a simular sus costes.'}</p></div>`;
      }
    } catch (error) {
      if (attempt.signal.aborted) return;
      results.innerHTML = `<div class="empty"><h3>Error al cargar las empresas</h3><p>${escapeHtml(error.message)}</p>
        <button class="button secondary" type="button">Reintentar</button></div>`;
      results.querySelector('button').addEventListener('click', search);
    }
  }
  field.addEventListener('input', () => {
    query = field.value;
    current?.abort();
    clearTimeout(timer);
    loading();
    timer = setTimeout(search, 180);
  });
  search();
}
