CREATE INDEX customers_country_tax_id ON customers (countryCode, taxId);

CREATE INDEX customers_company_name ON customers (companyName);

CREATE INDEX customers_plan ON customers (planId);

CREATE INDEX plans_tariff ON plans (tariffId);

CREATE INDEX staff_admin_logins ON staff_roles (login)
WHERE
  role = 'admin';
