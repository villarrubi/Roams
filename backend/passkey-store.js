import { randomBytes } from 'node:crypto';
import { OperatorError } from '../shared/errors.js';
import { hashText } from './staff-store.js';

export function preparePasskeys(db) {
  const find = db.prepare('SELECT * FROM admin_passkeys WHERE login=?');
  const invite = db.prepare(`INSERT INTO admin_passkeys(login,invitationHash,expiresAtMs)
    VALUES(?,?,?) ON CONFLICT(login) DO UPDATE SET invitationHash=excluded.invitationHash,
    expiresAtMs=excluded.expiresAtMs,credentialId=NULL,publicKey=NULL,counter=0`);
  const revokeSessions = db.prepare(
    'UPDATE staff_accounts SET generation=generation+1 WHERE login=?',
  );
  const enroll =
    db.prepare(`UPDATE OR IGNORE admin_passkeys SET credentialId=?,publicKey=?,counter=?,
    invitationHash=NULL,expiresAtMs=NULL WHERE login=? AND invitationHash=? AND expiresAtMs>?`);
  const use = db.prepare(
    'UPDATE admin_passkeys SET counter=? WHERE login=? AND credentialId=? AND counter=?',
  );
  return {
    get: (login) => find.get(login),
    invite(account, replace = false) {
      if (!account?.enabled || !account.roles.includes('admin') || !account.passwordVerifier)
        throw new OperatorError(
          'Activa una cuenta de administración con contraseña antes de vincular la llave.',
        );
      if (find.get(account.login)?.credentialId && !replace)
        throw new OperatorError(
          'La cuenta ya tiene una llave. Usa reponer-llave si necesitas sustituirla.',
        );
      const code = randomBytes(32).toString('base64url');
      invite.run(account.login, hashText(code), Date.now() + 15 * 60_000);
      revokeSessions.run(account.login);
      return code;
    },
    enroll(login, invitationHash, credential) {
      return (
        enroll.run(
          credential.id,
          Buffer.from(credential.publicKey).toString('base64url'),
          credential.counter,
          login,
          invitationHash,
          Date.now(),
        ).changes === 1
      );
    },
    advance(login, factor, counter) {
      return use.run(counter, login, factor.credentialId, factor.counter).changes === 1;
    },
  };
}
