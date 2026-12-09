# Plan de entrega y seguimiento de SaaS-O-Matic

Este plan conserva los hitos de la entrega inicial y los criterios usados para cerrarlos. Las instrucciones para utilizar el servicio están en el [manual del cliente](docs/README.md). El código entregado incorpora además el catálogo en SQLite, la paginación, las cuentas personales, la auditoría, la llave de administración y la recuperación portátil. [Especificación vigente](ai-workspace/SPECS.md) · [Registro de ingeniería](ai-workspace/proceso-de-ingenieria.md)

**Aceptación pendiente en la instalación del cliente.** Quedan por comprobar el envío y canje del enlace de recuperación en el dominio y buzón del cliente y un alta censal con el certificado de la organización. El ensayo local y la restauración en otra máquina tienen resultados documentados. [Recorrido de aceptación](docs/operacion-y-pruebas.md#aceptación-en-la-instalación-del-cliente) · [Ensayo de entrega](docs/auditoria-seguridad.md#ensayo-de-entrega-y-recuperación)

## 1. Cerrar las reglas y el diseño

- [x] Acordar los países admitidos, la fuente de sus tipos impositivos y los formatos de identificación fiscal que se aceptarán. Preparar ejemplos válidos y con carácter de control incorrecto para España.
- [x] Definir los planes disponibles y el redondeo del impuesto y de la conversión de divisas. Fijar el resultado esperado de un ejemplo con fracción de céntimo. La tarifa definida depende de los usuarios activos.
- [x] Elegir las tecnologías del frontend y del backend y el proveedor público de cambio con base EUR. Documentar la estructura de carpetas y cómo se mantendrá el mismo cálculo en la vista previa y en la API.
- [x] Revisar el contrato JSON de alta, búsqueda, detalle y guardado, incluidos los errores por campo. Confirmar el esquema SQLite de clientes y simulaciones, su relación y las unidades de cada importe.
- [x] **Cierre de fase.** Reflejar las decisiones en la especificación y su motivo en el registro de ingeniería. Cada regla comercial debe tener un ejemplo con entradas y resultado esperado antes de implementarla.

## 2. Implementar el dominio, SQLite y la API

- [x] Implementar y probar el cálculo mensual de forma aislada. Para 0, 1, 10, 11, 15, 50 y 51 usuarios, comprobar bases de 0, 10, 100, 108, 140, 420 y 425 € respectivamente. Aplicar el impuesto del país sobre la base completa.
- [x] Implementar la normalización y comprobar los controles de DNI, NIE, NIF de entidad, NIF personales K/L/M con siete cifras y SIREN.
- [x] Integrar la identificación censal de los NIF españoles K/L/M con letras intermedias y comprobar los resultados positivos, negativos e inconcluyentes con datos de prueba. [Cobertura fiscal](ai-workspace/SPECS.md#cobertura-de-los-nif-personales-k-l-y-m)
- [ ] Verificar un alta autorizada en destino con el certificado de la organización y el servicio real de la AEAT. [Aceptación de la consulta censal](docs/operacion-y-pruebas.md#verificación-censal-de-nif-españoles)
- [x] Crear `customers` y `simulations` desde una SQLite vacía, con clave foránea obligatoria. Guardar juntos cliente asociado, fecha, consumo, tipo impositivo e importes en céntimos de euro.
- [x] Implementar `POST /customers` con los cinco campos de alta y `POST /simulations` con cálculo en el servidor. Validar que el cliente existe, que usuarios y llamadas son enteros y que los tres consumos son no negativos.
- [x] Implementar `GET /customers?q=…` para la búsqueda parcial por nombre o exacta por identificador normalizado y `GET /customers/{id}` para la ficha, el tipo impositivo vigente y el historial en orden de fecha descendente.
- [x] **Cierre de fase.** Probar los cuatro contratos contra SQLite. Las altas y simulaciones válidas devuelven `201`. Un JSON ilegible devuelve `400`, un cliente inexistente `404` y un campo inválido o un país sin impuesto configurado `422`. Comprobar que los rechazos conservan los registros previos y que el historial recupera los importes originales tras reiniciar.

## 3. Conectar el recorrido comercial

- [x] Construir el alta con errores por campo y el buscador con estados de carga, error y búsqueda sin coincidencias. Desde cada resultado se debe poder abrir la ficha.
- [x] Mostrar en tarjetas adaptables los datos del cliente y sus simulaciones, con un mensaje propio cuando el historial esté vacío.
- [x] Conectar los controles de usuarios, GB de almacenamiento y llamadas estimadas. Actualizar base, impuesto y total al variar los usuarios. Añadir la simulación al historial cuando la API confirme el guardado.
- [x] Integrar EUR, USD y GBP en la proyección y el historial. Conservar el desglose y el cambio de la oferta enviada al guardar en otra moneda. Mostrar el presupuesto en EUR durante la carga de tipos. Ante un fallo o una cotización ausente, identificar la conversión afectada, ofrecer reintento y mantener el guardado en EUR.
- [x] **Cierre de fase.** En móvil y escritorio, registrar una empresa, encontrarla por ambas búsquedas, probar varios consumos y guardar uno. Al reabrir la ficha debe aparecer una sola simulación nueva con el consumo elegido.

## 4. Verificar y preparar la entrega

- [x] Recorrer los casos de aceptación con datos controlados. Con 15 usuarios y un impuesto de prueba del 20 %, comparar los 140 € de base, 28 € de impuesto y 168 € de total en vista previa, respuesta de la API e historial. Con un cambio de 1,10 USD/EUR, verificar un total visible de 184,80 USD.
- [x] Repetir el recorrido con identificadores de control alterado, consumos inválidos y proveedor de divisas caído. Registrar qué pruebas cubren el dominio, la API con SQLite y la interfaz.
- [x] Reunir en `ai-workspace/` las decisiones de arquitectura, los prompts e interacciones reales, las correcciones y los resultados de las pruebas recogidos durante cada fase.
- [x] Completar el README con requisitos, configuración, comandos de instalación, inicialización de SQLite, arranque de ambos servicios y ejecución de pruebas. Seguirlo desde un clon limpio y comprobar el recorrido de alta, simulación y recuperación.
- [x] **Cierre de fase.** Entregar el repositorio público de GitHub con el código, el README verificado y el registro de ingeniería accesibles desde la raíz, según el [enunciado](Instrucciones.txt).
