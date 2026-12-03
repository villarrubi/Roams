# Convenciones de desarrollo de SaaS-O-Matic

Estas convenciones se aplican al código de la aplicación y a sus pruebas. Consulta las reglas de negocio y los criterios de aceptación en la [especificación](ai-workspace/SPECS.md). Documenta las decisiones de arquitectura y sus motivos en el [registro de ingeniería](ai-workspace/proceso-de-ingenieria.md).

## Estilo de código

- Escribe los comentarios en español. Añádelos solo cuando expliquen una decisión técnica, una restricción o un comportamiento difícil de deducir al leer el código. Si un nombre más preciso aclara la intención, cambia el nombre. Revisa los comentarios al modificar la lógica que describen.
- Las variables y funciones pueden tener nombres en inglés. Usa el mismo término para el mismo concepto y expresa la unidad cuando afecte a la interpretación del valor. En el contrato de la API, por ejemplo, `baseCents` se expresa en céntimos y `storageGb` en GB.
- Escribe funciones con una responsabilidad reconocible. Si un cálculo tiene varios pasos, dale nombre a los resultados intermedios que ayuden a inspeccionarlo en el depurador. En facturación debe ser posible seguir la base, el impuesto y el total para un consumo concreto.
- Entrega el código formateado con el formateador del proyecto. Al elegir las tecnologías, versiona la configuración del formateador y del linter de cada lenguaje y añade aquí los comandos comprobados para aplicar el formato y verificarlo.

## Organización del código

- En el backend, valida la forma de la petición en la capa HTTP y delega las reglas fiscales y de precios al dominio. Mantén las consultas y escrituras de SQLite en el código de persistencia. El cálculo de una simulación debe poder ejecutarse en una prueba pasando solo el consumo y el tipo impositivo.
- En el frontend, agrupa el código por funcionalidad, como el alta, la búsqueda o el simulador. Reutiliza el cálculo del dominio cuando ambas aplicaciones puedan compartirlo. Si usan lenguajes distintos, verifica ambas implementaciones con los mismos casos de la especificación.

## Calidad y diagnóstico

- Para errores de validación, devuelve el campo y el motivo que permita corregirlo. Para diagnosticar un fallo de la API, registra la operación y el identificador de petición. Excluye del registro los identificadores fiscales, los correos y los cuerpos completos de las peticiones.
- Acompaña cada cambio de tarifas, impuestos o validación fiscal con una prueba de entradas y resultado esperado. Si cambia un límite de tramo, comprueba los valores a ambos lados. Si cambia el guardado, verifica el resultado recuperándolo desde SQLite.
- Antes de dar un cambio por terminado, revisa el diff y ejecuta la comprobación de formato, el linter y las pruebas pertinentes. Usa los mismos comandos en local y en integración continua. Indica qué se verificó y qué queda pendiente.

## Comandos del proyecto

Con Node.js 24.15 o posterior de la rama 24, ejecuta `npm ci`. Prettier aplica el formato con `npm run format` y lo verifica con `npm run format:check`. Biome comprueba el código con `npm run lint`. Las configuraciones están en `.prettierrc.json` y `biome.json`.

Ejecuta `npm test` para el dominio y la integración HTTP con SQLite. Para la comprobación completa, instala Chromium con `npx playwright install chromium` y ejecuta `npm run check`. El mismo comando comprueba formato, lint, pruebas, compilación web y recorrido de navegador en integración continua.
