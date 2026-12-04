import { userMessage } from '../errors.js';
import { request } from '../api.js';
import { displayErrors, escapeHtml, fieldError } from '../ui.js';
import { bindTierEditor, editFields, formValues, sections } from './forms.js';
import { bindCensusField } from '../customers/census-field.js';
import { canWrite, sectionsFor } from '../../shared/staff-policy.js';
import { showAudit } from '../staff/audit.js';
import { showRoles } from '../staff/roles.js';
import { bindPagination } from '../pagination.js';

function caption(resource, row) {
  if (resource === 'customers')
    return `${row.country} · ${row.plan} · ${row.simulationCount} ${row.simulationCount === 1 ? 'simulación' : 'simulaciones'}`;
  if (resource === 'countries')
    return `${row.code} · ${row.currencyCode} · Impuesto ${Number((row.taxRate * 100).toPrecision(15))} %`;
  if (resource === 'currencies') {
    if (row.code === 'EUR') return 'EUR · Moneda base';
    const change =
      row.manualRate == null ? 'Cambio automático' : `Cambio manual de ${row.manualRate} por euro`;
    return `${row.code} · ${change}`;
  }
  if (resource === 'tariffs')
    return `${row.tiers.length} ${row.tiers.length === 1 ? 'tramo' : 'tramos'}`;
  return '';
}

