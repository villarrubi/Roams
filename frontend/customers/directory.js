import { userMessage } from '../errors.js';
import { request } from '../api.js';
import { searchLimit } from '../../shared/customer-validation.js';
import { renderTariffs } from '../simulations/tariffs.js';
import { escapeHtml } from '../ui.js';
import { bindPagination } from '../pagination.js';

let query = '';
let page = 1;
window.addEventListener('staff-session', () => {
  query = '';
  page = 1;
});

function customerRow(customer, countries) {
  const country = countries.get(customer.country);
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
  document.title = 'Clientes · Roams';
  root.innerHTML = `<header class="directory-hero"><div class="hero-copy"><h1>Cartera de <span>clientes</span></h1>
    <p>Busca una empresa y prepara su presupuesto mensual.</p>
    <a class="button primary new" href="#/clientes/nuevo"><span aria-hidden="true">+</span> Nueva empresa</a></div>
    <div class="hero-art" aria-hidden="true"></div></header>
    <div class="dashboard-grid"><section class="panel directory" aria-labelledby="directory-title">
    <header class="panel-heading"><h2 id="directory-title">Directorio</h2><span class="count"></span></header>
    <label class="search"><span class="search-icon" aria-hidden="true"></span>
    <input type="search" aria-label="Buscar empresas" placeholder="Nombre o ID fiscal" /></label>
    <div class="results" aria-live="polite"></div><nav aria-label="Páginas del directorio" hidden></nav></section>
    <aside class="tariffs" aria-labelledby="tariff-title"><header class="tariff-heading">
    <div class="tariff-symbol" aria-hidden="true"><i></i><i></i><i></i></div>
    <h2 id="tariff-title">Tarifas mensuales</h2></header><p>Cada usuario se factura al precio de su tramo.</p>
    ${renderTariffs(catalog)}
    <p class="tariff-note">Precios antes de impuestos.</p></aside></div>`;
  const field = root.querySelector('input');
  field.maxLength = searchLimit;
  const results = root.querySelector('.results');
  const count = root.querySelector('.count');
  const nav = root.querySelector('nav');
  const pager = bindPagination(nav, search);
  const countries = new Map(catalog.countries.map((country) => [country.code, country]));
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
  async function search(requestedPage = page) {
    current?.abort();
    const attempt = new AbortController();
    current = attempt;
    pager.busy();
    loading();
    try {
      const { items: customers, ...info } = await request(
        `/customers?q=${encodeURIComponent(query.trim())}&page=${requestedPage}`,
        {
          signal: attempt.signal,
        },
      );
      if (attempt.signal.aborted) return;
      page = info.page;
      pager.update(info);
      count.textContent = `${info.total} ${info.total === 1 ? 'empresa' : 'empresas'}`;
      if (customers.length) {
        results.innerHTML = `<ul class="customer-list">${customers.map((customer) => customerRow(customer, countries)).join('')}</ul>`;
      } else {
        results.innerHTML = `<div class="empty"><div class="file-icon" aria-hidden="true"></div>
          <h3>${query.trim() ? 'Sin coincidencias' : 'Todavía no hay empresas'}</h3>
          <p>${query.trim() ? 'Prueba con otro nombre o con el identificador fiscal completo.' : 'Registra la primera empresa para empezar a simular sus costes.'}</p></div>`;
      }
    } catch (error) {
      if (attempt.signal.aborted) return;
      results.innerHTML = `<div class="empty"><h3>Error al cargar las empresas</h3><p>${escapeHtml(userMessage(error))}</p>
        <button class="button secondary" type="button">Reintentar</button></div>`;
      results.querySelector('button').addEventListener('click', () => search(requestedPage));
    }
  }
  field.addEventListener('input', () => {
    query = field.value;
    page = 1;
    nav.hidden = true;
    current?.abort();
    clearTimeout(timer);
    loading();
    timer = setTimeout(search, 180);
  });
  search();
}
