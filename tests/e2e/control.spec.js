import { expect, test } from '@playwright/test';

test('el panel valida la empresa, bloquea el borrado de un país en uso y confirma el historial afectado', async ({
  page,
}, testInfo) => {
  const code = testInfo.project.name === 'movil' ? 'NZ' : 'IE';
  const name = `Oficina <i>Sur</i> "D'Or" ${code}`;
  const country = `Zona de pruebas ${code}`;
  const button = (label) => page.getByRole('button', { name: label, exact: true });
  const record = (label) => page.getByRole('listitem').filter({ hasText: label });
  await page.goto('/#/control');
  await page.getByLabel('Clave de administración').fill(process.env.ROAMS_E2E_PASSWORD);
  await button('Entrar').click();
  await button('Países').click();
  await button('Añadir país').click();
  await page.getByLabel('Código de país').fill(code);
  await page.getByLabel('Nombre', { exact: true }).fill(country);
  await page.getByLabel('Moneda principal').selectOption('EUR');
  await page.getByLabel('Impuesto (%)').fill('7.5');
  await button('Guardar cambios').click();
  await expect(record(country)).toBeVisible();
  await button('Empresas').click();
  await button('Añadir empresa').click();
  await page.getByLabel('Razón social').fill(name);
  await page.getByLabel('País', { exact: true }).selectOption(code);
  await page.getByLabel('Identificador fiscal').fill('A0123');
  await page.getByLabel('Correo de contacto').fill('ventas@dominio');
  await button('Guardar cambios').click();
  await expect(page.locator('#email-error')).toContainText('dominio válido');
  await page.locator('[name=email]').fill('ventas@example.test');
  await button('Guardar cambios').click();
  await expect(record(name).locator('strong')).toHaveText(name);
  await expect(record(name).locator('i')).toHaveCount(0);
  await record(name).getByRole('button', { name: 'Editar' }).click();
  await expect(page.getByLabel('Razón social')).toHaveValue(name);
  await page.getByLabel('Razón social').fill(`${name} Norte`);
  await button('Guardar cambios').click();
  await expect(record(name)).toContainText('Norte');
  const found = await page.request.get('/api/customers', { params: { q: name } });
  const [customer] = await found.json();
  expect(
    (
      await page.request.post('/api/simulations', {
        data: { customerId: customer.id, activeUsers: 1, storageGb: 0, apiCalls: 0 },
      })
    ).status(),
  ).toBe(201);
  await button('Países').click();
  await record(country).getByRole('button', { name: 'Eliminar' }).click();
  await button('Confirmar eliminación').click();
  await expect(page.getByRole('alert')).toContainText('Otro registro utiliza');
  await button('Volver al listado').click();
  await button('Empresas').click();
  await record(name).getByRole('button', { name: 'Eliminar' }).click();
  await expect(page.getByText(/También se eliminarán/)).toContainText('(1)');
  await button('Confirmar eliminación').click();
  await expect(page.getByText('Registro eliminado.')).toBeVisible();
  expect((await page.request.get(`/api/customers/${customer.id}`)).status()).toBe(404);
  await button('Países').click();
  await record(country).getByRole('button', { name: 'Eliminar' }).click();
  await button('Confirmar eliminación').click();
  await expect(page.getByText('Registro eliminado.')).toBeVisible();
  await expect(record(country)).toHaveCount(0);
});

test('el panel administra tramos y divisas y conserva el cambio manual al fallar el proveedor', async ({
  page,
}, testInfo) => {
  const mobile = testInfo.project.name === 'movil';
  const currency = mobile ? 'AUD' : 'CAD';
  const tariff = `Tarifa de control ${testInfo.project.name}`;
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Administración' })).toHaveCount(0);
  await page.goto('/#/control');
  await page.getByLabel('Clave de administración').fill(process.env.ROAMS_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByRole('button', { name: 'Tarifas', exact: true }).click();
  await page.getByRole('button', { name: 'Añadir tarifa' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill(tariff);
  await page.getByLabel('Precio por usuario (€)', { exact: true }).fill('12.50');
  await page.getByRole('button', { name: 'Añadir tramo' }).click();
  await page.getByLabel('Desde el usuario').nth(1).fill('1');
  await page.getByLabel('Precio por usuario (€)', { exact: true }).nth(1).fill('9');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.locator('[name="tiers.1.fromUser"]')).toHaveAttribute('aria-invalid', 'true');
  await page.locator('[name="tiers.1.fromUser"]').fill('6');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('Cambios guardados.')).toBeVisible();
  const tariffRow = page.getByRole('listitem').filter({ hasText: tariff });
  await tariffRow.getByRole('button', { name: 'Editar' }).click();
  await expect(page.getByLabel('Precio por usuario (€)', { exact: true }).nth(1)).toHaveValue(
    '9.00',
  );
  await page.getByRole('button', { name: 'Quitar tramo' }).click();
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(tariffRow).toContainText('1 tramo');
  await page.getByRole('button', { name: 'Monedas', exact: true }).click();
  await page.getByRole('button', { name: 'Añadir moneda' }).click();
  await page.getByLabel('Código de moneda').fill(currency);
  await page.getByLabel('Nombre', { exact: true }).fill(`${currency} de prueba`);
  await page.getByLabel('Cambio manual').fill('1.50');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  const currencyRow = page.getByRole('listitem').filter({ hasText: `${currency} de prueba` });
  await expect(currencyRow).toContainText('Cambio manual');
  const commercial = await page.context().newPage();
  const company = await commercial.request.post('/api/customers', {
    data: {
      companyName: `Ficha del control ${currency}`,
      taxId: '422260208',
      country: 'FR',
      plan: 'Esencial',
      email: 'ventas@example.test',
    },
  });
  await commercial.route('https://open.er-api.com/**', (r) => r.abort());
  await commercial.goto(`/#/clientes/${(await company.json()).id}`);
  await expect(commercial.getByText(/Cambio no disponible/)).toBeVisible();
  await commercial.getByLabel('Divisa de visualización').selectOption(currency);
  await expect(commercial.locator('#total')).toContainText('252,00');
  await commercial.close();
  await currencyRow.getByRole('button', { name: 'Editar' }).click();
  await page.getByLabel('Cambio manual').fill('');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(currencyRow).toContainText('Cambio automático');
  await currencyRow.getByRole('button', { name: 'Eliminar' }).click();
  await page.getByRole('button', { name: 'Volver al listado' }).click();
  await expect(currencyRow).toBeVisible();
  await currencyRow.getByRole('button', { name: 'Eliminar' }).click();
  await page.getByRole('button', { name: 'Confirmar eliminación' }).click();
  await expect(page.getByText('Registro eliminado.')).toBeVisible();
  await expect(currencyRow).toHaveCount(0);
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByLabel('Clave de administración')).toBeVisible();
});
