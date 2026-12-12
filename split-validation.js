'use strict';

// Both expense editors use the same checks at render time and on submission.
// Point to the first incomplete control in each part, in form order.
const SplitValidation = (() => {
  function issue(p, amount, existingOnly) {
    if (!p.sheetName) return ['sheet', 'Wybierz kategorię'];
    if (existingOnly && p.mode !== 'EXISTING_ROW') return ['mode', 'Wybierz istniejącą pozycję budżetu'];
    if (p.mode === 'EXISTING_ROW') {
      if (!p.targetManualKey) return ['target', 'Wybierz pozycję budżetu'];
    } else if (p.mode === 'NEW_ROW') {
      if (/^T10\b/.test(p.sheetName) && !p.t10Section) return ['dance', 'Wybierz część Tańca Julki'];
      if (/^T12\b/.test(p.sheetName)) {
        if (!p.t12Section) return ['type', 'Wybierz rodzaj zakupu'];
        if (p.t12Section === 'CLOTHES' && !p.person) return ['person', 'Wybierz, dla kogo jest ubranie'];
      }
      if (!p.description?.trim()) return ['description', 'Wpisz, co kupiono'];
    } else return ['mode', 'Wybierz, gdzie zapisać'];
    if (!Number.isSafeInteger(amount) || amount <= 0) return ['amount', 'Wpisz poprawną kwotę'];
  }

  function bind({items, result, save, parseCents, money, total, existingOnly, getParts}) {
    const hints = document.createElement('div');
    hints.className = 'split-hints';
    hints.setAttribute('role', 'status');
    hints.setAttribute('aria-live', 'polite');
    hints.setAttribute('aria-atomic', 'true');
    const prefix = 'split-hints-' + (++serial);
    hints.id = prefix;
    save.setAttribute('aria-describedby', prefix);
    function update(busy) {
      const parts = getParts();
      const problems = [];
      let left = total;
      if (parts.length < 2 || parts.length > 20) problems.push({text:'Wybierz od 2 do 20 części.'});
      parts.forEach((part, index) => {
        const amount = parseCents(part.amount);
        left -= amount || 0;
        const error = issue(part, amount, existingOnly);
        if (error) problems.push({index, field:error[0], text:'Część ' + (index + 1) + ' · ' + error[1]});
      });
      const ready = !problems.length && left === 0;
      const label = left > 0 ? 'Pozostało do podziału' : left < 0 ? 'Przekroczono kwotę' :
        ready ? 'Cała kwota rozpisana' : 'Kwoty się zgadzają';
      if (result.textContent !== label + money(Math.abs(left))) {
        const caption = document.createElement('span'), value = document.createElement('strong');
        caption.textContent = label;
        value.textContent = money(Math.abs(left));
        result.replaceChildren(caption, value);
      }
      result.className = 'balance' + (ready ? ' good' : left ? ' error' : '');
      save.disabled = busy || !ready;
      // Rebind on a rebuilt card, but avoid repeating live announcements while typing.
      const targets = problems.map(({index,field}) =>
        items.children[index]?.querySelector('[data-split-field="' + field + '"]'));
      const messages = problems.map(p => p.text);
      if (messages.length !== hints.children.length || messages.some((msg,i) =>
          hints.children[i].textContent !== msg || targets[i]?.getAttribute('aria-describedby') !== prefix + '-' + i)) {
        for (const old of items.querySelectorAll('[data-split-field][aria-invalid]')) {
          old.removeAttribute('aria-invalid');
          old.removeAttribute('aria-describedby');
        }
        hints.replaceChildren(...messages.map((text,i) => {
          const target = targets[i];
          const link = document.createElement(target ? 'button' : 'p');
          link.textContent = text;
          link.id = prefix + '-' + i;
          if (target) {
            link.type = 'button';
            target.setAttribute('aria-invalid','true');
            target.setAttribute('aria-describedby',link.id);
            link.onclick = () => {
              target.focus({preventScroll:true});
              target.scrollIntoView({block:'center',inline:'nearest'});
            };
          }
          return link;
        }));
      }
      return ready;
    }
    return {hints, update};
  }
  let serial = 0;
  return {bind};
})();
