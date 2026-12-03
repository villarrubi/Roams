# Base de datos SQLite

La API abre `data/saas-o-matic.sqlite` al arrancar desde la raíz del proyecto. Si falta el directorio, lo crea. Dentro de una transacción inicializa las dos tablas y el índice del historial. Los siguientes arranques reutilizan el archivo. La variable `DB_PATH` permite elegir otra ubicación. [Inicialización y consultas](../backend/store.js)

## Diagrama entidad-relación

```mermaid
erDiagram
    customers ||--o{ simulations : tiene
    customers {
        INTEGER id PK
        TEXT companyName
        TEXT taxId
        TEXT email
        TEXT country
        TEXT plan
    }
    simulations {
        INTEGER id PK
        INTEGER customerId FK
        TEXT createdAt
        INTEGER activeUsers
        REAL storageGb
        INTEGER apiCalls
        REAL taxRate
        INTEGER baseCents
        INTEGER taxCents
        INTEGER totalCents
    }
```

Un cliente recién creado puede tener cero simulaciones. Cada simulación pertenece a un único cliente mediante `simulations.customerId → customers.id`. Ambas tablas son `STRICT`, sus identificadores son claves primarias enteras asignadas por SQLite y las demás columnas son obligatorias. La conexión activa la comprobación de claves foráneas.

## Diccionario de datos

### `customers` · ficha de empresa

| Columna       | Tipo SQLite | Significado y ejemplo                                                                                  |
| ------------- | ----------- | ------------------------------------------------------------------------------------------------------ |
| `id`          | `INTEGER`   | Identificador interno usado en la URL de la ficha y en las simulaciones, por ejemplo `1`.              |
| `companyName` | `TEXT`      | Razón social tal como se muestra en el directorio, por ejemplo `Taller Boreal`.                        |
| `taxId`       | `TEXT`      | Identificador fiscal normalizado, por ejemplo `422260208`. El tipo texto conserva los ceros iniciales. |
| `email`       | `TEXT`      | Correo de contacto validado en el alta.                                                                |
| `country`     | `TEXT`      | Código de país del catálogo, como `FR`. La API lo usa para obtener el impuesto vigente.                |
| `plan`        | `TEXT`      | Plan elegido en el alta, `Esencial` o `Profesional`.                                                   |

La clave que distingue dos filas de cliente es `id`. El esquema permite repetir un identificador fiscal, por lo que la búsqueda exacta por `taxId` devuelve una lista.

### `simulations` · presupuesto guardado

| Columna       | Tipo SQLite | Significado, unidad y restricciones                                                |
| ------------- | ----------- | ---------------------------------------------------------------------------------- |
| `id`          | `INTEGER`   | Identificador de la simulación.                                                    |
| `customerId`  | `INTEGER`   | Clave foránea obligatoria a `customers.id`.                                        |
| `createdAt`   | `TEXT`      | Instante UTC que asigna SQLite al insertar. Incluye milisegundos y termina en `Z`. |
| `activeUsers` | `INTEGER`   | Usuarios activos, cantidad ≥ 0.                                                    |
| `storageGb`   | `REAL`      | Almacenamiento en GB, cantidad ≥ 0. Admite valores como `2.5`.                     |
| `apiCalls`    | `INTEGER`   | Número estimado de llamadas, cantidad ≥ 0.                                         |
| `taxRate`     | `REAL`      | Fracción impositiva aplicada, ≥ 0. Por ejemplo, `0.2` representa el 20 %.          |
| `baseCents`   | `INTEGER`   | Base en céntimos de euro, ≥ 0.                                                     |
| `taxCents`    | `INTEGER`   | Impuesto redondeado en céntimos de euro, ≥ 0.                                      |
| `totalCents`  | `INTEGER`   | Total en céntimos de euro. SQLite exige `totalCents = baseCents + taxCents`.       |

El presupuesto y el consumo se escriben en un solo `INSERT`. Al recuperar una simulación se leen sus importes y su tipo impositivo históricos. El índice `simulations_customer_history` empieza por `customerId` y continúa con `createdAt DESC, id DESC`. Así, dos simulaciones del mismo cliente guardadas en el mismo milisegundo se muestran en orden descendente de identificador.

## Consultar el historial de un cliente

En un visor de SQLite, abre el archivo y sustituye `1` por el identificador de la ficha. Obtendrás una fila por presupuesto.

```sql
SELECT c.companyName, s.createdAt, s.activeUsers, s.storageGb, s.apiCalls,
       s.taxRate, s.baseCents, s.taxCents, s.totalCents
FROM customers AS c
JOIN simulations AS s ON s.customerId = c.id
WHERE c.id = 1
ORDER BY s.createdAt DESC, s.id DESC;
```

Tras guardar el ejemplo de Taller Boreal deben aparecer 15 usuarios, 2,5 GB, 250 llamadas, un tipo de 0,2 y los importes `14000`, `2800` y `16800`. El equivalente en USD o GBP se calcula al mostrar la ficha. [Caso de uso del guardado](casos-de-uso.md#guardar-y-recuperar-el-escenario-elegido)
