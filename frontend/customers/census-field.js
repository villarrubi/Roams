import { spanishCensusTaxId } from '../../shared/tax-id.js';
import { fieldError } from '../ui.js';

export const censusField = `<label class="wide" hidden>Apellidos y nombre del titular
  <input name="taxHolderName" maxlength="160" disabled aria-describedby="census-hint taxHolderName-error">
  <span class="hint" id="census-hint">Al guardar se enviarán el NIF y este nombre a la AEAT para comprobar su identificación censal.</span>
  ${fieldError('taxHolderName')}</label>`;

export function bindCensusField(form) {
  const { taxHolderName, country, taxId } = form.elements;
  function update() {
    const needed = country.value === 'ES' && Boolean(spanishCensusTaxId(taxId.value));
    taxHolderName.closest('label').hidden = !needed;
    taxHolderName.disabled = !needed;
    taxHolderName.required = needed;
    if (!needed) taxHolderName.value = '';
  }
  country.addEventListener('change', update);
  taxId.addEventListener('input', update);
  update();
}
