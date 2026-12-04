import { createHmac } from 'node:crypto';

export function preparePasswordResets(db) {
  const expireRequests = db.prepare('DELETE FROM password_reset_requests WHERE expiresAtMs <= ?');
  const expireTokens = db.prepare('DELETE FROM password_reset_tokens WHERE expiresAtMs <= ?');
  const reserve = db.prepare(`
    INSERT INTO password_reset_requests(accountKey, sourceKey, expiresAtMs)
    SELECT :account, :source, :expiry
    WHERE (SELECT count(*) FROM password_reset_requests WHERE accountKey=:account) < 3
    AND (SELECT count(*) FROM password_reset_requests WHERE sourceKey=:source) < 20
    AND (SELECT count(*) FROM password_reset_requests) < 256`);
  const issue = db.prepare(
    'INSERT INTO password_reset_tokens(digest,login,generation,expiresAtMs) VALUES(?,?,?,?)',
  );
  const find = db.prepare(`SELECT t.login FROM password_reset_tokens t
    JOIN staff_accounts a ON a.login=t.login AND a.generation=t.generation
    WHERE t.digest=? AND t.expiresAtMs>? AND a.enabled=1 AND a.passwordVerifier IS NOT NULL`);
  const remove = db.prepare('DELETE FROM password_reset_tokens WHERE digest=?');
  const revoke = db.prepare('DELETE FROM password_reset_tokens WHERE login=?');
  return {
    reserve(key, email, address) {
      const fingerprint = (scope, value) =>
        createHmac('sha256', key).update(`reset/${scope}/${value}`).digest('hex');
      const now = Date.now();
      expireRequests.run(now);
      expireTokens.run(now);
      return (
        reserve.run({
          account: fingerprint('email', email),
          source: fingerprint('source', address),
          expiry: now + 60 * 60_000,
        }).changes === 1
      );
    },
    issue: (digest, account) =>
      issue.run(digest, account.login, account.generation, Date.now() + 15 * 60_000),
    login: (digest) => find.get(digest, Date.now())?.login,
    remove: (digest) => remove.run(digest),
    revoke: (login) => revoke.run(login),
  };
}
