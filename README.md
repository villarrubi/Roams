# SaaS-O-Matic

Aplicación web para preparar presupuestos mensuales de suscripción. El equipo comercial puede registrar una empresa, buscarla por nombre o identificador fiscal, probar consumos y guardar el presupuesto elegido en su ficha. El historial conserva cada simulación en SQLite.

## Arranque local

Necesitas Git, Node.js 24.15 o posterior de la rama 24 y npm. Node incluye SQLite. Desde una terminal:

```sh
git clone https://github.com/villarrubi/Roams.git
cd Roams
npm ci
npm run dev:api
```

Al arrancar, la API crea `data/saas-o-matic.sqlite` con el catálogo inicial o migra la base anterior de dos tablas. Las modificaciones posteriores de la parametría persisten al reiniciar. En una segunda terminal, desde la misma carpeta:

```sh
npm run dev:web
```

Abre el [dashboard local](http://127.0.0.1:5173). La API escucha en el puerto 3001 y Vite reenvía las peticiones del navegador bajo `/api`. Para detener los servicios, pulsa Ctrl+C en ambas terminales. Vuelve a iniciarlos desde la misma carpeta para recuperar los datos.

| Variable opcional | Servicio                       | Valor predeterminado       |
| ----------------- | ------------------------------ | -------------------------- |
| `HOST`            | Dirección de escucha de la API | `127.0.0.1`                |
| `PORT`            | Puerto de la API               | `3001`                     |
| `DB_PATH`         | Archivo SQLite                 | `data/saas-o-matic.sqlite` |
| `API_ORIGIN`      | Destino del proxy de Vite      | `http://127.0.0.1:3001`    |

Para probar la compilación, mantén la API en marcha, ejecuta `npm run build` y luego `npm run preview`. La vista previa se abre en el [puerto 4173](http://127.0.0.1:4173).

## Primer presupuesto

1. Pulsa **Nueva empresa**. Para reproducir el ejemplo, usa «Taller Boreal», país Francia, SIREN `422 260 208`, correo `ventas@example.test` y plan Esencial. El alta abre la ficha.
2. Introduce **15 usuarios**, 2,5 GB de almacenamiento y 250 llamadas. Los diez primeros usuarios cuestan 10 € cada uno, los cinco siguientes cuestan 8 €. Verás **140 € de base, 28 € de impuesto y 168 € de total**. A partir del usuario 51 se aplican 5 € por usuario adicional.
3. Cambia la divisa a USD o GBP para consultar el equivalente. Con una cotización de prueba de 1,10 USD/EUR, el total es **184,80 USD**. La aplicación usa las cotizaciones que proporciona ExchangeRate-API. Si falla la consulta, indica qué divisas están afectadas y permite reintentar o guardar en EUR.
4. Pulsa **Guardar simulación** una vez. Vuelve al directorio y busca «Boreal» o `422260208`. Al reabrir la ficha encontrarás el consumo, la fecha y el presupuesto elegidos. Puedes repetir la consulta tras reiniciar ambos servicios.

El ejemplo utiliza el catálogo inicial de SQLite. Esencial y Profesional comparten la misma tarifa por usuarios, y los países configurados inicialmente son España y Francia. Cada plan referencia una tarifa y cada país identifica su moneda principal, su impuesto y el esquema de validación fiscal. Puedes dar de alta estos datos con SQL y editar un valor con `npm run parametro`, que comprueba si otro operador lo ha cambiado. [Modelo en tercera forma normal](docs/base-de-datos.md) · [Guía de parametría con ejemplos](docs/parametria.md)

## API y estructura

| Ruta de la API        | Resultado                                                                                                                     |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `GET /catalog`        | Devuelve monedas, países, planes y tarifas con sus tramos vigentes (`200`).                                                   |
| `POST /customers`     | Valida razón social, identificador fiscal, correo, país y plan. Devuelve el cliente creado (`201`).                           |
| `GET /customers?q=…`  | Busca por nombre parcial o por identificador fiscal exacto normalizado (`200`). Con la búsqueda vacía devuelve el directorio. |
| `GET /customers/{id}` | Devuelve la ficha, el tipo impositivo, los tramos vigentes del plan y el historial en orden descendente (`200`).              |
| `POST /simulations`   | Calcula los importes desde el consumo y guarda el desglose en céntimos de euro (`201`).                                       |

- `backend/` contiene las rutas HTTP, la validación de peticiones y el acceso a SQLite. Un error de validación devuelve el campo y el motivo. El identificador de petición aparece en la cabecera `X-Request-Id` y en el registro de la operación.
- `backend/sql/` contiene el esquema y los datos de instalación. La parametría vigente se consulta en SQLite.
- `shared/` contiene el algoritmo de facturación que utilizan la API y el navegador, además de la validación fiscal.
- `frontend/` agrupa el directorio, el alta y la ficha en `customers/`, y el simulador, el historial y las divisas en `simulations/`.
- `tests/` verifica el dominio y los contratos HTTP contra SQLite. `tests/e2e/` recorre la aplicación compilada con Chromium en tamaños de móvil y escritorio.

## Verificación

```sh
npx playwright install chromium
npm run check
```

En Linux, `npx playwright install --with-deps chromium` instala también las bibliotecas del navegador. La comprobación completa ejecuta Prettier, Biome, las pruebas de dominio e integración, la compilación y los recorridos de navegador. Estos usan una base aislada y cotizaciones controladas. GitHub Actions ejecuta el mismo comando.

Para aplicar el formato usa `npm run format`. Para ejecutar solo las pruebas de dominio y API usa `npm test`.

## Documentación del proyecto

- [Memoria de Ingeniería del Software con diagramas UML de clases, comportamiento y despliegue](docs/modelo-uml.md)
- [Guía funcional y técnica del sistema](docs/README.md)
- [Mejoras que propuse al revisar la primera versión y cómo se comprobaron](ai-workspace/proceso-de-ingenieria.md#decisiones-sobre-datos-y-despliegue)
- [Enunciado y criterios de evaluación](Instrucciones.txt)
- [Especificación y casos de aceptación](ai-workspace/SPECS.md)
- [Ruta de trabajo](ROADMAP.md)
- [Convenciones de desarrollo](AGENTS.md)
- [Registro de decisiones, trabajo con IA y comprobaciones](ai-workspace/proceso-de-ingenieria.md)
