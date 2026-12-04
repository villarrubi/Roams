import { OperatorError } from '../shared/errors.js';
import { randomUUID, createHash } from 'node:crypto';
import { HttpError } from './http.js';
import { readEmail } from '../shared/customer-validation.js';
import { readStaffRoles } from '../shared/staff-policy.js';
export const demoAccounts = [
  ['alba.demo', 'admin'],
  ['bruno.demo', 'sales'],
  ['carla.demo', 'catalog'],
  ['diego.demo', 'audit'],
];
export const hashText = (value) => createHash('sha256').update(value).digest('hex');
export const demoEmail = (login) => `${login.split('.')[0]}@roams.com`;
export function makeStaffStore(db) {
  const joined = 'SELECT * FROM staff_accounts JOIN staff_addresses USING(login)';
  const find = db.prepare(`${joined} WHERE login=?`);
  const byEmail = db.prepare(`${joined} WHERE email=?`);
  const memberships = db.prepare('SELECT role FROM staff_roles WHERE login=? ORDER BY role');
  const assign = db.prepare('INSERT INTO staff_roles(login,role) VALUES(?,?)');
  const insert = db.prepare(
    'INSERT INTO staff_accounts(login,handle,passwordVerifier) VALUES(?,?,?)',
  );
  const address = db.prepare('INSERT INTO staff_addresses(login,email) VALUES(?,?)');
  const expireFailures = db.prepare('DELETE FROM staff_login_failures WHERE failedAtMs <= ?');
  const addFailure = db.prepare(`INSERT INTO staff_login_failures(login,failedAtMs)
    SELECT login, ? FROM staff_accounts WHERE login=? AND generation=? AND enabled=1
      AND passwordVerifier IS NOT NULL AND passwordChangeRequired=0`);
  const requireChange = db.prepare(`UPDATE staff_accounts SET passwordChangeRequired=1 WHERE login=?
    AND (SELECT count(*) FROM staff_login_failures WHERE login=?) >= 5`);
  const clearFailures = db.prepare('DELETE FROM staff_login_failures WHERE login=?');
  const dropFactor = db.prepare('DELETE FROM admin_passkeys WHERE login=?');
  const dropInvitation = db.prepare(
    'DELETE FROM admin_passkeys WHERE login=? AND invitationHash IS NOT NULL',
  );
  function insertAccount(login, email, roles, verifier) {
    insert.run(login, randomUUID(), verifier ? JSON.stringify(verifier) : null);
    address.run(login, email);
    for (const role of roles) assign.run(login, role);
  }
  function withRoles(account) {
    if (account)
      return { ...account, roles: memberships.all(account.login).map((row) => row.role) };
  }
  function retainAdmin(account) {
    if (!account?.enabled || !account.roles.includes('admin')) return;
    const another = db
      .prepare(
        `SELECT 1 FROM staff_accounts a JOIN staff_roles r USING(login) WHERE a.enabled=1 AND r.role='admin'
        AND a.login<>:login AND (:activated=0 OR a.passwordVerifier IS NOT NULL)
        AND (NOT EXISTS (SELECT 1 FROM admin_passkeys WHERE login=:login AND credentialId IS NOT NULL)
        OR EXISTS (SELECT 1 FROM admin_passkeys WHERE login=a.login AND credentialId IS NOT NULL)) LIMIT 1`,
      )
      .get({ login: account.login, activated: account.passwordVerifier ? 1 : 0 });
    if (!another)
      throw new HttpError(
        409,
        'roles',
        'Debe quedar otra cuenta de administración habilitada con el mismo nivel de acceso configurado.',
      );
  }
  return {
    get: (login) => withRoles(find.get(login)),
    byEmail: (value) => withRoles(byEmail.get(readEmail(value).toLowerCase())),
    noteFailedLogin(account) {
      const now = Date.now();
      expireFailures.run(now - 5 * 60_000);
      if (!addFailure.run(now, account.login, account.generation).changes) return false;
      if (!requireChange.run(account.login, account.login).changes) return false;
      clearFailures.run(account.login);
      return true;
    },
    list() {
      return db
        .prepare(
          `SELECT login,email,enabled,passwordVerifier IS NOT NULL AS activated,generation AS revision,
             (SELECT json_group_array(role ORDER BY role) FROM staff_roles r WHERE r.login=a.login) AS roles
           FROM staff_accounts a JOIN staff_addresses USING(login) ORDER BY login`,
        )
        .all()
        .map(({ roles, ...account }) => ({ ...account, roles: JSON.parse(roles) }));
    },
    setRoles(login, roles, revision) {
      const account = withRoles(find.get(login));
      if (!account) throw new HttpError(404, 'account', 'La cuenta no existe.');
      if (revision !== `"${account.generation}"`)
        throw new HttpError(409, 'revision', 'La cuenta ha cambiado. Recarga sus permisos.');
      const current = readStaffRoles(roles);
      if (!current.includes('admin')) {
        retainAdmin(account);
        dropFactor.run(login);
      }
      db.prepare('DELETE FROM staff_roles WHERE login=?').run(login);
      for (const role of current) assign.run(login, role);
      db.prepare(
        'UPDATE staff_accounts SET generation=generation+1,invitation=NULL,inviteUntil=NULL WHERE login=?',
      ).run(login);
      return { target: login, previous: { roles: account.roles }, current: { roles: current } };
    },
    setEmail(login, value) {
      const email = readEmail(value).toLowerCase();
      const account = find.get(login);
      if (!account || account.passwordVerifier)
        throw new OperatorError(
          'Solo se puede asociar un correo a una cuenta pendiente de activación.',
        );
      const existing = byEmail.get(email);
      if (existing && existing.login !== login)
        throw new OperatorError('El correo ya está asociado a otra cuenta.');
      db.prepare('UPDATE staff_addresses SET email=? WHERE login=?').run(email, login);
      db.prepare(
        'UPDATE staff_accounts SET invitation=NULL,inviteUntil=NULL,generation=generation+1 WHERE login=?',
      ).run(login);
      return true;
    },
    initialize() {
      for (const [login, role] of demoAccounts) {
        insertAccount(login, demoEmail(login), [role], null);
      }
    },
    createAccount(email, roles, verifier) {
      if (byEmail.get(email))
        throw new HttpError(409, 'email', 'Ya existe una cuenta con ese correo.');
      const login = randomUUID();
      insertAccount(login, email, roles, verifier);
      return login;
    },
    setPassword(login, verifier, generation) {
      const result = db
        .prepare(
          'UPDATE staff_accounts SET passwordVerifier=?,passwordChangeRequired=0,generation=generation+1 WHERE login=? AND generation=?',
        )
        .run(JSON.stringify(verifier), login, generation);
      if (!result.changes)
        throw new HttpError(409, 'account', 'La cuenta ha cambiado. Vuelve a intentarlo.');
      clearFailures.run(login);
      dropInvitation.run(login);
    },
    disable(login) {
      retainAdmin(withRoles(find.get(login)));
      dropFactor.run(login);
      return db
        .prepare(
          'UPDATE staff_accounts SET enabled=0,generation=generation+1,invitation=NULL,inviteUntil=NULL WHERE login=? AND enabled=1',
        )
        .run(login).changes;
    },
    recover(login) {
      dropFactor.run(login);
      return db
        .prepare(
          'UPDATE staff_accounts SET enabled=1,generation=generation+1,passwordVerifier=NULL,invitation=NULL,inviteUntil=NULL WHERE login=?',
        )
        .run(login).changes;
    },
  };
}
