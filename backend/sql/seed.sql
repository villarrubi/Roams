INSERT INTO
  currencies (code, name, minorUnits)
VALUES
  ('EUR', 'Euro', 2),
  ('USD', 'Dólar estadounidense', 2),
  ('GBP', 'Libra esterlina', 2);

INSERT INTO
  tax_id_schemes (code, hint)
VALUES
  ('ES_NIF', 'DNI, NIE o NIF español.'),
  ('FR_SIREN', 'SIREN francés de nueve cifras.'),
  ('ALPHANUMERIC', 'Identificador fiscal alfanumérico.');

INSERT INTO
  countries (code, name, currencyCode, taxRate, taxIdScheme)
VALUES
  ('ES', 'España', 'EUR', 0.21, 'ES_NIF'),
  ('FR', 'Francia', 'EUR', 0.20, 'FR_SIREN');

INSERT INTO
  tariffs (id, name, firstUnitCents)
VALUES
  (1, 'Estándar', 1000);

INSERT INTO
  tariff_tiers (tariffId, fromUser, unitCents)
VALUES
  (1, 11, 800),
  (1, 51, 500);

INSERT INTO
  plans (id, name, tariffId)
VALUES
  (1, 'Esencial', 1),
  (2, 'Profesional', 1);
