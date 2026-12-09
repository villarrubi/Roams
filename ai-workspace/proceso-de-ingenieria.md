# Proceso de ingeniería de SaaS-O-Matic

Este registro conserva las decisiones y comprobaciones de cada fase. Las fechas permiten distinguir un diseño anterior del comportamiento de la entrega. [Guías vigentes del servicio](../docs/README.md) · [Especificación y criterios de aceptación](SPECS.md)

## 2 de diciembre de 2026

<a name="2-de-diciembre-de-2026--preparación-del-proyecto"></a>

### Preparación del proyecto

1. **Lectura del encargo.** Se leyó el enunciado antes de empezar a programar. Con ayuda de Codex, se resumieron los entregables y se identificaron las preguntas abiertas.
2. **Búsqueda de referencias.** Se valoró la posibilidad de generar un `AGENTS.md` y se optó por consultar ejemplos públicos. Se guardaron siete agentes por separado para poder elegir entre ellas según la tarea. [Guías consultadas](../referencias/agents-md/)
3. **Creación del repositorio.** Se creó un repositorio privado en GitHub. En el primer commit, `3c8c6ee`, se subieron el enunciado y los siete agentes.

Al cierre de esta sesión, la arquitectura, las tecnologías de libre elección y el diseño de las pruebas siguen pendientes. Las decisiones se incorporarán al registro cuando se tomen, con el motivo que se haya discutido.

<a name="2-de-diciembre-de-2026--identificación-de-tareas-agrupación-y-orden-de-prioridad"></a>

### Identificación de tareas, agrupación y orden de prioridad

Se agruparon las tareas pendientes en cuatro fases.

1. **Especificación y diseño.** Definir los países, los impuestos aplicables, los planes y el criterio de redondeo. Establecer cómo se comprobará que cada función cumple los criterios de aceptación. Elegir las tecnologías, la arquitectura y las responsabilidades de cada capa. Diseñar la base de datos teniendo en cuenta la relación entre cada cliente y sus simulaciones, los datos necesarios y sus restricciones. Especificar las peticiones, las respuestas, las validaciones y los errores de la API.

2. **Base de datos, backend y API.** Preparar la estructura del proyecto, configurar el entorno y documentar cómo crear la base de datos SQLite desde cero. Implementar el alta de clientes con los códigos de error correspondientes y validar cada identificador fiscal español mediante su algoritmo de control. Calcular la base mensual de forma acumulativa por tramos, aplicar el impuesto del país y obtener el total con el redondeo acordado. Guardar cada simulación y su resultado en SQLite. Implementar la búsqueda por nombre de empresa o identificador fiscal y la consulta del detalle de cada cliente con su historial.

3. **Frontend e integración.** Construir el dashboard y conectar el buscador con la API, incluidos los estados de carga, error y búsqueda sin resultados. Mostrar los datos y el historial de cada cliente en tarjetas adaptables a móvil y escritorio. Construir un simulador que permita ajustar los usuarios activos, el almacenamiento contratado y las llamadas estimadas a la API, y ver la proyección mensual en tiempo real. Integrar una API pública de tipos de cambio con base en EUR y un selector de divisa.

4. **Pruebas y entrega.** Preparar pruebas unitarias, de integración entre la API y SQLite, de interfaz y de extremo a extremo. Entre los casos de facturación, comprobar que al pasar de 50 a 51 usuarios la base mensual pasa de 420 € a 425 € antes de impuestos. Preparar el README y verificar que se puede arrancar el proyecto siguiendo sus instrucciones.

<a name="2-de-diciembre-de-2026--estilo-de-código-y-organización"></a>

### Estilo de código y organización

Se acordó reunir en una guía de raíz las convenciones que se usará con los agentes al escribir y revisar código. La guía recoge el criterio sobre comentarios técnicos en español, nombres, depuración, formato y comprobaciones de calidad. La elección del formateador y del linter dependerá de los lenguajes elegidos. [Convenciones de desarrollo](../AGENTS.md)

El cálculo de precios quedará aislado de HTTP y de SQLite para poder reproducir un presupuesto con sus entradas y comprobar cada importe sin arrancar servicios. En el frontend se agrupará el código por funcionalidad para poder localizar en un mismo lugar los cambios del alta, del buscador o del simulador.

## 3 de diciembre de 2026

<a name="3-de-diciembre-de-2026--diseño"></a>

### Diseño

El punto de partida fue el enunciado, la especificación con ejemplos de tramos y una ruta de cuatro fases. Tras una pausa, el encargo pasó a completar el roadmap, verificar el resultado y hacer un commit en español por hito. El propietario autorizó hacer público el repositorio existente al terminar.

Se eligió una aplicación web local con dos procesos. Node.js 24 aporta HTTP, SQLite y un ejecutor de pruebas. Vite permite entregar el dashboard como archivos estáticos. Ambos procesos importan el cálculo de `shared/`, así que el redondeo y las validaciones de consumo se comprueban con los mismos ejemplos que utiliza el comercial. Las reglas, sus fuentes y los supuestos de catálogo figuran en la [especificación](SPECS.md).

La implementación se repartió en tres piezas con un contrato común: dominio, API y frontend. Al dominio se le pidieron casos válidos y de control alterado antes de implementar cada formato. A la API se le pidió que derivase el impuesto del país y devolviese los importes efectivamente guardados. La interfaz recibió los nombres y unidades de esos campos para poder contrastar la vista previa con el historial. Las peticiones se correlacionan con un identificador generado por el servidor.

Cada simulación lleva una clave foránea y conserva el consumo, el impuesto aplicado y los tres importes en céntimos. Así se puede mostrar un presupuesto histórico aunque cambie la tarifa. La conversión se hace en pantalla con la cotización disponible. Elegimos el proveedor con base EUR del enunciado porque permite consultar USD y GBP en una llamada sin credenciales.

<a name="3-de-diciembre-de-2026--dominio-y-api"></a>

### Dominio y API

