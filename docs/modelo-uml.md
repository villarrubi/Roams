# Modelo de diseño y trazabilidad de SaaS-O-Matic

Taller Boreal pregunta cuánto costarán 15 plazas. El comercial calcula 168 €, guarda la oferta y la recupera después de que cambie la tarifa. El problema de diseño es mantener simultáneamente el **precio vigente del plan** y el **precio que se ofreció al cliente**. Los siete casos de esta memoria siguen ambos datos desde el requisito hasta su representación en SQLite y su prueba. La arquitectura y el modelo de datos describen también las cuentas, los permisos, la auditoría y la recuperación. [Arquitectura](arquitectura.md) · [Tablas de acceso y auditoría](base-de-datos.md#cuentas-recuperación-y-auditoría)

| Pregunta                                                                  | Vista del sistema                                                                                   |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| ¿Qué conceptos tienen identidad y qué relaciones deben cumplirse?         | [Clases del dominio](#1-clases-del-dominio) y [objetos de un caso concreto](#2-diagrama-de-objetos) |
| ¿Quién usa el sistema y para qué?                                         | [Actores y casos de uso](#3-actores-y-casos-de-uso)                                                 |
| ¿Qué hace cada participante y qué ocurre si algo falla?                   | [Actividad, secuencia y estados](#4-modelo-de-comportamiento)                                       |
| ¿Qué clases existen en la implementación y cómo se conectan los procesos? | [Clases de diseño, componentes y despliegue](#5-realización-del-modelo-en-javascript)               |
| ¿Cómo se demuestra que se cumple cada requisito?                          | [Trazabilidad con las pruebas](#6-trazabilidad-con-las-pruebas)                                     |

## 1. Clases del dominio

![Clases del dominio. Cada empresa contrata un plan y tributa en un país. El plan aplica una tarifa compuesta por tramos. Cada simulación guardada conserva su propio desglose.](diagramas/uml/clases-dominio.svg)

**Cómo leer las relaciones.** La multiplicidad se lee en el extremo de destino. Desde `Plan` hacia `Tarifa`, el `1` indica que cada plan aplica una tarifa. En sentido inverso, `0..*` permite que una tarifa esté preparada antes de asignarla a ningún plan y que después la compartan varios. El rombo relleno señala el propietario de una composición. Un `Tramo` pertenece a su `Tarifa`. Cada `Simulación` posee un `Desglose` en EUR y puede conservar una `OfertaEnDivisa` con los importes enviados. La barra en `/total` identifica un atributo derivado. [Ampliar el diagrama de clases](diagramas/uml/clases-dominio.svg)

**Responsabilidades.** La empresa aporta datos de identificación y contacto. Su país determina el esquema que valida el identificador, el tipo impositivo vigente y la moneda principal. Su plan conduce a la tarifa. Al guardar, la simulación adquiere identidad y fecha propias, conserva el consumo y copia el tipo efectivamente aplicado. Esta copia permite que una revisión del impuesto del país afecte al próximo cálculo y que el comercial siga viendo el impuesto original en el historial.

La clase de valor `Cotización` tiene EUR como origen y una moneda de destino. Su operación devuelve unidades menores de esa moneda. Con USD a 1,10 por euro y dos decimales, 16.800 céntimos se convierten en 18.480 centavos. Distintas fichas pueden cargar tipos diferentes para USD. La ficha mantiene la cotización vigente en memoria para el simulador y los equivalentes actuales. Al guardar en otra moneda se persisten el cambio aplicado y el desglose de la oferta. [Conversión y vigencia](../frontend/simulations/currency.js)

### Invariantes y correspondencia con los datos

| Regla que debe cumplirse                                                                                                                                    | Cómo se realiza                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cada tarifa contiene al menos un tramo. El primero empieza en 1 y los siguientes tienen inicios distintos y crecientes.                                     | El primer precio vive en `tariffs.firstUnitCents`. `readPricingTiers` lo une con las filas adicionales de `tariff_tiers` y ordena el resultado. Una tarifa con cero filas adicionales sigue teniendo un tramo de dominio. |
| El precio de cada usuario es el de la franja que ocupa. Usuarios y llamadas son enteros no negativos. El almacenamiento admite decimales no negativos.      | `calculateInvoice` valida el consumo. `tieredBaseCents` cuenta los usuarios que caen en cada tramo y suma sus importes en céntimos de euro.                                                                               |
| En una simulación confirmada, `impuesto = redondear(base × tipoAplicado)` y `total = base + impuesto`. Un empate de medio céntimo se redondea hacia arriba. | En EUR, el desglose tiene dos importes históricos. La API los inserta como dos filas de `simulation_amounts` en la transacción que guarda el consumo. El total se reconstruye al leer.                                    |
| Un identificador aceptado satisface el esquema fiscal configurado para el país.                                                                             | La regla local normaliza el identificador y comprueba su formato o su control. Para un NIF español K/L/M con letras intermedias, la API comprueba también la identificación censal antes de escribir.                     |

`CéntimosEUR` representa un entero no negativo y `Decimal` expresa una cantidad como 2,5 GB o un tipo como 0,20. Las operaciones del dibujo asignan responsabilidades de negocio. En JavaScript se realizan con funciones compartidas. [Cálculo](../shared/billing.js) · [Validación fiscal](../shared/tax-id.js) · [Construcción de los tramos](../backend/catalog.js) · [Esquema y claves](base-de-datos.md)

## 2. Diagrama de objetos

Una clase describe qué puede existir. El siguiente diagrama muestra las **instancias que coexisten** al terminar dos guardados. Se representan los objetos necesarios para seguir la revisión del segundo tramo. Los valores monetarios del dibujo están en céntimos de euro.

![Instantánea de Taller Boreal. El cliente comparte plan y tarifa entre dos ofertas. Cada simulación enlaza con un desglose diferente, de 16.800 y 17.100 céntimos.](diagramas/uml/objetos.svg)

| Instante              | Cálculo para 15 usuarios en Francia con el tipo de ejemplo del 20 %             | Resultado                                                                                      |
| --------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Primera llamada       | Diez usuarios a 10 € y cinco a 8 €.                                             | Base 140 €, impuesto 28 €, total **168 €**. Se guarda la primera simulación.                   |
| Revisión del catálogo | El operador cambia de 800 a 850 céntimos el tramo que empieza en el usuario 11. | La tarifa vigente ya contiene 850. El primer desglose sigue vinculado a la primera simulación. |
| Segunda confirmación  | Diez usuarios a 10 € y cinco a 8,50 €.                                          | Base 142,50 €, impuesto 28,50 €, total **171 €**. Se guarda una segunda simulación.            |

Si para reconstruir el primer total se recorriera `EmpresaCliente → Plan → Tarifa`, se obtendría el precio nuevo. El historial sigue `EmpresaCliente → Simulación → Desglose`. Ambas rutas empiezan en la misma empresa y responden a preguntas comerciales distintas. [Ampliar los objetos](diagramas/uml/objetos.svg) · [Consulta del historial](base-de-datos.md#consultar-el-historial-de-un-cliente)

## 3. Actores y casos de uso

![El comercial participa en CU-01 a CU-06. El operador revisa la tarifa en CU-07 y el proveedor externo aporta cotizaciones para CU-04. Comparar y guardar incluyen el cálculo en EUR.](diagramas/uml/casos-de-uso.svg)

El rectángulo representa los siete objetivos del recorrido comercial y de mantenimiento de tarifas. El **comercial** prepara y recupera ofertas. El **operador** mantiene el catálogo desde el panel Control con el rol Catálogo o Administración maestra. El **proveedor de cambio** es un actor de apoyo que suministra cotizaciones. Taller Boreal es la empresa sobre la que se trabaja. Quien interactúa con la aplicación durante la llamada es el comercial.

Las flechas `«include»` apuntan al comportamiento incluido. Comparar presupuestos ejecuta el cálculo en el navegador. Guardar un escenario lo ejecuta de nuevo con las condiciones que lee la API. Cambiar la divisa es una decisión del comercial y el recorrido completo puede realizarse en EUR. [Ampliar los casos de uso](diagramas/uml/casos-de-uso.svg) · [Los siete recorridos y sus alternativas](casos-de-uso.md)

## 4. Modelo de comportamiento

Cada fila reúne las tres vistas de un caso. La **actividad** muestra las decisiones y sus alternativas. La **secuencia** identifica quién llama a quién y qué datos recibe. Los **estados** describen lo que puede suceder a continuación en una pantalla, una consulta o una ejecución del editor. Por ejemplo, en CU-05 perder la respuesta deja incierto el resultado del envío, mientras que recibir un `409` permite afirmar que ese intento se revirtió.

| Caso de uso                                                                              | Actividad                                                              | Secuencia                                                                  | Estados                                                            | Fuente PlantUML                                                                           |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| [CU-01 · Registrar empresa](casos-de-uso.md#registrar-una-empresa)                       | [Validar y registrar](diagramas/uml/actividad-alta.svg)                | [Alta y control fiscal](diagramas/uml/secuencia-alta.svg)                  | [Formulario de alta](diagramas/uml/estados-alta.svg)               | [CU-01](diagramas/uml/cu-01.puml)                                                         |
| [CU-02 · Buscar y abrir ficha](casos-de-uso.md#encontrar-al-cliente-y-abrir-su-ficha)    | [Localizar la empresa](diagramas/uml/actividad-busqueda.svg)           | [Consulta y apertura](diagramas/uml/secuencia-busqueda.svg)                | [Resultados del directorio](diagramas/uml/estados-busqueda.svg)    | [CU-02](diagramas/uml/cu-02.puml)                                                         |
| [CU-03 · Comparar presupuestos](casos-de-uso.md#comparar-dos-presupuestos)               | [Probar varios consumos](diagramas/uml/actividad-simulacion.svg)       | [Cálculo en el navegador](diagramas/uml/secuencia-simulacion.svg)          | [Validez de la vista previa](diagramas/uml/estados-simulacion.svg) | [CU-03](diagramas/uml/cu-03.puml)                                                         |
| [CU-04 · Consultar otra divisa](casos-de-uso.md#consultar-el-equivalente-en-otra-moneda) | [Elegir moneda disponible](diagramas/uml/actividad-divisas.svg)        | [Cotización y conversión](diagramas/uml/secuencia-divisas.svg)             | [Disponibilidad de divisas](diagramas/uml/estados-divisas.svg)     | [CU-04](diagramas/uml/cu-04.puml)                                                         |
| [CU-05 · Guardar escenario](casos-de-uso.md#guardar-el-escenario-elegido)                | [Confirmar el presupuesto](diagramas/uml/actividad-guardado.svg)       | [Transacción y respuesta](diagramas/guardar-simulacion.svg)                | [Resultado del envío](diagramas/uml/estados-guardado.svg)          | [CU-05](diagramas/uml/cu-05.puml) · [Secuencia Mermaid](diagramas/guardar-simulacion.mmd) |
| [CU-06 · Recuperar presupuesto](casos-de-uso.md#recuperar-un-presupuesto-en-otra-visita) | [Consultar la oferta histórica](diagramas/uml/actividad-historial.svg) | [Lectura de los importes guardados](diagramas/uml/secuencia-historial.svg) | [Historial de la ficha](diagramas/uml/estados-historial.svg)       | [CU-06](diagramas/uml/cu-06.puml)                                                         |
| [CU-07 · Revisar tarifa](casos-de-uso.md#revisar-una-tarifa-y-comprobar-su-efecto)       | [Aplicar una revisión](diagramas/uml/actividad-tarifa.svg)             | [Edición por revisión](diagramas/uml/secuencia-tarifa.svg)                 | [Resultado de la edición](diagramas/uml/estados-tarifa.svg)        | [CU-07](diagramas/uml/cu-07.puml)                                                         |

### Actividad del alta

![Actividad del registro en tres calles. El comercial introduce los datos, el navegador los envía y la API valida y decide entre confirmar el alta o devolver el error al formulario.](diagramas/uml/actividad-alta.svg)

Las calles asignan cada acción a su responsable. El formulario usa el catálogo cargado en el navegador. Si supera los controles locales, la API comprueba de nuevo los datos con el catálogo vigente en SQLite. Por ejemplo, con Francia y `422 260 209`, el formulario señala `taxId` antes de enviar. Si un cliente HTTP envía ese identificador directamente, la API repite la validación y devuelve `422` con el mismo campo. El comercial puede corregirlo a `422 260 208` en el mismo formulario. El siguiente envío constituye otro intento. [Ampliar la actividad](diagramas/uml/actividad-alta.svg) · [Validación del alta](../shared/customer-validation.js)

### Secuencia y contrato de guardado

![Secuencia de CU-05. Dentro de la transacción, la API relee precios, calcula y compara. La coincidencia lleva a COMMIT y 201. El conflicto lleva a ROLLBACK y 409.](diagramas/guardar-simulacion.svg)

| Elemento del contrato de CU-05         | Condición observable                                                                                                                                                                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Precondiciones del recorrido comercial | La ficha corresponde a una empresa registrada, el consumo es válido y se ha mostrado una base y un tipo. El formulario envía ambos en `expectedQuote`. Para otra moneda envía también `quoteCurrency` con sus decimales y su cambio. |
| Poscondición de éxito                  | `201` identifica una nueva simulación de ese cliente. Una lectura de su ficha devuelve ese identificador, el consumo y el desglose confirmado.                                                                                       |
| Conflicto de precio                    | Si difieren la base o el tipo, la transacción se revierte. El intento devuelve `409` en `pricing`. La interfaz vuelve a leer la ficha y conserva las cantidades para que el comercial decida si confirma.                            |
| Conflicto de divisa                    | Si los decimales o el cambio manual difieren de la vista previa, la API devuelve `409` en `quoteCurrency`. El comercial vuelve a abrir la ficha y revisa la oferta.                                                                  |
| Fallo de escritura                     | Si falla la inserción de un importe, se revierte también el consumo. Si se agota la espera por el escritor, la API responde `503` con `Retry-After: 1`.                                                                              |
| Pérdida de la respuesta                | El navegador desconoce si se confirmó la transacción. El comercial consulta el historial antes de repetir el envío, porque cada guardado aceptado crea una simulación.                                                               |

La API abre una transacción con `BEGIN IMMEDIATE`, lee los tramos y el impuesto vigentes y los contrasta con `expectedQuote`. En moneda extranjera comprueba también los decimales y el cambio manual, si existe. En la misma transacción escribe el consumo, los importes en EUR, la oferta en divisa cuando procede y el evento de auditoría de la cuenta. Si falla una de esas escrituras, la API revierte el guardado. Cambiar el tramo del usuario 51 mientras se prepara una oferta de 15 plazas conserva su base. Cambiar el tramo del usuario 11 sí puede provocar el conflicto. [Ampliar la secuencia](diagramas/guardar-simulacion.svg) · [Petición y respuesta de ejemplo](api.md#guardar-una-simulación)

### Estados de las cotizaciones

![Máquina de estados de una ficha. Al terminar la carga se habilitan todas las divisas, solo algunas o únicamente EUR. Desde los dos estados incompletos se puede reintentar.](diagramas/uml/estados-divisas.svg)

El sujeto de esta máquina es **la disponibilidad de cotizaciones en una ficha abierta** con el catálogo inicial EUR, USD y GBP y sus cotizaciones automáticas. Un cambio manual mantiene habilitada su moneda incluso con el proveedor fuera de servicio. Los corchetes indican una condición de transición. Una respuesta con USD válido y sin GBP deja USD seleccionable y ofrece **Reintentar**. Un fallo completo vuelve a EUR. Durante una nueva consulta la ficha puede seguir mostrando los tipos que ya tenía hasta recibir el resultado. Cerrar la ficha termina este ciclo. La simulación guardada persiste en SQLite con independencia del estado de las divisas. [Ampliar los estados](diagramas/uml/estados-divisas.svg) · [Carga de tipos](../frontend/simulations/currency.js) · [Actualización del selector](../frontend/simulations/simulator.js)

## 5. Realización del modelo en JavaScript

### Clases de diseño y objeto de persistencia

![Clases de diseño. FieldError y HttpError heredan de Error. La API recibe el objeto de persistencia, que conserva una DatabaseSync y ejecuta sentencias StatementSync.](diagramas/uml/clases-diseno.svg)

Aquí los nombres corresponden a piezas del código en ejecución. `FieldError` y `HttpError` son clases de la aplicación que extienden `Error`. El triángulo hueco apunta a la superclase. `DatabaseSync` y `StatementSync` son clases de Node.js. El estereotipo `«estructura JS»` representa la forma del objeto devuelto por `openStore`. Sus métodos conservan acceso a una conexión y a las sentencias preparadas. `«módulo JS»` identifica el archivo que recibe ese objeto. En el módulo, `+` marca la función exportada y `−` la auxiliar interna.

Al guardar, la ruta llama a `store.write`. Dentro de la operación usa `getCustomer`, `pricingTiers` y `addSimulation`. La clase `FieldError` permite que una regla de dominio señale el campo incorrecto. `HttpError` permite que la ruta exprese, entre otros resultados, el conflicto de precio. La interfaz recibe el estado HTTP y un objeto JSON con campo y motivo. [Ampliar las clases de diseño](diagramas/uml/clases-diseno.svg) · [API](../backend/api.js) · [Objeto de persistencia](../backend/store.js) · [Errores en el navegador](arquitectura.md#cómo-llega-un-error-al-campo-del-formulario)

### Componentes e interfaces

![Componentes. La interfaz consume la API REST y las cotizaciones. El navegador y la API usan el dominio compartido. La API autoriza las ediciones de Control y guarda los datos con su auditoría.](diagramas/uml/componentes.svg)

Los círculos representan interfaces ofrecidas y las flechas discontinuas muestran dependencias de uso. La interfaz comercial consume dos contratos independientes. El JSON de clientes y simulaciones procede de la API local. En la ficha, las cotizaciones automáticas proceden del proveedor externo y las manuales se leen del catálogo. El cálculo de dominio se importa en el navegador y en Node.js. Por eso se puede probar con un consumo, un tipo y unos tramos fijados en la prueba. [Ampliar los componentes](diagramas/uml/componentes.svg) · [Contrato REST](api.md) · [Pruebas del dominio](../tests/domain.test.js)

### Despliegue local

![Despliegue. El navegador y los procesos de Vite y API se ejecutan en el equipo local. La API accede a SQLite y a la configuración protegida. El navegador consulta el proveedor por HTTPS.](diagramas/uml/despliegue-local.svg)

El nodo exterior representa un equipo físico. Dentro se distinguen los entornos de ejecución y los artefactos que alojan. En desarrollo, Vite sirve los módulos en el puerto 5173 y reenvía `/api/` a Node.js en el 3001. La API abre el archivo que indica `DB_PATH` y recupera el origen y la clave de auditoría del perfil del servicio. La API se conecta al servidor SMTP para el correo configurado y a VNifV2, con certificado, para las altas que necesitan identificación censal. La cotización cruza el límite del equipo mediante HTTPS desde el navegador. Las conexiones entre nodos indican canales de comunicación. [Ampliar el despliegue](diagramas/uml/despliegue-local.svg) · [Configuración del proxy](../vite.config.js) · [Arranque local](operacion-y-pruebas.md#arranque-local)

## 6. Trazabilidad con las pruebas

| Caso de uso       | Elemento del modelo                                           | Resultado que se comprueba                                                                                                                                            | Evidencia                                                                  |
| ----------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| CU-01 · Registrar | `EmpresaCliente`, `País`, `EsquemaFiscal` y actividad de alta | Alterar el control fiscal devuelve un error en `taxId`. La corrección crea la empresa con el identificador normalizado.                                               | [Validadores](../tests/domain.test.js) y [alta HTTP](../tests/api.test.js) |
| CU-02 · Buscar    | Identidad de `EmpresaCliente`                                 | El nombre parcial y el identificador fiscal completo recuperan la misma empresa. Abrir el resultado lleva a su ficha.                                                 | [Búsqueda en navegador](../tests/e2e/comercial.spec.js)                    |
| CU-03 · Comparar  | `Plan → Tarifa → Tramo`                                       | En la tarifa inicial, pasar de 10 a 11 usuarios cambia la base de 100 € a 108 €. De 50 a 51 pasa de 420 € a 425 €.                                                    | [Pruebas de límites](../tests/domain.test.js)                              |
| CU-04 · Convertir | Máquina de estados y componente de cotizaciones               | Se puede guardar en EUR durante el fallo y seleccionar USD cuando vuelve su cotización aunque aún falte GBP.                                                          | [Recuperación parcial](../tests/e2e/comercial.spec.js)                     |
| CU-05 · Guardar   | Secuencia y composición `Simulación → Desglose`               | La API confirma en una transacción el consumo, el desglose en EUR y la oferta en divisa cuando procede. Un fallo al insertar el impuesto revierte también el consumo. | [Integración con SQLite](../tests/api.test.js)                             |
| CU-06 · Recuperar | Asociación de historial y objetos `anterior` y `original`     | Reabrir la base recupera la oferta al cambio guardado incluso si su moneda se ha retirado del catálogo.                                                               | [Reapertura de la base](../tests/api.test.js)                              |
| CU-07 · Revisar   | `Tramo`, Control y revisión del registro                      | Dos ediciones que parten de la misma revisión conservan el primer cambio confirmado y devuelven un conflicto en la segunda.                                           | [Control de revisión](../tests/admin.test.js)                              |

## Fuentes editables

Las vistas generales están en `modelo.puml`. Los diagramas de colaboración y de guardado tienen fuente Mermaid. Para actualizarlos, abre el archivo `.mmd` con Mermaid 11.12 y exporta el SVG con el mismo nombre. En la copia para el repositorio, convierte las etiquetas HTML en texto SVG y conserva los estilos calculados como atributos de presentación para que el dibujo se lea también como imagen independiente. [Colaboración](diagramas/colaboracion.mmd) · [Guardado](diagramas/guardar-simulacion.mmd) La tabla de la sección 4 enlaza las fuentes de cada caso, incluida la secuencia de CU-05 en Mermaid. Cada bloque `@startuml` lleva el nombre de su SVG. Desde la raíz del proyecto, con Java y `plantuml.jar` 1.2025.4 disponible en el directorio de trabajo, este comando regenera las figuras PlantUML junto a sus fuentes. [Modelo general](diagramas/uml/modelo.puml) · [Estilo de las figuras](diagramas/uml/estilo.iuml) · [Secuencia Mermaid](diagramas/guardar-simulacion.mmd) · [Referencia de notación UML 2.5.1 de OMG](https://www.omg.org/spec/UML/2.5.1)

```sh
java -jar plantuml.jar -failfast2 -nometadata -charset UTF-8 -tsvg "docs/diagramas/uml/*.puml"
```
