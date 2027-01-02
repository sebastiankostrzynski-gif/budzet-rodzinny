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
// The presentation label is separate from the bank evidence used for reconciliation.
export function merchantDescription(...candidates){
  for(const candidate of candidates){
    const value=String(candidate??'').trim().replace(/\s+/g,' ');
    if(!value||/^(?:alert bankowy|alert|zakup kartą|płatność kartą|operacja bankowa|brak opisu)(?:\s*·\s*R[1-5])?$/i.test(value))continue;
    if(/^(?:LIDL)(?:\s+\d+)?$/i.test(value))return 'Lidl';
    if(/^(?:JMP\s*S\.?\s*A\.?|JERONIMO\s+MARTINS(?:\s+POLSKA)?(?:\s+S\.?\s*A\.?)?|BIEDRONKA)(?:\s+\d+)?$/i.test(value))return 'Biedronka';
    return value;
  }
  return '';
}
export function alertMerchantIndex(rows){
  const found=new Map(), conflicts=new Set();
  for(const row of rows||[]){
    const id=String(row?.[0]||''), label=merchantDescription(row?.[11]);
    if(!/^[a-f0-9]{12,32}$/.test(id)||!label||conflicts.has(id))continue;
    if(found.has(id)&&found.get(id)!==label){found.delete(id);conflicts.add(id);}
    else found.set(id,label);
  }
  return found;
}
const queueAccountLabel=account=>({R1:'Karta kredytowa',R2:'Konto główne',R3:'Select',R4:'Konto oszczędnościowe',R5:'Erste Multi oszczędnościowe'}[account]||account);
const queueDescription=e=>e.displayDescription||merchantDescription(e.description)||(e.account==='R1'?'Płatność kartą – sklep nieustalony':'Operacja bankowa – brak opisu');
export function alertEvidence(rows){
  if(!Array.isArray(rows))return null;
  const h=rows.findIndex(r=>r?.[0]==='ID Gmail'&&r?.[17]==='Data księgowania z maila');if(h<0)return null;
  const map=new Map();
  for(const row of rows.slice(h+1)){
    const id=String(row[0]||'');if(!id)continue;
    const event={id,received:String(row[1]||''),inferred:isoDay(row[2]),date:isoDay(row[17]),
      account:String(row[5]||'Nieustalone konto'),kind:String(row[3]||''),direction:String(row[4]||''),
      cents:Number.isSafeInteger(row[6])&&row[6]>=0?row[6]:null,currency:String(row[7]||''),
      balanceCents:Number.isSafeInteger(row[12])?row[12]:null,description:String(row[11]||'Alert bankowy'),status:String(row[13]||'Brak statusu'),basis:String(row[18]||''),apiKey:String(row[14]||''),titleHash:String(row[10]||''),conflict:false};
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
#budget-year-plan.assignment-wrap{padding:0 12px 40px}
#budget-year-plan .assignment-filters{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
#budget-year-plan .assignment-filters button[aria-pressed=true]{background:#deede3;color:#15533d;border-color:transparent;font-weight:650}
#budget-year-plan .assignment-modes{display:flex;gap:4px;width:max-content;background:#e6ebe7;padding:4px;border-radius:16px;margin:12px 0}
#budget-year-plan .assignment-modes button{border:0;background:transparent;font-weight:650}
#budget-year-plan .assignment-modes button[aria-pressed=true]{background:#15523d;color:white}
#budget-year-plan .u47-control .y-line{font-size:.92em;align-items:flex-start}
#budget-year-plan .u47-control>summary{min-height:44px;padding:8px 0;box-sizing:border-box;gap:12px}
#budget-year-plan .u47-control>summary::after{flex:none;margin-right:2px}
#budget-year-plan .u47-compact-heading{display:flex;flex-direction:column;gap:2px;min-width:0}
#budget-year-plan .u47-compact-title{font-weight:700;line-height:1.28}
#budget-year-plan .u47-compact-subtitle{font-size:.86em;font-weight:500;line-height:1.35;opacity:.92}
#budget-year-plan .u47-control[data-state=difference]{background:#fbefdf;color:#664423}
#budget-year-plan .u47-control[data-state=unknown],#budget-year-plan .u47-control[data-state=pending]{background:#edf1ee;color:#4b6154}
#budget-year-plan .u47-compact-details{border-top:1px solid currentColor;padding:8px 0 12px}
#budget-year-plan .u47-compact-details .y-line{margin:6px 0}
#budget-year-plan .u47-compact-details small{display:block;font-size:.83em;line-height:1.4;margin:2px 0 10px}
#budget-year-plan .u47-compact-details p{font-size:.85em;margin:8px 0;line-height:1.4}
#budget-year-plan .u47-compact-details time{font-size:.78em;opacity:.8;display:block;margin-top:8px}
#budget-year-plan .expense-history-search{width:100%;margin:12px 0;padding:12px;border:1px solid #cbd9ce;border-radius:12px;font:inherit}
#budget-year-plan .expense-history-search[hidden]{display:none}
#budget-year-plan .y-choice-fields{display:grid;gap:8px;min-width:0;width:100%;margin:0 0 8px}
#budget-year-plan .y-choice-fields[hidden]{display:none}
#budget-year-plan .y-choice-fields label{display:grid;gap:4px;min-width:0}
#budget-year-plan .y-choice-fields select{box-sizing:border-box;min-width:0;max-width:100%;font-size:16px;min-height:44px}
#budget-year-plan .y-choice-fields select:disabled{opacity:.62}
#budget-year-plan .y-actions>button{background:#15523d;color:#fff;font-weight:650}
#budget-year-plan .y-actions>button:disabled{opacity:.5}
#budget-year-plan .y-category>summary{font-weight:650;color:#216b4f}
#budget-year-plan details.tr-interest>summary{min-height:44px;display:flex;align-items:center;justify-content:space-between;gap:12px}
#budget-year-plan details.tr-interest>summary::after{content:'⌄';font-size:1.2em;line-height:1;flex:none}
#budget-year-plan details.tr-interest[open]>summary::after{content:'⌃'}
#budget-year-plan .tr-interest-inline{box-sizing:border-box;width:100%;max-height:none;overflow:visible;padding:12px 0 0;border:0;border-top:1px solid #d6ded6;border-radius:0;margin:8px 0 0}
#budget-year-plan .tr-interest-inline h2{display:none}
#budget-year-plan .tr-interest-inline form{display:grid;gap:8px}
#budget-year-plan .tr-interest-inline label{margin:0}
#budget-year-plan .tr-interest-inline label[hidden]{display:none}
#budget-year-plan .tr-interest-inline input,#budget-year-plan .tr-interest-inline select{min-height:44px}
#budget-year-plan .tr-interest-inline button{min-height:44px}
#budget-year-plan .tr-interest-inline button[type=submit]{background:#15523d;color:white;font-weight:650}
#budget-year-plan .tr-interest-inline button:disabled{opacity:.5}
#budget-year-plan .tr-interest-inline [hidden]{display:none!important}
#budget-year-plan .tr-interest-receipt:empty{display:none}

#budget-year-plan .phone-expense{grid-template-columns:minmax(0,1fr) auto;gap:8px 10px}
#budget-year-plan .phone-expense strong{min-width:0;overflow-wrap:anywhere}
#budget-year-plan .phone-expense details{padding:9px 0}
#budget-year-plan .phone-expense .y-actions{grid-column:1/-1}
#budget-year-plan .compact-pending{margin-top:16px}
#budget-year-plan .compact-pending summary{font-weight:600;color:#496359;padding:10px 0}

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
  const choices=body.filter(r=>direction==='CRDT'?r[0]==='Wpływ':direction==='DBIT'&&parents.has(r[0])).map(r=>[r[0],r[1]]);
  if(direction==='CRDT')for(const v of ['Pozostałe wpływy','Odsetki od oszczędności'])if(!choices.some(x=>x[1]===v))choices.push(['Wpływ',v]);
  return choices;
}
// Expense reporting detail is deliberately separate from the 21 contractual
// plan positions. The existing posting engine still receives the exact pair
// from Plan aplikacji 2027, so this extension cannot change a plan or a balance.
// The readable prefix in the already persisted description carries the detail
// across devices, including a split or a correction, without a new API field.
const combinedHealth='Zdrowie, uroda i odzież',healthCategory='Zdrowie i uroda',clothesCategory='Odzież i obuwie';
const healthDetails=['Apteka','Lekarze i badania','Stomatologia','Fryzjer i kosmetyczka','Kosmetyki'];
const clothesPeople=['Sebastian','Ewa','Julka','Olek'];
const clothesUnassigned='Bez przypisania osoby / korekty',healthUnassigned='Zdrowie / odzież – do doprecyzowania';
const clothesTag=person=>clothesCategory+' · '+person;
const combinedHealthPair=(category,bucket)=>category===combinedHealth&&bucket===combinedHealth;
// Presentation alias only: preserve the validated plan and posting keys.
const reserveCategory='Rezerwa ogólna',reserveBucket='Rezerwa na drobne wydatki';
const otherExpenseCategory='Pozostałe wydatki',otherExpenseBucket='Drobne wydatki i usługi';
const reservePair=(category,bucket)=>category===reserveCategory&&bucket===reserveBucket;
const otherExpenseUnassigned='Bez szczegółowego przypisania';
// The two display categories persist to the original validated ledger pair.
// The detail prefix is deliberately explicit so refunds, splits and corrections
// survive reloads and other devices without rewriting the posting engine.
const yearDetailCatalog={
  'Dom i rachunki':{
    'Mieszkanie i media':['Czynsz','Media','Wyposażenie domu','Naprawy'],
    'Telekomunikacja i subskrypcje':['Internet i telefon','Subskrypcje']
  },
  'Żywność i chemia':{'Żywność, jedzenie na mieście i chemia':['Zakupy spożywcze','Jedzenie na mieście','Posiłki w pracy i szkole','Chemia domowa']},
  'Transport':{'Transport i samochody':['Paliwo','Wynajem i leasing aut','Serwis i opony','Ubezpieczenia','Parkingi i autostrady','Komunikacja i taxi']},
  'Dzieci i edukacja':{'Szkoła, opieka, basen i zajęcia Olka':['Szkoła i przedszkole','Obiady w szkole – Julka','Zajęcia dodatkowe','Opieka','Wycieczki szkolne','Zabawki i akcesoria']},
  'Taniec Julki':{
    'Prestige i dodatkowe zajęcia Julki':['Zajęcia regularne','Solo/duet/balet'],
    'Turnieje, warsztaty i przejazdy':['Turnieje i licencje','Warsztaty','Przejazdy i noclegi'],
    'Stroje, wyposażenie i regeneracja':['Stroje','Regeneracja'],
    'Prestige · obóz zimowy':['Obóz zimowy'],
    'Prestige · obóz letni':['Obóz letni']
  },
  [combinedHealth]:{[combinedHealth]:[...healthDetails,clothesCategory,...clothesPeople.map(clothesTag)]},
  'Prezenty i uroczystości':{'Prezenty, święta i urodziny':['Prezenty','Urodziny','Święta','Inne uroczystości']},
  'Wyjazdy, hobby i wypoczynek':{
    'Rozrywka i hobby w domu':['Rozrywka','Sport i hobby','Nauka dorosłych'],
    'Rodzinny wyjazd zimowy':['Ferie zimowe'],
    'Rodzinne wakacje letnie':['Wakacje letnie'],
    'Krótsze wyjazdy rodzinne':['Krótsze wyjazdy']
  },
  'Raty obowiązkowe i polisy':{
    'Obowiązkowa rata hipoteczna':['Hipoteka'],'Raty sprzętu':['Raty sprzętu'],
    'Raty za iPhone’a 17 Pro':['Raty iPhone’a'],'Polisy osobowe':['Polisy osobowe']
  },
  'Rezerwa ogólna':{'Rezerwa na drobne wydatki':['Przesyłki i poczta','Dokumenty i opłaty urzędowe','Drobne zakupy i usługi','Nieprzewidziane wydatki']}
};
const detailsFor=(category,bucket)=>Object.hasOwn(yearDetailCatalog,category)&&Object.hasOwn(yearDetailCatalog[category],bucket)?yearDetailCatalog[category][bucket]:[];
export function yearDetailChoices(planRows){
  return yearChoices(planRows,'DBIT').flatMap(([category,bucket])=>{
    if(combinedHealthPair(category,bucket))return [
      ...healthDetails.map(name=>[healthCategory,name,bucket]),
      ...clothesPeople.map(name=>[clothesCategory,name,bucket])
    ];
    const names=detailsFor(category,bucket);
    return names.length?names.map(name=>[reservePair(category,bucket)?otherExpenseCategory:category,name,bucket]):[[category,bucket]];
  });
}
export function yearDetailBooking(choice,description){
  const [category='',name='',bucket=name]=choice||[];
  const raw=String(description||'').trim();
  if(bucket===combinedHealth&&((category===healthCategory&&healthDetails.includes(name))||
       (category===clothesCategory&&(clothesPeople.includes(name)||name===clothesUnassigned)))){
    const tag=category===healthCategory?name:name===clothesUnassigned?clothesCategory:clothesTag(name);
    return {category:combinedHealth,sub:combinedHealth,description:'['+tag+']'+(raw?' '+raw:'')};
  }
  if(category===otherExpenseCategory&&bucket===reserveBucket){
    const tag=detailsFor(reserveCategory,reserveBucket).includes(name)?'['+name+']'+(raw?' '+raw:''):raw;
    return {category:reserveCategory,sub:reserveBucket,description:tag};
  }
  const names=detailsFor(category,bucket);
  // Only a valid detailed choice can add a prefix. A single-child bucket
  // identifies its detail unambiguously, so just persist the ordinary text.
  return {category,sub:bucket,description:names.length>1&&names.includes(name)?'['+name+']'+(raw?' '+raw:''):raw};
}
export function readYearDetail(category,bucket,description){
  const raw=String(description||''),names=detailsFor(category,bucket);
  for(const name of names){
    const prefix='['+name+']';
    if(raw===prefix||raw.startsWith(prefix+' ')){
      const description=raw.slice(prefix.length).trim();
      if(combinedHealthPair(category,bucket)){
        if(healthDetails.includes(name))return {name,description,tagged:true,displayCategory:healthCategory};
        const person=clothesPeople.find(p=>clothesTag(p)===name);
        if(person||name===clothesCategory)return {name:person||clothesUnassigned,description,tagged:true,displayCategory:clothesCategory};
      }
      return {name,description,tagged:true,...(reservePair(category,bucket)?{displayCategory:otherExpenseCategory}:{})};
    }
  }
  return {name:names.length===1?names[0]:'',description:raw,tagged:false,
    ...(combinedHealthPair(category,bucket)?{displayCategory:healthUnassigned}:reservePair(category,bucket)?{displayCategory:otherExpenseCategory}:{})};
}
export function yearDetailGroups(category,bucket,entries,known=true){
  const names=detailsFor(category,bucket);
  if(!names.length)return [];
  const groups=names.map(name=>({name,execution:known?0:null,entries:[]}));
  const unclassified={name:'Bez szczegółowego przypisania',execution:known?0:null,entries:[],legacy:true};
  if(known)for(const entry of entries||[]){
    // Older entries without a detail can never be guessed into a multi-child
    // bucket. Keep the actual amount in an explicit legacy group instead.
    const detail=readYearDetail(category,bucket,entry.originalDescription??entry.description);
    const g=groups.find(g=>g.name===detail.name)||unclassified;
    g.entries.push({...entry,description:detail.description||entry.description||g.name});
  }
  if(unclassified.entries.length)groups.push(unclassified);
  if(known)for(const g of groups)g.execution=sumCents(g.entries.map(e=>e.amount));
  return groups;
}
const settledOwnTransfer=e=>e?.status==='TRANSFER WŁASNY – ROZLICZONY';
const autoOwnTransfer=e=>e?.status==='TRANSFER WŁASNY – AUTOMAT'||settledOwnTransfer(e);
export function canRequestYear(e){
  return !!e&&!e.conflict&&!autoOwnTransfer(e)&&/^[a-f0-9]{12,32}$/.test(e.id)&&e.date?.startsWith('2027-')&&
    ((e.kind==='RACHUNEK'&&/^R[2345]$/.test(e.account)&&Number.isSafeInteger(e.balanceCents))||(e.kind==='KARTA'&&e.account==='R1'&&e.basis==='AUTORYZACJA'))&&
    ['PLN','EUR'].includes(e.currency)&&Number.isSafeInteger(e.cents)&&e.cents>0&&['DBIT','CRDT'].includes(e.direction);
}
// Opening balances stay in the private workbook. Mail balances are authoritative
// for deposit accounts; journal rows change only accounts without mail balances.
export function yearWallet(opening,journal,registry,projection,trade=[],bank=null,cardEstimate=null){
  if(opening?.[0]?.[0]!=='Rachunek'||journal?.[0]?.[0]!=='ID wiersza'||registry?.[0]?.[0]!=='ID Gmail')throw Error('Niekompletny odczyt sald 2027.');
  const names={R1:'Karta kredytowa',R2:'Konto główne',R3:'Select',R4:'Konto oszczędnościowe',R5:'Erste Multi oszczędnościowe','Trade Republic Ewy':'Trade Republic · Ewa','Trade Republic moje':'Trade Republic · moje środki','Trade Republic taty':'Trade Republic · środki taty'};
  const amounts=new Map(),notes=new Map(),curr=new Map();
  for(const [a,c,n,source] of opening.slice(1)){if(!a||!Number.isSafeInteger(n)||amounts.has(a))throw Error('Błąd salda otwarcia.');amounts.set(a,n);curr.set(a,c);notes.set(a,'Według budżetu · '+source);}
  const events=alertEvidence(projection);if(events===null)throw Error('Brak odczytu alertów.');
  const byId=new Map(events.map(e=>[e.id,e]));
  const unknown=new Set(),seen=new Set(),mailCard=new Set(),countedCardIds=new Set(),countedCardApi=new Set();
  for(const e of events){
    if(e.account!=='R1'||!e.date?.startsWith('2027-'))continue;
    // A confirmed funding transfer is not assignable, but it still uses the card limit.
    if(!canRequestYear({...e,status:''})||e.currency!=='PLN'){unknown.add('R1');continue;}
    const key=[e.date,e.direction,e.cents,e.description,e.titleHash].join('|');
    if(mailCard.has(key)){unknown.add('R1');continue;}mailCard.add(key);
    amounts.set('R1',amounts.get('R1')+(e.direction==='CRDT'?e.cents:-e.cents));countedCardIds.add(e.id);if(e.apiKey&&e.status==='POTWIERDZONE W API')countedCardApi.add(e.apiKey);
  }
  for(const row of journal.slice(1)){
    if(!row[0])continue;
    // Prior-year receipts are already reflected in opening balances; never add them again.
    if(isoDay(row[3])?.startsWith('2026-'))continue;
    if(row[12]!=='OK'||row[11]!=='ZAKSIĘGOWANO'||seen.has(row[0])){[row[8],row[9]].forEach(a=>unknown.add(a));continue;} seen.add(row[0]);
    let m;try{m=JSON.parse(row[14]);}catch{[row[8],row[9]].forEach(a=>unknown.add(a));continue;}
    const native=m.currency==='EUR'?m.nativeCents:Math.abs(row[10]);const source=String(row[2]).replace(/^MAIL\|/,'');
    for(const [a,sign] of [[row[8],-1],[row[9],1]]){
      if(!amounts.has(a)||/^R[2345]$/.test(a))continue;
      if(a==='R1'&&[source,m.peer,...(Array.isArray(m.aliases)?m.aliases:[])].some(id=>countedCardIds.has(id)))continue;
      if(a==='R1'&&Array.isArray(m.apiKeys)&&m.apiKeys.some(k=>countedCardApi.has(k)))continue;
      // The other currency belongs to the opposite account, regardless of debit/credit direction.
      const n=curr.get(a)!==m.currency?m.otherNativeCents:native;
      if(!Number.isSafeInteger(n)||n<=0){unknown.add(a);continue;}
      amounts.set(a,amounts.get(a)+sign*n);notes.set(a,'Według budżetu · otwarcie 2027 + zaksięgowane operacje');
    }
  }
  // Resolve multiple notices received at the same instant by their balance chain.
  for(const a of ['R2','R3','R4','R5']){
    const candidates=registry.slice(1).filter(r=>r[3]==='RACHUNEK'&&r[5]===a&&r[7]==='PLN'&&Number.isSafeInteger(r[12])&&Number.isSafeInteger(r[6])&&['DBIT','CRDT'].includes(r[4])&&Number.isFinite(Date.parse(r[1])));
    if(!candidates.length)continue;
    const time=Math.max(...candidates.map(r=>Date.parse(r[1]))),latest=candidates.filter(r=>Date.parse(r[1])===time);
    const unique=[...new Map(latest.map(r=>[r[0],r])).values()];
    const endpoints=unique.filter(r=>!unique.some(x=>x[0]!==r[0]&&x[12]-(x[4]==='CRDT'?x[6]:-x[6])===r[12]));
    if(endpoints.length!==1){unknown.add(a);continue;}
    amounts.set(a,endpoints[0][12]);notes.set(a,'Saldo z maila Erste · '+new Date(time).toISOString().slice(0,10));
  }
  const cardModelCents=unknown.has('R1')?null:amounts.get('R1');
  let cardNote='Według budżetu · Brak potwierdzonego limitu z alertami';
  if(Number.isSafeInteger(cardEstimate?.cents)){
    amounts.set('R1',cardEstimate.cents);unknown.delete('R1');
    const formatAt=t=>new Intl.DateTimeFormat('pl-PL',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Warsaw'}).format(t);
    cardNote='Według alertów e-mail · Punkt odniesienia Erste '+money.format(cardEstimate.baseCents/100)+' ('+formatAt(cardEstimate.bankAt)+')';
    cardNote+=' · Płatności od odczytu: −'+money.format(cardEstimate.debits/100);
    if(cardEstimate.credits)cardNote+=' · Potwierdzone uznania: +'+money.format(cardEstimate.credits/100);
    if(cardEstimate.pendingCredits)cardNote+=' · Zwroty/spłaty oczekujące: '+money.format(cardEstimate.pendingCredits/100)+' (nie zwiększają limitu przed potwierdzeniem)';
    if(cardEstimate.uncertain)cardNote+=' · Część operacji wymaga sprawdzenia; pokazano znane ruchy';
    if(Number.isSafeInteger(cardModelCents))cardNote+=' · Niezależny model budżetu '+money.format(cardModelCents/100);
    const gap=cardModelCents===null?null:cardEstimate.cents-cardModelCents;
    if(gap)cardNote+=' · Różnica modelu budżetu: '+money.format(gap/100);
    if(Number.isFinite(bank?.at)&&bank.at>cardEstimate.bankAt)cardNote+=' · Nowszy odczyt kontrolny Erste: '+money.format(bank.available)+' ('+formatAt(bank.at)+')';
  }else if(Number.isFinite(bank?.available)&&Number.isFinite(bank.at)){
    cardNote+=' · Ostatni odczyt kontrolny Erste '+money.format(bank.available);
  }
  notes.set('R1',cardNote);
  const accounts=[...amounts].map(([a,n])=>({name:(names[a]||a)+' · '+(unknown.has(a)?'Do uzgodnienia':notes.get(a)),amount:unknown.has(a)?null:n/100,currency:curr.get(a)}));
  // The two private-account components now carry forward the actual Dec
  // closing. Apply only 2027 journal movements above, and do not append
  // the old portfolio snapshot a second time.
  const own='Trade Republic moje',father='Trade Republic taty';
  if(amounts.has(own)&&amounts.has(father)){
    const total=unknown.has(own)||unknown.has(father)?null:(amounts.get(own)+amounts.get(father))/100;
    accounts.push({name:'Trade Republic · razem · Konto Sebastiana (w tym środki taty)',amount:total,currency:'PLN'});
  }else if(trade.length>=3){
    for(const [i,name,key] of [[0,'Trade Republic · moje środki',own],[1,'Trade Republic · środki taty',father],[2,'Trade Republic · razem','']]){
      if(!amounts.has(key)&&!(i===2&&(amounts.has(own)||amounts.has(father))))accounts.push({name:name+' · Według budżetu · ostatnia wycena arkusza',amount:Number.isFinite(trade[i])?trade[i]:null,currency:'PLN'});
    }
  }
  return {readAt:new Date().toISOString(),source:'workbook',walletVerified:true,walletPartial:true,accounts,cardControl:{modelCents:cardModelCents,mailCents:cardEstimate?.cents??null,bankAt:cardEstimate?.bankAt??null}};
}

// Read-only evidence comparison. A zero residual is not a successful close
// while raw controls differ, source evidence is partial or requests remain open.
export function yearReconciliation(opening,journal,registry,projection,bank,cycle,legacyRaw,legacyReviews=[],cardEstimate=null){
  const wallet=yearWallet(opening,journal,registry,projection,[],bank);
  const model=new Map(opening.slice(1).filter(r=>r[0]&&Number.isSafeInteger(r[2])).map(r=>[r[0],r[2]]));
  const names={R1:'Karta kredytowa',R2:'Konto główne',R3:'Select',R4:'Konto oszczędnościowe',R5:'Erste Multi'};
  const partial=new Set(),seen=new Set();
  for(const row of journal.slice(1)){
    if(!row[0])continue;
    // Prior-year receipts are already reflected in opening balances; never add them again.
    if(isoDay(row[3])?.startsWith('2026-'))continue;
    if(row[11]!=='ZAKSIĘGOWANO'||row[12]!=='OK'||seen.has(row[0])){[row[8],row[9]].forEach(a=>partial.add(a));continue;}
    seen.add(row[0]);
    for(const [a,sign] of [[row[8],-1],[row[9],1]]){
      if(!/^R[2345]$/.test(a))continue;
      if(!Number.isSafeInteger(row[10])||!model.has(a)){partial.add(a);continue;}
      model.set(a,model.get(a)+sign*Math.abs(row[10]));
    }
  }
  const lines=[];
  const balance=key=>wallet.accounts.find(r=>r.name.split(' · ')[0]===names[key]||(key==='R5'&&r.name.startsWith('Erste Multi oszczędnościowe ·')));
  for(const a of ['R2','R3','R4','R5']){
    const b=balance(a),observed=b?.name.includes('Saldo z maila Erste')&&Number.isFinite(b.amount)?Math.round(b.amount*100):null;
    const expected=partial.has(a)?null:model.get(a)??null;
    lines.push({account:a,label:names[a],expected,observed,difference:observed===null||expected===null?null:observed-expected});
  }
  const card=balance('R1'),available=Number.isFinite(bank?.available)?Math.round(bank.available*100):null;
  const cardModel=Number.isFinite(card?.amount)?Math.round(card.amount*100):null;
  const pendingMap=new Map();
  for(const r of legacyReviews)if(isoDay(r.date)?.startsWith('2026-')&&['POZA MIGAWKĄ','DO PRZYPISANIA'].includes(r.reason)&&Number.isSafeInteger(r.amountCents)&&r.amountCents>0&&r.gmailMessageId)pendingMap.set(r.gmailMessageId,r.amountCents);
  const pendingCard=[...pendingMap.values()].reduce((a,b)=>a+b,0);
  const cardDifference=available===null||cardModel===null?null:available-cardModel;
  // A checkpoint predating an alert cannot establish the present card
  // discrepancy. Preserve the observed comparison, but do not describe it
  // as a confirmed mismatch until a comparable bank observation arrives.
  const cardAlerts=alertEvidence(projection);
  const newCardAlert=Number.isFinite(bank?.at)&&cardAlerts?.some(e=>e.account==='R1'&&Number.isFinite(Date.parse(e.received))&&Date.parse(e.received)>bank.at);
  const comparable=Number.isFinite(bank?.at)&&!newCardAlert;
  // Do not net unconfirmed authorizations into a confirmed ledger balance.
  lines.unshift({account:'R1',label:names.R1,expected:cardModel,observed:available,difference:cardDifference,pending:pendingCard,bankAt:bank?.at??null,mailEstimate:cardEstimate?.cents??null,comparable,reason:newCardAlert?'Odczyt bankowy starszy niż nowsze alerty karty':''});
  const raw=Number.isFinite(legacyRaw)?Math.round(legacyRaw*100):null;
  const state=cycle?.[3]||null;
  return {raw,lines,cycle:state,lastFull:cycle?.[2]||null,readAt:Date.now(),complete:raw!==null&&state==='OK'&&lines.every(r=>r.difference!==null&&r.comparable!==false)};
}
const manualAccounts=['Gotówka wspólna','Julka','Alior','Millennium','Erste EUR','Revolut EUR','Revolut PLN','Trade Republic moje','Trade Republic Ewy'];
const destinations=['R1','R2','R3','R4','R5',...manualAccounts,'XTB Julka','XTB Olek','IKZE Ewa','IKZE Sebastian','Obligacje własne','Hipoteka'];
const allocationChoices=['Nadpłata hipoteczna · dobrowolna','Inwestycje i oszczędności dzieci','Rozliczenie PIT za 2026 r.','IKZE rodziców · razem','Oszczędności ogólne'];
const validCents=n=>Number.isSafeInteger(n)&&n>0;
const readCents=v=>{const t=String(v).trim().replace(',','.');return /^\d+(?:\.\d{1,2})?$/.test(t)?Math.round(Number(t)*100):0;};
export function validYearRequest(req,events,planRows,journal){
  if(!Array.isArray(req)||req.length!==11||req[7]!=='TAK'||!isoDay(req[1])?.startsWith('2027-')||!validCents(req[3]))return false;
  let m;try{m=JSON.parse(req[10]);}catch{return false;}
  if(!m||typeof m!=='object'||!['PLN','EUR'].includes(m.currency)||!validCents(m.nativeCents))return false;
  if(req[4]==='KOREKTA'){
    if(!/^correction_[a-f0-9]{32}$/.test(req[0])||m.currency!=='PLN'||m.nativeCents!==req[3]||!yearChoices(planRows,'DBIT').some(x=>x[0]===req[5]&&x[1]===req[6]))return false;
    const rows=(journal||[]).slice(1),hits=rows.filter(r=>r[0]===m.original),r=hits[0];if(hits.length!==1||!r||r[3]!==req[1]||r[8]!==req[2]||!r[8]||r[9]||r[5]!=='WYDATEK'||r[10]!==req[3]||r[13]!==req[3]||r[12]!=='OK'||! /^(MAIL|MANUAL)\|/.test(r[2])||rows.filter(x=>x[2]===r[2]).length!==1)return false;
    try{const orig=JSON.parse(r[14]);return orig.currency==='PLN'&&(r[6]!==req[5]||r[7]!==req[6]||String(orig.description||'')!==String(m.description||'').trim())&&!rows.some(x=>{try{return JSON.parse(x[14]||'{}').correctionOf===m.original;}catch{return false;}});}catch{return false;}
  }
  const manual=/^manual_[a-f0-9]{32}$/.test(req[0]),e=events?.find(x=>x.id===req[0]);
  if(manual){if(!manualAccounts.includes(req[2])||!String(m.description||'').trim()||(req[2].endsWith(' EUR')?'EUR':'PLN')!==m.currency)return false;}
  else if(!canRequestYear(e)||e.date!==req[1]||e.account!==req[2]||e.cents!==m.nativeCents||e.currency!==m.currency)return false;
  if(m.currency==='PLN'&&m.nativeCents!==req[3])return false;
  const type=req[4],direction=manual?(type==='WPŁYW'||type==='ZWROT'?'CRDT':'DBIT'):e.direction;
  if(type==='WYDATEK'||type==='ZWROT'||type==='WPŁYW'){
    if(type==='WYDATEK'&&direction!=='DBIT'||type!=='WYDATEK'&&direction!=='CRDT')return false;
    const cats=yearChoices(planRows,type==='WPŁYW'?'CRDT':'DBIT');
    if(m.parts!==undefined){if(type!=='WYDATEK'||m.currency!=='PLN'||!Array.isArray(m.parts)||m.parts.length<2||m.parts.length>12||m.parts.some(p=>!p||!validCents(p.cents)||!cats.some(x=>x[0]===p.category&&x[1]===p.sub)||typeof p.description!=='string'||p.description.length>200)||m.parts.reduce((n,p)=>n+p.cents,0)!==req[3]||m.parts[0].category!==req[5]||m.parts[0].sub!==req[6])return false;}
    return cats.some(x=>x[0]===req[5]&&x[1]===req[6])&&!m.to&&!m.peer&&!m.split;
  }
  if(type==='ALOKACJA')return direction==='DBIT'&&allocationChoices.includes(req[6])&&(!m.split||(m.split==='dzieci'&&req[6]===allocationChoices[1]&&m.currency==='PLN'&&req[3]%2===0));
  if(type==='TRANSFER'){
    if(!destinations.includes(m.to)||m.to===req[2])return false;
    if(m.to.endsWith(' EUR')!==(m.currency==='EUR')&&!validCents(m.otherNativeCents))return false;
    if(m.otherNativeCents&&(!validCents(m.otherNativeCents)||!manualAccounts.includes(m.to)))return false;
    if(/^R[2345]$/.test(m.to)){
      const peer=events?.find(x=>x.id===m.peer);
      return !manual&&canRequestYear(peer)&&peer.id!==e.id&&peer.account===m.to&&peer.date===e.date&&peer.direction!==e.direction&&peer.cents===e.cents&&peer.currency===e.currency&&!!e.titleHash&&e.titleHash===peer.titleHash;
    }
    return true;
  }
  return false;
}
function picker(items,placeholder){
  const el=make('select');el.setAttribute('aria-label',placeholder);el.style.width='100%';
  const empty=make('option',placeholder);empty.value='';el.append(empty);
  items.forEach(([v,label])=>{const o=make('option',label);o.value=v;el.append(o);});return el;
}
// The selector may return [category, detailed label, existing plan bucket].
// The booking adapter resolves it before the unchanged server validation.
function yearCategoryPicker(choices,onChange,{grouped=true,categoryLabel='Kategoria',subLabel='Podkategoria',flatLabel='Wybierz kategorię'}={}){
  const root=make('div',undefined,'y-choice-fields');
  if(!grouped){
    const select=picker(choices.map((x,i)=>[String(i),x.join(' · ')]),flatLabel);
    select.onchange=onChange;root.append(select);
    return {root,read:()=>select.value===''?null:choices[Number(select.value)]||null,set(pair){
      const i=choices.findIndex(x=>x[0]===pair?.[0]&&x[1]===pair?.[1]);select.value=i>=0?String(i):'';
    }};
  }
  const parents=[...new Set(choices.map(x=>x[0]))],category=picker(parents.map(x=>[x,x]),'Wybierz kategorię'),
    sub=picker([],'Wybierz podkategorię');
  category.setAttribute('aria-label',categoryLabel);sub.setAttribute('aria-label',subLabel);
  const a=make('label',categoryLabel,'y-meta'),b=make('label',subLabel,'y-meta');a.append(category);b.append(sub);root.append(a,b);
  function populate(preferred){
    const children=choices.filter(x=>x[0]===category.value);
    sub.replaceChildren();
    const empty=make('option',category.value?'Wybierz podkategorię':'Najpierw wybierz kategorię');empty.value='';sub.append(empty);
    for(const name of new Set(children.map(x=>x[1]))){const o=make('option',name);o.value=name;sub.append(o);}
    sub.disabled=children.length===0;
    // A one-item category needs only one tap; switching parent always removes
    // the old selection and never retains an unrelated subcategory.
    sub.value=(preferred&&children.some(x=>x[1]===preferred))?preferred:children.length===1?children[0][1]:'';
  }
  category.onchange=()=>{populate();onChange();};sub.onchange=onChange;
  populate();
  return {root,read:()=>category.value&&sub.value?choices.find(x=>x[0]===category.value&&x[1]===sub.value)||null:null,set(pair){
    const valid=choices.some(x=>x[0]===pair?.[0]&&x[1]===pair?.[1]);
    category.value=valid?pair[0]:'';populate(valid?pair[1]:undefined);
  }};
}
function field(label,type='text'){const l=make('label',label,'y-meta'),i=make('input');i.type=type;i.style.cssText='display:block;width:100%;padding:10px;border:1px solid #cbd9ce;border-radius:10px;font:inherit';l.append(i);return [l,i];}
function yearDecisionForm(card,e,options,preset={}){
  const existing=yearDecisionRows(options.decisions);if(existing===null)return;
  if(e){
    const previous=existing.filter(r=>String(r[0])===e.id||String(r[10]||'').includes('"peer":"'+e.id+'"'));
    if(previous.length){const row=previous[previous.length-1];card.append(make('p',(row[8]||'OCZEKUJE')+(row[9]?' · '+row[9]:''),'y-meta'));return;}
    if(!canRequestYear(e))return;
  }
  if(typeof options.submit!=='function')return;
  const manual=!e,form=make('div',undefined,'y-actions');form.style.flexDirection='column';
  const account=picker(manualAccounts.map(x=>[x,x]),'Wybierz rachunek'),[dateL,date]=field('Data operacji','date'),[amountL,amount]=field('Kwota w walucie rachunku','number'),[descL,desc]=field('Opis operacji');
  desc.maxLength=150;
  if(!manual){descL.firstChild && (descL.firstChild.textContent='Opis operacji (opcjonalnie)');form.append(descL);}
  if(manual){date.value=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());form.append(account,dateL,amountL,descL);}
  const kinds=(manual||e.direction==='DBIT')?[['WYDATEK','Wydatek'],['TRANSFER','Przesunięcie środków'],['ALOKACJA','Oszczędności / inwestycje']]:[['WPŁYW','Wpływ'],['ZWROT','Zwrot wydatku'],['TRANSFER','Przesunięcie środków']];
  if(manual)kinds.push(['WPŁYW','Wpływ'],['ZWROT','Zwrot wydatku']);
  const type=picker(kinds,'Rodzaj operacji'),detail=make('div');let selection=null;
  type.value=preset.type||(manual?'WYDATEK':e.direction==='CRDT'?'WPŁYW':'WYDATEK');
  if(manual&&preset.euro)account.value='Erste EUR';
  const label=make('label',undefined,'y-meta'),confirm=make('input');confirm.type='checkbox';label.append(confirm,document.createTextNode(' Potwierdzam rodzaj, kwotę i rachunki.'));
  const button=make('button','Zapisz przypisanie');button.type='button';button.disabled=true;const status=make('p','','y-meta');
  let busy=false,submitted=false,choices=[],target=null,peer=null,split=null,pln=null,other=null,manualId=null,partsUI=[],partToggle=null;
  const ac=()=>manual?account.value:e.account,cur=()=>manual?(ac().endsWith(' EUR')?'EUR':'PLN'):e.currency;
  function build(){
    const t=type.value,choice=selection?.read(),native=manual?readCents(amount.value):e.cents;
    let m={currency:cur(),nativeCents:native,description:desc.value},n=cur()==='PLN'?native:readCents(pln?.value||'');
    if(t==='TRANSFER'){m.to=target?.value||'';m.peer=peer?.value||'';if(other?.value)m.otherNativeCents=readCents(other.value);}
    if(t==='ALOKACJA'){m.to=target?.value||'';if(split?.checked){m.split='dzieci';m.to='';}}
    let cat=choice?.[0]||'',sub=choice?.[1]||'';
    if(t==='WYDATEK'||t==='ZWROT'){
      const description=desc.value.trim(),fallback=manual?'':queueDescription(e).slice(0,150);
      if(t==='WYDATEK'&&partToggle?.checked){
        m.parts=partsUI.map(p=>({...yearDetailBooking(p.selection.read(),p.desc.value.trim()||description||(fallback||'').slice(0,150)),cents:readCents(p.amount.value)}));
        cat=m.parts[0]?.category||'';sub=m.parts[0]?.sub||'';
      }else{
        const booking=yearDetailBooking(choice,description||fallback);
        cat=booking.category;sub=booking.sub;
        m.description=manual&&!description?'':booking.description;
      }
    }
    if(!manualId&&manual)manualId='manual_'+crypto.randomUUID().replaceAll('-','');
    return [manual?manualId:e.id,manual?date.value:e.date,ac(),n,t,cat,sub,'TAK','','',JSON.stringify(m)];
  }
  const refresh=()=>{try{button.disabled=busy||submitted||!confirm.checked||!validYearRequest(build(),options.events,options.planRows);}catch{button.disabled=true;}};
  function renderDetails(){
    detail.replaceChildren();choices=[];partsUI=[];partToggle=null;selection=null;target=peer=split=pln=other=null;const t=type.value;
    if(['WYDATEK','ZWROT','WPŁYW','ALOKACJA'].includes(t)){
      choices=t==='ALOKACJA'?allocationChoices.map(x=>['Alokacja',x]):t==='WPŁYW'?yearChoices(options.planRows,'CRDT'):yearDetailChoices(options.planRows);
      selection=yearCategoryPicker(choices,()=>{confirm.checked=false;refresh();},{grouped:t==='WYDATEK'||t==='ZWROT',flatLabel:t==='WPŁYW'?'Wybierz rodzaj wpływu':t==='ALOKACJA'?'Wybierz rodzaj alokacji':'Wybierz kategorię'});
      detail.append(selection.root);
    }
    if(t==='WYDATEK'&&cur()==='PLN'){
      const l=make('label',' Podziel kwotę na kategorie lub osoby','y-meta'),partsHost=make('div'),sumLabel=make('small','','y-meta'),add=make('button','Dodaj część');add.type='button';partToggle=make('input');partToggle.type='checkbox';l.append(partToggle);detail.append(l,partsHost,sumLabel,add);partsHost.hidden=sumLabel.hidden=add.hidden=true;
      const recalc=()=>{const total=manual?readCents(amount.value):e.cents,used=partsUI.reduce((x,p)=>x+readCents(p.amount.value),0);sumLabel.textContent='Podzielono '+money.format(used/100)+' z '+money.format(total/100);refresh();};
      const addPart=()=>{if(partsUI.length>=12)return;const box=make('div',undefined,'y-category'),partSelection=yearCategoryPicker(choices,()=>{confirm.checked=false;recalc();},{categoryLabel:'Kategoria części',subLabel:'Podkategoria części'}),[al,am]=field('Kwota części','number'),[dl,de]=field('Opis części');de.maxLength=150;const remove=make('button','Usuń część');remove.type='button';const item={selection:partSelection,amount:am,desc:de};partsUI.push(item);am.oninput=de.oninput=recalc;remove.onclick=()=>{if(partsUI.length<=2)return;partsUI=partsUI.filter(x=>x!==item);box.remove();add.disabled=partsUI.length>=12;confirm.checked=false;recalc();};box.append(partSelection.root,al,dl,remove);partsHost.append(box);add.disabled=partsUI.length>=12;recalc();};
      partToggle.onchange=()=>{selection.root.hidden=partToggle.checked;partsHost.hidden=sumLabel.hidden=add.hidden=!partToggle.checked;if(partToggle.checked&&!partsUI.length){addPart();addPart();}confirm.checked=false;recalc();};add.onclick=addPart;
    }
    if(t==='TRANSFER'||t==='ALOKACJA'){
      let list=t==='TRANSFER'?destinations.filter(x=>x!==ac()&&(!manual||!/^R[2345]$/.test(x))):['','XTB Julka','XTB Olek','IKZE Ewa','IKZE Sebastian','Obligacje własne','Trade Republic moje','Trade Republic Ewy','Hipoteka'];
      target=picker(list.filter(Boolean).map(x=>[x,x]),t==='TRANSFER'?'Drugi rachunek':'Cel oszczędności');detail.append(target);
      if(t==='ALOKACJA'){const l=make('label',' Po połowie – Julka i Olek','y-meta');split=make('input');split.type='checkbox';split.onchange=refresh;l.append(split);detail.append(l);}
      if(t==='TRANSFER'&&!manual){peer=picker((options.events||[]).filter(x=>x.id!==e.id&&x.date===e.date&&x.direction!==e.direction&&x.cents===e.cents&&x.currency===e.currency&&x.titleHash&&x.titleHash===e.titleHash).map(x=>[x.id,x.account+' · '+x.description]),'Drugi alert (dla R2–R5)');peer.onchange=refresh;detail.append(peer);}
      if(t==='TRANSFER'){const f=field('Kwota na drugim rachunku (tylko wymiana waluty)','number');other=f[1];other.oninput=refresh;detail.append(f[0]);}
      target.onchange=refresh;
    }
    if(cur()==='EUR'){const f=field('Rzeczywista równowartość PLN','number');pln=f[1];pln.oninput=refresh;detail.append(f[0]);}
    if(t==='WPŁYW'&&preset.interest){selection?.set(choices.find(x=>x[1]==='Odsetki od oszczędności'));}
    confirm.checked=false;refresh();
  }
  type.onchange=renderDetails;account.onchange=renderDetails;[date,amount,desc].forEach(i=>i.oninput=refresh);confirm.onchange=refresh;
  button.onclick=async()=>{if(busy||submitted||button.disabled)return;const req=build();let result;busy=true;form.setAttribute('aria-busy','true');refresh();status.textContent='Przekazuję dyspozycję…';try{result=await options.submit(req);status.textContent=String(result?.message??result);submitted=true;}catch(error){status.textContent=String(error?.message||'Nie potwierdzono zapisu. Odśwież.');}finally{busy=false;form.removeAttribute('aria-busy');refresh();if(submitted)options.onSaved?.(req,result);}};
  form.append(type,detail,label,button,status);card.append(form);renderDetails();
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

// Treat the current register, posted journal and historical receipts as separate
// sources; a booked source ID is never offered for a second assignment.
export function queueModel(alertRows,options={}){
  const events=alertEvidence(alertRows),decisions=yearDecisionRows(options.decisions);
  const knownJournal=Array.isArray(options.journal)&&readJournalHeader.every((h,i)=>options.journal[0]?.[i]===h);
  const posted=knownJournal?options.journal.slice(1).filter(r=>r[0]&&r[11]==='ZAKSIĘGOWANO'&&r[12]==='OK'):null;
  const used=new Set((posted||[]).flatMap(r=>[r[0],r[1],r[2]].map(String).flatMap(x=>[x,...x.split('|')])));
  const usedApi=new Set();
  for(const r of posted||[]){try{const m=JSON.parse(r[14]||'{}');if(m.peer)used.add(m.peer);if(Array.isArray(m.aliases))m.aliases.forEach(id=>used.add(String(id)));if(Array.isArray(m.apiKeys))m.apiKeys.forEach(k=>usedApi.add(String(k)));}catch{}}
  const corrected=new Map();for(const r of posted||[]){try{const m=JSON.parse(r[14]||'{}');if(m.correctionOf&&r[10]>0)corrected.set(m.correctionOf,r);}catch{}}
  const pendingCorrections=new Set((decisions||[]).filter(r=>r[4]==='KOREKTA').map(r=>{try{return JSON.parse(r[10]).original;}catch{return '';}}));
  const legacyIds=new Set((options.legacyHistory||[]).map(r=>r.id));
  const live=(events||[]).filter(e=>!used.has(e.id)&&!legacyIds.has(e.id)&&!settledOwnTransfer(e)&&!(e.status==='POTWIERDZONE W API'&&e.apiKey&&usedApi.has(e.apiKey)));
  const pending=[],review=[],history=[];
  const sourceDescriptions=options.merchantDescriptions;
  const selected=new Set();
  // Prior-year assignments use the existing 2026 queue, not the 2027 journal.
  for(const r of options.legacyActive||[]){
    const id=String(r.key||'').replace(/^alerty24-queue\|/,'');
    if(!/^[a-f0-9]{16}$/.test(id)||selected.has(id)||used.has(id)||legacyIds.has(id)||!isoDay(r.date)?.startsWith('2026-')||!Number.isSafeInteger(r.amountCents)||r.amountCents<=0)continue;
    selected.add(id);
    const item={id,legacyKey:r.key,date:isoDay(r.date),directionUI:'expense',account:'R1',currency:'PLN',cents:r.amountCents,legacy:true,legacyActive:true,description:r.description,displayDescription:merchantDescription(r.description,sourceDescriptions?.get(id)),requested:!!r.requested,receiptConfirmed:!!r.receiptConfirmed,assignmentError:r.assignmentError||''};
    if(r.requested||!options.legacyReady)review.push(item);else pending.push(item);
  }
  for(const e of live){
    if(selected.has(e.id))continue;
    const request=(decisions||[]).findLast(r=>String(r[0])===e.id||String(r[10]||'').includes('"peer":"'+e.id+'"'));
    const failed=!!request&&/BŁĄD|BŁĘD|ODRZUCON|ERROR|FAIL/i.test(String(request[8]||'')+' '+String(request[9]||''));
    const direction=e.direction==='CRDT'?'income':'expense';
    const item={...e,directionUI:direction,autoTransfer:autoOwnTransfer(e),displayDescription:e.conflict?'':autoOwnTransfer(e)?'Transfer własny':merchantDescription(e.description,sourceDescriptions?.get(e.id))};
    selected.add(e.id);
    // Without an authoritative read of both journals/decisions no new assignment.
    if(item.autoTransfer)review.push({...item,requested:false,assignmentError:failed?String(request[9]||request[8]):''});
    else if(!request&&knownJournal&&decisions!==null&&canRequestYear(e))pending.push(item);
    else review.push({...item,requested:!!request&&!failed,receiptConfirmed:request?.[8]==='ZAKSIĘGOWANO',assignmentError:failed?String(request[9]||request[8]):''});
  }
  for(const r of options.legacyReviews||[]){
    const id=String(r.gmailMessageId||r.key||'').split('|').pop();
    if(!id||selected.has(id)||used.has(id)||legacyIds.has(id))continue;
    selected.add(id);
    review.push({id,date:isoDay(r.date),directionUI:'expense',account:'R1',currency:'PLN',cents:r.amountCents,
      description:r.description||'Zakup kartą',displayDescription:merchantDescription(r.description,sourceDescriptions?.get(id)),status:'Autoryzacja karty z 2026 · do rozliczenia',legacy:true});
  }
  const byOperation=new Map();
  for(const r of posted||[]){
    const id=String(r[1]||r[0]);
    const old=byOperation.get(id);
    if(String(r[2]).startsWith('CORRECTION|'))continue;
    let m={};try{m=JSON.parse(r[14]||'{}');}catch{}
    const replacement=corrected.get(r[0]),effective=replacement||r;let em=m;try{em=JSON.parse(effective[14]||'{}');}catch{}
    const income=r[5]==='WPŁYW'||r[5]==='ZWROT'||r[5]==='WYDATEK'&&r[10]<0;
    const detail=readYearDetail(effective[6],effective[7],em.description);
    const item={id,directionUI:income?'income':'expense',date:isoDay(r[3]),description:String(detail.description||detail.name||effective[7]||r[5]),category:String(effective[6]||''),sub:String(effective[7]||''),detailName:detail.name,displayCategory:detail.displayCategory||String(effective[6]||''),account:r[5]==='TRANSFER'?queueAccountLabel(String(r[8]||''))+' → '+queueAccountLabel(String(r[9]||'')):String(r[8]||r[9]||''),cents:Math.abs(r[10]),currency:'PLN',status:r[5]==='TRANSFER'?(m.automaticTransfer?'Transfer własny · rozliczono automatycznie':'Transfer · zaksięgowano'):replacement?'Zaksięgowano · po korekcie':pendingCorrections.has(r[0])?'Korekta przekazana do księgowania':r[5]==='WYDATEK'&&r[10]<0?'Zwrot zaksięgowany':'Zaksięgowano',
      correctable:!replacement&&!pendingCorrections.has(r[0])&&r[5]==='WYDATEK'&&r[10]>0&&r[13]===r[10]&&m.currency==='PLN'&&r[8]&&!r[9],original:r[0],originalDescription:em.description||''};
    if(old){old.cents+=item.cents;old.correctable=false;if(old.description!==item.description)old.description='Operacja podzielona';if(old.category!==item.category)old.category='Kilka kategorii';if(old.displayCategory!==item.displayCategory)old.displayCategory='Kilka kategorii';if(old.sub!==item.sub||old.detailName!==item.detailName){old.sub='';old.detailName='';}}
    else byOperation.set(id,item);
  }
  history.push(...byOperation.values());
  const seen=new Set(history.map(x=>x.id));
  for(const r of options.legacyHistory||[]){
    if(!r.id||seen.has(r.id)||!Number.isSafeInteger(r.cents))continue;
    seen.add(r.id);history.push(r);
  }
  history.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
  return {pending,review,history,known:events!==null&&decisions!==null&&knownJournal};
}
// The badge includes every operation needing the owner's attention, including
// unresolved incoming/outgoing alerts. Native transfers and accepted requests
// are deliberately excluded; neither needs a new manual assignment.
const needsQueueReview=e=>!e.requested&&!e.autoTransfer;
export function yearQueueBadge(model,complete,previous=null){
  let current=null;
  if(model?.known){
    const pending=new Set(model.pending.map(e=>e.id)),
      review=new Set(model.review.filter(needsQueueReview).map(e=>e.id).filter(id=>!pending.has(id))),
      processing=new Set(model.review.filter(e=>e.requested).map(e=>e.id).filter(id=>!pending.has(id)&&!review.has(id)));
    const count=pending.size+review.size;
    current={text:count?String(count):'',count,pending:pending.size,review:review.size,stale:false,
      processing:processing.size,label:'Do przypisania: '+pending.size+' · do wyjaśnienia: '+review.size+' · zapisane: '+processing.size};
    if(complete)return current;
  }
  // A partial legacy read must not conceal newly observed current-year work,
  // nor imply that a previously confirmed outstanding item has vanished.
  const last=previous&&!previous.stale?previous:null;
  const best=current&&(!last||current.count>=last.count)?current:last;
  const positive=best?.count>0;
  return {text:positive?String(best.count):'!',count:positive?best.count:null,pending:best?.pending??null,review:best?.review??null,stale:true,
    label:(best?'Ostatni dostępny stan: '+best.label+' · ':'')+'Niepełny odczyt kolejki – sprawdź po odświeżeniu'};
}
export function legacyQueueHistory(cardRows,bankRows,incomeRows){
  const out=[],seen=new Set();
  const add=(id,date,description,account,cents,directionUI,category)=>{
    id=String(id||'').replace(/^alerty24-queue\||^external-mail\|/,'');
    if(!id||seen.has(id)||!isoDay(date)?.startsWith('2026-')||!Number.isSafeInteger(cents))return;
    seen.add(id);out.push({id,date:isoDay(date),description,account,cents:Math.abs(cents),currency:'PLN',directionUI,category,status:'Zaksięgowano · 2026'});
  };
  for(const [rs,account] of [[cardRows,'R1'],[bankRows,'R2']])for(const r of rs||[]){
    if(/^POSTED_TEST(?:_|$)/.test(r[3])&&typeof r[4]==='number')add(r[0],r[1],String(r[2]||'Wydatek'),account,Math.round(r[4]*100),'expense',String(r[5]||'').includes('!')?String(r[5]).split('!')[0].replace(/^T\d+\s+/,''):'');
  }
  for(const r of incomeRows||[])if(r[5]&&Number.isSafeInteger(r[3]))add(r[0],r[4],String(r[2]||r[1]||'Wpływ'),' ',r[3],'income',String(r[1]||''));
  return out;
}
function historyCorrectionForm(card,e,opts){
  const d=make('details');d.style.gridColumn='1/-1';d.append(make('summary','Popraw kategorię lub opis'));
  d.setAttribute('data-assignment-edit','');
  const choices=yearDetailChoices(opts.planRows),[dl,desc]=field('Nowy opis'),original=readYearDetail(e.category,e.sub,e.originalDescription);
  desc.value=original.description;desc.maxLength=200;
  // An old transaction without detail remains unchanged until the owner
  // explicitly chooses a new detail; never silently classify archived spend.
  const oldChoice=[original.displayCategory===healthUnassigned?e.category:original.displayCategory||e.category,original.name||(reservePair(e.category,e.sub)?otherExpenseUnassigned:e.sub)];
  if(!choices.some(x=>x[0]===oldChoice[0]&&x[1]===oldChoice[1])&&yearChoices(opts.planRows,'DBIT').some(x=>x[0]===e.category&&x[1]===e.sub)){
    choices.unshift((oldChoice[0]===clothesCategory&&oldChoice[1]===clothesUnassigned)||reservePair(e.category,e.sub)?[...oldChoice,e.sub]:[e.category,e.sub,e.sub]);
  }
  const selection=yearCategoryPicker(choices,()=>{confirm.checked=false;check();});selection.set(oldChoice);
  const confirm=make('input');confirm.type='checkbox';const label=make('label',' Potwierdzam korektę bez zmiany salda','y-meta');label.append(confirm);
  const button=make('button','Zapisz korektę');button.type='button';button.disabled=true;const status=make('p','','y-meta');let id=null,busy=false,done=false;
  const build=()=>{if(!id)id='correction_'+crypto.randomUUID().replaceAll('-','');const c=yearDetailBooking(selection.read(),desc.value);return [id,e.date,e.account,e.cents,'KOREKTA',c.category,c.sub,'TAK','','',JSON.stringify({original:e.original,currency:'PLN',nativeCents:e.cents,description:c.description})];};
  const check=()=>{try{button.disabled=busy||done||!confirm.checked||!validYearRequest(build(),opts.events,opts.planRows,opts.journal);}catch{button.disabled=true;}};desc.oninput=confirm.onchange=check;
  button.onclick=async()=>{if(button.disabled)return;busy=true;d.setAttribute('aria-busy','true');check();const req=build();let result;try{result=await opts.submit(req);status.textContent=String(result?.message??result);done=true;}catch(err){status.textContent=String(err?.message||err);}finally{busy=false;d.removeAttribute('aria-busy');check();if(done)opts.onSaved?.(req,result);}};
  d.append(selection.root,dl,label,button,status);card.append(d);
}
// Keep the task list first. A card authorization matching the bank difference is
// explained, not a confirmed final settlement. Unknown evidence is never zero.
export function yearSettlementStatus(r,model){
  const lines=Array.isArray(r?.lines)?r.lines:[];
  const pending=model?.pending?.length||0,processing=model?.review?.filter(e=>e.requested).length||0,review=model?.review?.filter(e=>!e.requested).length||0,open=pending+review+processing;
  const explained=lines.filter(x=>x.comparable!==false&&x.account==='R1'&&Number.isSafeInteger(x.pending)&&x.pending>0&&x.difference===-x.pending);
  const differences=lines.filter(x=>x.comparable!==false&&Number.isSafeInteger(x.difference)&&x.difference!==0&&!explained.includes(x));
  const outdated=lines.filter(x=>x.comparable===false&&Number.isFinite(x.bankAt));
  const unknown=lines.filter(x=>!Number.isSafeInteger(x.difference)||x.comparable===false);
  const raw=Number.isSafeInteger(r?.raw)?r.raw:null;
  const complete=!!(model?.known&&r?.complete&&raw!==null&&lines.length>0&&unknown.length===0);
  const ok=complete&&raw===0&&open===0&&differences.length===0&&explained.length===0;
  const hasDifference=(raw!==null&&raw!==0)||differences.length>0;
  return {state:ok?'ok':hasDifference?'difference':open||explained.length?'pending':'unknown',ok,hasDifference,complete,raw,open,pending,review,processing,explained,differences,outdated,unknown,
    balanced:lines.filter(x=>x.comparable!==false&&x.difference===0)};
}
export function showYearQueue(alertRows,onRetry,host,onBudget,options={}){
  const n=shell(host);n.classList.add('assignment-wrap');let hidden=readPrivacy(),kind='expense',tab='pending';
  let activeAlerts=alertRows,model=queueModel(activeAlerts,options);
  // When the outstanding item is an income, opening Przypisz shows it
  // immediately rather than an empty expense view. Manual tabs remain sticky
  // for the lifetime of this view, including background refreshes.
  const actionable=[...model.pending,...model.review.filter(needsQueueReview)];
  if(actionable.some(e=>e.directionUI==='income')&&!actionable.some(e=>e.directionUI==='expense'))kind='income';
  const verifiedReceipts=new Map();
  const body=make('section'),manual=make('section'),status=make('small',undefined,'y-meta'),refreshStatus=make('small',undefined,'y-meta');
  refreshStatus.setAttribute('role','status');
  const top=make('div',undefined,'y-top'),head=make('h1','Przypisz wydatki');
  top.append(head);
  const b=make('button','Odśwież');b.type='button';top.append(b);
  const kindTabs=make('div',undefined,'assignment-filters'),expense=make('button','Wydatki'),income=make('button','Wpływy');
  const tabs=make('div',undefined,'assignment-filters'),pending=make('button'),history=make('button');
  kindTabs.className='assignment-modes';kindTabs.append(expense,income);tabs.append(pending,history);
  const search=make('input');search.type='search';search.placeholder='Szukaj sklepu, pozycji lub kwoty';search.setAttribute('aria-label',search.placeholder);search.className='expense-history-search';search.hidden=true;let query='',historyLimit=50;
  const control=make('details',undefined,'u47-control');
  control.style.margin='0 0 12px';
  let refreshTimer,refreshDelay=3000;
  const editing=()=>!!n.querySelector('[data-assignment-edit][open]');
  function scheduleRefresh(delay=refreshDelay){
    clearTimeout(refreshTimer);
    refreshTimer=setTimeout(()=>{
      if(!n.isConnected)return;
      if(document.hidden||b.disabled||editing()||n.querySelector('[aria-busy="true"]')){scheduleRefresh(Math.max(delay,3000));return;}
      refreshQueue(true);
    },delay);
  }
  function mergeReceipts(rows){
    if(!yearDecisionRows(rows))return rows;
    const result=rows.slice(),ids=new Set(result.slice(1).map(r=>String(r[0])));
    for(const [id,row] of verifiedReceipts)if(!ids.has(id))result.push(row);
    return result;
  }
  function afterSave(req,result){
    if(!n.isConnected)return;
    const receipt=result?.receipt;
    if(Array.isArray(receipt)&&Array.isArray(req)&&req.every((v,i)=>(i>=8&&i!==10)||String(v)===String(receipt[i]??''))&&yearDecisionRows(opts.decisions)){
      verifiedReceipts.set(String(req[0]),receipt);
      opts.decisions=mergeReceipts(opts.decisions.filter((r,i)=>i===0||String(r[0])!==String(req[0])));
      model=queueModel(activeAlerts,opts);
      updateControl();toggle();
      refreshStatus.textContent='Przypisanie zapisane. Sprawdzam potwierdzenie księgowania w tle.';
    }
    refreshDelay=3000;scheduleRefresh(0);
  }
  let opts={...options,events:alertEvidence(activeAlerts)||[],submit:model.known?options.submit:null,onSaved:afterSave};
  n.addEventListener('budget-year-queue-refresh',()=>{refreshDelay=3000;scheduleRefresh(0);});
  // Collapsed on entry, and never force open on a refresh/status change.
  control.open=false;
  function updateControl(){
    const r=opts.reconciliation,s=yearSettlementStatus(r,model);
    control.dataset.state=s.state;
    const fmt=v=>v==null?'—':hidden?'•••':money.format(v/100);
    const head=make('summary'),heading=make('span',undefined,'u47-compact-heading');
    const title=s.ok?'✓ Rozliczenie zgodne':s.hasDifference?'Różnica do uzgodnienia':s.outdated.length?'Saldo karty aktualizowane z alertów':s.processing||s.explained.length?'Trwa księgowanie':'Kontrola w toku';
    heading.append(make('span',title,'u47-compact-title'));
    const info=[];
    if(s.ok)info.push(fmt(0));
    else{
      if(s.differences.length)info.push(s.differences.map(x=>x.label+': '+fmt(x.difference)).join(' · '));
      if(s.raw!==null&&s.raw!==0)info.push('Budżet: '+fmt(s.raw));
      if(s.outdated.length)info.push('Ostatni odczyt karty: '+new Intl.DateTimeFormat('pl-PL',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Warsaw'}).format(s.outdated[0].bankAt));
      if(s.pending)info.push('Do przypisania: '+s.pending);
      if(s.processing)info.push('Zapisane: '+s.processing);
      if(s.review)info.push('Do wyjaśnienia: '+s.review);
      if(!s.complete&&!s.outdated.length)info.push('Brak pełnego potwierdzenia');
    }
    if(info.length)heading.append(make('span',info.join(' · '),'u47-compact-subtitle'));
    head.append(heading);
    const details=make('div',undefined,'u47-compact-details');
    const line=(label,amount)=>{const a=make('div',undefined,'y-line');a.append(make('span',label),make('strong',fmt(amount)));details.append(a);};
    line('Kontrola budżetu 2026',s.raw);
    for(const x of s.differences){
      line(x.label,x.difference);
      details.append(make('small','Budżet: '+fmt(x.expected)+' · '+(x.account==='R1'?'Bank: ':'Maile: ')+fmt(x.observed)));
    }
    for(const x of s.explained){
      line('Karta · oczekujące płatności',x.pending);
      details.append(make('small','Różnica odpowiada autoryzacjom. Czekają na rozliczenie.'));
    }
    for(const x of s.outdated){
      if(Number.isSafeInteger(x.mailEstimate))line(x.label+' · limit według alertów',x.mailEstimate);
      line(x.label+' · porównanie ze starszym odczytem',x.difference);
      details.append(make('small','Odczyt bankowy '+new Intl.DateTimeFormat('pl-PL',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Warsaw'}).format(x.bankAt)+' · '+fmt(x.observed)+'; budżet '+fmt(x.expected)+'. '+(x.reason||'Czekamy na aktualny odczyt.')+'. To nie jest jeszcze potwierdzona różnica.'));
    }
    if(s.balanced.length)details.append(make('p','Zgodne: '+s.balanced.map(x=>x.label).join(', ')+'.'));
    if(s.unknown.length)details.append(make('p','Brak pełnego odczytu: '+s.unknown.map(x=>x.label).join(', ')+'.'));
    if(s.pending||s.review||s.processing)details.append(make('p','Do przypisania: '+s.pending+' · zapisane: '+s.processing+' · do wyjaśnienia: '+s.review+'.'));
    if(!s.complete)details.append(make('p','Nie wszystkie dane zostały potwierdzone.'));
    if(Number.isFinite(r?.readAt))details.append(make('time','Odczyt '+new Intl.DateTimeFormat('pl-PL',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Warsaw'}).format(r.readAt)));
    control.replaceChildren(head,details);
  }
  updateControl();
  n.append(top,refreshStatus,control,kindTabs,tabs,search,status,body,manual);
  function renderCard(e,mode){
    const card=make('article',undefined,'y-alert phone-expense');
    const title=make('strong',queueDescription(e)+' · '+queueAccountLabel(e.account));
    card.append(title,make('b',e.cents===null?'—':hidden?'•••':e.currency==='PLN'?money.format(e.cents/100):(e.cents/100).toLocaleString('pl-PL')+' '+e.currency));
    const date=e.date?e.date+(e.date<'2027-01-01'?' · rozliczenie 2026':''):'Brak daty księgowania w mailu';
    card.append(make('small',date,'y-meta'));
    if(mode==='history'){if(e.category)card.append(make('small',[e.displayCategory||e.category,e.detailName||(combinedHealthPair(e.category,e.sub)?'':reservePair(e.category,e.sub)?otherExpenseUnassigned:e.sub)].filter((x,i,a)=>x&&a.indexOf(x)===i).join(' · '),'y-meta'));card.append(make('small',e.status,'y-meta'));if(e.correctable&&typeof opts.submit==='function')historyCorrectionForm(card,e,opts);return card;}
    if(mode==='pending'){
      const d=make('details');d.style.gridColumn='1/-1';d.append(make('summary','Wybierz kategorię'));
      d.setAttribute('data-assignment-edit','');
      if(e.legacyActive){
        if(e.assignmentError)d.append(make('p','Nie potwierdzono zapisu: '+e.assignmentError,'y-note'));
        if(typeof opts.renderLegacyAssignment==='function')opts.renderLegacyAssignment(d,e,()=>{refreshDelay=3000;scheduleRefresh(0);});
        else d.append(make('p','Odśwież kolejkę, aby potwierdzić dostęp do grudnia.','y-meta'));
      }else yearDecisionForm(d,e,opts);card.append(d);
    }else{
      const reason=e.autoTransfer?'Przelew własny – automat uzgadnia drugą stronę lub zapis. Nie przypisuj do wydatków ani wpływów.':e.assignmentError?'Wymaga wyjaśnienia: '+e.assignmentError:e.conflict?'Sprzeczne kopie alertu – do kontroli':e.requested?(e.receiptConfirmed?'Przypisanie zapisane · oczekuje na odczyt dziennika':'Przypisanie zapisane · oczekuje na księgowanie'):e.legacy?'Autoryzacja z 2026 – oczekuje na rozliczenie':e.date?.startsWith('2026-')?'Operacja z poprzedniego roku – nie przypisuj w 2027':!e.date?'Wymaga ustalenia daty operacji, nie daty odbioru maila':'Wymaga uzgodnienia źródła przed przypisaniem';
      card.append(make('small',reason,'y-meta'));
      if(e.requested&&!e.legacy)yearDecisionForm(card,e,opts);
    }
    return card;
  }
  function toggle(){
    const items=model.pending.filter(e=>e.directionUI===kind),checks=model.review.filter(e=>e.directionUI===kind),past=model.history.filter(e=>e.directionUI===kind);
    const processing=checks.filter(e=>e.requested),exceptions=checks.filter(e=>!e.requested);
    head.textContent=kind==='expense'?'Przypisz wydatki':'Przypisz wpływy';
    expense.setAttribute('aria-pressed',String(kind==='expense'));income.setAttribute('aria-pressed',String(kind==='income'));
    pending.setAttribute('aria-pressed',String(tab==='pending'));history.setAttribute('aria-pressed',String(tab==='history'));
    pending.textContent='Do przypisania · '+(model.known?items.length:'—');history.textContent='Historia · '+(past.length+processing.length);
    body.replaceChildren();manual.replaceChildren();status.textContent=tab==='history'?'Zapisane przypisania i zaksięgowane operacje.':'Nowe i zaległe operacje z maili.';
    search.hidden=tab!=='history';
    if(tab==='history'){
      const filtered=past.filter(e=>[queueDescription(e),queueAccountLabel(e.account),e.description,e.account,e.displayCategory,e.category,e.detailName,e.sub,e.date,Number.isFinite(e.cents)?money.format(e.cents/100):''].join(' ').toLocaleLowerCase('pl').includes(query.toLocaleLowerCase('pl')));
      const waiting=processing.filter(e=>[queueDescription(e),e.date,e.account,e.description].join(' ').toLocaleLowerCase('pl').includes(query.toLocaleLowerCase('pl')));
      if(waiting.length){const d=make('details',undefined,'compact-pending');d.dataset.processing='';d.append(make('summary','W trakcie księgowania · '+waiting.length));waiting.forEach(e=>d.append(renderCard(e,'review')));body.append(d);}
      if(!filtered.length&&!waiting.length)body.append(make('p','Brak potwierdzonych pozycji w odczytanych rejestrach.'));
      filtered.slice(0,historyLimit).forEach(e=>body.append(renderCard(e,'history')));
      if(filtered.length>historyLimit){const more=make('button','Pokaż kolejne pozycje ('+(filtered.length-historyLimit)+')');more.type='button';more.onclick=()=>{historyLimit+=50;toggle();};body.append(more);}return;
    }
    items.forEach(e=>body.append(renderCard(e,'pending')));
    // Accepted instructions live exclusively in history, where they remain
    // explicitly pending until an independent journal receipt arrives.
    if(exceptions.length){const d=make('details',undefined,'compact-pending');d.dataset.exceptions='';d.open=true;d.append(make('summary','Do uzgodnienia · '+exceptions.length));exceptions.forEach(e=>d.append(renderCard(e,'review')));body.append(d);}
    if(!items.length&&!exceptions.length)body.append(make('p',model.known?'Brak kolejnych operacji do przypisania.':'Nie udało się potwierdzić listy.'));
    if(kind==='income'&&typeof opts.openTradeInterest==='function'){
      for(const [account,label] of [['TRRazem','Odsetki TR – Sebastian i tata'],['TREwa','Odsetki TR – Ewa']]){
        const d=make('details',undefined,'y-category tr-interest'),summary=make('summary',label),mount=make('div'),receipt=make('p','','y-meta tr-interest-receipt');
        d.setAttribute('data-assignment-edit','');receipt.setAttribute('role','status');
        const close=()=>{d.open=false;mount.replaceChildren();};
        summary.onclick=event=>{
          event.preventDefault();
          if(d.open){if(!d.querySelector('[aria-busy="true"]'))close();return;}
          d.open=true;receipt.textContent='';mount.textContent='Wczytuję formularz…';
          try{Promise.resolve(opts.openTradeInterest(account,mount,message=>{receipt.textContent=message;},close)).catch(error=>{if(d.open)mount.textContent=error.message||'Nie udało się otworzyć. Zamknij i spróbuj ponownie.';});}
          catch(error){mount.textContent=error.message||'Nie udało się otworzyć. Zamknij i spróbuj ponownie.';}
        };
        d.append(summary,mount);manual.append(d,receipt);
      }
    }
    if(typeof opts.submit==='function'&&yearDecisionRows(opts.decisions)!==null){
      const actions=kind==='expense'?[['Dodaj wydatek ręcznie',{type:'WYDATEK'}],['Dodaj operację w EUR',{type:'WYDATEK',euro:true}],['Przesunięcie środków / inwestycje',{type:'TRANSFER'}]]:[['Dodaj wpływ ręcznie',{type:'WPŁYW'}],['Dodaj operację w EUR',{type:'WPŁYW',euro:true}],['Odsetki bankowe (inne niż TR)',{type:'WPŁYW',interest:true}]];
      for(const [label,preset] of actions){const d=make('details',undefined,'y-category');d.setAttribute('data-assignment-edit','');d.append(make('summary',label));yearDecisionForm(d,null,opts,preset);manual.append(d);}
    }
  }
  async function refreshQueue(background=false){
    if(b.disabled)return;
    if(n.querySelector('[aria-busy="true"]')){refreshStatus.textContent='Poczekaj na potwierdzenie zapisu.';return;}
    b.disabled=true;if(!background){body.inert=true;manual.inert=true;b.textContent='Odświeżam…';refreshStatus.textContent='Pobieram aktualne dane…';}
    try{
      const next=await onRetry();
      if(!n.isConnected)return;
      const nextOptions={...next.options,decisions:mergeReceipts(next.options.decisions)};
      const updated=queueModel(next.alerts,nextOptions);
      if(!updated.known)throw Error('Niepełny odczyt kolejki.');
      if(background&&(editing()||n.querySelector('[aria-busy="true"]'))){scheduleRefresh(3000);return;}
      const unchanged=JSON.stringify([model,opts.events,opts.planRows,opts.decisions,typeof opts.submit])===JSON.stringify([updated,alertEvidence(next.alerts)||[],nextOptions.planRows,nextOptions.decisions,typeof nextOptions.submit]);
      const oldY=window.scrollY,reviewOpen=body.querySelector('details[data-exceptions]')?.open,processingOpen=body.querySelector('details[data-processing]')?.open;
      activeAlerts=next.alerts;model=updated;opts={...nextOptions,events:alertEvidence(activeAlerts)||[],submit:nextOptions.submit,onSaved:afterSave};
      updateControl();
      if(!unchanged){toggle();const review=body.querySelector('details[data-exceptions]'),processing=body.querySelector('details[data-processing]');if(review&&reviewOpen!==undefined)review.open=reviewOpen;if(processing&&processingOpen!==undefined)processing.open=processingOpen;window.scrollTo(0,oldY);}
      n.querySelector('[data-year-queue-warning]')?.remove();
      refreshStatus.textContent='Odświeżono · '+new Intl.DateTimeFormat('pl-PL',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Warsaw'}).format(new Date());
    }catch(error){
      if(n.isConnected)refreshStatus.textContent='Nie udało się odświeżyć. Zachowano ostatni odczyt. Spróbuj ponownie.';
    }finally{
      b.disabled=false;body.inert=false;manual.inert=false;b.textContent='Odśwież';
      if(model.review.some(e=>e.requested||e.autoTransfer)){refreshDelay=Math.min(30000,Math.max(3000,refreshDelay*2));scheduleRefresh();}
    }
  }
  b.onclick=()=>refreshQueue(false);
  if(model.review.some(e=>e.requested||e.autoTransfer))scheduleRefresh();
  search.oninput=()=>{query=String(search.value||'');historyLimit=50;toggle()};expense.onclick=()=>{kind='expense';toggle()};income.onclick=()=>{kind='income';toggle()};pending.onclick=()=>{tab='pending';toggle()};history.onclick=()=>{tab='history';toggle()};toggle();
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
    const isPartial=actual.state==='partial',isEmpty=actual.state==='empty';
    const hero=make('article',undefined,'y-hero');
    hero.append(make('p',isPartial||isEmpty?'Pozostało z zaksięgowanych operacji':'Plan do dyspozycji'),make('strong',fmt(isPartial?actual.income-actual.expenses-actual.allocations:isEmpty?0:plan.remainder)),make('small','Plan przed projektem mieszkania: '+fmt(plan.remainder)));
    const grid=make('div',undefined,'y-grid');grid.append(tile('Wpływy',isEmpty?0:actual.income,plan.income),tile('Wydatki',isEmpty?0:actual.expenses,plan.expenses));if(isPartial||isEmpty){const a=make('article',undefined,'y-card');a.append(make('p','Rozdysponowano'),make('strong',fmt(isEmpty?0:actual.allocations)));grid.append(a);}
    const note=make('p',actual.state==='error'?'Wykonanie wstrzymane: kontrola dziennika wykazała błąd lub niepełne dane.':
      isPartial?'Wykonanie – potwierdzone zapisy dziennika 2027. Otwarte alerty rozlicz osobno.':isEmpty?'W dzienniku nie ma jeszcze zaksięgowanych operacji tego miesiąca. Otwarte alerty nie są wliczone.':
      'Wykonanie niepotwierdzone. Nie pokazujemy 0 zł ani kwot z grudnia jako wykonania stycznia.','y-note');
    const actions=make('div',undefined,'y-actions');actions.append(action('Odśwież dane',onRetry),action('Grudzień 2026',onArchive));
    const goals=action('Oszczędności i kredyty · plan i wykonanie',()=>{});goals.dataset.monthlyGoals='savings';goals.dataset.period=current.year+'-'+select.value.padStart(2,'0');actions.append(goals);
    content.replaceChildren(hero,grid,note,actions,make('h2','Wydatki według kategorii'));
    const categories=plan.categories.map(c=>({...c,actual:actual.categories.find(x=>x.name===c.name)}));
    categories.sort((a,b)=>(b.actual?.actual??-1)-(a.actual?.actual??-1)||b.value-a.value);
    for(const c of categories){
      const details=make('details',undefined,'y-category'),summary=make('summary'),title=make('div',undefined,'y-line');
      title.append(make('span',c.name,'y-category-name'),make('strong',fmt(isEmpty?0:c.actual?.actual)));
      summary.append(title);
      const bar=make('div',undefined,'y-progress'),fill=make('span');
      if(c.actual?.actual!=null&&c.value>0&&!hidden){fill.style.width=Math.max(0,Math.min(100,100*c.actual.actual/c.value))+'%';if(c.actual.actual>c.value)fill.style.background='#b04936';}
      bar.append(fill);summary.append(make('div','Plan: '+fmt(c.value)+' · '+(isEmpty?'Pozostało: '+fmt(c.value):c.actual?.actual==null?'wykonanie niepotwierdzone':'Pozostało: '+fmt(c.value-c.actual.actual)),'y-meta'),bar);details.append(summary);
      for(const l of c.limits){const item=make('div',undefined,'y-detail'),a=c.actual?.limits.find(x=>x.name===l.name)?.actual;item.append(line(l.name,isEmpty?0:a),make('div','Plan: '+fmt(l.value),'y-meta'));details.append(item);}
      content.append(details);
    }
    const alerts=alertEvidence(alertRows);
    if(m===1){const d=make('details',undefined,'y-category');d.append(make('summary','Kontrola alertów z przełomu roku'+(alerts?' · '+alerts.length:''),'y-category-name'));d.append(alertList(alertRows,hidden));content.append(d);}
  }
  select.onchange=render;render();return n;
}


// Read-only adapter for the established monthly dashboard. The native journal
// remains the sole source of 2027 actuals; no writes or migration take place here.
const sumCents=xs=>xs.reduce((s,n)=>s+Math.round(n*100),0)/100;
const diffMoney=(a,b)=>Math.round((a-b)*100)/100;
const monthKey=(year,month)=>year+'-'+String(month).padStart(2,'0');
const periodNow=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit'}).format(new Date());
const readJournalHeader=['ID wiersza','ID operacji','ID źródła','Data operacji ISO','Miesiąc','Typ','Kategoria','Podkategoria','Z rachunku','Na rachunek','Grosze','Stan','Kontrola','Kwota zdarzenia gr','Dane operacji JSON'];
const monthsShort=['Sty','Lut','Mar','Kwi','Maj','Cze','Lip','Sie','Wrz','Paź','Lis','Gru'];
const monthsFull=['Styczeń','Luty','Marzec','Kwiecień','Maj','Czerwiec','Lipiec','Sierpień','Wrzesień','Październik','Listopad','Grudzień'];
const allocationArt=['hipoteka','children','cash','retirement','cash'];

const sebastianSalary='Pensja i świadczenie · Sebastian';
const ewaSalary='Pensja i świadczenie · Ewa';
const childrenBenefit='800+ na dwoje dzieci';
// Bank operation date and budget period are independent. Only clearly identified
// Sebastian payroll in the last seven calendar days is available next month.
// No new journal row or balance adjustment is ever created by this projection.
function confirmedMonth(planRows,executionRows,journal,month){
  const key=monthKey(2027,month),p=monthOfPlan(planRows,2027,month),e=monthOfExecution(executionRows,2027,month,p);
  let state=e.state,rows=[];
  if(!Array.isArray(journal)||!readJournalHeader.every((h,i)=>journal[0]?.[i]===h))state='unavailable';
  else if(state==='partial'||state==='empty'){
    const selected=journal.slice(1).filter(r=>r[0]&&(r[4]===key||String(r[3]).startsWith(key)));
    const counts=new Map();
    for(const r of journal.slice(1))if(r[0])counts.set(r[0],(counts.get(r[0])||0)+1);
    if(selected.some(r=>r[4]!==key||!isoDay(r[3])||r[3].slice(0,7)!==key||r[12]!=='OK'||r[11]!=='ZAKSIĘGOWANO'||!Number.isSafeInteger(r[10])||counts.get(r[0])!==1))state='error';
    else {
      rows=selected.map(r=>{let m={};try{m=JSON.parse(r[14])||{};}catch{}const detail=readYearDetail(r[6],r[7],m.description);return {id:r[0],source:String(r[2]||'').replace(/^MAIL\|/,''),day:r[3],type:r[5],category:r[6],sub:r[7],from:r[8],to:r[9],amount:r[10]/100,description:String(detail.description||detail.name||r[7]||r[5]),originalDescription:String(m.description||''),detailName:detail.name,displayCategory:detail.displayCategory,correctionOf:typeof m.correctionOf==='string'?m.correctionOf:''};});
      const sum=(type,filter=()=>true)=>sumCents(rows.filter(r=>r.type===type&&filter(r)).map(r=>r.amount));
      if((state==='empty'&&selected.length)||(state==='partial'&&(!selected.length||sum('WPŁYW')!==e.income||sum('WYDATEK')!==e.expenses||sum('ALOKACJA')!==e.allocations||
          e.categories.some(c=>sum('WYDATEK',r=>r.category===c.name)!==c.actual||c.limits.some(l=>sum('WYDATEK',r=>r.category===c.name&&r.sub===l.name)!==l.actual)))))state='error';
    }
  }
  return {e,state,rows:state==='partial'||state==='empty'?rows:[]};
}
function monthEndSalary(row,evidence){
  if(row.type!=='WPŁYW'||row.sub!==sebastianSalary||row.amount<=0)return false;
  const [y,m,d]=row.day.split('-').map(Number);
  if(d<new Date(Date.UTC(y,m,0)).getUTCDate()-6)return false;
  const event=evidence.get(row.source);
  const title=(row.originalDescription+' '+(event&&!event.conflict?event.description:'')).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  // Benefits, bonuses, investments and refunds must never be inferred to be salary.
  if(/swiadczeni|zasilek|premi|bonus|zwrot|dywidend|odsetk|wyplata[ -]+srodk/.test(title))return false;
  return /wynagrodzeni|pensj|\bxtb\b/.test(title);
}
// Approved annual allocation: clothing 22,500 / health 10,700 out of 33,200.
// Allocate proportionally to the existing monthly limits, with exact cents
// and largest remainders. Every original month's total is conserved.
export function healthClothesLimits(planRows){
  const budgets=Array.from({length:12},(_,i)=>{
    const c=monthOfPlan(planRows,2027,i+1).categories.find(c=>c.name===combinedHealth);
    if(!c||c.limits.length!==1||c.limits[0].name!==combinedHealth||c.value<0)throw Error('Nie rozpoznano wspólnego limitu zdrowia i odzieży.');
    return Math.round(c.value*100);
  });
  const numerator=22500,denominator=33200;
  const total=budgets.reduce((n,x)=>n+x,0),target=Math.round(total*numerator/denominator);
  const quantum=target%5000===0&&budgets.every(n=>n%5000===0)?5000:1;
  const allocations=budgets.map((n,i)=>({i,amount:Math.floor(n/quantum*numerator/denominator),remainder:n/quantum*numerator%denominator}));
  let remaining=target/quantum-allocations.reduce((n,x)=>n+x.amount,0);
  for(const a of [...allocations].sort((a,b)=>b.remainder-a.remainder||a.i-b.i))if(remaining>0){a.amount++;remaining--;}
  return allocations.map((a,i)=>({clothes:a.amount*quantum/100,health:(budgets[i]-a.amount*quantum)/100}));
}
export function splitHealthClothesCategories(planRows,month,categories,known){
  const original=categories.find(c=>c.name===combinedHealth);
  if(!original)return categories;
  const limits=healthClothesLimits(planRows)[month-1];
  if(!limits)throw Error('Brak limitu odzieży dla wybranego miesiąca.');
  const raw=original.subcategories.find(x=>x.name===combinedHealth);
  if(!raw)throw Error('Nie rozpoznano pozycji zdrowie / odzież.');
  const entries=known?raw.entries||[]:[];
  const classified=entries.map(e=>({...e,detail:readYearDetail(combinedHealth,combinedHealth,e.originalDescription??e.description)}));
  const select=(category,name)=>classified.filter(e=>e.detail.displayCategory===category&&(!name||e.detail.name===name));
  const subtotal=rr=>known?sumCents(rr.map(r=>r.amount)):null;
  const sub=(name,rr,legacy=false)=>({name,budget:null,execution:subtotal(rr),remaining:null,entries:rr,detailGroups:[],...(legacy?{legacy:true}:{})});
  const healthRows=select(healthCategory),clothesRows=select(clothesCategory),other=select(healthUnassigned);
  const c=(name,budget,items,rr)=>({name,budget,execution:subtotal(rr),remaining:known?diffMoney(budget,subtotal(rr)):null,subcategories:items});
  const health=c(healthCategory,limits.health,healthDetails.map(p=>sub(p,select(healthCategory,p))),healthRows);
  const clothing=c(clothesCategory,limits.clothes,[...clothesPeople.map(p=>sub(p,select(clothesCategory,p))),
    sub(clothesUnassigned,select(clothesCategory,clothesUnassigned),true)],clothesRows);
  const split=[health,clothing];
  if(other.length)split.push(c(healthUnassigned,0,[sub('Bez szczegółowego przypisania',other,true)],other));
  if(known&&sumCents(split.map(x=>x.execution))!==original.execution)throw Error('Nie uzgodniono podziału wykonania zdrowia i odzieży.');
  return categories.flatMap(x=>x===original?split:[x]);
}
// A persisted, validated expense assignment is usable for planning immediately.
 // It is not a ledger entry; any journal evidence for the source suppresses
 // the preview, including split/partial or failed posting evidence.
export function pendingYearExpenseRows(planRows,journal,alertRows,decisionRows,month){
  const decisions=yearDecisionRows(decisionRows),events=alertEvidence(alertRows);
  if(!decisions||events===null||!readJournalHeader.every((h,i)=>journal?.[0]?.[i]===h))return [];
  const key=monthKey(2027,month),seen=new Map(),used=new Set();
  for(const r of journal.slice(1))if(r[0]){
    for(const v of [r[0],r[1],r[2]])for(const x of String(v||'').split('|'))used.add(x);
    try{const m=JSON.parse(r[14]||'{}');if(m.peer)used.add(m.peer);}catch{}
  }
  for(const req of decisions){
    if(!seen.has(req[0]))seen.set(req[0],[]);
    seen.get(req[0]).push(req);
  }
  const out=[];
  for(const [id,requests] of seen){
    // Conflicting or duplicate instructions are never previewed.
    if(requests.length!==1||used.has(id))continue;
    const req=requests[0],type=req[4],status=String(req[8]||''),result=String(req[9]||'');
    if(!['WYDATEK','ZWROT'].includes(type)||!isoDay(req[1])||req[1].slice(0,7)!==key||
       !((status===''&&result==='')||(status==='ZAKSIĘGOWANO'&&/^Zapis potwierdzony(?:\s|$)/.test(result)))||
       !validYearRequest(req,events,planRows,journal))continue;
    const meta=JSON.parse(req[10]),parts=meta.parts||[{category:req[5],sub:req[6],cents:req[3],description:meta.description}];
    for(const [i,p] of parts.entries()){
      const detail=readYearDetail(p.category,p.sub,p.description);
      out.push({id:'pending|'+id+'|'+i,source:id,day:req[1],type:'WYDATEK',category:p.category,sub:p.sub,
        from:type==='WYDATEK'?req[2]:'',to:type==='ZWROT'?req[2]:'',amount:(type==='ZWROT'?-1:1)*p.cents/100,
        description:String(detail.description||detail.name||p.sub),originalDescription:String(p.description||''),
        detailName:detail.name,displayCategory:detail.displayCategory,correctionOf:'',pending:true});
    }
  }
  return out;
}
export function yearDashboard(planRows,executionRows,journal,month,now=periodNow(),priorSalary=null,alertRows=null,decisionRows=null){
  const key=monthKey(2027,month), p=monthOfPlan(planRows,2027,month), e=monthOfExecution(executionRows,2027,month,p);
  const col=planRows[0].indexOf(key);
  const planAmount=r=>{if(typeof r[col]!=='number'||!Number.isFinite(r[col]))throw Error('Brak kwoty planu.');return r[col];};
  const incomes=planRows.filter(r=>r[0]==='Wpływ').map(r=>({name:r[1],plan:planAmount(r),actual:null}));
  if(sumCents(incomes.map(x=>x.plan))!==p.income)throw Error('Niezgodny plan wpływów.');
  const allocations=allocationChoices.map((name,i)=>{
    const row=planRows.find(r=>r[0]==='Pozostałe przepływy'&&r[1]===name);
    if(!row)throw Error('Brak planu alokacji.');
    return {name,art:allocationArt[i],plan:planAmount(row),actual:null};
  });
  const plannedReserve=planAmount(planRows.find(r=>r[15]==='Plan 2027!23'));
  const selected=confirmedMonth(planRows,executionRows,journal,month);
  let {state,rows}=selected,transfers=[],carryIn=[],carryOut=[];
  const evidence=new Map((alertEvidence(alertRows)||[]).map(x=>[x.id,x]));
  if(state==='partial'||state==='empty'){
    const sum=(type,filter=()=>true)=>sumCents(rows.filter(r=>r.type===type&&filter(r)).map(r=>r.amount));
    for(const i of incomes)i.actual=sum('WPŁYW',r=>r.sub===i.name);
    const other=diffMoney(sum('WPŁYW'),sumCents(incomes.map(x=>x.actual)));
    if(other)incomes.push({name:'Pozostałe wpływy',plan:0,actual:other});
    for(const a of allocations)a.actual=sum('ALOKACJA',r=>r.sub===a.name);
    if(sumCents(allocations.map(x=>x.actual))!==sum('ALOKACJA'))state='error';
    transfers=rows.filter(r=>r.type==='TRANSFER');
    carryOut=rows.filter(r=>monthEndSalary(r,evidence));
    if(month===1){
      // Cross-year bridge is verified against the archived salary in the caller.
      // It is already present in December bank balances and is NOT imported again.
      if(Number.isFinite(priorSalary)&&priorSalary>0)carryIn=[{id:'salary-opening-2026-12',day:'2026-12-30',amount:priorSalary}];
      else state='unavailable';
    }else{
      const previous=confirmedMonth(planRows,executionRows,journal,month-1);
      if(previous.state!=='partial'&&previous.state!=='empty')state='unavailable';
      else carryIn=previous.rows.filter(r=>monthEndSalary(r,evidence));
    }
    const salary=incomes.find(i=>i.name===sebastianSalary);
    if(!salary)throw Error('Brak źródła wynagrodzenia Sebastiana.');
    salary.actual=sumCents([salary.actual,...carryIn.map(r=>r.amount),...carryOut.map(r=>-r.amount)]);
    salary.carriedIn=carryIn;salary.carriedOut=carryOut;
  }
  const known=state==='partial'||state==='empty';
  const current=key===now,future=key>now;
  for(const i of incomes){
    const paid=rows.some(r=>r.type==='WPŁYW'&&r.sub===i.name&&!carryOut.some(x=>x.id===r.id))||i.carriedIn?.length>0;
    // In the current month only, keep the expected Ewa salary and the unreceived
    // part of 800+ in the budget, not in bank balances or the posting journal.
    // 800+ may arrive as two separate 800 PLN receipts: replace only the part
    // actually confirmed, and never add the full plan on top of a receipt.
    i.provisional=known&&current?(i.name===ewaSalary&&!paid?Math.max(0,i.plan):
      i.name===childrenBenefit?Math.max(0,diffMoney(i.plan,Math.max(0,i.actual))):0):0;
    i.basis=!known?'unknown':future?'plan':i.provisional>0?(paid?'partial':'plan'):paid?'actual':'waiting';
    i.usable=!known?null:future?i.plan:sumCents([i.actual,i.provisional]);
  }
  const provisional=current&&known?sumCents(incomes.map(i=>i.provisional)):0;
  if(!known){for(const i of [...incomes,...allocations]){i.actual=null;i.carriedIn=[];i.carriedOut=[];}rows=[];transfers=[];carryIn=[];carryOut=[];}
  const bankIncome=known?(e.income??0):null;
  const actualIncome=known?sumCents([bankIncome,...carryIn.map(r=>r.amount),...carryOut.map(r=>-r.amount)]):null;
  const actualExpense=known?(e.expenses??0):null,actualAlloc=known?(e.allocations??0):null;
  const previews=known&&!future?pendingYearExpenseRows(planRows,journal,alertRows,decisionRows,month):[];
  const pendingExpense=sumCents(previews.map(r=>r.amount));
  const pendingExpenseCount=new Set(previews.map(r=>r.source)).size;
  const displayExpense=known?sumCents([actualExpense,pendingExpense]):null;
  const effectiveIncome=known?sumCents([actualIncome,provisional]):null;
  const available=known?diffMoney(diffMoney(effectiveIncome,displayExpense),actualAlloc):null;
  const remainingAllocation=known?sumCents(allocations.map(a=>Math.max(0,diffMoney(a.plan,a.actual??0)))):null;
  // Plan reserve is separate from listed allocations, not an already posted debit.
  const forecastIncome=known?sumCents(incomes.map(i=>i.basis==='partial'?i.usable:i.basis==='actual'||i.actual?i.actual:i.basis==='waiting'?i.plan:i.usable)):null;
  // Keep the append-only audit ledger intact, but show only effective expense entries.
  const reversed=new Set(rows.filter(r=>r.type==='WYDATEK'&&r.correctionOf&&r.amount<0).map(r=>r.correctionOf));
  const visibleRows=[...rows.filter(r=>!reversed.has(r.id)&&!(r.correctionOf&&r.amount<0)),...previews];
  const baseCategories=p.categories.map(c=>{
    const a=known?e.categories.find(x=>x.name===c.name):null, execution=known?sumCents([a?.actual??0,...previews.filter(r=>r.category===c.name).map(r=>r.amount)]):null;
    return {name:c.name,budget:c.value,execution,remaining:known?diffMoney(c.value,execution):null,subcategories:c.limits.map(l=>{
      const x=known?sumCents([a?.limits.find(v=>v.name===l.name)?.actual??0,...previews.filter(r=>r.category===c.name&&r.sub===l.name).map(r=>r.amount)]):null;
      const entries=known?visibleRows.filter(r=>r.type==='WYDATEK'&&r.category===c.name&&r.sub===l.name):[];
      return {name:l.name,budget:l.value,execution:x,remaining:known?diffMoney(l.value,x):null,entries,detailGroups:yearDetailGroups(c.name,l.name,entries,known)};
    })};
  });
  const markPending=(item,entries)=>{
    const pending=entries.filter(r=>r.pending),amount=sumCents(pending.map(r=>r.amount));
    return {...item,pendingExpense:amount,pendingExpenseCount:new Set(pending.map(r=>r.source)).size,
      confirmedExecution:known?diffMoney(item.execution,amount):null};
  };
  const categories=splitHealthClothesCategories(planRows,month,baseCategories,known).map(c=>c.name===reserveCategory?{
    ...c,name:otherExpenseCategory,subcategories:c.subcategories.map(l=>l.name===reserveBucket?{...l,name:otherExpenseBucket}:l)
  }:c).map(c=>markPending({...c,subcategories:c.subcategories.map(l=>markPending({
    ...l,detailGroups:(l.detailGroups||[]).map(g=>markPending(g,g.entries||[]))
  },l.entries||[]))},c.subcategories.flatMap(l=>l.entries||[])));
  const remainingExpense=known?sumCents(categories.map(c=>Math.max(0,diffMoney(c.budget,c.execution)))):null;
  const outlook=known?future?p.remainder:current?diffMoney(diffMoney(diffMoney(forecastIncome,displayExpense+remainingExpense),actualAlloc+remainingAllocation),plannedReserve):diffMoney(diffMoney(actualIncome,displayExpense),actualAlloc):null;
  return {native2027:true,year:2027,monthNumber:month,maxYear:2027,maxMonth:12,isCurrentMonth:key===now,isClosedMonth:key<now,
    dochody:actualIncome,wydatki:displayExpense,financialFlows:{},categories,
    native:{state,known,planIncome:p.income,planExpense:p.expenses,planRemainder:p.remainder,plannedReserve,incomes,allocations,actualAlloc,
      bankIncome,carryIn,carryOut,actualExpense,pendingExpense,pendingExpenseCount,actualRemainder:known?diffMoney(diffMoney(actualIncome,actualExpense),actualAlloc):null,effectiveIncome,provisional,available,outlook,forecastIncome,remainingExpense,remainingAllocation,rows:visibleRows,transfers,readAt:Date.now()}};
}
// Same cumulative allowance and thresholds as the 2026 T7 daily counter.
export function foodDailyBudget(year,month,execution,now=new Date()){
  if(!Number.isFinite(execution)||!Number.isInteger(year)||!Number.isInteger(month)||month<1||month>12)return null;
  const [currentYear,currentMonth,currentDay]=new Intl.DateTimeFormat('sv-SE',{
    timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit',day:'2-digit'
  }).format(now).split('-').map(Number);
  const selected=year*12+month,current=currentYear*12+currentMonth;
  if(selected>current)return null;
  const dailyLimit=150,daysInMonth=new Date(Date.UTC(year,month,0)).getUTCDate();
  const dayOfMonth=selected===current?currentDay:daysInMonth;
  const cumulativeAllowance=dayOfMonth*dailyLimit;
  const monthExecution=Math.round(execution*100)/100;
  const availableToday=diffMoney(cumulativeAllowance,monthExecution);
  return {dailyLimit,dayOfMonth,daysInMonth,monthNumber:month,year,monthExecution,
    cumulativeAllowance,availableToday,monthlyAllowance:daysInMonth*dailyLimit,
    status:availableToday<0?'over':availableToday<dailyLimit?'warning':'ok'};
}

const archiveHistorySpec=[{"tab":"T4 Finansowe","end":22,"total":21},{"tab":"T5 Mieszkanie","end":57,"total":57},{"tab":"T6 Transport","end":39,"total":39},{"tab":"T7 Wyżywienie i chemia","end":47,"total":47},{"tab":"T8 Rachunki i inne opłaty","end":23,"total":23},{"tab":"T9 Dzieci","end":67,"total":67},{"tab":"T10 Taniec Julki","end":80,"total":80},{"tab":"T11 Zdrowie i uroda","end":45,"total":45},{"tab":"T12 Ubrania i prezenty","end":313,"total":313},{"tab":"T13 Urlop, hobby i rozrywka","end":126,"total":126},{"tab":"T14 Inne wydatki","end":20,"total":20},{"tab":"T15 Jednorazowe wydatki","end":23,"total":23}];
const archiveHistoryLabels={"1:57":"RAZEM:","4:4":"I. RACHUNKI I SUBSKRYPCJE","1:5":"Czynsz","1:8":"Energia elektryczna","1:10":"Rozliczenie mediów - ogrzewanie, woda","1:11":"II. WYPOSAŻENIE I DROBNE ZAKUPY DO MIESZKANIA","4:5":"Internet / TV / telefony + Netflix","4:6":"Spotify","4:7":"Disney+","4:8":"SkyShowtime / Prime Video / Apple TV / Player / HBO","4:9":"Pamięć do iPhone","4:10":"Allegro Smart","4:11":"Synthiaiapp","4:12":"Chat GPT","4:13":"Abonament cookido + diety","4:14":"- Smart Skrtchers","4:15":"Inne abonamenty","3:47":"RAZEM:","3:6":"- Żabka","3:7":"- Biedronka","3:8":"- Lidl","3:9":"- Spar, Auchan, Tesco, Carrefour, Kaufland, Selgros","3:10":"- Hala Wola, Blaszak, bazarek","3:11":"- Lewiatan, Frisco, Dino, inne","3:12":"- piekarnie i cukiernie","3:13":"- wędliny i mięso, ryby, jajka","3:14":"- warzywa, owoce","3:16":"- pączki i lody","3:18":"- McDonald, Popeyes, KFC, Burger King, stacje paliw","3:21":"- Zdrofit","3:22":"- rower (Seba)","3:23":"- bawialnie, basen","3:24":"- Prestige i akrobatyka, zawody, obozy","3:25":"- kino","3:26":"- kateringi","3:27":"- sushi","3:28":"- thai me up","3:29":"- PESTO","3:30":"- COM VIET, EAT MY","3:31":"- CRAZY BUBBLE","3:32":"- TUTTI SANTI","3:33":"- RAMENOWNIA","3:34":"- Villa Ricona","3:35":"- pierogi","3:45":"- Pizza","3:19":"- Seby praca XTB","3:20":"- Ewy praca (Mondelez)","3:36":"- Julka - szkoła","3:5":"- Rossmann i Super Pharm i inne chemiczne","2:39":"RAZEM:","0:6":"- kredyt BMW 540i","2:7":"- dodatkowe tankowania","2:37":"- paliwo","2:30":"V. Wynajem","2:8":"II. Samochody - serwis i eksploatacja","2:21":"III. Ubezpieczenia i opłaty","2:27":"- parking, wjazdówki","2:38":"- autostrada","2:5":"- Seba - komunikacja miejska","2:6":"- Ewa","2:24":"- samolot","2:25":"- PKP, autobus","2:26":"- taxi, UBER, BlaBlaCar, Bolt","2:29":"- bilety komunikacji miejskiej, karty","5:67":"RAZEM:","5:5":"Przedszkole - Oluś","5:6":"Obiady w szkole - Julka","5:10":"Librus","5:26":"Przedmioty do szkoły","5:27":"Wyprawka przedszkole (Oluś)","5:28":"Rada Rodziców","5:29":"Składki klasowe i przedszkolne","5:30":"Świetlica","5:31":"Kiermasze","5:32":"Książki","5:36":"- Obrus na wigilię klasową Julki","5:7":"Nauka angielskiego - Julka","5:8":"Nauka angielskiego -Olek","5:9":"Dodatkowe zajęcia w przedszkolu -Oluś","5:11":"Inne zajęcia","5:13":"II. Sport i zajęcia","5:21":"Niania","5:22":"Opieka ZDROFIT","5:23":"Wycieczki i wyjazdy szkolne","5:34":"Wycieczki i wyjazdy","5:38":"V. Zabawki i inne","6:80":"RAZEM:","6:5":"Zajęcia regularne:","6:20":"Zajęcia dodatkowe:","6:10":"- warsztaty (Giancarlo Tarabella, Simon, Maddy, Ellen)","6:7":"- open classes, zajęcia regularne","6:14":"- formacja","6:15":"- mini formacja","6:18":"- zajęcia dodatkowe (Adrianna Bilecka-technia tańca)","6:19":"- składki","6:21":"- dodatkowa akrobatyka (Damian)","6:22":"- zajęcia dodatkowe (Wiktoria)","6:23":"- zajęcia dodatkowe (Wygibała, Nawrot)","6:8":"- solówka","6:9":"- duet","6:11":"- balet","6:16":"- zajęcia dodatkowe-solo (Dominika)","6:17":"- zajęcia dodatkowe-duet (Dominika)","6:24":"Zawody / warsztaty /  występy:","6:40":"- licencja","6:25":"- MEDS (Raszyn)","6:27":"- zawody Mogilno","6:28":"- Mistrzostwa Polski","6:30":"- Diamonds","6:31":"- Move with Love 2026","6:34":"- Polish Dance League 2026","6:26":"- warsztaty - DISCO FEVER","6:29":"- warsztaty Stretching.coach","6:36":"Stroje i wyposażenie:","6:75":"Regeneracja:","6:69":"- Egurrola Winter + gotówka","6:72":"- obóz Prestige (Summer) + jedzenie","7:45":"RAZEM:","8:4":"Ubrania","7:5":"Apteka","7:15":"Tabletki na cholesterol (Seba)","7:16":"Tabletki (włosy, stres, libido) i suplementy (Ewa)","7:9":"Okulista - Olek","7:10":"Alergolog - Olek","7:11":"Fiberoskopia - Olek","7:12":"Pobranie krwi - Olek","7:13":"USG płuc (Olek)","7:23":"- Julka - dodatkowe badanie","7:6":"Stomatolog (Seba) - czyszczenie zębów","7:7":"Stomatolog (Olek)","7:8":"Stomatolog i ortodonta (Julka)","7:14":"Fluoryzacja (Oluś)","7:19":"Stomatolog (Ewa)","7:22":"- Ewa - stomatolog","7:26":"- fryzjer Julki","7:27":"- fryzjer Ewa","7:28":"- paznokcie Ewa","7:29":"- fryzjer Seba","7:30":"- fryzjer Olek","7:31":"- fryzjer Julka","7:37":"III. HIGIENA I KOSMETYKA","8:199":"Prezenty","11:4":"I. Komunia:","8:200":"a) XTB pracownicy:","8:211":"b) MONDELEZ pracownicy:","8:296":"d) inne:","8:222":"b) imieniny i urodziny:","8:261":"c) na Święta:","9:126":"RAZEM:","9:4":"I. ROZRYWKA:","9:86":"V. HOBBY I ROZWÓJ OSOBISTY - DOROŚLI","9:87":"1) UBIÓR NA ROWER (SEBA) i basen","9:97":"2) AKCESORIA, CZĘŚCI, SERWIS","9:117":"3) UBEZPIECZENIE OC ROWERZYSTY","9:121":"4) NAUKA WŁASNA","9:21":"1) SZCZAWNICA - NARTY","9:38":"3) CHORWACJA, WENECJA, WIEDEŃ","9:46":"4) POGORZELICA","9:32":"2) RZYM","9:51":"5) CZORSZTYN","9:63":"6) MIKOŁAJKI","0:5":"- hipoteczny - Powstańców Śląskich","0:7":"- kredyt rower FACTOR","0:8":"- kredyt Thermomix TM7","0:9":"- kredyt żelazko","0:10":"- kredyt Garmin","0:11":"- rata kredytu Alior","0:12":"- kredyt Roomba","0:22":"- kredyt iPhone 17 Pro","0:13":"Ubezpieczenia osobowe:","10:20":"RAZEM:","4:16":"II. POZOSTAŁE OPŁATY","0:20":"- opłaty bankowe, przewalutowania","4:17":"Poczta Polska, kurier, OLX","4:18":"Paszporty (wnioski + zdjęcia)","4:19":"Inne drobne opłaty","4:20":"Drukowanie","10:5":"- szewc","10:7":"- etui na telefon, szkło hartowane i inne","10:8":"- TEMU i ALIEXPRESS, PEPCO","10:10":"- sklep DIY i TIGER","10:13":"- krawcowa","10:15":"- ACTION (lampki do Żanci i inne)","8:5":"a) Julka:","8:84":"b) Olek:","8:132":"c) Ewa:","8:174":"c) Seba:"};
const archiveHistoryMap={
"Dom i rachunki":{"rows":[[1,57],[4,4]],"note":"2026: mieszkanie oraz rachunki i subskrypcje; pozostałe opłaty w kategorii Pozostałe wydatki.","b":{"Mieszkanie i media":{"rows":[[1,57]],"d":{"Czynsz":[[1,5]],"Media":[[1,8],[1,10]],"Wyposażenie domu":{"rows":[[1,11]],"note":"2026: wyposażenie i drobne zakupy mieszkaniowe łącznie."}}},"Telekomunikacja i subskrypcje":{"rows":[[4,4]],"d":{"Internet i telefon":{"rows":[[4,5]],"note":"2026: razem z TV i Netflixem, bez odrębnego rozbicia."},"Subskrypcje":{"rows":[[4,6],[4,7],[4,8],[4,9],[4,10],[4,11],[4,12],[4,13],[4,14],[4,15]],"note":"2026: osobno wykazane subskrypcje, bez Netflixa ujętego z telefonem."}}}}},
"Żywność i chemia":{"rows":[[3,47]],"b":{"Żywność, jedzenie na mieście i chemia":{"rows":[[3,47]],"d":{"Zakupy spożywcze":{"rows":[[3,6],[3,7],[3,8],[3,9],[3,10],[3,11],[3,12],[3,13],[3,14],[3,16]],"note":"2026: osobno wykazane zakupy spożywcze; mieszanych pozycji nie dzielono."},"Jedzenie na mieście":{"rows":[[3,18],[3,21],[3,22],[3,23],[3,24],[3,25],[3,26],[3,27],[3,28],[3,29],[3,30],[3,31],[3,32],[3,33],[3,34],[3,35],[3,45]],"note":"2026: rozpoznane pozycje, poza pracą i szkołą."},"Posiłki w pracy i szkole":[[3,19],[3,20],[3,36]],"Chemia domowa":{"rows":[[3,5]],"note":"2026: drogerie i artykuły chemiczne łącznie."}}}}},
"Transport":{"rows":[[2,39],[0,6]],"note":"2026: transport wraz z ratą samochodu (poprzednio w Finansowych).","b":{"Transport i samochody":{"rows":[[2,39],[0,6]],"d":{"Paliwo":[[2,7],[2,37]],"Wynajem i leasing aut":{"rows":[[2,30],[0,6]],"note":"2026: wynajem oraz rata samochodu."},"Serwis i opony":{"rows":[[2,8]],"note":"2026: serwis i eksploatacja samochodów łącznie."},"Ubezpieczenia":[[2,21]],"Parkingi i autostrady":[[2,27],[2,38]],"Komunikacja i taxi":[[2,5],[2,6],[2,24],[2,25],[2,26],[2,29]]}}}},
"Dzieci i edukacja":{"rows":[[5,67]],"b":{"Szkoła, opieka, basen i zajęcia Olka":{"rows":[[5,67]],"d":{"Szkoła i przedszkole":{"rows":[[5,5],[5,10],[5,26],[5,27],[5,28],[5,29],[5,30],[5,31],[5,32],[5,36]],"note":"2026: rozpoznane opłaty szkolne i przedszkolne, bez osobno wykazanych obiadów Julki."},"Obiady w szkole – Julka":{"rows":[[5,6]],"note":"2026: osobna pozycja Obiady w szkole - Julka w arkuszu T9 Dzieci."},"Zajęcia dodatkowe":[[5,7],[5,8],[5,9],[5,11],[5,13]],"Opieka":[[5,21],[5,22]],"Wycieczki szkolne":[[5,23],[5,34]],"Zabawki i akcesoria":[[5,38]]}}}},
"Taniec Julki":{"rows":[[6,80]],"b":{"Prestige i dodatkowe zajęcia Julki":{"rows":[[6,5],[6,20],[6,10,-1]],"note":"2026: zajęcia we wszystkich szkołach, bez osobno rozpoznanych warsztatów.","d":{"Zajęcia regularne":{"rows":[[6,7],[6,14],[6,15],[6,18],[6,19],[6,21],[6,22],[6,23]],"note":"2026: rozpoznane zajęcia regularne i dodatkowe."},"Solo/duet/balet":[[6,8],[6,9],[6,11],[6,16],[6,17]]}},"Turnieje, warsztaty i przejazdy":{"rows":[[6,24],[6,10],[6,40]],"note":"2026: zawody, warsztaty i licencje; tylko jednoznacznie rozpoznane pozycje.","d":{"Turnieje i licencje":[[6,25],[6,27],[6,28],[6,30],[6,31],[6,34],[6,40]],"Warsztaty":[[6,10],[6,26],[6,29]]}},"Stroje, wyposażenie i regeneracja":{"rows":[[6,36],[6,75],[6,40,-1]],"d":{"Stroje":{"rows":[[6,36],[6,40,-1]],"note":"2026: stroje i wyposażenie łącznie."},"Regeneracja":[[6,75]]}},"Prestige · obóz zimowy":{"rows":[[6,69]],"note":"2026: jednoznacznie oznaczony obóz zimowy; pozostałe obozy tylko w sumie kategorii.","d":{"Obóz zimowy":[[6,69]]}},"Prestige · obóz letni":{"rows":[[6,72]],"note":"2026: jednoznacznie oznaczony obóz letni.","d":{"Obóz letni":[[6,72]]}}}},
"Zdrowie i uroda":{"rows":[[7,45]],"note":"2026: historyczne wydatki na zdrowie i urodę.","b":{"Apteka":{"rows":[[7,5],[7,15],[7,16]]},"Lekarze i badania":{"rows":[[7,9],[7,10],[7,11],[7,12],[7,13],[7,23]]},"Stomatologia":{"rows":[[7,6],[7,7],[7,8],[7,14],[7,19],[7,22]]},"Fryzjer i kosmetyczka":{"rows":[[7,26],[7,27],[7,28],[7,29],[7,30],[7,31]]},"Kosmetyki":{"rows":[[7,37]]}}},"Odzież i obuwie":{"rows":[[8,4]],"note":"2026: wydatki netto. Zwroty lub korekty nieuwzględnione przy osobach są pokazane oddzielnie i nie są przypisywane na podstawie domysłu.","b":{"Sebastian":{"rows":[[8,174]]},"Ewa":{"rows":[[8,132]]},"Julka":{"rows":[[8,5]]},"Olek":{"rows":[[8,84]]},"Bez przypisania osoby / korekty":{"rows":[[8,4],[8,174,-1],[8,132,-1],[8,5,-1],[8,84,-1]],"note":"Różnica między kwotą netto a sumą osób: zwroty, korekty bez potwierdzonego przypisania i różnice zaokrągleń do grosza."}}},
"Prezenty i uroczystości":{"rows":[[8,199],[11,4]],"note":"2026: prezenty oraz komunia (wcześniej w jednorazowych wydatkach).","b":{"Prezenty, święta i urodziny":{"rows":[[8,199],[11,4]],"d":{"Prezenty":[[8,200],[8,211],[8,296]],"Urodziny":{"rows":[[8,222]],"note":"2026: imieniny i urodziny łącznie."},"Święta":[[8,261]],"Inne uroczystości":[[11,4]]}}}},
"Wyjazdy, hobby i wypoczynek":{"rows":[[9,126]],"b":{"Rozrywka i hobby w domu":{"rows":[[9,4],[9,86]],"d":{"Rozrywka":[[9,4]],"Sport i hobby":[[9,87],[9,97],[9,117]],"Nauka dorosłych":[[9,121]]}},"Rodzinny wyjazd zimowy":{"rows":[[9,21]],"note":"2026: wyjazd narciarski w Szczawnicy.","d":{"Ferie zimowe":[[9,21]]}},"Rodzinne wakacje letnie":{"rows":[[9,38],[9,46]],"note":"2026: rozpoznane wakacje – Chorwacja i Pogorzelica.","d":{"Wakacje letnie":[[9,38],[9,46]]}},"Krótsze wyjazdy rodzinne":{"rows":[[9,32],[9,51],[9,63]],"note":"2026: Rzym, Czorsztyn i Mikołajki.","d":{"Krótsze wyjazdy":[[9,32],[9,51],[9,63]]}}}},
"Raty obowiązkowe i polisy":{"rows":[[0,5],[0,7],[0,8],[0,9],[0,10],[0,11],[0,12],[0,22],[0,13]],"note":"2026: raty bez samochodu i podatków oraz polisy osobowe.","b":{"Obowiązkowa rata hipoteczna":{"rows":[[0,5]],"d":{"Hipoteka":[[0,5]]}},"Raty sprzętu":{"rows":[[0,7],[0,8],[0,9],[0,10],[0,11],[0,12]],"note":"2026: pozostałe raty kredytowe poza hipoteką, autem i iPhone’em.","d":{"Raty sprzętu":[[0,7],[0,8],[0,9],[0,10],[0,11],[0,12]]}},"Raty za iPhone’a 17 Pro":{"rows":[[0,22]],"d":{"Raty iPhone’a":[[0,22]]}},"Polisy osobowe":{"rows":[[0,13]],"d":{"Polisy osobowe":[[0,13]]}}}},
"Pozostałe wydatki":{"rows":[[10,20],[4,16],[0,20]],"note":"2026: inne wydatki, pozostałe opłaty i opłaty bankowe (bez PIT).","b":{"Drobne wydatki i usługi":{"rows":[[10,20],[4,16],[0,20]],"d":{"Przesyłki i poczta":[[4,17]],"Dokumenty i opłaty urzędowe":[[4,18]],"Drobne zakupy i usługi":{"rows":[[4,19],[4,20],[10,5],[10,7],[10,8],[10,10],[10,13],[10,15]],"note":"2026: tylko wyraźnie opisane drobne zakupy i usługi."}}}}}
};


// Read-only crosswalk. Verify the archive date headers and each source total
// against the native 2026 closing sheet, before reading any mapped position.
// Unmatched old positions (e.g. PIT and apartment purchase) stay outside the
// comparable living-expense categories; no historical ledger is changed.
export const archiveExpenseHistoryRanges=()=>archiveHistorySpec.map(x=>"'"+x.tab+"'!A1:M"+x.end);
const archivedHistoryKey=(category,bucket='',detail='')=>JSON.stringify([category,bucket,detail]);
const historyMonthsFrom=values=>values.map((value,i)=>({month:monthsFull[i],shortMonth:monthsShort[i],value}));
const missingArchiveHistory=note=>({year:2026,months:historyMonthsFrom(Array(12).fill(null)),note});
export function buildArchiveExpenseHistory(valueRanges,actual){
  if(!Array.isArray(valueRanges)||valueRanges.length!==archiveHistorySpec.length||
     String(actual?.[0]?.[0]).trim()!=='WYKONANIE')throw Error('Niepełny odczyt archiwum wydatków.');
  const sources=valueRanges.map((item,i)=>{
    const spec=archiveHistorySpec[i],rows=item?.values;
    if(!Array.isArray(rows)||String(item.range||'').split('!')[0].replace(/^'|'$/g,'')!==spec.tab||
       String(rows[spec.total-1]?.[0]).trim()!=='RAZEM:')return {rows:null,valid:Array(12).fill(false)};
    const valid=Array.from({length:12},(_,m)=>{
      const date=rows[2]?.[m+1],subtotal=rows[spec.total-1]?.[m+1],verified=actual[13+i]?.[m+2];
      return isoDay(date)===monthKey(2026,m+1)+'-01'&&Number.isFinite(subtotal)&&Number.isFinite(verified)&&Math.abs(subtotal-verified)<.011;
    });
    return {rows,valid};
  });
  const result=new Map();
  function series(def,note){
    const refs=Array.isArray(def)?def:def.rows;
    const comment=(Array.isArray(def)?'':def.note)||note||'';
    const values=Array.from({length:12},(_,m)=>{
      let cents=0;
      for(const [i,row,sign=1] of refs){
        const src=sources[i];
        if(!src?.valid[m]||typeof src.rows[row-1]?.[0]!=='string'||src.rows[row-1][0].trim()!==archiveHistoryLabels[i+':'+row])return null;
        const value=src.rows[row-1]?.[m+1];
        // An empty cell in a verified historic monthly ledger means no posting
        // to that particular existing row; spreadsheet errors are never zero.
        if(value!=null&&value!==''&&!Number.isFinite(value))return null;
        cents+=sign*Math.round((value||0)*100);
      }
      return cents/100;
    });
    return {year:2026,months:historyMonthsFrom(values),...(comment?{note:comment}:{})};
  }
  for(const [cat,def] of Object.entries(archiveHistoryMap)){
    result.set(archivedHistoryKey(cat),series(def));
    for(const [bucket,b] of Object.entries(def.b)){
      result.set(archivedHistoryKey(cat,bucket),series(b));
      for(const [detail,d] of Object.entries(b.d||{})){
        result.set(archivedHistoryKey(cat,bucket,detail),series(d,'2026: przypisane pozycje z dawnego układu; niepodzielone koszty pozostają w sumie nadrzędnej.'));
      }
    }
  }
  return result;
}
export function yearCategory(plan,actual,journal,month,name,priorSalary=null,alertRows=null,archivePlan=null,archiveActual=null,now=new Date(),archiveHistory=null,decisionRows=null){
  if(name===reserveCategory)name=otherExpenseCategory;
  const period=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit'}).format(now);
  const d=yearDashboard(plan,actual,journal,month,period,priorSalary,alertRows,decisionRows),c=d.categories.find(x=>x.name===name);
  if(!c)throw Error('Nie znaleziono kategorii.');
  const slices=[];
  // Only actual execution up to the selected month; future or unverified
  // periods are never filled with artificial zeroes.
  for(let m=1;m<=month&&monthKey(2027,m)<=period;m++){
    const a=m===month?d:yearDashboard(plan,actual,journal,m,period,priorSalary,alertRows,decisionRows);
    slices.push({known:a.native.known,category:a.categories.find(x=>x.name===name)});
  }
  function historyFor(bucket='',detail=''){
    const history=historyMonthsFrom(slices.map(s=>{
      if(!s.known)return null;
      const sub=bucket?s.category?.subcategories.find(x=>x.name===bucket):s.category;
      const entry=detail?sub?.detailGroups.find(x=>x.name===detail):sub;
      return Number.isFinite(entry?.confirmedExecution)?entry.confirmedExecution:null;
    }));
    const key=archivedHistoryKey(name,bucket,detail);
    let previous=archiveHistory?.get(key);
    // Keep an immediate safe preview for identical categories while richer
    // history loads. Missing mappings never get a guessed number.
    if(!previous&&!archiveHistory&&!bucket)previous=priorCategoryHistory(archivePlan,archiveActual,name);
    if(!previous)previous=missingArchiveHistory(archiveHistory?'2026: brak oddzielnej, porównywalnej ewidencji tej pozycji.':'Odczyt historii z 2026 roku…');
    return {year:2027,months:history,previous,pending:!archiveHistory};
  }
  const subcategories=c.subcategories.map(sub=>({...sub,history:historyFor(sub.name),detailGroups:(sub.detailGroups||[]).map(g=>({...g,history:historyFor(sub.name,g.name)}))}));
  return {...c,subcategories,category:name,native2027:true,nativeKnown:d.native.known,
    ...(name==='Żywność i chemia'?{dailyBudget:foodDailyBudget(2027,month,c.execution,now),dailyFuture:monthKey(2027,month)>period}:{}),
    history:historyFor()};
}

// Earlier 2026 periods were not exposed by the legacy PWA. Preserve the actual
// archived workbook totals, not a reconstruction from the current journal.
const archiveCategories=['Finansowe','Mieszkanie','Transport','Wyżywienie i chemia','Rachunki i inne opłaty','Dzieci','Taniec Julki','Zdrowie i uroda','Ubrania i prezenty','Urlop, hobby i rozrywka','Inne wydatki','Jednorazowe wydatki'];
// Bank month and budget month are distinct. December received November payroll
// for use in December; December payroll funds January. Never create a posting.
export function decemberClose(execution,priorSalary){
  if(String(execution?.[0]?.[0]).trim()!=='WYKONANIE'||execution?.[10]?.[0]!=='RAZEM WPŁYWY:'||execution?.[25]?.[0]!=='RAZEM WYDATKI STAŁE:')return null;
  const raw=execution[10]?.[13],expense=execution[25]?.[13],incoming=execution[4]?.[12],outgoing=execution[4]?.[13],result=execution[48]?.[13];
  if(![raw,expense,incoming,outgoing,result,priorSalary].every(Number.isFinite)||incoming<=0||outgoing<=0||diffMoney(outgoing,priorSalary)!==0)return null;
  const income=sumCents([raw,incoming,-outgoing]);
  return {income,bankIncome:sumCents([raw]),expense:sumCents([expense]),incoming:sumCents([incoming]),outgoing:sumCents([outgoing]),operating:diffMoney(income,expense),result:sumCents([result])};
}
export function archiveDashboard(plan,execution,month,priorSalary=null){
  if(plan?.[0]?.[0]!=='BUDŻET 2026'||String(execution?.[0]?.[0]).trim()!=='WYKONANIE'||month<1||month>12)throw Error('Archiwum 2026 niedostępne.');
  const col=month+1, num=(rows,i)=>{const v=rows[i]?.[col];if(v==null||v==='')return 0;if(typeof v!=='number'||!Number.isFinite(v))throw Error('Nieprawidłowa kwota archiwum.');return Math.round(v*100)/100;};
  for(const rows of [plan,execution])if(rows[10]?.[0]!=='RAZEM WPŁYWY:'||rows[25]?.[0]!=='RAZEM WYDATKI STAŁE:')throw Error('Nieprawidłowy układ archiwum.');
  const cats=archiveCategories.map((name,i)=>{const budget=num(plan,13+i),actual=num(execution,13+i);return {name,budget,execution:actual,remaining:diffMoney(budget,actual)};});
  const close=month===12?decemberClose(execution,priorSalary):null;
  const bankIncome=num(execution,10),income=close?.income??bankIncome,expense=num(execution,25),plannedIncome=num(plan,10),plannedExpense=num(plan,25);
  // Archive totals can have sub-grosz formula rounding in individual categories.
  if(Math.abs(sumCents(cats.map(x=>x.execution))-expense)>.07)throw Error('Niezgodna suma wydatków archiwum.');
  const incomes=[['Pensja · Sebastian',4,4],['Pensja · Ewa',5,5],['Bonusy i inne wpływy',6,6],['Środki dzieci',null,7],['Zwroty i odsetki',7,8],['Przesunięcia z poprzednich miesięcy',8,9],['Dodatkowe wpływy z oszczędności i kredytów',9,null]].map(([name,p,a])=>({name,plan:p===null?0:num(plan,p),actual:a===null?0:num(execution,a)}));
  if(close)incomes[0].actual=close.incoming;
  const financialFlows={mortgageOverpayment:num(execution,30),retirement:sumCents([num(execution,31),num(execution,32)]),childrenCapital:sumCents([num(execution,34),num(execution,35)]),personalInvestments:num(execution,33),savings:0};
  return {archiveSummary:true,year:2026,monthNumber:month,maxYear:2027,maxMonth:12,isCurrentMonth:false,isClosedMonth:true,dochody:income,wydatki:expense,financialFlows,categories:cats,
    decemberClose:close,native:{known:true,planIncome:plannedIncome,planExpense:plannedExpense,incomes,bankIncome,carryOut:month===12&&Number.isFinite(priorSalary)&&priorSalary>0?[{day:"2026-12-30",amount:priorSalary}]:[],readAt:Date.now()}};
}
export function priorCategoryHistory(plan,actual,name){
  const archiveName=name==='Żywność i chemia'?'Wyżywienie i chemia':name;
  const index=archiveCategories.indexOf(archiveName);
  if(index<0)return null;
  const months=Array.from({length:12},(_,i)=>{
    let value=null;
    try{
      // Require a genuine numeric cell; blanks must not look like zero spend.
      if(Number.isFinite(actual?.[13+index]?.[i+2])){
        value=archiveDashboard(plan,actual,i+1).categories.find(c=>c.name===archiveName).execution;
      }
    }catch{}
    return {month:monthsFull[i],shortMonth:monthsShort[i],value};
  });
  return {year:2026,months};
}

export function archiveCategory(plan,actual,month,name,archiveHistory=null){
  const c=archiveDashboard(plan,actual,month).categories.find(x=>x.name===name);if(!c)throw Error('Brak kategorii w archiwum.');
  const history={year:2026,months:Array.from({length:month},(_,i)=>({month:monthsFull[i],shortMonth:monthsShort[i],value:archiveDashboard(plan,actual,i+1).categories.find(x=>x.name===name).execution}))};
  const data={...c,category:name,archiveSummary:true,subcategories:[],...(name==='Wyżywienie i chemia'?{dailyBudget:foodDailyBudget(2026,month,c.execution)}:{}),history};
  if(name==='Dzieci'){
    // The original T9 lunch row is distinct from food purchases and is
    // exposed directly in the archive as well as in 2027 comparison history.
    const lunchName='Obiady w szkole – Julka';
    const lunch=archiveHistory?.get(archivedHistoryKey('Dzieci i edukacja','Szkoła, opieka, basen i zajęcia Olka',lunchName))||missingArchiveHistory('Odczyt historii z 2026 roku…');
    const others={year:2026,months:historyMonthsFrom(Array.from({length:12},(_,i)=>{
      const amount=lunch.months[i]?.value,total=actual?.[13+archiveCategories.indexOf(name)]?.[i+2];
      return Number.isFinite(amount)&&Number.isFinite(total)?diffMoney(total,amount):null;
    }))};
    const sub=(name,h)=>({name,budget:null,execution:h.months[month-1]?.value??null,remaining:null,entries:[],detailGroups:[],history:{...h,months:h.months.slice(0,month)}});
    return {...data,archiveDetailed:true,archiveHistoryPending:!archiveHistory,subcategories:[sub(lunchName,lunch),sub('Pozostałe wydatki na dzieci',others)]};
  }
  if(name!=='Ubrania i prezenty')return data;
  // Keep the 2026 budget and combined total intact; expose the original
  // clothing person rows and gift subtotal without guessing the old limits.
  const h=(category,bucket='')=>archiveHistory?.get(archivedHistoryKey(category,bucket))||missingArchiveHistory('Odczyt historii z 2026 roku…');
  const short=h=>({...h,months:h.months.slice(0,month)});
  const details=[...clothesPeople,clothesUnassigned].map(name=>{
    const history=short(h(clothesCategory,name));return {name,execution:history.months[month-1]?.value??null,entries:[],legacy:name===clothesUnassigned,history};
  });
  const makeSub=(name,h,groups=[])=>({name,budget:null,execution:h.months[month-1]?.value??null,remaining:null,entries:[],detailGroups:groups,history:short(h)});
  const clothes=h(clothesCategory);
  const gifts={year:2026,months:historyMonthsFrom(Array.from({length:12},(_,i)=>{
    const amount=clothes.months[i]?.value,total=actual?.[13+archiveCategories.indexOf(name)]?.[i+2];
    return Number.isFinite(amount)&&Number.isFinite(total)?diffMoney(total,amount):null;
  }))};
  return {...data,archiveDetailed:true,archiveHistoryPending:!archiveHistory,subcategories:[
    makeSub(clothesCategory,clothes,details),makeSub('Prezenty',gifts)
  ]};
}
