# SaaS-O-Matic · Ruta de trabajo

Las cuatro fases describen la entrega inicial. La evolución posterior a catálogos en SQLite y al modelo en tercera forma normal se recoge en el [registro de ingeniería](ai-workspace/proceso-de-ingenieria.md) y en la [guía de parametría](docs/parametria.md). Los casos de aceptación y los contratos propuestos están en la [especificación](ai-workspace/SPECS.md).

## 1. Cerrar las reglas y el diseño

- [x] Acordar los países admitidos, la fuente de sus tipos impositivos y los formatos de identificación fiscal que se aceptarán. Preparar ejemplos válidos y con carácter de control incorrecto para España.
- [x] Definir los planes disponibles y el redondeo del impuesto y de la conversión de divisas. Fijar el resultado esperado de un ejemplo con fracción de céntimo. La tarifa definida depende de los usuarios activos.
- [x] Elegir las tecnologías del frontend y del backend y el proveedor público de cambio con base EUR. Documentar la estructura de carpetas y cómo se mantendrá el mismo cálculo en la vista previa y en la API.
- [x] Revisar el contrato JSON de alta, búsqueda, detalle y guardado, incluidos los errores por campo. Confirmar el esquema SQLite de clientes y simulaciones, su relación y las unidades de cada importe.
- [x] **Cierre de fase.** Reflejar las decisiones en la especificación y su motivo en el registro de ingeniería. Cada regla comercial debe tener un ejemplo con entradas y resultado esperado antes de implementarla.

## 2. Implementar el dominio, SQLite y la API

- [x] Implementar y probar el cálculo mensual de forma aislada. Para 0, 1, 10, 11, 15, 50 y 51 usuarios, comprobar bases de 0, 10, 100, 108, 140, 420 y 425 € respectivamente. Aplicar el impuesto del país sobre la base completa.
- [x] Implementar la normalización y validación fiscal por país. En España, comprobar el carácter de control mediante el algoritmo correspondiente al DNI o al tipo de NIF, incluido el de entidad.
- [x] Crear `customers` y `simulations` desde una SQLite vacía, con clave foránea obligatoria. Guardar juntos cliente asociado, fecha, consumo, tipo impositivo e importes en céntimos de euro.
- [x] Implementar `POST /customers` con los cinco campos de alta y `POST /simulations` con cálculo en el servidor. Validar que el cliente existe, que usuarios y llamadas son enteros y que los tres consumos son no negativos.
- [x] Implementar `GET /customers?q=…` para la búsqueda parcial por nombre o exacta por identificador normalizado y `GET /customers/{id}` para la ficha, el tipo impositivo vigente y el historial en orden de fecha descendente.
- [x] **Cierre de fase.** Probar los cuatro contratos contra SQLite. Las altas y simulaciones válidas devuelven `201`. Un JSON ilegible devuelve `400`, un cliente inexistente `404` y un campo inválido o un país sin impuesto configurado `422`. Comprobar que los rechazos conservan los registros previos y que el historial recupera los importes originales tras reiniciar.

## 3. Conectar el recorrido comercial

- [x] Construir el alta con errores por campo y el buscador con estados de carga, error y búsqueda sin coincidencias. Desde cada resultado se debe poder abrir la ficha.
- [x] Mostrar en tarjetas adaptables los datos del cliente y sus simulaciones, con un mensaje propio cuando el historial esté vacío.
- [x] Conectar los controles de usuarios, GB de almacenamiento y llamadas estimadas. Actualizar base, impuesto y total al variar los usuarios. Añadir la simulación al historial cuando la API confirme el guardado.
- [x] Integrar EUR, USD y GBP en la proyección y el historial. Mostrar el presupuesto en EUR durante la carga de tipos. Ante un fallo o una cotización ausente, identificar la conversión afectada, ofrecer reintento y mantener el guardado en EUR.
- [x] **Cierre de fase.** En móvil y escritorio, registrar una empresa, encontrarla por ambas búsquedas, probar varios consumos y guardar uno. Al reabrir la ficha debe aparecer una sola simulación nueva con el consumo elegido.

## 4. Verificar y preparar la entrega

- [x] Recorrer los casos de aceptación con datos controlados. Con 15 usuarios y un impuesto de prueba del 20 %, comparar los 140 € de base, 28 € de impuesto y 168 € de total en vista previa, respuesta de la API e historial. Con un cambio de 1,10 USD/EUR, verificar un total visible de 184,80 USD.
- [x] Repetir el recorrido con identificadores de control alterado, consumos inválidos y proveedor de divisas caído. Registrar qué pruebas cubren el dominio, la API con SQLite y la interfaz.
- [x] Reunir en `ai-workspace/` las decisiones de arquitectura, los prompts e interacciones reales, las correcciones y los resultados de las pruebas recogidos durante cada fase.
- [x] Completar el README con requisitos, configuración, comandos de instalación, inicialización de SQLite, arranque de ambos servicios y ejecución de pruebas. Seguirlo desde un clon limpio y comprobar el recorrido de alta, simulación y recuperación.
- [x] **Cierre de fase.** Entregar el repositorio público de GitHub con el código, el README verificado y el registro de ingeniería accesibles desde la raíz, según el [enunciado](Instrucciones.txt).
