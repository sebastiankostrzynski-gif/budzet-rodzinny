import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync('budget-year-plan.js','utf8');
const {showYearQueue,queueModel,yearQueueBadge,legacyQueueHistory,yearSettlementStatus}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
// Minimal DOM harness exercising the actual queue render/event/timer code.
class Element {
  constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.style={};this.attributes={};this.listeners={};this.parent=null;this.className='';this._text='';this.value='';this.classList={add:n=>this.className+=' '+n};}
  get isConnected(){return this===host||!!this.parent?.isConnected;}
  set textContent(t){this._text=String(t);this.replaceChildren();}
  get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}
  append(...nodes){for(const node of nodes){node.parent=this;this.children.push(node);}}
  replaceChildren(...nodes){this.children.forEach(n=>n.parent=null);this.children=[];this.append(...nodes);}
  setAttribute(n,v){this.attributes[n]=String(v);}
  removeAttribute(n){delete this.attributes[n];}
  addEventListener(n,f){(this.listeners[n]??=[]).push(f);}
  dispatchEvent(e){for(const f of this.listeners[e.type]||[])f(e);}
  click(){if(!this.disabled)return this.onclick?.({preventDefault(){}});}
  all(fn){return this.children.flatMap(n=>[...(fn(n)?[n]:[]),...n.all(fn)]);}
  querySelector(s){
    const map={'[aria-busy="true"]':n=>n.attributes['aria-busy']==='true','[data-assignment-edit][open]':n=>Object.hasOwn(n.attributes,'data-assignment-edit')&&n.open,'details[data-exceptions]':n=>n.tagName==='details'&&Object.hasOwn(n.dataset,'exceptions'),'details[data-processing]':n=>n.tagName==='details'&&Object.hasOwn(n.dataset,'processing'),'[data-year-queue-warning]':n=>Object.hasOwn(n.dataset,'yearQueueWarning')};
    assert(map[s],s);return this.all(map[s])[0]||null;
  }
  remove(){if(this.parent){this.parent.children=this.parent.children.filter(x=>x!==this);this.parent=null;}}
}
const host=new Element('main');
globalThis.document={createElement:t=>new Element(t),createTextNode:t=>{const el=new Element('#text');el.textContent=t;return el;},getElementById:()=>null,hidden:false};
globalThis.window={scrollY:0,scrollTo(){}};
const id='aaaaaaaaaaaaaaaa',key='alerty24-queue|'+id,other='bbbbbbbbbbbbbbbb';
const journal=[['ID wiersza','ID operacji','ID źródła','Data operacji ISO','Miesiąc','Typ','Kategoria','Podkategoria','Z rachunku','Na rachunek','Grosze','Stan','Kontrola','Kwota zdarzenia gr','Dane operacji JSON']];
const decisions=[['ID Gmail','Data ISO','Rachunek','Grosze','Typ','Kategoria','Podkategoria','Zatwierdź TAK','Stan','Wynik']];
const header=Array(19).fill('');header[0]='ID Gmail';header[17]='Data księgowania z maila';
const alerts=[header],history=()=>legacyQueueHistory([[id,'2026-12-31','Lidl','POSTED_TEST',-12.34,'T7 Test!M8']],[],[]);
let phase='initial',reads=0;
const legacy={key,date:'2026-12-31',amountCents:1234,description:'Lidl'};
const options=()=>({journal,decisions,legacyActive:[{...legacy,requested:['waiting','accepted'].includes(phase),receiptConfirmed:phase==='accepted',assignmentError:phase==='error'?'Odrzucono testowy zapis':''},{key:'alerty24-queue|'+other,date:'2026-12-31',amountCents:4321,description:'Biedronka'}],legacyReady:true,legacyHistory:phase==='posted'?history():[],renderLegacyAssignment:(d,e,refresh)=>{const b=new Element('button');b.textContent='Zapisz test';b.onclick=()=>{phase='waiting';refresh()};d.append(b)}});
const root=showYearQueue(alerts,async()=>{reads++;return {alerts,options:options()}},host,()=>{},options());
const txt=s=>root.all(el=>el.textContent===s)[0];
const card=name=>root.all(el=>el.tagName==='article'&&el.textContent.includes(name))[0];
const badge=()=>yearQueueBadge(queueModel(alerts,options()),true).count;
const settle=()=>new Promise(r=>setTimeout(r,25));
const poke=async()=>{root.dispatchEvent(new Event('budget-year-queue-refresh'));await settle();};
assert(txt('Do przypisania · 2'));assert.equal(badge(),2);
card('Lidl').all(e=>e.tagName==='button'&&e.textContent==='Zapisz test')[0].click();await settle();
assert(txt('Do przypisania · 1'));assert(!root.querySelector('details[data-processing]'));assert(!card('Lidl'));assert.equal(badge(),1);
txt('Historia · 1').click();assert.equal(root.querySelector('details[data-processing]').open||false,false);
phase='accepted';await poke();
assert(root.querySelector('details[data-processing]').textContent.includes('Przypisanie zapisane'));
assert(txt('Historia · 1'));assert.equal(card('Lidl').all(e=>e.tagName==='button').length,0);
phase='posted';await poke();
assert(txt('Historia · 1'));assert(card('Lidl').textContent.includes('Zaksięgowano'));assert.equal(badge(),1);
txt('Do przypisania · 1').click();assert(!card('Lidl'),'exact posted item disappears even in stale publication');assert(card('Biedronka'));
phase='error';await poke();
txt('Do przypisania · 2').click();assert(card('Lidl').textContent.includes('Nie potwierdzono zapisu: Odrzucono testowy zapis'));
assert(reads>=4);host.replaceChildren();

