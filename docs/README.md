# Guía de SaaS-O-Matic

SaaS-O-Matic permite a un comercial responder «¿cuánto costaría esta suscripción al mes?» y recuperar después el escenario elegido. El navegador calcula la vista previa. Cuando el comercial guarda, la API calcula el presupuesto con la tarifa del plan y el impuesto del país. SQLite conserva el resultado.

| Si necesitas…                                                                         | Abre                                            |
| ------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Seguir el trabajo del comercial desde el alta hasta el historial                      | [Casos de uso](casos-de-uso.md)                 |
| Entender qué hacen el frontend, el backend y los módulos compartidos                  | [Arquitectura y pantallas](arquitectura.md)     |
| Explicar de dónde salen la base, el impuesto y el total en otra divisa                | [Facturación y divisas](facturacion.md)         |
| Ver el diagrama entidad-relación, consultar los campos o leer un presupuesto guardado | [Base de datos SQLite](base-de-datos.md)        |
| Crear países, monedas y planes, revisar tramos o cambiar un impuesto en SQLite        | [Mantenimiento de la parametría](parametria.md) |
| Consultar el catálogo y llamar a los endpoints de clientes y simulaciones             | [Contrato de la API](api.md)                    |
| Arrancar la aplicación, comprobar un fallo o ejecutar las pruebas                     | [Operación y pruebas](operacion-y-pruebas.md)   |

Las guías siguen el presupuesto de **Taller Boreal**, una empresa de ejemplo con 15 usuarios en Francia. Puedes consultar el mismo escenario desde la pantalla, por HTTP y en una consulta SQL. Las decisiones originales del proyecto y las comprobaciones realizadas durante la entrega están en el [registro de ingeniería](../ai-workspace/proceso-de-ingenieria.md).
