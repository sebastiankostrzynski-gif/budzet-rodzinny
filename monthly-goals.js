const groups = {
  savings: [
    ['IKZE rodziców', 32, 'retirement'],
    ['Oszczędności dzieci', 30, 'children'],
    ['Oszczędności ogólne', 33, 'generalSavings']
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
    generalSavings:{value:recorded('settled', [/^odłożono na oszczędności$/])}
  };
}

function el(tag, text) {
  const node=document.createElement(tag);
  if (text!==undefined) node.textContent=text;
  return node;
}

const percent = new Intl.NumberFormat('pl-PL', {maximumFractionDigits:1});
const monthName = period => new Date(period+'-15T12:00:00Z').toLocaleDateString('pl-PL',{month:'long',year:'numeric',timeZone:'Europe/Warsaw'});

export function goalSummary(entries, actual) {
  const plan=entries.reduce((sum,row)=>sum+row.plan,0);
  const known=entries.filter(row=>Number.isSafeInteger(actual[row.id]?.value));
  const conflict=entries.some(row=>actual[row.id]?.conflict);
  const paid=conflict || !known.length ? null : known.reduce((sum,row)=>sum+actual[row.id].value,0);
  return {plan,paid,partial:known.length<entries.length,conflict};
}

export function paintMonthlyGoal(host,snapshot,group,period,{hidden=false,today=warsawMonth()}={}) {
  const entries=monthTargets(snapshot.plan,period,group);
  const actual=actualForMonth(snapshot.grid,snapshot.splits,period);
  const future=period>today;
  const savings=group==='savings';
  const overall=goalSummary(entries,actual);
  const money=n=>hidden?'••••':currency.format(n/100);
  const fraction=future||!overall.plan||overall.paid===null ? null : overall.paid/overall.plan;
  const pct=fraction===null?'—':percent.format(fraction*100)+'%';
  const wasOpen=host.querySelector('details')?.open || false;
  const heading=el('h2',savings?'Wpłaty w tym miesiącu':'Raty i nadpłaty w tym miesiącu');
  const date=el('small',monthName(period));
  const details=el('details'), summary=el('summary');
  const dial=el('span');dial.className='goal-dial';dial.setAttribute('aria-hidden','true');
  dial.style.setProperty('--goal-fill',(hidden?0:Math.min(100,Math.max(0,(fraction||0)*100)))+'%');
  dial.append(el('b',hidden?'••••':pct));
  const caption=el('span');caption.className='goal-caption';
  const confirmed=overall.partial?'Potwierdzono':savings?'Odłożono':'Spłacono';
  caption.append(el('small',future || overall.paid===null?'Plan miesiąca':confirmed),
    el('strong',money(future || overall.paid===null?overall.plan:overall.paid)),
    el('small',future?'Miesiąc przed rozpoczęciem':overall.conflict?'Kwoty do uzgodnienia':overall.paid===null?'Brak potwierdzonego wykonania':'z '+money(overall.plan)+' w planie'));
  if(!future && overall.paid!==null && !overall.plan)caption.append(el('small','Brak zaplanowanej kwoty'));
  const cue=el('span','Szczegóły');cue.className='goal-cue';
  summary.append(dial,caption,cue);
  details.append(summary);
  function line(label,rows){
    const part=goalSummary(rows,actual);
    const line=el('div');line.className='goal-line';
    const value=el('span');
    const status=part.conflict?'Do uzgodnienia':part.paid===null?'Brak potwierdzenia':money(part.paid);
    value.append(el('b',future?money(part.plan):status),el('small',future?'Plan': 'Plan · '+money(part.plan)));
    line.append(el('span',label),value);
    return line;
  }
  for(const row of entries)details.append(line(row.name,[row]));
  details.open=wasOpen;
  host.dataset.goalGroup=group;
  host.replaceChildren(heading,date,details);
  if(!savings){
    const installments=entries.filter(row=>row.id!=='extra');
    const extra=entries.filter(row=>row.id==='extra');
    for(const [label,rows] of [['Raty obowiązkowe',installments],['Nadpłata hipoteki',extra]]){
      const section=line(label,rows);
      const part=goalSummary(rows,actual);
      if(!future && !part.partial && !part.conflict && part.plan>0 && part.paid>=part.plan){
        section.firstChild.append(el('small','Plan wykonany'));
      } else if(!future && !part.partial && part.paid!==null && part.paid<part.plan){
        section.firstChild.append(el('small','Pozostało '+money(part.plan-part.paid)));
      } else if(!future && part.partial && part.paid!==null){
        section.firstChild.append(el('small','Częściowe dane'));
      }
      host.append(section);
    }
  }
  if(!future && (snapshot.unavailable || (overall.partial && overall.paid!==null))){
    const note=el('small',snapshot.unavailable?'Część danych o wykonaniu jest niedostępna.':'Podsumowanie obejmuje potwierdzone wpłaty. Szczegóły pokazują brakujące dane.');
    note.className='goal-note';host.append(note);
  }
  if(!hidden && !future && fraction!==null){
    const spoken=el('span',pct+' miesięcznego planu.');spoken.className='sr-only';summary.prepend(spoken);
  }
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
  const body=el('div');body.className='goal-panel';body.setAttribute('aria-live','polite');dialog.append(style,head,bar,body);
  let snapshot, version=0;
  function paint() {
    if(!session()){dialog.close();return;}
    privacy.textContent=hidden?'Pokaż kwoty':'Ukryj kwoty';
    if(!snapshot)return;
    try {
      paintMonthlyGoal(body,snapshot,tabs.value,month.value,{hidden});
    } catch {
      body.textContent='Brak potwierdzonego planu dla wybranego miesiąca.';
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
  month.onchange=tabs.onchange=()=>{body.replaceChildren();paint();};refresh.onclick=load;
  document.body.append(dialog);dialog.showModal();
  window.addEventListener('budget-reserve-lock',dismiss);
  end=setInterval(()=>{if(!session())dismiss();},1000);
  paint();load();
}
