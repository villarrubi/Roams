# Cuentas y acceso

Abre la dirección del panel facilitada por tu organización. En **Acceso al equipo**, introduce tu correo y contraseña y pulsa **Entrar**. Si la pantalla ofrece **Abrir el acceso de Roams**, sigue ese enlace para usar la dirección registrada. La sesión dura hasta 30 minutos. Al recargar la página o abrir otra pestaña, vuelve a entrar con tu cuenta. Al terminar, usa el botón **Salir** de la navegación.

## Qué permite tu cuenta

En **Mi perfil** puedes ver el correo asociado, los roles y los permisos efectivos. Una cuenta puede combinar varios roles. Las siguientes direcciones corresponden a una demo local recién creada. Su contraseña inicial es la parte anterior a la arroba.

| Rol                    | Qué puedes hacer                                                                      | Correo de demo    |
| ---------------------- | ------------------------------------------------------------------------------------- | ----------------- |
| Comercial              | Consultar, registrar y editar empresas. Calcular presupuestos y guardar simulaciones. | `bruno@roams.com` |
| Catálogo               | Mantener tarifas, planes, países y monedas desde Control.                             | `carla@roams.com` |
| Auditoría              | Consultar eventos del equipo y verificar su integridad.                               | `diego@roams.com` |
| Administración maestra | Disponer de los permisos anteriores, eliminar empresas y administrar cuentas y roles. | `alba@roams.com`  |

## Cambiar o recuperar la contraseña

- **Con la sesión abierta**, ve a **Mi perfil → Cambiar contraseña**. Introduce la actual y la nueva. Al guardarla, vuelve a entrar con la nueva contraseña.
- **Si has olvidado la contraseña**, pulsa **¿Has olvidado tu contraseña?** en la pantalla de acceso. Introduce tu correo y pulsa **Enviar enlace**. Si la cuenta está activa, tiene un buzón personal asociado y el servicio de correo está configurado, recibirás un enlace válido durante 15 minutos. Ábrelo, escribe dos veces la contraseña nueva y vuelve a entrar. El enlace se puede usar una sola vez.
- **Si aparece Cambio de contraseña obligatorio**, se han registrado cinco contraseñas incorrectas en menos de cinco minutos. Las sesiones abiertas pierden acceso. Si tu cuenta incluye Administración maestra, usa el correo o pide el restablecimiento al operador del servidor. Las demás cuentas pueden completar el cambio con la contraseña actual o por correo.

Elige una contraseña distinta de la anterior, de 16 a 256 caracteres, con mayúscula, minúscula, número y símbolo. Puedes usar espacios y letras acentuadas. El cambio cierra las sesiones anteriores. Si el mensaje de recuperación no llega, comprueba el buzón que usa tu cuenta y la carpeta de correo no deseado. El panel muestra el mismo aviso al solicitar cualquier dirección. Las direcciones de muestra de la demo no reciben mensajes de recuperación. Si utilizas una de ellas, pide al operador que te restablezca el acceso. [Configuración del correo](operacion-y-pruebas.md#recuperación-de-contraseña-por-correo)

## Administrar el equipo

1. Con el rol **Administración maestra**, abre **Control → Cuentas y roles → Crear cuenta**. Introduce el correo del titular y una contraseña inicial, selecciona uno o varios roles y pulsa **Guardar cuenta**. Confirma la operación con tu contraseña.
2. Para cambiar permisos después, marca los roles en la cuenta correspondiente y pulsa **Guardar roles**. El titular tendrá que entrar de nuevo.
3. Para retirar permisos maestros, conserva otra cuenta maestra habilitada con el mismo nivel de acceso configurado. Si necesitas bloquear o reactivar una cuenta, pide al operador que lo haga en el servidor. [Bloqueo y recuperación](operacion-y-pruebas.md#comandos-de-cuentas-del-servidor)

## Consultar la actividad

En **Mi perfil → Mi actividad**, cualquier titular puede buscar sus propias acciones. Con los roles Auditoría o Administración maestra, abre **Control → Auditoría** para consultar las de todo el equipo. Selecciona **Cambios**, **Accesos y consultas** o **Rechazados**, o busca por acción, usuario o identificador de petición. Usa **Más antiguos** para continuar en el historial.

Pulsa **Verificar integridad** para comprobar la cadena de eventos. El panel indica cuántos eventos se han verificado y cuántas firmas históricas con llave se han comprobado. Si aparece un error de integridad, conserva el mensaje y comunica la incidencia al operador. [Guía de operación](operacion-y-pruebas.md)
