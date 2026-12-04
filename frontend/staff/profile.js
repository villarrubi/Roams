import { userMessage } from '../errors.js';
import { canWrite, hasRole, roleNames } from '../../shared/staff-policy.js';
import { request } from '../api.js';
import { escapeHtml } from '../ui.js';
import { showAudit } from './audit.js';
import { askPassword, clearIdentity, currentIdentity } from './session.js';
import './profile.css';

function permissions(roles) {
  const items = [];
  if (hasRole(roles, 'sales')) {
    items.push(
      [
        'Empresas',
        canWrite(roles, 'customers', 'DELETE')
          ? 'Consultar, crear, editar y eliminar'
          : 'Consultar, crear y editar',
      ],
      ['Simulaciones', 'Calcular y guardar presupuestos'],
    );
  }
  if (hasRole(roles, 'catalog') || hasRole(roles, 'sales')) {
    items.push([
      'Catálogo',
      canWrite(roles, 'tariffs', 'PUT')
        ? 'Crear, editar y eliminar tarifas, planes, países y monedas'
        : 'Consultar tarifas, planes, países y monedas',
    ]);
  }
  if (hasRole(roles, 'audit'))
    items.push(['Auditoría del equipo', 'Consultar la actividad y verificar su integridad']);
  if (hasRole(roles, 'admin')) items.push(['Cuentas del equipo', 'Crear cuentas y asignar roles']);
  return items;
}

export async function showProfile(root, signal, retry) {
  document.title = 'Mi perfil · Roams';
  root.innerHTML =
    '<header class="page-heading"><h1>Mi perfil</h1></header><section class="panel" data-account><p role="status">Cargando la cuenta…</p></section>';
  const account = root.querySelector('[data-account]');
  let profile;
  try {
    profile = await request('/auth/me', { signal });
  } catch (error) {
    if (!signal.aborted) {
      account.innerHTML = `<p role="alert">${escapeHtml(userMessage(error))}</p><button class="button secondary">Reintentar</button>`;
      account.querySelector('button').onclick = retry;
    }
    return;
  }
  if (signal.aborted) return;
  const { email, login, roles } = profile;
  account.innerHTML = `<div class="profile-overview">
    <div><h2>Mi cuenta</h2><p class="profile-email">${escapeHtml(email)}</p>
      <p class="metadata">Identificador de auditoría · ${escapeHtml(login)}</p></div>
    <div><h2>Roles asignados</h2><ul class="profile-roles">${roles.map((role) => `<li class="plan">${escapeHtml(roleNames[role])}</li>`).join('')}</ul></div>
    <button class="button secondary" data-password>Cambiar contraseña</button></div>
    <p class="error" role="alert"></p>
    <details class="profile-permissions"><summary>Mis permisos</summary>
    <dl>${permissions(roles)
      .map(([name, description]) => `<div><dt>${name}</dt><dd>${description}</dd></div>`)
      .join('')}</dl></details>`;
  const change = account.querySelector('[data-password]');
  const notice = account.querySelector('[role=alert]');
  change.onclick = async () => {
    const identity = currentIdentity();
    change.disabled = true;
    notice.textContent = '';
    try {
      const body = await askPassword(true, signal);
      await request('/auth/password', { body });
      if (currentIdentity() === identity)
        clearIdentity('Contraseña actualizada. Inicia sesión con tu nueva contraseña.');
    } catch (error) {
      if (!signal.aborted && error.name !== 'AbortError') notice.textContent = userMessage(error);
    } finally {
      change.disabled = false;
    }
  };
  const history = document.createElement('section');
  history.className = 'panel personal-history';
  root.append(history);
  showAudit(history, (path) => request(`/auth/me${path}`, { signal }), { personal: true });
}
