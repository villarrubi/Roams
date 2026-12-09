# SaaS-O-Matic · Presupuestos de suscripción

SaaS-O-Matic permite al equipo comercial de Roams calcular el precio mensual de una suscripción, comparar consumos y guardar el presupuesto elegido en la ficha de la empresa.

**Si ya tienes acceso**, abre la dirección del panel que te haya facilitado tu organización y entra con tu cuenta. En **Directorio** puedes buscar una empresa o registrar una nueva. [Guía del equipo comercial](docs/casos-de-uso.md) · [Ayuda con el acceso](docs/cuentas-y-acceso.md)

## Demo local

Necesitas Node.js 24.15 o posterior de la rama 24, con npm. Si ya tienes la carpeta de la entrega, abre una terminal en ella y ejecuta los dos últimos comandos. Si vas a descargarla con Git, ejecuta los cuatro.

```sh
git clone https://github.com/villarrubi/Roams.git
cd Roams
npm ci
npm run demo
```

`npm run demo` compila el panel, arranca la API y crea la base SQLite de demostración en el primer arranque. Abre el [Directorio de la demo](http://localhost:5183/#/clientes). Entra con **bruno@roams.com** y la contraseña inicial **bruno**. Para abrir **Control** como administradora, usa **alba@roams.com** con la contraseña inicial **alba**. Las cuatro cuentas de la demo entran con su correo y contraseña. [Correos y permisos de las cuatro cuentas](docs/cuentas-y-acceso.md#qué-permite-tu-cuenta)

Las contraseñas de muestra son públicas. Utiliza datos ficticios. Para detener la demo, pulsa **Ctrl+C**. La próxima vez basta con ejecutar `npm run demo` desde la misma carpeta. [Arrancar el frontend y el backend por separado](docs/operacion-y-pruebas.md#arranque-local)

## Primer presupuesto

1. En **Directorio**, pulsa **Nueva empresa**. Escribe «Taller Boreal», elige Francia, introduce el SIREN `422 260 208`, el correo ficticio `ventas@example.test` y el plan Esencial. Pulsa **Registrar empresa** para abrir su ficha.
2. En **Simulador de consumo**, introduce **15 usuarios**, **2,5 GB** y **250 llamadas**. Con la tarifa inicial y el impuesto francés del ejemplo verás **140,00 € de base, 28,00 € de impuesto y 168,00 € de total mensual**.
3. Pulsa **Guardar simulación**. Cuando aparezca **Simulación guardada**, vuelve al directorio, busca «Boreal» y abre su ficha. En **Historial de simulaciones** encontrarás la fecha, el consumo y el importe que acabas de guardar.

Para enviar la oferta en otra moneda, selecciona USD o GBP en **Presupuesto mensual** antes de guardarla. Si el total es 168,00 € y el cambio es 1,10 USD por euro, el historial conservará los 184,80 USD ofrecidos y el cambio aplicado. Podrás recuperar esa cifra incluso si el proveedor deja de responder. [Cómo se convierte el importe](docs/facturacion.md#conversión-en-pantalla)

Para probar el alta de un país en la demo, entra con **carla@roams.com** y contraseña inicial **carla**. En **Control → Países → Añadir país**, selecciona la moneda, el impuesto y la validación del identificador fiscal. [Formatos disponibles y cambios de regla](docs/parametria.md#añadir-un-país-con-moneda-y-control-fiscal)

## Guías de la entrega

| Para…                                                                             | Consulta                                          |
| --------------------------------------------------------------------------------- | ------------------------------------------------- |
| Comparar ofertas, cambiar la divisa o recuperar un presupuesto                    | [Guía del equipo comercial](docs/casos-de-uso.md) |
| Recuperar una contraseña, asignar permisos o consultar la auditoría               | [Cuentas y acceso](docs/cuentas-y-acceso.md)      |
| Configurar planes, precios, impuestos y monedas                                   | [Gestión del catálogo](docs/parametria.md)        |
| Instalar el servicio, verificar la entrega o restaurar una copia                  | [Guía de operación](docs/operacion-y-pruebas.md)  |
| Integrar la API o consultar el diseño, la seguridad y las evidencias del proyecto | [Índice de documentación](docs/README.md)         |

Para revisar la entrega frente al [enunciado original](Instrucciones.txt), consulta los [criterios de aceptación](ai-workspace/SPECS.md#6-criterios-de-aceptación) y el [registro de decisiones e iteraciones con IA](ai-workspace/proceso-de-ingenieria.md).
