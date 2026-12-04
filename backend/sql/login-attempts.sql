CREATE TABLE login_attempts (
  id TEXT PRIMARY KEY,
  accountKey TEXT NOT NULL,
  sourceKey TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'failed', 'cleared')),
  expiresAtMs INTEGER NOT NULL
) STRICT;

CREATE INDEX login_attempts_account ON login_attempts (accountKey, expiresAtMs);

CREATE INDEX login_attempts_source ON login_attempts (sourceKey, expiresAtMs);

CREATE INDEX login_attempts_expiry ON login_attempts (expiresAtMs);
