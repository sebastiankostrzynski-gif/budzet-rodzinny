function monthOfPlan(rows, year, month) {
  const period = year + '-' + String(month).padStart(2, '0');
  const [header, ...body] = rows || [];
  const column = header?.indexOf(period);
  if (!Number.isInteger(column) || column < 2 || column > 13) throw Error('Brak miesiąca w planie.');
  const amount = row => {
    const value = row?.[column];
    if (typeof value !== 'number' || !Number.isFinite(value)) throw Error('Niekompletna kwota w planie.');
    return value;
  };
  const total = key => {
    const found = body.filter(row => row[15] === 'Plan 2027!' + key);
    if (found.length !== 1) throw Error('Niekompletne podsumowanie planu.');
    return amount(found[0]);
  };
  const categories = body.filter(row => row[0] === 'Kategoria').map(row => ({
    name:String(row[1]), value:amount(row),
    limits:body.filter(detail=>detail[0]===row[1]).map(detail=>({name:String(detail[1]),value:amount(detail)}))
  }));
  const expenses=total(21);
  const cents = n=>Math.round(n*100);
  if (!categories.length || categories.reduce((s,r)=>s+cents(r.value),0)!==cents(expenses) ||
    categories.some(c=>c.limits.reduce((s,r)=>s+cents(r.value),0)!==cents(c.value)))
    throw Error('Kategorie nie sumują się do planu miesiąca.');
  return {income:total(9),expenses,remainder:total(27),categories};
}
export {monthOfPlan};

export function monthOfExecution(rows,year,month,plan) {
  const key=year+'-'+String(month).padStart(2,'0');
  const empty={state:'unavailable',income:null,expenses:null,allocations:null,categories:[]};
  if(!Array.isArray(rows)||rows[0]?.[0]!=='WYKONANIE 2027'||rows[2]?.[0]!=='Rodzaj')return empty;
  const col=rows[2].indexOf(key);
  if(col<2||col>13)return empty;
  const errors=rows[3]?.[col];
  if(errors!==0)return {...empty,state:'error'};
  const get=(type,label,start=4,end=rows.length)=>{
    const matches=rows.slice(start,end).filter(r=>r[0]===type&&r[1]===label);
    if(matches.length!==1)throw Error('Niepełny odczyt wykonania');
    const v=matches[0][col];
    if(v===''||v==null)return null;
    if(typeof v!=='number'||!Number.isFinite(v))throw Error('Błąd wykonania');
    return v;
  };
  try{
    const income=get('WPŁYW','Łącznie wpływy',4,10),expenses=get('WYDATEK','Wydatki z rezerwą',4,10);
    const categories=plan.categories.map(c=>({name:c.name,actual:get('WYDATEK',c.name,10,40),
      limits:c.limits.map(l=>({name:l.name,actual:get('WYDATEK',l.name,40,103)}))}));
    const allocations=rows.slice(4).filter(r=>r[0]==='ALOKACJA').map(r=>get('ALOKACJA',r[1]));
    const all=[income,expenses,...categories.flatMap(c=>[c.actual,...c.limits.map(l=>l.actual)]),...allocations];
    if(all.every(v=>v===null))return {...empty,state:'empty',categories};
    if(all.some(v=>v===null))return {...empty,state:'error'};
    const cents=n=>Math.round(n*100);
    if(categories.reduce((s,c)=>s+cents(c.actual),0)!==cents(expenses) ||
       categories.some(c=>c.limits.reduce((s,l)=>s+cents(l.actual),0)!==cents(c.actual)))return {...empty,state:'error'};
    return {state:'partial',income,expenses,allocations:allocations.reduce((s,n)=>s+cents(n),0)/100,categories};
  }catch{return {...empty,state:'error'};}
}

