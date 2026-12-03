# Proceso de ingeniería de SaaS-O-Matic

## 2 de diciembre de 2026 · Preparación del proyecto

1. **Lectura del encargo.** Se leyó el enunciado antes de empezar a programar. Con ayuda de Codex, se resumieron los entregables y se identificaron las preguntas abiertas.
2. **Búsqueda de referencias.** Se valoró la posibilidad de generar un `AGENTS.md` y se optó por consultar ejemplos públicos. Se guardaron siete guías por separado para poder elegir entre ellas según la tarea. [Guías consultadas](../referencias/agents-md/)
3. **Creación del repositorio.** Se creó un repositorio privado en GitHub. En el primer commit, `3c8c6ee`, se subieron el enunciado y las siete guías.

Al cierre de esta sesión, la arquitectura, las tecnologías de libre elección y el diseño de las pruebas siguen pendientes. Las decisiones se incorporarán al registro cuando se tomen, con el motivo que se haya discutido.

## 2 de diciembre de 2026 · Identificación de tareas, agrupación y orden de prioridad

Se agruparon las tareas pendientes en cuatro fases.

1. **Especificación y diseño.** Definir los países, los impuestos aplicables, los planes y el criterio de redondeo. Establecer cómo se comprobará que cada función cumple los criterios de aceptación. Elegir las tecnologías, la arquitectura y las responsabilidades de cada capa. Diseñar la base de datos teniendo en cuenta la relación entre cada cliente y sus simulaciones, los datos necesarios y sus restricciones. Especificar las peticiones, las respuestas, las validaciones y los errores de la API.

2. **Base de datos, backend y API.** Preparar la estructura del proyecto, configurar el entorno y documentar cómo crear la base de datos SQLite desde cero. Implementar el alta de clientes con los códigos de error correspondientes y validar cada identificador fiscal español mediante su algoritmo de control. Calcular la base mensual de forma acumulativa por tramos, aplicar el impuesto del país y obtener el total con el redondeo acordado. Guardar cada simulación y su resultado en SQLite. Implementar la búsqueda por nombre de empresa o identificador fiscal y la consulta del detalle de cada cliente con su historial.

3. **Frontend e integración.** Construir el dashboard y conectar el buscador con la API, incluidos los estados de carga, error y búsqueda sin resultados. Mostrar los datos y el historial de cada cliente en tarjetas adaptables a móvil y escritorio. Construir un simulador que permita ajustar los usuarios activos, el almacenamiento contratado y las llamadas estimadas a la API, y ver la proyección mensual en tiempo real. Integrar una API pública de tipos de cambio con base en EUR y un selector de divisa.

4. **Pruebas y entrega.** Preparar pruebas unitarias, de integración entre la API y SQLite, de interfaz y de extremo a extremo. Entre los casos de facturación, comprobar que al pasar de 50 a 51 usuarios la base mensual pasa de 420 € a 425 € antes de impuestos. Preparar el README y verificar que se puede arrancar el proyecto siguiendo sus instrucciones.

## 2 de diciembre de 2026 · Estilo de código y organización

Se acordó reunir en una guía de raíz las convenciones que se usará con los agentes al escribir y revisar código. La guía recoge el criterio sobre comentarios técnicos en español, nombres, depuración, formato y comprobaciones de calidad. La elección del formateador y del linter dependerá de los lenguajes elegidos. [Convenciones de desarrollo](../AGENTS.md)

El cálculo de precios quedará aislado de HTTP y de SQLite para poder reproducir un presupuesto con sus entradas y comprobar cada importe sin arrancar servicios. En el frontend se agrupará el código por funcionalidad para poder localizar en un mismo lugar los cambios del alta, del buscador o del simulador.

## 3 de diciembre de 2026 · Diseño

El punto de partida fue el enunciado, la especificación con ejemplos de tramos y una ruta de cuatro fases. La petición inicial fue «necesito que nos empezamos a poner en marcha con el código». Tras una pausa, el encargo pasó a completar el roadmap, verificar el resultado y hacer un commit en español por hito. El propietario autorizó hacer público el repositorio existente al terminar.

Se eligió una aplicación web local con dos procesos. Node.js 24 aporta HTTP, SQLite y un ejecutor de pruebas. Vite permite entregar el dashboard como archivos estáticos. Ambos procesos importan el cálculo de `shared/`, así que el redondeo y las validaciones de consumo se comprueban con los mismos ejemplos que utiliza el comercial. Las reglas, sus fuentes y los supuestos de catálogo figuran en la [especificación](SPECS.md).