Las siete pruebas de dominio cubrieron ambos lados de los límites de tarifa, los catálogos, el redondeo, los controles de los identificadores y los consumos inválidos. Para evitar errores binarios en empates, se multiplica la cantidad entera en céntimos por la representación decimal del tipo. Así, 100 céntimos a un cambio de 1,005 se convierten en 101.

Las cuatro pruebas HTTP abrieron SQLite desde cero y recorrieron alta, búsqueda, detalle y guardado. Se comprobó que la API calcula los importes incluso cuando recibe otros en el JSON y que un rechazo conserva las filas previas. En un reinicio con el mismo archivo, una simulación francesa de 15 usuarios, 2,5 GB y 250 llamadas conservó su total de 16.800 céntimos. El historial ordena por fecha y usa el identificador para desempatar escrituras del mismo instante.

<a name="3-de-diciembre-de-2026--interfaz-y-aceptación"></a>

### Interfaz y aceptación

Se probaron las tres vistas en Chromium con la API y SQLite reales. Playwright repite tres recorridos en móvil y escritorio. El primero corrige un identificador francés alterado, busca por ambas claves, pasa por todos los tramos y compara el presupuesto con el JSON guardado y el historial tras recargar. Con 15 usuarios se obtuvieron 168 € y 184,80 USD al cambio de prueba de 1,10. También se verificó la conversión a GBP y que el ancho de las vistas cabe en la pantalla.

El segundo recorrido mantiene el proveedor de cambio en espera, termina la petición con un fallo y devuelve primero una cotización parcial y luego ambas. Durante el fallo se guardó un presupuesto en EUR. El tercero corta la conexión con el directorio y comprueba su recuperación al reintentar. Se consultó también el servicio público para comprobar la base EUR y la disponibilidad de USD y GBP.

La revisión del linter detectó que el símbolo de la aplicación carecía de un título accesible. Se añadió el título y se verificó de nuevo el frontend. Se inspeccionaron las vistas a 360 y 1280 píxeles. La compilación quedó bajo la misma comprobación que los ensayos de navegador para que se prueben los archivos que se entregan.

Al seguir el README en un clon limpio, el navegador recibió un 404 al cargar `/api.js`. Vite reenviaba al backend cualquier ruta que empezara por `/api`, incluido ese módulo del frontend. La compilación agrupaba los módulos y ocultaba el fallo. Se limitó el proxy al prefijo `/api/` y se añadió el recorrido del directorio contra el servidor de desarrollo a la comprobación continua.

<a name="3-de-diciembre-de-2026--entrega"></a>

### Entrega

Se repitió el arranque en un segundo clon de GitHub con Node.js 24.19.0. Tras `npm ci`, los comandos del README arrancaron los dos servicios y crearon SQLite. En Chromium se registró Taller Boreal, se consultó la cotización publicada y se guardó el caso de 15 usuarios. Después de detener y arrancar ambos procesos, la búsqueda por nombre y por SIREN recuperó una sola simulación con 2,5 GB, 250 llamadas y 168 € de total.

