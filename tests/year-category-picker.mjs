import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync('budget-year-plan.js','utf8')+'\nexport {yearCategoryPicker,yearDecisionForm,historyCorrectionForm};';
const {yearCategoryPicker,yearDecisionForm,historyCorrectionForm,yearChoices,yearDetailChoices,yearDetailBooking,readYearDetail,yearDetailGroups,validYearRequest,queueModel}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
// Native select semantics in a lightweight DOM, without bank data or writes.
class Element {
  constructor(tag,text=''){this.tagName=tag;this.children=[];this.style={};this.attributes={};this._text=text;this._value='';this.checked=false;this.disabled=false;this.hidden=false;}
  set textContent(t){this._text=String(t);this.children=[];}
  get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}
  get firstChild(){return this.children[0]||null;}
  set value(v){this._value=String(v);if(this.tagName==='select'&&!this.children.some(n=>n.value===this._value))this._value='';}
  get value(){return this._value;}
  append(...nodes){for(const node of nodes){node.parent=this;this.children.push(node);}}
  replaceChildren(...nodes){this.children=[];if(this.tagName==='select')this._value='';this.append(...nodes);}
  setAttribute(n,v){this.attributes[n]=String(v);}
  removeAttribute(n){delete this.attributes[n];}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);}
  all(fn){return this.children.flatMap(n=>[...(fn(n)?[n]:[]),...n.all(fn)]);}
}
globalThis.document={createElement:t=>new Element(t),createTextNode:t=>new Element('#text',t)};
const plan=[['Rodzaj / kategoria','Pozycja'],['Wpływ','Pensja'],['Kategoria','Dom i rachunki'],['Kategoria','Transport'],['Kategoria','Taniec Julki'],['Dom i rachunki','Mieszkanie i media'],['Dom i rachunki','Subskrypcje'],['Transport','Transport i samochody'],['Taniec Julki','Turnieje'],['Taniec Julki','Stroje'],['Taniec Julki','Obóz']];
const choices=yearChoices(plan,'DBIT');
const key='aaaaaaaaaaaaaaaa';
const evt={id:key,kind:'KARTA',account:'R1',currency:'PLN',direction:'DBIT',date:'2027-01-01',basis:'AUTORYZACJA',cents:1849,conflict:false};
const decisions=[['ID Gmail','Data ISO','Rachunek','Grosze','Typ','Kategoria','Podkategoria','Zatwierdź TAK','Stan','Wynik']];
const change=(el,v)=>{el.value=v;el.onchange?.();};
const check=(el,v=true)=>{el.checked=v;el.onchange?.();};
const input=(el,v)=>{el.value=v;el.oninput?.();};
const selects=(root,label)=>root.all(x=>x.tagName==='select'&&x.attributes['aria-label']===label);
const select=(root,label)=>{const a=selects(root,label);assert.equal(a.length,1,label);return a[0];};
const options=el=>el.children.map(o=>o.value);
const button=(root,txt='Zapisz przypisanie')=>root.all(x=>x.tagName==='button'&&x.textContent===txt)[0];
const confirms=root=>root.all(x=>x.tagName==='input'&&x.type==='checkbox');
const root=()=>new Element('article');
let changes=0,submitted=[];
const context=(events=[evt],extra={})=>({decisions,planRows:plan,events,submit:async req=>{submitted.push(req);return 'OK'},...extra});
const create=(e=evt,extra={},preset={})=>{const el=root();yearDecisionForm(el,e,context(e?[e]:[],extra),preset);return el};
const pair=(node,c,s)=>{change(select(node,'Kategoria'),c);if(s)change(select(node,'Podkategoria'),s);};
const send=async node=>{const b=button(node);assert(b&&!b.disabled);await b.onclick();return submitted.at(-1);};
// No stale/incorrect subcategory even when changing category or re-opening.
const p=yearCategoryPicker(choices,()=>changes++);
const cat=select(p.root,'Kategoria'),sub=select(p.root,'Podkategoria');
assert.deepEqual(options(cat),['','Dom i rachunki','Transport','Taniec Julki']);
assert(sub.disabled);assert.equal(p.read(),null);
change(cat,'Taniec Julki');assert.deepEqual(options(sub),['','Turnieje','Stroje','Obóz']);assert.equal(p.read(),null);
change(sub,'Stroje');assert.deepEqual(p.read(),['Taniec Julki','Stroje']);
change(cat,'Dom i rachunki');assert.equal(sub.value,'');assert.equal(p.read(),null);assert(!options(sub).includes('Stroje'));
change(cat,'Transport');assert.equal(sub.value,'Transport i samochody');assert.deepEqual(p.read(),['Transport','Transport i samochody']);
p.set(['Dom i rachunki','Subskrypcje']);assert.deepEqual(p.read(),['Dom i rachunki','Subskrypcje']);
p.set(['Transport','Stroje']);assert.equal(p.read(),null);assert(sub.disabled);assert(changes>=4);
// Existing card operation: category selected, multi-item subcategory required;
// confirmation is cleared when the user changes the assignment.
let form=create();assert(button(form).disabled);
change(select(form,'Kategoria'),'Taniec Julki');check(confirms(form).at(-1));assert(button(form).disabled);
change(select(form,'Podkategoria'),'Turnieje');assert(!confirms(form).at(-1).checked);check(confirms(form).at(-1));
let req=await send(form);assert.deepEqual(req.slice(0,7),[key,'2027-01-01','R1',1849,'WYDATEK','Taniec Julki','Turnieje']);assert(validYearRequest(req,[evt],plan));
// Split: two independent pairs, unchanged cents and original order.
form=create();const [split,confirm]=confirms(form);check(split);
const parents=selects(form,'Kategoria części'),subs=selects(form,'Podkategoria części');
assert.equal(parents.length,2);
change(parents[0],'Taniec Julki');change(subs[0],'Stroje');
change(parents[1],'Transport');assert.equal(subs[1].value,'');change(subs[1],'Paliwo');
const nums=form.all(x=>x.tagName==='input'&&x.type==='number');input(nums[0],'10');input(nums[1],'8,49');check(confirm);
req=await send(form);assert(validYearRequest(req,[evt],plan));
assert.deepEqual(JSON.parse(req[10]).parts.map(p=>[p.category,p.sub,p.cents]),[['Taniec Julki','Stroje',1000],['Transport','Transport i samochody',849]]);
assert.equal(readYearDetail('Transport','Transport i samochody',JSON.parse(req[10]).parts[1].description).name,'Paliwo');
// Manual entry uses the same two-stage picker.
form=create(null);change(select(form,'Wybierz rachunek'),'Gotówka wspólna');
input(form.all(x=>x.tagName==='input'&&x.type==='date')[0],'2027-01-01');
input(form.all(x=>x.tagName==='input'&&x.type==='number')[0],'20');input(form.all(x=>x.tagName==='input'&&x.type==='text')[0],'Test');
pair(form,'Transport','Serwis i opony');check(confirms(form).at(-1));req=await send(form);assert(validYearRequest(req,[],plan));assert.equal(req[6],'Transport i samochody');assert.equal(JSON.parse(req[10]).description,'[Serwis i opony] Test');
// Refunds retain expense categories, ordinary income retains its simple
// single dropdown and the monthly-interest preset continues to work.
form=create({...evt,direction:'CRDT'});change(select(form,'Rodzaj operacji'),'ZWROT');pair(form,'Dom i rachunki','Subskrypcje');check(confirms(form).at(-1));req=await send(form);assert.equal(req[4],'ZWROT');assert.equal(req[6],'Subskrypcje');
form=create({...evt,direction:'CRDT'});assert.equal(selects(form,'Kategoria').length,0);const income=select(form,'Wybierz rodzaj wpływu');change(income,'0');check(confirms(form).at(-1));req=await send(form);assert.deepEqual(req.slice(4,7),['WPŁYW','Wpływ','Pensja']);
form=create(null,{}, {type:'WPŁYW',interest:true});assert.equal(select(form,'Wybierz rodzaj wpływu').children.find(x=>x.value===select(form,'Wybierz rodzaj wpływu').value).textContent,'Wpływ · Odsetki od oszczędności');
// Correction begins with the existing exact pair; new pair is validated using
// the same journal before submitting, never changes original amount.
const journal=[[],['row1','op1','MAIL|'+key,evt.date,'2027-01','WYDATEK','Taniec Julki','Stroje','R1','',1849,'ZAKSIĘGOWANO','OK',1849,JSON.stringify({currency:'PLN',description:'Original'})]];
const edit={...evt,original:'row1',category:'Taniec Julki',sub:'Stroje',originalDescription:'Original'};
form=root();historyCorrectionForm(form,edit,context([evt],{journal}));
assert.equal(select(form,'Kategoria').value,'Taniec Julki');assert.equal(select(form,'Podkategoria').value,'Stroje');check(confirms(form)[0]);assert(button(form,'Zapisz korektę').disabled);
pair(form,'Transport','Paliwo');check(confirms(form)[0]);assert(!button(form,'Zapisz korektę').disabled);await button(form,'Zapisz korektę').onclick();req=submitted.at(-1);assert(validYearRequest(req,[evt],plan,journal));assert.deepEqual(req.slice(3,7),[1849,'KOREKTA','Transport','Transport i samochody']);assert.equal(JSON.parse(req[10]).description,'[Paliwo] Original');

