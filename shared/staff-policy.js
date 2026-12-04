import { FieldError } from './errors.js';

export const roleNames = {
  admin: 'Administración maestra',
  sales: 'Comercial',
  catalog: 'Catálogo',
  audit: 'Auditoría',
};
export function readStaffRoles(roles) {
  if (
    !Array.isArray(roles) ||
    !roles.length ||
    roles.length > Object.keys(roleNames).length ||
    new Set(roles).size !== roles.length ||
    !roles.every((role) => typeof role === 'string' && Object.hasOwn(roleNames, role))
  ) {
    throw new FieldError('roles', 'Selecciona uno o varios roles válidos.');
  }
  return [...roles].sort();
}
const catalogSections = ['tariffs', 'plans', 'countries', 'currencies'];
export function hasRole(roles, role) {
  return (
    Array.isArray(roles) &&
    Object.hasOwn(roleNames, role) &&
    (roles.includes('admin') || roles.includes(role))
  );
}
export function sectionsFor(roles) {
  const sections = [];
  if (hasRole(roles, 'sales')) sections.push('customers');
  if (hasRole(roles, 'catalog')) sections.push(...catalogSections);
  if (hasRole(roles, 'audit')) sections.push('audit');
  if (hasRole(roles, 'admin')) sections.push('accounts');
  return sections;
}
export function canWrite(roles, resource, method) {
  if (!['POST', 'PUT', 'DELETE'].includes(method)) return false;
  if (resource === 'customers') return hasRole(roles, method === 'DELETE' ? 'admin' : 'sales');
  return catalogSections.includes(resource) && hasRole(roles, 'catalog');
}
export function operationText(method, path, revision, body) {
  return JSON.stringify([method, path, revision || '', body ?? null]);
}
