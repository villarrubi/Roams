# Base de datos SQLite

La API abre `data/saas-o-matic.sqlite` al arrancar desde la raíz del proyecto. `DB_PATH` permite elegir otro archivo. El catálogo incluye países, esquemas fiscales, planes, tarifas, tramos, monedas y cambios manuales. Otras tres tablas guardan empresas y presupuestos. Una tabla auxiliar conserva el mayor identificador de empresa eliminado. [Esquema inicial](../backend/sql/schema.sql) · [Ampliación de la versión 2](../backend/sql/manual-rates.sql)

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
```

El número junto a cada tabla indica cuántas de sus filas pueden corresponder a una fila del otro extremo. Por ejemplo, el `1` junto a `customers` significa que cada simulación pertenece a un único cliente. El `0..N` junto a `simulations` significa que un cliente puede tener cero, una o muchas simulaciones.

El `0..2` junto a `simulation_amounts` refleja lo que permite SQLite. Cada simulación admite como máximo una fila de base y una de impuesto. La API guarda ambas en la misma transacción.

## Catálogos y claves

| Tabla            | Clave primaria       | Datos que dependen de la clave                                                                                                                                                                                      |
| ---------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `currencies`     | `code`               | Código de moneda de tres letras en mayúsculas. `name` es su nombre y `minorUnits` el número de decimales (de 0 a 4) para redondear y mostrar sus importes. La moneda de facturación EUR conserva sus dos decimales. |
| `tax_id_schemes` | `code`               | `hint` orienta al comercial al introducir un identificador. El código selecciona el algoritmo de validación.                                                                                                        |
| `countries`      | `code`               | Código de país de dos letras en mayúsculas. `name`, `currencyCode` → `currencies`, `taxRate` (fracción vigente) y `taxIdScheme` → `tax_id_schemes`. Varios países pueden compartir moneda o validador.              |
| `tariffs`        | `id`                 | `name` es único. `firstUnitCents` fija el precio mensual por usuario desde el primero, en céntimos de euro.                                                                                                         |
| `tariff_tiers`   | `tariffId, fromUser` | `tariffId` referencia la tarifa. `fromUser` es el primer usuario de un tramo adicional, como mínimo el segundo. `unitCents` fija el precio mensual por usuario desde ese umbral.                                    |
| `plans`          | `id`                 | `name` es único y `tariffId` referencia la tarifa. Varios planes pueden utilizar la misma tarifa.                                                                                                                   |

El precio de cada franja se aplica hasta el usuario anterior al siguiente umbral. La última franja cubre los usuarios restantes. Una tarifa con solo el precio inicial ya permite calcular cualquier consumo.

## Clientes y presupuestos

| Tabla                | Clave primaria       | Datos que dependen de la clave                                                                                                                                                                           |
| -------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `customers`          | `id`                 | `companyName`, `taxId` como texto normalizado, `email`, `countryCode` → `countries` y `planId` → `plans`. El cliente se identifica internamente por `id`.                                                |
| `simulations`        | `id`                 | `customerId` → `customers`, instante UTC `createdAt`, `activeUsers` y `apiCalls` enteros, `storageGb` decimal, y `taxRate` efectivamente aplicado al guardar.                                            |
| `simulation_amounts` | `simulationId, kind` | `simulationId` referencia la simulación. `amountCents` es el importe histórico entero y no negativo en céntimos de euro del concepto `base` o `tax`. La API escribe ambos en la transacción de guardado. |

La API devuelve `baseCents` y `taxCents` a partir de esos dos importes. `totalCents` es su suma. El historial conserva los importes acordados aunque después cambien la tarifa del plan o el tipo del país. La fecha y el identificador de simulación desempatan el orden del historial, del más reciente al más antiguo.

## Por qué cumple la tercera forma normal

Cada campo contiene un solo valor. En las tablas con clave compuesta, el dato depende de **toda la clave**. Por ejemplo, conocer el usuario inicial del tramo es insuficiente para averiguar su precio. También hace falta la tarifa. Igualmente, el importe de una simulación depende del concepto consultado.

Los nombres de plan y tarifa son claves alternativas únicas en sus respectivas tablas. Las dependencias entre entidades se representan con claves foráneas. A partir de un cliente se puede llegar a su moneda por `countryCode → countries.currencyCode → currencies` y a sus precios por `planId → plans.tariffId → tariffs`. Cada descripción y cada precio se mantiene en la tabla cuya clave lo determina. En cada dependencia funcional no trivial propia de una tabla, el determinante es una clave candidata o una superclave.

El tipo aplicado y los importes históricos son hechos del presupuesto en el instante del guardado. Dos simulaciones del mismo cliente y consumo pueden tener importes distintos si la parametría cambió entre ambas. El total, en cambio, siempre está determinado por la suma de dos importes históricos y se calcula al leer.

## Creación y migración

Sobre un archivo vacío, el arranque crea el esquema e inserta el catálogo inicial en una transacción. Al abrir una base de la versión anterior, con `customers` y `simulations`, la migración relaciona los clientes con sus países y planes y transfiere el consumo, las fechas, el impuesto aplicado y los importes originales. Se mantienen los identificadores de cliente y de simulación. La versión 2 añade la cotización manual opcional y reserva los identificadores de cliente retirados. La versión 3 añade cuentas, la secuencia de auditoría y su cabecera. La migración conserva empresas, presupuestos y cotizaciones. La versión 4 asocia un correo único a cada cuenta y mantiene el identificador de auditoría independiente del correo. La versión 5 migra el rol anterior a `staff_roles`, con una fila única por cuenta y rol. La versión 6 añade `staff_accounts.passwordVerifier` con la versión de scrypt, la sal y el hash de cada contraseña. Se conservan las asignaciones y la auditoría. La versión 7 crea un índice sobre el actor de los eventos existentes para acelerar el historial personal. La versión 8 indexa las empresas por nombre, país e identificador fiscal y plan, los planes por tarifa y las cuentas con rol maestro. La versión 9 añade las reservas temporales de verificación de contraseña, indexadas por cuenta, origen y caducidad. La versión 10 añade `password_reset_requests` para limitar las solicitudes y `password_reset_tokens` para comprobar los enlaces de un solo uso. Las solicitudes conservan huellas HMAC del correo y del origen de red. Los enlaces guardan su huella, la cuenta, la generación y la caducidad. La versión 11 añade la marca de cambio obligatorio a cada cuenta y los instantes de fallo a `staff_login_failures`. Al migrar, las cuentas empiezan con la marca desactivada. La versión 12 añade `admin_passkeys`. Guarda la huella y la caducidad de la invitación o el identificador, la clave pública y el contador de la llave de administración. La instalación comienza sin llaves vinculadas al nuevo flujo. Tras confirmar la transacción, `PRAGMA user_version` vale `12`. Una referencia anterior que no se pueda resolver o un total histórico que no cuadre con su desglose cancela la migración completa. Los siguientes arranques respetan la parametría del archivo. [Migración](../backend/database.js) · [Mantenimiento de la parametría](parametria.md)

## Aislamiento y concurrencia

La API activa el diario WAL en las bases en disco y mantiene desactivadas las lecturas sin confirmar. El catálogo y la ficha se leen dentro de una transacción. Desde su primera consulta, cada petición ve la misma instantánea hasta terminar, aunque otra conexión confirme cambios de precios o añada filas. La siguiente petición ya puede verlos. El archivo y sus auxiliares `-wal` y `-shm` deben estar en un sistema de archivos local al que accedan los procesos del mismo equipo. Para copiar una base en uso, utiliza la copia de seguridad de SQLite. [Aislamiento en SQLite](https://www.sqlite.org/isolation.html) · [Funcionamiento de WAL](https://www.sqlite.org/wal.html)

Las altas y los presupuestos reservan el turno de escritura con `BEGIN IMMEDIATE` antes de leer los datos que necesitan. El consumo, la base y el impuesto se confirman juntos. Si falla un paso, se revierte la operación. Si otro escritor retiene el turno, la API espera hasta cinco segundos y, si sigue ocupado, responde `503`. [Errores y reintentos de la API](api.md#errores)

Cuando un operador lee un parámetro y decide su nuevo valor más tarde, el comando de edición compara el valor leído y escribe el nuevo en una única sentencia. Una edición concurrente del mismo campo con otro valor da lugar a un conflicto que el operador puede revisar. [Editar la parametría](parametria.md#editar-un-valor-con-control-de-concurrencia) · [Pruebas con conexiones independientes](../tests/concurrency.test.js)

## Consultar el historial de un cliente

En un visor SQLite, sustituye `1` por el identificador de la ficha. La consulta recupera los importes históricos en céntimos, incluso después de una revisión de precios.

```sql
SELECT c.companyName, s.createdAt, s.activeUsers, s.storageGb, s.apiCalls, s.taxRate,
       b.amountCents AS baseCents, t.amountCents AS taxCents,
       b.amountCents + t.amountCents AS totalCents
FROM simulations AS s
JOIN customers AS c ON c.id = s.customerId
JOIN simulation_amounts AS b ON b.simulationId = s.id AND b.kind = 'base'
JOIN simulation_amounts AS t ON t.simulationId = s.id AND t.kind = 'tax'
WHERE c.id = 1
ORDER BY s.createdAt DESC, s.id DESC;
```

Con los datos iniciales, el ejemplo de Taller Boreal devuelve 15 usuarios, 2,5 GB, 250 llamadas, un tipo de 0,2 y los importes `14000`, `2800` y `16800`. [Caso de uso del guardado](casos-de-uso.md#guardar-el-escenario-elegido)
