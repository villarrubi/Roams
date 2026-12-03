CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY,
  companyName TEXT NOT NULL,
  taxId TEXT NOT NULL,
  email TEXT NOT NULL,
  country TEXT NOT NULL,
  plan TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS simulations (
  id INTEGER PRIMARY KEY,
  customerId INTEGER NOT NULL REFERENCES customers (id),
  createdAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  activeUsers INTEGER NOT NULL CHECK (activeUsers >= 0),
  storageGb REAL NOT NULL CHECK (storageGb >= 0),
  apiCalls INTEGER NOT NULL CHECK (apiCalls >= 0),
  taxRate REAL NOT NULL CHECK (taxRate >= 0),
  baseCents INTEGER NOT NULL CHECK (baseCents >= 0),
  taxCents INTEGER NOT NULL CHECK (taxCents >= 0),
  totalCents INTEGER NOT NULL CHECK (totalCents = baseCents + taxCents)
) STRICT;

CREATE INDEX IF NOT EXISTS simulations_customer_history ON simulations (customerId, createdAt DESC, id DESC);
