import { COUNTRIES } from '../shared/catalog.js';

export function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function countryName(code) {
  return COUNTRIES.find((country) => country.code === code)?.name ?? code;
}

export const back = '<a class="back" href="#/clientes">Directorio de clientes</a>';

export function showPageError(root, title, message, retry) {
  root.innerHTML = `${back}<section class="panel empty"><h1>${escapeHtml(title)}</h1>
    <p role="alert">${escapeHtml(message)}</p>
    ${retry ? '<button class="button secondary" type="button">Reintentar</button>' : ''}</section>`;
  root.querySelector('button')?.addEventListener('click', retry);
}

export function clearErrors(form) {
  for (const element of form.querySelectorAll('[data-error]')) element.textContent = '';
  for (const element of form.querySelectorAll('[aria-invalid="true"]')) {
    element.removeAttribute('aria-invalid');
  }
}

export function displayErrors(form, error) {
  clearErrors(form);
  let first;
  const other = [];
  for (const { field, message } of error.errors ?? [error]) {
    const input = form.elements.namedItem(field);
    const slot = input && form.querySelector(`[data-error="${CSS.escape(field)}"]`);
    if (slot) {
      slot.textContent = message;
      input.setAttribute('aria-invalid', 'true');
      first ??= input;
    } else {
      other.push(message);
    }
  }
  const notice = form.querySelector('[data-error=form]');
  notice.textContent = other.join(' ') || (first ? 'Revisa los campos indicados.' : error.message);
  first?.focus();
}

export function fieldError(name) {
  return `<span class="error" data-error="${name}" id="${name}-error"></span>`;
}
