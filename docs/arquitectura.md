# Arquitectura y pantallas

En desarrollo se arrancan dos procesos locales. Vite sirve los archivos al navegador y reenvía las peticiones de la aplicación a Node.js. El backend abre SQLite como un archivo en disco. El navegador consulta el servicio de cambio al abrir la ficha de una empresa. [Decisiones sobre datos y despliegue](../ai-workspace/proceso-de-ingenieria.md#decisiones-sobre-datos-y-despliegue)

```mermaid
flowchart LR
    U["Comercial"] --> N["Frontend en el navegador"]
    N -->|"HTTP /api/..."| V["Vite · puerto 5173"]
    V -->|"HTTP /catalog, /customers y /simulations"| A["API Node.js · puerto 3001"]
    A -->|"Consultas e inserciones"| D[("SQLite en disco")]
    N -->|"Cotizaciones con base EUR"| X["ExchangeRate-API"]
```

## Componentes y responsabilidades

La memoria UML relaciona las clases de negocio con las piezas de JavaScript que las realizan y sitúa los componentes en sus procesos de desarrollo. [Clases del dominio](modelo-uml.md#1-clases-del-dominio) · [Clases de diseño y despliegue](modelo-uml.md#5-realización-del-modelo-en-javascript)

### Quién llama a quién

![Diagrama de colaboración. Las pantallas llaman a la API por HTTP. El simulador y la API usan el cálculo compartido. La API y la validación consultan store, que mantiene una conexión DatabaseSync.](diagramas/colaboracion.svg)

Las cajas identifican módulos JavaScript, un objeto y una clase. Las flechas discontinuas indican llamadas o dependencias de uso. La flecha continua indica que el manejador HTTP conserva la referencia a `store`. El rombo marca la conexión SQLite que ese objeto abre y cierra. Las firmas muestran las operaciones relevantes para los casos de uso. [Ampliar el diagrama](diagramas/colaboracion.svg) · [Fuente Mermaid](diagramas/colaboracion.mmd)

**Cómo se conectan al arrancar.** `backend/server.js` llama a `openStore(filename)`. Esa función crea una instancia de `DatabaseSync`, inicializa el esquema, prepara las consultas y devuelve un objeto con métodos como `search`, `write` e `history`. Los métodos mantienen acceso a la conexión y a las sentencias preparadas mediante el cierre de la función. El servidor pasa ese objeto a `createApi(store)` una sola vez. Cada petición usa el mismo objeto hasta que se cierra el servidor y se ejecuta `store.close()`. Las pruebas pueden conectar el mismo manejador a una base temporal. [Arranque](../backend/server.js) · [Creación de store](../backend/store.js) · [Integración HTTP](../tests/api.test.js)

**Quién controla una transacción.** La ruta define el trabajo en una función y se la pasa a `store.read` o `store.write`. Ambos delegan en `inTransaction(db, begin, operation)`, que abre la transacción, ejecuta la función y confirma antes de devolver su resultado. Si la función lanza una excepción, revierte la transacción activa y propaga el error hasta la ruta. Por eso la API puede usar un método para leer precios y otro para insertar el presupuesto, y responder por ambos como una sola operación. [Control de transacciones](../backend/database.js) · [Secuencia de guardado y conflicto](casos-de-uso.md#del-formulario-a-la-transacción)

**Qué vive en cada pantalla.** `navigate()` crea un `AbortController` por navegación, carga `GET /catalog` y entrega el catálogo y la señal a la pantalla elegida. Al abrir una ficha, `showCustomer` carga sus datos y se los pasa a `showSimulator`. El formulario mantiene el consumo en sus controles, la ficha conserva `customer.simulations` y el simulador mantiene las cotizaciones disponibles. Al salir, la señal cancela las lecturas asociadas a esa navegación. Un guardado que ya se envió puede completarse en el servidor. El simulador comprueba la señal antes de actualizar la pantalla, y la próxima apertura recupera el resultado desde SQLite. [Navegación](../frontend/main.js) · [Ficha](../frontend/customers/detail.js) · [Simulador](../frontend/simulations/simulator.js)

### Cómo llega un error al campo del formulario

En este diagrama, el triángulo apunta a la clase de la que se heredan las propiedades. El manejador de `createApi` usa las dos clases de la aplicación para decidir el estado HTTP y construir el cuerpo de la respuesta.

```mermaid
classDiagram
    direction TB
    accTitle: Clases de error que reconoce la API
    class Error {
        message
    }
    class FieldError {
        field
        constructor(field, message)
    }
    class HttpError {
        status
        field
        constructor(status, field, message)
    }
    FieldError --|> Error
    HttpError --|> Error
```

| Dónde se origina                                                                                                                                     | Qué viaja hasta la siguiente capa                                                                                                                              | Qué ve el comercial                                                                                        |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `validateTaxId` lanza `FieldError` al fallar el control del SIREN. Esta clase extiende `Error` y añade `field`.                                      | La API convierte la excepción en `422` con `errors[0].field = "taxId"` y un mensaje. `request` reconstruye un `Error` en el navegador con `status` y `errors`. | `displayErrors` encuentra el campo por nombre, lo marca, le da el foco y muestra el motivo junto a él.     |
| La comparación de la vista previa con el precio vigente lanza `HttpError`. Esta clase interna de la API extiende `Error` y añade `status` y `field`. | Tras la reversión, la API devuelve `409` en `pricing`. El manejador de envío del simulador reconoce esa combinación y llama a `refreshPricing`.                | La ficha conserva los consumos introducidos y muestra el importe recalculado para que el comercial decida. |
| En el propio navegador, `calculateInvoice` lanza `FieldError` al recibir un número negativo de usuarios.                                             | `renderEstimate` captura la excepción en la misma llamada y usa `field` para localizar el control.                                                             | El formulario señala el problema y muestra guiones en los importes mientras el consumo sea inválido.       |

El límite de proceso importa al depurar. En el backend se puede comprobar `instanceof FieldError`. En el navegador, al tratar una respuesta HTTP, se inspeccionan el estado y los campos reconstruidos del JSON. [Error de dominio](../shared/errors.js) · [Traducción a HTTP](../backend/api.js) · [Cliente HTTP](../frontend/api.js) · [Errores en pantalla](../frontend/ui.js)

### Directorio del código

| Pieza                  | Responsabilidad                                                                                                                                                           | Implementación                                                                |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Navegación y pantallas | La ruta del navegador elige el directorio, el alta o la ficha. Las pantallas manejan carga, errores y formularios.                                                        | [Navegación](../frontend/main.js), [clientes](../frontend/customers/)         |
| Simulador e historial  | Recoge el consumo, presenta el presupuesto, cambia de moneda y muestra los escenarios confirmados.                                                                        | [Simulaciones](../frontend/simulations/)                                      |
| Dominio compartido     | El algoritmo aplica los tramos y el impuesto recibidos. Los validadores implementan los algoritmos que puede seleccionar cada país.                                       | [Cálculo](../shared/billing.js), [identificación fiscal](../shared/tax-id.js) |
| Parametría             | La API lee de SQLite los países, monedas, planes y tarifas. El frontend consume ese catálogo para los selectores, las indicaciones fiscales y la presentación de tarifas. | [Catálogo](../backend/catalog.js), [administración SQL](parametria.md)        |
| Capa HTTP              | Lee JSON, valida campos, localiza al cliente, pide el cálculo y devuelve datos o errores por campo.                                                                       | [Rutas](../backend/api.js), [validación](../backend/validation.js)            |
| Persistencia           | Crea el esquema, busca clientes e inserta y recupera simulaciones con sentencias preparadas.                                                                              | [Acceso a SQLite](../backend/store.js)                                        |
| Arranque y proxy       | El backend abre la base y escucha en el puerto configurado. Vite quita el prefijo `/api` al reenviar la petición.                                                         | [Servidor](../backend/server.js), [configuración de Vite](../vite.config.js)  |

## Mapa del frontend

| Ruta del navegador          | Pantalla                     | Lecturas o escrituras                                                                              |
| --------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------- |
| `/#/clientes` (también `/`) | Directorio y tarifas         | El buscador consulta `GET /customers?q=…`. Al cambiar el término cancela la consulta anterior.     |
| `/#/clientes/nuevo`         | Alta de empresa              | Envía `POST /customers` y abre la ficha que identifica la respuesta.                               |
| `/#/clientes/{id}`          | Datos, simulador e historial | Lee `GET /customers/{id}`, obtiene los cambios disponibles y envía `POST /simulations` al guardar. |

## Qué ocurre al guardar

Para seguir una petición en el depurador, el punto de entrada en el navegador es el manejador `submit` de `showSimulator`. En la API es la rama `POST /simulations` de `createApi`. El diagrama de secuencia de CU-05 permite seguir las lecturas, el cálculo y la escritura hasta la respuesta que recibe la ficha. [Secuencia y ejemplo numérico](casos-de-uso.md#del-formulario-a-la-transacción) · [Contrato HTTP](api.md) · [Modelo de datos](base-de-datos.md)
