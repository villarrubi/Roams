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
  await expect(page.locator('[data-rates-status]')).toContainText('USD');
  await expect(page.locator('[data-rates-status]')).toContainText('GBP');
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

test('el catálogo configura los planes, sus tramos, los países y las unidades monetarias', async ({
  page,
}) => {
  const tiers = [
    { fromUser: 1, unitCents: 777 },
    { fromUser: 3, unitCents: 480 },
  ];
  const catalog = {
    countries: [
      {
        code: 'JP',
        name: 'Japón',
        currencyCode: 'JPY',
        taxRate: 0.1,
        taxIdScheme: 'ALPHANUMERIC',
        taxIdHint: 'Introduce el identificador de registro japonés.',
      },
    ],
    currencies: [
      { code: 'EUR', name: 'Euro', minorUnits: 2 },
      { code: 'JPY', name: 'Yen', minorUnits: 0 },
    ],
    plans: [
      { id: 1, name: 'Equipo', tariffId: 8 },
      { id: 2, name: 'Equipo Plus', tariffId: 8 },
    ],
    tariffs: [{ id: 8, name: 'Tarifa compartida', tiers }],
  };
  const company = {
    id: 98,
    companyName: 'Clínica del Este',
    taxId: 'JP98',
    email: 'ventas@example.test',
    country: 'JP',
    plan: 'Equipo Plus',
  };
  const detail = {
    ...company,
    pricingTiers: tiers,
    taxRate: 0.1,
    simulations: [
      {
        id: 5,
        customerId: 98,
        createdAt: '2026-01-05T12:00:00.000Z',
        activeUsers: 1,
        storageGb: 0,
        apiCalls: 0,
        baseCents: 1000,
        taxRate: 0.1,
        taxCents: 100,
        totalCents: 1100,
      },
    ],
  };
  await page.route('**/api/catalog', (route) => route.fulfill({ json: catalog }));
  await page.route('**/api/catalog', (route) => route.abort(), { times: 1 });
  await page.route('**/api/customers', (route) => route.fulfill({ status: 201, json: company }));
  await page.route('**/api/customers/98', (route) => route.fulfill({ json: detail }));
  await page.route(exchangeUrl, (route) => route.fulfill({ json: quotes({ JPY: 10 }) }));

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'No se pudo cargar el catálogo' })).toBeVisible();
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByRole('heading', { name: 'Tarifa compartida' })).toHaveCount(1);
  const tariffs = page.getByRole('complementary', { name: 'Tarifas mensuales' });
  await expect(tariffs).toContainText('Equipo · Equipo Plus');
  await expect(tariffs).toContainText('Usuarios 1–2');
  await expect(tariffs).toContainText('7,77 €');
  await expect(tariffs).toContainText('Desde el usuario 3');
  await expect(tariffs).toContainText('4,80 €');
  await page.getByRole('link', { name: 'Nueva empresa' }).click();
  await expect(page.locator('[name=country] option')).toHaveText('Japón');
  await expect(page.locator('#taxId-hint')).toHaveText(catalog.countries[0].taxIdHint);
  await expect(page.locator('[name=plan] option')).toHaveText(['Equipo', 'Equipo Plus']);
  await page.locator('[name=companyName]').fill(company.companyName);
  await page.locator('[name=taxId]').fill(company.taxId);
  await page.locator('[name=email]').fill(company.email);
  await page.locator('[name=plan]').selectOption(company.plan);
  const submitted = page.waitForRequest(
    (r) => r.method() === 'POST' && r.url().endsWith('/api/customers'),
  );
  await page.getByRole('button', { name: 'Registrar empresa' }).click();
  expect((await submitted).postDataJSON()).toMatchObject({ country: 'JP', plan: 'Equipo Plus' });
  await expect(page.getByRole('region', { name: 'Datos de la empresa' })).toContainText(
    'Yen (JPY)',
  );
  await page.locator('[name=activeUsers]').fill('3');
  await expect(page.locator('#base')).toHaveText('20,34 €');
  await expect(page.locator('#total')).toHaveText('22,37 €');
  await page.locator('[name=currency]').selectOption('JPY');
  const yen = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'JPY' });
  await expect(page.locator('#total')).toHaveText(yen.format(224));
  await expect(page.getByRole('region', { name: 'Historial de simulaciones' })).toContainText(
    yen.format(110),
  );
  tiers[0].unitCents = 355;
  await page.getByRole('link', { name: 'Directorio de clientes' }).click();
  await expect(tariffs).toContainText('3,55 €');
});

test('una tarifa modificada exige revisar el importe antes de guardar', async ({ page }) => {
  const customer = {
    id: 64,
    companyName: 'Prueba de actualización',
    country: 'FR',
    plan: 'Esencial',
    taxId: '422260208',
    email: 'ventas@example.test',
    simulations: [],
    taxRate: 0.2,
    pricingTiers: [{ fromUser: 1, unitCents: 500 }],
  };
  let visits = 0;
  await page.route('**/api/customers/64', (route) => {
    visits++;
    if (visits === 2) return route.abort();
    if (visits > 2) {
      customer.taxRate = 0.1;
      customer.pricingTiers[0].unitCents = 600;
    }
    return route.fulfill({ json: customer });
  });
  const attempts = [];
  await page.route('**/api/simulations', (route) => {
    const body = route.request().postDataJSON();
    attempts.push(body.expectedQuote);
    if (body.expectedQuote.baseCents === 1000) {
      return route.fulfill({
        status: 409,
        json: { errors: [{ field: 'pricing', message: 'El presupuesto ha cambiado.' }] },
      });
    }
    return route.fulfill({
      status: 201,
      json: {
        ...body,
        id: 22,
        createdAt: '2026-01-05T12:00:00.000Z',
        taxRate: 0.1,
        baseCents: 1200,
        taxCents: 120,
        totalCents: 1320,
      },
    });
  });
  await page.route(exchangeUrl, (route) =>
    route.fulfill({ json: quotes({ USD: 1.1, GBP: 0.85 }) }),
  );
  await page.goto('/#/clientes/64');
  await page.locator('[name=activeUsers]').fill('2');
  await page.locator('[name=storageGb]').fill('1.5');
  await page.locator('[name=apiCalls]').fill('25');
  await expect(page.locator('#total')).toHaveText('12,00 €');
  const save = page.getByRole('button', { name: 'Guardar simulación' });
  await save.click();
  await expect(page.getByRole('alert')).toContainText('no se ha guardado la simulación');
  await save.click();
  await expect(page.getByRole('alert')).toContainText('Revisa el presupuesto actualizado');
  await expect(page.locator('#total')).toHaveText('13,20 €');
  await expect(page.locator('[name=storageGb]')).toHaveValue('1.5');
  await expect(page.locator('[name=apiCalls]')).toHaveValue('25');
  const history = page.getByRole('region', { name: 'Historial de simulaciones' });
  await expect(history.getByRole('listitem')).toHaveCount(0);
  await save.click();
  await expect(history.getByRole('listitem')).toHaveCount(1);
  await expect(history).toContainText('13,20 €');
  expect(attempts).toEqual([
    { baseCents: 1000, taxRate: 0.2 },
    { baseCents: 1000, taxRate: 0.2 },
    { baseCents: 1200, taxRate: 0.1 },
  ]);
});
