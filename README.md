# SaaS-O-Matic

SaaS-O-Matic permitirá al equipo comercial preparar un presupuesto mensual de suscripción durante una conversación con un cliente corporativo. Desde la ficha de la empresa, el comercial podrá probar distintos consumos, explicar el desglose en la divisa del cliente y guardar el escenario acordado para la siguiente conversación.

El proyecto está en fase de especificación. Este README describe el resultado previsto. La [ruta de trabajo](ROADMAP.md) recoge los pasos para implementarlo y comprobarlo.

## Cómo se preparará un presupuesto

1. **Dar de alta la empresa.** El comercial introducirá razón social, identificador fiscal, correo de contacto, país y plan. Para España, la API normalizará el identificador y verificará el carácter de control del DNI o NIF, incluido el NIF de entidad. Si un campo falla, el formulario indicará cuál debe corregirse.
2. **Abrir la ficha.** El buscador admitirá parte del nombre de la empresa o su identificador fiscal completo. La ficha mostrará los datos del cliente y su historial en tarjetas adaptadas a móvil y escritorio, empezando por la simulación más reciente.
3. **Probar el consumo.** El comercial ajustará usuarios activos, almacenamiento en GB y llamadas estimadas a la API. Al mover el control de usuarios verá al instante la base mensual, el impuesto del país y el total. El plan, el almacenamiento y las llamadas quedarán registrados como contexto del presupuesto.
4. **Elegir la divisa y guardar.** Se podrá consultar la proyección en EUR, USD o GBP. Al pulsar guardar, la API calculará el presupuesto y lo asociará al cliente. Al volver a la ficha se podrán recuperar la fecha, el consumo y los importes de ese escenario.

## Cómo se calculará el precio

Cada usuario se cobrará al precio de la franja que ocupa. El impuesto del país del cliente se aplicará una vez sobre la suma de las franjas.

| Posición del usuario | Precio mensual por usuario |
| --- | ---: |
| Del 1.º al 10.º | 10 € |
| Del 11.º al 50.º | 8 € |
| Del 51.º en adelante | 5 € |

Con **15 usuarios**, los diez primeros sumarán 100 € y los cinco siguientes, 40 €. La base será **140 €**. Con un impuesto de prueba del 20 %, el desglose mostrará 28 € de impuesto y **168 € de total**. A un cambio de prueba de 1,10 USD por euro, el mismo total se verá como **184,80 USD**.

La proyección y el historial usarán la cotización cargada de una API pública con base EUR. SQLite conservará los importes originales en céntimos de euro y el impuesto aplicado en el momento del guardado. Si falta una cotización o falla el proveedor, la interfaz identificará la divisa afectada y permitirá reintentar. El comercial podrá seguir calculando y guardando en EUR.

## Arquitectura y contrato previsto

El frontend se ocupará del formulario, el buscador, la vista previa y la presentación en divisas. La API REST validará las entradas, resolverá el impuesto a partir del país del cliente y calculará los importes definitivos. En SQLite, cada fila de `simulations` pertenecerá a un cliente de `customers` y conservará el consumo y el resultado en una misma operación.

| Operación | Resultado esperado |
| --- | --- |
| `POST /customers` | Validar los cinco campos de alta y devolver el cliente con su identificador (`201`). |
| `GET /customers?q=…` | Devolver las coincidencias por nombre o identificador fiscal, o una lista vacía (`200`). |
| `GET /customers/{id}` | Recuperar los datos del cliente, su tipo impositivo vigente y las simulaciones guardadas (`200`). |
| `POST /simulations` | Validar el consumo y devolver la simulación guardada con su fecha, tipo aplicado, base, impuesto y total en EUR (`201`). |

El enunciado exige las dos operaciones de escritura. Las consultas de búsqueda y detalle forman parte del diseño propuesto. Los campos JSON, los errores y los casos límite se detallan en la [especificación funcional y técnica](ai-workspace/SPECS.md).

## Arranque local de la entrega final

La elección de tecnologías y comandos sigue abierta. La versión de entrega documentará y verificará esta secuencia desde un clon limpio del repositorio.

1. Instalar las versiones indicadas del entorno y las dependencias del backend y del frontend.
2. Aplicar la configuración local documentada e inicializar el archivo SQLite con las tablas de clientes y simulaciones.
3. Arrancar la API y el frontend con los comandos del proyecto y abrir la dirección local del dashboard.
4. Registrar una empresa, guardar un presupuesto y reiniciar la aplicación. Buscar de nuevo la empresa y comprobar que el historial conserva el consumo y el total.

## Documentación del proyecto

- [Enunciado y criterios de evaluación](Instrucciones.txt)
- [Especificación, ejemplos de cálculo y criterios de aceptación](ai-workspace/SPECS.md)
- [Roadmap de implementación y entrega](ROADMAP.md)
- [Convenciones de estilo, organización del código y calidad](AGENTS.md)
- [Registro de decisiones y trabajo con IA](ai-workspace/proceso-de-ingenieria.md)