function isoDay(v){
  if(typeof v==='number'&&Number.isInteger(v)&&v>40000&&v<70000)return new Date(Date.UTC(1899,11,30)+v*86400000).toISOString().slice(0,10);
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return null;
  const t=Date.parse(v+'T00:00:00Z');return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===v?v:null;
}
export function alertEvidence(rows){
  if(!Array.isArray(rows)||rows[1]?.[0]!=='ID Gmail'||rows[1]?.[17]!=='Data księgowania z maila')return null;
  const map=new Map();
  for(const row of rows.slice(2)){
    const id=String(row[0]||'');if(!id)continue;
    const event={id,received:String(row[1]||''),inferred:isoDay(row[2]),date:isoDay(row[17]),
      account:String(row[5]||'Nieustalone konto'),kind:String(row[3]||''),direction:String(row[4]||''),
      cents:Number.isSafeInteger(row[6])&&row[6]>=0?row[6]:null,currency:String(row[7]||''),
      balanceCents:Number.isSafeInteger(row[12])?row[12]:null,description:String(row[11]||'Alert bankowy'),status:String(row[13]||'Brak statusu'),conflict:false};
    const old=map.get(id);
    if(old){old.conflict=true;}
    else map.set(id,event);
  }
  return [...map.values()].sort((a,b)=>b.received.localeCompare(a.received)||a.id.localeCompare(b.id));
}

const money = new Intl.NumberFormat('pl-PL',{style:'currency',currency:'PLN'});
const months = new Intl.DateTimeFormat('pl-PL',{month:'long',year:'numeric',timeZone:'UTC'});
const make=(tag,t,cl)=>{const n=document.createElement(tag);if(t!==undefined)n.textContent=t;if(cl)n.className=cl;return n;};
const CSS=`
#budget-year-plan{box-sizing:border-box;width:min(760px,100%);margin:0 auto;color:#19392d;font:inherit;max-width:100%;padding:0 12px 40px}
#budget-year-plan:not(.budget-year-inline){border:1px solid #d5ded6;border-radius:20px;background:#f7f6f0;max-height:92dvh;overflow:auto;padding:16px}
#budget-year-plan .y-top{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:0 0 16px}
#budget-year-plan h1{font-size:clamp(24px,6vw,32px);line-height:1.15;margin:0}
#budget-year-plan h2{font-size:21px;margin:24px 0 12px;color:#153a2b}
#budget-year-plan button,#budget-year-plan select{font:inherit;padding:10px 12px;border:1px solid #cbd9ce;border-radius:12px;background:#fffefa;color:#19392d}
#budget-year-plan .y-hero{background:linear-gradient(140deg,#104432,#0d6248);color:#fffefa;padding:23px;border-radius:24px;box-shadow:0 10px 24px #163c2920}
#budget-year-plan .y-hero p,#budget-year-plan .y-card p{margin:0 0 8px}
#budget-year-plan .y-hero strong{display:block;font-size:clamp(27px,8vw,42px);line-height:1.1;margin:7px 0 12px;letter-spacing:-.7px}
#budget-year-plan .y-hero small{display:block;opacity:.9;line-height:1.4}
#budget-year-plan .y-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:12px}
#budget-year-plan .y-card,#budget-year-plan details.y-category,#budget-year-plan .y-alert{border:1px solid #dadccf;background:#fffefa;border-radius:18px;padding:14px;min-width:0}
#budget-year-plan .y-card strong{display:block;font-size:clamp(20px,5vw,25px);overflow-wrap:anywhere;line-height:1.2}
#budget-year-plan .y-card small,#budget-year-plan .y-meta{color:#5d6e65;font-size:.85em;line-height:1.4}
#budget-year-plan .y-line{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin:8px 0;line-height:1.35}
#budget-year-plan .y-line strong{flex-shrink:0;text-align:right;font-size:.98em}
#budget-year-plan details.y-category{margin:10px 0}
#budget-year-plan details.y-category summary{cursor:pointer;list-style:none}
#budget-year-plan details.y-category summary::-webkit-details-marker{display:none}
#budget-year-plan .y-category-name{font-weight:750;color:#133b2a}
#budget-year-plan .y-progress{height:6px;border-radius:8px;background:#e4e6dc;margin:10px 0;overflow:hidden}
#budget-year-plan .y-progress span{display:block;height:100%;background:#359d65;border-radius:8px}
#budget-year-plan .y-detail{border-top:1px solid #e8ebe5;margin-top:12px;padding-top:8px}
#budget-year-plan .y-note{background:#f8eedb;color:#654925;padding:12px 14px;border-radius:12px;font-size:.9em;line-height:1.5;margin:12px 0}
#budget-year-plan .y-actions{display:flex;gap:8px;flex-wrap:wrap;margin:14px 0}
#budget-year-plan .y-alert{margin:8px 0}
#budget-year-plan .y-alert .y-line{margin:0 0 4px}
#budget-year-plan .y-privacy{font-size:.88em}
`;
function readPrivacy(){try{return localStorage.getItem('budget-hide-amounts')==='1'}catch{return false;}}
function shell(host){
  const n=make(host?'section':'dialog');n.id='budget-year-plan';if(host)n.className='budget-year-inline';
  const style=make('style',CSS);n.append(style);
  document.getElementById(n.id)?.remove();if(host)host.replaceChildren(n);else{document.body.append(n);n.showModal();}
  return n;
}

