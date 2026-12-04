CREATE TABLE password_reset_requests (accountKey TEXT NOT NULL, sourceKey TEXT NOT NULL, expiresAtMs INTEGER NOT NULL) STRICT;

CREATE INDEX reset_requests_account ON password_reset_requests (accountKey);

CREATE INDEX reset_requests_source ON password_reset_requests (sourceKey);

CREATE INDEX reset_requests_expiry ON password_reset_requests (expiresAtMs);

CREATE TABLE password_reset_tokens (
  digest TEXT PRIMARY KEY,
  login TEXT NOT NULL REFERENCES staff_accounts (login) ON DELETE CASCADE,
  generation INTEGER NOT NULL,
  expiresAtMs INTEGER NOT NULL
) STRICT;

CREATE INDEX reset_tokens_account ON password_reset_tokens (login);

CREATE INDEX reset_tokens_expiry ON password_reset_tokens (expiresAtMs);
