# Arquitectura y pantallas

En desarrollo se arrancan dos procesos locales. Vite sirve los archivos al navegador y reenvía las peticiones de la aplicación a Node.js. El backend abre SQLite como un archivo en disco. El navegador consulta el servicio de cambio al abrir la ficha de una empresa.

```mermaid
flowchart LR
    U["Comercial"] --> N["Frontend en el navegador"]
    N -->|"HTTP /api/..."| V["Vite · puerto 5173"]
    V -->|"HTTP /customers o /simulations"| A["API Node.js · puerto 3001"]
    A -->|"Consultas e inserciones"| D[("SQLite en disco")]
    N -->|"Cotizaciones con base EUR"| X["ExchangeRate-API"]
```

## Componentes y responsabilidades

| Pieza                  | Responsabilidad                                                                                                                       | Implementación                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Navegación y pantallas | La ruta del navegador elige el directorio, el alta o la ficha. Las pantallas manejan carga, errores y formularios.                    | [Navegación](../frontend/main.js), [clientes](../frontend/customers/)                                            |
| Simulador e historial  | Recoge el consumo, presenta el presupuesto, cambia de moneda y muestra los escenarios confirmados.                                    | [Simulaciones](../frontend/simulations/)                                                                         |
| Dominio compartido     | El navegador y el servidor importan la misma función de facturación. Los catálogos alimentan los selectores y la validación del alta. | [Cálculo](../shared/billing.js), [catálogos](../shared/catalog.js), [identificación fiscal](../shared/tax-id.js) |
| Capa HTTP              | Lee JSON, valida campos, localiza al cliente, pide el cálculo y devuelve datos o errores por campo.                                   | [Rutas](../backend/api.js), [validación](../backend/validation.js)                                               |
| Persistencia           | Crea el esquema, busca clientes e inserta y recupera simulaciones con sentencias preparadas.                                          | [Acceso a SQLite](../backend/store.js)                                                                           |
| Arranque y proxy       | El backend abre la base y escucha en el puerto configurado. Vite quita el prefijo `/api` al reenviar la petición.                     | [Servidor](../backend/server.js), [configuración de Vite](../vite.config.js)                                     |

## Mapa del frontend

| Ruta del navegador          | Pantalla                     | Lecturas o escrituras                                                                              |
| --------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------- |
| `/#/clientes` (también `/`) | Directorio y tarifas         | El buscador consulta `GET /customers?q=…`. Al cambiar el término cancela la consulta anterior.     |
| `/#/clientes/nuevo`         | Alta de empresa              | Envía `POST /customers` y abre la ficha que identifica la respuesta.                               |
| `/#/clientes/{id}`          | Datos, simulador e historial | Lee `GET /customers/{id}`, obtiene los cambios disponibles y envía `POST /simulations` al guardar. |

## Qué ocurre al guardar

La vista previa se calcula a partir del consumo introducido y de `taxRate` recibido en la ficha. Al guardar, el navegador envía el identificador del cliente y las tres cantidades de consumo. El servidor vuelve a consultar el país, obtiene el tipo del catálogo, calcula los importes y los inserta junto con el consumo en una misma fila. El frontend muestra la respuesta `201` en el historial. En la siguiente visita, la API lee ese desglose de SQLite. [Contrato HTTP](api.md) · [Modelo de datos](base-de-datos.md)
