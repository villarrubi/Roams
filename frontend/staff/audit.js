import { userMessage } from '../errors.js';
import { searchLimit } from '../../shared/customer-validation.js';
import { escapeHtml } from '../ui.js';
import { eventGroups } from './audit-entries.js';
import './audit.css';

const categories = {
  changes: 'Cambios',
  activity: 'Accesos y consultas',
  denied: 'Rechazados',
  all: 'Todo',
};
const pageSize = 8;

export function showAudit(root, secured, { personal = false } = {}) {
  const scopes = personal ? ['all', 'changes', 'activity', 'denied'] : Object.keys(categories);
  let scope = scopes[0];
  const searchLabel = personal ? 'Acción o identificador' : 'Acción, usuario o ID';
  root.classList.add('audit-panel');
  root.innerHTML = `<div class="panel-heading"><h2>${personal ? 'Mi actividad' : 'Auditoría'}</h2>${personal ? '' : '<button class="button secondary" data-verify>Verificar integridad</button>'}</div>
    ${personal ? '' : '<p class="audit-notice" role="status"></p>'}
    <div class="audit-toolbar"><div class="audit-filters" role="group" aria-label="Tipo de evento">
      ${scopes
        .map(
          (id) =>
            `<button type="button" data-scope="${id}" aria-pressed="${id === scope}">${categories[id]}<span></span></button>`,
        )
        .join('')}
    </div><label class="search"><span class="search-icon" aria-hidden="true"></span>
      <input type="search" aria-label="Buscar por ${personal ? 'acción o identificador' : 'acción, usuario o identificador'}" placeholder="${searchLabel}" maxlength="${searchLimit}"></label></div>
    <div data-events></div>
    <div class="audit-pages" hidden><span data-range aria-live="polite"></span><div>
      <button type="button" data-prev>Más recientes</button><button type="button" data-next>Más antiguos</button>
    </div></div>`;
  const list = root.querySelector('[data-events]');
  const search = root.querySelector('input');
  const buttons = [...root.querySelectorAll('[data-scope]')];
  const pager = root.querySelector('.audit-pages');
  const previous = root.querySelector('[data-prev]');
  const next = root.querySelector('[data-next]');
  let cursors = [null];
  let page = 0;
  let snapshot;
  let nextCursor;
  let revision = 0;
  let timer;

  async function load() {
    const current = ++revision;
    const q = search.value.trim();
    const params = new URLSearchParams({ scope, limit: pageSize });
    if (q) params.set('q', q);
    if (cursors[page] != null) params.set('before', cursors[page]);
    if (snapshot != null) params.set('snapshot', snapshot);
    list.setAttribute('aria-busy', 'true');
    previous.disabled = next.disabled = true;
    try {
      const result = await secured(`/audit?${params}`);
      if (current !== revision || !root.isConnected) return;
      snapshot = result.snapshot;
      nextCursor = result.next;
      for (const button of buttons)
        button.querySelector('span').textContent = result.counts[button.dataset.scope];
      const count = result.counts[scope];
      list.innerHTML = eventGroups(result.events);
      if (!result.events.length) {
        list.innerHTML = `<div class="audit-empty"><p>${q ? 'No hay coincidencias en esta vista.' : 'Todavía no hay eventos en esta vista.'}</p>${q ? '<button data-clear>Borrar búsqueda</button>' : ''}</div>`;
        const clear = list.querySelector('[data-clear]');
        if (clear)
          clear.onclick = () => {
            search.value = '';
            search.focus();
            reset();
          };
      }
      pager.hidden = count === 0;
      root.querySelector('[data-range]').textContent =
        `${page * pageSize + 1}–${page * pageSize + result.events.length} de ${count}`;
      previous.disabled = page === 0;
      next.disabled = nextCursor == null;
    } catch (error) {
      if (current !== revision || !root.isConnected) return;
      pager.hidden = true;
      list.innerHTML = `<div class="audit-empty"><p role="alert">${escapeHtml(userMessage(error))}</p><button>Reintentar</button></div>`;
      list.querySelector('button').onclick = load;
    } finally {
      if (current === revision) list.removeAttribute('aria-busy');
    }
  }
  function reset(delay = 0) {
    clearTimeout(timer);
    revision++;
    page = 0;
    cursors = [null];
    snapshot = undefined;
    pager.hidden = true;
    list.innerHTML = '<p class="audit-empty">Cargando eventos…</p>';
    if (delay)
      timer = setTimeout(() => {
        if (root.isConnected) void load();
      }, delay);
    else void load();
  }
  search.oninput = () => reset(180);
  for (const button of buttons)
    button.onclick = () => {
      scope = button.dataset.scope;
      for (const item of buttons) item.setAttribute('aria-pressed', String(item === button));
      reset();
    };
  previous.onclick = () => {
    page--;
    void load();
  };
  next.onclick = () => {
    cursors[++page] = nextCursor;
    void load();
  };

  if (!personal) bindVerification(root, secured);
  reset();
}

function bindVerification(root, secured) {
  const verify = root.querySelector('[data-verify]');
  const notice = root.querySelector('[role=status]');
  verify.onclick = async () => {
    verify.disabled = true;
    notice.textContent = 'Verificando el historial…';
    try {
      const { count, signatures } = await secured('/audit/verify');
      notice.textContent = `Integridad verificada. Eventos: ${count}. Firmas históricas con llave: ${signatures}.`;
    } catch (error) {
      notice.textContent = userMessage(error);
    } finally {
      verify.disabled = false;
    }
  };
}
