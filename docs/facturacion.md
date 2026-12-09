# Cómo se calcula el presupuesto

La **base mensual** depende de los usuarios activos y de la tarifa asignada al plan. Cada usuario se cobra al precio del tramo que ocupa. El almacenamiento en GB y las llamadas a la API se guardan como referencia para identificar el escenario. El impuesto se aplica una vez sobre la base completa, con el porcentaje configurado para el país de la empresa.

## De 15 usuarios a 168 euros

En el catálogo inicial, los planes Esencial y Profesional comparten la siguiente tarifa.

| Usuarios           | Precio mensual por cada usuario del tramo |                          Base acumulada de ejemplo |
| ------------------ | ----------------------------------------: | -------------------------------------------------: |
| Del 1 al 10        |                                   10,00 € |                       10 usuarios cuestan 100,00 € |
| Del 11 al 50       |                                    8,00 € | 11 usuarios cuestan 108,00 € y 50 cuestan 420,00 € |
| Del 51 en adelante |                                    5,00 € |                       51 usuarios cuestan 425,00 € |

Para 15 usuarios, las primeras diez plazas suman 100,00 € y las cinco siguientes, 40,00 €. La base es **140,00 €**. Con el 20 % configurado para Francia en la demo, el impuesto es **28,00 €** y el **total mensual es 168,00 €**. Con el 21 % configurado para España, el mismo consumo da 29,40 € de impuesto y 169,40 € de total. Con cero usuarios, los tres importes son cero.

El impuesto se redondea una vez al céntimo más cercano. Si cae justo a medio céntimo, se redondea hacia arriba. Al guardar se conservan el consumo, el tipo aplicado y los importes en EUR. Un cambio posterior del catálogo afecta a los cálculos nuevos. [Gestión del catálogo](parametria.md)

## Conversión en pantalla

El selector de divisa convierte por separado la base, el impuesto y el total. Un cambio de 1,10 USD por EUR significa que cada euro equivale a 1,10 dólares. Sobre 168,00 € verás **184,80 USD**. Cada importe se redondea a los decimales configurados para la moneda de destino.

La ficha da prioridad al **cambio manual** si el responsable del catálogo lo ha configurado. Para el resto de las monedas extranjeras usa la cotización disponible de ExchangeRate-API. Si el proveedor falla, EUR y las monedas con un cambio válido siguen disponibles. Puedes reintentar la consulta desde la ficha.

Al guardar en USD, quedan registrados la moneda, el cambio aplicado y los tres importes que vio el comercial. Si envías la oferta por **184,80 USD** y el cambio sube a 1,25, el presupuesto guardado sigue mostrando **184,80 USD** a 1,10. El equivalente actual de los 168,00 € pasa a **210,00 USD**. Puedes desplegar el equivalente para consultar su desglose. Los presupuestos anteriores a esta función conservan los importes que se registraron en EUR. [Consultar el historial](casos-de-uso.md#recuperar-un-presupuesto-en-otra-visita)
