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

La vista previa se calcula con el consumo introducido, `taxRate` y los `pricingTiers` recibidos en la ficha. Al guardar, el navegador envía el identificador del cliente y las tres cantidades de consumo. El servidor obtiene de SQLite el tipo del país y la tarifa del plan, calcula el presupuesto y guarda consumo e importes en la misma transacción. El frontend incorpora la respuesta `201` al historial. El navegador incluye la base y el tipo que acaba de mostrar. Si ya no coinciden con la parametría vigente, la API responde `409` y el comercial puede revisar el presupuesto actualizado antes de confirmar. [Contrato HTTP](api.md) · [Modelo de datos](base-de-datos.md)
