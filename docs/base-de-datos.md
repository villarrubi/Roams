# Referencia técnica de SQLite

El responsable de datos puede utilizar esta referencia para revisar una migración o cotejar un presupuesto guardado. Para el trabajo diario con precios y planes, utiliza [Gestión del catálogo](parametria.md).

La API abre `data/saas-o-matic.sqlite` al arrancar desde la raíz del proyecto. `DB_PATH` permite elegir otro archivo. El catálogo incluye países, esquemas fiscales, planes, tarifas, tramos, monedas y cambios manuales. Otras cuatro tablas guardan empresas, presupuestos y sus importes históricos. `deleted_customer_high_water` conserva el mayor identificador de empresa eliminado. El esquema 13 incluye además las tablas de acceso y auditoría descritas más abajo. [Esquema inicial](../backend/sql/schema.sql) · [Ampliación de la versión 2](../backend/sql/manual-rates.sql)

## Diagrama entidad-relación

```mermaid
---
config:
  class:
    hideEmptyMembersBox: true
---
classDiagram
    direction TB
    currencies "1" -- "0..N" countries : es moneda principal de
    currencies "1" -- "0..1" currency_rates : admite cambio manual
    tax_id_schemes "1" -- "0..N" countries : valida identificadores de
    countries "1" -- "0..N" customers : es el país de
    tariffs "1" -- "0..N" tariff_tiers : define tramos
    tariffs "1" -- "0..N" plans : se aplica a
    plans "1" -- "0..N" customers : es elegido por
    customers "1" -- "0..N" simulations : guarda
    simulations "1" -- "0..2" simulation_amounts : desglosa su importe en
    simulations "1" -- "0..1" simulation_quotes : conserva su oferta en otra moneda
```

El número junto a cada tabla indica cuántas de sus filas pueden corresponder a una fila del otro extremo. Por ejemplo, el `1` junto a `customers` significa que cada simulación pertenece a un único cliente. El `0..N` junto a `simulations` significa que un cliente puede tener cero, una o muchas simulaciones.

El `0..2` junto a `simulation_amounts` refleja lo que permite SQLite. Cada simulación admite como máximo una fila de base y una de impuesto. La API guarda ambas en la misma transacción.

## Catálogos y claves

| Tabla            | Clave primaria                | Datos que dependen de la clave                                                                                                                                                                                      |
| ---------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `currencies`     | `code`                        | Código de moneda de tres letras en mayúsculas. `name` es su nombre y `minorUnits` el número de decimales (de 0 a 4) para redondear y mostrar sus importes. La moneda de facturación EUR conserva sus dos decimales. |
| `currency_rates` | `currencyCode` → `currencies` | Cambio manual positivo en `unitsPerEuro`. EUR es la base. Al retirar la fila de una divisa extranjera, el panel vuelve al cambio automático.                                                                        |
| `tax_id_schemes` | `code`                        | `hint` orienta al comercial al introducir un identificador. El código selecciona el algoritmo de validación.                                                                                                        |
| `countries`      | `code`                        | Código de país de dos letras en mayúsculas. `name`, `currencyCode` → `currencies`, `taxRate` (fracción vigente) y `taxIdScheme` → `tax_id_schemes`. Varios países pueden compartir moneda o validador.              |
| `tariffs`        | `id`                          | `name` es único. `firstUnitCents` fija el precio mensual por usuario desde el primero, en céntimos de euro.                                                                                                         |
| `tariff_tiers`   | `tariffId, fromUser`          | `tariffId` referencia la tarifa. `fromUser` es el primer usuario de un tramo adicional, como mínimo el segundo. `unitCents` fija el precio mensual por usuario desde ese umbral.                                    |
| `plans`          | `id`                          | `name` es único y `tariffId` referencia la tarifa. Varios planes pueden utilizar la misma tarifa.                                                                                                                   |

El precio de cada franja se aplica hasta el usuario anterior al siguiente umbral. La última franja cubre los usuarios restantes. Una tarifa con solo el precio inicial ya permite calcular cualquier consumo.

## Clientes y presupuestos

