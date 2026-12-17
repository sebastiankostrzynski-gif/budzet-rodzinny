'use strict';

// Searchable category choice used by both the iPhone app and the income editor.
// This widget only picks a string key; posting, balances and validation stay unchanged.
const IncomeCategorySearch = (() => {
  let nextId = 0;
  let activeClose = null;
  document.addEventListener('pointerdown', event => {
    if (activeClose && !event.target.closest?.('.income-category-search')) activeClose();
  });
  const normalize = value => String(value || '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[łŁ]/g, 'l')
    .toLowerCase().replace(/\s+/g, ' ').trim();
  const labelOf = value => String(value || '').replace(/^T\d+\s+/, '').trim();

  function create(categories, initialValue = '', onChange = () => {}) {
    const entries = [...new Set(categories || [])].filter(Boolean)
      .map(value => ({value, label: labelOf(value)}));
    const root = document.createElement('div');
    root.className = 'income-category-search';
    const id = 'income-category-search-' + (++nextId);
    const label = document.createElement('label');
    label.htmlFor = id;
    label.textContent = 'Rodzaj wpływu';
    const input = document.createElement('input');
    input.id = id;
    input.type = 'search';
    input.placeholder = 'Szukaj: zwrot, sprzedaż, ZUS, premia…';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-label', 'Szukaj kategorii wpływu');
    const list = document.createElement('div');
    list.id = id + '-options';
    list.className = 'income-category-options';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', 'Pasujące kategorie wpływu');
    list.hidden = true;
    input.setAttribute('aria-controls', list.id);
    root.append(label, input, list);

    const previous = entries.find(e => e.value === initialValue);
    let chosen = previous ? previous.value : '';
    input.value = previous?.label || '';
    let open = false, matches = [], active = 0;

    function close() {
      open = false;
      if (activeClose === close) activeClose = null;
      list.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
    }
    function choose(entry) {
      chosen = entry.value;
      input.value = entry.label;
      close();
      onChange(chosen);
    }
    function draw() {
      const query = normalize(input.value);
      matches = entries.filter(e => !query || (normalize(e.label).includes(query) ||
        (/→ - 800\+$/.test(e.value) && ['zus','zus 800+', '800 plus','świadczenie wychowawcze'].some(alias=>normalize(alias).startsWith(query)))));
      if (query) matches.sort((a, b) => Number(normalize(b.label).startsWith(query)) - Number(normalize(a.label).startsWith(query)));
      matches = matches.slice(0, 9);
      active = Math.min(active, Math.max(0, matches.length - 1));
      list.replaceChildren();
      if (!matches.length) {
        const empty = document.createElement('p');
        empty.className = 'income-category-empty';
        empty.textContent = 'Nie znaleziono kategorii. Spróbuj innego słowa.';
        list.append(empty);
      }
      matches.forEach((entry, i) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.id = id + '-option-' + i;
        button.className = 'income-category-option';
        button.setAttribute('role', 'option');
        button.setAttribute('aria-selected', String(i === active));
        button.textContent = entry.label;
        button.addEventListener('pointerenter', () => {active = i; highlight();});
        button.addEventListener('click', () => choose(entry));
        list.append(button);
      });
      list.hidden = !open;
      input.setAttribute('aria-expanded', String(open));
      highlight();
    }
    function highlight() {
      const buttons = list.querySelectorAll('.income-category-option');
      buttons.forEach((b, i) => {
        b.classList.toggle('is-active', i === active);
        b.setAttribute('aria-selected', String(i === active));
      });
      if (open && buttons[active]) input.setAttribute('aria-activedescendant', buttons[active].id);
      else input.removeAttribute('aria-activedescendant');
    }
    input.addEventListener('focus', () => {if (activeClose && activeClose !== close) activeClose(); activeClose = close; open = true; active = 0; draw();});
    input.addEventListener('input', () => {
      chosen = ''; // Typing after a choice requires selecting a real category again.
      onChange(chosen);
      open = true;
      activeClose = close;
      active = 0;
      draw();
    });
    input.addEventListener('keydown', e => {
      if (e.key === 'Escape' && open) {e.preventDefault(); close(); return;}
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!open) {open = true; draw();}
        else if (matches.length) {active = (active + (e.key === 'ArrowDown' ? 1 : matches.length - 1)) % matches.length; highlight();}
      }
      if (e.key === 'Enter' && open && matches[active]) {
        e.preventDefault();
        choose(matches[active]);
      }
    });
    root.addEventListener('focusout', event => {
      if (event.relatedTarget && !root.contains(event.relatedTarget)) close();
    });
    return {element: root, select(value){const entry=entries.find(e=>e.value===value);if(entry)choose(entry);}, get value() {return chosen;}, focus() {input.focus();}};
  }
  return {create};
})();
