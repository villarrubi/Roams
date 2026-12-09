# SaaS-O-Matic · Especificación funcional y técnica

El equipo comercial necesita preparar un presupuesto mensual de suscripción durante una conversación con un cliente corporativo. Debe poder registrar la empresa, encontrarla después, variar su consumo, consultar el precio en la divisa elegida y guardar la simulación en su historial.

Esta especificación permite contrastar la entrega con sus requisitos. Las secciones 2 a 6 describen el cálculo y sus criterios de aceptación. Las secciones 8 a 10 cubren administración, identidad y recuperación. La sección 7 recoge las decisiones adoptadas con las respuestas de Roams. [Guías de uso y operación](../docs/README.md) · [Enunciado original](../Instrucciones.txt) · [Registro de ingeniería](proceso-de-ingenieria.md)

## 1. Recorrido del comercial

Con cuentas personales, el comercial entra con su correo y contraseña. El rol `sales` o `admin` da acceso a la cartera. La administración maestra completa además la verificación con llave de acceso.

1. **Registrar la empresa.** El sistema recoge razón social, identificador fiscal, correo de contacto, país y plan elegido. La API valida los campos y devuelve un identificador de cliente que se usará en las simulaciones.
2. **Buscar y abrir una ficha.** Desde el dashboard, el comercial busca por nombre de empresa o identificador fiscal. Al seleccionar un resultado ve, en tarjetas adaptables a móvil y escritorio, los datos del cliente y sus simulaciones guardadas. Se distinguen los estados de carga, error, búsqueda sin resultados e historial vacío.
3. **Preparar el presupuesto.** En la ficha se ajustan usuarios activos, almacenamiento contratado y llamadas estimadas a la API. Al mover el control de usuarios se actualizan la base mensual, el impuesto y el total en la divisa seleccionada. El comercial puede probar varios escenarios antes de elegir uno.
4. **Guardar y recuperar.** La acción de guardar envía el consumo a la API. Tras la confirmación, el historial muestra la simulación con su fecha, consumo y resultado. Al volver a abrir la ficha se recuperan los valores guardados.

Los casos de uso desarrollan este recorrido con Taller Boreal y muestran qué puede hacer el comercial si cambia el precio antes de guardar o si pierde la confirmación del envío. Incluyen también la revisión de una tarifa por el operador y su efecto en el historial. [Casos de uso y resultados esperados](../docs/casos-de-uso.md)

## 2. Cálculo de la factura mensual

La unidad de cálculo es el euro. Cada usuario se factura al precio de la franja que ocupa. El plan del cliente determina la tarifa vigente en SQLite. El almacenamiento y las llamadas se registran como consumo. El catálogo inicial asigna a Esencial y Profesional la misma tarifa Estándar.

| Usuarios que entran en la franja | Precio mensual por cada uno |
| -------------------------------- | --------------------------: |
| Del 1.º al 10.º                  |                        10 € |
| Del 11.º al 50.º                 |                         8 € |
| Del 51.º en adelante             |                         5 € |

Con la tarifa inicial y un entero `u ≥ 0`, la base mensual en euros es `10 × min(u, 10) + 8 × min(max(u − 10, 0), 40) + 5 × max(u − 50, 0)`. En cualquier otra tarifa, el mismo algoritmo toma de SQLite el inicio y el precio de cada franja, en orden creciente. El impuesto se aplica una vez sobre la base completa según el país del cliente. El total es la suma de la base y el impuesto.

| Usuarios activos | Base esperada antes de impuestos |
| ---------------: | -------------------------------: |
|                0 |                              0 € |
|                1 |                             10 € |
|               10 |                            100 € |
|               11 |                            108 € |
|               15 |                            140 € |
|               50 |                            420 € |
|               51 |                            425 € |

Con 15 usuarios y un tipo del 20 %, se esperan 140 € de base, 28 € de impuesto y 168 € de total. El cálculo de la sección 7 determina el redondeo en caso de fracción de céntimo.