const DECISION_HEADER=['ID Gmail','Data ISO','Rachunek','Grosze','Typ','Kategoria','Podkategoria','Zatwierdź TAK','Stan','Wynik'];
export function yearDecisionRows(rows){
  if(!Array.isArray(rows)||!DECISION_HEADER.every((h,i)=>rows[0]?.[i]===h))return null;
  return rows.slice(1).filter(r=>r[0]);
}
export function yearChoices(planRows,direction){
  const body=(planRows||[]).slice(1,56),parents=new Set(body.filter(r=>r[0]==='Kategoria').map(r=>r[1]));
  return body.filter(r=>direction==='CRDT'?r[0]==='Wpływ':direction==='DBIT'&&parents.has(r[0])).map(r=>[r[0],r[1]]);
}
export function canRequestYear(e){
  return !!e&&!e.conflict&&/^[a-f0-9]{12,32}$/.test(e.id)&&e.date?.startsWith('2027-')&&e.kind==='RACHUNEK'&&/^R[2345]$/.test(e.account)&&e.currency==='PLN'&&Number.isSafeInteger(e.cents)&&e.cents>0&&Number.isSafeInteger(e.balanceCents)&&['DBIT','CRDT'].includes(e.direction);
}
function yearDecisionForm(card,e,options){
  const existing=yearDecisionRows(options.decisions);
  if(existing===null)return;
  const previous=existing.filter(r=>String(r[0])===e.id);
  if(previous.length){
    const unique=new Set(previous.map(r=>JSON.stringify(r.slice(0,8))));
    const row=previous[previous.length-1];
    card.append(make('p',unique.size!==1?'Sprzeczne dyspozycje – do kontroli':(row[8]||'OCZEKUJE')+(row[9]?' · '+row[9]:''),'y-meta'));
    return;
  }
  if(!canRequestYear(e)||typeof options.submit!=='function')return;
  const choices=yearChoices(options.planRows,e.direction);
  if(!choices.length)return;
  const select=make('select');select.setAttribute('aria-label','Kategoria operacji');select.style.width='100%';
  const empty=make('option','Wybierz kategorię');empty.value='';select.append(empty);
  choices.forEach((v,i)=>{const o=make('option',v.join(' · '));o.value=String(i);select.append(o);});
  const label=make('label',undefined,'y-meta'),confirm=make('input');confirm.type='checkbox';label.append(confirm,document.createTextNode(' Potwierdzam: '+(e.direction==='DBIT'?'wydatek':'wpływ')+', nie przelew własny, zwrot kapitału ani wypłata gotówki.'));
  const button=make('button','Zapisz przypisanie');button.type='button';button.disabled=true;
  const status=make('p','','y-meta');let busy=false,submitted=false;
  const refresh=()=>{button.disabled=busy||submitted||!confirm.checked||select.value==='';};
  confirm.onchange=refresh;select.onchange=refresh;
  button.onclick=async()=>{
    if(busy||submitted||!confirm.checked||select.value==='')return;
    const choice=choices[Number(select.value)];if(!choice)return;
    busy=true;refresh();status.textContent='Przekazuję dyspozycję…';
    try{
      const answer=await options.submit([e.id,e.date,e.account,e.cents,e.direction==='DBIT'?'WYDATEK':'WPŁYW',...choice,'TAK']);
      submitted=true;select.disabled=true;confirm.disabled=true;status.textContent=answer||'Dyspozycja oczekuje na cykl BANK.';
    }catch(error){status.textContent=String(error?.message||'Nie udało się potwierdzić dyspozycji. Odśwież.');}
    finally{busy=false;refresh();}
  };
  const form=make('div',undefined,'y-actions');form.style.flexDirection='column';form.append(select,label,button,status);card.append(form);
}