| Tabla                | Clave primaria                 | Datos que dependen de la clave                                                                                                                                                                           |
| -------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `customers`          | `id`                           | `companyName`, `taxId` como texto normalizado, `email`, `countryCode` → `countries` y `planId` → `plans`. El cliente se identifica internamente por `id`.                                                |
| `simulations`        | `id`                           | `customerId` → `customers`, instante UTC `createdAt`, `activeUsers` y `apiCalls` enteros, `storageGb` decimal, y `taxRate` efectivamente aplicado al guardar.                                            |
| `simulation_amounts` | `simulationId, kind`           | `simulationId` referencia la simulación. `amountCents` es el importe histórico entero y no negativo en céntimos de euro del concepto `base` o `tax`. La API escribe ambos en la transacción de guardado. |
| `simulation_quotes`  | `simulationId` → `simulations` | Moneda ofertada, decimales y cambio aplicado. `baseMinor`, `taxMinor` y `totalMinor` se conservan en unidades menores de esa moneda.                                                                     |

La API devuelve `baseCents` y `taxCents` a partir de esos dos importes. `totalCents` es su suma. El historial conserva los importes acordados aunque después cambien la tarifa del plan o el tipo del país. La fecha y el identificador de simulación desempatan el orden del historial, del más reciente al más antiguo.

## Cuentas, recuperación y auditoría

| Tablas                                             | Datos y relaciones                                                                                                                                                           |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `staff_accounts`, `staff_addresses`, `staff_roles` | La cuenta se identifica por `login`. Tiene un correo único, uno o varios roles, un verificador de contraseña y una generación que permite invalidar sesiones tras un cambio. |
| `admin_passkeys`                                   | Datos históricos de llaves e invitaciones de administración de versiones anteriores. El acceso actual se valida con la contraseña en `staff_accounts`.                       |
| `login_attempts`, `staff_login_failures`           | Las reservas por cuenta y origen limitan las comprobaciones de contraseña. El historial reciente de fallos por `login` permite exigir el cambio obligatorio.                 |
| `password_reset_requests`, `password_reset_tokens` | Las solicitudes se limitan mediante huellas de cuenta y origen. Cada token se comprueba por su huella, la cuenta, la generación y la caducidad.                              |
| `audit_entries`, `audit_state`                     | Cada evento conserva su secuencia, contenido y HMAC. La cabecera indica la última secuencia y su firma.                                                                      |

