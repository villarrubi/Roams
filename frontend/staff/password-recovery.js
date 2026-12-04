import { newPasswordFields, confirmedNewPassword } from './new-password.js';
import { recoveryNotice } from '../../shared/password-recovery.js';
import { request } from '../api.js';
import { userMessage } from '../errors.js';

function handleSubmit(root, signal, submit) {
  const form = root.querySelector('form');
  const button = form.querySelector('button');
  const alert = form.querySelector('[role=alert]');
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    alert.textContent = '';
    try {
      await submit(form);
    } catch (error) {
      if (!signal.aborted) {
        alert.textContent = userMessage(error);
        form.elements.namedItem(error.field ?? error.errors?.[0]?.field)?.focus();
      }
    } finally {
      button.disabled = false;
    }
  };
}

export function showForgotPassword(root, signal) {
  document.title = 'Recuperar contraseña · Roams';
  root.innerHTML = `<section class="panel admin-login"><h1>Recuperar contraseña</h1>
    <form><label>Correo electrónico<input name="email" type="email" required maxlength="254" autocomplete="email" autocapitalize="none" spellcheck="false"></label>
    <p class="error" role="alert"></p><button class="button primary">Enviar enlace</button></form>
    <p role="status"></p><a href="#/control">Volver al acceso</a></section>`;
  root.querySelector('input').focus();
  handleSubmit(root, signal, async (form) => {
    await request('/auth/forgot-password', { body: { email: form.elements.email.value }, signal });
    if (signal.aborted) return;
    form.remove();
    root.querySelector('[role=status]').textContent = recoveryNotice;
    root.querySelector('a').focus();
  });
}

export function showResetPassword(root, signal, token, onSuccess) {
  document.title = 'Restablecer contraseña · Roams';
  root.innerHTML = `<section class="panel admin-login"><h1>Restablecer contraseña</h1>
    ${
      token
        ? `<form>${newPasswordFields}
    <p class="error" role="alert"></p><button class="button primary">Guardar contraseña</button></form>`
        : '<p role="alert">Abre el enlace completo del correo o solicita otro.</p>'
    }
    <p><a href="#/recuperar">Solicitar otro enlace</a></p><a href="#/control">Volver al acceso</a></section>`;
  if (!token) return;
  root.querySelector('input').focus();
  handleSubmit(root, signal, async (form) => {
    const newPassword = confirmedNewPassword(form);
    await request('/auth/reset-password', { body: { token, newPassword }, signal });
    if (!signal.aborted) onSuccess();
  });
}