La implementación se repartió en tres piezas con un contrato común: dominio, API y frontend. Al dominio se le pidieron casos válidos y de control alterado antes de implementar cada formato. A la API se le pidió que derivase el impuesto del país y devolviese los importes efectivamente guardados. La interfaz recibió los nombres y unidades de esos campos para poder contrastar la vista previa con el historial. Las peticiones se correlacionan con un identificador generado por el servidor.

Cada simulación lleva una clave foránea y conserva el consumo, el impuesto aplicado y los tres importes en céntimos. Así se puede mostrar un presupuesto histórico aunque cambie la tarifa. La conversión se hace en pantalla con la cotización disponible. Elegimos el proveedor con base EUR del enunciado porque permite consultar USD y GBP en una llamada sin credenciales.

## 3 de diciembre de 2026 · Dominio y API

Las siete pruebas de dominio cubrieron ambos lados de los límites de tarifa, los catálogos, el redondeo, los controles de los identificadores y los consumos inválidos. Para evitar errores binarios en empates, se multiplica la cantidad entera en céntimos por la representación decimal del tipo. Así, 100 céntimos a un cambio de 1,005 se convierten en 101.

Las cuatro pruebas HTTP abrieron SQLite desde cero y recorrieron alta, búsqueda, detalle y guardado. Se comprobó que la API calcula los importes incluso cuando recibe otros en el JSON y que un rechazo conserva las filas previas. En un reinicio con el mismo archivo, una simulación francesa de 15 usuarios, 2,5 GB y 250 llamadas conservó su total de 16.800 céntimos. El historial ordena por fecha y usa el identificador para desempatar escrituras del mismo instante.

## 3 de diciembre de 2026 · Interfaz y aceptación

Se probaron las tres vistas en Chromium con la API y SQLite reales. Playwright repite tres recorridos en móvil y escritorio. El primero corrige un identificador francés alterado, busca por ambas claves, pasa por todos los tramos y compara el presupuesto con el JSON guardado y el historial tras recargar. Con 15 usuarios se obtuvieron 168 € y 184,80 USD al cambio de prueba de 1,10. También se verificó la conversión a GBP y que el ancho de las vistas cabe en la pantalla.

El segundo recorrido mantiene el proveedor de cambio en espera, termina la petición con un fallo y devuelve primero una cotización parcial y luego ambas. Durante el fallo se guardó un presupuesto en EUR. El tercero corta la conexión con el directorio y comprueba su recuperación al reintentar. Se consultó también el servicio público para comprobar la base EUR y la disponibilidad de USD y GBP.

La revisión del linter detectó que el símbolo de la aplicación carecía de un título accesible. Se añadió el título y se verificó de nuevo el frontend. Se inspeccionaron las vistas a 360 y 1280 píxeles. La compilación quedó bajo la misma comprobación que los ensayos de navegador para que se prueben los archivos que se entregan.

Al seguir el README en un clon limpio, el navegador recibió un 404 al cargar `/api.js`. Vite reenviaba al backend cualquier ruta que empezara por `/api`, incluido ese módulo del frontend. La compilación agrupaba los módulos y ocultaba el fallo. Se limitó el proxy al prefijo `/api/` y se añadió el recorrido del directorio contra el servidor de desarrollo a la comprobación continua.

## 3 de diciembre de 2026 · Entrega

Se repitió el arranque en un segundo clon de GitHub con Node.js 24.19.0. Tras `npm ci`, los comandos del README arrancaron los dos servicios y crearon SQLite. En Chromium se registró Taller Boreal, se consultó la cotización publicada y se guardó el caso de 15 usuarios. Después de detener y arrancar ambos procesos, la búsqueda por nombre y por SIREN recuperó una sola simulación con 2,5 GB, 250 llamadas y 168 € de total.