Las sesiones y las confirmaciones de operación viven en memoria del proceso. Para restaurar la instalación hacen falta tanto SQLite como el origen y la clave de auditoría protegidos en el perfil del servicio. El comando de copia reúne esos datos en un archivo cifrado. [Copia y restauración](operacion-y-pruebas.md#copia-y-restauración-en-otro-equipo)

## Por qué cumple la tercera forma normal

Cada campo contiene un solo valor. En las tablas con clave compuesta, el dato depende de **toda la clave**. Por ejemplo, conocer el usuario inicial del tramo es insuficiente para averiguar su precio. También hace falta la tarifa. Igualmente, el importe de una simulación depende del concepto consultado.

Los nombres de plan y tarifa son claves alternativas únicas en sus respectivas tablas. Las dependencias entre entidades se representan con claves foráneas. A partir de un cliente se puede llegar a su moneda por `countryCode → countries.currencyCode → currencies` y a sus precios por `planId → plans.tariffId → tariffs`. Cada descripción y cada precio se mantiene en la tabla cuya clave lo determina. En cada dependencia funcional no trivial propia de una tabla, el determinante es una clave candidata o una superclave.

El tipo aplicado y los importes históricos son hechos del presupuesto en el instante del guardado. Dos simulaciones del mismo cliente y consumo pueden tener importes distintos si la parametría cambió entre ambas. El total en euros se calcula al leer. El total ofertado en otra moneda se redondea directamente desde el total en EUR y se guarda como se presentó en pantalla.

## Creación y migración

Sobre un archivo vacío, el arranque crea el esquema e inserta el catálogo inicial en una transacción. Al abrir una base de la versión anterior, con `customers` y `simulations`, la migración relaciona los clientes con sus países y planes y transfiere el consumo, las fechas, el impuesto aplicado y los importes originales. Se mantienen los identificadores de cliente y de simulación. La versión 2 añade la cotización manual opcional y reserva los identificadores de cliente retirados. La versión 3 añade cuentas, la secuencia de auditoría y su cabecera. La migración conserva empresas, presupuestos y cotizaciones. La versión 4 asocia un correo único a cada cuenta y mantiene el identificador de auditoría independiente del correo. La versión 5 migra el rol anterior a `staff_roles`, con una fila única por cuenta y rol. La versión 6 añade `staff_accounts.passwordVerifier` con la versión de scrypt, la sal y el hash de cada contraseña. Se conservan las asignaciones y la auditoría. La versión 7 crea un índice sobre el actor de los eventos existentes para acelerar el historial personal. La versión 8 indexa las empresas por nombre, país e identificador fiscal y plan, los planes por tarifa y las cuentas con rol maestro. La versión 9 añade las reservas temporales de verificación de contraseña, indexadas por cuenta, origen y caducidad. La versión 10 añade `password_reset_requests` para limitar las solicitudes y `password_reset_tokens` para comprobar los enlaces de un solo uso. Las solicitudes conservan huellas HMAC del correo y del origen de red. Los enlaces guardan su huella, la cuenta, la generación y la caducidad. La versión 11 añade la marca de cambio obligatorio a cada cuenta y los instantes de fallo a `staff_login_failures`. Al migrar, las cuentas empiezan con la marca desactivada. La versión 12 añade `admin_passkeys`. Guarda la huella y la caducidad de la invitación o el identificador, la clave pública y el contador de la llave de administración. Las instalaciones actuales conservan esa tabla por compatibilidad. La versión 13 añade `simulation_quotes` para los nuevos presupuestos en moneda extranjera. Los presupuestos anteriores conservan los importes registrados en EUR. Tras confirmar la transacción, `PRAGMA user_version` vale `13`. Una referencia anterior que no se pueda resolver o un total histórico que no cuadre con su desglose cancela la migración completa. Los siguientes arranques respetan la parametría del archivo. [Migración](../backend/database.js) · [Mantenimiento de la parametría](parametria.md)

## Aislamiento y concurrencia

La API activa el diario WAL en las bases en disco y mantiene desactivadas las lecturas sin confirmar. El catálogo y la ficha se leen dentro de una transacción. Desde su primera consulta, cada petición ve la misma instantánea hasta terminar, aunque otra conexión confirme cambios de precios o añada filas. La siguiente petición ya puede verlos. El archivo y sus auxiliares `-wal` y `-shm` deben estar en un sistema de archivos local al que accedan los procesos del mismo equipo. Para una instalación con cuentas, `npm run copia -- crear` usa la API de copia de SQLite e incluye la configuración protegida. [Aislamiento en SQLite](https://www.sqlite.org/isolation.html) · [Funcionamiento de WAL](https://www.sqlite.org/wal.html)

Las altas y los presupuestos reservan el turno de escritura con `BEGIN IMMEDIATE` antes de leer los datos que necesitan. El consumo, la base y el impuesto se confirman juntos. Si falla un paso, se revierte la operación. Si otro escritor retiene el turno, la API espera hasta cinco segundos y, si sigue ocupado, responde `503`. [Errores y reintentos de la API](api.md#errores)

En Control, la API coteja `If-Match` con la revisión de la fila antes de cambiarla. En una base de pruebas sin cuentas personales, el comando de edición compara el valor leído y escribe el nuevo en una única sentencia. Una edición concurrente del mismo campo con otro valor da lugar a un conflicto que el operador puede revisar. [Editar un valor en la base de pruebas](#editar-un-valor-con-control-de-concurrencia) · [Pruebas con conexiones independientes](../tests/concurrency.test.js)

## Consultar el historial de un cliente

En un visor SQLite, sustituye `1` por el identificador de la ficha. La consulta devuelve los céntimos de euro y, cuando se guardó una oferta en otra moneda, sus decimales, el cambio y los importes en unidades menores de esa moneda. Las columnas de `q` quedan vacías para un presupuesto en euros o anterior al esquema 13.

```sql
SELECT c.companyName, s.createdAt, s.activeUsers, s.storageGb, s.apiCalls, s.taxRate,
       b.amountCents AS baseCents, t.amountCents AS taxCents,
       b.amountCents + t.amountCents AS totalCents,
       q.code, q.minorUnits, q.unitsPerEuro, q.baseMinor, q.taxMinor, q.totalMinor
FROM simulations AS s
JOIN customers AS c ON c.id = s.customerId
JOIN simulation_amounts AS b ON b.simulationId = s.id AND b.kind = 'base'
JOIN simulation_amounts AS t ON t.simulationId = s.id AND t.kind = 'tax'
LEFT JOIN simulation_quotes AS q ON q.simulationId = s.id
WHERE c.id = 1
ORDER BY s.createdAt DESC, s.id DESC;
```

Con los datos iniciales, el ejemplo de Taller Boreal devuelve 15 usuarios, 2,5 GB, 250 llamadas, un tipo de 0,2 y los importes `14000`, `2800` y `16800`. [Caso de uso del guardado](casos-de-uso.md#guardar-el-escenario-elegido)

## Ejercicios SQL en una base de pruebas

Los ejemplos usan un archivo nuevo sin cuentas personales. Desde la raíz de la entrega, selecciona una ruta de pruebas disponible e inicializa el esquema y el catálogo. Usa esa misma terminal para los comandos posteriores. Las escrituras SQL directas quedan fuera del registro de operaciones del panel.

```powershell
$env:DB_PATH = 'data/ejercicio-parametria.sqlite'
node --input-type=module -e "import { openStore } from './backend/store.js'; openStore(process.env.DB_PATH).close()"
```

En tu cliente SQLite, abre ese archivo y activa las claves foráneas en cada conexión antes de iniciar una transacción.

```sql
PRAGMA foreign_keys = ON;
PRAGMA read_uncommitted = OFF;
PRAGMA busy_timeout = 5000;
PRAGMA foreign_keys;
PRAGMA user_version;
```

Comprueba que `foreign_keys` devuelve `1` y `user_version`, `13`. Ejecuta las altas siguientes una sola vez. Si una sentencia falla en una transacción, ejecuta `ROLLBACK` en la conexión antes de repetir el bloque. El arranque normal de la API inicializa las cuentas personales, así que para este ejercicio de consola deja la API apuntando a su propia base.

### Crear y revisar una tarifa de prueba

Este bloque crea el plan Equipo, con una tarifa de 12,50 € por usuario desde el primero y 9,00 € desde el sexto.

```sql
BEGIN IMMEDIATE;

INSERT INTO tariffs (name, firstUnitCents) VALUES ('Equipo mensual', 1250);

INSERT INTO tariff_tiers (tariffId, fromUser, unitCents)
VALUES ((SELECT id FROM tariffs WHERE name = 'Equipo mensual'), 6, 900);

INSERT INTO plans (name, tariffId)
VALUES ('Equipo', (SELECT id FROM tariffs WHERE name = 'Equipo mensual'));

COMMIT;
```

Para bajar el segundo tramo a 8,50 €, condiciona la edición al precio que acabas de leer. El resultado de `changes()` vale uno si se modificó la fila. Si vale cero, vuelve a consultarla antes de decidir otro cambio.

```sql
BEGIN IMMEDIATE;

UPDATE tariff_tiers
SET unitCents = 850
WHERE tariffId = (SELECT id FROM tariffs WHERE name = 'Equipo mensual')
  AND fromUser = 6 AND unitCents = 900;

SELECT changes() AS tramosModificados;
COMMIT;
```

### Editar un valor con control de concurrencia

En esta base puedes usar `npm run parametro -- tabla clave [clave2] campo valorLeído valorNuevo`. El comando admite las seis tablas del catálogo inicial. Para `tariff_tiers`, las claves son `tariffId` y `fromUser`, en ese orden. Usa punto decimal y comillas para textos con espacios. El código de salida `0` confirma la edición. El `2` indica que el valor ya cambió o que la fila desapareció. El `1` señala un fallo de ejecución o un bloqueo temporal.

### Añadir un país y comprobar su impuesto

El siguiente ejemplo utiliza el yen y un impuesto **ficticio** del 12,5 %. Crea la moneda antes de asociarla a un país y selecciona un validador fiscal implementado.

```sql
BEGIN IMMEDIATE;

INSERT INTO currencies (code, name, minorUnits) VALUES ('JPY', 'Yen', 0);
INSERT INTO countries (code, name, currencyCode, taxRate, taxIdScheme)
VALUES ('JP', 'Japón', 'JPY', 0.125, 'ALPHANUMERIC');

COMMIT;
```

En la terminal del ejercicio, cambia el tipo al 15 % y comprueba el resultado en el cliente SQLite.

```sh
npm run parametro -- countries JP taxRate 0.125 0.15
```

```sql
SELECT c.code, c.name, m.code AS moneda, m.minorUnits, c.taxRate, v.code AS validador
FROM countries AS c
JOIN currencies AS m ON m.code = c.currencyCode
JOIN tax_id_schemes AS v ON v.code = c.taxIdScheme
WHERE c.code = 'JP';
```

La consulta debe devolver el país `JP`, la moneda `JPY`, cero decimales, el impuesto `0.15` y el validador `ALPHANUMERIC`. [Ejemplo equivalente en el panel para planes y tarifas](parametria.md#añadir-un-plan-con-su-propia-tarifa)