export function showControl(root, signal, identity) {
  document.title = 'Administración · Roams';
  let token;
  let expiry;
  let data;
  let customerPage = 1;
  const available = identity ? sectionsFor(identity.roles) : Object.keys(sections);
  let resource = available[0];
  const secured = (path, options = {}) =>
    request(`/admin${path}`, {
      ...options,
      signal,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers },
    });
  function forget() {
    clearTimeout(expiry);
    if (token) {
      const headers = { Authorization: `Bearer ${token}` };
      token = undefined;
      // Al abandonar esta vista se descarta la clave local aunque falle la revocación. La sesión caduca en el servidor.
      void request('/admin/session', { method: 'DELETE', headers }).catch(() => {});
    }
    data = undefined;
    customerPage = 1;
  }
  signal.addEventListener('abort', forget, { once: true });

  function login(message = '') {
    root.innerHTML = `<section class="panel admin-login"><h1>Administración</h1>
      <form><label>Clave de administración<input type="password" name="password" autocomplete="current-password" maxlength="256" required aria-describedby="password-error">${fieldError('password')}</label>
      <p class="error" data-error="form" role="alert">${escapeHtml(message)}</p>
      <button class="button primary">Entrar</button></form></section>`;
    const form = root.querySelector('form');
    form.onsubmit = async (event) => {
      event.preventDefault();
      const button = form.querySelector('button');
      if (button.disabled) return;
      button.disabled = true;
      try {
        const session = await request('/admin/session', {
          body: { password: form.elements.password.value },
          signal,
        });
        if (signal.aborted) return;
        token = session.token;
        expiry = setTimeout(() => {
          forget();
          login('La sesión ha caducado. Vuelve a entrar.');
        }, session.expiresInMs);
        form.reset();
        await reload();
      } catch (error) {
        if (!signal.aborted) displayErrors(form, error);
      } finally {
        button.disabled = false;
      }
    };
  }

  async function reload(message = '') {
    if (signal.aborted) return;
    root.innerHTML =
      '<section class="panel empty"><p role="status">Cargando administración…</p></section>';
    try {
      data = await secured(`/data?page=${customerPage}`);
      customerPage = data.customerPage?.page ?? 1;
      if (!signal.aborted) list(message);
    } catch (error) {
      if (signal.aborted) return;
      if (error.status === 401) {
        forget();
        login(userMessage(error));
        return;
      }
      root.innerHTML = `<section class="panel empty"><p role="alert">${escapeHtml(message)} ${escapeHtml(userMessage(error))}</p><button class="button secondary">Reintentar</button></section>`;
      root.querySelector('button').onclick = () => reload(message);
    }
  }

  function list(message = '') {
    const [title, singular] = sections[resource] ?? ['Auditoría', ''];
    const records = Object.hasOwn(sections, resource) ? data[resource] : [];
    root.innerHTML = `<header class="page-heading"><h1>Administración</h1>${identity ? '' : '<button class="button secondary" data-logout>Cerrar sesión</button>'}</header>
      <nav class="admin-sections" aria-label="Secciones de administración">${available
        .map(
          (key) =>
            `<button class="button secondary" data-section="${key}" ${resource === key ? 'aria-current="page"' : ''}>${sections[key]?.[0] ?? (key === 'audit' ? 'Auditoría' : 'Cuentas y roles')}</button>`,
        )
        .join('')}</nav>
      <section class="panel"><div class="panel-heading"><h2>${title}</h2><button class="button primary" data-new>Añadir ${singular}</button></div>
      <p role="status" class="admin-notice">${escapeHtml(message)}</p>
      <ul class="admin-list">${records
        .map(
          (row, index) => `<li><div><strong>${escapeHtml(row.companyName ?? row.name)}</strong>
        <p class="metadata">${escapeHtml(resource === 'plans' ? (data.tariffs.find((t) => t.id === row.tariffId)?.name ?? '') : caption(resource, row))}</p></div>
        <div class="row-actions"><button class="button secondary" data-edit="${index}">Editar</button>
        ${(identity && !canWrite(identity.roles, resource, 'DELETE')) || (resource === 'currencies' && row.code === 'EUR') ? '' : `<button class="button danger" data-delete="${index}">Eliminar</button>`}</div></li>`,
        )
        .join('')}</ul>
        ${records.length ? '' : '<p class="hint">Aún no hay registros en esta sección.</p>'}
        ${resource === 'customers' ? '<nav data-pages aria-label="Páginas de empresas" hidden></nav>' : ''}</section>`;
    if (!identity)
      root.querySelector('[data-logout]').onclick = async () => {
        try {
          await secured('/session', { method: 'DELETE' });
        } catch (error) {
          if (!signal.aborted && error.status !== 401) {
            list(userMessage(error));
            return;
          }
        }
        clearTimeout(expiry);
        token = undefined;
        data = undefined;
        customerPage = 1;
        if (!signal.aborted) login();
      };
    root.querySelectorAll('[data-section]').forEach((button) => {
      button.onclick = () => {
        resource = button.dataset.section;
        list();
      };
    });
    if (resource === 'accounts') {
      showRoles(root.querySelector('section'), data.accounts, secured, reload, message);
      return;
    }
    if (resource === 'audit') {
      showAudit(root.querySelector('section'), secured);
      return;
    }
    if (resource === 'customers') {
      bindPagination(root.querySelector('[data-pages]'), (page) => {
        customerPage = page;
        reload();
      }).update(data.customerPage);
    }
    root.querySelector('[data-new]').onclick = () => editor();
    root.querySelectorAll('[data-edit]').forEach((button) => {
      button.onclick = () => editor(records[button.dataset.edit]);
    });
    root.querySelectorAll('[data-delete]').forEach((button) => {
      button.onclick = () => editor(records[button.dataset.delete], true);
    });
  }

  function editor(item, remove = false) {
    const title = `${remove ? 'Eliminar' : item ? 'Editar' : 'Añadir'} ${sections[resource][1]}`;
    const key = item?.id ?? item?.code;
    const detail =
      resource === 'customers' && remove
        ? ` También se eliminarán las simulaciones de su historial (${item.simulationCount}).`
        : '';
    root.innerHTML = `<div class="page-heading"><h1>${title}</h1></div><section class="panel registration"><form>
      ${
        remove
          ? `<p>Vas a eliminar <strong>${escapeHtml(item.companyName ?? item.name)}</strong>.${escapeHtml(detail)} Esta acción es definitiva.</p>`
          : `<div class="form-grid">${editFields(resource, item ?? {}, data)}</div>`
      }
      <p role="alert" class="error" data-error="form"></p>
      <div class="form-actions"><button class="button secondary" type="button" data-cancel>Volver al listado</button>
      <button class="button ${remove ? 'danger' : 'primary'}" type="submit">${remove ? 'Confirmar eliminación' : 'Guardar cambios'}</button></div></form></section>`;
    const form = root.querySelector('form');
    const cancel = form.querySelector('[data-cancel]');
    const submit = form.querySelector('[type=submit]');
    cancel.onclick = () => reload();
    bindTierEditor(form);
    if (resource === 'customers' && !remove) bindCensusField(form);
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      submit.disabled = true;
      cancel.disabled = true;
      try {
        const body = remove ? undefined : formValues(form, resource, data);
        await secured(`/${resource}${item ? `/${encodeURIComponent(key)}` : ''}`, {
          method: remove ? 'DELETE' : item ? 'PUT' : 'POST',
          body,
          headers: item ? { 'If-Match': `"${item.revision}"` } : {},
        });
        if (!signal.aborted) await reload(remove ? 'Registro eliminado.' : 'Cambios guardados.');
      } catch (error) {
        if (signal.aborted) return;
        if (error.status === 401) {
          forget();
          login(userMessage(error));
        } else displayErrors(form, error);
      } finally {
        submit.disabled = false;
        cancel.disabled = false;
      }
    };
  }

  if (identity) void reload();
  else login();
}
