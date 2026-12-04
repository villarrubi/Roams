import { userMessage } from '../errors.js';
import { request } from '../api.js';
import { enter } from './session.js';
import { readEmail } from '../../shared/customer-validation.js';
import { newPasswordFields, confirmedNewPassword } from './new-password.js';
import { escapeHtml } from '../ui.js';

export function showLogin(root, signal, message, credentials) {
  const changeRequired = Boolean(credentials);
  const title = changeRequired ? 'Cambio de contraseña obligatorio' : 'Acceso al equipo';
  document.title = `${title} · Roams`;
  root.innerHTML = `<section class="panel admin-login"><h1>${title}</h1>
    ${message ? `<p class="admin-notice" role="status">${escapeHtml(message)}</p>` : ''}
    <form><label>Correo electrónico<input name="email" type="email" required maxlength="254" autocomplete="username" autocapitalize="none" spellcheck="false" ${changeRequired ? 'readonly' : ''}></label>
    <label>${changeRequired ? 'Contraseña actual' : 'Contraseña'}<input type="password" name="password" required maxlength="512" autocomplete="current-password"></label>
    ${changeRequired ? newPasswordFields : '<div hidden><label>Código de vinculación<input type="password" name="enrollmentCode" maxlength="43" autocomplete="off" spellcheck="false"></label></div>'}
    <p class="error" role="alert"></p><button class="button primary" type="submit">${changeRequired ? 'Guardar contraseña' : 'Entrar'}</button>
    ${changeRequired ? '<button class="button secondary" type="button">Volver al acceso</button>' : ''}</form>
    <p><a href="#/recuperar">¿Has olvidado tu contraseña?</a></p></section>`;
  const form = root.querySelector('form');
  const button = form.querySelector('[type=submit]');
  const back = form.querySelector('[type=button]');
  const alert = form.querySelector('[role=alert]');
  if (changeRequired) {
    form.elements.email.value = credentials.email;
    form.elements.password.value = credentials.password;
    form.elements.newPassword.focus();
    back.onclick = () => showLogin(root, signal);
  }
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    if (back) back.disabled = true;
    alert.textContent = '';
    try {
      const email = readEmail(form.elements.email.value);
      const password = form.elements.password.value;
      if (changeRequired) {
        const newPassword = confirmedNewPassword(form);
        await request('/auth/required-password', {
          body: { email, password, newPassword },
          signal,
        });
        if (!signal.aborted)
          showLogin(root, signal, 'Contraseña actualizada. Entra con tu nueva contraseña.');
      } else
        await enter(
          request,
          email,
          password,
          signal,
          form.elements.enrollmentCode.value || undefined,
        );
    } catch (error) {
      if (signal.aborted) return;
      const field = error.field ?? error.errors?.[0]?.field;
      if (!changeRequired && error.status === 403 && field === 'passwordChangeRequired') {
        showLogin(root, signal, userMessage(error), {
          email: form.elements.email.value,
          password: form.elements.password.value,
        });
      } else {
        alert.textContent = userMessage(error);
        if (field === 'enrollmentCode' && !changeRequired) {
          form.elements.enrollmentCode.closest('div').hidden = false;
          form.elements.enrollmentCode.focus();
        }
        (form.elements.namedItem(field) ?? form.elements.password).select();
      }
    } finally {
      button.disabled = false;
      if (back) back.disabled = false;
    }
  };
}
