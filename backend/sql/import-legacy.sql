INSERT INTO
  customers (id, companyName, taxId, email, countryCode, planId)
SELECT
  c.id,
  c.companyName,
  c.taxId,
  c.email,
  c.country,
  (
    SELECT
      p.id
    FROM
      plans AS p
    WHERE
      p.name = c.plan
  )
FROM
  legacy_customers AS c;

INSERT INTO
  simulations (id, customerId, createdAt, activeUsers, storageGb, apiCalls, taxRate)
SELECT
  id,
  customerId,
  createdAt,
  activeUsers,
  storageGb,
  apiCalls,
  taxRate
FROM
  legacy_simulations;

INSERT INTO
  simulation_amounts (simulationId, kind, amountCents)
SELECT
  id,
  'base',
  baseCents
FROM
  legacy_simulations
UNION ALL
SELECT
  id,
  'tax',
  taxCents
FROM
  legacy_simulations;

DROP TABLE legacy_simulations;

DROP TABLE legacy_customers;
