const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
const src=fs.readFileSync('private-budget.js','utf8');
const part=(s,e)=>src.slice(src.indexOf(s),src.indexOf(e,src.indexOf(s)));
class Node {
 constructor(tag,text=''){this.tag=tag;this.textContent=text;this.children=[];this.style={};this.dataset={};this.classList={toggle(){}};this.handlers={};this.value='';}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes}
 setAttribute(k,v){this[k]=v}
 removeAttribute(k){delete this[k]}
 addEventListener(k,v){this.handlers[k]=v}
 querySelectorAll(){return this.children}
}
const row={merchant:'Wpływ z maila: ZUS Centrum Obsługi Świadczeń dla R odzin ul. Test',account:'R2',date:'2026-12-17',key:'test',amountCents:160000};
const benefit='T2 Bonusy i inne wpływy → - 800+';
const state={incomeCommands:new Map(),data:{income:{rows:[row],categories:[benefit]}}};
const list=new Node(),writes=[];
const ctx=vm.createContext({document:{createElement:t=>new Node(t),addEventListener(){}},state,history:false,saving:false,
 make:(t,s)=>new Node(t,s),list,historyMoney:()=>'',pendingIncome:()=>[row],pendingTab:new Node(),historyTab:new Node(),
 unavailableBudget:()=>false,stopReservedAssignment:async()=>null,queueRange:x=>x,queueSheets:async(p,o)=>{writes.push(JSON.parse(o.body));return {updates:{updatedRows:1}}},
 crypto:require('crypto'),Event:class{},window:{dispatchEvent(){}},reload:async()=>{}});
vm.runInContext(fs.readFileSync('income-reconciliation.js','utf8')+fs.readFileSync('income-category-search.js','utf8')+part('  function compactParty(','  function settlementPeriod(')+part('      function renderIncome(editors)','      let postingTimer;'),ctx);
(async()=>{
 ctx.renderIncome(new Map());
 const card=list.children[0],form=card.children.at(-1),[,quick,search,desc,hint,save]=form.children;
 assert.equal(card.children[0].textContent,'ZUS · Świadczenia dla rodzin');
 assert(save.disabled);
 const [,input,options]=search.children;
 input.value='ZUS';input.handlers.input();
 assert.equal(options.children[0].role,'option');
 quick.onclick();assert.equal(save.disabled,false);assert.equal(writes.length,0);
 desc.value='';desc.oninput();assert(save.disabled);assert(!hint.hidden);
 desc.value='Moja nazwa';desc.oninput();
 list.replaceChildren();ctx.renderIncome(new Map([[card.dataset.fxIncome,card]]));
 assert.equal(list.children[0],card);
 await Promise.all([save.onclick(),save.onclick()]);
 assert.equal(writes.length,1);
 const req=JSON.parse(writes[0].values[0][2]);
 assert.equal(req.sheetName,benefit);assert.equal(req.description,'Moja nazwa');
 console.log('PASS income category, description, refresh and one explicit submission');
})().catch(e=>{console.error(e);process.exitCode=1});
