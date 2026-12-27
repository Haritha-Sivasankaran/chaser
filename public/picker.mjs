// One dropdown for the whole app. The <select> stays in the page and keeps the value;
// a button shows the choice, and a panel that is shared by every dropdown shows the list.
const panel = document.createElement('div');
panel.className = 'choices';
panel.popover = 'manual'; // drawn above everything, so the menu at the side never cuts it off
panel.tabIndex = -1;
panel.id = 'choices';
panel.setAttribute('role', 'listbox');

const english = new Intl.DisplayNames(['en'], { type: 'language' });
const use = (name) => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
let open = null; // { select, button }
let active = 0;
let typed = '';
let typedAt = 0;

const show = (i) => {
  active = Math.max(0, Math.min(panel.children.length - 1, i));
  [...panel.children].forEach((row, n) => row.classList.toggle('active', n === active));
  panel.setAttribute('aria-activedescendant', panel.children[active].id);
  panel.children[active].scrollIntoView({ block: 'nearest' });
};

function close(focus = true) {
  if (!open) return;
  const { button } = open;
  open = null;
  panel.hidePopover();
  button.setAttribute('aria-expanded', false);
  if (focus) button.focus();
}

function pick(i) {
  const { select } = open;
  const changed = select.selectedIndex !== i;
  close();
  if (!changed) return;
  select.selectedIndex = i;
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

function place(button) {
  const sheet = innerWidth < 600;
  panel.classList.toggle('sheet-up', sheet);
  panel.style.cssText = '';
  if (sheet) return;
  const at = button.getBoundingClientRect();
  const below = innerHeight - at.bottom - 16;
  const up = below < panel.offsetHeight && at.top > below;
  panel.classList.toggle('up', up);
  panel.style.minWidth = `${at.width}px`;
  panel.style.maxHeight = `${Math.max(120, up ? at.top - 16 : below)}px`;
  panel.style.left = `${Math.max(8, Math.min(at.left, innerWidth - panel.offsetWidth - 8))}px`;
  if (up) panel.style.bottom = `${innerHeight - at.top + 6}px`; else panel.style.top = `${at.bottom + 6}px`;
}

function showList(select, button) {
  open = { select, button };
  button.scrollIntoView({ block: 'nearest' });
  panel.replaceChildren(...[...select.options].map((option, i) => {
    const row = document.createElement('div');
    row.id = `choice${i}`;
    row.className = 'choice';
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', option.selected);
    row.lang = option.value;
    row.innerHTML = `<span></span>${use('check')}`;
    row.firstChild.textContent = option.textContent;
    return row;
  }));
  panel.setAttribute('aria-label', name(select));
  (button.closest('dialog') || document.body).append(panel);
  panel.showPopover();
  place(button);
  button.setAttribute('aria-expanded', true);
  panel.focus({ preventScroll: true });
  show(select.selectedIndex);
}

const name = (select) => select.getAttribute('aria-label') || select.closest('label')?.querySelector('span:not(.picker *)')?.textContent || '';

// Shows the value the <select> has now. Call it after setting the value or the page's language.
export function showChoice(select) {
  const button = select.previousElementSibling;
  const option = select.selectedOptions[0];
  const words = button.querySelector('.chosen');
  words.textContent = option?.textContent || '';
  words.lang = option?.value || '';
  button.setAttribute('aria-label', `${name(select)}: ${words.textContent}`);
}

export function dropdown(select) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'picker';
  button.innerHTML = `${select.dataset.icon ? use(select.dataset.icon) : ''}<span class="chosen"></span>${use('down')}`;
  button.setAttribute('aria-haspopup', 'listbox');
  button.setAttribute('aria-expanded', false);
  button.setAttribute('aria-controls', panel.id);
  select.before(button);
  select.hidden = true;
  button.addEventListener('click', () => (open?.button === button ? close() : (close(false), showList(select, button))));
  button.addEventListener('keydown', (e) => {
    if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    showList(select, button);
  });
  select.addEventListener('change', () => showChoice(select));
  showChoice(select);
  return select;
}

panel.addEventListener('pointermove', (e) => {
  const i = [...panel.children].indexOf(e.target.closest('.choice'));
  if (i >= 0 && i !== active) show(i);
});
panel.addEventListener('click', (e) => {
  const i = [...panel.children].indexOf(e.target.closest('.choice'));
  if (i >= 0) pick(i);
});
panel.addEventListener('keydown', (e) => {
  const steps = { ArrowDown: active + 1, ArrowUp: active - 1, Home: 0, End: Infinity, PageDown: active + 5, PageUp: active - 5 };
  if (e.key in steps) show(steps[e.key]);
  else if (e.key === 'Enter' || (e.key === ' ' && !typed)) pick(active);
  else if (e.key === 'Escape') close();
  else if (e.key === 'Tab') return close();
  else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { // type a name, in English or its own letters
    typed = Date.now() - typedAt > 900 ? e.key : typed + e.key;
    typedAt = Date.now();
    const i = [...open.select.options].findIndex((o) => [o.textContent, english.of(o.value.slice(0, 2))].some((n) => n.toLowerCase().startsWith(typed.toLowerCase())));
    if (i >= 0) show(i);
  } else return;
  e.preventDefault();
  e.stopPropagation();
});
addEventListener('pointerdown', (e) => {
  if (!open || panel.contains(e.target) || open.button.contains(e.target)) return;
  close(false);
  if (!panel.classList.contains('sheet-up')) return;
  // a tap beside the sheet only closes it: it does not also press what lies under it
  const swallow = (tap) => { tap.preventDefault(); tap.stopPropagation(); };
  addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => removeEventListener('click', swallow, true), 500);
}, true);
addEventListener('resize', () => close(false));
addEventListener('hashchange', () => close(false));
