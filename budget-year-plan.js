function monthOfPlan(rows, year, month) {
  const period = year + '-' + String(month).padStart(2, '0');
  const [header, ...body] = rows;
  const column = header?.indexOf(period);
  if (!Number.isInteger(column) || column < 2 || column > 13) throw Error('Brak miesiąca w planie.');
  function amount(row) {
    const value = row?.[column];
    if (typeof value !== 'number' || !Number.isFinite(value)) throw Error('Niekompletna kwota w planie.');
    return value;
  }
  function total(key) {
    const found = body.filter(row => row[15] === 'Plan 2027!' + key);
    if (found.length !== 1) throw Error('Niekompletne podsumowanie planu.');
    return amount(found[0]);
  }
  const categories = body.filter(row => row[0] === 'Kategoria').map(row => ({
    name: String(row[1]), value: amount(row),
    limits: body.filter(detail => detail[0] === row[1]).map(detail => ({name: String(detail[1]), value: amount(detail)}))
  }));
  const expenses = total(21);
  if (!categories.length || Math.abs(categories.reduce((s, row) => s + row.value, 0) - expenses) > 0.005) {
    throw Error('Kategorie nie sumują się do planu miesiąca.');
  }
  return {income:total(9), expenses, remainder:total(27), categories};
}

export {monthOfPlan};

// Used only when the accounting service explicitly rejects this year.
// The private plan is provided by an authenticated Sheets read, never by the static shell.
export function showYearPlan(rows, current, onArchive, onRetry, host) {
  const money = new Intl.NumberFormat('pl-PL', {style:'currency', currency:'PLN'});
  const months = new Intl.DateTimeFormat('pl-PL', {month:'long', year:'numeric', timeZone:'UTC'});
  const make = (tag, text) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const dialog = make(host ? 'section' : 'dialog');
  dialog.id = 'budget-year-plan';
  if (host) dialog.className = 'budget-year-inline';
  dialog.setAttribute('aria-labelledby', 'year-plan-title');
  const style = make('style');
  style.textContent = '#budget-year-plan{box-sizing:border-box;width:min(36rem,100%);max-width:100%;max-height:95dvh;padding:1.2rem;border:1px solid #d5ded6;border-radius:1rem;background:#fffefa;color:#19392d;font:inherit}#budget-year-plan.budget-year-inline{width:100%;max-width:760px;margin:0 auto;max-height:none;overflow:visible}#budget-year-plan::backdrop{background:#f7f7f1}#budget-year-plan h1{font-size:1.6rem;margin:0 0 .7rem}#budget-year-plan select,#budget-year-plan button{font:inherit;padding:.6rem;border:1px solid #cbd9ce;border-radius:.5rem;background:white;color:inherit}#budget-year-plan summary,#budget-year-plan .plan-line{display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:.65rem 0}#budget-year-plan details{border-top:1px solid #dbe3da}#budget-year-plan details .plan-line{font-size:.92em;padding-left:.8rem}#budget-year-plan strong{white-space:nowrap}#budget-year-plan footer{display:flex;gap:.5rem;flex-wrap:wrap;margin-top:1em}';
  const title = make('h1', 'Budżet 2027');
  title.id = 'year-plan-title';
  const select = make('select');
  select.setAttribute('aria-label', 'Miesiąc planu');
  for (let month = 1; month <= 12; month++) {
    const opt = make('option', months.format(new Date(Date.UTC(current.year, month-1, 15))));
    opt.value = String(month);
    select.append(opt);
  }
  select.value = String(current.month);
  const content = make('section');
  const actions = make('footer');
  let hidden = true;
  try { hidden = localStorage.getItem('budget-hide-amounts') === '1'; } catch {}
  const privacy = make('button', hidden ? 'Pokaż kwoty' : 'Ukryj kwoty');
  privacy.type = 'button';
  privacy.onclick = () => {
    hidden = !hidden;
    try { localStorage.setItem('budget-hide-amounts',hidden ? '1' : '0'); } catch {}
    privacy.textContent = hidden ? 'Pokaż kwoty' : 'Ukryj kwoty';
    render();
  };
  for (const [label, action] of [['Grudzień 2026',onArchive],['Odśwież wykonanie',onRetry]]) {
    const b = make('button', label);
    b.type = 'button';
    b.onclick = () => { if (!host) { dialog.close(); dialog.remove(); } action(); };
    actions.append(b);
  }
  const line = (tag,label,value) => {
    const node = make(tag);
    node.className = 'plan-line';
    node.append(make('span',label),make('strong',hidden ? '•••' : money.format(value)));
    return node;
  };
  const goals=make('button','Oszczędności i kredyty · plan i wykonanie');
  goals.type='button';
  goals.dataset.monthlyGoals='savings';
  function render() {
    goals.dataset.period=current.year+'-'+select.value.padStart(2,'0');
    const plan = monthOfPlan(rows,current.year,Number(select.value));
    content.replaceChildren(line('div','Planowane wpływy',plan.income),
      line('div','Planowane wydatki z rezerwą',plan.expenses),
      line('div','Do dyspozycji przed projektem mieszkania',plan.remainder),
      goals,make('h2','Limity kategorii'));
    for (const category of plan.categories) {
      const details = make('details');
      details.append(line('summary',category.name,category.value));
      for (const item of category.limits) details.append(line('div',item.name,item.value));
      content.append(details);
    }
  }
  render();
  select.onchange = render;
  dialog.append(style,title,select,privacy,make('p','Widok planu. Wykonanie 2027 nie jest jeszcze dostępne; nie pokazujemy niepotwierdzonych sald miesiąca.'),actions,content);
  dialog.addEventListener('cancel',e => e.preventDefault());
  document.getElementById(dialog.id)?.remove();
  if (host) host.replaceChildren(dialog);
  else { document.body.append(dialog); dialog.showModal(); }
  return dialog;
}
