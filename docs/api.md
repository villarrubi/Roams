# Contrato de la API

Esta referencia está dirigida al equipo que integra el panel con otros sistemas. Para comprobar el acceso y el guardado con datos de prueba, puedes ejecutar el [ejemplo completo en PowerShell](#reproducir-el-presupuesto-por-http).

La dirección local de la API es `http://127.0.0.1:3001`. El frontend usa las mismas rutas con el prefijo `/api` a través de Vite. Los cuerpos se envían como objetos JSON en UTF-8 con `Content-Type: application/json`. Otro tipo de contenido devuelve `415`. Las respuestas JSON de la aplicación llevan `Content-Type: application/json; charset=utf-8`, `Cache-Control: no-store` y un identificador de petición en `X-Request-Id`. [Rutas y respuestas](../backend/api.js)

## Acceso a las rutas

En la instalación persistente, `GET /auth/mode` es público y devuelve `named: true` y `origin`. Inicia sesión en `POST /auth/login` y envía `Authorization: Bearer <token>` al consultar datos. Comercial y Administración maestra pueden usar las cinco rutas de clientes, catálogo y simulaciones. Catálogo puede consultar `/catalog`. Auditoría consulta el historial de operaciones. Los roles asignados a una misma cuenta se suman. La API devuelve `401` si falta la sesión y `403` si el rol carece del permiso solicitado.

## Consultar la parametría

**`GET /catalog`** devuelve `200` con cuatro colecciones leídas de SQLite. Los importes de los tramos son céntimos de euro por usuario y mes. El frontend puede relacionar los objetos mediante las claves de la tabla.

| Colección    | Campos de cada objeto                                                 | Uso                                                                                                   |
| ------------ | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `countries`  | `code`, `name`, `currencyCode`, `taxRate`, `taxIdScheme`, `taxIdHint` | Seleccionar un país, conocer su moneda principal y mostrar cómo introducir el identificador fiscal.   |
| `currencies` | `code`, `name`, `minorUnits` y, si está configurado, `manualRate`     | Identificar las monedas habilitadas y cuántos decimales se muestran.                                  |
| `plans`      | `id`, `name`, `tariffId`                                              | Seleccionar el plan por nombre en el alta y encontrar su tarifa por identificador.                    |
| `tariffs`    | `id`, `name`, `tiers`                                                 | Cada tramo tiene `fromUser` y `unitCents`. Están ordenados desde el usuario 1 y el último es abierto. |

Con el catálogo inicial, Francia referencia la moneda `EUR` y el esquema `FR_SIREN`. Los planes Esencial y Profesional referencian la tarifa Estándar. Para 15 usuarios, sus tramos dan 14.000 céntimos de base. [Cambiar la parametría](parametria.md)

## Registrar un cliente

**`POST /customers`** recibe cinco textos obligatorios. La empresa debe tener un nombre con contenido y el correo, un formato válido. El país se normaliza a mayúsculas y determina el control del identificador fiscal. El plan debe coincidir con una opción del catálogo.

```json
{
  "companyName": "Taller Boreal",
  "taxId": "422 260 208",
  "email": "ventas@example.test",
  "country": "FR",
  "plan": "Esencial"
}
```

En España se comprueban localmente el DNI, el NIE, el NIF de entidades y las series personales K/L/M con siete cifras centrales. En Francia se comprueba el SIREN de nueve cifras. Se eliminan espacios, puntos y guiones al normalizar. [Formatos y ejemplos fiscales](../ai-workspace/SPECS.md#7-decisiones-de-la-primera-versión)

Para España, si el NIF personal K/L/M contiene una letra intermedia, añade `taxHolderName` con los apellidos seguidos del nombre del titular (hasta 160 caracteres). La API envía este campo y el NIF normalizado a VNifV2 y guarda la empresa únicamente tras recibir `Identificado` para ese NIF. El nombre censal se usa solo durante la consulta. Estas reglas también se aplican en `POST /admin/customers` y `PUT /admin/customers/{id}`. Si falta el nombre o la AEAT no identifica al titular, devuelve `422` en `taxHolderName`. Si falta la configuración o no hay una respuesta concluyente, devuelve `503` en `census`. [Configuración y aceptación](operacion-y-pruebas.md#verificación-censal-de-nif-españoles)

**Respuesta `201` de ejemplo**

```json
{
  "id": 1,
  "companyName": "Taller Boreal",
  "taxId": "422260208",
  "email": "ventas@example.test",
  "country": "FR",
  "plan": "Esencial"
}
```

## Buscar clientes

**`GET /customers?q=Boreal`** devuelve `200` con un array de objetos como el de la respuesta de alta. Busca el texto dentro del nombre ignorando acentos y mayúsculas, o compara el identificador fiscal completo tras normalizarlo según el país de cada cliente. `GET /customers?q=422%20260%20208` también encuentra al cliente del ejemplo.

Al omitir `q` o dejarlo vacío, la API devuelve el directorio completo. Los resultados se ordenan por nombre normalizado y, en caso de empate, por identificador interno. Una búsqueda sin coincidencias devuelve `200` con `[]`.

El directorio web usa `GET /customers?q=Boreal&page=1`. Con `page`, la respuesta incluye `items`, `page`, `pageSize` (25) y `total` de coincidencias de la búsqueda. La numeración empieza en 1. Si la página solicitada supera la última, se devuelve la última disponible. Una búsqueda vacía de resultados devuelve la página 1 con `items: []` y `total: 0`. Un valor de página que no sea un entero positivo seguro devuelve `422` en el campo `page`.

## Consultar la ficha

**`GET /customers/1`** devuelve `200` con los datos del cliente en el primer nivel del objeto. Añade el tipo vigente del país en `taxRate`, los tramos vigentes del plan en `pricingTiers` y el historial de más reciente a más antiguo en `simulations`. En el ejemplo francés, `taxRate` es `0.2` y el historial empieza vacío. Cada elemento de `pricingTiers` tiene la misma forma que un elemento de `tariffs[].tiers` del catálogo. Después de guardar, cada simulación tiene la forma de la respuesta siguiente.

La ficha web usa `GET /customers/1?page=1`. En esta variante, `simulations` contiene hasta 25 simulaciones y `historyPage` indica `page`, `pageSize` y `total` para esa empresa. Se aplican las mismas reglas de paginación que en el directorio.

## Guardar una simulación

**`POST /simulations`** requiere el identificador entero positivo devuelto en el alta y tres números de consumo. `activeUsers` y `apiCalls` deben ser enteros seguros para JavaScript y mayores o iguales a cero. `storageGb` admite decimales finitos mayores o iguales a cero. La API calcula los importes desde el consumo, la tarifa del plan y el impuesto del país del cliente.

```json
{
  "customerId": 1,
  "activeUsers": 15,
  "storageGb": 2.5,
  "apiCalls": 250
}
```

Opcionalmente, el cliente HTTP puede añadir `"expectedQuote": {"baseCents": 14000, "taxRate": 0.2}` con la vista previa que ha presentado. La API calcula de nuevo la base y el impuesto vigentes. Si al guardar difieren la base o el tipo esperado, devuelve `409` en `pricing` y conserva el historial sin cambios. El frontend usa esta comprobación, actualiza la vista previa y pide volver a guardar. Si se omite `expectedQuote`, el presupuesto se guarda con la parametría vigente.

Para una oferta en USD, añade `"quoteCurrency": {"code": "USD", "minorUnits": 2, "unitsPerEuro": 1.1}`. La API comprueba la moneda y los decimales contra el catálogo. Si hay cambio manual, comprueba también la cotización. Una discrepancia en los decimales o el cambio manual devuelve `409` en `quoteCurrency` y requiere actualizar la ficha. Para el cambio automático se usa la cotización que el cliente HTTP presentó al comercial. La API calcula los tres importes en la moneda de la oferta a partir de los euros.

En el ejemplo de 15 usuarios, tanto el `201` como el historial incluirán `"quote": {"code": "USD", "minorUnits": 2, "unitsPerEuro": 1.1, "baseMinor": 15400, "taxMinor": 3080, "totalMinor": 18480}`. Los tres enteros se expresan en unidades menores de la moneda indicada. Omitir `quoteCurrency` guarda en EUR. Las entradas en EUR y las anteriores al esquema 13 devuelven los campos en céntimos de euro del ejemplo siguiente.

**Respuesta `201` en EUR.** Los identificadores y la fecha se generan al guardar.

```json
{
  "id": 1,
  "customerId": 1,
  "createdAt": "2026-12-03T10:00:00.000Z",
  "activeUsers": 15,
  "storageGb": 2.5,
  "apiCalls": 250,
  "taxRate": 0.2,
  "baseCents": 14000,
  "taxCents": 2800,
  "totalCents": 16800
}
```

## Administración

En una instalación con cuentas personales, `GET /auth/mode` devuelve el origen configurado. `POST /auth/login` requiere `email` y `password`. La API comprueba la contraseña contra el verificador del correo en SQLite. Tras completar los factores exigidos por el rol, devuelve un token bearer con 30 minutos de vigencia. Se envía en `Authorization`. `POST /auth/logout` lo revoca. `POST /auth/password` requiere la sesión, la contraseña actual en `password` y la nueva en `newPassword`, y revoca las sesiones anteriores del titular. Un acceso incorrecto devuelve `401`, un permiso insuficiente devuelve `403` y el límite de intentos devuelve `429`.

Las contraseñas nuevas del equipo admiten entre 16 y 256 caracteres Unicode y requieren una mayúscula, una minúscula, un dígito y un signo de puntuación o símbolo. Los espacios están permitidos.

Para administración maestra, `POST /auth/login` y `POST /auth/confirm` devuelven `202` con `flow`, `action` y `options` cuando procede verificar la llave de acceso. El navegador usa las opciones WebAuthn y envía `{flow, response}` a `POST /auth/passkey/login` o, con el mismo bearer, a `POST /auth/passkey/confirm`. Cada reto dura dos minutos y admite un solo intento. La sesión o la aprobación solo se entregan tras la firma verificada. En el primer acceso se incluye `enrollmentCode` junto a la contraseña. Tras registrar el dispositivo, la API devuelve otro reto para comprobar su primera firma.

La API comparte cuatro plazas de cálculo de contraseña entre accesos, altas y cambios. Si todas están ocupadas, responde con `429` y se puede reintentar. Al restablecer la clave por correo se limpian los fallos completados de esa cuenta. Las peticiones en curso y los límites por dirección de red conservan su vigencia.

Al quinto inicio de sesión fallido de una cuenta en una ventana móvil de cinco minutos, la API exige cambiar su contraseña y deniega el uso de las sesiones existentes. Los intentos con una clave incorrecta mantienen el error genérico. Cuando una cuenta con administración maestra tiene el cambio pendiente, tanto el acceso con la clave correcta como el cambio obligatorio por contraseña devuelven `403` con el campo `recovery`. El titular puede restablecer la contraseña por correo o desde la consola del servidor y después debe presentar su llave. Para los demás roles, si se presenta la contraseña correcta de una cuenta con cambio pendiente, `POST /auth/login` devuelve `403` con el campo `passwordChangeRequired`. El panel pide elegir una contraseña distinta. `POST /auth/required-password` recibe `email`, `password` y `newPassword`, comprueba de nuevo la credencial y devuelve `200` con `ok: true` al guardarla. El titular inicia sesión con la nueva contraseña. También puede usar el enlace de recuperación.

- `POST /auth/forgot-password` recibe un objeto JSON con `email` y responde `202` con `ok: true` y el mismo mensaje para todas las direcciones. Las cuentas activas con correo personal pueden recibir hasta tres enlaces por hora. La API admite hasta veinte solicitudes por hora y dirección de red y 256 por instalación. Para el límite de red se usa la IP de la conexión, que puede pertenecer al proxy compartido.
- `POST /auth/reset-password` recibe `token` y `newPassword`. Devuelve `200` con `ok: true` al completar el cambio, `400` para un enlace inválido, usado o caducado y `422` cuando la contraseña incumple la política. Un cambio válido revoca los enlaces y sesiones del titular y requiere iniciar sesión de nuevo.

Las escrituras en `/admin/` requieren el valor `approval` en `X-Roams-Approval`. Envía `password` y `digest` a `POST /auth/confirm` con la sesión. El digest es el SHA-256 hexadecimal en minúsculas de los bytes UTF-8 de `JSON.stringify([method, path, revision || '', body ?? null])`. Usa el método en mayúsculas, la ruta de la API sin el prefijo del proxy, el valor exacto de `If-Match` (incluidas las comillas) y el mismo cuerpo que enviarás. Para un borrado el cuerpo del cálculo es `null`. Tras los factores del rol, la aprobación dura un minuto y se consume una vez. [Serialización compartida](../shared/staff-policy.js)

Cualquier cuenta con sesión puede consultar `GET /auth/me` para leer su `login`, `email` y `roles`. `GET /auth/me/audit` acepta los mismos filtros y cursores que la auditoría del equipo. La sesión determina el actor de los eventos, los recuentos y la secuencia de referencia.

`GET /admin/audit` devuelve hasta 40 eventos en orden descendente. Admite `scope` (`all`, `changes`, `activity` o `denied`), `limit` de 1 a 40 y `q` para buscar por acción, actor, destinatario, identificador de petición o número de evento con el formato `#123`. La respuesta incluye los recuentos de la búsqueda en `counts`. Para continuar desde la misma posición en el historial, envía `next` como `before` junto con el `snapshot` recibido. `GET /admin/audit/verify` comprueba la cadena HMAC y las firmas históricas. Ambos recursos requieren administración o auditoría.

### Datos y escrituras de Control

`GET /admin/data` devuelve empresas y catálogo a Comercial y Administración maestra. Catálogo recibe la parametría. Una cuenta que solo tiene Auditoría recibe un objeto vacío. El rol maestro recibe además `accounts`. El panel usa `?page=1` para recibir hasta 25 empresas en `customers`, con `page`, `pageSize` y `total` en `customerPage`. Las filas editables incluyen su `revision`.

| Colección    | Campos de alta y edición                                                                                                              | Permiso de escritura                               |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `customers`  | `companyName`, `taxId`, `email`, `country`, `plan` (nombre)                                                                           | Comercial o maestro. Solo el maestro puede borrar. |
| `tariffs`    | `name`, `tiers` con `fromUser` y `unitCents` enteros. El primer tramo empieza en 1 y los umbrales posteriores son crecientes.         | Catálogo o maestro                                 |
| `plans`      | `name`, `tariffId`                                                                                                                    | Catálogo o maestro                                 |
| `countries`  | `code`, `name`, `currencyCode`, `taxRate` (fracción), `taxIdScheme`                                                                   | Catálogo o maestro                                 |
| `currencies` | `code`, `name`, `minorUnits` (0 a 4), `manualRate` opcional (unidades por EUR). Omitirlo o enviar `null` activa el cambio automático. | Catálogo o maestro                                 |

Crea con `POST /admin/{colección}` y el objeto completo. Actualiza con `PUT /admin/{colección}/{clave}` y el objeto completo. Borra con `DELETE` sobre esa misma ruta, sin cuerpo. La clave es el código para países y monedas y el identificador numérico para las demás colecciones. En `PUT` y `DELETE`, envía la revisión leída entre comillas en la cabecera `If-Match`. La respuesta es `{"ok":true}` con `201` al crear o `200` al editar o borrar. Los valores de `taxIdScheme` son `ES_NIF`, `FR_SIREN` y `ALPHANUMERIC`. Cambiar el esquema de un país con empresas registradas devuelve `409` en `taxIdScheme`. Una revisión obsoleta o una referencia en uso también devuelve `409`. El borrado de una empresa elimina también sus simulaciones y sus importes. [Validación de los campos](../shared/admin-validation.js) · [Operaciones de persistencia](../backend/admin-store.js)

### Cuentas y roles

`POST /admin/accounts` requiere administración maestra y confirmación de la operación con contraseña y llave. Recibe `email`, `password` y `roles`. Devuelve `201` con `{"login":"…"}`, el identificador interno de la cuenta que también se usa en auditoría, o `409` en `email` si la dirección ya existe. Los roles válidos son `admin`, `sales`, `catalog` y `audit`.

`PUT /admin/accounts/{login}/roles` acepta, por ejemplo, `{"roles":["catalog","sales"]}`. Requiere el rol maestro, la aprobación y `If-Match` con la revisión de la cuenta entre comillas. Al confirmar devuelve `200` con `{"ok":true}`, revoca las sesiones anteriores del titular y registra los roles anteriores y nuevos. Para quitar el rol maestro a una cuenta habilitada debe quedar otra cuenta maestra habilitada. Si la primera ya tenía contraseña o llave, la segunda también debe tenerlas configuradas al mismo nivel. [Configuración y uso del panel](cuentas-y-acceso.md#administrar-el-equipo)

## Errores

Las cuentas personales admiten ocho comprobaciones fallidas o en curso por correo y treinta y dos por dirección de conexión durante cinco minutos. Al alcanzar un límite, la API responde con `429` y `Retry-After` indica la espera en segundos. La reserva se comparte entre procesos que usan la misma base y la misma clave protegida. Una autenticación correcta libera su reserva y limpia los fallos anteriores a efectos del límite de ocho. Los fallos de inicio de sesión siguen contando para el cambio obligatorio hasta cumplir cinco minutos o cambiar la contraseña. La IP conserva sus fallos hasta la caducidad. El límite de cuatro comprobaciones de contraseña simultáneas por proceso y el límite de capacidad pueden devolver otro `429` sin cabecera de espera.

El límite de cada cuerpo JSON es de 65.536 bytes en UTF-8. Si `Content-Length` supera ese límite, la API responde con `413` al recibir las cabeceras. Un cliente que use `Expect: 100-continue` puede esperar la respuesta antes de subir el cuerpo. En una transferencia por fragmentos, la API cuenta los bytes recibidos y cierra la conexión tras responder si se excede el límite.

El servidor HTTP da 10 segundos para recibir las cabeceras y 30 segundos en total para recibir la petición. Node comprueba los plazos cada segundo. Una recepción que caduca puede devolver un `408` directamente desde el servidor HTTP. [Plazos del servidor HTTP de Node](https://nodejs.org/docs/latest-v24.x/api/http.html#serverrequesttimeout)

| Estado | Cuándo se devuelve                                                                                                 | Campo que orienta la corrección                                                    |
| ------ | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| `400`  | JSON ilegible o codificación UTF-8 inválida.                                                                       | `body`                                                                             |
| `401`  | Credenciales incorrectas o sesión ausente, caducada o revocada.                                                    | `password` o `access`                                                              |
| `403`  | Permiso, origen o confirmación insuficientes, o cambio obligatorio de contraseña.                                  | `access`, `origin`, `approval`, `passwordChangeRequired` o `recovery`, entre otros |
| `404`  | Cliente, registro administrativo, cuenta o ruta inexistente.                                                       | `customerId`, `record`, `account` o `path`                                         |
| `409`  | La base calculada o el tipo impositivo han cambiado respecto a la vista previa enviada.                            | `pricing`                                                                          |
| `409`  | Los decimales de la moneda o el cambio manual difieren de los de la oferta enviada.                                | `quoteCurrency`                                                                    |
| `409`  | Revisión obsoleta, valor único duplicado, dependencia en uso o restricción del último administrador.               | `revision`, `email`, `record`, `roles` u otro campo afectado                       |
| `413`  | Cuerpo mayor que 64 KiB.                                                                                           | `body`                                                                             |
| `415`  | Cuerpo que requiere JSON con otro tipo de contenido.                                                               | `body`                                                                             |
| `422`  | El JSON tiene una forma incorrecta, falta un campo, falla una validación o el país carece de impuesto configurado. | `body` o el nombre del campo                                                       |
| `429`  | Se alcanzó un límite de intentos o de operaciones simultáneas.                                                     | `access`, entre otros                                                              |
| `500`  | Fallo interno al procesar la operación.                                                                            | `server`                                                                           |
| `503`  | SQLite sigue ocupado. La respuesta incluye `Retry-After: 1` y permite volver a intentar la operación.              | `database`                                                                         |
| `503`  | El modo de acceso cambió mientras la API estaba en marcha.                                                         | `access`                                                                           |
| `503`  | No se pudo registrar la operación en la auditoría obligatoria.                                                     | `audit`                                                                            |

Por ejemplo, enviar `422 260 209` en el alta francesa produce `422` con el siguiente cuerpo.

```json
{
  "errors": [{ "field": "taxId", "message": "Revisa el dígito de control del SIREN." }]
}
```

El registro del servidor contiene la operación, el estado y el mismo identificador que la cabecera `X-Request-Id`. Para los errores internos incluye la categoría del fallo y, si procede, el código numérico de SQLite. Una conexión interrumpida antes de terminar la respuesta se registra con el mismo identificador y el resultado `conexion_interrumpida`. [Pruebas del contrato](../tests/api.test.js)

Si la confirmación de un guardado se pierde o llega incompleta, el cliente puede consultar el historial de la empresa para comprobar el resultado antes de repetir el envío.

## Reproducir el presupuesto por HTTP

En una base de pruebas con el catálogo inicial, ejecuta este ejemplo desde PowerShell. Utiliza una cuenta activa con el rol Comercial y su contraseña vigente. La sesión se abre al principio y se cierra al terminar. Cada ejecución crea una empresa y guarda un presupuesto. En la demo local, cambia el puerto de la API al 3011.

```powershell
$apiUrl = 'http://127.0.0.1:3001'
$credencial = Get-Credential -UserName 'bruno@roams.com' -Message 'Acceso de la cuenta comercial de pruebas'
$acceso = @{ email = $credencial.UserName; password = $credencial.GetNetworkCredential().Password }
try {
    $sesion = Invoke-RestMethod -Method Post -Uri "$apiUrl/auth/login" -ContentType 'application/json' -Body ($acceso | ConvertTo-Json)
} finally {
    Remove-Variable acceso, credencial
}
$cabeceras = @{ Authorization = "Bearer $($sesion.token)" }
try {
    $empresa = @{ companyName = 'Taller Boreal'; taxId = '422 260 208'; email = 'ventas@example.test'; country = 'FR'; plan = 'Esencial' }
    $cliente = Invoke-RestMethod -Method Post -Uri "$apiUrl/customers" -Headers $cabeceras -ContentType 'application/json' -Body ($empresa | ConvertTo-Json)
    $consumo = @{ customerId = $cliente.id; activeUsers = 15; storageGb = 2.5; apiCalls = 250 }
    $guardada = Invoke-RestMethod -Method Post -Uri "$apiUrl/simulations" -Headers $cabeceras -ContentType 'application/json' -Body ($consumo | ConvertTo-Json)
    $ficha = Invoke-RestMethod -Uri "$apiUrl/customers/$($cliente.id)?page=1" -Headers $cabeceras
    $ficha.simulations | Where-Object id -eq $guardada.id | Select-Object activeUsers, storageGb, apiCalls, baseCents, taxCents, totalCents
} finally {
    Invoke-RestMethod -Method Post -Uri "$apiUrl/auth/logout" -Headers $cabeceras | Out-Null
    Remove-Variable cabeceras, sesion
}
```

La fila recuperada debe contener `15`, `2.5`, `250`, `14000`, `2800` y `16800`. Si una petición devuelve un error, consulta `errors[0].field` y `errors[0].message`. Usa `X-Request-Id` para localizar la operación en la consola de la API. [Referencia de errores](#errores)
