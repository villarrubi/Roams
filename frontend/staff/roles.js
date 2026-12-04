import { userMessage } from '../errors.js';
import { readEmail } from '../../shared/customer-validation.js';
import { passwordRequirements, readStaffPassword } from '../../shared/password-policy.js';
import { readStaffRoles, roleNames } from '../../shared/staff-policy.js';
import { clearErrors, displayErrors, escapeHtml, fieldError } from '../ui.js';

function roleOptions(selected = []) {
  return Object.entries(roleNames)
    .map(
      ([role, label]) =>
        `<label><input type="checkbox" name="roles" value="${role}" ${selected.includes(role) ? 'checked' : ''}>${escapeHtml(label)}</label>`,
    )
    .join('');
}

function showNewAccount(root, secured, reload, back) {
  root.innerHTML = `<h2>Nueva cuenta</h2><form class="staff-roles">
    <div class="form-grid">
      <label>Correo electrónico<input name="email" type="email" required maxlength="254" autocomplete="off" aria-describedby="email-error">${fieldError('email')}</label>
      <label>Contraseña inicial<input name="password" type="password" required maxlength="512" autocomplete="new-password" aria-describedby="password-hint password-error"><span id="password-hint" class="hint">${passwordRequirements}</span>${fieldError('password')}</label>
    </div>
    <fieldset><legend>Roles de la cuenta</legend><div class="role-options">${roleOptions()}</div></fieldset>
    <p role="alert" class="error" data-error="form"></p>
    <div class="form-actions"><button type="button" class="button secondary">Cancelar</button>
    <button class="button primary" type="submit">Guardar cuenta</button></div></form>`;
  const form = root.querySelector('form');
  const submit = form.querySelector('[type=submit]');
  const cancel = form.querySelector('[type=button]');
  cancel.onclick = back;
  form.elements.email.focus();
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    clearErrors(form);
    submit.disabled = cancel.disabled = true;
    try {
      const email = readEmail(form.elements.email.value);
      const roles = readStaffRoles(new FormData(form).getAll('roles'));
      await secured('/accounts', {
        method: 'POST',
        body: { email, password: readStaffPassword(form.elements.password.value), roles },
      });
      form.reset();
      await reload(`Cuenta creada para ${email}.`);
    } catch (error) {
      if (error.status === 403)
        form.querySelector('[data-error=form]').textContent = userMessage(error);
      else displayErrors(form, error);
    } finally {
      submit.disabled = cancel.disabled = false;
    }
  };
}

export function showRoles(root, accounts, secured, reload, message) {
  root.innerHTML = `<div class="panel-heading"><h2>Cuentas y roles</h2><button class="button primary" type="button" data-new-account>Crear cuenta</button></div><p class="hint">Cada cuenta combina los permisos de los roles seleccionados. Administración maestra incluye todos los permisos y permite asignarlos.</p>
 <p role="status">${escapeHtml(message)}</p><ul class="admin-list"></ul>`;
  root.querySelector('[data-new-account]').onclick = () =>
    showNewAccount(root, secured, reload, () => showRoles(root, accounts, secured, reload, ''));
  const list = root.querySelector('ul');
  for (const account of accounts) {
    const item = document.createElement('li');
    item.innerHTML = `<form class="staff-roles"><fieldset><legend>${escapeHtml(account.email)}</legend>
   <p class="metadata">${escapeHtml(account.login)} · ${!account.enabled ? 'Bloqueada' : account.activated ? 'Activa' : 'Pendiente de activación'}</p>
   <div class="role-options">${roleOptions(account.roles)}</div>
   </fieldset><p role="alert" class="error"></p><button class="button secondary" disabled>Guardar roles</button></form>`;
    list.append(item);
    const form = item.querySelector('form');
    const button = form.querySelector('button');
    const alert = form.querySelector('[role=alert]');
    const choices = () => new FormData(form).getAll('roles').sort();
    form.onchange = () => {
      const roles = choices();
      alert.textContent = roles.length ? '' : 'Selecciona al menos un rol.';
      button.disabled = !roles.length || roles.join() === account.roles.join();
    };
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (button.disabled) return;
      button.disabled = true;
      const body = { roles: choices() };
      form.querySelector('fieldset').disabled = true;
      try {
        await secured(`/accounts/${encodeURIComponent(account.login)}/roles`, {
          method: 'PUT',
          body,
          headers: { 'If-Match': `"${account.revision}"` },
        });
        await reload(`Roles actualizados para ${account.login}.`);
      } catch (error) {
        alert.textContent = userMessage(error);
        button.disabled = false;
      } finally {
        form.querySelector('fieldset').disabled = false;
      }
    };
  }
}
