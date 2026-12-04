CREATE TABLE staff_addresses (
  login TEXT PRIMARY KEY REFERENCES staff_accounts (login),
  email TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK (length(email) BETWEEN 3 AND 254)
) STRICT;

INSERT INTO
  staff_addresses (login, email)
SELECT
  login,
  replace(login, '.demo', '') || '@roams.test'
FROM
  staff_accounts;
