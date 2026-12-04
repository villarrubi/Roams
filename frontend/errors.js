import { FieldError } from '../shared/errors.js';

export class ApiError extends Error {
  constructor(message, { status, errors = [], unconfirmed = false } = {}) {
    super(message);
    this.status = status;
    this.errors = errors;
    this.unconfirmed = unconfirmed;
  }
}

export function userMessage(error) {
  if (error instanceof ApiError || error instanceof FieldError) return error.message;
  if (error?.name === 'AbortError') return 'Operación cancelada.';
  return 'No se pudo completar la operación. Vuelve a cargar la vista.';
}