// Exact 2027 plan labels, without any real amounts or account data.
const actualPlan=[['Rodzaj / kategoria','Pozycja'],
  ...['Dom i rachunki','Żywność i chemia','Transport','Dzieci i edukacja','Taniec Julki','Zdrowie, uroda i odzież','Prezenty i uroczystości','Wyjazdy, hobby i wypoczynek','Raty obowiązkowe i polisy','Rezerwa ogólna'].map(c=>['Kategoria',c]),
  ['Dom i rachunki','Mieszkanie i media'],['Dom i rachunki','Telekomunikacja i subskrypcje'],
  ['Żywność i chemia','Żywność, jedzenie na mieście i chemia'],['Transport','Transport i samochody'],
  ['Dzieci i edukacja','Szkoła, opieka, basen i zajęcia Olka'],
  ['Taniec Julki','Prestige i dodatkowe zajęcia Julki'],['Taniec Julki','Turnieje, warsztaty i przejazdy'],['Taniec Julki','Stroje, wyposażenie i regeneracja'],['Taniec Julki','Prestige · obóz zimowy'],['Taniec Julki','Prestige · obóz letni'],
  ['Zdrowie, uroda i odzież','Zdrowie, uroda i odzież'],['Prezenty i uroczystości','Prezenty, święta i urodziny'],
  ['Wyjazdy, hobby i wypoczynek','Rozrywka i hobby w domu'],['Wyjazdy, hobby i wypoczynek','Rodzinny wyjazd zimowy'],['Wyjazdy, hobby i wypoczynek','Rodzinne wakacje letnie'],['Wyjazdy, hobby i wypoczynek','Krótsze wyjazdy rodzinne'],
  ['Raty obowiązkowe i polisy','Obowiązkowa rata hipoteczna'],['Raty obowiązkowe i polisy','Raty sprzętu'],['Raty obowiązkowe i polisy','Raty za iPhone’a 17 Pro'],['Raty obowiązkowe i polisy','Polisy osobowe'],
  ['Rezerwa ogólna','Rezerwa na drobne wydatki']];
