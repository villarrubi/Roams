# Gestión del catálogo

Desde **Control**, los roles Catálogo y Administración maestra mantienen los precios, planes, países y monedas de la instalación. Una tarifa contiene los precios por tramo y cada plan utiliza una tarifa. Antes de modificarla, comprueba en **Planes** qué planes la comparten.

## Añadir un plan con su propia tarifa

1. En **Control → Tarifas**, pulsa **Añadir tarifa**. Para practicar en la demo, escribe «Equipo mensual». En la primera fila, deja el inicio en el usuario 1 y escribe **12,50** en **Precio por usuario (€)**.
2. Pulsa **Añadir tramo**. Indica **6** en **Desde el usuario** y **9,00** en el precio. Los tramos se introducen por orden de inicio. Pulsa **Guardar cambios** y confirma.
3. En **Control → Planes**, pulsa **Añadir plan**. Ponle el nombre «Equipo», selecciona «Equipo mensual» en **Tarifa** y guarda.
4. Con una cuenta comercial, registra una empresa de prueba en Francia y elige «Equipo». Con siete usuarios y el impuesto de la demo del 20 %, deben aparecer **80,50 € de base, 16,10 € de impuesto y 96,60 € de total**. Guarda la simulación si quieres contrastar una revisión posterior.

## Revisar el precio de un tramo

En **Control → Tarifas**, pulsa **Editar** en «Equipo mensual». Cambia a **8,50 €** el precio desde el sexto usuario, guarda y confirma. Si otra persona ya cambió esa tarifa, vuelve al listado, consulta sus valores y decide si la modificación sigue siendo necesaria.

Vuelve a abrir la ficha de prueba e introduce los mismos siete usuarios. Ahora la base es 79,50 €, el impuesto 15,90 € y el total **95,40 €**. En el historial sigue figurando el presupuesto anterior de **96,60 €**. Si solo quieres cambiar el precio de uno de los planes que comparten tarifa, crea otra tarifa y asígnala a ese plan.

## Añadir un país con moneda y control fiscal

En **Control → Países**, elige **Añadir país** e introduce su nombre, el código de país de dos letras, la moneda principal, el impuesto y la validación fiscal. Si falta la moneda, créala primero en **Monedas**. En **Impuesto (%)** escribe el porcentaje aplicable a ese país en tu catálogo. Por ejemplo, para un 20 % introduce `20`.

Selecciona la validación que corresponda a los documentos que vas a admitir. La aplicación incluye el control español de DNI, NIE y NIF, el SIREN francés y un control alfanumérico genérico. Un país con empresas registradas conserva su método de validación mientras existan empresas asociadas.

## Configurar una moneda y su cambio

En **Control → Monedas**, añade o edita una moneda. Indica su código de tres letras y el número de decimales de presentación, de 0 a 4. En **Cambio manual (unidades por euro)** puedes introducir un valor positivo. Por ejemplo, con USD y un cambio de 1,10, cada euro se muestra como 1,10 dólares. Deja el campo vacío para que el panel use el proveedor automático. EUR es la moneda base y conserva dos decimales.

Al eliminar una tarifa, plan, país o moneda, el panel comprueba si hay registros que dependen de ese dato. Si los hay, reasígnalos primero. [Cómo se calcula el presupuesto](facturacion.md) · [Ejercicios SQL para mantenimiento técnico](base-de-datos.md#ejercicios-sql-en-una-base-de-pruebas)