// 2027: the verified instruction must leave the action list before any
// follow-up snapshot/worker receipt, and must not disappear as an accounting record.
const event=Array(19).fill('');Object.assign(event,{0:'cccccccccccccccc',1:'2027-01-01T21:34:42Z',3:'KARTA',4:'DBIT',5:'R1',6:1849,7:'PLN',11:'Przesyłka testowa',17:'2027-01-01',18:'AUTORYZACJA'});
const currentAlerts=[header,event];
const planRows=[['Rodzaj / kategoria','Pozycja'],['Kategoria','Rezerwa ogólna'],['Rezerwa ogólna','Rezerwa na drobne wydatki']];
let receipt,followup=0;
const opts={journal,decisions,planRows,legacyReady:true,submit:async req=>{receipt=req.slice();return {message:'Zapisano',receipt};}};
const q=showYearQueue(currentAlerts,async()=>{followup++;return new Promise(()=>{});},host,()=>{},opts);
const qtxt=s=>q.all(el=>el.textContent===s)[0];
const item=q.all(e=>e.tagName==='article')[0];
const select=label=>item.all(e=>e.tagName==='select'&&e.attributes['aria-label']===label)[0];
const choose=(e,v)=>{e.value=v;e.onchange?.();};
choose(select('Kategoria'),'Pozostałe wydatki');choose(select('Podkategoria'),'Przesyłki i poczta');
const confirm=item.all(e=>e.tagName==='input'&&e.type==='checkbox').at(-1);confirm.checked=true;confirm.onchange();
await item.all(e=>e.tagName==='button'&&e.textContent==='Zapisz przypisanie')[0].click();
assert(receipt);assert(qtxt('Do przypisania · 0'));assert(!q.all(e=>e.tagName==='article').length);assert(qtxt('Historia · 1'));
assert.equal(yearQueueBadge(queueModel(currentAlerts,{journal,decisions:[...decisions,receipt]}),true).text,'');
assert.equal(followup,0,'UI moved immediately, before the next fetch');
qtxt('Historia · 1').click();assert(q.querySelector('details[data-processing]').textContent.includes('Przypisanie zapisane'));
host.replaceChildren();
const model={known:true,pending:[],review:[{id:'one',requested:true}]};
const oldCard={account:'R1',label:'Karta',difference:-7572,comparable:false,bankAt:Date.parse('2027-01-01T17:50:00Z')};
const stale=yearSettlementStatus({raw:0,complete:false,lines:[oldCard]},model);
assert.equal(stale.hasDifference,false);assert.equal(stale.outdated.length,1);assert.equal(stale.processing,1);assert.equal(stale.pending,0);
assert.equal(yearSettlementStatus({raw:0,complete:true,lines:[{...oldCard,comparable:true}]},model).hasDifference,true);

