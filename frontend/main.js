import './style.css';
import { request } from './api.js';
import { showDirectory } from './customers/directory.js';
import { showRegistration } from './customers/registration.js';
import { showCustomer } from './customers/detail.js';
import { showPageError } from './ui.js';

const main = document.querySelector('main');
let controller;

async function navigate() {
  controller?.abort();
  controller = new AbortController();
  const { signal } = controller;
  const path = location.hash.slice(1) || '/clientes';
  window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
  if (!/^\/clientes(?:\/(?:nuevo|\d+))?$/.test(path)) {
    document.title = 'Página no encontrada · SaaS-O-Matic';
    showPageError(main, 'Página no encontrada', 'Comprueba la dirección o vuelve al directorio.');
    return;
  }
  main.innerHTML = '<div class="panel empty"><p role="status">Cargando catálogo…</p></div>';
  let catalog;
  try {
    catalog = await request('/catalog', { signal });
  } catch (error) {
    if (!signal.aborted)
      showPageError(main, 'No se pudo cargar el catálogo', error.message, navigate);
    return;
  }
  if (signal.aborted) return;
  if (path === '/clientes') {
    showDirectory(main, signal, catalog);
  } else if (path === '/clientes/nuevo') {
    showRegistration(main, signal, catalog);
  } else {
    showCustomer(main, path.split('/')[2], signal, catalog);
  }
}

document.querySelector('.skip').addEventListener('click', (event) => {
  event.preventDefault();
  main.focus();
});
window.addEventListener('hashchange', navigate);
navigate();
