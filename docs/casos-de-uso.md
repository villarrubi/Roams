# Casos de uso

El actor principal es el **comercial**. Puede probar varios consumos durante una conversación y decidir cuál incorporar a la ficha del cliente. El siguiente recorrido utiliza el catálogo inicial, con el directorio abierto y los dos servicios en marcha. El operador puede cambiar los planes, tarifas, monedas y países desde SQLite. [Arranque local](../README.md#arranque-local) · [Mantenimiento de la parametría](parametria.md)

## Registrar una empresa

1. En **Cartera de clientes**, pulsa **Nueva empresa**.
2. Introduce Taller Boreal, país Francia, identificador `422 260 208`, correo `ventas@example.test` y plan Esencial. El formulario indica qué identificación corresponde al país.
3. Pulsa **Registrar empresa**. La API valida los cinco campos, guarda el SIREN como `422260208` y devuelve el identificador interno. Se abre la ficha con los datos del cliente y el historial vacío.

**Si falla el control fiscal**, por ejemplo con `422 260 209`, el formulario señala el identificador. El comercial puede corregirlo y repetir el alta. Un rechazo de validación conserva los registros previos.

## Encontrar al cliente y abrir su ficha

Desde el directorio, escribe `Boreal` o el SIREN completo `422 260 208`. El nombre admite coincidencias parciales y el buscador ignora mayúsculas y acentos. Para el identificador compara el valor completo una vez normalizado. Al pulsar la razón social aparecen el plan, el país, el correo, el identificador fiscal y las simulaciones del cliente.

Un buscador vacío lista todas las empresas. La pantalla distingue **Todavía no hay empresas**, **Sin coincidencias** y un error de conexión. En este último caso, **Reintentar** vuelve a pedir la lista.

## Comparar dos presupuestos

En la ficha, introduce 2,5 GB de almacenamiento y 250 llamadas. Mueve el control de usuarios o escribe el número directamente. Para Taller Boreal se obtienen estos dos presupuestos en EUR.

| Usuarios | Base mensual | Impuesto del 20 % |    Total |
| -------: | -----------: | ----------------: | -------: |
|       10 |     100,00 € |           20,00 € | 120,00 € |
|       15 |     140,00 € |           28,00 € | 168,00 € |

Cada ajuste recalcula la vista previa en el navegador. El historial sigue vacío hasta que se guarda un escenario. Los usuarios y las llamadas deben ser enteros no negativos. El almacenamiento admite decimales no negativos.

## Consultar el equivalente en otra moneda

Elige **USD** o **GBP** en **Presupuesto mensual** cuando esté disponible la cotización. El cambio afecta al desglose y a las simulaciones visibles. Por ejemplo, con una cotización de prueba de 1,10 USD por euro, el presupuesto de 168,00 € suma 184,80 USD.

Durante la carga se puede trabajar en EUR. Si solo llega la cotización USD, la ficha permite usar USD y señala GBP como indisponible. Si falla el proveedor, se puede reintentar o continuar y guardar en EUR.

## Guardar y recuperar el escenario elegido

1. Deja 15 usuarios, 2,5 GB y 250 llamadas. Pulsa **Guardar simulación**. El botón se desactiva mientras espera la respuesta.
2. Cuando la API confirma el guardado, aparece **Simulación guardada**. La ficha añade al historial la fila devuelta por el servidor, con su fecha, consumo y desglose.
3. Vuelve al directorio y abre otra vez Taller Boreal. El historial recupera el registro más reciente en primer lugar. Tras reiniciar los servicios con el mismo archivo SQLite, el presupuesto sigue sumando 168,00 €.

Si el operador modifica los precios o el impuesto mientras la ficha está abierta y eso cambia la base o el tipo mostrado, se actualiza la vista previa. El comercial revisa el nuevo presupuesto y vuelve a pulsar **Guardar simulación**. Cada guardado aceptado crea una simulación. Ante una interrupción de red durante el envío, vuelve a abrir la ficha y comprueba el historial antes de repetir la operación. [Contrato del guardado](api.md#guardar-una-simulación)
