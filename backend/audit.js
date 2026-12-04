import { createHmac } from 'node:crypto';
import { HttpError } from './http.js';
import { auditActor, auditScope, auditTitle } from './audit-labels.js';

function seal(key, seq, previous, payload) {
  return createHmac('sha256', key)
    .update(JSON.stringify([seq, previous, payload]))
    .digest('hex');
}
function mismatch() {
  throw new HttpError(409, 'audit', 'No se ha podido verificar la integridad del registro.');
}

function prepareAuditPages(db, personal) {
  // La igualdad directa permite a SQLite usar el índice por cuenta para el listado y los recuentos.
  const actorFilter = personal ? "AND payload ->> '$.actor' = :actorLogin" : '';
  const matching = `FROM audit_entries WHERE seq <= :snapshot ${actorFilter} AND (:q = '' OR
    instr(fold_name(audit_title(payload ->> '$.operation') || char(10) ||
      audit_actor(payload ->> '$.actor') || char(10) || coalesce(payload ->> '$.actor','') ||
      char(10) || coalesce(payload ->> '$.target','') ||
      char(10) || coalesce(payload ->> '$.requestId','')), fold_name(:q)) > 0 OR '#' || seq = :q)`;
  const category = "audit_scope(payload ->> '$.operation', payload ->> '$.outcome')";
  const totals = db.prepare(
    `SELECT ${category} AS category, count(*) AS total ${matching} GROUP BY category`,
  );
  const history = db.prepare(`SELECT seq, payload ${matching} AND seq < :before
    AND (:scope = 'all' OR ${category} = :scope) ORDER BY seq DESC LIMIT :take`);
  return { totals, history };
}

export function prepareAuditVerification(db) {
  const chain = db.prepare('SELECT seq,payload,mac FROM audit_entries ORDER BY seq');
  const head = db.prepare('SELECT seq, head FROM audit_state WHERE id=1');
  return (key) => {
    let count = 0;
    let previous = seal(key, 0, '', 'Roams');
    const proofs = [];
    for (const row of chain.iterate()) {
      count++;
      if (row.seq !== count || seal(key, count, previous, row.payload) !== row.mac) mismatch();
      previous = row.mac;
      const { proof } = JSON.parse(row.payload);
      if (proof) proofs.push(proof);
    }
    const current = head.get();
    if (current?.seq !== count || current.head !== previous) mismatch();
    return { count, proofs };
  };
}

export function makeAudit(db) {
  const head = db.prepare('SELECT seq, head FROM audit_state WHERE id=1');
  const lastEntry = db.prepare('SELECT seq, mac FROM audit_entries ORDER BY seq DESC LIMIT 1');
  const insertEntry = db.prepare('INSERT INTO audit_entries VALUES(?,?,?)');
  const updateHead = db.prepare('UPDATE audit_state SET seq=?,head=? WHERE id=1');
  const verifyChain = prepareAuditVerification(db);
  const personalHead = db.prepare(
    "SELECT max(seq) AS seq FROM audit_entries WHERE payload ->> '$.actor' = ?",
  );
  const dataVersion = db.prepare('PRAGMA data_version');
  db.function('audit_scope', { deterministic: true }, auditScope);
  db.function('audit_title', { deterministic: true }, auditTitle);
  db.function('audit_actor', { deterministic: true }, auditActor);
  const personalPages = prepareAuditPages(db, true);
  const teamPages = prepareAuditPages(db, false);
  let verifiedVersion;
  let verifiedKey;
  return {
    active: () => Boolean(head.get()),
    initialize(key) {
      db.prepare('INSERT INTO audit_state VALUES(1,0,?)').run(seal(key, 0, '', 'Roams'));
    },
    append(key, event) {
      // SQLite cambia data_version cuando otra conexión confirma una escritura.
      if (verifiedKey !== key || verifiedVersion !== dataVersion.get().data_version)
        this.verify(key);
      const current = head.get();
      const last = lastEntry.get();
      if (
        !current ||
        (last?.seq ?? 0) !== current.seq ||
        (last?.mac ?? seal(key, 0, '', 'Roams')) !== current.head
      )
        mismatch();
      const seq = current.seq + 1;
      const payload = JSON.stringify({ at: new Date().toISOString(), ...event });
      const mac = seal(key, seq, current.head, payload);
      insertEntry.run(seq, payload, mac);
      updateHead.run(seq, mac);
    },
    verify(key) {
      const result = verifyChain(key);
      verifiedVersion = dataVersion.get().data_version;
      verifiedKey = key;
      return result;
    },
    page(before, { scope = 'all', q = '', limit = 40, snapshot, actorLogin = null } = {}) {
      const last = (actorLogin === null ? head.get() : personalHead.get(actorLogin))?.seq ?? 0;
      snapshot = Math.min(snapshot ?? last, last);
      const { totals, history } = actorLogin === null ? teamPages : personalPages;
      const filters = { snapshot, q };
      if (actorLogin !== null) filters.actorLogin = actorLogin;
      const counts = { all: 0, changes: 0, activity: 0, denied: 0 };
      for (const { category, total } of totals.all(filters)) {
        counts.all += total;
        if (Object.hasOwn(counts, category)) counts[category] = total;
      }
      const rows = history.all({ ...filters, before, scope, take: limit + 1 });
      const events = rows.slice(0, limit).map(({ seq, payload }) => {
        const { proof, ...event } = JSON.parse(payload);
        return {
          ...event,
          seq,
          title: auditTitle(event.operation),
          actorLabel: auditActor(event.actor),
          signed: Boolean(proof),
          digest: proof?.digest ?? event.confirmation?.digest,
        };
      });
      return { events, next: rows.length > limit ? events.at(-1).seq : null, snapshot, counts };
    },
  };
}