## 3. Contrato de la API REST

La API intercambia JSON. En una instalación con cuentas personales, las peticiones de la tabla llevan la cabecera `Authorization: Bearer <token>`. Los dos `POST` comerciales vienen fijados por el enunciado. Los `GET` dan soporte al buscador, la ficha y la consulta de parametría.

| Operación             | Petición                                                                                                        | Respuesta de éxito                                                                                                                                                            |
| --------------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /catalog`        | Sin parámetros                                                                                                  | `200` con `currencies`, `countries`, `plans`, `tariffs` y los tramos de cada tarifa.                                                                                          |
| `POST /customers`     | `companyName`, `taxId`, `email`, `country`, `plan` y, para un NIF sujeto a verificación censal, `taxHolderName` | `201` con `id` y los datos del cliente                                                                                                                                        |
| `GET /customers?q=…`  | Texto de búsqueda, parcial por nombre o exacto por identificador fiscal normalizado                             | `200` con una lista de clientes. Una búsqueda sin coincidencias devuelve `[]`                                                                                                 |
| `GET /customers/{id}` | Identificador del cliente                                                                                       | `200` con los datos del cliente, el `taxRate` y los `pricingTiers` vigentes, y `simulations`, de la más reciente a la más antigua                                             |
| `POST /simulations`   | `customerId`, `activeUsers`, `storageGb`, `apiCalls` y, opcionalmente, `expectedQuote` y `quoteCurrency`        | `201` con el consumo, `id`, `createdAt`, `taxRate`, `baseCents`, `taxCents` y `totalCents` en céntimos de euro. `quote` añade el desglose de una oferta en moneda extranjera. |

El panel añade `page` a las consultas del directorio y de la ficha. La API devuelve hasta 25 resultados por página. En el directorio, `items` acompaña a `page`, `pageSize` y `total`. En la ficha, `historyPage` describe la página de `simulations`. [Contrato HTTP completo](../docs/api.md)

**Validación del alta.** Los cinco campos son obligatorios. La empresa debe tener un nombre con contenido, el correo debe tener un formato válido y el país y el plan deben pertenecer a los catálogos admitidos. El enunciado exige verificar el carácter de control español, incluido el de los NIF de entidades (CIF en el enunciado). La API normaliza el identificador y rechaza los formatos desconocidos y los controles incorrectos. Para Francia comprueba el SIREN. La sección 7 detalla los ejemplos admitidos y la [verificación censal de los NIF personales K, L y M](#cobertura-de-los-nif-personales-k-l-y-m).

**Validación de consumo.** El cliente debe existir. Los usuarios y las llamadas son enteros mayores o iguales a cero. El almacenamiento es una cantidad numérica mayor o igual a cero, expresada en GB. La API obtiene el país y el plan del cliente, resuelve el impuesto y los tramos de su tarifa y calcula los importes antes de guardar. El campo `taxRate` expresa el tipo como fracción decimal (`0.20` equivale al 20 %). La previsualización y el guardado deben dar el mismo presupuesto para el mismo consumo, tarifa e impuesto. El cliente puede enviar `expectedQuote` con la base y el tipo de la vista previa. Si los valores vigentes difieren, la API devuelve `409` en `pricing` y la interfaz vuelve a pedir confirmación.

**Errores.** Se devuelve `400` si el JSON es ilegible, `422` para campos inválidos o un país sin impuesto configurado y `404` para un cliente inexistente. Los errores de validación identifican el campo y el motivo para que el comercial pueda corregirlo. Una petición comercial rechazada conserva las empresas y presupuestos previos. Con cuentas personales, el rechazo también puede generar un evento de auditoría.

## 4. Persistencia y responsabilidades

SQLite es la fuente de los países, sus monedas principales y esquemas fiscales, los impuestos, los planes y las tarifas mensuales por tramos. El código de país identifica la parametría aplicable a un cliente y una clave foránea enlaza su plan. Cada plan elige una tarifa. La API y la interfaz consultan los mismos valores. El cálculo de dominio recibe los datos necesarios y puede probarse con una tarifa de prueba sin abrir SQLite.

`currency_rates` guarda el cambio manual opcional de las monedas extranjeras. Las seis tablas del catálogo inicial son `currencies`, `tax_id_schemes`, `countries`, `tariffs`, `tariff_tiers` y `plans`. `customers`, `simulations` y `simulation_amounts` guardan las empresas y los presupuestos. Cada simulación conserva el consumo, la fecha, el tipo aplicado y los importes históricos de base e impuesto. Se escriben en la misma transacción y se suman al recuperar el total en EUR. Para una oferta en otra moneda, `simulation_quotes` conserva la moneda, sus decimales, el cambio y el desglose que se presentó al guardar. La actualización de la base anterior conserva las claves de clientes y simulaciones. [Dependencias funcionales, claves y tercera forma normal](../docs/base-de-datos.md)

El frontend gestiona el formulario, el buscador y el formato de moneda. La vista previa importa la misma función de cálculo que usa la API. Sus resultados se contrastan con los ejemplos de la sección 2.

## 5. Divisas y disponibilidad del servicio de cambio

Para cada moneda extranjera, la interfaz utiliza el cambio manual si está configurado. Para las demás consulta una API pública con base EUR. El selector ofrece las monedas registradas en SQLite con cotización válida. El catálogo inicial incluye EUR, USD y GBP. Una cotización expresa unidades de la moneda destino por euro. Por ejemplo, con un total de 168 € y un cambio de prueba de 1,10 USD/EUR, la pantalla muestra 184,80 USD. Al guardar, la API registra el cambio presentado y los importes redondeados en la divisa elegida junto a los euros. El historial muestra ese desglose incluso si la moneda desaparece del catálogo. El selector permite consultar también el equivalente actual.

Mientras se cargan los tipos automáticos se puede consultar el presupuesto en EUR y en las monedas con cambio manual. Si el proveedor falla o falta una cotización, la interfaz indica qué conversión está indisponible, permite reintentar y mantiene operativos el cálculo y el guardado en EUR.

## 6. Criterios de aceptación

| Prueba                                                                                                                                                 | Resultado observable                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dar de alta un cliente español con un DNI válido y otro con un NIF de entidad válido. Repetir cada alta alterando solo su control.                     | Las dos altas válidas devuelven `201`. Los controles incorrectos devuelven `422` en `taxId` y no crean clientes.                                                                                                       |
| Registrar un NIF personal K, L o M con una letra intermedia y el nombre del titular. Probar identificación positiva, negativa y servicio indisponible. | Solo `Identificado` para el mismo NIF permite crear la empresa. Un resultado negativo devuelve `422` en `taxHolderName`. Un fallo del servicio devuelve `503` en `census`. Ambos rechazos conservan los datos previos. |
| Recorrer con el simulador las cantidades de la sección 2 y guardar el caso de 15 usuarios con el impuesto de prueba.                                   | Las bases coinciden con la tabla. Vista previa, respuesta de la API e historial muestran un total equivalente a 168 € en ese caso.                                                                                     |
| Enviar usuarios negativos o fraccionarios, omitir un campo de consumo o simular para un cliente inexistente.                                           | La API devuelve el error previsto en la sección 3 y el número de simulaciones guardadas permanece igual.                                                                                                               |
| Buscar la misma empresa por parte del nombre y por identificador fiscal. Abrir la ficha, variar el consumo varias veces y guardar una vez.             | Ambas búsquedas encuentran la empresa. Aparece una sola simulación nueva asociada a ese cliente. Tras reiniciar la aplicación, la ficha recupera su consumo y su total.                                                |
| Cambiar de EUR a USD con la cotización de prueba. Repetir con el proveedor fuera de servicio.                                                          | Se muestra el importe de la sección 5. Cuando falla la consulta se informa del error y se puede seguir trabajando en EUR.                                                                                              |
| Guardar 168 € en USD a 1,10 y reabrir la ficha con un cambio de 1,25 o sin conexión al proveedor.                                                      | El historial conserva 184,80 USD y el cambio original. Con la cotización de 1,25 el equivalente actual es 210,00 USD.                                                                                                  |
| Abrir el dashboard y una ficha en móvil y escritorio. Probar una búsqueda sin coincidencias y un cliente sin historial.                                | Los controles siguen siendo utilizables, las tarjetas se adaptan y cada estado vacío muestra su propio mensaje.                                                                                                        |

### Parametría mantenida en SQLite

| Prueba                                                                                        | Resultado observable                                                                                                                                                             |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Crear por SQL un plan con una tarifa de 12,50 € desde el primer usuario y 9 € desde el sexto. | El plan aparece en el alta y los tramos en la ficha. Para siete usuarios en Francia con el impuesto inicial, la base es 80,50 € y el total es 96,60 €.                           |
| Guardar ese presupuesto y cambiar el segundo tramo a 8,50 €.                                  | Al reabrir la ficha, la vista previa da 79,50 € de base y 95,40 € de total. El historial conserva el total anterior de 96,60 €.                                                  |
| Añadir un país con un validador compatible y una moneda de cero decimales.                    | El país aparece en el alta con su indicación fiscal. La ficha identifica su moneda principal y muestra importes enteros de esa moneda al convertirlos con una cotización válida. |
| Arrancar desde una base de la versión anterior con clientes y simulaciones.                   | Se conservan identificadores, fechas, consumos, impuesto aplicado e importes en EUR. Un reinicio posterior conserva la parametría modificada.                                    |

### Concurrencia en SQLite

- Si un operador edita un precio y aún no ha confirmado la transacción, una consulta del catálogo devuelve el último precio confirmado. Si confirma entre dos consultas de la misma transacción de lectura, ambas ven la misma versión de los precios y de las filas.
- Si dos operadores intentan cambiar el mismo parámetro partiendo del mismo valor, la primera edición que cambia ese valor se conserva y la segunda indica un conflicto. El operador puede consultar el dato vigente antes de decidir un nuevo cambio.
- Si la API agota la espera por el escritor al guardar un presupuesto, devuelve `503` con `Retry-After: 1`. No queda un presupuesto parcial. Tras liberarse el bloqueo, el comercial puede reintentar el guardado.

## 7. Decisiones de la primera versión

- **Alcance comercial.** Aplicación web para comparar presupuestos manualmente. La configuración inicial ofrece los planes Esencial y Profesional. Con 15 usuarios, ambos planes producen 140 € de base para cualquier cantidad válida de GB y llamadas.
- **Países.** El catálogo inicial utiliza el tipo general de España (`ES`, 21 %) o Francia metropolitana (`FR`, 20 %). Es un modelo comercial por país. El tratamiento de exenciones y de operaciones intracomunitarias queda fuera del cálculo. Con un usuario, el total es 12,10 € en España y 12,00 € en Francia. Un país fuera del catálogo produce `422` sobre `country`. [Agencia Tributaria](https://sede.agenciatributaria.gob.es/Sede/iva/calculo-iva-repercutido-clientes/tipos-impositivos-iva.html) · [Douane française](https://www.douane.gouv.fr/fiche/les-taux-de-tva)
- **Identificación fiscal.** Se normalizan mayúsculas, espacios, puntos y guiones. En España se admite el prefijo ES. El control de DNI, NIE, NIF de entidad y NIF personales K, L o M con siete cifras se calcula localmente. Para los NIF personales K, L o M con letras intermedias se consulta el censo antes de guardar. En Francia se acepta el SIREN, compuesto por nueve cifras con control Luhn. [Verificación censal](#cobertura-de-los-nif-personales-k-l-y-m) · [Ministerio del Interior](https://www.interior.gob.es/opencms/es/servicios-al-ciudadano/tramites-y-gestiones/dni/calculo-del-digito-de-control-del-nif-nie/) · [Nota técnica de la AEAT](https://caib.es/sites/civitasmanualsisuport/f/41519) · [INSEE](https://xml.insee.fr/schema/2004/siret.html)

| País y formato                     | Entrada aceptada | Control alterado, error en `taxId` |
| ---------------------------------- | ---------------- | ---------------------------------- |
| ES, DNI                            | `12345678Z`      | `12345678A`                        |
| ES, NIE                            | `X1234567L`      | `X1234567A`                        |
| ES, NIF personal de serie K/L/M    | `K1234567L`      | `K1234567A`                        |
| ES, entidad con control numérico   | `B12345674`      | `B12345675`                        |
| ES, entidad con control alfabético | `P2807900B`      | `P2807900C`                        |
| FR, SIREN                          | `422 260 208`    | `422 260 209`                      |

- **Redondeo.** El impuesto sobre la base completa se redondea una vez al céntimo más cercano. Un empate se redondea hacia arriba. Con un usuario y un tipo de prueba de `0.0105`, el impuesto es 10,5 céntimos y se guardan 11 céntimos, con un total de 1.011 céntimos. Para visualizar divisas se multiplica cada importe en EUR por la cotización y se redondea a la unidad menor definida en SQLite para la moneda destino, con la misma regla de desempate. Un céntimo a un cambio de 1,50 se muestra como dos céntimos de la moneda destino.
- **Divisas.** La vista previa usa el cambio manual o la cotización automática con base EUR. Una oferta guardada por 184,80 USD a 1,10 USD/EUR conserva esos dólares y sus 168 € de origen. Los presupuestos anteriores al esquema 13 se recuperan en EUR. [Documentación del proveedor](https://www.exchangerate-api.com/docs/free)
- **Implementación.** El navegador y Node.js 24 importan los mismos módulos de `shared/`. Vite sirve y compila el frontend, y la API usa HTTP y SQLite de Node. Los dos servicios se comunican mediante el proxy local `/api`. Las tablas, unidades y rutas siguen las secciones 3 y 4. La respuesta de error contiene `errors`, una lista de objetos con `field` y `message`. Por ejemplo, enviar `activeUsers: -1` al guardar devuelve `422` con `field: "activeUsers"`.

El recorrido de verificación consiste en validar el dominio con pruebas unitarias, comprobar el contrato de la API contra una SQLite creada desde cero y conectar el recorrido comercial de extremo a extremo. La entrega del reto incluye el código en un repositorio público de GitHub, un README que permita arrancar ambos servicios en local y el registro en `ai-workspace/` de las decisiones, interacciones con la IA y comprobaciones realizadas durante el desarrollo.

### Cobertura de los NIF personales K, L y M

La guía censal de la AEAT contempla siete caracteres alfanuméricos entre la inicial y la letra de control. La nota técnica de la AEAT explica cómo calcular el control sobre siete cifras. En las fuentes consultadas queda sin especificar qué valor asignar a una letra intermedia para ese cálculo. [Guía censal de la AEAT](https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/guia-practica-cumplimentacion-modelo-censal-036/anexos/anexo-01-solicitud-nif-documentacion-aportar/informacion-sobre-numero-identificacion-fiscal/composicion-nif/personas-fisicas.html) · [Nota técnica de la AEAT, pág. 10](https://caib.es/sites/civitasmanualsisuport/f/41519#page=10)

Con siete cifras, la aplicación comprueba la letra final localmente. Para la variante con letras intermedias se acordó identificar al titular con el servicio censal VNifV2. La escritura requiere una respuesta `Identificado` para el mismo NIF. Una respuesta negativa devuelve `422` y un servicio sin configurar o indisponible devuelve `503`. Queda pendiente la aceptación en destino con un certificado de la organización. [Operación](../docs/operacion-y-pruebas.md#verificación-censal-de-nif-españoles) · [Pruebas del servicio censal](../tests/aeat-census.test.js) · [Pruebas de alta](../tests/api.test.js)

### Preguntas para el equipo de Roams

El 9 de diciembre de 2026 se incorporaron las respuestas del equipo a las cinco preguntas de planificación.

1. **Plataforma.** ¿Tenéis preferencia por una aplicación web que se abra en el navegador o por una aplicación de escritorio? Web local en el navegador. El README permite levantar el panel y la API con `npm run demo`.
2. **Planes y precio.** ¿Qué planes deben estar disponibles? ¿El precio depende solo del número de usuarios o también del plan, el almacenamiento y las llamadas a la API? Roams delega el modelo. Esencial y Profesional parten de la tarifa por usuarios exigida en el enunciado, con cuota fija de 0 €. Así se puede reproducir el ejemplo de 140 € de base. Cada plan admite su propia tarifa en el catálogo.
3. **Países y fiscalidad.** ¿Qué países y tipos impositivos debe contemplar el simulador? Fuera de España, ¿qué validación esperáis para el identificador fiscal? La demo cubre España y Francia. En España se verifica el control del identificador. Para Francia basta el formato fiscal y la aplicación comprueba localmente las nueve cifras y el control del SIREN.
4. **Historial en divisas.** Al consultar un presupuesto guardado en otra divisa, ¿debe mostrarse el importe original con el cambio del día en que se guardó o recalcularse con el cambio actual? Se conserva el precio presentado en la divisa elegida, con el cambio aplicado, para que el comercial pueda justificar la cifra enviada aunque el mercado cambie.
5. **Optimización.** Cuando habláis de «optimizar» la suscripción, ¿basta con que el comercial pruebe distintos consumos y compare costes o esperáis que la herramienta recomiende un plan automáticamente? El comercial prueba consumos y compara el coste. En Francia, pasar de 10 a 15 usuarios lleva el total de 120 € a 168 € con la tarifa inicial. La recomendación automática de plan es opcional.

## 8. Administración del espacio comercial

El panel privado permite crear, editar y eliminar empresas, planes, tarifas con sus tramos, países y monedas. Las operaciones administrativas requieren autenticación en la API. El navegador y el servidor validan los campos comerciales y de configuración. Se aceptan nombres con apóstrofos y los valores se enlazan a parámetros en SQLite.

Al borrar una empresa se confirma el número de simulaciones afectadas. Una tarifa, un plan, un país o una moneda con referencias se conserva hasta que se reasignen sus dependencias. Mientras haya empresas de un país, cambiar su regla fiscal devuelve `409` en `taxIdScheme`. El panel permite elegir uno de los tres validadores disponibles. Un formato específico adicional requiere ampliar la aplicación. Al editar precios o impuestos se preservan los presupuestos guardados. Dos ediciones simultáneas del mismo registro deben detectar si el valor leído ha cambiado.

Cada moneda extranjera puede tener una cotización manual positiva en unidades por euro. Al retirarla vuelve a usarse el proveedor. En ambos casos se conservan los importes en EUR y, si el comercial guarda la oferta en otra moneda, también su desglose y el cambio aplicado. [Acceso y operaciones](../docs/cuentas-y-acceso.md#administrar-el-equipo)

## 9. Identidad, permisos y auditoría

Cada persona accede por correo y contraseña desde un navegador normal. La API valida el formato del correo y comprueba la contraseña contra el verificador de esa cuenta en SQLite. El titular puede cambiar la contraseña desde el panel. Las sesiones anteriores se revocan tras cambios de contraseña, bloqueo o modificación de roles. Administración maestra puede crear cuentas con correo único, contraseña inicial y uno o varios roles desde el panel. También puede combinar los roles de una cuenta y debe conservarse un acceso de administración habilitado.

Las escrituras administrativas requieren una confirmación de contraseña de un solo uso vinculada a la sesión y a la operación. El cambio y el evento de auditoría se confirman juntos en SQLite. El historial identifica al actor mediante su identificador interno. [Acceso al panel](../docs/cuentas-y-acceso.md#administrar-el-equipo)

Las cuentas con el rol de administración maestra también presentan una llave WebAuthn al entrar y al confirmar cada escritura del panel. Una invitación privada de la consola y la contraseña autorizan el registro inicial. El correo solo restablece la contraseña. La reposición de la llave desde la consola revoca la anterior y las sesiones abiertas. [Activación y reposición](../docs/cuentas-y-acceso.md#segundo-factor-de-administración)

Todos los roles tienen acceso a **Mi perfil**, donde el titular consulta su correo, identificador, roles y permisos efectivos y puede cambiar la contraseña. **Mi actividad** muestra los eventos atribuidos a la cuenta autenticada con búsqueda, filtros y paginación.

El formulario de acceso permite solicitar un enlace por correo. Las direcciones registradas, desconocidas o bloqueadas reciben la misma respuesta pública. El enlace caduca a los 15 minutos y solo sirve para restablecer la contraseña de la cuenta que lo solicitó. En altas, cambios y restablecimientos se exigen entre 16 y 256 caracteres con mayúscula, minúscula, número y símbolo. Una contraseña anterior sigue permitiendo el acceso hasta que se cambie.

Cinco intentos de inicio de sesión con contraseña incorrecta en menos de cinco minutos obligan al titular a cambiarla antes de volver a usar el panel. El recuento pertenece a la cuenta e incluye los fallos recientes aunque haya habido un acceso correcto entre ellos. El titular puede completar el cambio mediante la recuperación por correo. Las cuentas sin administración maestra también pueden completarlo con la contraseña actual. El correo conserva la llave previamente vinculada. Las sesiones previas pierden acceso desde el quinto fallo.

### Criterios de aceptación del acceso

| Recorrido                                                                                                | Resultado observable                                                                                                |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Consultar la cartera sin sesión y con un rol exclusivamente de auditoría.                                | La API devuelve `401` y `403`, respectivamente. Una cuenta comercial puede abrir la ficha.                          |
| Cambiar una tarifa desde Control y repetir la escritura con la revisión anterior y una nueva aprobación. | El primer cambio queda registrado con su actor. El segundo devuelve `409` en `revision`.                            |
| Registrar una llave maestra con invitación de consola y confirmar una edición.                           | El acceso y la edición requieren contraseña y verificación con la llave. La aprobación autoriza una sola operación. |
| Acumular cinco fallos en una cuenta activa y restablecer su contraseña.                                  | La sesión anterior pierde acceso. La contraseña nueva permite volver a entrar con los factores del rol.             |

[Pruebas de acceso y auditoría](../tests/staff.test.js) · [Recorridos de navegador](../tests/e2e/cuentas.spec.js)

## 10. Criterios de entrega y recuperación

- Un clon vacío de la revisión entregada permite instalar con `npm ci`, pasar `npm run check`, arrancar la aplicación, vincular la primera llave de administración y volver a entrar con ella. El commit contiene las migraciones, las pruebas y el README. Las bases de operación y los secretos del servicio quedan fuera de Git.
- Ante la pérdida del equipo se puede recuperar en otra máquina una copia de los clientes, los presupuestos y la clave de auditoría. El operador contrasta una ficha y sus importes, verifica la cadena preexistente y comprueba que puede continuarla desde el nuevo perfil de servicio.
- En la instalación del cliente, una cuenta con buzón real recibe el enlace, lo abre en el dominio HTTPS previsto, cambia su contraseña y vuelve a entrar con el rol y los factores que le corresponden. La sesión anterior queda revocada y un segundo canje del enlace se rechaza. [Procedimiento de aceptación](../docs/operacion-y-pruebas.md#aceptación-en-la-instalación-del-cliente)
- Con el certificado de la organización, un comercial registra un NIF personal español K, L o M con letras intermedias de un titular autorizado y recupera la ficha desde el directorio. [Aceptación de la consulta censal](../docs/operacion-y-pruebas.md#verificación-censal-de-nif-españoles)
