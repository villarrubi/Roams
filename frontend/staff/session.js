import { operationText } from '../../shared/staff-policy.js';
import { passwordRequirements, readStaffPassword } from '../../shared/password-policy.js';

let identity;
let expiry;
export const currentIdentity = () => identity;
export function clearIdentity(message) {
  clearTimeout(expiry);
  if (identity) {
    identity = undefined;
    window.dispatchEvent(new CustomEvent('staff-session', { detail: { message } }));
  }
}
export function askPassword(change = false, signal) {
  if (signal?.aborted)
    return Promise.reject(new DOMException('Operación cancelada.', 'AbortError'));
  return new Promise((resolve, reject) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'panel admin-login staff-dialog';
    dialog.setAttribute('aria-labelledby', 'password-title');
    dialog.innerHTML = `<form><h2 id="password-title">${change ? 'Cambiar contraseña' : 'Confirmar operación'}</h2>
      <label>Contraseña actual<input name="password" type="password" autocomplete="current-password" maxlength="512" required></label>
      ${change ? `<label>Nueva contraseña<input name="newPassword" type="password" autocomplete="new-password" maxlength="512" required aria-describedby="requirements"></label><p class="hint" id="requirements">${passwordRequirements}</p><p class="error" role="alert"></p>` : ''}
      <div class="form-actions"><button type="button" class="button secondary">Cancelar</button>
      <button class="button primary">${change ? 'Guardar contraseña' : 'Confirmar'}</button></div></form>`;
    document.body.append(dialog);
    const form = dialog.querySelector('form');
    function close() {
      signal?.removeEventListener('abort', cancel);
      dialog.close();
      dialog.remove();
    }
    function cancel() {
      close();
      reject(new DOMException('Operación cancelada.', 'AbortError'));
    }
    dialog.oncancel = (event) => {
      event.preventDefault();
      cancel();
    };
    form.querySelector('[type=button]').onclick = cancel;
    form.onsubmit = (event) => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      if (change) {
        try {
          readStaffPassword(values.newPassword, 'newPassword');
        } catch (error) {
          form.querySelector('[role=alert]').textContent = error.message;
          form.elements.newPassword.focus();
          return;
        }
      }
      form.reset();
      close();
      resolve(values);
    };
    signal?.addEventListener('abort', cancel, { once: true });
    dialog.showModal();
  });
}
export async function enter(send, email, password, signal) {
  const session = await send('/auth/login', { body: { email, password }, signal });
  if (signal.aborted) return;
  identity = session;
  expiry = setTimeout(clearIdentity, session.expiresInMs);
  window.dispatchEvent(new Event('staff-session'));
}
export async function approve(send, method, path, revision, body, signal, headers) {
  const bytes = new TextEncoder().encode(operationText(method, path, revision, body));
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
  const { password } = await askPassword(false, signal);
  const { approval } = await send('/auth/confirm', { body: { password, digest }, signal, headers });
  return approval;
}