En ese clon, `npm run check` pasó formato, lint, siete pruebas de dominio, cuatro de integración HTTP con SQLite, compilación y siete recorridos de navegador. Se comprobó el acceso público al repositorio de entrega. [Repositorio en GitHub](https://github.com/villarrubi/Roams)

<a name="3-de-diciembre-de-2026--parametría-comercial-en-sqlite"></a>

### Parametría comercial en SQLite

La primera versión guardaba clientes y simulaciones en dos tablas y distribuía los precios con el código. Al revisar ese modelo, pedí pasar los planes y las tarifas a SQLite, identificar cada país con su moneda principal y exigir al menos la tercera forma normal. Codex implementó las tablas de catálogo, la migración y la consulta desde la API. Dos planes pueden compartir una tarifa y un operador puede cambiar su precio en un solo sitio.

El primer precio pertenece a la tarifa. Cada umbral posterior es una fila identificada por la tarifa y el primer usuario del tramo. Cada país referencia moneda y esquema de identificación. En el dominio quedan las operaciones que aplican un precio progresivo, redondean o comprueban un carácter de control. El presupuesto guarda los hechos del momento de aceptación, con importes identificados por simulación y concepto. El total histórico se obtiene al sumar ambos importes.

Se diseñó una migración transaccional desde el archivo de dos tablas para conservar las claves y los valores ya presupuestados. El arranque distingue la carga inicial de los reinicios mediante la versión del esquema. La comparación opcional entre el precio visto y el vigente evita confirmar desde una ficha abierta una base o un tipo que haya cambiado durante la conversación. [Modelo en 3FN](../docs/base-de-datos.md) · [Ejemplos de mantenimiento](../docs/parametria.md)

En una base de pruebas se dio de alta el plan Equipo por SQL. En Chromium se probó una moneda de cero decimales y se comprobó que una ficha abierta conserva el consumo si cambia el precio antes del guardado.

Pasaron las 29 pruebas de la comprobación completa (nueve de dominio, seis de API, tres del esquema y su migración y once de navegador). La migración conservó claves, fechas y céntimos de una base de la versión anterior. Al introducir una referencia incompatible, la transacción se revirtió y fue posible corregir el dato y reintentar.

### Decisiones sobre datos y despliegue

#### Normalización y lectura del modelo

Pedí la tercera forma normal (3FN) y después planteé si merecía la pena ir más allá. Tras revisar con Codex las dependencias entre países, monedas, planes y tarifas, decidí mantener la 3FN como requisito. Para los casos de uso actuales, dividir más tablas no resolvía ninguna redundancia identificada que justificara exigir la cuarta forma normal (4FN) o una superior. También pedí que el diagrama mostrara las cardinalidades con números. Así se puede leer directamente que cada cliente tiene un plan y que un plan puede tener de cero a muchos clientes. [Modelo de datos y diagrama](../docs/base-de-datos.md)

#### Mantenimiento de las tarifas

Propuse separar los precios de la lógica que los aplica. Quería que cambiar el precio de un tramo fuese una operación de mantenimiento y que el comercial viera el importe vigente en la siguiente consulta, sin esperar a una nueva versión de la aplicación. Codex lo comprobó con un presupuesto francés de siete usuarios del plan Equipo. Al bajar el segundo tramo de 9,00 € a 8,50 €, el nuevo presupuesto pasó a 95,40 € y el ya guardado conservó sus 96,60 €. [Mantenimiento de la parametría](../docs/parametria.md#revisar-el-precio-de-un-tramo)

#### Alcance de la ejecución local

Fijé la ejecución local como alcance de esta entrega y pedí dejar claro cómo podría desplegarse después. El frontend compilado se puede servir como archivos estáticos y escalar por separado. Un servidor web puede reenviar las peticiones de `/api/` a Node.js, que necesita disco persistente para SQLite. La verificación de esta entrega cubre el arranque local. Si el volumen de escrituras exige varias instancias de la API, habrá que revisar cómo compartirán los datos. [Arquitectura y componentes](../docs/arquitectura.md)

<a name="3-de-diciembre-de-2026--control-de-concurrencia"></a>

### Control de concurrencia

Después de pasar las tarifas a la base de datos, pedí protegerlas frente a lecturas sucias y escrituras perdidas. Quería que un comercial solo pudiera consultar precios confirmados y que, si dos operadores leían la misma tarifa, el segundo en guardar supiera que el primero ya la había cambiado.

**Implementación de Codex.** Codex activó el diario WAL de SQLite para que cada consulta del catálogo o de una ficha vea una instantánea de los datos confirmados. Para editar la parametría añadió control optimista por campo. La misma sentencia que guarda el valor nuevo comprueba que el anterior coincide con el que leyó el operador. La API ya reservaba el turno de escritura con `BEGIN IMMEDIATE` antes de calcular y guardar un presupuesto. Si se agotan los cinco segundos de espera, ahora devuelve `503` para que el cliente pueda reintentar. [Aislamiento y concurrencia](../docs/base-de-datos.md#aislamiento-y-concurrencia) · [Edición de parámetros](../docs/base-de-datos.md#editar-un-valor-con-control-de-concurrencia)

**Resultado comprobado.** Codex ejecutó dos procesos que partían de un precio de 8,00 €. Uno intentó fijarlo en 8,50 € y el otro en 9,00 €. Solo se guardó el primer cambio confirmado y el segundo proceso recibió un conflicto. Otra prueba verificó que una consulta en curso seguía viendo los precios y planes iniciales aunque un escritor confirmara cambios entre dos lecturas. [Pruebas reproducibles](../tests/concurrency.test.js) · [Ejecución en GitHub Actions](https://github.com/villarrubi/Roams/actions/runs/47202608427)

<a name="3-de-diciembre-de-2026--revisión-de-los-casos-de-uso"></a>

### Revisión de los casos de uso

Al revisar la guía se planteó desarrollar mejor los casos de uso. Se tomó como hilo conductor una petición de Taller Boreal para comparar 10 y 15 plazas. Cada caso identifica la decisión del comercial o del operador, los datos necesarios y el resultado que puede comprobar en la pantalla o en la API. El guardado distingue el rechazo por cambio de precio, el bloqueo temporal de SQLite y la pérdida de la respuesta en la red, porque cada situación requiere una acción distinta. [Casos de uso](../docs/casos-de-uso.md)

Se reprodujo la revisión del plan Equipo en una SQLite temporal con el SQL de la guía de parametría. Con siete usuarios, el intento de guardar la base anterior recibió `409`, el historial conservó los 96,60 € y el guardado con la nueva base devolvió 95,40 €. Pasaron las 22 pruebas de Node.js y los 11 recorridos de Playwright de `npm run check`.

Una segunda revisión pidió explicar cómo colaboran las clases detrás de cada caso. Se siguieron las llamadas desde los eventos del formulario hasta las sentencias de SQLite. El mapa de colaboración distingue las clases de los módulos y del objeto que crea `openStore`. La secuencia de CU-05 sitúa la comparación con `expectedQuote` dentro de la transacción, porque un cambio entre la lectura del precio y el guardado afecta al importe que el comercial puede confirmar. [Mapa de colaboración](../docs/arquitectura.md#quién-llama-a-quién) · [Secuencia de CU-05](../docs/modelo-uml.md#secuencia-y-contrato-de-guardado)

Para comprobar dónde se dispara el conflicto, se enviaron peticiones HTTP a la API con una SQLite de prueba. Con 15 usuarios, editar el tramo del usuario 51 permitió guardar los 168 €. Subir de 8 € a 8,50 € el tramo del usuario 11 produjo un `409` al enviar la base antigua. La consulta de la ficha recuperó el presupuesto original y la confirmación de la base revisada guardó un total de 171 €.

#### Memoria de análisis y diseño UML

Se pidió desarrollar el modelo con el nivel de una asignatura de Ingeniería del Software. La memoria presenta dos diagramas de clases. El de análisis expresa las reglas del negocio, como la composición de una tarifa por uno o más tramos. El de diseño identifica las clases de error, las clases de SQLite y el objeto de persistencia que realmente usa el servidor. Un diagrama de objetos reproduce los dos presupuestos de Taller Boreal para comprobar que las multiplicidades y el desglose histórico explican el resultado observado. Se enlazaron los siete casos de uso con sus pruebas y se reutilizó la secuencia del guardado para mantener una sola descripción de esa interacción. [Memoria UML](../docs/modelo-uml.md)

Al revisar la cobertura se vio que solo el guardado tenía una secuencia y que la actividad y los estados se explicaban con ejemplos de casos distintos. Se completaron las tres vistas para CU-01 a CU-07. En cada diagrama de estados se identifica qué cambia durante la operación, como los resultados visibles del directorio o el resultado de una ejecución del editor de tarifas. La tabla de la memoria enlaza cada vista con su caso y su fuente editable. [Diagramas por caso de uso](../docs/modelo-uml.md#4-modelo-de-comportamiento)

## 4 de diciembre de 2026

### Identidad de Roams en el espacio comercial

El directorio, el alta y el simulador comparten una cabecera con acceso a la cartera y al registro de empresas. La identidad visual toma el logotipo, la tipografía Montserrat y el azul índigo de la web de Roams. Vite incluye el logotipo, el icono de pestaña, la fuente y la ilustración del directorio en la compilación para que las pantallas se puedan abrir con esos recursos en local. [Referencia visual de Roams](https://roams.es/)

### Administración y validación de entradas

Las rutas de administración exigen una sesión que expide la API a partir de una clave configurada en el servidor. El navegador mantiene el token en memoria durante la sesión. Las escrituras enlazan los valores a parámetros de SQLite. Los nombres de tabla y columna de las operaciones administrativas proceden de una lista cerrada. El formulario y la API comparten las comprobaciones del correo, el identificador fiscal y los campos de parametría.

Cada edición y borrado comprueba la revisión leída dentro de una transacción de escritura. En una empresa, esa revisión incluye el número de simulaciones para poder confirmar el alcance del borrado. La versión 2 del esquema reserva los identificadores de empresa eliminados y guarda las cotizaciones manuales en una tabla opcional por moneda. Así una ficha antigua no puede asignar presupuestos a otra empresa y los cambios de divisa conservan los importes históricos en euros. [Acceso al panel](../docs/cuentas-y-acceso.md#administrar-el-equipo) · [Pruebas de administración](../tests/admin.test.js)

### Custodia de la clave de administración

La credencial se configura desde una terminal con entrada oculta. Cada rotación genera una sal aleatoria de 16 bytes y un verificador scrypt con N = 32768, r = 8 y p = 3. En Windows, DPAPI cifra el verificador con la cuenta del usuario y una ACL privada protege su carpeta. Su ubicación depende del perfil del usuario y de la ruta absoluta de la base para aislar las credenciales de las distintas instancias.

Un PIN de seis cifras se admite para las pruebas locales. La API comprueba la dirección del cliente, el host y el origen del navegador en las rutas administrativas con PIN. El cálculo asíncrono de scrypt limita las verificaciones simultáneas y cada intento en curso cuenta para el límite de acceso. [Configuración del panel](../docs/cuentas-y-acceso.md#administrar-el-equipo)

### Diseño anterior con llaves y asignaciones múltiples

La autenticación de las bases persistentes usa WebAuthn con verificación del usuario y un origen configurado. La invitación caduca a los 15 minutos y SQLite guarda su huella. La clave pública y el contador pertenecen a la cuenta. El correo se valida en el formulario y en la API y tiene un índice único insensible a mayúsculas. Se conserva un identificador distinto para el registro, de modo que reasociar un correo pendiente preserva la atribución histórica.

La relación de cuentas y roles admite varias asignaciones. Una política compartida calcula las secciones visibles y las operaciones autorizadas. Administración maestra puede cambiar los permisos con confirmación de llave y control de revisión. La generación de la cuenta invalida sesiones, retos y aprobaciones cuando cambian sus permisos. La migración preserva los identificadores, las credenciales y los eventos anteriores.

Cada cambio administrativo firma un reto que contiene un valor aleatorio y la huella de la operación. La sesión comercial identifica las altas y simulaciones. SQLite confirma el dato y la auditoría dentro de la misma transacción. La API enlaza los eventos mediante HMAC-SHA-256 con una clave externa y verifica la cadena al arrancar y tras escrituras de otra conexión. En Windows, el perfil del servicio custodia esa clave con DPAPI. El visor comprueba también las firmas y muestra el identificador de petición. La atribución depende de la entrega individual de las invitaciones y la custodia de las llaves. Detectar la restauración de una copia íntegra anterior requiere un punto de control externo. [Pruebas del registro](../tests/staff.test.js) · [Pruebas con autenticador virtual](../tests/e2e/cuentas.spec.js)

### Acceso por correo y contraseña

El navegador envía las credenciales a la API de la demo. SQLite conserva un verificador scrypt versionado con sal aleatoria de 16 bytes por contraseña. El coste de la versión 1 es N = 32768, r = 8 y p = 3. La comparación usa tiempo constante y el servidor limita los intentos y la concurrencia del cálculo. Los roles siguen perteneciendo a la cuenta. La revisión de la cuenta invalida sesiones, confirmaciones en curso y escrituras concurrentes al cambiar la contraseña.

Los cambios administrativos requieren reintroducir la contraseña. El servidor liga cada aprobación temporal a la sesión y a la huella de la operación. El evento lleva el método de confirmación, y la cadena HMAC sigue protegiendo su integridad. Las firmas anteriores siguen verificándose con los datos del historial. La versión 6 conserva los datos y añade el verificador a SQLite. El arranque de la demo inicializa contraseñas de ejemplo exclusivamente en su base de bucle local. La API comprueba ese ámbito antes de autorizar un verificador marcado para la demo. Cambiar la contraseña en el panel exige la longitud normal de 16 caracteres. Una credencial WebAuthn no permite deducir una contraseña. Cada cuenta migrada necesita establecerla. [Pruebas de acceso desde navegador](../tests/e2e/cuentas.spec.js)

### Alta de cuentas en el panel

Administración maestra crea cuentas y elige sus roles en una sola operación. Se calcula el verificador antes de abrir la transacción para mantener breve el bloqueo de SQLite. Dentro de la transacción se vuelven a comprobar la sesión y la unicidad del correo, y se confirman juntos el alta, los roles y el evento. El historial conserva el identificador interno, las asignaciones iniciales y el método de confirmación. Se excluye la huella de esta petición porque contiene datos derivados de la contraseña inicial.

### Carga del panel después del acceso

El panel de control se incluye en el JavaScript inicial. Así, una pestaña abierta antes de actualizar la demo puede pasar del formulario a Administración con la versión que ya tiene cargada. La prueba de navegador simula la retirada de los archivos JavaScript de una compilación anterior y comprueba que, tras identificarse, Alba ve el panel y desaparece el formulario.

### Consulta del historial de auditoría

La vista inicial reúne los cambios de cuentas, empresas y catálogo. SQLite clasifica y filtra los eventos al consultarlos para poder incluir también los históricos y mantener su contenido firmado. Un intento rechazado cuenta en su propia categoría. La búsqueda y sus recuentos abarcan el historial hasta la secuencia devuelta en la primera página. El navegador conserva esa secuencia al avanzar y retroceder para que una escritura simultánea respete la posición de lectura. [Contrato de la API](../docs/api.md)

### Perfil y actividad personal

Cada sesión identifica al titular por el mismo alias estable que figura en la auditoría. La API usa ese alias para acotar en SQLite las filas, los recuentos y el cursor del historial personal. La apertura del perfil se registra una vez por consulta y la paginación lee el historial sin generar eventos adicionales. El perfil muestra los permisos efectivos a partir de las reglas compartidas de roles y reutiliza el cambio de contraseña con revocación de sesiones. [Contrato de la API](../docs/api.md)

### Crecimiento del historial de auditoría

La demo conserva todo el historial en SQLite. El 4 de diciembre de 2026, los 101 eventos de la tabla `audit_entries` ocupaban 32 KiB. Con 1.000 eventos diarios de tamaño parecido, esa tabla ocuparía unos 2,4 GB en 20 años. La estimación excluye el resto de la base y las copias de seguridad. Al crecer el historial también aumenta el trabajo de la API, que comprueba toda la cadena al arrancar y calcula los recuentos al paginar. [Implementación de la auditoría](../backend/audit.js)

**Medidas propuestas para la demo, pendientes de implementación**

1. Mostrar en Administración el tamaño de la auditoría, su crecimiento en los últimos 30 días y el espacio libre. Avisar cuando quede poco espacio. Programar copias fuera del equipo y probar que se puede restaurar una copia y verificarla con la clave recuperada.
2. Abrir **Mi actividad** y **Control → Auditoría** en los últimos 30 días, con opción de ampliar las fechas. Evaluar un índice por fecha al incorporar ese filtro y reutilizar los recuentos al recorrer las páginas de una misma búsqueda.

**Archivado anual, condicionado al volumen.** El crecimiento mensual y el tiempo de apertura del panel servirán para decidir cuándo activarlo. La propuesta es mantener el año en curso y el anterior en la base activa y trasladar los ejercicios más antiguos a un almacenamiento separado. Un selector de año permitiría consultarlos con los mismos permisos que en el historial reciente. Antes de retirar un ejercicio de la base activa habría que comprobar que se recuperan todos sus eventos y que la cadena de integridad enlaza con el ejercicio siguiente.

**Índice por cuenta aplicado en la versión 7.** SQLite indexa el actor que ya figura en el JSON de cada evento. Dentro de cada actor, las entradas del índice quedan ordenadas por la secuencia, que es la clave primaria entera. Para obtener el último evento, contar por categoría y recuperar una página, **Mi actividad** filtra directamente por la cuenta de la sesión. La auditoría del equipo prepara sus consultas sobre el historial completo. Esta distinción permite al planificador localizar las filas de cada cuenta sin recorrer las de las demás. [Migración del índice](../backend/sql/audit-actor-index.sql) · [Consultas de auditoría](../backend/audit.js)

### Índices para el directorio y la administración

En la versión 8, el directorio normaliza el texto fiscal según el país y busca las fichas por país e identificador. Un índice independiente de nombres permite recorrer las razones sociales para localizar fragmentos y listar las empresas en el orden que usa Administración. Las coincidencias de ambas búsquedas se reúnen por identificador de ficha. Así se conservan los nombres parciales con o sin acentos y las empresas que comparten un identificador fiscal.

Al editar una empresa o un registro del catálogo, el servidor lee por clave los datos que componen su revisión. La revisión de empresa sigue incluyendo el número de simulaciones. Los índices por plan de empresa y por tarifa de plan aceleran la comprobación de dependencias. El listado de cuentas recupera sus roles en una sola consulta y un índice parcial de administradores permite comprobar que queda otra cuenta maestra. El acceso por correo y el historial de simulaciones ya disponían de sus propios índices. [Migración de la versión 8](../backend/sql/business-indexes.sql)

### Carga de empresas y simulaciones en el navegador

El directorio, el historial de una empresa y la lista de empresas de Administración solicitan páginas de 25 registros. SQLite devuelve la página y el total en la misma transacción. En Administración se calcula la revisión de las empresas visibles para que las acciones de edición sigan comprobando la versión que vio la persona. Las integraciones que solicitan las colecciones completas pueden seguir usando las mismas rutas sin el parámetro `page`. [Contrato de la API](../docs/api.md)

En una prueba local con Chromium, 5.000 empresas y 1.000 simulaciones de una misma empresa, se midieron los cuerpos JSON de la API en bytes, antes de compresión. La consulta de Administración incluía el catálogo y las empresas.

| Respuesta al abrir la pantalla | Colección completa | Primera página |
| ------------------------------ | -----------------: | -------------: |
| Directorio                     |            618.894 |          3.088 |
| Ficha con historial            |            173.157 |          4.642 |
| Empresas en Administración     |          1.005.061 |          6.187 |

La ficha pide el catálogo y el historial en paralelo. El simulador vuelve a dibujar los importes cuando cambia la divisa seleccionada o su cotización. Una actualización de otra moneda permite seleccionarla sin reconstruir las filas que se están leyendo.

<a name="4-de-diciembre-de-2026--seguridad-del-panel-y-la-api"></a>

### Seguridad del panel y la API

El panel carga JavaScript, fuentes e imágenes desde su propio origen. La política de seguridad de contenido (CSP) permite consultar la API y la ruta de cotización EUR del proveedor. Bloquea los scripts en línea, el envío nativo de formularios y la inclusión del panel en marcos. Los formularios envían sus datos mediante la API, que exige JSON para las operaciones con cuerpo. El cliente rechaza redirecciones de la API para evitar el reenvío de credenciales. La recarga de Vite en desarrollo necesita insertar estilos en el documento.

La demo y los servidores de desarrollo y previsualización envían las cabeceras de seguridad. La compilación incluye también la política de recursos en el HTML. Si se sirve `dist/` desde otro servidor, este debe enviar las cabeceras de `preview.headers` para mantener la protección contra marcos y la política de referencia. [Configuración del panel](../vite.config.js) · [Entrega de CSP mediante HTML y HTTP](https://www.w3.org/TR/CSP3/#meta-element)

Las rutas SQL revisadas enlazan los datos de petición a parámetros. La administración elige las tablas y columnas de una lista cerrada. Las pruebas recuperan desde SQLite un nombre con comillas y signos de puntuación y comprueban que el buscador respeta los caracteres literales. Chromium verifica que una razón social con etiquetas se muestra como texto en la ficha y el directorio.

La API comprueba el origen de las peticiones del navegador y limita al equipo local el modo de pruebas sin cuentas personales. En el acceso personal, los correos válidos conocidos y desconocidos comparten las mismas reglas de intentos por dirección IP y por correo normalizado. Así el código de respuesta al superar el límite deja de revelar si el correo está registrado. [Pruebas HTTP](../tests/api.test.js) · [Pruebas de acceso](../tests/staff.test.js) · [Pruebas de navegador](../tests/e2e/comercial.spec.js)

<a name="4-de-diciembre-de-2026--permisos-de-sqlite-y-límites-de-recepción"></a>

### Permisos de SQLite y límites de recepción

SQLite guarda datos de clientes y verificadores de acceso. Mientras está abierta, la base puede tener cambios pendientes en `-wal` y un índice compartido en `-shm`. Por eso la aplicación protege el directorio nuevo desde su creación. En Windows, los archivos heredan una ACL con control total para la cuenta del proceso, SYSTEM y Administradores. En sistemas POSIX, el directorio se crea con modo `0700` sujeto a la máscara del proceso. Si `DB_PATH` apunta a una carpeta ya existente, el administrador controla sus permisos. [Apertura de la base](../backend/store.js) · [Prueba de permisos](../tests/database.test.js)

La API aplica el límite de 64 KiB antes de leer el cuerpo cuando el cliente declara el tamaño. También cuenta los bytes al leer JSON para cubrir las transferencias por fragmentos. Tras rechazar una subida por tamaño, cierra la conexión. Los plazos de recepción se ajustan al tamaño de los formularios del panel. Una prueba envía un alta válida de exactamente 64 KiB y comprueba que al añadir un byte, tanto con longitud declarada como por fragmentos, se conserva únicamente el alta válida. [Contrato HTTP](../docs/api.md#errores) · [Pruebas de integración](../tests/api.test.js)

<a name="4-de-diciembre-de-2026--recuperación-ante-fallos"></a>

### Recuperación ante fallos

La API prepara el JSON antes de enviar las cabeceras. Así puede responder con un error completo si falla la serialización. El identificador de petición permite relacionar ese error con la operación y el código numérico de SQLite, sin guardar la excepción original. Si falla el registro obligatorio de un acceso, se descarta la sesión. Las herramientas de administración dan un diagnóstico específico para fallos conocidos, como un puerto ocupado o un verificador dañado. [API](../backend/api.js) · [Pruebas de comandos](../tests/commands.test.js)

El panel comprueba que la confirmación de una simulación contiene el identificador, el consumo y los importes esperados. Si se pierde esa confirmación, conserva el formulario y permite consultar el historial con una petición de lectura. La prueba de navegador guarda el presupuesto en SQLite, sustituye la confirmación por una respuesta incompleta y recupera una sola fila sin repetir el envío. [Pruebas de navegador](../tests/e2e/comercial.spec.js)

<a name="4-de-diciembre-de-2026--revocación-de-permisos-durante-una-petición"></a>

### Revocación de permisos durante una petición

La API comprueba la vigencia de la sesión en la misma transacción de SQLite que consulta el catálogo o el historial. También vuelve a comprobarla al terminar la verificación asíncrona de las firmas de auditoría. Así, una retirada de permisos confirmada antes de abrir la lectura o mientras se comprueban las firmas impide entregar el resultado con una sesión anterior. Las escrituras del modo administrativo local comprueban la caducidad dentro de su transacción. [Pruebas de revocación](../tests/api.test.js) · [Pruebas de administración local](../tests/admin.test.js)

<a name="4-de-diciembre-de-2026--resistencia-a-la-fuerza-bruta-entre-procesos"></a>

### Resistencia a la fuerza bruta entre procesos

El límite de intentos de las cuentas personales residía en la memoria del servidor. La versión 9 reserva cada intento en SQLite antes de iniciar scrypt. La reserva usa un identificador aleatorio, dos huellas HMAC independientes para correo e IP y una caducidad de cinco minutos. Una verificación interrumpida sigue ocupando su reserva hasta la caducidad. La limpieza se ejecuta al admitir nuevas reservas y la tabla tiene un máximo de 4.096 filas. Un acierto conserva tanto las verificaciones simultáneas como los fallos anteriores de la dirección de red. Las pruebas cubren dos conexiones, reapertura del archivo, los dos límites y el instante exacto en que se recupera el acceso. [Pruebas de identidad](../tests/staff.test.js) · [Auditoría del sistema](../docs/auditoria-seguridad.md)

### Recuperación del acceso por correo

La API devuelve la confirmación pública antes de consultar SQLite o iniciar la entrega SMTP. Así la latencia del proveedor y el estado de la cuenta quedan fuera de la respuesta. Las cuotas en SQLite sobreviven a los reinicios y aplican el mismo criterio a las direcciones conocidas y desconocidas. La cola de entrega está en memoria. Si la API se detiene antes de la entrega, el titular puede solicitar otro enlace. Los errores de entrega se registran por identificador de petición.

Cada enlace lleva 32 bytes aleatorios en el fragmento de una URL construida con el origen configurado. El panel retira el fragmento secreto al mostrar el formulario. SQLite conserva su huella SHA-256, la cuenta, la generación y la caducidad. La API vuelve a comprobarlos dentro de la transacción que guarda el verificador, consume los enlaces y añade el evento al historial. Se usa una sola política de contraseñas en navegador, API y consola. [Contrato de la API](../docs/api.md) · [Guía de recuperación de OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)

### Cambio obligatorio por intentos fallidos

SQLite registra los fallos de inicio de sesión por identificador interno de cuenta. En una transacción descarta los fallos con cinco minutos cumplidos y exige el cambio si hay cinco recientes. La comprobación de la generación evita atribuir a una contraseña nueva un intento que empezó con la anterior. La marca y el evento de auditoría se confirman juntos. El límite de carga mantiene sus propias reservas para seguir protegiendo la verificación de contraseñas por cuenta y por IP.

Las operaciones con sesión comprueban la marca. Se conserva la generación hasta guardar una contraseña distinta para que el titular pueda utilizar un enlace de recuperación recibido antes del quinto fallo. Guardar la nueva contraseña limpia el recuento, quita la marca y aumenta la generación en la misma transacción. Esto invalida las sesiones y enlaces anteriores también en otras instancias de la API.

El canje por correo limpia además los fallos completados del límite de acceso de la cuenta. Las reservas en curso y el límite de red siguen contando. La capacidad de scrypt se controla donde se ejecuta la derivación para compartir las cuatro plazas entre acceso, altas y cambios. Un fallo interno cancela únicamente la reserva pendiente de esa petición.

La verificación de auditoría en caché se asocia a la versión de los datos y a la clave que verificó el historial. Las escrituras reutilizan sentencias preparadas y vuelven a verificar la cadena al cambiar cualquiera de las dos.

<a name="4-de-diciembre-de-2026--segundo-factor-de-administración"></a>

### Segundo factor de administración

Se eligió WebAuthn para que el dispositivo firme un reto del dominio del panel y su clave privada permanezca bajo el control del titular. El registro inicial exige la contraseña y una invitación de consola de 32 bytes aleatorios. SQLite conserva su huella y rechaza el código cuando hayan pasado 15 minutos. La tabla del esquema 12 separa las llaves activas de las credenciales de las firmas históricas. Las migraciones comienzan con la tabla vacía.

Los retos son de un solo uso, caducan en dos minutos y quedan vinculados a la cuenta y a su generación. Para confirmar una escritura también se vinculan a la sesión y a la huella de la operación. Se comprueban origen, dominio, verificación del usuario y contador del autenticador. La primera sesión requiere una firma tras registrar la llave. La verificación vuelve a leer la identidad y el factor dentro de la transacción que confirma el contador o la vinculación. La reposición exige acceso a la consola del servidor y revoca las sesiones. Un cambio de contraseña por correo conserva la llave. [Verificación WebAuthn](https://simplewebauthn.dev/docs/packages/server)

<a name="4-de-diciembre-de-2026--recuperación-en-otra-máquina"></a>

### Recuperación en otra máquina

Se eligió el formato age con destinatario público para que el servicio pueda crear copias sin guardar la identidad que las descifra. La API de copia de SQLite incluye las transacciones confirmadas en WAL. La consola verifica la cadena de la instantánea, cifra por flujo una cabecera con la configuración protegida y el contenido de SQLite, y elimina la instantánea temporal privada. La clave HMAC se lee con la identidad del servicio y viaja dentro del cifrado.

La restauración reserva una carpeta nueva. Comprueba el cifrado hasta el final, la integridad de SQLite, las claves foráneas y cada HMAC antes de publicar la base. Instala la configuración para la ruta y el perfil nuevos. El ensayo Windows → Linux usó un sistema invitado sin red ni acceso al perfil DPAPI del anfitrión. Recuperó el presupuesto y continuó el historial con la clave original. [Prueba de regresión](../tests/recovery-backup.test.js) · [Resultados de la entrega](../docs/auditoria-seguridad.md#ensayo-de-entrega-y-recuperación)

<a name="4-de-diciembre-de-2026--revisión-de-la-documentación-de-entrega"></a>

### Revisión de la documentación de entrega

Las guías de uso describen ahora el arranque con cuentas personales, la confirmación de cambios desde Control y el esquema 12. Se conserva el ejercicio del editor condicional para una base de pruebas sin cuentas. El registro mantiene las decisiones y resultados de cada fase, incluidos los diseños de acceso anteriores. [Recorrido por HTTP](../docs/api.md#reproducir-el-presupuesto-por-http) · [Parametría](../docs/parametria.md) · [Ensayo de entrega](../docs/auditoria-seguridad.md#ensayo-de-entrega-y-recuperación)

En un clon local de `e690272` con datos desechables se ejecutaron `npm ci`, el arranque de la demo y el de desarrollo. En desarrollo se activó la cuenta comercial desde la consola. El ejemplo PowerShell recuperó en ambos modos los mismos importes del historial: 14.000 céntimos de base, 2.800 de impuesto y 16.800 de total. En Chromium se abrió la ficha desde el directorio de la demo. Los bloques SQL de parametría y la edición condicional también se ejecutaron sobre una base de pruebas del esquema 12.

<a name="4-de-diciembre-de-2026--manuales-de-entrega-al-cliente"></a>

### Manuales de entrega al cliente

El recorrido comercial reúne las tareas que se hacen en pantalla. El contrato HTTP conserva los ejemplos de integración y el modelo UML explica la transacción de guardado. La guía de operación reúne los procedimientos que requieren acceso al servidor. El informe de seguridad conserva los resultados y los asuntos pendientes en destino, con un anexo que documenta el método y las revisiones anteriores. [Guía comercial](../docs/casos-de-uso.md) · [Operación](../docs/operacion-y-pruebas.md) · [Evidencias de seguridad](evidencias-de-seguridad.md)

<a name="4-de-diciembre-de-2026--control-de-los-nif-personales-k-l-y-m"></a>

### Control de los NIF personales K, L y M

La guía censal admite letras intermedias y la nota técnica describe el cálculo sobre cifras. El responsable del proyecto eligió la consulta censal para la variante alfanumérica. La API se identifica con un certificado de cliente y envía el NIF y los apellidos y nombre al puerto VNifV2 correspondiente. Espera la respuesta antes de abrir la transacción y vuelve a comprobar los permisos y los datos dentro de la escritura. El nombre usado para la consulta queda fuera de SQLite. [Fuentes y alcance](SPECS.md#cobertura-de-los-nif-personales-k-l-y-m)

<a name="4-de-diciembre-de-2026--medición-de-cobertura-con-sonarqube"></a>

### Medición de cobertura con SonarQube

En la primera medición, las pruebas comprobaban cómo interpretar la respuesta del censo. Quedaba por verificar qué ocurría durante la conexión. Se añadió una prueba que ejecuta el cliente HTTPS de la aplicación contra un servidor local con autenticación mutua. Comprueba el destino y el mensaje enviados para cada tipo de certificado, así como la gestión de errores de conexión y lectura. Acepta una respuesta válida de exactamente 64 KiB y rechaza la misma respuesta con un byte más. Se eligió `node-forge` como dependencia de desarrollo para generar en cada ejecución el certificado y el PKCS#12 de prueba. [Prueba del servicio censal](../tests/aeat-census.test.js) · [Generación de certificados temporales](../tests/fixtures/census-certificate.js)

Las dos mediciones se realizaron en Windows con SonarQube Community Build `26.12.0.136340` y SonarScanner CLI `8.5.0.16571`. Para comparar los resultados se mantuvieron la misma referencia, el alcance y los perfiles de calidad.

1. Se analizó la revisión `e690272` y se fijó ese análisis como referencia del código nuevo en la rama `main` mediante `SPECIFIC_ANALYSIS`. Cada medición comparó con esa referencia una copia que incluía los cambios locales de la entrega.
2. En una copia de pruebas se instrumentaron con Istanbul los módulos JavaScript de `backend/`, `frontend/` y `shared/`. Se reunieron las ejecuciones de Node.js y de Chromium en un informe LCOV, incluidos los módulos con cero ejecuciones.
3. SonarScanner analizó el código original e importó el LCOV. La cobertura de Sonar combina líneas y condiciones. En ambas mediciones había 111 líneas nuevas o modificadas que se podían cubrir.

Para repetir el análisis en una instancia propia, selecciona el proyecto y la referencia de código nuevo, sitúa el LCOV combinado en la ruta indicada y ejecuta `sonar-scanner` desde la raíz de la copia que quieres medir. Estas son las propiedades de alcance y cobertura empleadas en la entrega.

```properties
sonar.sources=backend,frontend,shared,vite.config.js,playwright.config.js,.github/workflows
sonar.tests=tests
sonar.javascript.lcov.reportPaths=../coverage/lcov.info
```

GitHub Actions ejecuta `npm run check` en los envíos y las solicitudes de cambio. El análisis de SonarQube se ejecutó por separado en una instancia local temporal. La guía de operación conserva ambos informes y los umbrales aplicados. [Flujo de integración continua](../.github/workflows/calidad.yml) · [Resultados de SonarQube](../docs/operacion-y-pruebas.md#resultado-de-sonarqube)

## 9 de diciembre de 2026

<a name="9-de-diciembre-de-2026--conservar-la-oferta-en-la-divisa-enviada"></a>

### Conservar la oferta en la divisa enviada

Roams confirmó el navegador, el arranque local y la comparación manual de consumos. Delegó los planes, los países adicionales y la divisa del presupuesto. Se mantuvieron los tramos del enunciado, los dos planes configurables y los catálogos de España y Francia. [Alcance de las cinco respuestas](SPECS.md#preguntas-para-el-equipo-de-roams)

Al revisar el caso de una oferta enviada en dólares, comprobamos que el historial conservaba los euros pero convertía la cifra en pantalla con el cambio disponible al consultar. Decidimos guardar junto al presupuesto la moneda, sus decimales, el cambio presentado y la base, impuesto y total ya redondeados. La API calcula esos importes y los escribe en la misma transacción de SQLite. La oferta puede leerse incluso si se retira la moneda del catálogo. Para el histórico anterior solo se conocen los euros. [Migración del esquema 13](../backend/sql/simulation-quotes.sql)

El caso de aceptación parte de 168,00 € a 1,10 USD por euro. Tras reabrir la ficha con un cambio de 1,25, el presupuesto debe seguir mostrando 184,80 USD y el equivalente actual debe ser 210,00 USD. Una visita con el proveedor indisponible debe recuperar los mismos 184,80 USD. [Pruebas de API y persistencia](../tests/api.test.js) · [Recorrido en Chromium](../tests/e2e/comercial.spec.js)

Se ejecutó `npm run check` con Node.js 24.19.0. Pasaron formato, lint, las 88 pruebas de Node, la compilación web y los 34 recorridos de Chromium.

En una copia de trabajo aislada se siguió el README con `npm ci` y `npm run demo`. En Chromium, Bruno registró Taller Boreal y recuperó el presupuesto de 168,00 € y la oferta de 184,80 USD al cambio de prueba. Carla añadió un país ficticio con la regla alfanumérica. Al elegirlo después en el alta comercial, el formulario mostró su indicación fiscal. [Demo local](../README.md#demo-local) · [Países y reglas fiscales](../docs/parametria.md#añadir-un-país-con-moneda-y-control-fiscal)

<a name="9-de-diciembre-de-2026--acceso-con-contraseña-para-todos-los-roles"></a>

### Acceso con contraseña para todos los roles

Para que se puedan probar las cuatro cuentas directamente después del arranque local, se unificó el acceso con correo y contraseña, incluida la administración maestra. La misma regla se aplica a las cuentas existentes y a las que se creen desde Control. Las escrituras administrativas requieren volver a introducir la contraseña para aprobar esa operación concreta. Los eventos nuevos registran el método `password` y se conserva la verificación de firmas históricas. El cambio utiliza el esquema SQLite existente. [Guía de acceso](../docs/cuentas-y-acceso.md)
