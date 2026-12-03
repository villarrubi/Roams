# SaaS-O-Matic · Especificación funcional y técnica

El equipo comercial necesita preparar un presupuesto mensual de suscripción durante una conversación con un cliente corporativo. Debe poder registrar la empresa, encontrarla después, variar su consumo, consultar el precio en la divisa elegida y guardar la simulación en su historial.

Esta especificación recoge los requisitos del [enunciado](../Instrucciones.txt). La sección 7 fija los supuestos comerciales de la primera versión y distingue las preguntas enviadas al equipo. El [registro de ingeniería](proceso-de-ingenieria.md) recoge los motivos y las comprobaciones.

## 1. Recorrido del comercial

1. **Registrar la empresa.** El sistema recoge razón social, identificador fiscal, correo de contacto, país y plan elegido. La API valida los campos y devuelve un identificador de cliente que se usará en las simulaciones.
2. **Buscar y abrir una ficha.** Desde el dashboard, el comercial busca por nombre de empresa o identificador fiscal. Al seleccionar un resultado ve, en tarjetas adaptables a móvil y escritorio, los datos del cliente y sus simulaciones guardadas. Se distinguen los estados de carga, error, búsqueda sin resultados e historial vacío.
3. **Preparar el presupuesto.** En la ficha se ajustan usuarios activos, almacenamiento contratado y llamadas estimadas a la API. Al mover el control de usuarios se actualizan la base mensual, el impuesto y el total en la divisa seleccionada. El comercial puede probar varios escenarios antes de elegir uno.
4. **Guardar y recuperar.** La acción de guardar envía el consumo a la API. Tras la confirmación, el historial muestra la simulación con su fecha, consumo y resultado. Al volver a abrir la ficha se recuperan los valores guardados.

## 2. Cálculo de la factura mensual

La unidad de cálculo es el euro. Cada usuario se factura al precio de la franja que ocupa. El plan, el almacenamiento y las llamadas se registran como contexto del presupuesto. El enunciado solo asigna un precio al número de usuarios.

| Usuarios que entran en la franja | Precio mensual por cada uno |
| -------------------------------- | --------------------------: |
| Del 1.º al 10.º                  |                        10 € |
| Del 11.º al 50.º                 |                         8 € |
| Del 51.º en adelante             |                         5 € |

Para un entero `u ≥ 0`, la base mensual en euros es `10 × min(u, 10) + 8 × min(max(u − 10, 0), 40) + 5 × max(u − 50, 0)`. El impuesto se aplica una vez sobre la base completa según el país del cliente. El total es la suma de la base y el impuesto.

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

La API intercambia JSON. Los dos `POST` vienen fijados por el enunciado. Los dos `GET` propuestos dan soporte al buscador y a la ficha.

| Operación             | Petición                                                                            | Respuesta de éxito                                                                                                              |
| --------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `POST /customers`     | `companyName`, `taxId`, `email`, `country`, `plan`                                  | `201` con `id` y los datos del cliente                                                                                          |
| `GET /customers?q=…`  | Texto de búsqueda, parcial por nombre o exacto por identificador fiscal normalizado | `200` con una lista de clientes. Una búsqueda sin coincidencias devuelve `[]`                                                   |
| `GET /customers/{id}` | Identificador del cliente                                                           | `200` con los datos del cliente, el `taxRate` vigente para la vista previa y `simulations`, de la más reciente a la más antigua |
| `POST /simulations`   | `customerId`, `activeUsers`, `storageGb`, `apiCalls`                                | `201` con el consumo, `id`, `createdAt`, `taxRate`, `baseCents`, `taxCents` y `totalCents` en EUR                               |

**Validación del alta.** Los cinco campos son obligatorios. La empresa debe tener un nombre con contenido, el correo debe tener un formato válido y el país y el plan deben pertenecer a los catálogos admitidos. Para España, la API normaliza el identificador, reconoce su formato y verifica el carácter de control con el algoritmo oficial que corresponda al DNI o al tipo de NIF, incluido el de entidad (CIF en el enunciado). Un identificador con longitud y formato correctos debe rechazarse si falla el control. Para otros países se exige el identificador y se aplican las reglas que se definan para ese país.

**Validación de consumo.** El cliente debe existir. Los usuarios y las llamadas son enteros mayores o iguales a cero. El almacenamiento es una cantidad numérica mayor o igual a cero, expresada en GB en el contrato propuesto. La API obtiene el país del cliente, resuelve el impuesto y calcula los importes antes de guardar. El campo `taxRate` expresa el tipo como fracción decimal (`0.20` equivale al 20 %). La previsualización y el guardado deben dar el mismo presupuesto para las mismas entradas y el mismo tipo impositivo.

