export function prepareCustomerInsert(db) {
  // Una ficha abierta antes de un borrado nunca debe apuntar a otra empresa tras un alta.
  const insert = db.prepare(`
    INSERT INTO customers (id, companyName, taxId, email, countryCode, planId)
    SELECT MAX((SELECT COALESCE(MAX(id), 0) FROM customers), lastId) + 1, ?, ?, ?, ?, ?
    FROM deleted_customer_high_water RETURNING id
  `);
  return ({ companyName, taxId, email, country, plan, planId }) => {
    const { id } = insert.get(companyName, taxId, email, country, planId);
    return { id, companyName, taxId, email, country, plan };
  };
}
