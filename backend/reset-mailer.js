import nodemailer from 'nodemailer';
import { readEmail } from '../shared/customer-validation.js';
import { OperatorError } from '../shared/errors.js';

export function createResetMailer(env, createTransport = nodemailer.createTransport) {
  const {
    ROAMS_SMTP_HOST: host,
    ROAMS_SMTP_USER: user,
    ROAMS_SMTP_PASSWORD: pass,
    ROAMS_MAIL_FROM: sender,
  } = env;
  if (![host, user, pass, sender, env.ROAMS_SMTP_PORT].some(Boolean)) return null;
  const port = Number(env.ROAMS_SMTP_PORT ?? 587);
  if (
    !host ||
    !sender ||
    Boolean(user) !== Boolean(pass) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  )
    throw new OperatorError('Revisa el servidor, puerto, remitente y credenciales SMTP de la API.');
  const from = { name: 'Roams', address: readEmail(sender) };
  const transport = createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: true,
    tls: { minVersion: 'TLSv1.2' },
    ...(user && { auth: { user, pass } }),
    pool: true,
    maxConnections: 2,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return {
    async send(address, url) {
      await transport.sendMail({
        from,
        to: { address },
        subject: 'Restablece tu contraseña de Roams',
        text: `Has solicitado cambiar tu contraseña de Roams. Abre este enlace antes de que pasen 15 minutos:\n\n${url}\n\nSi no lo has solicitado, puedes ignorar este mensaje. Tu contraseña seguirá siendo la misma.`,
      });
    },
    close: () => transport.close(),
  };
}
