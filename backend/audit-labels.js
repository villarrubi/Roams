const changes = new Map(
  Object.entries({
    cambiar_contrasena: 'Cambio de contraseña',
    exigir_cambio_contrasena: 'Cambio de contraseña exigido por intentos fallidos',
    restablecer_contrasena: 'Restablecimiento de contraseña por correo',
    clave: 'Asignación de contraseña',
    'vincular-llave': 'Emisión de código de vinculación',
    'reponer-llave': 'Reposición de llave de administración',
    vincular_llave: 'Registro de llave de administración',
    asociar: 'Asociación de correo',
    asignar_roles: 'Cambio de roles',
    crear_cuenta: 'Creación de cuenta',
    invitar: 'Invitación de cuenta',
    activar_cuenta: 'Activación de cuenta',
    crear_cliente: 'Alta de empresa',
    guardar_simulacion: 'Guardado de simulación',
    bloquear: 'Bloqueo de cuenta',
    recuperar: 'Recuperación de cuenta',
    'Preparar llave de demostración en este equipo': 'Preparación de llave de demo',
  }),
);
const collections = {
  customers: 'empresa',
  tariffs: 'tarifa',
  plans: 'plan',
  countries: 'país',
  currencies: 'moneda',
};
for (const [resource, noun] of Object.entries(collections)) {
  for (const [method, verb] of Object.entries({
    POST: 'Alta',
    PUT: 'Edición',
    DELETE: 'Eliminación',
  })) {
    changes.set(`admin_${method}_${resource}`, `${verb} de ${noun}`);
  }
}
const activity = new Map(
  Object.entries({
    solicitar_acceso: 'Solicitud de acceso',
    verificar_acceso: 'Verificación de identidad',
    administracion: 'Acceso al panel',
    confirmar_operacion: 'Confirmación de operación',
    buscar_clientes: 'Consulta del directorio',
    consultar_cliente: 'Consulta de empresa',
    consultar_catalogo: 'Consulta del catálogo',
    acceder_area_comercial: 'Acceso al área comercial',
    consultar_auditoria: 'Consulta de auditoría',
    consultar_perfil: 'Consulta de mi perfil',
    consultar_actividad_propia: 'Consulta de mi actividad',
    consultar_modo_de_acceso: 'Consulta del modo de acceso',
    iniciar_sesion: 'Inicio de sesión',
    iniciar_sesion_admin: 'Inicio de sesión de administración',
    cerrar_sesion: 'Cierre de sesión',
    ruta_desconocida: 'Solicitud sin identificar',
  }),
);
export function auditTitle(operation) {
  return changes.get(operation) ?? activity.get(operation) ?? operation ?? 'Evento sin identificar';
}
export function auditActor(actor) {
  if (actor?.startsWith('so:')) return `Sistema (${actor.slice(3)})`;
  if (actor === 'sin_autenticar') return 'Sin identificar';
  return actor ?? 'Sin registrar';
}
export function auditScope(operation, outcome) {
  if (outcome === 'rechazado') return 'denied';
  if (changes.has(operation)) return 'changes';
  return activity.has(operation) ? 'activity' : 'other';
}