const details=yearDetailChoices(actualPlan);
assert.equal(yearChoices(actualPlan,'DBIT').length,21);
assert.equal(details.length,58);assert.equal(new Set(details.map(x=>x[0]+'|'+x[1])).size,58);
for(const pick of details){
  const b=yearDetailBooking(pick,'Test');
  const proposed=[key,evt.date,evt.account,1849,'WYDATEK',b.category,b.sub,'TAK','','',JSON.stringify({currency:'PLN',nativeCents:1849,description:b.description})];
  assert(validYearRequest(proposed,[evt],actualPlan),pick.join(' / '));
  assert.deepEqual(readYearDetail(b.category,b.sub,b.description).name,pick[1]);
}
// The school-canteen payment is a separate child expense, using the existing plan bucket.
form=create(evt,{planRows:actualPlan});
pair(form,'Dzieci i edukacja');
assert.deepEqual(options(select(form,'Podkategoria')),['','Szkoła i przedszkole','Obiady w szkole – Julka','Zajęcia dodatkowe','Opieka','Wycieczki szkolne','Zabawki i akcesoria']);
change(select(form,'Podkategoria'),'Obiady w szkole – Julka');check(confirms(form).at(-1));req=await send(form);
assert(validYearRequest(req,[evt],actualPlan));
assert.deepEqual(req.slice(5,7),['Dzieci i edukacja','Szkoła, opieka, basen i zajęcia Olka']);
assert.match(JSON.parse(req[10]).description,/^\[Obiady w szkole – Julka\]/);
const sample={...evt,description:'InPost test'};
form=create(sample,{planRows:actualPlan});
pair(form,'Pozostałe wydatki');
assert.deepEqual(options(select(form,'Podkategoria')),['','Przesyłki i poczta','Dokumenty i opłaty urzędowe','Drobne zakupy i usługi','Nieprzewidziane wydatki']);
check(confirms(form).at(-1));assert(button(form).disabled);
change(select(form,'Podkategoria'),'Przesyłki i poczta');check(confirms(form).at(-1));req=await send(form);
assert.deepEqual(req.slice(3,7),[1849,'WYDATEK','Rezerwa ogólna','Rezerwa na drobne wydatki']);assert.equal(JSON.parse(req[10]).description,'[Przesyłki i poczta] InPost test');
const header=['ID wiersza','ID operacji','ID źródła','Data operacji ISO','Miesiąc','Typ','Kategoria','Podkategoria','Z rachunku','Na rachunek','Grosze','Stan','Kontrola','Kwota zdarzenia gr','Dane operacji JSON'];
const posted=[header,['r','op','MAIL|'+key,evt.date,'2027-01','WYDATEK',req[5],req[6],evt.account,'',1849,'ZAKSIĘGOWANO','OK',1849,req[10]]];
const model=queueModel([], {journal:posted,decisions});
assert.equal(model.history[0].displayCategory,'Pozostałe wydatki');assert.equal(model.history[0].detailName,'Przesyłki i poczta');assert.equal(model.history[0].description,'InPost test');
form=root(); historyCorrectionForm(form,model.history[0],context([evt],{planRows:actualPlan,journal:posted}));
assert.equal(select(form,'Kategoria').value,'Pozostałe wydatki');assert.equal(select(form,'Podkategoria').value,'Przesyłki i poczta');check(confirms(form)[0]);assert(button(form,'Zapisz korektę').disabled,'reopening must not create another booking');
pair(form,'Pozostałe wydatki','Drobne zakupy i usługi');check(confirms(form)[0]);
assert(!button(form,'Zapisz korektę').disabled);await button(form,'Zapisz korektę').onclick();req=submitted.at(-1);
assert.equal(req[6],'Rezerwa na drobne wydatki');assert.equal(JSON.parse(req[10]).description,'[Drobne zakupy i usługi] InPost test');
const legacyPosted=structuredClone(posted);legacyPosted[1][14]=JSON.stringify({currency:'PLN',nativeCents:1849,description:'Stary wydatek'});
const legacyHistory=queueModel([], {journal:legacyPosted,decisions}).history[0];
assert.equal(legacyHistory.displayCategory,'Pozostałe wydatki');
form=root(); historyCorrectionForm(form,legacyHistory,context([evt],{planRows:actualPlan,journal:legacyPosted}));
assert.equal(select(form,'Kategoria').value,'Pozostałe wydatki');
assert.equal(select(form,'Podkategoria').value,'Bez szczegółowego przypisania');
check(confirms(form)[0]);assert(button(form,'Zapisz korektę').disabled);
const groups=yearDetailGroups('Rezerwa ogólna','Rezerwa na drobne wydatki',[
  {amount:18.49,originalDescription:'[Przesyłki i poczta] InPost test'},
  {amount:-3.49,originalDescription:'[Przesyłki i poczta] Zwrot'},
  {amount:2.5,originalDescription:'[Drobne zakupy i usługi] usługa'},
  {amount:8,originalDescription:'Stary wydatek'}
]);
assert.deepEqual(groups.map(g=>g.execution),[15,0,2.5,0,8]);assert.equal(groups.at(-1).legacy,true);
assert(yearDetailGroups('Rezerwa ogólna','Rezerwa na drobne wydatki',[],false).every(g=>g.execution===null));
// Clothing is a separate parent with exactly four people. Every path still
// creates the original accepted ledger pair; the tag distinguishes the person.
form=create(evt,{planRows:actualPlan});
pair(form,'Odzież i obuwie');
assert.deepEqual(options(select(form,'Podkategoria')),['','Sebastian','Ewa','Julka','Olek']);
check(confirms(form).at(-1));assert(button(form).disabled);
change(select(form,'Podkategoria'),'Julka');check(confirms(form).at(-1));
req=await send(form);assert(validYearRequest(req,[evt],actualPlan));
assert.deepEqual(req.slice(5,7),['Zdrowie, uroda i odzież','Zdrowie, uroda i odzież']);
assert.equal(readYearDetail(req[5],req[6],JSON.parse(req[10]).description).name,'Julka');
const clothingJournal=[header,['r','op','MAIL|'+key,evt.date,'2027-01','WYDATEK',req[5],req[6],evt.account,'',1849,'ZAKSIĘGOWANO','OK',1849,req[10]]];
const clothingHistory=queueModel([], {journal:clothingJournal,decisions}).history[0];
assert.equal(clothingHistory.displayCategory,'Odzież i obuwie');assert.equal(clothingHistory.detailName,'Julka');
form=root();historyCorrectionForm(form,clothingHistory,context([evt],{planRows:actualPlan,journal:clothingJournal}));
assert.equal(select(form,'Kategoria').value,'Odzież i obuwie');assert.equal(select(form,'Podkategoria').value,'Julka');
check(confirms(form)[0]);assert(button(form,'Zapisz korektę').disabled);
change(select(form,'Podkategoria'),'Olek');check(confirms(form)[0]);assert(!button(form,'Zapisz korektę').disabled);
await button(form,'Zapisz korektę').onclick();req=submitted.at(-1);assert(validYearRequest(req,[evt],actualPlan,clothingJournal));
assert.equal(readYearDetail(req[5],req[6],JSON.parse(req[10]).description).name,'Olek');
// Same receipt can be divided between two members of the same category.
form=create(evt,{planRows:actualPlan});check(confirms(form)[0]);
const pc=selects(form,'Kategoria części'),ps=selects(form,'Podkategoria części');
change(pc[0],'Odzież i obuwie');change(ps[0],'Sebastian');change(pc[1],'Odzież i obuwie');change(ps[1],'Ewa');
const amounts=form.all(x=>x.tagName==='input'&&x.type==='number');input(amounts[0],'10');input(amounts[1],'8,49');check(confirms(form).at(-1));
req=await send(form);assert(validYearRequest(req,[evt],actualPlan));
assert.deepEqual(JSON.parse(req[10]).parts.map(p=>[readYearDetail(p.category,p.sub,p.description).name,p.cents]),[['Sebastian',1000],['Ewa',849]]);
form=create({...evt,direction:'CRDT'},{planRows:actualPlan});change(select(form,'Rodzaj operacji'),'ZWROT');pair(form,'Odzież i obuwie','Ewa');check(confirms(form).at(-1));req=await send(form);
assert.equal(req[4],'ZWROT');assert.equal(readYearDetail(req[5],req[6],JSON.parse(req[10]).description).name,'Ewa');
assert(validYearRequest(req,[{...evt,direction:'CRDT'}],actualPlan));
console.log('PASS V96: 58 details across 21 unchanged posting buckets; normal/split/manual/refund/income/correction, persisted history, signed breakdown and unclassified legacy values.');