function alertList(rows,hidden,options){
  const host=make('section');const alerts=alertEvidence(rows);
  if(alerts===null){host.append(make('p','Nie udało się potwierdzić odczytu rejestru alertów.','y-note'));return host;}
  if(!alerts.length){host.append(make('p','Brak wiadomości w tym odczycie rejestru. Nie oznacza to braku operacji.','y-meta'));return host;}
  for(const e of alerts){
    const card=make('article',undefined,'y-alert');
    const h=make('div',undefined,'y-line');const amount=e.cents===null?'—':hidden?'•••':e.currency==='PLN'?money.format(e.cents/100):(e.cents/100).toLocaleString('pl-PL')+' '+e.currency;
    h.append(make('strong',e.description+' · '+e.account),make('strong',amount));card.append(h);
    const msg=e.conflict?'Sprzeczne alerty o tym samym identyfikatorze – wymaga kontroli':
      e.date?('Data z maila: '+e.date+(e.date<'2027-01-01'?' · rozliczenie 2026':'')):
      'Brak daty księgowania w mailu – do wyjaśnienia';
    card.append(make('div',msg,'y-meta'),make('div','Otrzymano: '+(e.received.slice(0,10)||'—')+' · '+e.status,'y-meta'));
    if(options)yearDecisionForm(card,e,options);
    host.append(card);
  }
  return host;
}

export function showYearQueue(alertRows,onRetry,host,onBudget,options={}){
  const n=shell(host);let hidden=readPrivacy();const body=make('section');
  const top=make('div',undefined,'y-top');top.append(make('h1','Przypisz transakcje'));
  const b=make('button','Odśwież');b.type='button';b.onclick=onRetry;top.append(b);
  const note=make('p','Alerty z maili. Zapis zwykłych wydatków i wpływów PLN uruchamia cykl BANK. Przelewy, karta, gotówka, EUR i niepewne daty wymagają osobnego rozliczenia.','y-note');
  const back=make('button','Wróć do budżetu');back.type='button';back.onclick=onBudget;
  n.append(top,note,body,back);
  body.append(alertList(alertRows,hidden,options));
  return n;
}

