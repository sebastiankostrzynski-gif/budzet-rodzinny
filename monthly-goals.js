const groups = {
  savings: [
    ['IKZE rodziców', 32, 'retirement'],
    ['Oszczędności dzieci', 30, 'children'],
    ['Fundusz na przeprowadzkę', 33, 'moving']
  ],
  loans: [
    ['Rata hipoteczna', 22, 'mortgage'],
    ['Nadpłata hipoteki', 29, 'extra'],
    ['Rata za sprzęt', 23, 'equipment'],
    ['Rata za iPhone’a', 24, 'phone']
  ]
};

const currency = new Intl.NumberFormat('pl-PL', {style:'currency', currency:'PLN'});
const warsawMonth = () => new Intl.DateTimeFormat('sv-SE', {
  year:'numeric', month:'2-digit', timeZone:'Europe/Warsaw'
}).format(new Date());
const normalize = s => String(s || '').trim().toLocaleLowerCase('pl').replace(/[–—]/g,'-').replace(/\s+/g,' ');

function headerMonth(v) {
  if (Number.isInteger(v) && v > 0 && v < 100000) return new Date((v-25569)*86400000).toISOString().slice(0,7);
  return /^\d{4}-\d{2}(-01)?$/.test(v) ? v.slice(0,7) : '';
}

export function monthTargets(plan, period, group) {
  const columns = (plan[0] || []).flatMap((value,i) => value === period ? [i] : []);
  if (columns.length !== 1 || columns[0] < 2 || columns[0] > 13) throw Error('Brak miesiąca w planie.');
  return groups[group].map(([name, row, id]) => {
    const matches = plan.filter(r => r[15] === 'Limity!'+row);
    const value = matches[0]?.[columns[0]];
    if (matches.length !== 1 || !Number.isFinite(value) || value < 0) throw Error('Brak potwierdzonego limitu: '+name);
    return {name, id, plan:Math.round(value*100)};
  });
}

// Read only the execution block and the separate monthly settlement. The same
// loan labels also appear in the budget block, with planned amounts.
export function actualForMonth(grid, splits, period) {
  const column = (grid[0] || []).flatMap((v,i) => i>0 && headerMonth(v)===period ? [i] : []);
  const rows = grid.map(r => normalize(r[0]));
  const divider = rows.indexOf('budżet');
  const settled = rows.indexOf('rozliczenie miesiąca', divider+1);
  function recorded(section, patterns) {
    if (column.length!==1 || divider<1 || settled<=divider) return null;
    const block = section==='settled' ? grid.slice(settled+1) : grid.slice(1,divider);
    let sum=0, populated=false;
    for (const match of patterns) {
      const found=block.filter(r=>match.test(normalize(r[0])));
      if (found.length!==1) return null;
      const value=found[0][column[0]];
      if (value==null || value==='') continue;
      if (!Number.isFinite(value)) return null;
      sum+=Math.round(value*100);
      populated=true;
    }
    return populated ? sum : null;
  }
  function splitSum(loan, bank, extra) {
    const posted=new Map();
    for (const [month,label,id,capital,interest] of splits) {
      if (month!==period || id!==loan) continue;
      if (extra) {
        const match=/^mBank · nadpłata (\d{4}-\d{2})-\d{2} · (.+)$/.exec(label);
        if (!match || match[1]!==period) continue;
      } else if (label!==bank) continue;
      if (!Number.isSafeInteger(capital) || !Number.isSafeInteger(interest) || capital<0 || interest<0 || posted.has(label)) return {conflict:true};
      posted.set(label,capital+interest);
    }
    return {value:posted.size ? [...posted.values()].reduce((a,b)=>a+b,0) : null};
  }
  const combine=(amount, split)=>{
    if (split.conflict || (amount!==null && split.value!==null && amount!==split.value)) return {conflict:true};
    return {value:amount ?? split.value};
  };
  return {
    mortgage:combine(recorded('paid', [/^- hipoteczny\b/]),splitSum('hipoteka','mBank',false)),
    extra:combine(recorded('settled', [/^nadpłata kredytu$/]),splitSum('hipoteka','mBank',true)),
    equipment:combine(recorded('paid', [/^- rata kredytu alior$/]),splitSum('sprzet','Alior',false)),
    phone:{value:recorded('paid', [/^- kredyt iphone 17 pro$/])},
    retirement:{value:recorded('settled', [/^emerytura - ikze seba$/, /^emerytura - ikze ewa$/])},
    children:{value:recorded('settled', [/^kapitał na start dzieci - etf julka$/, /^kapitał na start dzieci - etf olek$/, /^kapitał na start dzieci - xtb etf po połowie$/])},
    moving:{value:recorded('settled', [/^fundusz na przeprowadzkę$/])}
  };
}

function el(tag, text) {
  const node=document.createElement(tag);
  if (text!==undefined) node.textContent=text;
  return node;
}

