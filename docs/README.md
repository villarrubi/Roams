# Documentación de SaaS-O-Matic

Si es tu primera visita, el ejemplo de Taller Boreal te lleva desde el alta de una empresa hasta recuperar su presupuesto mensual de 168 €. [Probar la demo y preparar el primer presupuesto](../README.md#demo-local)

## Usar el panel

| Qué necesitas hacer                                              | Dónde encontrarlo                                                                      |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Dar de alta una empresa, buscarla y recuperar una oferta         | [Guía del equipo comercial](casos-de-uso.md)                                           |
| Explicar el precio por tramos, el redondeo o un cambio de divisa | [Cómo se calcula el presupuesto](facturacion.md)                                       |
| Entrar, cambiar la contraseña o recuperar el acceso              | [Cuentas y acceso](cuentas-y-acceso.md)                                                |
| Crear cuentas, cambiar permisos o saber quién modificó un dato   | [Administración del equipo](cuentas-y-acceso.md#administrar-el-equipo)                 |
| Actualizar tarifas, planes, impuestos y cotizaciones             | [Gestión del catálogo](parametria.md)                                                  |
| Añadir un país y elegir el formato de su identificador fiscal    | [Países y validación fiscal](parametria.md#añadir-un-país-con-moneda-y-control-fiscal) |

## Instalar y mantener el servicio

- [Instalación para el equipo y primer acceso administrativo](operacion-y-pruebas.md#preparar-la-instalación-del-equipo)
- [Certificado de la AEAT y aceptación de las altas con verificación censal](operacion-y-pruebas.md#verificación-censal-de-nif-españoles)
- [Configuración del correo y aceptación en el dominio del cliente](operacion-y-pruebas.md#recuperación-de-contraseña-por-correo)
- [Copia y restauración en otro equipo](operacion-y-pruebas.md#copia-y-restauración-en-otro-equipo)
- [Cómo ejecutar las pruebas de la entrega](operacion-y-pruebas.md#verificación)
- [Cobertura, umbrales e informes de SonarQube](operacion-y-pruebas.md#resultado-de-sonarqube)
- [Resultados y asuntos pendientes de seguridad](auditoria-seguridad.md)

**Pendiente de aceptación en destino.** Falta comprobar el enlace de recuperación en el buzón y dominio de la organización y un alta censal con su certificado de la AEAT. [Comprobar el correo](operacion-y-pruebas.md#aceptación-en-la-instalación-del-cliente) · [Comprobar la consulta censal](operacion-y-pruebas.md#verificación-censal-de-nif-españoles)

## Referencia para integración y mantenimiento

| Documento                                  | Cuándo consultarlo                                                                                     |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| [Contrato de la API](api.md)               | Para autenticar una integración, consultar empresas, guardar simulaciones o interpretar un error HTTP. |
| [Arquitectura](arquitectura.md)            | Para localizar el componente responsable de una pantalla, una operación o un fallo.                    |
| [Modelo de datos SQLite](base-de-datos.md) | Para revisar relaciones, migraciones y la consulta de importes históricos.                             |
| [Modelo UML](modelo-uml.md)                | Para seguir el diseño y los diagramas de los siete casos de uso, con sus pruebas.                      |

## Anexos del proyecto

La [especificación](../ai-workspace/SPECS.md) recoge las reglas y los criterios de aceptación. La [planificación](../ROADMAP.md) y el [registro de ingeniería](../ai-workspace/proceso-de-ingenieria.md) conservan las decisiones y comprobaciones de cada fase. El repositorio incluye también el [enunciado original](../Instrucciones.txt) y las [convenciones para mantener el código](../AGENTS.md).
