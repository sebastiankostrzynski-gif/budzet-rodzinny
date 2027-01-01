import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync('budget-year-plan.js','utf8');
const {showYearQueue,queueModel,yearQueueBadge,legacyQueueHistory}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
// Minimal DOM harness exercising the actual queue render/event/timer code.
class Element {
  constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.style={};this.attributes={};this.listeners={};this.parent=null;this.className='';this._text='';this.classList={add:n=>this.className+=' '+n};}
  get isConnected(){return this===host||!!this.parent?.isConnected;}
  set textContent(t){this._text=String(t);this.replaceChildren();}
  get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}
  append(...nodes){for(const node of nodes){node.parent=this;this.children.push(node);}}
  replaceChildren(...nodes){this.children.forEach(n=>n.parent=null);this.children=[];this.append(...nodes);}
  setAttribute(n,v){this.attributes[n]=String(v);}
  removeAttribute(n){delete this.attributes[n];}
  addEventListener(n,f){(this.listeners[n]??=[]).push(f);}
  dispatchEvent(e){for(const f of this.listeners[e.type]||[])f(e);}
  click(){if(!this.disabled)return this.onclick?.();}
  all(fn){return this.children.flatMap(n=>[...(fn(n)?[n]:[]),...n.all(fn)]);}
  querySelector(s){
    const map={'[aria-busy="true"]':n=>n.attributes['aria-busy']==='true','details[data-exceptions]':n=>n.tagName==='details'&&Object.hasOwn(n.dataset,'exceptions'),'details[data-processing]':n=>n.tagName==='details'&&Object.hasOwn(n.dataset,'processing'),'[data-year-queue-warning]':n=>Object.hasOwn(n.dataset,'yearQueueWarning')};
    assert(map[s],s);return this.all(map[s])[0]||null;
  }
  remove(){if(this.parent){this.parent.children=this.parent.children.filter(x=>x!==this);this.parent=null;}}
}
const host=new Element('main');
globalThis.document={createElement:t=>new Element(t),getElementById:()=>null,hidden:false};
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
assert(txt('Do przypisania · 1'));assert.equal(root.querySelector('details[data-processing]').open||false,false);
phase='accepted';await poke();
assert(root.querySelector('details[data-processing]').textContent.includes('Przypisanie zapisane'));
assert(txt('Historia · 0'));assert.equal(card('Lidl').all(e=>e.tagName==='button').length,0);
phase='posted';await poke();
assert(txt('Historia · 1'));assert(!card('Lidl'),'exact posted item disappears even in stale publication');assert(card('Biedronka'));assert.equal(badge(),1);
txt('Historia · 1').click();assert(card('Lidl').textContent.includes('Zaksięgowano'));
phase='error';await poke();
txt('Do przypisania · 2').click();assert(card('Lidl').textContent.includes('Nie potwierdzono zapisu: Odrzucono testowy zapis'));
assert(reads>=4);host.replaceChildren();
console.log('PASS automatic queue refresh, collapsed processing, receipt moves exact item to history, correct counter, rejected save remains visible.');
