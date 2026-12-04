CREATE TABLE currency_rates (
  currencyCode TEXT PRIMARY KEY REFERENCES currencies (code) ON DELETE CASCADE CHECK (currencyCode <> 'EUR'),
  unitsPerEuro REAL NOT NULL CHECK (
    unitsPerEuro > 0
    AND unitsPerEuro <= 1.7976931348623157e308
  )
) STRICT;

CREATE TABLE deleted_customer_high_water (lastId INTEGER NOT NULL) STRICT;

INSERT INTO
  deleted_customer_high_water (lastId)
VALUES
  (0);

CREATE TRIGGER reserve_deleted_customer_id AFTER DELETE ON customers BEGIN
UPDATE deleted_customer_high_water
SET
  lastId = max(lastId, OLD.id);

END;