En ese clon, `npm run check` pasó formato, lint, siete pruebas de dominio, cuatro de integración HTTP con SQLite, compilación y siete recorridos de navegador. Se comprobó el acceso público al repositorio de entrega. [Repositorio en GitHub](https://github.com/villarrubi/Roams)

## 3 de diciembre de 2026 · Parametría comercial en SQLite

El equipo pidió poder mantener planes y tarifas como datos, identificar los países con su moneda principal y llevar el esquema al menos a tercera forma normal. El modelo anterior guardaba clientes y simulaciones, mientras que los precios y los catálogos se distribuían con el código. Se eligieron tablas de parámetros relacionadas por claves, una API de lectura del catálogo y edición operativa con SQL. Esto permite que dos planes compartan una tarifa y que un operador cambie un umbral una sola vez.

El primer precio pertenece a la tarifa. Cada umbral posterior es una fila identificada por la tarifa y el primer usuario del tramo. Cada país referencia moneda y esquema de identificación. En el dominio quedan las operaciones que aplican un precio progresivo, redondean o comprueban un carácter de control. El presupuesto guarda los hechos del momento de aceptación, con importes identificados por simulación y concepto. El total histórico se obtiene al sumar ambos importes.

Se diseñó una migración transaccional desde el archivo de dos tablas para conservar las claves y los valores ya presupuestados. El arranque distingue la carga inicial de los reinicios mediante la versión del esquema. La comparación opcional entre el precio visto y el vigente evita confirmar desde una ficha abierta una base o un tipo que haya cambiado durante la conversación. [Modelo en 3FN](../docs/base-de-datos.md) · [Ejemplos de mantenimiento](../docs/parametria.md)

En una base de pruebas se dio de alta el plan Equipo por SQL. Tras bajar el precio de su segundo tramo de 9,00 € a 8,50 €, un presupuesto francés para siete usuarios pasó de 96,60 € a 95,40 €. El anterior siguió mostrando 96,60 €. En Chromium se probó también una moneda de cero decimales y se comprobó que una ficha abierta conserva el consumo si cambia el precio antes del guardado.

Pasaron las 29 pruebas de la comprobación completa (nueve de dominio, seis de API, tres del esquema y su migración y once de navegador). La migración conservó claves, fechas y céntimos de una base de la versión anterior. Al introducir una referencia incompatible, la transacción se revirtió y fue posible corregir el dato y reintentar.

## Decisiones sobre datos y despliegue

**Normalización.** Se acordó exigir la tercera forma normal (3FN) en esta versión. Al revisar las relaciones entre países, monedas, planes y tarifas, no se identificaron conjuntos independientes de valores que obligaran a repetir combinaciones de datos. Tampoco se encontró una redundancia concreta que justificara dividir más tablas. Por eso se descartó exigir la cuarta forma normal (4FN) o superiores para el alcance actual. [Modelo de datos y dependencias](../docs/base-de-datos.md)

**Parametría en la base de datos.** Los planes, las tarifas y sus tramos, los países, sus monedas y sus tipos impositivos se mantienen en SQLite porque pueden cambiar durante la vida comercial del producto. Un operador puede actualizar, por ejemplo, el precio de un tramo sin modificar el código ni desplegar otra versión. En cuanto se confirma el cambio, la siguiente consulta devuelve el valor vigente. Si un comercial tenía abierta una simulación con el precio anterior, la aplicación le muestra el nuevo presupuesto para que lo revise antes de guardarlo. [Mantenimiento de la parametría](../docs/parametria.md)

**Ejecución local y despliegue.** La primera versión está pensada para ejecutarse en local. La separación entre el frontend estático y la API facilita desplegarlos en un servidor y escalar la entrega del frontend de forma independiente. Para ese despliegue, el servidor web puede servir los archivos de `dist/` y reenviar las peticiones de `/api/` a Node.js quitando el prefijo `/api`. La API necesita un disco persistente para el archivo SQLite. Si en el futuro se necesitan varias instancias de la API con escrituras concurrentes, habrá que revisar cómo comparten los datos. [Arquitectura y componentes](../docs/arquitectura.md)

## 3 de diciembre de 2026 · Control de concurrencia

Se eligió el diario WAL de SQLite para que una consulta del catálogo o de una ficha pueda terminar con los precios y las filas que vio al empezar, incluso si otro proceso confirma cambios mientras tanto. Las escrituras de la API ya adquirían el turno con `BEGIN IMMEDIATE` antes de calcular y guardar. Cuando se agotan los cinco segundos de espera, el cliente recibe un error temporal `503` y puede reintentar.

Para el mantenimiento del catálogo se añadió control optimista por campo. Así, dos operadores pueden pensar sus cambios sin retener el bloqueo de escritura. Al guardar, SQLite compara el valor observado y aplica el cambio en una sola sentencia. Se ensayó la edición con dos procesos sobre el mismo archivo y se verificó que el segundo cambio incompatible se rechaza. [Aislamiento y concurrencia](../docs/base-de-datos.md#aislamiento-y-concurrencia) · [Edición de parámetros](../docs/parametria.md#editar-un-valor-con-control-de-concurrencia)
