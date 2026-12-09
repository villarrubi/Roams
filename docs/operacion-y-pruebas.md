# Instalación, operación y pruebas

Esta guía está dirigida a quien administra el servicio. Para utilizar un panel ya instalado basta con abrir su dirección e iniciar sesión. [Cuentas y acceso](cuentas-y-acceso.md)

## Arranque local

Desde la carpeta del proyecto, con Node.js 24.15 o posterior de la rama 24, ejecuta `npm ci`. Node incluye SQLite. Para arrancar la instalación local con cuentas personales, sigue estos pasos.

1. En una terminal, ejecuta `npm run dev:api`. La API crea o abre `data/saas-o-matic.sqlite`, aplica las migraciones e inicializa las cuentas en una instalación nueva.
2. En una segunda terminal, desde la misma carpeta, ejecuta `npm run dev:web`.
3. En otra terminal, ejecuta `npm run cuentas -- clave bruno.demo` y escribe dos veces la contraseña cuando te la pida. En el [panel local](http://localhost:5173), entra con `bruno@roams.com` y la contraseña que acabas de establecer. Verás el directorio y **Nueva empresa**.

Para detener la aplicación, pulsa **Ctrl+C** en las terminales de la web y de la API. Al volver a arrancar con el mismo archivo se conservan las empresas, el catálogo y las simulaciones. Para probar la versión compilada, deja la API en marcha, detén Vite y ejecuta `npm run build` seguido de `npm run preview -- --port 5173`. Abre el mismo origen registrado para el panel.

| Configuración  | Función                                                          | Predeterminado del arranque local |
| -------------- | ---------------------------------------------------------------- | --------------------------------- |
| `HOST`, `PORT` | Dirección de escucha y puerto de la API                          | `127.0.0.1`, `3001`               |
| `DB_PATH`      | Archivo que abren la API y las herramientas del operador         | `data/saas-o-matic.sqlite`        |
| `API_ORIGIN`   | Destino del proxy de Vite para `/api/`                           | `http://127.0.0.1:3001`           |
| `ROAMS_ORIGIN` | Origen exacto del panel que se guarda al inicializar las cuentas | `http://localhost:5173`           |

La [demo](../README.md#demo-local) utiliza una base distinta, `data/roams-demo.sqlite`, y fija los puertos 5183 para el panel y 3011 para la API. Si practicas los comandos de cuentas o copias con esa demo, indica su archivo en la terminal del operador. En PowerShell, usa `$env:DB_PATH = 'data/roams-demo.sqlite'`.

## Preparar la instalación del equipo

1. **Prepara el destino.** Selecciona la cuenta del sistema que ejecutará la API, una carpeta de datos de acceso restringido y la dirección HTTPS del panel. Si actualizas una instalación existente, conserva primero una copia recuperable de sus datos y de la configuración protegida. [Copia y restauración](#copia-y-restauración-en-otro-equipo)
2. **Configura el servicio antes del primer arranque.** Establece `DB_PATH` y `ROAMS_ORIGIN` en el entorno de la API. La dirección del panel debe ser su origen exacto, con esquema y puerto cuando corresponda, sin ruta ni barra final. El servicio guarda este valor junto con la clave de auditoría en el perfil de su cuenta. Cambiar solo la variable en un arranque posterior conserva el origen registrado.
3. **Sirve el panel en ese origen.** Ejecuta `npm ci` y `npm run build` en la carpeta de la entrega. Configura el servidor HTTPS de tu organización para servir el contenido de `dist/` y reenviar `/api/` a la API retirando el prefijo `/api`. Conserva las cabeceras de seguridad del panel y de las respuestas de la API. Arranca `npm run dev:api` con la identidad y las variables configuradas. [Configuración de referencia del panel y proxy](../vite.config.js)
4. **Activa la primera cuenta maestra.** Desde una terminal interactiva del servidor, bajo la misma identidad y con la misma `DB_PATH`, ejecuta `npm run cuentas -- asociar alba.demo CORREO` mientras la cuenta esté pendiente. Sustituye `CORREO` por el buzón real del titular. Ejecuta `npm run cuentas -- clave alba.demo` y después `npm run cuentas -- vincular-llave alba.demo`. Entrega el código privado al titular identificado por un canal de confianza. [Registrar la llave en el navegador](cuentas-y-acceso.md#segundo-factor-de-administración)
5. **Comprueba el primer acceso.** Pide al titular que abra el panel en el dominio configurado, registre la llave, salga y vuelva a entrar. Comprueba en **Mi perfil** el titular y su rol. Desde **Control → Cuentas y roles** puede crear cuentas personales. Si vas a activar otras cuentas iniciales, asocia el buzón de cada titular antes de establecer su contraseña. Usa para los datos reales la base que inicializaste con el dominio HTTPS de tu organización. La base de la demo conserva su origen local.

La configuración protegida contiene el origen y la clave de integridad del historial. Se guarda en el perfil de la cuenta del servicio y se localiza por la ruta absoluta de la base. En Windows se protege con DPAPI. Para cambiar de equipo, sigue el procedimiento de copia y restauración.

El dominio, el certificado y el servicio SMTP corresponden a la instalación de destino. La recepción y el canje del correo en ese dominio tienen una prueba de aceptación específica. [Comprobar el correo en destino](#aceptación-en-la-instalación-del-cliente)

## Arrancar y comprobar la conexión

| Qué comprobar                                                        | Resultado esperado y acción si falla                                                                                                                                                                                                            |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Abre `http://127.0.0.1:3001/auth/mode` en el equipo de la API local. | Devuelve `named: true` y el origen del panel. Si no responde, comprueba el proceso y los valores de `HOST` y `PORT`.                                                                                                                            |
| Abre `/api/auth/mode` desde el origen del panel.                     | Devuelve el mismo JSON. Si la API responde directamente pero esta ruta falla, revisa el destino del proxy y que retire el prefijo `/api`.                                                                                                       |
| Entra en el panel y consulta el directorio.                          | Un perfil comercial ve el buscador. Si la aplicación pide entrar de nuevo, inicia sesión. Comprueba los roles en **Mi perfil** si la sección no aparece.                                                                                        |
| Reinicia la API y recupera una simulación desde una ficha conocida.  | Se recuperan los importes en EUR y, si la oferta se guardó en otra divisa, también el desglose y el cambio enviados. Si aparece una cartera vacía, comprueba la ruta absoluta de `DB_PATH`, la carpeta de arranque y la identidad del servicio. |

Si el panel muestra una referencia de petición, conserva el identificador, la hora y la operación para localizarlos en el registro de la API. Para una integración, la referencia se devuelve en `X-Request-Id`. [Errores de la API](api.md#errores)

## Verificación censal de NIF españoles

Para registrar o editar clientes españoles con un NIF personal K, L o M que contiene letras intermedias, configura el servicio VNifV2 de la AEAT en la API con cuentas personales. La consulta envía el NIF y los apellidos y nombre del titular. El uso del servicio debe corresponder a su finalidad de identificación para el cumplimiento de obligaciones tributarias. [Manual técnico de la AEAT](https://sede.agenciatributaria.gob.es/static_files/AEAT/Contenidos_Comunes/La_Agencia_Tributaria/Modelos_y_formularios/Declaraciones/Modelos_01_al_99/030_036_037/WS_Masivo/Manual_Tecnico_WS_Masivo_Calidad_Datos_Identificativos.pdf)

| Variable del servidor     | Valor                                                                                                                                                 |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ROAMS_AEAT_PFX_PATH`     | Ruta absoluta al PKCS#12 (.p12 o .pfx) con certificado y clave privada, fuera del repositorio y legible por la cuenta de la API.                      |
| `ROAMS_AEAT_PFX_PASSWORD` | Contraseña del archivo, suministrada mediante el entorno privado del servicio.                                                                        |
| `ROAMS_AEAT_CERT_TYPE`    | `representante` (predeterminado) para el puerto de persona física o representante en www1, o `sello` para el puerto de certificado de sello en www10. |

Reinicia la API después de configurar o renovar el certificado. El servidor necesita salida HTTPS al puerto 443 del host elegido en `agenciatributaria.gob.es`. La demo local tiene la consulta externa desactivada. En una instalación sin certificado, los NIF que se comprueban localmente siguen disponibles.

**Aceptación en destino.** Con el certificado de la organización configurado, abre **Directorio → Nueva empresa** y selecciona España. Usa el NIF de un titular autorizado de estas series e introduce sus apellidos y nombre censales. Completa el alta y comprueba que la ficha se abre y que puedes recuperarla al buscarla en el Directorio. Registra la fecha y el resultado del ensayo sin incluir datos del titular.

Si la API devuelve `422` en `taxHolderName`, revisa los apellidos, el nombre y el NIF con el titular. Un `503` en `census` indica que la consulta quedó sin confirmar. Comprueba el certificado configurado, los permisos de lectura y la salida HTTPS antes de reintentar. En ambos casos la API deja la empresa sin registrar. [Contrato del alta](api.md#registrar-un-cliente)

## Comandos de cuentas del servidor

Ejecuta estos comandos desde la carpeta de la entrega con la misma cuenta del sistema y la misma `DB_PATH` que la API. Sustituye `ALIAS` por el identificador de la cuenta o su correo asociado. Para preparar las cuentas antes del primer arranque, `npm run cuentas -- iniciar ORIGEN` guarda el origen del panel. En una instalación ya inicializada comprueba el origen registrado y la cadena de auditoría.

| Necesidad                                | Acción                                                                                                                                                                                                                                  |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Asociar el buzón de una cuenta pendiente | Ejecuta `npm run cuentas -- asociar ALIAS CORREO` antes de establecer su contraseña.                                                                                                                                                    |
| Establecer o restablecer la contraseña   | Ejecuta `npm run cuentas -- clave ALIAS` en una terminal interactiva. El comando oculta la entrada.                                                                                                                                     |
| Emitir la primera invitación de llave    | Ejecuta `npm run cuentas -- vincular-llave ALIAS` después de establecer la contraseña maestra. El código caduca en 15 minutos.                                                                                                          |
| Reponer una llave perdida                | Verifica la identidad del titular y ejecuta `npm run cuentas -- reponer-llave ALIAS`. Se revocan la llave anterior y las sesiones abiertas.                                                                                             |
| Bloquear una cuenta                      | Usa `npm run cuentas -- bloquear ALIAS`. Al bloquear una cuenta maestra debe quedar otra con el nivel de acceso requerido.                                                                                                              |
| Reactivar una cuenta                     | Comprueba la identidad del titular. Ejecuta `npm run cuentas -- recuperar ALIAS` y luego `npm run cuentas -- clave ALIAS`. La recuperación quita la contraseña y la llave registradas. Para un rol maestro, emite una nueva invitación. |
| Comprobar el historial                   | Ejecuta `npm run cuentas -- verificar`. Obtendrás el número de eventos tras verificar la cadena HMAC.                                                                                                                                   |

## Recuperación de contraseña por correo

Configura las variables en el entorno privado de la API y reinicia el proceso. Los enlaces utilizan el origen guardado al inicializar las cuentas. Elige un remitente autorizado por el proveedor y un buzón real asociado a la cuenta. Las direcciones de muestra de las cuentas de demo quedan excluidas de los envíos.

| Variable                                  | Valor                                                                                                  |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `ROAMS_SMTP_HOST`                         | Servidor del proveedor de correo                                                                       |
| `ROAMS_SMTP_PORT`                         | `587` con STARTTLS obligatorio, o `465` con TLS desde el inicio                                        |
| `ROAMS_MAIL_FROM`                         | Dirección remitente autorizada, por ejemplo `avisos@empresa.es`                                        |
| `ROAMS_SMTP_USER` y `ROAMS_SMTP_PASSWORD` | Credenciales del proveedor. Omite ambas únicamente si el servidor autoriza al servicio por otro medio. |

### Aceptación en la instalación del cliente

**Pendiente en destino.** El operador y el titular de una cuenta de prueba con un buzón real pueden comprobar juntos la recuperación. Configura primero el dominio HTTPS y el remitente SMTP.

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
4. Configura `DB_PATH` con esa ruta. Ejecuta `npm run cuentas -- verificar`, compara el recuento y arranca la API. Abre la ficha de una empresa conocida y coteja el consumo y los importes de un presupuesto anterior. Para que las llaves y los enlaces sigan funcionando, sirve el mismo origen del panel y configura el SMTP en el entorno privado de destino.

Si la instalación usa la consulta censal, instala también el PKCS#12 en el nuevo servidor y configura sus variables bajo la cuenta del servicio. La copia cifrada contiene la base y la configuración de auditoría. El certificado de la AEAT se custodia por separado. [Configurar y comprobar la consulta censal](#verificación-censal-de-nif-españoles)

## Verificación

Desde la carpeta de la entrega, con las dependencias instaladas, ejecuta lo siguiente.

```sh
npx playwright install chromium
npm run check
```

Para repetir la verificación de una revisión concreta, usa una copia limpia del repositorio, selecciona el commit entregado y ejecuta `npm ci` antes de estos comandos. Registra la revisión con `git rev-parse HEAD`. [Resultados del ensayo de entrega y restauración](auditoria-seguridad.md#ensayo-de-entrega-y-recuperación)

### Qué comprueba cada prueba

| Área                       | Comprobaciones                                                                                                                                                                                   | Pruebas                                                                                                                                                                               |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dominio                    | Tramos, impuestos, redondeo, precisión y control fiscal.                                                                                                                                         | [Dominio](../tests/domain.test.js)                                                                                                                                                    |
| Consulta censal de la AEAT | Petición SOAP con certificado de representante o sello, identificación del mismo NIF, certificado de servidor incorrecto, corte de conexión, error HTTP, UTF-8 inválido y límite de 64 KiB.      | [Servicio censal](../tests/aeat-census.test.js)                                                                                                                                       |
| HTTP y persistencia        | Contrato comercial, paginación, errores, migraciones, restricciones y concurrencia entre conexiones.                                                                                             | [API](../tests/api.test.js) · [SQLite](../tests/database.test.js) · [Concurrencia](../tests/concurrency.test.js)                                                                      |
| Control y acceso           | Administración del catálogo, roles, revocación, llave de acceso y registro de operaciones.                                                                                                       | [Administración](../tests/admin.test.js) · [Cuentas](../tests/staff.test.js)                                                                                                          |
| Operación y recuperación   | Diagnóstico de comandos, credenciales protegidas, restablecimiento de contraseña y restauración de la copia cifrada.                                                                             | [Comandos](../tests/commands.test.js) · [Credenciales](../tests/admin-credential.test.js) · [Correo](../tests/password-recovery.test.js) · [Copias](../tests/recovery-backup.test.js) |
| Navegador                  | Desde móvil y escritorio se prueban la cartera, el simulador, los cambios de divisa, el panel, los permisos y la recuperación de acceso. El directorio también se prueba con Vite en desarrollo. | [Comercial](../tests/e2e/comercial.spec.js) · [Control](../tests/e2e/control.spec.js) · [Cuentas](../tests/e2e/cuentas.spec.js)                                                       |

`npm test` ejecuta la suite de Node. `npm run lint:sql` ejecuta sus pruebas de base de datos por separado. En Linux, `npx playwright install --with-deps chromium` instala también las bibliotecas necesarias. La comprobación incluye formato, lint, pruebas, compilación y recorridos de navegador. Para repetir solo estos últimos tras un cambio de interfaz, ejecuta `npm run build` y después `npm run test:e2e`. Playwright levanta la API de pruebas, la vista previa y el servidor de desarrollo en los puertos 4311, 4312 y 4313. Usa SQLite en memoria y cotizaciones controladas. [Configuración de Playwright](../playwright.config.js) · [Integración continua](../.github/workflows/calidad.yml)

Para repetir solo la consulta censal, ejecuta `node --test tests/aeat-census.test.js`. La prueba genera certificados temporales y conecta con un servidor HTTPS local que exige un certificado de cliente. Puedes ejecutarla con datos ficticios y sin configurar credenciales de la organización. [Comprobar el alta en la instalación del cliente](#verificación-censal-de-nif-españoles)

El 9 de diciembre de 2026, con el esquema 13, `npm run check` pasó formato, lint, las **88 pruebas de Node.js**, la compilación y los **34 recorridos de Chromium**. Las pruebas recuperaron una oferta de 184,80 USD tras cambiar la cotización y al abrir la ficha con el proveedor indisponible. [Caso de aceptación](../ai-workspace/SPECS.md#6-criterios-de-aceptación)

### Resultado de SonarQube

El 4 de diciembre de 2026 la entrega pasó las **87 pruebas de Node.js y los 34 recorridos de Chromium**, además de formato, lint y compilación. El análisis local de SonarQube aprobó la puerta de calidad **Sonar way**. Al incorporar las pruebas de conexión con la AEAT, la cobertura de los cambios subió del **84,6 % al 95,7 %**, frente al mínimo del 80 %. La cobertura del proyecto pasó del **84,8 % al 85,2 %**.

Sonar registró **cero incidencias nuevas y un 0,0 % de duplicación en los cambios**. El proyecto conserva diez avisos anteriores, detallados en la primera medición. Los dos informes se pueden abrir desde la carpeta de la entrega. [Informe final y umbrales](evidencias/sonar/sonar-20261204-150215.html) · [Primera medición e inventario de avisos](evidencias/sonar/sonar-20261204-144928.html) · [Método de medición](../ai-workspace/proceso-de-ingenieria.md#4-de-diciembre-de-2026--medición-de-cobertura-con-sonarqube)
