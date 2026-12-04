export const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
};

export class HttpError extends Error {
  constructor(status, field, message, options) {
    super(message, options);
    this.status = status;
    this.field = field;
  }
}
