# SaaS-O-Matic

Aplicación web para preparar presupuestos mensuales de suscripción. El equipo comercial puede registrar una empresa, buscarla por nombre o identificador fiscal, probar consumos y guardar el presupuesto elegido en su ficha. El historial conserva cada simulación en SQLite.

## Demo local

Ejecuta `npm run demo` después de `npm ci` y abre el [panel de Roams](http://localhost:5183/#/control) en un navegador normal. El servidor escucha en bucle local y usa `data/roams-demo.sqlite`. En una instalación nueva prepara los cuatro correos de la tabla de cuentas. En esta demo su contraseña inicial es el nombre anterior a la arroba, en minúsculas. Cada una tiene una sal propia. Los arranques posteriores conservan las contraseñas y los permisos vigentes. El acceso con esas claves iniciales está limitado a la demo en el equipo.

En un equipo compartido, otras cuentas de Windows también pueden abrir el panel local. Las contraseñas iniciales públicas permiten acceder a las cuentas de prueba de comercial, catálogo y auditoría. Administración maestra requiere además vincular una llave. El titular puede cambiarla en **Mi perfil → Cambiar contraseña**. El cambio surte efecto inmediatamente y revoca sus sesiones anteriores.

**Nota para la entrega al cliente.** Las cuatro claves de la demo son públicas. Antes de cargar datos reales, cambia la contraseña de cada cuenta que vayas a utilizar y bloquea las demás. Usa cuentas con buzones que controle su titular para recuperar el acceso por correo.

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

Abre el [dashboard local](http://localhost:5173). La API escucha en el puerto 3001 y Vite reenvía las peticiones del navegador bajo `/api`. Para detener los servicios, pulsa Ctrl+C en ambas terminales. Vuelve a iniciarlos desde la misma carpeta para recuperar los datos.

| Variable opcional | Servicio                       | Valor predeterminado       |
| ----------------- | ------------------------------ | -------------------------- |
| `HOST`            | Dirección de escucha de la API | `127.0.0.1`                |
| `PORT`            | Puerto de la API               | `3001`                     |
| `DB_PATH`         | Archivo SQLite                 | `data/saas-o-matic.sqlite` |
| `API_ORIGIN`      | Destino del proxy de Vite      | `http://127.0.0.1:3001`    |

Para probar la compilación con la misma cuenta y origen local, detén Vite y ejecuta `npm run build` y `npm run preview -- --port 5173`. La dirección y el puerto deben coincidir con el origen del panel configurado en la API.

## Panel de administración

La demo se abre en un navegador normal. Introduce el correo y la contraseña de tu cuenta. La API lee en SQLite el verificador scrypt correspondiente a ese correo. Cada cuenta tiene su propia sal aleatoria. La sesión dura 30 minutos y el navegador la conserva en memoria.

| Cuenta       | Correo de prueba  | Permisos                                                     |
| ------------ | ----------------- | ------------------------------------------------------------ |
| `alba.demo`  | `alba@roams.com`  | Administración de empresas y catálogo, consulta de auditoría |
| `bruno.demo` | `bruno@roams.com` | Consulta, alta y edición de empresas, simulaciones           |
| `carla.demo` | `carla@roams.com` | Mantenimiento de tarifas, planes, países y monedas           |
| `diego.demo` | `diego@roams.com` | Lectura y verificación de auditoría                          |

En una base nueva o al migrar una instalación anterior, el administrador establece una contraseña por cuenta desde el servidor con `npm run cuentas -- clave alba@roams.com`. La entrada se oculta en la terminal. También se puede usar el alias. Las contraseñas nuevas deben tener entre 16 y 256 caracteres e incluir mayúscula, minúscula, número y símbolo. Se admiten espacios y letras acentuadas. Las claves anteriores siguen sirviendo para entrar hasta que se cambien.

En **Mi perfil** puedes ver tu correo, tus roles y las operaciones que te permiten realizar. **Mi actividad** reúne tus acciones y permite buscarlas por acción o identificador. En **Cambiar contraseña**, introduce la actual y la nueva. Al guardarla tendrás que iniciar sesión de nuevo. [Abrir mi perfil en la demo](http://localhost:5183/#/perfil)

La demo conserva el historial completo en SQLite. Las medidas propuestas para vigilar su tamaño, recuperar copias y consultar años anteriores están en el [plan de crecimiento del historial de auditoría](ai-workspace/proceso-de-ingenieria.md#crecimiento-del-historial-de-auditoría).

En **Control → Cuentas y roles**, Administración maestra puede abrir **Crear cuenta**, introducir el correo y una contraseña inicial de entre 16 y 256 caracteres, marcar uno o varios roles y pulsar **Guardar cuenta**. Si recibe el rol de administración maestra, el operador debe autorizar también la vinculación de su llave. Para cambiar permisos, modifica las casillas de la cuenta y pulsa **Guardar roles**. El panel pide confirmar las escrituras con contraseña y, para administración maestra, con la llave de acceso, y la API comprueba los permisos, la revisión del registro y la confirmación de un solo uso. **Control → Auditoría** muestra quién hizo cada cambio. La cadena HMAC permite comprobar la integridad del historial. Las confirmaciones de contraseña se identifican como tales, y el verificador sigue comprobando las firmas históricas.

Para bloquear una cuenta usa `npm run cuentas -- bloquear ALIAS`. Para restablecerla, comprueba la identidad del titular, ejecuta `npm run cuentas -- recuperar ALIAS` y establece una contraseña nueva. La clave de integridad del registro se conserva en el perfil del servicio, protegida con DPAPI en Windows. El navegador solo necesita acceso al sitio.

- **Empresas.** Alta, edición y borrado. La confirmación del borrado indica cuántas simulaciones se eliminarán junto con la empresa.
- **Tarifas y planes.** Edita precios en euros por usuario, añade o quita tramos y asigna una tarifa a cada plan. El historial conserva los importes anteriores.
- **Países.** Configura el impuesto en porcentaje, la moneda principal y la validación del identificador fiscal.
- **Monedas.** Define los decimales y, si procede, el cambio manual en unidades por euro. El campo vacío activa el proveedor automático. EUR es la base de facturación.

Los registros del catálogo en uso deben reasignarse antes de eliminarlos. Cuando otro operador cambia un registro durante la edición, vuelve al listado y revisa sus datos vigentes antes de repetir el guardado.

## Segundo factor de administración

Cada cuenta con el rol **Administración maestra**, incluida la de la demo, usa contraseña y llave de acceso tanto para entrar como para confirmar escrituras en el panel. Puedes usar una llave de seguridad compatible o el desbloqueo del dispositivo que ofrezca el navegador. Los demás roles conservan su flujo de acceso.

1. En una terminal interactiva del servidor, ejecuta `npm run cuentas -- vincular-llave ALIAS` después de establecer la contraseña. Para practicar con la demo en PowerShell, usa una terminal aparte y selecciona primero `$env:DB_PATH = 'data/roams-demo.sqlite'`.
2. Entrega al titular identificado el código privado que muestra la terminal por un canal de confianza. Caduca en 15 minutos. En el panel, introduce correo y contraseña. Cuando aparezca **Código de vinculación**, pega el código y pulsa **Entrar**.
3. Sigue las indicaciones del dispositivo para registrar la llave y usarla por primera vez. En accesos posteriores basta con contraseña y llave. Si el dispositivo se pierde, el operador verifica la identidad del titular y ejecuta `npm run cuentas -- reponer-llave ALIAS`. Esto revoca inmediatamente la llave anterior y las sesiones de la cuenta.

## Recuperación de contraseña por correo

### Preparación de la entrega

En una instalación nueva, configura `ROAMS_ORIGIN` con la dirección HTTPS del panel **antes del primer arranque de la API**. El servicio guarda ese origen. En la terminal del servidor usa la misma identidad del sistema y la misma `DB_PATH` que la API. Para asociar un buzón real a la cuenta inicial, ejecuta `npm run cuentas -- asociar alba.demo CORREO` mientras la cuenta esté pendiente y después `npm run cuentas -- clave alba.demo`. Para una actualización, conserva una copia recuperable de SQLite y de la configuración protegida de las cuentas antes de arrancar la nueva versión. El cliente configura el remitente y las credenciales SMTP en su servicio.

### Uso y comprobación

Si una cuenta acumula cinco contraseñas incorrectas en menos de cinco minutos, sus sesiones dejan de dar acceso al panel. Utiliza el enlace de recuperación para elegir una contraseña distinta. Los roles sin administración maestra también pueden completar el cambio con la contraseña actual. En una cuenta administrativa sin buzón real, el operador puede restablecer la contraseña con el comando «clave». Los fallos cuentan por cuenta, incluso desde dispositivos diferentes o con un acceso correcto entre medias. Una vez alcanzado el límite, esperar cinco minutos o reiniciar la API conserva la obligación de cambio.

En **Acceso al equipo → ¿Has olvidado tu contraseña?**, introduce el correo de tu cuenta. El panel da la misma respuesta para todas las direcciones. Si la cuenta está activa y tiene un buzón real asociado, recibirás un enlace de un solo uso, válido durante 15 minutos. Ábrelo, escribe dos veces la contraseña nueva y vuelve a entrar. El cambio cierra las sesiones anteriores.

Para activar la entrega en la instalación del cliente, configura estas variables en el entorno del proceso de la API y reinícialo. Usa el remitente autorizado por el proveedor. Guarda el secreto SMTP en la configuración privada del servicio.

| Variable                                  | Valor                                                                                                  |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `ROAMS_SMTP_HOST`                         | Servidor del proveedor de correo                                                                       |
| `ROAMS_SMTP_PORT`                         | `587` con STARTTLS obligatorio, o `465` con TLS desde el inicio                                        |
| `ROAMS_MAIL_FROM`                         | Dirección remitente autorizada, por ejemplo `avisos@empresa.es`                                        |
| `ROAMS_SMTP_USER` y `ROAMS_SMTP_PASSWORD` | Credenciales del proveedor. Omite ambas únicamente si el servidor autoriza al servicio por otro medio. |

El enlace utiliza el origen guardado al inicializar las cuentas. En una instalación compartida configura el origen HTTPS que los usuarios pueden abrir. Un enlace con `localhost` abre la instalación del equipo donde se pulsa. Las cuatro direcciones de muestra de la tabla quedan excluidas de los envíos en sus cuentas de demo.

### Aceptación en la instalación del cliente

**Pendiente del dominio HTTPS, el remitente SMTP y un buzón de prueba del cliente.** El titular y el operador pueden cerrar la prueba siguiendo este recorrido.

1. Deja una sesión abierta con la cuenta de prueba. En otro navegador, introduce cinco contraseñas incorrectas en menos de cinco minutos y solicita el enlace para esa cuenta.
2. Comprueba la recepción en el buzón real. Desde otro dispositivo con acceso al panel, abre el mensaje dentro de los 15 minutos. Comprueba el dominio, el puerto HTTPS si procede y que aparece **Restablecer contraseña** en el panel previsto.
3. Elige una contraseña nueva. Sal y vuelve a entrar con ella. Verifica el correo y el rol en **Mi perfil**. Para una cuenta de administración, usa también su llave vinculada.
4. Comprueba que la contraseña anterior falla, que la sesión anterior pierde acceso al consultar el perfil y que el enlace usado rechaza un segundo cambio.

Registra la fecha, la revisión de Git instalada, el dominio y el resultado de cada paso. Conserva los enlaces completos, contraseñas y credenciales SMTP fuera del acta.

## Copia y restauración en otro equipo

Conserva fuera del equipo una copia cifrada reciente y custodia por separado la identidad privada que la abre. Los comandos requieren el código de la entrega y `npm ci`. Los nombres de carpeta de destino deben ser nuevos y su carpeta padre debe existir.

1. En el equipo de custodia, ejecuta `npm run copia -- identidad CUSTODIA`. Guarda `CUSTODIA/recuperacion.agekey` en un medio privado. Entrega al operador de copias únicamente el destinatario público `age1…` que imprime la consola.
2. En origen, usa la cuenta del servicio y la misma `DB_PATH` que la API. Ejecuta `npm run copia -- crear entrega.age DESTINATARIO_PUBLICO`. SQLite toma una instantánea coherente incluso con WAL activo. Tras el mensaje **Copia cifrada**, guarda el archivo fuera del equipo y anota su fecha, el número de eventos y su SHA-256 en un registro independiente. En PowerShell puedes obtener la huella con `Get-FileHash entrega.age -Algorithm SHA256`.
3. En destino, comprueba la huella de la copia elegida. Antes de arrancar la API, ejecuta bajo su cuenta de servicio `npm run copia -- restaurar entrega.age DATOS_NUEVOS RUTA/recuperacion.agekey`. La restauración comprueba SQLite y toda la cadena HMAC, instala la clave bajo el perfil de destino y muestra la ruta de la base. En Windows vuelve a proteger la clave con DPAPI.
4. Configura `DB_PATH` con esa ruta. Ejecuta `npm run cuentas -- verificar`, compara el recuento y arranca la API. Abre la ficha de control y coteja el consumo y los importes de un presupuesto anterior. Para que las llaves y los enlaces sigan funcionando, sirve el mismo origen del panel y configura el SMTP en el entorno privado de destino.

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

Para repetir la prueba de entrega, parte de una carpeta vacía, clona el repositorio de entrega con `git clone --no-local RUTA_DEL_REPOSITORIO .` y selecciona la revisión con `git checkout --detach COMMIT`. Ejecuta `npm ci`, instala Chromium y pasa `npm run check`. Sigue **Arranque local** con una base nueva, establece la contraseña de la primera cuenta y completa **Segundo factor de administración**. Sal del panel y vuelve a entrar con la misma llave. [Resultado del ensayo de entrega](docs/auditoria-seguridad.md#ensayo-de-entrega-y-recuperación)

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
