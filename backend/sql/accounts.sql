CREATE TABLE staff_accounts (
  login TEXT PRIMARY KEY,
  handle TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'sales', 'catalog', 'audit')),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  generation INTEGER NOT NULL DEFAULT 1,
  invitation TEXT,
  inviteUntil INTEGER,
  credentialId TEXT UNIQUE,
  publicKey TEXT,
  counter INTEGER NOT NULL DEFAULT 0
) STRICT;

CREATE TABLE audit_entries (seq INTEGER PRIMARY KEY, payload TEXT NOT NULL, mac TEXT NOT NULL) STRICT;

CREATE TABLE audit_state (id INTEGER PRIMARY KEY CHECK (id = 1), seq INTEGER NOT NULL, head TEXT NOT NULL) STRICT;

CREATE TRIGGER audit_no_update BEFORE
UPDATE ON audit_entries BEGIN
SELECT
  RAISE (ABORT, 'Registro de auditoría inmutable');

END;

CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_entries BEGIN
SELECT
  RAISE (ABORT, 'Registro de auditoría inmutable');

END;