**Errores propuestos.** Se devuelve `400` si el JSON es ilegible, `422` para campos inválidos o un país sin impuesto configurado y `404` para un cliente inexistente. Los errores de validación identifican el campo y el motivo para que el comercial pueda corregirlo. Una petición rechazada deja la base de datos en su estado anterior.

## 4. Persistencia y responsabilidades

SQLite conserva una relación de uno a muchos entre cliente y simulaciones.

| Tabla propuesta | Datos y restricciones                                                                                                                                                                                                          |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `customers`     | Clave primaria, razón social, identificador fiscal normalizado, correo, país y plan. Todos los datos de alta son obligatorios.                                                                                                 |
| `simulations`   | Clave primaria, clave foránea obligatoria a `customers`, fecha de creación, usuarios activos, almacenamiento en GB, llamadas estimadas, tipo impositivo aplicado y tres importes en céntimos de euro (base, impuesto y total). |

El backend separa la validación fiscal, el cálculo de precios y el acceso a SQLite. El cálculo recibe el consumo y el tipo impositivo y se puede probar con ejemplos sin arrancar el servidor. Cada guardado inserta en una sola operación el consumo y el resultado calculado por la API. El historial lee esos importes aunque después cambien las tarifas o los impuestos.

El frontend gestiona el formulario, el buscador y el formato de moneda. Si la tecnología elegida permite compartir la función de cálculo, se reutiliza para la vista previa. Si se implementa en dos lenguajes, ambos cálculos deben superar los mismos casos de prueba de la sección 2.

## 5. Divisas y disponibilidad del servicio de cambio

La interfaz consulta una API pública con base EUR y ofrece al menos EUR, USD y GBP. Una cotización expresa unidades de la moneda destino por euro. Por ejemplo, con un total de 168 € y un cambio de prueba de 1,10 USD/EUR, la pantalla muestra 184,80 USD. La proyección y el historial usan la cotización cargada para la visualización. Cambiar de divisa conserva los importes originales en SQLite.

Mientras se cargan los tipos se puede consultar el presupuesto en EUR. Si el proveedor falla o falta una cotización, la interfaz indica qué conversión está indisponible, permite reintentar y mantiene operativos el cálculo y el guardado en EUR.

## 6. Criterios de aceptación

| Prueba                                                                                                                                     | Resultado observable                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dar de alta un cliente español con un DNI válido y otro con un NIF de entidad válido. Repetir cada alta alterando solo su control.         | Las dos altas válidas devuelven `201`. Los controles incorrectos devuelven `422` en `taxId` y no crean clientes.                                                        |
| Recorrer con el simulador las cantidades de la sección 2 y guardar el caso de 15 usuarios con el impuesto de prueba.                       | Las bases coinciden con la tabla. Vista previa, respuesta de la API e historial muestran un total equivalente a 168 € en ese caso.                                      |
| Enviar usuarios negativos o fraccionarios, omitir un campo de consumo o simular para un cliente inexistente.                               | La API devuelve el error previsto en la sección 3 y el número de simulaciones guardadas permanece igual.                                                                |
| Buscar la misma empresa por parte del nombre y por identificador fiscal. Abrir la ficha, variar el consumo varias veces y guardar una vez. | Ambas búsquedas encuentran la empresa. Aparece una sola simulación nueva asociada a ese cliente. Tras reiniciar la aplicación, la ficha recupera su consumo y su total. |
| Cambiar de EUR a USD con la cotización de prueba. Repetir con el proveedor fuera de servicio.                                              | Se muestra el importe de la sección 5. Cuando falla la consulta se informa del error y se puede seguir trabajando en EUR.                                               |
| Abrir el dashboard y una ficha en móvil y escritorio. Probar una búsqueda sin coincidencias y un cliente sin historial.                    | Los controles siguen siendo utilizables, las tarjetas se adaptan y cada estado vacío muestra su propio mensaje.                                                         |

## 7. Decisiones de la primera versión

