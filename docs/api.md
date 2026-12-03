# Contrato de la API

La dirección local de la API es `http://127.0.0.1:3001`. El frontend usa las mismas rutas con el prefijo `/api` a través de Vite. Los cuerpos de los dos `POST` se envían como objetos JSON en UTF-8. Todas las respuestas llevan `Content-Type: application/json; charset=utf-8`, `Cache-Control: no-store` y un identificador de petición en `X-Request-Id`. [Rutas y respuestas](../backend/api.js)

## Consultar la parametría

**`GET /catalog`** devuelve `200` con cuatro colecciones leídas de SQLite. Los importes de los tramos son céntimos de euro por usuario y mes. El frontend puede relacionar los objetos mediante las claves de la tabla.

| Colección    | Campos de cada objeto                                                 | Uso                                                                                                   |
| ------------ | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `countries`  | `code`, `name`, `currencyCode`, `taxRate`, `taxIdScheme`, `taxIdHint` | Seleccionar un país, conocer su moneda principal y mostrar cómo introducir el identificador fiscal.   |
| `currencies` | `code`, `name`, `minorUnits`                                          | Identificar las monedas habilitadas y cuántos decimales se muestran.                                  |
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

En España se admiten DNI, NIE, NIF personales de las series K/L/M y NIF de entidades. En Francia se comprueba el SIREN de nueve cifras. Se eliminan espacios, puntos y guiones al normalizar. Las pruebas incluyen ejemplos con un único carácter de control alterado. [Formatos y ejemplos fiscales](../ai-workspace/SPECS.md#7-decisiones-de-la-primera-versión)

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

## Consultar la ficha

**`GET /customers/1`** devuelve `200` con los datos del cliente en el primer nivel del objeto. Añade el tipo vigente del país en `taxRate`, los tramos vigentes del plan en `pricingTiers` y el historial de más reciente a más antiguo en `simulations`. En el ejemplo francés, `taxRate` es `0.2` y el historial empieza vacío. Cada elemento de `pricingTiers` tiene la misma forma que un elemento de `tariffs[].tiers` del catálogo. Después de guardar, cada simulación tiene la forma de la respuesta siguiente.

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

**Respuesta `201` de ejemplo.** Los identificadores y la fecha se generan al guardar.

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

## Errores

| Estado | Cuándo se devuelve                                                                                                 | Campo que orienta la corrección |
| ------ | ------------------------------------------------------------------------------------------------------------------ | ------------------------------- |
| `400`  | JSON ilegible o codificación UTF-8 inválida.                                                                       | `body`                          |
| `404`  | Cliente inexistente al consultar o guardar, o ruta desconocida.                                                    | `customerId` o `path`           |
| `409`  | La base calculada o el tipo impositivo han cambiado respecto a la vista previa enviada.                            | `pricing`                       |
| `413`  | Cuerpo mayor que 64 KiB.                                                                                           | `body`                          |
| `422`  | El JSON tiene una forma incorrecta, falta un campo, falla una validación o el país carece de impuesto configurado. | `body` o el nombre del campo    |
| `500`  | Fallo interno al procesar la operación.                                                                            | `server`                        |
| `503`  | SQLite sigue ocupado. La respuesta incluye `Retry-After: 1` y permite volver a intentar la operación.              | `database`                      |

Por ejemplo, enviar `422 260 209` en el alta francesa produce `422` con el siguiente cuerpo.

```json
{
  "errors": [{ "field": "taxId", "message": "Revisa el dígito de control del SIREN." }]
}
```

El registro del servidor contiene la operación, el estado y el mismo identificador que la cabecera `X-Request-Id`. Eso permite localizar una petición fallida a partir de la respuesta. [Pruebas del contrato](../tests/api.test.js)
