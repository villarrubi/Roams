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

Se acordó reunir en una guía de raíz las convenciones que usarán colaboradores y agentes al escribir y revisar código. La guía recoge el criterio del equipo sobre comentarios técnicos en español, nombres, depuración, formato y comprobaciones de calidad. La elección del formateador y del linter dependerá de los lenguajes elegidos. [Convenciones de desarrollo](../AGENTS.md)

El cálculo de precios quedará aislado de HTTP y de SQLite para poder reproducir un presupuesto con sus entradas y comprobar cada importe sin arrancar servicios. En el frontend se agrupará el código por funcionalidad para poder localizar en un mismo lugar los cambios del alta, del buscador o del simulador.
