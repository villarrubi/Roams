# Mantenimiento de la parametría

Con cuentas personales, edita la parametría desde **Control** para conservar el autor, la confirmación y los valores del cambio. Los ejemplos SQL de esta guía sirven para bases desechables o para mantenimiento fuera del registro de la aplicación. Los valores de instalación están en el archivo de datos iniciales. Una vez creada la base, modifica sus filas para cambiar los valores vigentes. El catálogo queda disponible en `GET /catalog` y el frontend lo consulta al navegar. La facturación utiliza la tarifa del plan y el impuesto del país vigentes al guardar. [Datos iniciales](../backend/sql/seed.sql) · [Contrato del catálogo](api.md#consultar-la-parametría)

Para reproducir los ejemplos en un archivo de pruebas, arranca la API con `DB_PATH` apuntando a ese archivo y abre el mismo archivo en el cliente SQLite. Los ejemplos de alta están pensados para ejecutarse una vez. Activa las claves foráneas en **cada conexión** de mantenimiento, antes de abrir una transacción.

```sql
PRAGMA foreign_keys = ON;
PRAGMA read_uncommitted = OFF;
PRAGMA busy_timeout = 5000;
PRAGMA foreign_keys;
PRAGMA user_version;
```

En una instalación actual, `foreign_keys` devuelve `1` y `user_version` devuelve `9`. Ante un error al editar varias filas, ejecuta `ROLLBACK` en la conexión antes de repetir el bloque. El [panel de administración](../README.md#panel-de-administración) también permite mantener la parametría y las empresas.

## Editar un valor con control de concurrencia

En una base de pruebas sin cuentas personales, ejecuta `npm run parametro -- tabla clave [clave2] campo valorLeído valorNuevo` con el mismo `DB_PATH` que la API. El comando admite las seis tablas de catálogo. Para `tariff_tiers`, indica primero `tariffId` y después `fromUser`. Usa punto decimal en los impuestos y comillas para textos con espacios.

El comando actualiza el campo solo si la clave existe y el valor sigue siendo el que leíste. El código de salida `0` confirma el cambio. El `2` indica que la fila desapareció o el campo tiene otro valor. En ese caso, vuelve a consultarlo y decide si la edición sigue teniendo sentido. El código `1` indica un error de ejecución o un bloqueo temporal.

En un cliente SQL puedes aplicar la misma comprobación incluyendo la clave completa y el valor leído en el `WHERE`. Un `UPDATE` filtrado solo por la clave puede sobrescribir el cambio de otro operador. Para una decisión que depende de varios campos o filas, abre una transacción corta con `BEGIN IMMEDIATE`, lee dentro de ella todos los valores de los que depende la decisión y confirma los cambios juntos.

## Añadir un plan con su propia tarifa

Este ejemplo crea el plan Equipo, con 12,50 € por usuario para las cinco primeras posiciones y 9,00 € desde la sexta. Se utilizan los nombres únicos para encontrar las claves asignadas por SQLite.

```sql
BEGIN IMMEDIATE;

INSERT INTO tariffs (name, firstUnitCents) VALUES ('Equipo mensual', 1250);

INSERT INTO tariff_tiers (tariffId, fromUser, unitCents)
VALUES ((SELECT id FROM tariffs WHERE name = 'Equipo mensual'), 6, 900);

INSERT INTO plans (name, tariffId)
VALUES ('Equipo', (SELECT id FROM tariffs WHERE name = 'Equipo mensual'));

COMMIT;
```

Abre de nuevo el alta y selecciona Equipo y Francia. Con el tipo inicial francés del 20 %, cinco usuarios dan una base de 62,50 € y seis, de 71,50 €. Con siete, la base es 80,50 €, el impuesto 16,10 € y el total 96,60 €. Guarda el escenario de siete usuarios para contrastarlo después.

## Revisar el precio de un tramo

El precio que se cobra desde el primer usuario se edita en `tariffs.firstUnitCents`. Los cambios a partir de un umbral se editan en `tariff_tiers`, identificando el tramo por `tariffId` y `fromUser`.

Este bloque baja el precio a 8,50 € por usuario a partir del sexto.

```sql
BEGIN IMMEDIATE;

UPDATE tariff_tiers
SET unitCents = 850
WHERE tariffId = (SELECT id FROM tariffs WHERE name = 'Equipo mensual')
  AND fromUser = 6 AND unitCents = 900;

SELECT changes() AS tramosModificados;
COMMIT;
```

Si `tramosModificados` vale cero, revisa el tramo y su precio vigente. Si vale uno, vuelve a abrir la ficha y prueba siete usuarios con el mismo impuesto. Ahora corresponden 79,50 € de base, 15,90 € de impuesto y 95,40 € de total. La simulación anterior conserva sus 96,60 €. Un cambio en una tarifa alcanza a todos los planes asociados. Para dar otro precio a un solo plan, crea una tarifa propia y actualiza `plans.tariffId` de ese plan con el comando de edición.

## Añadir un país con moneda y control fiscal

Este ejemplo de pruebas registra Japón con el yen, cero decimales, un tipo **ficticio** del 12,5 % y el control alfanumérico genérico. En una instalación de uso comercial, configura el tipo y el validador acordados para el país. Utiliza los identificadores ISO 3166-1 alfa-2 para países e ISO 4217 para monedas. SQLite comprueba la longitud y las mayúsculas de los códigos.

```sql
BEGIN IMMEDIATE;

INSERT INTO currencies (code, name, minorUnits) VALUES ('JPY', 'Yen', 0);
INSERT INTO countries (code, name, currencyCode, taxRate, taxIdScheme)
VALUES ('JP', 'Japón', 'JPY', 0.125, 'ALPHANUMERIC');

COMMIT;
```

Para revisar el impuesto del país de pruebas del 12,5 % al 15 %, ejecuta en la terminal:

```sh
npm run parametro -- countries JP taxRate 0.125 0.15
```

Consulta el valor guardado desde SQLite.

```sql
SELECT c.code, c.name, m.code AS moneda, m.minorUnits, c.taxRate, v.code AS validador
FROM countries AS c
JOIN currencies AS m ON m.code = c.currencyCode
JOIN tax_id_schemes AS v ON v.code = c.taxIdScheme
WHERE c.code = 'JP';
```

La relación con `currencies` permite reutilizar la moneda de otro país. El selector puede mostrar JPY cuando el proveedor entregue una cotización válida. La ficha muestra la moneda principal del país y los presupuestos se conservan en céntimos de EUR.

El catálogo inicial ofrece tres esquemas. `ES_NIF` comprueba documentos españoles, `FR_SIREN` comprueba el SIREN francés y `ALPHANUMERIC` comprueba el formato alfanumérico genérico. Selecciona un esquema compatible con el identificador que se vaya a admitir. Un algoritmo nacional adicional requiere implementarlo y probarlo en el dominio antes de asignarlo a un país. [Validación fiscal](../shared/tax-id.js)
