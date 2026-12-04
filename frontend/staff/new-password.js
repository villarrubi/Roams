import { passwordRequirements, readStaffPassword } from '../../shared/password-policy.js';
import { FieldError } from '../../shared/errors.js';

export const newPasswordFields = `<label>Nueva contraseña<input type="password" name="newPassword" autocomplete="new-password" maxlength="512" required aria-describedby="requirements"></label>
  <p class="hint" id="requirements">${passwordRequirements}</p>
  <label>Repite la nueva contraseña<input type="password" name="repeat" autocomplete="new-password" maxlength="512" required></label>`;

export function confirmedNewPassword(form) {
  const password = readStaffPassword(form.elements.newPassword.value, 'newPassword');
  if (form.elements.repeat.value !== password)
    throw new FieldError('repeat', 'Las contraseñas no coinciden.');
  return password;
}