// Missing-date incoming bank alert: it is not safe to post yet, but it
// must produce a global badge and immediately open the income tab.
const undated=Array(19).fill('');Object.assign(undated,{0:'dddddddddddddddd',1:'2027-01-02T14:50:49Z',3:'RACHUNEK',4:'CRDT',5:'R2',6:3600,7:'PLN',11:'Wpływ testowy',12:12200,13:'OCZEKUJE NA POTWIERDZENIE API',17:'BRAK DATY W MAILU',18:'DO KONTROLI'});
const undatedAlerts=[header,undated],reviewOptions={journal,decisions,legacyReady:true};
const incomeReview=queueModel(undatedAlerts,reviewOptions);
assert.equal(incomeReview.pending.length,0);assert.equal(incomeReview.review.length,1);
const badgeIncome=yearQueueBadge(incomeReview,true);
assert.equal(badgeIncome.text,'1');assert.equal(badgeIncome.review,1);assert.equal(badgeIncome.pending,0);
const qr=showYearQueue(undatedAlerts,async()=>({alerts:undatedAlerts,options:reviewOptions}),host,()=>{},reviewOptions);
assert(qr.all(e=>e.textContent==='Przypisz wpływy').length);
assert(qr.all(e=>e.textContent==='Do uzgodnienia · 1').length);
assert(qr.all(e=>e.tagName==='article'&&e.textContent.includes('Wpływ testowy')).length);
qr.all(e=>e.tagName==='button'&&e.textContent==='Wydatki')[0].click();
assert(qr.all(e=>e.textContent==='Przypisz wydatki').length);
host.replaceChildren();
const both=queueModel([header,event,undated],reviewOptions);
assert.equal(yearQueueBadge(both,true).count,2);
const confirmed=undated.slice();confirmed[17]='2027-01-02';confirmed[18]='DATA KSIĘGOWANIA';
const ready=queueModel([header,confirmed],reviewOptions);
assert.equal(yearQueueBadge(ready,true).count,1);assert.equal(ready.pending.length,1);
const empty=yearQueueBadge({known:true,pending:[],review:[]},true);
assert.equal(yearQueueBadge(incomeReview,false,empty).text,'1');
assert.equal(yearQueueBadge({known:true,pending:[],review:[]},false,badgeIncome).text,'1');
assert.equal(yearQueueBadge(null,false,empty).text,'!');
assert.equal(yearQueueBadge({known:true,pending:[],review:[]},true,badgeIncome).text,'');
const duplicate={known:true,pending:[{id:'one'}],review:[{id:'one'},{id:'two'},{id:'two'},{id:'three',requested:true},{id:'four',autoTransfer:true}]};
assert.equal(yearQueueBadge(duplicate,true).count,2);
assert.equal(yearQueueBadge({known:true,pending:[],review:[{id:'one',autoTransfer:true},{id:'two',requested:true}]},true).text,'');
console.log('PASS review-only income badge and routing, safe date transition, partial reads, deduplication and automatic transfer exclusions.');

// Trade Republic: prove the actual clicked summary opens the appropriate
// inline mount synchronously, with separate receipts and visible errors.
const clicks=[];let fail=false;
const trQueue=showYearQueue(alerts,async()=>({alerts,options:{journal,decisions,legacyReady:true}}),host,()=>{},
 {journal,decisions,legacyReady:true,openTradeInterest:(account,mount,success,close)=>{
   clicks.push(account);if(fail)throw Error('Sesja wygasła.');
   const form=new Element('form');form.textContent='Formularz '+account;mount.replaceChildren(form);
   const save=new Element('button');save.textContent='Zapisz odsetki';save.onclick=()=>{success('Potwierdzono '+account);close();};form.append(save);
 }});
const find=s=>trQueue.all(e=>e.textContent===s)[0];
find('Wpływy').click();
for(const [title,account] of [['Odsetki TR – Sebastian i tata','TRRazem'],['Odsetki TR – Ewa','TREwa']]){
 const summary=trQueue.all(e=>e.tagName==='summary'&&e.textContent===title)[0];assert.equal(summary.tagName,'summary');summary.click();assert(summary.parent.open);
 assert.equal(clicks.at(-1),account);assert(summary.parent.textContent.includes('Formularz '+account));
 summary.parent.all(e=>e.textContent==='Zapisz odsetki')[0].click();assert.equal(summary.parent.open,false);assert(find('Potwierdzono '+account));
}
fail=true;const ewa=trQueue.all(e=>e.tagName==='summary'&&e.textContent==='Odsetki TR – Ewa')[0];ewa.click();assert(ewa.parent.open);assert(ewa.parent.textContent.includes('Sesja wygasła.'));
ewa.click();assert.equal(ewa.parent.open,false);host.replaceChildren();
console.log('PASS actual click routing for both Trade Republic disclosures, inline display, receipt and visible failure.');

console.log('PASS immediate verified receipt, attention badge, pending financial history, legacy posting, comparable-vs-stale card warning.');
