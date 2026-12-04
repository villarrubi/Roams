CREATE TABLE staff_roles (
  login TEXT NOT NULL REFERENCES staff_accounts (login),
  role TEXT NOT NULL CHECK (role IN ('admin', 'sales', 'catalog', 'audit')),
  PRIMARY KEY (login, role)
) STRICT;

INSERT INTO
  staff_roles (login, role)
SELECT
  login,
  role
FROM
  staff_accounts;

ALTER TABLE staff_accounts
DROP COLUMN role;
