ALTER TABLE staff_accounts
ADD COLUMN passwordChangeRequired INTEGER NOT NULL DEFAULT 0 CHECK (passwordChangeRequired IN (0, 1));

CREATE TABLE staff_login_failures (
  login TEXT NOT NULL REFERENCES staff_accounts (login) ON DELETE CASCADE,
  failedAtMs INTEGER NOT NULL
) STRICT;

CREATE INDEX staff_login_failures_account ON staff_login_failures (login, failedAtMs);

CREATE INDEX staff_login_failures_time ON staff_login_failures (failedAtMs);
