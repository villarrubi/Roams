# Guía del equipo comercial

Usa el **Directorio** para encontrar a la empresa y abre su ficha para preparar el presupuesto. Puedes probar varios consumos durante una conversación y guardar solo el que quieras recuperar después. Necesitas una cuenta con el rol Comercial o Administración maestra. [Acceso al panel](cuentas-y-acceso.md)

## Registrar una empresa

1. Comprueba en el directorio si ya existe la empresa. Si es nueva, pulsa **Nueva empresa**.
2. Introduce la **Razón social**, el **País**, el **Identificador fiscal**, el **Correo de contacto** y el **Plan**. Al elegir el país verás qué identificador se admite.
3. Pulsa **Registrar empresa**. Al completarse el alta se abre la ficha. Si un campo tiene un error, corrígelo en el mismo formulario. Si se pierde la confirmación del alta, busca la empresa antes de volver a registrarla.

Si un NIF español empieza por K, L o M y contiene otra letra entre la inicial y la final, aparecerá **Apellidos y nombre del titular**. Introduce los apellidos seguidos del nombre tal como figuran en el censo. Al guardar, el servidor consulta esos datos y el NIF con la AEAT. Si la AEAT identifica al titular, se abre la ficha. Si pide revisar los datos, compruébalos con el titular. Si el servicio está indisponible, el formulario conserva los datos y puedes volver a intentarlo. El mismo campo aparece al editar estas fichas en Control. [Configuración del servicio censal](operacion-y-pruebas.md#verificación-censal-de-nif-españoles)

Para practicar en la demo, puedes usar Francia y el SIREN del ejercicio, `422 260 208`. Elige el plan Esencial. [Datos del ejemplo completo](../README.md#primer-presupuesto)

## Encontrar al cliente y abrir su ficha

En **Directorio**, escribe parte de la razón social o el identificador fiscal completo. Por ejemplo, «Boreal» y «422260208» encuentran la empresa del ejercicio. La búsqueda por nombre admite diferencias de mayúsculas y acentos. Abre la razón social y comprueba el identificador, el país y el plan antes de presupuestar.

Si aparece **Sin coincidencias**, prueba con una parte más corta del nombre o revisa que el identificador esté completo. Deja el campo vacío para ver toda la cartera. Usa **Anterior** y **Siguiente** cuando haya más de 25 resultados. Si aparece **Error al cargar las empresas**, pulsa **Reintentar**.

## Comparar dos presupuestos

En la ficha, mueve el deslizador de **Usuarios activos** o escribe la cantidad. Indica el almacenamiento en GB y las llamadas a la API previstas. Los usuarios y las llamadas admiten enteros desde cero. El almacenamiento también admite decimales. Verás cómo cambia el desglose de **Presupuesto mensual** mientras ajustas el consumo.

| Escenario en Francia, plan Esencial de la demo | Base mensual | Impuesto del 20 % | Total mensual |
| ---------------------------------------------- | -----------: | ----------------: | ------------: |
| 10 usuarios                                    |     100,00 € |           20,00 € |      120,00 € |
| 15 usuarios                                    |     140,00 € |           28,00 € |      168,00 € |

Las cinco plazas adicionales cuestan 48,00 € al mes con impuesto. Puedes alternar entre ambos escenarios antes de guardar. El almacenamiento y las llamadas quedan registrados como referencia. [Cálculo por tramos](facturacion.md)

## Consultar el equivalente en otra moneda

En **Presupuesto mensual**, elige una divisa disponible. La ficha muestra en esa moneda tanto el presupuesto en pantalla como el historial. Con un cambio de ejemplo de 1,10 USD por euro, el presupuesto de 168,00 € equivale a 184,80 USD.

Si falta una cotización, el panel indica las monedas afectadas. Puedes usar **Reintentar**, elegir otra divisa disponible o guardar en EUR. Los importes originales se conservan en euros. [Cómo se aplican los cambios de moneda](facturacion.md#conversión-en-pantalla)

## Guardar el escenario elegido

Pulsa **Guardar simulación** y espera a que aparezca **Simulación guardada**. La nueva entrada aparece al principio del historial con la fecha, los consumos y los importes.

| Qué ves                                                  | Qué hacer                                                                                                                                                |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Un aviso indica que ha cambiado la tarifa o el impuesto. | Revisa la base y el total actualizados para el mismo consumo. Vuelve a pulsar **Guardar simulación** si aceptas el nuevo importe.                        |
| La aplicación indica que la base de datos está ocupada.  | Conserva los valores del formulario y vuelve a intentar el guardado cuando el servicio esté disponible.                                                  |
| Se corta la conexión y falta la confirmación.            | Pulsa **Consultar historial** o reabre la ficha. Comprueba fecha, consumo y total antes de repetir el envío. Cada guardado confirmado añade una entrada. |

## Recuperar un presupuesto en otra visita

Busca la empresa, abre su ficha y baja a **Historial de simulaciones**. Las entradas aparecen de más reciente a más antigua. Identifica el presupuesto por su fecha y consumo. Con más de 25 entradas, usa **Siguiente** para consultar las anteriores.

Para cotejar el precio que ofreciste, selecciona **EUR**. El historial conserva la base, el impuesto aplicado y el total del día del guardado. La parte superior de la ficha calcula un presupuesto nuevo con los precios vigentes. En otra divisa, el equivalente usa la cotización disponible al consultar la ficha.

## Revisar una tarifa y comprobar su efecto

Si un precio necesita una revisión, indica al responsable del catálogo qué plan y qué tramo deben cambiar. Después del cambio, vuelve a abrir la ficha y compara el presupuesto nuevo con el histórico. El responsable puede reproducir el recorrido de siete usuarios en la guía del catálogo. [Revisar el precio de un tramo](parametria.md#revisar-el-precio-de-un-tramo)

## Corregir los datos de una empresa

Con el rol Comercial o Administración maestra, abre **Control → Empresas**, localiza la empresa, pulsa **Editar** y revisa los campos. Guarda los cambios y confirma la operación. Si otra persona ha editado la ficha mientras estaba abierta, vuelve a la lista y revísala antes de intentarlo otra vez.

Solo Administración maestra puede eliminar una empresa. Antes de confirmar el borrado, comprueba el nombre y el número de simulaciones que muestra el panel. El borrado elimina también el historial de esa empresa.