- **Alcance comercial.** Aplicación web para comparar presupuestos manualmente. El alta ofrece los planes Esencial y Profesional. Con 15 usuarios, ambos planes producen 140 € de base para cualquier cantidad válida de GB y llamadas.
- **Países.** Para el presupuesto se aplica el tipo general del catálogo: España (`ES`, 21 %) o Francia metropolitana (`FR`, 20 %). Es un modelo comercial por país. El tratamiento de exenciones y de operaciones intracomunitarias queda fuera del cálculo. Con un usuario, el total es 12,10 € en España y 12,00 € en Francia. Un país fuera del catálogo produce `422` sobre `country`. [Agencia Tributaria](https://sede.agenciatributaria.gob.es/Sede/iva/calculo-iva-repercutido-clientes/tipos-impositivos-iva.html) · [Douane française](https://www.douane.gouv.fr/fiche/les-taux-de-tva)
- **Identificación fiscal.** Se normalizan mayúsculas, espacios, puntos y guiones. En España se admite el prefijo ES. Se comprueba el carácter de control por tipo. En Francia se acepta el SIREN, compuesto por nueve cifras con control Luhn. La validación es algorítmica. [Ministerio del Interior](https://www.interior.gob.es/opencms/es/servicios-al-ciudadano/tramites-y-gestiones/dni/calculo-del-digito-de-control-del-nif-nie/) · [Nota técnica de la AEAT](https://caib.es/sites/civitasmanualsisuport/f/41519) · [INSEE](https://xml.insee.fr/schema/2004/siret.html)

| País y formato                     | Entrada aceptada | Control alterado, error en `taxId` |
| ---------------------------------- | ---------------- | ---------------------------------- |
| ES, DNI                            | `12345678Z`      | `12345678A`                        |
| ES, NIE                            | `X1234567L`      | `X1234567A`                        |
| ES, NIF personal de serie K/L/M    | `K1234567L`      | `K1234567A`                        |
| ES, entidad con control numérico   | `B12345674`      | `B12345675`                        |
| ES, entidad con control alfabético | `P2807900B`      | `P2807900C`                        |
| FR, SIREN                          | `422 260 208`    | `422 260 209`                      |

- **Redondeo.** El impuesto sobre la base completa se redondea una vez al céntimo más cercano. Un empate se redondea hacia arriba. Con un usuario y un tipo de prueba de `0.0105`, el impuesto es 10,5 céntimos y se guardan 11 céntimos, con un total de 1.011 céntimos. Para visualizar divisas se multiplica cada importe en EUR por la cotización y se redondea de la misma forma. Un céntimo a un cambio de 1,50 se muestra como dos céntimos de la moneda destino.
- **Divisas.** Se usa la última cotización disponible de ExchangeRate-API con base EUR en el simulador y el historial. Con 168 € y 1,10 USD/EUR se muestran 184,80 USD. La ficha conserva los importes originales en EUR. [Documentación del proveedor](https://www.exchangerate-api.com/docs/free)
- **Implementación.** El navegador y Node.js 24 importan los mismos módulos de `shared/`. Vite sirve y compila el frontend, y la API usa HTTP y SQLite de Node. Los dos servicios se comunican mediante el proxy local `/api`. Las tablas, unidades y rutas siguen las secciones 3 y 4. La respuesta de error contiene `errors`, una lista de objetos con `field` y `message`. Por ejemplo, enviar `activeUsers: -1` al guardar devuelve `422` con `field: "activeUsers"`.

El orden de implementación previsto es validar el dominio con pruebas unitarias, comprobar el contrato de la API contra una SQLite creada desde cero y conectar el recorrido comercial de extremo a extremo. La entrega del reto incluye el código en un repositorio público de GitHub, un README que permita arrancar ambos servicios en local y el registro en `ai-workspace/` de las decisiones, interacciones con la IA y comprobaciones realizadas durante el desarrollo.

### Preguntas para el equipo de Roams

Preguntas originales de la especificación. A 3 de diciembre de 2026 la implementación adopta los supuestos anteriores a falta de una respuesta comercial.

1. **Plataforma.** ¿Tenéis preferencia por una aplicación web que se abra en el navegador o por una aplicación de escritorio?
2. **Planes y precio.** ¿Qué planes deben estar disponibles? ¿El precio depende solo del número de usuarios o también del plan, el almacenamiento y las llamadas a la API?
3. **Países y fiscalidad.** ¿Qué países y tipos impositivos debe contemplar el simulador? Fuera de España, ¿qué validación esperáis para el identificador fiscal?
4. **Historial en divisas.** Al consultar un presupuesto guardado en otra divisa, ¿debe mostrarse el importe original con el cambio del día en que se guardó o recalcularse con el cambio actual?
5. **Optimización.** Cuando habláis de «optimizar» la suscripción, ¿basta con que el comercial pruebe distintos consumos y compare costes o esperáis que la herramienta recomiende un plan automáticamente?
