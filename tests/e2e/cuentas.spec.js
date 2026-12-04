import { test, expect } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer, request as proxyRequest } from 'node:http';
import { createApi } from '../../backend/api.js';
import { openStore } from '../../backend/store.js';
import { makeStaffVerifier } from '../../backend/admin-password.js';
import { demoAccounts } from '../../backend/staff-store.js';
import { recoveryNotice } from '../../shared/password-recovery.js';

test('el formulario de acceso rechaza una redirección antes de reenviar los datos', async ({
  page,
  baseURL,
}) => {
  const origin = new URL(baseURL).origin;
  const destination = `${origin}/api/otro-acceso`;
  const forwarded = [];
  page.on('request', (request) => {
    if (request.url() === destination) forwarded.push(request.method());
  });
  await page.route('**/api/auth/mode', (route) => route.fulfill({ json: { named: true, origin } }));
  await page.route('**/api/auth/login', (route) =>
    route.fulfill({ status: 307, headers: { Location: destination } }),
  );
  await page.goto('/#/control');
  await page.getByLabel('Correo electrónico').fill('prueba@example.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('valor-de-prueba');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toContainText('No se pudo conectar con la API');
  expect(forwarded).toEqual([]);
});

test('el acceso exige cambiar la contraseña después de cinco fallos y vuelve al formulario de entrada', async ({
  page,
  baseURL,
}) => {
  const origin = new URL(baseURL).origin;
  const store = openStore(':memory:');
  const key = randomBytes(32).toString('hex');
  const password = `Aa1!${randomBytes(18).toString('hex')}`;
  const next = `Bb2!${randomBytes(18).toString('hex')}`;
  const verifier = await makeStaffVerifier(password);
  const email = 'prueba@example.test';
  store.write(() => {
    store.audit.initialize(key);
    const login = store.staff.createAccount(email, ['audit'], verifier);
    for (let i = 0; i < 4; i++) store.staff.noteFailedLogin(store.staff.get(login));
  });
  const server = createApi(store, () => {}, null, { key, origin }).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    await page.route('**/api/**', async (route) => {
      const { pathname, search } = new URL(route.request().url());
      const url = `http://127.0.0.1:${server.address().port}${pathname.slice(4)}${search}`;
      await route.fulfill({ response: await route.fetch({ url }) });
    });
    await page.goto('/#/control');
    await page.getByLabel('Correo electrónico').fill(email);
    const current = page.getByLabel('Contraseña', { exact: true });
    const enter = page.getByRole('button', { name: 'Entrar', exact: true });
    await current.fill('incorrecta');
    await enter.click();
    await expect(page.getByRole('alert')).toHaveText('El correo o la contraseña son incorrectos.');
    await current.fill(password);
    await enter.click();
    await expect(
      page.getByRole('heading', { name: 'Cambio de contraseña obligatorio' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Mi perfil' })).toHaveCount(0);
    await page.getByLabel('Nueva contraseña', { exact: true }).fill(next);
    await page.getByLabel('Repite la nueva contraseña').fill(next);
    await page.getByRole('button', { name: 'Guardar contraseña' }).click();
    await expect(page.getByRole('status')).toContainText('Contraseña actualizada');
    await page.getByLabel('Correo electrónico').fill(email);
    await current.fill(next);
    await enter.click();
    await expect(page.getByRole('link', { name: 'Mi perfil' })).toBeVisible();
  } finally {
    await page.unrouteAll({ behavior: 'wait' });
    await new Promise((resolve) => server.close(resolve));
    store.close();
  }
});

test('cuatro cuentas entran con correo y contraseña y solo pueden actuar dentro de su perfil', async ({
  page,
  context,
}) => {
  const store = openStore(':memory:');
  const key = randomBytes(32).toString('hex');
  const passwords = {};
  store.write(() => {
    store.audit.initialize(key);
    store.staff.initialize();
  });
  for (const [login] of demoAccounts) {
    passwords[login] = `Az9!${randomBytes(18).toString('base64url')}`;
    const verifier = await makeStaffVerifier(passwords[login]);
    store.write(() => store.staff.setPassword(login, verifier, store.staff.get(login).generation));
  }
  const code = store.write(() => store.passkeys.invite(store.staff.get('alba.demo')));
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  let api;
  const web = createServer((req, res) => {
    if (req.url.startsWith('/api/')) {
      req.url = req.url.slice(4);
      api.emit('request', req, res);
      return;
    }
    const proxy = proxyRequest(new URL(req.url, 'http://127.0.0.1:4312'), (upstream) => {
      res.writeHead(upstream.statusCode, upstream.headers);
      upstream.pipe(res);
    });
    proxy.on('error', () => {
      res.writeHead(502);
      res.end();
    });
    req.pipe(proxy);
  });
  web.listen(0, '127.0.0.1');
  await once(web, 'listening');
  const origin = `http://localhost:${web.address().port}`;
  const inbox = [];
  api = createApi(
    store,
    () => {},
    null,
    { key, origin },
    {
      send: async (email, url) => inbox.push({ email, url }),
    },
  );
  const panel = `${origin}/#/control`;
  const send = (path, method, token, data, extra = {}) =>
    context.request.fetch(`${origin}/api${path}`, {
      method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra },
      data,
    });
  const auth = (admin = false) =>
    page.waitForResponse(
      (r) => r.url().endsWith(admin ? '/auth/passkey/login' : '/auth/login') && r.status() === 200,
    );
  async function approveAs(login) {
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Contraseña actual').fill(passwords[login]);
    await dialog.getByRole('button', { name: 'Confirmar', exact: true }).click();
  }
  try {
    for (const path of ['/auth/me', '/auth/me/audit'])
      expect((await send(path, 'GET')).status()).toBe(401);
    expect((await send('/customers', 'GET')).status()).toBe(401);
    expect((await send('/admin/session', 'POST', null, { password: 'invalida' })).status()).toBe(
      401,
    );
    expect(
      (
        await send('/auth/login', 'POST', null, { email: 'sin-dominio', password: 'incorrecta' })
      ).status(),
    ).toBe(422);
    for (const email of ['nadie@roams.com', 'diego@roams.com']) {
      const response = await send('/auth/login', 'POST', null, {
        email,
        password: passwords['alba.demo'],
      });
      expect(response.status()).toBe(401);
      expect((await response.json()).errors[0].message).toBe(
        'El correo o la contraseña son incorrectos.',
      );
    }
    expect((await send('/auth/finish', 'POST', null, {})).status()).toBe(401);
    await page.goto(panel);
    await expect(page.getByRole('heading', { name: 'Acceso al equipo' })).toBeVisible();
    // Una pestaña abierta antes de recompilar puede recibir HTML al pedir un módulo retirado.
    const retiredScripts = '**/assets/*.js';
    await page.route(retiredScripts, (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
    );
    for (const [login, role] of demoAccounts) {
      const email = store.staff.get(login).email;
      await page.getByLabel('Correo electrónico').fill(email.toUpperCase());
      await page.getByLabel('Contraseña', { exact: true }).fill(passwords[login]);
      if (role === 'admin') {
        await page.getByRole('button', { name: 'Entrar', exact: true }).click();
        await expect(page.getByRole('alert')).toContainText('código de vinculación');
        await expect(page.getByRole('link', { name: 'Mi perfil' })).toHaveCount(0);
        await page.getByLabel('Código de vinculación').fill(code);
      }
      const enrolled = auth(role === 'admin');
      await page.getByRole('button', { name: 'Entrar', exact: true }).click();
      const response = await enrolled;
      expect(response.status(), await response.text()).toBe(200);
      const { token } = await response.json();
      if (role === 'admin') {
        const replay = await send(
          '/auth/passkey/login',
          'POST',
          null,
          response.request().postDataJSON(),
        );
        expect(replay.status()).toBe(403);
        expect((await replay.json()).token).toBeUndefined();
      }
      const signOut = page.getByRole('button', { name: `Salir · ${login}` });
      await expect(signOut).toBeVisible();
      expect(store.staff.get(login).passwordVerifier).not.toContain(passwords[login]);
      const state = await (await send('/admin/data', 'GET', token)).json();
      if (role === 'admin') {
        await expect(
          page.getByRole('heading', { name: 'Administración', exact: true }),
        ).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Acceso al equipo' })).toHaveCount(0);
        await page.unroute(retiredScripts);
        const newEmail = 'cuenta.nueva@example.test';
        const newPassword = `Az9!${randomBytes(20).toString('hex')}`;
        expect(
          (
            await send('/admin/accounts', 'POST', token, {
              email: newEmail,
              password: newPassword,
              roles: ['admin'],
            })
          ).status(),
        ).toBe(403);
        await expect(page.getByRole('button', { name: 'Empresas', exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Auditoría', exact: true })).toBeVisible();
        await page.getByRole('button', { name: 'Cuentas y roles' }).click();
        await page.getByRole('button', { name: 'Crear cuenta' }).click();
        await page.getByLabel('Correo electrónico').fill(newEmail);
        await page.getByLabel('Contraseña inicial').fill(newPassword);
        await page.getByRole('button', { name: 'Guardar cuenta' }).click();
        await expect(page.getByRole('alert')).toContainText('Selecciona uno o varios roles');
        await page.getByLabel('Comercial', { exact: true }).check();
        await page.getByLabel('Auditoría', { exact: true }).check();
        await page.getByRole('button', { name: 'Guardar cuenta' }).click();
        await approveAs(login);
        await expect(page.getByRole('status')).toContainText(`Cuenta creada para ${newEmail}`);
        const addedForm = page
          .locator('form')
          .filter({ has: page.getByText(newEmail, { exact: true }) });
        await expect(addedForm.getByLabel('Comercial')).toBeChecked();
        await expect(addedForm.getByLabel('Auditoría')).toBeChecked();
        const newSession = await send('/auth/login', 'POST', null, {
          email: newEmail,
          password: newPassword,
        });
        expect(newSession.status()).toBe(200);
        const session = await newSession.json();
        expect(session.roles).toEqual(['audit', 'sales']);
        expect(
          (
            await send('/admin/accounts', 'POST', session.token, {
              email: newEmail,
              roles: ['admin'],
            })
          ).status(),
        ).toBe(403);
        const { events } = await (await send('/admin/audit', 'GET', token)).json();
        const created = events.find(
          (event) => event.operation === 'crear_cuenta' && event.target === session.login,
        );
        expect(created).toMatchObject({
          actor: login,
          current: { roles: session.roles },
          confirmation: { method: 'password+webauthn' },
        });
        expect(created).not.toHaveProperty('digest');
        expect(JSON.stringify(events)).not.toContain(newEmail);
        expect(JSON.stringify(events)).not.toContain(newPassword);
      }
      if (role === 'sales') {
        expect(state.accounts).toBeUndefined();
        expect(
          (
            await send('/admin/accounts/bruno.demo/roles', 'PUT', token, { roles: ['admin'] })
          ).status(),
        ).toBe(403);
        expect(state.customers).toBeDefined();
        expect((await send('/admin/tariffs', 'POST', token, {})).status()).toBe(403);
        expect((await send('/admin/customers/1', 'DELETE', token)).status()).toBe(403);
        await expect(page.getByRole('button', { name: 'Tarifas', exact: true })).toHaveCount(0);
      }
      if (role === 'catalog') {
        expect(state.customers).toBeUndefined();
        expect((await send('/customers', 'GET', token)).status()).toBe(403);
        expect((await send('/admin/audit', 'GET', token)).status()).toBe(403);
        const tariff = { name: 'Tarifa de prueba', tiers: [{ fromUser: 1, unitCents: 1650 }] };
        expect((await send('/admin/tariffs', 'POST', token, tariff)).status()).toBe(403);
        await page.getByRole('button', { name: 'Añadir tarifa' }).click();
        await page.locator('[name=name]').fill(tariff.name);
        await page.locator('[name="tiers.0.unitCents"]').fill('16.50');
        await page.route(
          '**/api/admin/tariffs',
          async (route) => {
            await route.continue({
              postData: JSON.stringify({ ...tariff, name: 'Otra propuesta' }),
            });
          },
          { times: 1 },
        );
        await page.getByRole('button', { name: 'Guardar cambios' }).click();
        await approveAs(login);
        await expect(page.getByRole('alert')).toContainText('Confirma esta operación');
        expect(store.catalog().tariffs.some((row) => row.name === 'Otra propuesta')).toBe(false);
        const mutation = page.waitForRequest(
          (r) => r.url().endsWith('/admin/tariffs') && r.method() === 'POST',
        );
        await page.getByRole('button', { name: 'Guardar cambios' }).click();
        await approveAs(login);
        await expect(page.getByText('Cambios guardados.')).toBeVisible();
        const previous = await mutation;
        const approval = await previous.headerValue('x-roams-approval');
        expect(
          (
            await send('/admin/tariffs', 'POST', token, tariff, { 'X-Roams-Approval': approval })
          ).status(),
        ).toBe(403);
        expect(store.catalog().tariffs.find((t) => t.name === tariff.name)?.tiers).toEqual(
          tariff.tiers,
        );
      }
      if (role === 'audit') {
        expect(state).toEqual({});
        expect((await send('/admin/tariffs', 'POST', token, {})).status()).toBe(403);
        const search = page.getByRole('searchbox');
        await expect(page.getByRole('button', { name: /^Cambios/, pressed: true })).toBeVisible();
        await search.fill('alta de tarifa');
        const tariffRow = page.locator('.audit-event').filter({ hasText: 'carla.demo' });
        await expect(tariffRow).toHaveCount(1);
        await expect(tariffRow.getByRole('table')).toBeHidden();
        await tariffRow.locator('summary').click();
        await expect(tariffRow.getByRole('table')).toContainText('16,50');
        await search.fill('sin coincidencias');
        await expect(page.getByText('No hay coincidencias en esta vista.')).toBeVisible();
        await page.getByRole('button', { name: 'Borrar búsqueda' }).click();
        await page.getByRole('button', { name: /^Accesos y consultas/ }).click();
        await expect(page.locator('.audit-event')).toHaveCount(8);
        const firstEntry = page.locator('.audit-event').first();
        const firstText = await firstEntry.textContent();
        await page.getByRole('button', { name: 'Más antiguos' }).click();
        await expect(page.locator('[data-range]')).toHaveText(/^9–/);
        await page.getByRole('button', { name: 'Más recientes' }).click();
        await expect(firstEntry).toHaveText(firstText);
        await page.getByRole('button', { name: /^Rechazados/ }).click();
        await expect(page.locator('.audit-event').first().locator('summary')).toContainText(
          'Rechazado',
        );
        for (const query of ['limit=0', 'before=-1', 'scope=invalid', 'snapshot=abc']) {
          expect((await send(`/admin/audit?${query}`, 'GET', token)).status()).toBe(422);
        }
        await page.getByRole('button', { name: 'Verificar integridad' }).click();
        await expect(page.getByRole('status')).toContainText('Firmas históricas con llave: 0');
        const { events } = await (await send('/admin/audit', 'GET', token)).json();
        expect(
          events.find((e) => e.operation === 'admin_POST_tariffs' && e.outcome === 'ok'),
        ).toMatchObject({
          actor: 'carla.demo',
          signed: false,
          confirmation: { method: 'password' },
          current: { tiers: [{ fromUser: 1, unitCents: 1650 }] },
        });
      }
      await page.getByRole('link', { name: 'Mi perfil' }).click();
      await expect(page).toHaveURL(`${origin}/#/perfil`);
      await expect(page.getByRole('heading', { name: 'Mi actividad' })).toBeVisible();
      await expect(page.getByText(email, { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: /^Todo/, pressed: true })).toBeVisible();
      await expect(page.locator('.audit-event').first()).toBeVisible();
      await expect(page.getByRole('button', { name: 'Verificar integridad' })).toHaveCount(0);
      const personal = await (await send('/auth/me', 'GET', token)).json();
      expect(personal).toEqual({ email, roles: [role], login });
      const history = await (
        await send('/auth/me/audit?actorLogin=otra.cuenta', 'GET', token)
      ).json();
      expect(history.events.length).toBeGreaterThan(0);
      expect(history.events.every((event) => event.actor === login)).toBe(true);
      await page.getByRole('link', { name: 'Control' }).click();
      await signOut.click();
      await expect(page.getByRole('heading', { name: 'Acceso al equipo' })).toBeVisible();
      expect((await send('/admin/data', 'GET', token)).status()).toBe(401);
    }
    await page.getByLabel('Correo electrónico').fill('bruno@roams.com');
    await page.getByLabel('Contraseña', { exact: true }).fill(passwords['bruno.demo']);
    const formerLogin = auth();
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    const formerToken = (await (await formerLogin).json()).token;
    await expect(page.getByRole('button', { name: 'Salir · bruno.demo' })).toBeVisible();
    await page.reload();
    await page.getByLabel('Correo electrónico').fill('alba@roams.com');
    await page.getByLabel('Contraseña', { exact: true }).fill(passwords['alba.demo']);
    const logged = auth(true);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    const { token } = await (await logged).json();
    await expect(page.getByRole('button', { name: 'Salir · alba.demo' })).toBeVisible();
    await page.getByRole('button', { name: 'Cuentas y roles' }).click();
    const alba = page
      .locator('form')
      .filter({ has: page.getByText('alba@roams.com', { exact: true }) });
    await alba.getByLabel('Comercial').check();
    await alba.getByLabel('Administración maestra').uncheck();
    await alba.getByRole('button', { name: 'Guardar roles' }).click();
    await approveAs('alba.demo');
    await expect(alba.getByRole('alert')).toContainText('Debe quedar otra cuenta');
    const bruno = page
      .locator('form')
      .filter({ has: page.getByText('bruno@roams.com', { exact: true }) });
    await bruno.getByLabel('Catálogo').check();
    await bruno.getByRole('button', { name: 'Guardar roles' }).click();
    await approveAs('alba.demo');
    await expect(page.getByText('Roles actualizados para bruno.demo.')).toBeVisible();
    expect((await send('/admin/data', 'GET', formerToken)).status()).toBe(401);
    const { events } = await (await send('/admin/audit', 'GET', token)).json();
    expect(events.find((e) => e.operation === 'asignar_roles' && e.outcome === 'ok')).toMatchObject(
      {
        actor: 'alba.demo',
        target: 'bruno.demo',
        previous: { roles: ['sales'] },
        current: { roles: ['catalog', 'sales'] },
        signed: false,
        confirmation: { method: 'password+webauthn' },
      },
    );
    await page.getByRole('button', { name: 'Salir · alba.demo' }).click();
    await page.getByLabel('Correo electrónico').fill('bruno@roams.com');
    await page.getByLabel('Contraseña', { exact: true }).fill(passwords['bruno.demo']);
    const combined = auth();
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    const session = await (await combined).json();
    expect(session.roles).toEqual(['catalog', 'sales']);
    await expect(page.getByRole('button', { name: 'Empresas', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tarifas', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cuentas y roles' })).toHaveCount(0);
    expect((await send('/admin/customers/1', 'DELETE', session.token)).status()).toBe(403);
    const nextPassword = `Az9!${randomBytes(18).toString('base64url')}`;
    await page.getByRole('link', { name: 'Mi perfil' }).click();
    await expect(page.locator('.profile-roles li')).toHaveText(['Catálogo', 'Comercial']);
    await page.getByText('Mis permisos', { exact: true }).click();
    const permissions = page.locator('.profile-permissions dl');
    await expect(permissions).toContainText('Calcular y guardar presupuestos');
    await expect(permissions).toContainText('Crear, editar y eliminar tarifas');
    await expect(permissions).not.toContainText('Cuentas del equipo');
    await page.getByRole('button', { name: /^Rechazados/ }).click();
    await expect(page.locator('.audit-event').first()).toContainText('Rechazado');
    await page.getByRole('button', { name: 'Cambiar contraseña' }).click();
    await page.getByLabel('Contraseña actual').fill(passwords['bruno.demo']);
    await page.getByLabel('Nueva contraseña').fill(nextPassword);
    await page.getByRole('button', { name: 'Guardar contraseña' }).click();
    await expect(page.getByRole('heading', { name: 'Acceso al equipo' })).toBeVisible();
    await expect(page.getByRole('status')).toContainText('Contraseña actualizada');
    expect((await send('/auth/me/audit', 'GET', session.token)).status()).toBe(401);
    expect(
      (
        await send('/auth/login', 'POST', null, {
          email: 'bruno@roams.com',
          password: passwords['bruno.demo'],
        })
      ).status(),
    ).toBe(401);
    expect(
      (
        await send('/auth/login', 'POST', null, {
          email: 'bruno@roams.com',
          password: nextPassword,
        })
      ).status(),
    ).toBe(200);
    store.write(() => store.staff.disable('bruno.demo'));
    expect(
      (
        await send('/auth/login', 'POST', null, {
          email: 'bruno@roams.com',
          password: nextPassword,
        })
      ).status(),
    ).toBe(401);
    expect((await send('/admin/data', 'GET', session.token)).status()).toBe(401);
    expect(JSON.stringify(store.audit.page(Number.MAX_SAFE_INTEGER))).not.toContain('@roams.com');
    await page.goto(panel);
    for (const address of ['desconocida@example.test', 'cuenta.nueva@example.test']) {
      await page.getByRole('link', { name: '¿Has olvidado tu contraseña?' }).click();
      await expect(page.getByRole('heading', { name: 'Recuperar contraseña' })).toBeVisible();
      await page.getByLabel('Correo electrónico').fill(address);
      await page.getByRole('button', { name: 'Enviar enlace' }).click();
      await expect(page.getByRole('status')).toHaveText(recoveryNotice);
      await page.getByRole('link', { name: 'Volver al acceso' }).click();
    }
    expect(inbox.map((mail) => mail.email)).toEqual(['cuenta.nueva@example.test']);
    await page.goto(inbox[0].url);
    await expect(page).toHaveURL(`${origin}/#/restablecer`);
    const newKey = `Ár9!${randomBytes(18).toString('hex')}`;
    const first = page.getByLabel('Nueva contraseña', { exact: true });
    const repeat = page.getByLabel('Repite la nueva contraseña');
    const save = page.getByRole('button', { name: 'Guardar contraseña' });
    await first.fill('sintodoslosrequisitos');
    await repeat.fill('sintodoslosrequisitos');
    await save.click();
    await expect(page.getByRole('alert')).toContainText('un símbolo');
    await first.fill(newKey);
    await save.click();
    await expect(page.getByRole('alert')).toHaveText('Las contraseñas no coinciden.');
    await repeat.fill(newKey);
    await save.click();
    await expect(page.getByRole('status')).toContainText('Contraseña actualizada');
    await page.getByLabel('Correo electrónico').fill(inbox[0].email);
    await page.getByLabel('Contraseña', { exact: true }).fill(newKey);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByRole('link', { name: 'Mi perfil' })).toBeVisible();
  } finally {
    web.closeAllConnections();
    await new Promise((resolve) => web.close(resolve));
    store.close();
  }
});
