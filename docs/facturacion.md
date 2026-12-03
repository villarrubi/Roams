# Facturación y divisas

La tarifa es mensual y acumulativa. Cada usuario cuesta lo que marca su posición dentro de los tramos. El plan pertenece a la ficha del cliente. El almacenamiento y las llamadas se guardan en la simulación como datos de consumo.

| Posición       | Precio por usuario | Ejemplo de base al cruzar el límite      |
| -------------- | -----------------: | ---------------------------------------- |
| 1 a 10         |               10 € | 10 usuarios suman 100 €                  |
| 11 a 50        |                8 € | 11 usuarios suman 108 € y 50 suman 420 € |
| A partir de 51 |                5 € | 51 usuarios suman 425 €                  |

## De 15 usuarios a 168 euros

1. **Base.** Los diez primeros usuarios cuestan 100 € y los cinco siguientes, 40 €. La base es 14.000 céntimos.
2. **Impuesto.** El catálogo del simulador asigna `0.20` a Francia y `0.21` a España. Con la empresa francesa se aplica el 20 % una vez a los 14.000 céntimos. El impuesto es 2.800 céntimos.
3. **Total.** La suma da 16.800 céntimos. En España, el mismo consumo da 2.940 céntimos de impuesto y un total de 16.940. Cero usuarios produce una base, un impuesto y un total de cero.

El impuesto se redondea al céntimo más cercano y el medio céntimo se redondea hacia arriba. Por ejemplo, con una base de 1.000 céntimos y un tipo de prueba de `0.0105`, el impuesto exacto es 10,5 céntimos y se guardan 11. El total guardado es 1.011 céntimos. [Implementación](../shared/billing.js) · [Ejemplos y fuentes del catálogo](../ai-workspace/SPECS.md)

## Conversión en pantalla

La ficha solicita `https://open.er-api.com/v6/latest/EUR`. Por cada euro, la respuesta indica cuántas unidades de USD o GBP corresponden. La pantalla convierte y redondea por separado la base, el impuesto y el total desde sus importes en EUR. Con 16.800 céntimos y un cambio de 1,10 se muestran 184,80 USD.

La consulta tiene un tiempo de espera de 10 segundos. Cuando llegan ambas cotizaciones y el proveedor indica la próxima actualización, el navegador las reutiliza en memoria hasta ese momento. Un fallo o una respuesta parcial deja disponibles EUR y las monedas con cotización válida. Al volver a consultar el historial en otra divisa, el equivalente puede variar con la cotización cargada. El importe original y el impuesto aplicado se recuperan de SQLite. [Conversión y consulta al proveedor](../frontend/simulations/currency.js)