export function showMonthlyGoals(group, initial, read, session) {
  document.getElementById('monthly-goals')?.close();
  const dialog=el('dialog');
  dialog.id='monthly-goals';
  dialog.setAttribute('aria-labelledby','monthly-goals-title');
  const style=el('style',`
    #monthly-goals{box-sizing:border-box;width:min(34rem,100%);max-width:100%;max-height:92dvh;overflow:auto;padding:1rem;border:1px solid #d5ded6;border-radius:1rem;background:#fffefa;color:#19392d;font:inherit}
    #monthly-goals::backdrop{background:rgba(30,40,40,.35)}
    #monthly-goals header,#monthly-goals .goal-actions{display:flex;align-items:center;justify-content:space-between;gap:.5rem;flex-wrap:wrap}
    #monthly-goals button,#monthly-goals select{font:inherit;color:inherit;background:#fff;border:1px solid #bccbc5;border-radius:.65rem;min-height:44px;padding:.5rem .65rem}
    #monthly-goals h2{margin:.4rem 0}#monthly-goals h3{margin:.85rem 0 .45rem}
    #monthly-goals section{border-top:1px solid #d6dfdb;padding:.25rem 0 .75rem}
    #monthly-goals dl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.3rem;margin:0}
    #monthly-goals dt{font-size:.8rem;color:#425853}#monthly-goals dd{margin:.25rem 0;font-weight:650;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
    #monthly-goals small{display:block;color:#465b54}#monthly-goals .goal-total{font-weight:650}
  `);
  const heading=el('h2','Plan i wykonanie 2027');heading.id='monthly-goals-title';
  const close=el('button','Zamknij');close.onclick=()=>dialog.close();
  const head=el('header');head.append(heading,close);
  const tabs=el('select');tabs.setAttribute('aria-label','Rodzaj planu');
  tabs.add(new Option('Oszczędności','savings'));tabs.add(new Option('Kredyty','loans'));tabs.value=group==='loans'?'loans':'savings';
  const month=el('select');month.setAttribute('aria-label','Miesiąc');
  for(let n=1;n<=12;n++){
    const date=new Date(Date.UTC(2027,n-1,15));
    month.add(new Option(date.toLocaleDateString('pl-PL',{month:'long',year:'numeric',timeZone:'UTC'}),date.toISOString().slice(0,7)));
  }
  month.value=/^2027-(0[1-9]|1[0-2])$/.test(initial)?initial:'2027-01';
  let hidden=true;
  try{hidden=localStorage.getItem('budget-hide-amounts')==='1';}catch{}
  const privacy=el('button');const refresh=el('button','Odśwież');
  const bar=el('div');bar.className='goal-actions';bar.append(tabs,month,privacy,refresh);
  const body=el('div');body.setAttribute('aria-live','polite');dialog.append(style,head,bar,body);
  let snapshot, version=0;
  function paint() {
    if(!session()){dialog.close();return;}
    privacy.textContent=hidden?'Pokaż kwoty':'Ukryj kwoty';
    if(!snapshot)return;
    const future=month.value>warsawMonth();
    const entries=monthTargets(snapshot.plan,month.value,tabs.value);
    const actual=actualForMonth(snapshot.grid,snapshot.splits,month.value);
    const money=n=>hidden?'•••':currency.format(n/100);
    const total=entries.reduce((s,r)=>s+r.plan,0);
    const title=el('p','Plan miesiąca · '+money(total));title.className='goal-total';
    body.replaceChildren(title);
    if(future)body.append(el('p','Zaplanowane. Wykonanie pojawi się po rozpoczęciu miesiąca.'));
    for(const entry of entries){
      const section=el('section'),dl=el('dl');
      const result=actual[entry.id], paid=future?null:result.value;
      const delta=paid==null?null:entry.plan-paid;
      const cols=[['Plan',money(entry.plan)],['Wykonano',paid==null?'—':money(paid)],[delta<0?'Ponad plan':'Pozostało',delta==null?'—':money(Math.abs(delta))]];
      for(const [label,value] of cols){const c=el('div');c.append(el('dt',label),el('dd',value));dl.append(c);}
      section.append(el('h3',entry.name),dl);
      if(!future && paid==null) section.append(el('small',result.conflict?'Kwoty do uzgodnienia':snapshot.unavailable?'Nie udało się odczytać pełnego wykonania':entry.id==='moving'?'Brak wpłaty oznaczonej na przeprowadzkę':'Brak potwierdzonego wykonania'));
      body.append(section);
    }
  }
  async function load(){
    const seq=++version;
    snapshot=null;body.textContent='Pobieram plan i wykonanie…';refresh.disabled=true;
    try{
      const data=await read();
      if(seq!==version || !dialog.open)return;
      snapshot=data;paint();
    }catch{if(seq===version && dialog.open)body.textContent='Nie udało się odczytać planu. Spróbuj odświeżyć.';}
    finally{if(seq===version)refresh.disabled=false;}
  }
  const dismiss=()=>dialog.close();
  let end;
  dialog.addEventListener('close',()=>{version++;clearInterval(end);window.removeEventListener('budget-reserve-lock',dismiss);dialog.remove();},{once:true});
  privacy.onclick=()=>{hidden=!hidden;paint();};
  month.onchange=tabs.onchange=paint;refresh.onclick=load;
  document.body.append(dialog);dialog.showModal();
  window.addEventListener('budget-reserve-lock',dismiss);
  end=setInterval(()=>{if(!session())dismiss();},1000);
  paint();load();
}
