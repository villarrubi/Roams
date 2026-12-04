export function bindPagination(nav, onPage) {
  nav.hidden = true;
  nav.classList.add('pagination');
  nav.innerHTML =
    '<span aria-live="polite"></span><button type="button" class="button secondary">Anterior</button><button type="button" class="button secondary">Siguiente</button>';
  const [previous, next] = nav.querySelectorAll('button');
  const range = nav.querySelector('span');
  let page = 1;
  previous.onclick = () => onPage(page - 1);
  next.onclick = () => onPage(page + 1);
  return {
    busy() {
      previous.disabled = next.disabled = true;
    },
    update({ page: current, pageSize, total }) {
      page = current;
      nav.hidden = total <= pageSize;
      previous.disabled = page <= 1;
      next.disabled = page * pageSize >= total;
      range.textContent = total
        ? `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} de ${total}`
        : '';
    },
  };
}