export function showYearPlan(rows,current,onArchive,onRetry,host,executionRows,alertRows){
  const n=shell(host),top=make('div',undefined,'y-top'),select=make('select'),content=make('section');
  n.setAttribute('aria-labelledby','year-plan-title');
  const h=make('h1','Budżet 2027');h.id='year-plan-title';
  select.setAttribute('aria-label','Miesiąc budżetu');
  for(let m=1;m<=12;m++){const opt=make('option',months.format(new Date(Date.UTC(current.year,m-1,15))));opt.value=String(m);select.append(opt);}
  select.value=String(current.month);
  let hidden=readPrivacy();
  const privacy=make('button',hidden?'Pokaż kwoty':'Ukryj kwoty','y-privacy');privacy.type='button';privacy.onclick=()=>{hidden=!hidden;try{localStorage.setItem('budget-hide-amounts',hidden?'1':'0')}catch{}privacy.textContent=hidden?'Pokaż kwoty':'Ukryj kwoty';render();};
  top.append(h,select,privacy);n.append(top,content);
  const fmt=v=>v==null?'—':hidden?'•••':money.format(v);
  const line=(label,v)=>{const el=make('div',undefined,'y-line');el.append(make('span',label),make('strong',fmt(v)));return el;};
  const tile=(title,act,plan)=>{const node=make('article',undefined,'y-card');node.append(make('p',title),make('strong',fmt(act)),make('small','Plan: '+fmt(plan)));return node;};
  const action=(label,fn)=>{const b=make('button',label);b.type='button';b.onclick=fn;return b;};
  function render(){
    const m=Number(select.value),plan=monthOfPlan(rows,current.year,m),actual=monthOfExecution(executionRows,current.year,m,plan);
    const isPartial=actual.state==='partial';
    const hero=make('article',undefined,'y-hero');
    hero.append(make('p','Plan do dyspozycji'),make('strong',fmt(plan.remainder)),make('small','Przed projektem mieszkania · wykonanie potwierdzone osobno poniżej.'));
    const grid=make('div',undefined,'y-grid');grid.append(tile('Wpływy',actual.income,plan.income),tile('Wydatki',actual.expenses,plan.expenses));
    const note=make('p',actual.state==='error'?'Wykonanie wstrzymane: kontrola dziennika wykazała błąd lub niepełne dane.':
      isPartial?'Wykonanie częściowe – tylko potwierdzone zapisy dziennika 2027. Nie jest pełnym uzgodnieniem sald.':
      'Wykonanie niepotwierdzone. Nie pokazujemy 0 zł ani kwot z grudnia jako wykonania stycznia.','y-note');
    const actions=make('div',undefined,'y-actions');actions.append(action('Odśwież dane',onRetry),action('Grudzień 2026',onArchive));
    const goals=action('Oszczędności i kredyty · plan i wykonanie',()=>{});goals.dataset.monthlyGoals='savings';goals.dataset.period=current.year+'-'+select.value.padStart(2,'0');actions.append(goals);
    content.replaceChildren(hero,grid,note,actions,make('h2','Wydatki według kategorii'));
    const categories=plan.categories.map(c=>({...c,actual:actual.categories.find(x=>x.name===c.name)}));
    categories.sort((a,b)=>(b.actual?.actual??-1)-(a.actual?.actual??-1)||b.value-a.value);
    for(const c of categories){
      const details=make('details',undefined,'y-category'),summary=make('summary'),title=make('div',undefined,'y-line');
      title.append(make('span',c.name,'y-category-name'),make('strong',fmt(c.actual?.actual)));
      summary.append(title);
      const bar=make('div',undefined,'y-progress'),fill=make('span');
      if(c.actual?.actual!=null&&c.value>0&&!hidden){fill.style.width=Math.max(0,Math.min(100,100*c.actual.actual/c.value))+'%';if(c.actual.actual>c.value)fill.style.background='#b04936';}
      bar.append(fill);summary.append(make('div','Plan: '+fmt(c.value)+' · '+(c.actual?.actual==null?'wykonanie niepotwierdzone':'Pozostało: '+fmt(c.value-c.actual.actual)),'y-meta'),bar);details.append(summary);
      for(const l of c.limits){const item=make('div',undefined,'y-detail'),a=c.actual?.limits.find(x=>x.name===l.name)?.actual;item.append(line(l.name,a),make('div','Plan: '+fmt(l.value),'y-meta'));details.append(item);}
      content.append(details);
    }
    const alerts=alertEvidence(alertRows);
    if(m===1){const d=make('details',undefined,'y-category');d.append(make('summary','Kontrola alertów z przełomu roku'+(alerts?' · '+alerts.length:''),'y-category-name'));d.append(alertList(alertRows,hidden));content.append(d);}
  }
  select.onchange=render;render();return n;
}
