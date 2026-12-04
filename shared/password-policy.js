import { FieldError } from './errors.js';

export const passwordRequirements =
  'Usa una contraseña de entre 16 y 256 caracteres, con al menos una mayúscula, una minúscula, un número y un símbolo.';

export function readStaffPassword(value, field = 'password') {
  if (typeof value !== 'string' || value.length > 512 || !value.isWellFormed())
    throw new FieldError(field, passwordRequirements);
  const length = [...value].length;
  if (
    length < 16 ||
    length > 256 ||
    !/\p{Lu}/u.test(value) ||
    !/\p{Ll}/u.test(value) ||
    !/\p{Nd}/u.test(value) ||
    !/[\p{P}\p{S}]/u.test(value)
  )
    throw new FieldError(field, passwordRequirements);
  return value;
}
