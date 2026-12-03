import { expect, test } from '@playwright/test';

const exchangeUrl = 'https://open.er-api.com/v6/latest/EUR';
const quotes = (rates) => ({ result: 'success', base_code: 'EUR', rates });

async function checkWidth(page) {
  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
  expect(fits).toBe(true);
}

test('registra, busca por ambas claves, simula en tres divisas y recupera un guardado', async ({
  page,
}, testInfo) => {
  const companyName = `Taller Boreal ${testInfo.project.name}`;
  const siren = testInfo.project.name === 'movil' ? '732829320' : '422260208';
  await page.route(exchangeUrl, (route) =>
    route.fulfill({ json: quotes({ USD: 1.1, GBP: 0.85 }) }),
  );
  await page.goto('/');
  await checkWidth(page);
  await page.getByRole('link', { name: 'Nueva empresa' }).click();
  await page.locator('[name=companyName]').fill(companyName);
  await page.locator('[name=country]').selectOption('FR');
  await page.locator('[name=taxId]').fill('422260209');
  await page.locator('[name=email]').fill('comercial@example.test');
  await page.locator('[name=plan]').selectOption('Profesional');
  const register = page.getByRole('button', { name: 'Registrar empresa' });
  await register.click();
  await expect(page.locator('#taxId-error')).toContainText('control');
  await page.locator('[name=taxId]').fill(siren);
  await register.click();
  await expect(page.getByRole('heading', { name: companyName })).toBeVisible();
  await expect(page.getByText('Aún no hay simulaciones guardadas')).toBeVisible();
  await checkWidth(page);

  await page.getByRole('link', { name: 'Directorio de clientes' }).click();
  const search = page.getByRole('searchbox', { name: 'Buscar empresas' });
  await search.fill('sin coincidencias para este nombre');
  await expect(page.getByRole('heading', { name: 'Sin coincidencias' })).toBeVisible();
  for (const query of ['Boreal', siren]) {
    const updated = page.waitForResponse(
      (response) => new URL(response.url()).searchParams.get('q') === query,
    );
    await search.fill(query);
    await updated;
    await expect(page.getByRole('link', { name: companyName, exact: true })).toBeVisible();
  }
  await page.getByRole('link', { name: companyName, exact: true }).click();
  const users = page.locator('[name=activeUsers]');
  for (const [quantity, amount] of [
    [0, 0],
    [1, 10],
    [10, 100],
    [11, 108],
    [50, 420],
    [51, 425],
    [15, 140],
  ]) {
    await users.fill(String(quantity));
    await expect(page.locator('#base')).toHaveText(`${amount},00 €`);
  }
  const slider = page.getByRole('slider');
  await slider.focus();
  await slider.press('ArrowRight');
  await expect(users).toHaveValue('16');
  await expect(page.locator('#base')).toHaveText('148,00 €');
  await slider.press('ArrowLeft');
  await page.locator('[name=storageGb]').fill('2.5');
  await page.locator('[name=apiCalls]').fill('250');
  await expect(page.locator('#tax')).toHaveText('28,00 €');
  await expect(page.locator('#total')).toHaveText('168,00 €');
  const currency = page.locator('[name=currency]');
  await currency.selectOption('USD');
  await expect(page.locator('#total')).toContainText('184,80');
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/api/simulations') && r.status() === 201,
  );
  await page.getByRole('button', { name: 'Guardar simulación' }).click();
  expect(await (await response).json()).toMatchObject({
    baseCents: 14000,
    taxCents: 2800,
    totalCents: 16800,
    activeUsers: 15,
    storageGb: 2.5,
    apiCalls: 250,
  });
  const history = page.getByRole('region', { name: 'Historial de simulaciones' });
  await expect(history.getByRole('listitem')).toHaveCount(1);
  await expect(history).toContainText('184,80');
  await currency.selectOption('GBP');
  await expect(page.locator('#total')).toContainText('142,80');
  await expect(history).toContainText('142,80');
  await page.reload();
  await expect(history.getByRole('listitem')).toHaveCount(1);
  await expect(history).toContainText('15 usuarios');
  await expect(history).toContainText('2,5 GB');
  await expect(history).toContainText('250 llamadas');
  await expect(history).toContainText('168,00 €');
  await checkWidth(page);
});

test('mantiene el presupuesto en EUR durante la carga, el fallo y la recuperación parcial', async ({
  page,
  request,
}) => {
  const created = await request.post('/api/customers', {
    data: {
      companyName: 'Prueba de divisas',
      taxId: 'B12345674',
      email: 'ventas@example.test',
      country: 'ES',
      plan: 'Esencial',
    },
  });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  let release;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  let attempt = 0;
  await page.route(exchangeUrl, async (route) => {
    attempt += 1;
    if (attempt === 1) {
      await pending;
      return route.abort('failed');
    }
    return route.fulfill({ json: quotes(attempt === 2 ? { USD: 1.1 } : { USD: 1.1, GBP: 0.85 }) });
  });
  await page.goto(`/#/clientes/${id}`);
  await expect(page.getByText('Cargando tipos de cambio…')).toBeVisible();
  await expect(page.locator('#total')).toHaveText('169,40 €');
  release();
  await expect(page.getByText('Cambio no disponible para USD y GBP.')).toBeVisible();
  await page.locator('[name=activeUsers]').fill('-1');
  await expect(page.locator('#total')).toHaveText('—');
  await page.locator('[name=activeUsers]').fill('15');
  await page.getByRole('button', { name: 'Guardar simulación' }).click();
  await expect(page.getByText('Simulación guardada.')).toBeVisible();
  const retry = page.getByRole('button', { name: 'Reintentar' });
  await retry.click();
  await expect(page.getByText('Cambio no disponible para GBP.')).toBeVisible();
  await expect(page.locator('option[value=GBP]')).toBeDisabled();
  await page.locator('[name=currency]').selectOption('USD');
  await expect(page.locator('#total')).toContainText('186,34');
  await retry.click();
  await expect(page.locator('option[value=GBP]')).toBeEnabled();
  await expect(retry).toBeHidden();
});

test(
  'el directorio permite reintentar una consulta fallida',
  { tag: '@directorio' },
  async ({ page }) => {
    await page.route('**/api/customers?*', (route) => route.abort(), { times: 1 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Error al cargar las empresas' })).toBeVisible();
    const loaded = page.waitForResponse((r) => r.url().includes('/api/customers?') && r.ok());
    await page.getByRole('button', { name: 'Reintentar' }).click();
    await loaded;
    await expect(page.getByRole('heading', { name: 'Error al cargar las empresas' })).toHaveCount(
      0,
    );
  },
);
