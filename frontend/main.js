import './style.css';
import { showDirectory } from './customers/directory.js';
import { showRegistration } from './customers/registration.js';
import { showCustomer } from './customers/detail.js';
import { showPageError } from './ui.js';

const main = document.querySelector('main');
let controller;

function navigate() {
  controller?.abort();
  controller = new AbortController();
  const { signal } = controller;
  const path = location.hash.slice(1) || '/clientes';
  main.replaceChildren();
  if (path === '/clientes') {
    showDirectory(main, signal);
  } else if (path === '/clientes/nuevo') {
    showRegistration(main, signal);
  } else if (/^\/clientes\/\d+$/.test(path)) {
    showCustomer(main, path.split('/')[2], signal);
  } else {
    document.title = 'Página no encontrada · SaaS-O-Matic';
    showPageError(main, 'Página no encontrada', 'Comprueba la dirección o vuelve al directorio.');
  }
  window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
}

document.querySelector('.skip').addEventListener('click', (event) => {
  event.preventDefault();
  main.focus();
});
window.addEventListener('hashchange', navigate);
navigate();
