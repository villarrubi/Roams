# Casos de uso

Taller Boreal pide dos precios mensuales, uno para 10 usuarios y otro para 15. El **comercial** prepara ambos durante la llamada y guarda el que el cliente quiere retomar. Los casos CU-01 a CU-06 permiten reproducir esa conversación con los dos servicios en marcha, el catálogo inicial y una cartera de pruebas vacía. En CU-07 interviene el **operador** que mantiene los precios en SQLite. [Arranque local](../README.md#arranque-local) · [Criterios de aceptación](../ai-workspace/SPECS.md#6-criterios-de-aceptación)

Cada caso incluye la secuencia de llamadas y enlaces a su actividad y sus estados. La memoria UML permite abrir cualquiera de las tres vistas desde una sola tabla. [Diagramas de CU-01 a CU-07](modelo-uml.md#4-modelo-de-comportamiento) · [Mapa de colaboración entre módulos](arquitectura.md#quién-llama-a-quién)

## Registrar una empresa

**CU-01 · Alta.** Es la primera consulta de Taller Boreal. El comercial necesita una ficha a la que asociar sus presupuestos.

1. En **Cartera de clientes**, pulsa **Nueva empresa**.
2. Introduce Taller Boreal, país Francia, identificador `422 260 208`, correo `ventas@example.test` y plan Esencial. Al elegir Francia, el formulario indica que corresponde un SIREN.
3. Pulsa **Registrar empresa**. La API valida los cinco campos, guarda el SIREN como `422260208` y devuelve el identificador interno. Se abre la ficha con el plan Esencial y el mensaje **Aún no hay simulaciones guardadas**.

**Cómo comprobar un rechazo.** En el paso 2, prueba primero con `422 260 209`. Al enviar, el formulario señala el error de control junto al identificador y conserva los datos introducidos. Corrige el último dígito y vuelve a enviar. En el directorio debe aparecer una sola alta. Para España se puede repetir el contraste con el NIF de entidad `B12345674` (válido) y `B12345675` (control incorrecto). [Ejemplos fiscales de la especificación](../ai-workspace/SPECS.md#7-decisiones-de-la-primera-versión) · [Pruebas de alta por HTTP](../tests/api.test.js)

### Del país elegido a la fila de cliente

![CU-01. La API elige el esquema fiscal del país, valida la identificación y confirma el alta o devuelve un error en el campo.](diagramas/uml/secuencia-alta.svg)

El rechazo del SIREN devuelve el control al formulario. Al corregirlo, el comercial inicia otro envío con los datos que ya había introducido. [Actividad del alta](diagramas/uml/actividad-alta.svg) · [Estados del formulario](diagramas/uml/estados-alta.svg)

1. Al abrir el alta, `showRegistration` recibe los países y planes del catálogo. Seleccionar Francia hace que `showHint` muestre su `taxIdHint`. Al pulsar el botón, `request('/customers', { body })` serializa los cinco campos. El navegador envía el código `FR` y el nombre del plan `Esencial`. [Formulario](../frontend/customers/registration.js) · [Cliente HTTP](../frontend/api.js)
2. La API lee el JSON y llama a `readCustomer(body, store)` dentro de `store.write`. `store.country('FR')` proporciona el esquema `FR_SIREN`. Con ese esquema, `validateTaxId` quita los espacios, exige nueve cifras y comprueba el control Luhn. Para un país con `ES_NIF`, la misma función deriva el control esperado del tipo de documento. Después se comprueban el correo y la existencia del plan. [Validación de la petición](../backend/validation.js) · [Algoritmos fiscales](../shared/tax-id.js)
3. `store.plan('Esencial')` resuelve el nombre a `planId`. `addCustomer` inserta la empresa con ese identificador y con `countryCode = 'FR'`. SQLite devuelve el nuevo `id`. La respuesta `201` lo incluye y el formulario navega a `#/clientes/{id}`. Si falla el control del paso anterior, `FieldError('taxId', …)` interrumpe la operación antes del `INSERT`. [Ruta de alta](../backend/api.js) · [Inserción del cliente](../backend/store.js)

## Encontrar al cliente y abrir su ficha

**CU-02 · Búsqueda.** El comercial vuelve al directorio con la empresa ya registrada. Puede que la persona que llama solo recuerde parte de la razón social.

1. Escribe `boreal` en el buscador. El nombre admite coincidencias parciales e ignora mayúsculas y acentos.
2. Sustituye el texto por `422 260 208`. La búsqueda fiscal compara el identificador completo una vez normalizado. Ambas consultas deben encontrar Taller Boreal.
3. Pulsa la razón social. Contrasta el país, el identificador, el correo y el plan antes de empezar a simular para ese cliente.

**Si la lista está vacía.** Con el buscador vacío se listan todas las empresas. **Todavía no hay empresas** invita a registrar la primera. **Sin coincidencias** indica que conviene cambiar la consulta o borrarla. Si aparece **Error al cargar las empresas**, pulsa **Reintentar** para repetir la misma búsqueda. [Pruebas del buscador y de recuperación en el navegador](../tests/e2e/comercial.spec.js)

### Cómo llega la búsqueda correcta a la ficha

![CU-02. El directorio busca por término y abre por id la ficha del resultado seleccionado.](diagramas/uml/secuencia-busqueda.svg)

La respuesta del buscador contiene una lista. La ficha y su historial se cargan en una segunda consulta cuando el comercial elige una empresa. [Actividad de búsqueda](diagramas/uml/actividad-busqueda.svg) · [Estados del directorio](diagramas/uml/estados-busqueda.svg)

`showDirectory` cancela la petición anterior en cuanto cambia el texto y programa la siguiente búsqueda tras 180 ms sin teclear. Cada petición tiene su propio `AbortController`. Antes de pintar los resultados, `search` comprueba esa señal. Así, una respuesta lenta a «Bor» pierde su turno si el comercial ya ha escrito «Boreal». [Directorio y cancelación](../frontend/customers/directory.js)

En Node, `GET /customers?q=…` pasa el término a `store.search`. Su consulta preparada busca una subcadena del nombre con `fold_name` y compara el identificador completo con `normalize_tax_id`, que usa el esquema fiscal del país de **cada fila**. La lista devuelve el `id` de cada coincidencia. Al pulsar una empresa, `navigate` toma ese `id` de la ruta. `showCustomer` pide la ficha mediante `GET /customers/{id}` y pasa a `showSimulator` los tramos, el impuesto y las simulaciones devueltas. [Consulta SQL del buscador](../backend/store.js) · [Apertura de la ficha](../frontend/customers/detail.js)

## Comparar dos presupuestos

**CU-03 · Simulación.** Con la ficha de Taller Boreal abierta, el comercial quiere explicar cuánto cuestan cinco plazas adicionales. Introduce 2,5 GB de almacenamiento y 250 llamadas a la API. Mueve el control de 10 a 15 usuarios, o escribe las cantidades directamente. Con la tarifa inicial, la pantalla muestra estos importes en EUR.

| Usuarios | Base mensual | Impuesto del 20 % |    Total |
| -------: | -----------: | ----------------: | -------: |
|       10 |     100,00 € |           20,00 € | 120,00 € |
|       15 |     140,00 € |           28,00 € | 168,00 € |

Las cinco plazas adicionales entran a 8 € cada una. La diferencia mensual es de 40 € de base y 8 € de impuesto. Cambiar solo el almacenamiento o las llamadas permite presupuestar otro consumo al mismo precio. Al terminar la comparación, el historial tiene tantas entradas como al empezar.

**Cómo comprobar los límites.** De 10 a 11 usuarios, la base pasa de 100 € a 108 €. De 50 a 51, pasa de 420 € a 425 €. Con cero usuarios, los tres importes son cero. Si introduces `-1` en usuarios, el desglose muestra guiones hasta que corrijas la entrada. Los usuarios y las llamadas admiten enteros no negativos, y el almacenamiento admite también decimales no negativos. [Casos de cálculo y validación](../tests/domain.test.js)

### Qué ejecuta el navegador al mover el control

![CU-03. Cada ajuste llama al cálculo compartido y convierte los importes para presentarlos. Un consumo inválido deja el desglose con guiones.](diagramas/uml/secuencia-simulacion.svg)

La vuelta del bucle representa otro consumo que el comercial puede comparar durante la llamada. [Actividad de comparación](diagramas/uml/actividad-simulacion.svg) · [Estados de la vista previa](diagramas/uml/estados-simulacion.svg)

`showSimulator` sincroniza el deslizador con el campo numérico. El evento `input` llega a `renderEstimate`, que reúne `activeUsers`, `storageGb` y `apiCalls` en un objeto y llama a `calculateInvoice(usage, customer.taxRate, customer.pricingTiers)`. La interacción se resuelve en memoria con la tarifa cargada al abrir la ficha. Esto permite mover el control varias veces antes de enviar el escenario elegido. [Eventos y vista previa](../frontend/simulations/simulator.js)

Para inspeccionar las cantidades, sigue las variables de `calculateInvoice`. En el caso de 15 usuarios, `tieredBaseCents` suma `10 × 1000 + 5 × 800 = 14000` céntimos. `roundedProduct(14000, 0.20)` calcula `taxCents = 2800` sobre la base completa. La función devuelve `{ baseCents: 14000, taxCents: 2800, totalCents: 16800 }` y el simulador entrega esos valores a `formatMoney`. El dominio también valida los GB y las llamadas antes de devolver el resultado. [Cálculo y redondeo](../shared/billing.js) · [Reglas por tramo](facturacion.md)

## Consultar el equivalente en otra moneda

**CU-04 · Divisas.** El cliente pide el equivalente en dólares de las 15 plazas. Con el total de 168,00 € en pantalla, elige **USD** en **Presupuesto mensual** cuando esté disponible su cotización. A un cambio de prueba de 1,10 USD por euro, el desglose muestra 154,00 USD de base, 30,80 USD de impuesto y 184,80 USD de total. Al volver a EUR se ven de nuevo los 168,00 €. Si hay simulaciones en el historial, el selector también convierte sus importes con la cotización cargada.

**Si falta el cambio.** Durante la carga se puede calcular y guardar en EUR. Si solo llega la cotización USD, se habilita esa moneda y aparece **Cambio no disponible para GBP**. Si falla la consulta completa, el comercial puede terminar el presupuesto en EUR o pulsar **Reintentar** para recuperar las cotizaciones. [Prueba de carga, fallo y recuperación parcial](../tests/e2e/comercial.spec.js)

### De los céntimos originales al importe en pantalla

![CU-04. El navegador carga las cotizaciones vigentes o consulta al proveedor y convierte los importes de la vista previa y del historial.](diagramas/uml/secuencia-divisas.svg)

Si el proveedor entrega USD y falta GBP, el comercial puede consultar la oferta en dólares mientras sigue disponible el reintento para la libra. [Actividad de conversión](diagramas/uml/actividad-divisas.svg) · [Estados de las cotizaciones](diagramas/uml/estados-divisas.svg)

La ficha empieza con `rates = { EUR: 1 }`. `loadRates` llama a `getRates(currencies, signal)` desde el navegador. Si necesita consultar al proveedor, exige una respuesta con base EUR y conserva las cotizaciones positivas y finitas de las monedas del catálogo. Si recibió todas y conoce la próxima actualización del proveedor, puede reutilizarlas al volver a abrir la ficha antes de ese instante. Una respuesta parcial permite reintentar las cotizaciones que faltan. [Carga y vigencia de las cotizaciones](../frontend/simulations/currency.js)

Al seleccionar USD, `renderPrices` vuelve a dibujar la vista previa y el historial. En ambos, `formatMoney` llama a `convertCents(16800, 1.10, 2)` para el total del ejemplo. Obtiene 18.480 centavos y presenta 184,80 USD. Cada concepto se convierte desde su importe original en céntimos de euro. El historial conserva esos originales, de modo que puede usar una cotización distinta en la siguiente visita. [Conversión en unidades menores](../shared/billing.js) · [Presentación del historial](../frontend/simulations/history.js)

## Guardar el escenario elegido

**CU-05 · Guardado.** El cliente elige las 15 plazas. El comercial quiere conservar ese escenario para la siguiente conversación.

1. Deja 15 usuarios, 2,5 GB y 250 llamadas. Pulsa **Guardar simulación**. El botón muestra **Guardando…** y se desactiva mientras espera la respuesta.
2. La API contrasta la base y el tipo de la vista previa con los vigentes y guarda el consumo y sus importes juntos. Tras la confirmación aparece **Simulación guardada**.
3. Comprueba que hay una sola entrada nueva con ese consumo. Aunque hayas guardado con USD en pantalla, la API devuelve `baseCents: 14000`, `taxCents: 2800` y `totalCents: 16800`, todos en céntimos de euro.

### Del formulario a la transacción

![Diagrama de secuencia del guardado. El simulador envía el consumo y la base y el tipo previstos. La API recalcula en una transacción. SQLite confirma el presupuesto si coincide o revierte la operación si el comercial debe revisar el precio.](diagramas/guardar-simulacion.svg)

Las flechas continuas son llamadas y las discontinuas son respuestas. La llamada de la API a `write` reserva el turno de escritura antes de leer los precios. Las dos ramas del recuadro corresponden a dos resultados posibles del mismo envío desde la ficha. [Actividad de guardado](diagramas/uml/actividad-guardado.svg) · [Estados del envío](diagramas/uml/estados-guardado.svg) · [Ampliar la secuencia](diagramas/guardar-simulacion.svg) · [Fuente Mermaid](diagramas/guardar-simulacion.mmd)

**Qué se envía.** Si SQLite asignó a Taller Boreal el `id` 7, el cuerpo de `POST /simulations` para el ejemplo es el siguiente. `expectedQuote` expresa lo que se mostró al comercial. Es opcional en el contrato HTTP y el formulario lo incluye en cada envío.

```json
{
  "customerId": 7,
  "activeUsers": 15,
  "storageGb": 2.5,
  "apiCalls": 250,
  "expectedQuote": { "baseCents": 14000, "taxRate": 0.2 }
}
```

**Dónde se decide el precio.** `readConsumption` valida la forma de esos datos. Dentro de `store.write`, `customerWithPricing` llama a `getCustomer(7)` para obtener el tipo del país y el `tariffId` del plan. `pricingTiers(tariffId)` devuelve los tramos ordenados. La API ejecuta el mismo `calculateInvoice` que la vista previa y compara dos valores, la **base en céntimos** y el **tipo impositivo**. Si, por ejemplo, se edita solo el tramo que empieza en el usuario 51, la base de estas 15 plazas sigue siendo 14.000 céntimos y el guardado puede continuar. [Ruta y comparación](../backend/api.js) · [Lectura de los tramos](../backend/catalog.js)

**Cuándo aparece en el historial.** `addSimulation` inserta el consumo y el tipo aplicado en `simulations`. Usa su nuevo `id` para escribir dos filas en `simulation_amounts`, una de base y otra de impuesto, y relee el desglose. `inTransaction` confirma las tres filas juntas. Si falla la inserción de un importe, revierte también el consumo. Tras el `201`, el navegador inserta el objeto devuelto al principio de `customer.simulations` y llama a `renderHistory`. [Persistencia](../backend/store.js) · [Prueba de reversión al fallar un importe](../tests/api.test.js)

### Qué hacer según la respuesta

| Si al guardar ocurre esto…                                  | Qué hace el comercial                                                                                                                     | Resultado comprobable                                                                                          |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| La base o el tipo han cambiado desde que se abrió la ficha. | Revisa el presupuesto que la interfaz actualiza para el mismo consumo. Vuelve a pulsar **Guardar simulación** si acepta el importe nuevo. | El primer intento devuelve `409` en `pricing`. Solo la confirmación del precio vigente añade una entrada.      |
| SQLite sigue ocupada al agotarse la espera de escritura.    | Conserva el consumo en el formulario y vuelve a guardar cuando se libere la base.                                                         | La API devuelve `503` con `Retry-After: 1`. El intento rechazado deja cero entradas parciales.                 |
| Se interrumpe la red y se pierde la respuesta.              | Reabre la ficha y busca el escenario por fecha y consumo antes de repetir el envío.                                                       | Si ya figura en el historial, el guardado llegó a completarse. Cada nuevo envío aceptado crearía otra entrada. |

El contrato detalla los errores de guardado. Las pruebas reproducen el conflicto de precio en el navegador y el bloqueo de escritura con una base real. [Contrato del guardado](api.md#guardar-una-simulación) · [Pruebas de navegador](../tests/e2e/comercial.spec.js) · [Pruebas de la API con SQLite](../tests/api.test.js)

## Recuperar un presupuesto en otra visita

**CU-06 · Historial.** En una llamada posterior, el comercial necesita saber qué consumo y qué precio se ofrecieron. Parte de la simulación guardada en CU-05.

1. Vuelve al directorio, busca Taller Boreal y abre su ficha. Lee **Historial de simulaciones**. Las entradas de esa empresa aparecen de la más reciente a la más antigua.
2. Localiza el escenario por fecha y consumo. En EUR deben figurar 15 usuarios, 2,5 GB, 250 llamadas y el desglose original de 140,00 €, 28,00 € y 168,00 €. La vista previa del simulador utiliza la tarifa vigente.
3. Para comprobar la persistencia, reinicia los servicios con el mismo archivo SQLite y repite la búsqueda. La ficha debe recuperar la misma entrada una sola vez. Una empresa recién dada de alta muestra su propio historial vacío. [Prueba de reapertura de SQLite y aislamiento entre clientes](../tests/api.test.js)

### Cómo conviven el precio vigente y el histórico

![CU-06. La API lee las condiciones actuales del cliente y los importes históricos dentro de una transacción. La ficha muestra las entradas o el historial vacío.](diagramas/uml/secuencia-historial.svg)

La ficha puede cargar correctamente y devolver cero simulaciones. Si falla la consulta, el comercial recibe un error y puede reintentar. [Actividad de consulta](diagramas/uml/actividad-historial.svg) · [Estados del historial](diagramas/uml/estados-historial.svg)

`GET /customers/{id}` ejecuta `customerWithPricing` y `store.history(id)` dentro de una misma transacción de lectura. La primera llamada obtiene las condiciones actuales del plan y del país. La segunda filtra `simulations` por cliente, une dos veces `simulation_amounts` para recuperar los conceptos `base` y `tax`, y suma ambas cantidades para reconstruir `totalCents`. Ordena por `createdAt DESC, id DESC` para desempatar dos guardados del mismo instante. [Lectura de la ficha](../backend/api.js) · [Consulta del historial](base-de-datos.md#consultar-el-historial-de-un-cliente)

`showCustomer` entrega ambas partes de la respuesta al simulador. `renderEstimate` usa el tipo y los tramos vigentes de la ficha. `renderHistory` recorre las filas guardadas y muestra **el tipo y los importes de cada fila**. Así se puede comparar la oferta de la llamada anterior con lo que costaría hoy el mismo consumo. [Ficha y simulador](../frontend/customers/detail.js) · [Lectura de cada entrada](../frontend/simulations/history.js)

## Revisar una tarifa y comprobar su efecto

**CU-07 · Mantenimiento.** El operador recibe una revisión del precio por volumen. Para reproducirla, usa una base de pruebas con el plan Equipo, que cobra 12,50 € por cada una de las cinco primeras plazas y 9,00 € desde la sexta. Da de alta una empresa francesa con ese plan y guarda el presupuesto de siete usuarios al 20 % de impuesto. [Preparar el plan Equipo](parametria.md#añadir-un-plan-con-su-propia-tarifa)

1. El operador consulta el tramo que empieza en el sexto usuario y lee 900 céntimos. Lo cambia a 850 céntimos condicionando la edición al valor leído. [Editar un tramo con su valor anterior](parametria.md#revisar-el-precio-de-un-tramo)
2. El comercial reabre la ficha y vuelve a introducir siete usuarios. En el simulador ve 79,50 € de base y 95,40 € de total. Al consultar la entrada anterior, ve los 80,50 € de base y 96,60 € de total que había ofrecido.

**Si coinciden dos operadores.** Si ambos leyeron 900 céntimos y el primero ya confirmó 850, el comando de edición del segundo devuelve un conflicto (código de salida `2`). El segundo consulta el precio vigente antes de decidir si aún procede su cambio. [Edición con control de concurrencia](parametria.md#editar-un-valor-con-control-de-concurrencia) · [Prueba de dos ediciones simultáneas](../tests/concurrency.test.js)

### Cómo se coordina el operador con una ficha abierta

![CU-07. El editor compara el valor leído antes de actualizar la fila. El número de filas afectadas distingue la confirmación del conflicto.](diagramas/uml/secuencia-tarifa.svg)

La ejecución termina con un código que el operador puede comprobar en la terminal. Después de un conflicto, otra ejecución puede partir del precio recién consultado. [Actividad de mantenimiento](diagramas/uml/actividad-tarifa.svg) · [Estados de la edición](diagramas/uml/estados-tarifa.svg)

`editParameter`, el punto de entrada de `npm run parametro`, abre otra conexión al mismo archivo SQLite. Entrega a `store.updateParameter` la tabla, la clave, el campo, el valor leído y el nuevo. Para este tramo, `updateCatalogValue` identifica la fila por `tariffId` y `fromUser = 6`. La actualización exige además `unitCents = 900` y asigna `850` en esa misma sentencia. Una fila modificada confirma la edición. Cero filas indican que hay que volver a consultar el dato. [Comando de edición](../backend/edit-parameter.js) · [Actualización condicional](../backend/catalog.js)

El siguiente `GET` de la ficha puede leer el nuevo precio tras la confirmación. Si el comercial ya tenía en pantalla la base anterior de 8.050 céntimos para siete usuarios, su siguiente guardado activa la rama `409` de CU-05. `refreshPricing` vuelve a pedir la ficha, sustituye `pricingTiers`, `taxRate` y `simulations`, y conserva los valores de los controles. El comercial revisa los **95,40 €** antes de confirmar. Los **96,60 €** que guardó antes del cambio proceden de las filas históricas de CU-06. [Actualización de la ficha tras el conflicto](../frontend/simulations/simulator.js) · [Prueba de revisión del precio en el navegador](../tests/e2e/comercial.spec.js)
