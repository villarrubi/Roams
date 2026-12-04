CREATE TABLE admin_passkeys (
  login TEXT PRIMARY KEY REFERENCES staff_accounts (login),
  invitationHash TEXT,
  expiresAtMs INTEGER,
  credentialId TEXT UNIQUE,
  publicKey TEXT,
  counter INTEGER NOT NULL DEFAULT 0 CHECK (counter >= 0),
  CHECK (
    (
      invitationHash IS NOT NULL
      AND expiresAtMs IS NOT NULL
      AND credentialId IS NULL
      AND publicKey IS NULL
    )
    OR (
      invitationHash IS NULL
      AND expiresAtMs IS NULL
      AND credentialId IS NOT NULL
      AND publicKey IS NOT NULL
    )
  )
) STRICT;
