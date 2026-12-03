# Operación y pruebas

## Arrancar y comprobar la conexión

Usa Node.js de la rama 24, versión 24.15 o posterior. Desde la raíz, ejecuta `npm ci`. Arranca `npm run dev:api` en una terminal y `npm run dev:web` en otra. La primera crea o abre SQLite y la segunda sirve el directorio. La tabla de configuración de la raíz recoge `HOST`, `PORT`, `DB_PATH` y `API_ORIGIN`. [Arranque y configuración](../README.md#arranque-local)

| Comprobación                                  | Resultado esperado                                                                                                                                        |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Abre `http://127.0.0.1:3001/customers`        | Lista JSON de clientes. En una instalación nueva devuelve `[]`.                                                                                           |
| Abre `http://127.0.0.1:3001/catalog`          | Cuatro colecciones JSON con las monedas, los países, los planes y las tarifas vigentes en el archivo configurado. [Cómo cambiar los datos](parametria.md) |
| Abre `http://127.0.0.1:5173/api/customers`    | La misma lista a través del proxy del frontend. Si cambiaste el puerto de la API, ajusta `API_ORIGIN` y reinicia Vite.                                    |
| Abre `http://127.0.0.1:5173`                  | Directorio con el buscador y el enlace **Nueva empresa**.                                                                                                 |
| Vuelve a abrir una ficha después de reiniciar | Conserva las simulaciones si la API utiliza el mismo archivo. Comprueba el directorio de arranque y el valor de `DB_PATH` si aparece una base vacía.      |

Para comprobar la versión compilada, deja en marcha la API, ejecuta `npm run build` y luego `npm run preview`. La dirección predeterminada de la vista previa es `http://127.0.0.1:4173`.

## Reproducir el presupuesto por HTTP

Con la API en marcha y la parametría inicial, ejecuta este ejemplo en PowerShell. Crea una empresa y una simulación en la base que usa ese proceso. Usa el identificador que devuelve el alta, por lo que también funciona en una base con clientes previos.

```powershell
$apiUrl = 'http://127.0.0.1:3001'
$empresa = @{
    companyName = 'Taller Boreal'
    taxId = '422 260 208'
    email = 'ventas@example.test'
    country = 'FR'
    plan = 'Esencial'
}
$cliente = Invoke-RestMethod -Method Post -Uri "$apiUrl/customers" -ContentType 'application/json' -Body ($empresa | ConvertTo-Json)
$consumo = @{ customerId = $cliente.id; activeUsers = 15; storageGb = 2.5; apiCalls = 250 }
$guardada = Invoke-RestMethod -Method Post -Uri "$apiUrl/simulations" -ContentType 'application/json' -Body ($consumo | ConvertTo-Json)
$ficha = Invoke-RestMethod -Uri "$apiUrl/customers/$($cliente.id)"
$ficha.simulations | Where-Object id -eq $guardada.id | Select-Object activeUsers, storageGb, apiCalls, baseCents, taxCents, totalCents
```

La fila recuperada debe contener `15`, `2.5`, `250`, `14000`, `2800` y `16800`. Si una petición devuelve un error, consulta `errors[0].field` y `errors[0].message`. Para localizarla en la consola de la API, utiliza la cabecera de respuesta `X-Request-Id`. [Referencia de errores](api.md#errores)

## Qué comprueba cada prueba

| Nivel        | Casos cubiertos                                                                                                                                                                                                                                    | Ubicación                                                                                         |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Dominio      | Límites de tramos, impuestos del catálogo, medio céntimo, precisión de las cantidades y caracteres de control fiscales.                                                                                                                            | [Pruebas de dominio](../tests/domain.test.js)                                                     |
| API y SQLite | Altas y búsquedas, errores por campo, registros de diagnóstico, cálculo en el servidor, integridad del historial y reapertura de una base en disco.                                                                                                | [Pruebas de integración](../tests/api.test.js)                                                    |
| Navegador    | En escritorio y móvil se registra una empresa, se busca, se varía el consumo y se recupera el presupuesto. Se simulan carga, fallo y recuperación parcial del proveedor de divisas. El directorio también se prueba con el servidor de desarrollo. | [Pruebas de Playwright](../tests/e2e/comercial.spec.js), [configuración](../playwright.config.js) |

`npm test` ejecuta dominio e integración. Para la comprobación completa, instala Chromium con `npx playwright install chromium` y ejecuta `npm run check`. En Linux, `npx playwright install --with-deps chromium` instala las bibliotecas necesarias. La comprobación incluye formato, lint, pruebas, compilación y recorridos de navegador. Las pruebas de navegador levantan sus propios servicios y usan SQLite en memoria y cotizaciones controladas. [Integración continua](../.github/workflows/calidad.yml)
