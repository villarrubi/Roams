# Arquitectura de la instalación

Esta referencia permite al equipo de mantenimiento localizar dónde se sirve el panel, dónde se calcula el precio y dónde se confirman las operaciones. Para configurar una instalación o diagnosticar una conexión, consulta la [guía de operación](operacion-y-pruebas.md).

En desarrollo se arrancan dos procesos locales. Vite sirve los archivos al navegador y reenvía las peticiones de la aplicación a Node.js. El backend abre SQLite como un archivo en disco. El navegador comprueba el modo de acceso, abre una sesión y carga las pantallas permitidas por sus roles. Al abrir una ficha comercial puede consultar el proveedor de cotizaciones. [Decisiones sobre datos y despliegue](../ai-workspace/proceso-de-ingenieria.md#decisiones-sobre-datos-y-despliegue)

```mermaid
flowchart LR
    U["Persona del equipo"] --> N["Frontend en el navegador"]
    N -->|"HTTP /api/..."| V["Vite · puerto 5173"]
    V -->|"HTTP · rutas comerciales, /auth y /admin"| A["API Node.js · puerto 3001"]
    A -->|"Datos, cuentas y auditoría"| D[("SQLite en disco")]
    A -->|"Recuperación por correo, si está configurada"| SMTP["Servidor SMTP"]
    A -->|"NIF K/L/M con letras intermedias y nombre del titular · HTTPS con certificado"| C["AEAT · VNifV2"]
    A -->|"Origen del panel y clave de auditoría"| P["Configuración protegida del servicio"]
    N -->|"Cotizaciones con base EUR"| X["ExchangeRate-API"]
```

## Componentes y responsabilidades

La memoria UML relaciona las clases de negocio con las piezas de JavaScript que las realizan y sitúa los componentes en sus procesos de desarrollo. [Clases del dominio](modelo-uml.md#1-clases-del-dominio) · [Clases de diseño y despliegue](modelo-uml.md#5-realización-del-modelo-en-javascript)

### Quién llama a quién

![Diagrama de colaboración. Las pantallas llaman a la API por HTTP. El simulador y la API usan el cálculo compartido. La API y la validación consultan store, que mantiene una conexión DatabaseSync.](diagramas/colaboracion.svg)

Las cajas identifican módulos JavaScript, un objeto y una clase. Las flechas discontinuas indican llamadas o dependencias de uso. La flecha continua indica que el manejador HTTP conserva la referencia a `store`. El rombo marca la conexión SQLite que ese objeto abre y cierra. Las firmas muestran las operaciones relevantes para los casos de uso. [Ampliar el diagrama](diagramas/colaboracion.svg) · [Fuente Mermaid](diagramas/colaboracion.mmd)

**Cómo se conectan al arrancar.** `backend/server.js` llama a `openStore(filename)`. Esa función crea una instancia de `DatabaseSync`, inicializa el esquema, prepara las consultas y devuelve un objeto con métodos como `search`, `write` e `history`. Los métodos mantienen acceso a la conexión y a las sentencias preparadas mediante el cierre de la función. En una base persistente, el servidor carga o inicializa la configuración de cuentas y prepara el transporte SMTP si está configurado. Entrega el almacén, el registrador y la configuración a `createApi`. Al arrancar con cuentas, la API verifica la cadena de auditoría. Cada petición usa el mismo objeto hasta que se cierra el servidor y se ejecuta `store.close()`. Las pruebas pueden conectar el mismo manejador a una base temporal. [Arranque](../backend/server.js) · [Creación de store](../backend/store.js) · [Integración HTTP](../tests/api.test.js)

**Quién controla una transacción.** La ruta define el trabajo en una función y se la pasa a `store.read` o `store.write`. Con cuentas personales, consultar la ficha, el directorio, el perfil o los datos de Control también genera un evento. Estas lecturas auditadas usan una transacción de escritura que comprueba la sesión y registra el acceso junto con la consulta. Tanto `store.read` como `store.write` delegan en `inTransaction(db, begin, operation)`, que abre la transacción, ejecuta la función y confirma antes de devolver su resultado. Si la función lanza una excepción, revierte la transacción activa y propaga el error hasta la ruta. Por eso la API puede usar un método para leer precios y otro para insertar el presupuesto, y responder por ambos como una sola operación. [Control de transacciones](../backend/database.js) · [Secuencia de guardado y conflicto](modelo-uml.md#secuencia-y-contrato-de-guardado)

**Qué vive en cada pantalla.** `navigate()` crea un `AbortController` por navegación. `renderRoute` consulta `GET /auth/mode` la primera vez y comprueba el origen y la sesión antes de abrir la pantalla. El directorio y el alta cargan el catálogo. En una ficha, `showCustomer` solicita en paralelo el catálogo y la primera página del historial y se los pasa a `showSimulator`. El formulario mantiene el consumo en sus controles, la ficha conserva `customer.simulations` y el simulador mantiene las cotizaciones de la vista previa. El historial usa el desglose guardado para la oferta original y las cotizaciones de la ficha para su equivalente actual. Al salir, la señal cancela las lecturas asociadas a esa navegación. Un guardado que ya se envió puede completarse en el servidor. El simulador comprueba la señal antes de actualizar la pantalla, y la próxima apertura recupera el resultado desde SQLite. [Navegación](../frontend/main.js) · [Ficha](../frontend/customers/detail.js) · [Simulador](../frontend/simulations/simulator.js)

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

| Dónde se origina                                                                                                                                        | Qué viaja hasta la siguiente capa                                                                                                                              | Qué ve el comercial                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `validateTaxId` lanza `FieldError` al fallar el control del SIREN. Esta clase extiende `Error` y añade `field`.                                         | La API convierte la excepción en `422` con `errors[0].field = "taxId"` y un mensaje. `request` devuelve un `ApiError` en el navegador con `status` y `errors`. | `displayErrors` encuentra el campo por nombre, lo marca, le da el foco y muestra el motivo junto a él.     |
| La comparación de la vista previa con el precio vigente lanza `HttpError`. Esta clase de `backend/http.js` extiende `Error` y añade `status` y `field`. | Tras la reversión, la API devuelve `409` en `pricing`. El manejador de envío del simulador reconoce esa combinación y llama a `refreshPricing`.                | La ficha conserva los consumos introducidos y muestra el importe recalculado para que el comercial decida. |
| En el propio navegador, `calculateInvoice` lanza `FieldError` al recibir un número negativo de usuarios.                                                | `renderEstimate` captura la excepción en la misma llamada y usa `field` para localizar el control.                                                             | El formulario señala el problema y muestra guiones en los importes mientras el consumo sea inválido.       |

El límite de proceso importa al depurar. En el backend se puede comprobar `instanceof FieldError`. En el navegador, al tratar una respuesta HTTP, se inspeccionan el estado y los campos reconstruidos del JSON. [Error de dominio](../shared/errors.js) · [Traducción a HTTP](../backend/api.js) · [Cliente HTTP](../frontend/api.js) · [Errores en pantalla](../frontend/ui.js)

### Directorio del código

| Pieza                      | Responsabilidad                                                                                                                                                           | Implementación                                                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Navegación y pantallas     | La ruta del navegador elige el directorio, el alta o la ficha. Las pantallas manejan carga, errores y formularios.                                                        | [Navegación](../frontend/main.js), [clientes](../frontend/customers/)                                                         |
| Simulador e historial      | Recoge el consumo, presenta el presupuesto, cambia de moneda y muestra los escenarios confirmados.                                                                        | [Simulaciones](../frontend/simulations/)                                                                                      |
| Dominio compartido         | El algoritmo aplica los tramos y el impuesto recibidos. Los validadores implementan los algoritmos que puede seleccionar cada país.                                       | [Cálculo](../shared/billing.js), [identificación fiscal](../shared/tax-id.js)                                                 |
| Parametría                 | La API lee de SQLite los países, monedas, planes y tarifas. El frontend consume ese catálogo para los selectores, las indicaciones fiscales y la presentación de tarifas. | [Catálogo](../backend/catalog.js), [mantenimiento del catálogo](parametria.md)                                                |
| Capa HTTP                  | Lee JSON, valida campos, localiza al cliente, pide el cálculo y devuelve datos o errores por campo.                                                                       | [Rutas](../backend/api.js), [validación](../backend/validation.js)                                                            |
| Persistencia               | Crea el esquema, busca clientes e inserta y recupera simulaciones con sentencias preparadas.                                                                              | [Acceso a SQLite](../backend/store.js)                                                                                        |
| Identidad y permisos       | Comprueba la contraseña, emite sesiones en memoria y confirma operaciones de Control.                                                                                     | [Acceso](../backend/staff-auth.js), [reglas de roles](../shared/staff-policy.js), [pantallas del equipo](../frontend/staff/)  |
| Administración y auditoría | Mantiene los datos por revisión, registra el actor y permite verificar la cadena de eventos.                                                                              | [Persistencia de Control](../backend/admin-store.js), [auditoría](../backend/audit.js), [panel](../frontend/admin/)           |
| Recuperación               | La API emite enlaces de un solo uso y envía el correo. La consola crea o restaura copias cifradas con la configuración del servicio.                                      | [Contraseñas](../backend/password-recovery.js), [correo](../backend/reset-mailer.js), [copias](../backend/recovery-backup.js) |
| Arranque y proxy           | El backend abre la base y escucha en el puerto configurado. Vite quita el prefijo `/api` al reenviar la petición.                                                         | [Servidor](../backend/server.js), [configuración de Vite](../vite.config.js)                                                  |

## Mapa del frontend

| Ruta del navegador                        | Pantalla                     | Lecturas o escrituras                                                                                                   |
| ----------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `/#/clientes` (también `/`)               | Directorio y tarifas         | El buscador consulta `GET /customers?q=…&page=1`. Al cambiar el término cancela la consulta anterior.                   |
| `/#/clientes/nuevo`                       | Alta de empresa              | Envía `POST /customers` y abre la ficha que identifica la respuesta.                                                    |
| `/#/clientes/{id}`                        | Datos, simulador e historial | Lee `GET /customers/{id}?page=1` y el catálogo, obtiene los cambios disponibles y envía `POST /simulations` al guardar. |
| `/#/control`                              | Panel de control             | Lee `/admin/data?page=1` y muestra las secciones de los roles activos. La auditoría usa `/admin/audit`.                 |
| `/#/perfil`                               | Perfil y actividad           | Consulta `/auth/me` y `/auth/me/audit`. Desde aquí se cambia la contraseña.                                             |
| `/#/recuperar` y `/#/restablecer/{token}` | Recuperación de acceso       | Solicita el enlace o canjea su token. Al abrir el enlace, la interfaz retira el token de la URL.                        |

## Qué ocurre al guardar

Para seguir una petición en el depurador, el punto de entrada en el navegador es el manejador `submit` de `showSimulator`. En la API es la rama `POST /simulations` de `createApi`. El diagrama de secuencia de CU-05 permite seguir las lecturas, el cálculo y la escritura hasta la respuesta que recibe la ficha. [Secuencia de guardado](modelo-uml.md#secuencia-y-contrato-de-guardado) · [Contrato HTTP](api.md) · [Modelo de datos](base-de-datos.md)
