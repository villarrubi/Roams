CREATE TABLE currencies (
  code TEXT PRIMARY KEY CHECK (code GLOB '[A-Z][A-Z][A-Z]'),
  name TEXT NOT NULL CHECK (trim(name) <> ''),
  minorUnits INTEGER NOT NULL CHECK (minorUnits BETWEEN 0 AND 4),
  CHECK (
    code <> 'EUR'
    OR minorUnits = 2
  )
) STRICT;

CREATE TRIGGER keep_billing_currency BEFORE DELETE ON currencies WHEN OLD.code = 'EUR' BEGIN
SELECT
  RAISE (ABORT, 'EUR es la moneda de facturación');

END;

CREATE TRIGGER keep_billing_currency_code BEFORE
UPDATE OF code ON currencies WHEN OLD.code = 'EUR'
AND NEW.code <> OLD.code BEGIN
SELECT
  RAISE (ABORT, 'EUR es la moneda de facturación');

END;

CREATE TABLE tax_id_schemes (code TEXT PRIMARY KEY, hint TEXT NOT NULL CHECK (trim(hint) <> '')) STRICT;

CREATE TABLE countries (
  code TEXT PRIMARY KEY CHECK (code GLOB '[A-Z][A-Z]'),
  name TEXT NOT NULL CHECK (trim(name) <> ''),
  currencyCode TEXT NOT NULL REFERENCES currencies (code),
  taxRate REAL NOT NULL CHECK (taxRate BETWEEN 0 AND 1.7976931348623157e308),
  taxIdScheme TEXT NOT NULL REFERENCES tax_id_schemes (code)
) STRICT;

CREATE TABLE tariffs (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE CHECK (
    name = trim(name)
    AND name <> ''
  ),
  firstUnitCents INTEGER NOT NULL CHECK (firstUnitCents BETWEEN 0 AND 9007199254740991)
) STRICT;

CREATE TABLE tariff_tiers (
  tariffId INTEGER NOT NULL REFERENCES tariffs (id) ON DELETE CASCADE,
  fromUser INTEGER NOT NULL CHECK (fromUser BETWEEN 2 AND 9007199254740991),
  unitCents INTEGER NOT NULL CHECK (unitCents BETWEEN 0 AND 9007199254740991),
  PRIMARY KEY (tariffId, fromUser)
) STRICT;

CREATE TABLE plans (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE CHECK (
    name = trim(name)
    AND name <> ''
  ),
  tariffId INTEGER NOT NULL REFERENCES tariffs (id)
) STRICT;

CREATE TABLE customers (
  id INTEGER PRIMARY KEY,
  companyName TEXT NOT NULL,
  taxId TEXT NOT NULL,
  email TEXT NOT NULL,
  countryCode TEXT NOT NULL REFERENCES countries (code),
  planId INTEGER NOT NULL REFERENCES plans (id)
) STRICT;

CREATE TABLE simulations (
  id INTEGER PRIMARY KEY,
  customerId INTEGER NOT NULL REFERENCES customers (id),
  createdAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  activeUsers INTEGER NOT NULL CHECK (activeUsers >= 0),
  storageGb REAL NOT NULL CHECK (storageGb >= 0),
  apiCalls INTEGER NOT NULL CHECK (apiCalls >= 0),
  taxRate REAL NOT NULL CHECK (taxRate >= 0)
) STRICT;

CREATE INDEX simulations_customer_history ON simulations (customerId, createdAt DESC, id DESC);

CREATE TABLE simulation_amounts (
  simulationId INTEGER NOT NULL REFERENCES simulations (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('base', 'tax')),
  amountCents INTEGER NOT NULL CHECK (amountCents >= 0),
  PRIMARY KEY (simulationId, kind)
) STRICT;
