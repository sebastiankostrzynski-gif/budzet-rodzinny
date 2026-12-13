'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const source=fs.readFileSync('budget-entry-notes.js','utf8');
const bankNote='Alerty24 external-mail|1a25c39e00455410 · 2026-12-09 · 55000 gr\n'+
  'Alerty24 1a2695bcf5b502a0 · 2026-12-12 · 7000 gr';
const entries=[],events=[];
let modal=null;
class Element {
  constructor(tag){this.tagName=tag;this.children=[];this.handlers={};this.textContent='';this.value='';
    this.isConnected=false;this.disabled=false;this.dataset={};}
  append(...items){this.children.push(...items);}
  addEventListener(name,fn){this.handlers[name]=fn;}
  setAttribute(name,val){this[name]=val;}
  remove(){this.isConnected=false;if(this===modal)modal=null;}
  showModal(){this.isConnected=true;}
  close(){this.isConnected=false;this.handlers.close?.();}
  focus(){}
}
const document={
  body:{append(el){modal=el;el.isConnected=true;}},
  createElement:tag=>new Element(tag),
  getElementById:id=>modal?.id===id?modal:null
};
const window={dispatchEvent:event=>events.push(event)};
class CustomEvent{constructor(type,options){this.type=type;this.detail=options?.detail;}}
const notes=new Function('document','window','CustomEvent',source+'\nreturn BudgetEntryNotes;')(document,window,CustomEvent);
assert.equal(notes.friendlyNote(bankNote),'','bank proofs are hidden from expense description');
assert.equal(notes.friendlyNote('Wejściówki do turnieju\n'+bankNote),'Wejściówki do turnieju');
const request=async(path,options={})=>{
  if(!options.method)return {values:entries};
  const row=JSON.parse(options.body).values[0];
  if(options.method==='POST'){entries.push(row);return {updates:{updatedRows:1}};}
  if(options.method==='PUT'){
    const match=/A(\d+):F\1/.exec(decodeURIComponent(path));
    assert(match,'expected exact existing annotation row');
    entries[Number(match[1])-2]=row;
    return {updatedCells:6};
  }
  throw Error('Unexpected request');
};
const scope=[2026,12,'Taniec Julki','Zawody / warsztaty / występy','Mikołajki'];
(async()=>{
  const model=notes.create(request,()=>true);
  await model.edit(scope);
  assert(modal,'editor stays in the same page');
  modal.children[2].children[0].value='Bilety na turniej';
  modal.children[3].children[0].value='Wejściówki i opłaty startowe';
  await modal.children[6].children[1].onclick();
  assert.equal(entries.length,1);
  assert.equal(model.get(scope).label,'Bilety na turniej');
  assert.equal(model.get(scope).details,'Wejściówki i opłaty startowe');
  assert.equal(events.at(-1).type,'budget-entry-note-saved');
  assert.equal(modal,null,'modal closed without navigating away');
  await model.edit(scope);
  assert.equal(modal.children[2].children[0].value,'Bilety na turniej','description survives reopening');
  modal.children[3].children[0].value='Aktualizacja';
  await modal.children[6].children[1].onclick();
  assert.equal(entries.length,1,'updates are in place, never duplicate the entry');
  assert.equal(model.get(scope).details,'Aktualizacja');
  assert.equal(notes.friendlyNote(bankNote),'','the immutable bank evidence remains unmodified');
  assert(fs.readFileSync('index.html','utf8').includes('entryDisplayRowV25_(el,g,i)'));
  assert(fs.readFileSync('index.html','utf8').includes('window.budgetEntryNotes?.friendlyNote(item.note)'));
  assert(fs.readFileSync('sw.js','utf8').includes("'budget-entry-notes.js'"),'offline editor asset');
  console.log('PASS: user-friendly notes hide proof, owner edits in-app, verify write and edit again, no duplicate.');
})().catch(err=>{console.error(err);process.exitCode=1;});
