import { userMessage } from './errors.js';
import './style.css';
import { request } from './api.js';
import { showControl } from './admin/control.js';
import { showDirectory } from './customers/directory.js';
import { showRegistration } from './customers/registration.js';
import { showCustomer } from './customers/detail.js';
import { showPageError } from './ui.js';
import { showLogin } from './staff/login.js';
import { showForgotPassword, showResetPassword } from './staff/password-recovery.js';
import { clearIdentity, currentIdentity } from './staff/session.js';
import { showProfile } from './staff/profile.js';
import { roleNames, hasRole } from '../shared/staff-policy.js';

const main = document.querySelector('main');
const navigation = document.querySelector('.navigation');
let controller;
let mode;
let resetToken;

function staffNavigation(identity, commercial) {
  for (const node of navigation.querySelectorAll('[data-staff]')) node.remove();
  for (const node of navigation.querySelectorAll('a')) node.hidden = !commercial;
  if (!identity) return;
  const control = document.createElement('a');
  control.href = '#/control';
  control.textContent = 'Control';
  control.dataset.staff = '';
  const logout = document.createElement('button');
  logout.className = 'button secondary';
  logout.dataset.staff = '';
  logout.textContent = `Salir · ${identity.login}`;
  logout.title = identity.roles.map((role) => roleNames[role]).join(' · ');
  logout.onclick = async () => {
    logout.disabled = true;
    try {
      await request('/auth/logout', { method: 'POST' });
      if (currentIdentity() === identity) clearIdentity();
    } catch (error) {
      if (currentIdentity() !== identity) return;
      logout.disabled = false;
      logout.title = userMessage(error);
      const message = document.createElement('p');
      message.setAttribute('role', 'alert');
      message.textContent = userMessage(error);
      main.prepend(message);
    }
  };
  const profile = document.createElement('a');
  profile.dataset.staff = '';
  profile.href = '#/perfil';
  profile.textContent = 'Mi perfil';
  navigation.append(control, profile, logout);
}

async function navigate(event) {
  controller?.abort();
  controller = new AbortController();
  const { signal } = controller;
  if (location.hash.startsWith('#/restablecer/')) {
    resetToken = /^#\/restablecer\/([\w-]{43})$/.exec(location.hash)?.[1];
    history.replaceState(history.state, '', '#/restablecer');
  } else if (location.hash !== '#/restablecer') resetToken = undefined;
  try {
    await renderRoute(event, signal);
  } catch (error) {
    if (!signal.aborted)
      showPageError(main, 'No se pudo abrir la página', userMessage(error), navigate);
  }
}

async function renderRoute(event, signal) {
  try {
    mode ??= await request('/auth/mode', { signal });
  } catch (error) {
    if (!signal.aborted)
      showPageError(main, 'No se pudo comprobar el acceso', userMessage(error), navigate);
    return;
  }
  if (signal.aborted) return;
  const identity = currentIdentity();
  const commercial = !mode.named || hasRole(identity?.roles, 'sales');
  if (mode.named) {
    document.querySelector('.workspace').textContent = identity
      ? identity.roles.map((role) => roleNames[role]).join(' · ')
      : 'Acceso del equipo';
    staffNavigation(identity, commercial);
    if (mode.origin !== location.origin) {
      main.innerHTML =
        '<section class="panel admin-login"><h1>Acceso al equipo</h1><a class="button primary">Abrir el acceso de Roams</a></section>';
      main.querySelector('a').href = `${mode.origin}/#/control`;
      return;
    }
    if (location.hash === '#/recuperar') return showForgotPassword(main, signal);
    if (location.hash === '#/restablecer') {
      return showResetPassword(main, signal, resetToken, () => {
        resetToken = undefined;
        history.replaceState(history.state, '', '#/control');
        const message = 'Contraseña actualizada. Ya puedes entrar con tu nueva contraseña.';
        if (currentIdentity()) clearIdentity(message);
        else showLogin(main, signal, message);
      });
    }
    if (!identity) {
      showLogin(main, signal, event?.detail?.message);
      return;
    }
    if (!commercial && !['#/control', '#/perfil'].includes(location.hash)) {
      history.replaceState(history.state, '', '#/control');
    }
  }
  const path = location.hash.slice(1) || '/clientes';
  for (const link of navigation.querySelectorAll('a')) {
    link.removeAttribute('aria-current');
    if (link.hash === `#${path}`) link.setAttribute('aria-current', 'page');
    else if (link.hash === '#/clientes' && /^\/clientes\/\d+$/.test(path))
      link.setAttribute('aria-current', 'location');
  }
  window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
  if (path === '/perfil' && identity) {
    return showProfile(main, signal, navigate);
  }
  if (path === '/control') {
    showControl(main, signal, identity);
    return;
  }
  if (!/^\/clientes(?:\/(?:nuevo|\d+))?$/.test(path)) {
    document.title = 'Página no encontrada · Roams';
    showPageError(main, 'Página no encontrada', 'Comprueba la dirección o vuelve al directorio.');
    return;
  }
  if (/^\/clientes\/\d+$/.test(path)) {
    return showCustomer(main, path.split('/')[2], signal, navigate);
  }
  main.innerHTML = '<div class="panel empty"><p role="status">Cargando catálogo…</p></div>';
  let catalog;
  try {
    catalog = await request('/catalog', { signal });
  } catch (error) {
    if (!signal.aborted)
      showPageError(main, 'No se pudo cargar el catálogo', userMessage(error), navigate);
    return;
  }
  if (signal.aborted) return;
  if (path === '/clientes') {
    showDirectory(main, signal, catalog);
  } else {
    showRegistration(main, signal, catalog);
  }
}

document.querySelector('.skip').addEventListener('click', (event) => {
  event.preventDefault();
  main.focus();
});
window.addEventListener('hashchange', navigate);
window.addEventListener('staff-session', navigate);
navigate();
