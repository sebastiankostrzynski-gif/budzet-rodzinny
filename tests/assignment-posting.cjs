const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../private-budget.js'),'utf8');
function section(a,b){
  const first=source.indexOf(a),last=source.indexOf(b,first);
  assert(first>=0 && last>first,'missing application section');
  return source.slice(first,last);
}
const jobs=new Map(),events=[];
class Node {
  constructor(tag='',text=''){this.tag=tag;this.textContent=text;this.children=[];this.dataset={};this.isConnected=true;}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;}
  setAttribute(name,value){this[name]=value;}
  querySelectorAll(){return [];}
}
const row={key:'external-mail|1122334455667788',description:'Wydatek z maila: odbiorca',date:'2026-12-09',
  amountCents:55000,currency:'PLN',accountLabel:'R2',decision:{action:'SECTION_ROW',
    at:'2026-12-09T19:42:20Z',sheetName:'T10 Taniec Julki',description:'Mikołajki',budgetSection:'Zawody / warsztaty /  występy'}};
const state={rows:[row],pending:[],data:{existingRows:[]},byKey:new Map(),
  postingCycle:['Synchronizacja DEV','2026-12-09T19:56:42Z','2026-12-09T19:41:22Z','BŁĄD','Nieznana decyzja R2.']};
const ctx=vm.createContext({
  storedAssignment:key=>jobs.get(key),Date:class extends Date {static now(){return Date.parse('2026-12-09T19:57:00Z');}},
  queueMicrotask:()=>{},reportView(){},make:(tag,text)=>new Node(tag,text),state,root:new Node(),list:new Node(),
  history:false,income:false,pendingTab:new Node(),historyTab:new Node(),historySearch:new Node('input'),
  renderCardReviews(){},renderBankAlertArchive(){},progress(){},focusExpense:rows=>rows,
  unavailableBudget:()=>'',formatPLN:n=>n.toFixed(2)+' zł',
  BudgetPicker:{fold:s=>String(s||'').toLowerCase(),ikzeOptions:()=>[]},tradeFundingPanel:()=>new Node(),
  clearTimeout(){},setTimeout:fn=>{ctx.timer=fn;return 1;},generation:1,document:{hidden:false},saving:false,fxWrites:0,
  window:{dispatchEvent:event=>events.push(event)},CustomEvent:class {constructor(type,options){this.type=type;this.detail=options.detail;}},
  phoneQueue:async()=>ctx.fresh,olderQueue:()=>false,refreshExpenseCount(){},status:{}
});
vm.runInContext(section('  function pendingExpenses(', '  function showExpenseCount('),ctx);
vm.runInContext(section('      function render(keepEditors=false)', '      function renderCardCredit('),ctx);
vm.runInContext(section('      let postingTimer;', '      function stampText('),ctx);

(async()=>{
  assert.equal(ctx.pendingPostings(state).length,1,'saved SECTION_ROW without a ledger receipt is still processing');
  ctx.render();
  assert.equal(ctx.pendingTab.textContent,'Do przypisania · 0','never ask for the saved category again');
  assert.equal(ctx.historyTab.textContent,'Historia · 0','an accepted decision is not a completed expense');
  const group=ctx.list.children.find(n=>n.className==='compact-pending');
  assert(group.open,'open on error');
  const processing=group.children.find(n=>n.dataset.postingKey===row.key);
  state.postingCycle[3]='OK';ctx.render();
  assert.equal(ctx.list.children.find(n=>n.className==='compact-pending').open,false,'collapse normal processing');
  state.postingCycle[3]='BŁĄD';
  assert(processing,'the accepted operation remains visible as a read-only processing card');
  assert(processing.children.some(n=>n.textContent.includes('Mikołajki')),'preserve the chosen position');
  assert(processing.children.some(n=>n.textContent.includes('zgłosiło błąd')),'show worker failure from the fresh control row');
  assert(!processing.children.some(n=>n.tag==='button'),'cannot accidentally submit the choice twice');
  ctx.history=true;ctx.render();
  assert.equal(ctx.historyTab.textContent,'Historia · 0');

  for(const action of ['NEW_ROW','EXISTING_ROW','SECTION_ROW','MULTI_SPLIT']){
    assert.equal(ctx.pendingPostings({...state,rows:[{...row,decision:{...row.decision,action}}]}).length,1);
  }
  for(const action of ['DEFER','ALREADY_IN_BUDGET']){
    assert.equal(ctx.pendingPostings({...state,rows:[{...row,decision:{action}}]}).length,0);
  }
  assert.equal(ctx.pendingPostings({...state,rows:[{...row,internalTransfer:'Transfer własny'}]}).length,0);
  assert.equal(ctx.pendingPostings({...state,rows:[{...row,bridgeBlocked:'TRADE_REPUBLIC_TRANSFER'}]}).length,0);
  const undecided={...row,decision:null};jobs.set(row.key,{phase:'confirmed',method:'ebQueueReviseDev',request:row.decision});
  assert.equal(ctx.pendingPostings({...state,rows:[undecided]}).length,1,'confirmed form response waits for publication and financial posting');
  jobs.clear();

  const posted={...row,postedEvidence:{status:'POSTED_TEST_R2',target:'T10 Taniec Julki!M11',amountCents:55000}};
  ctx.fresh={...state,rows:[posted]};
  ctx.followPosting(state);
  assert.equal(typeof ctx.timer,'function','new-row decisions trigger automatic follow-up without legacy ASSIGN_V1 commands');
  await ctx.timer();
  assert.equal(events.at(-1)?.type,'budget-assignment-saved');
  assert.equal(events.at(-1)?.detail.snapshot,ctx.fresh,'receipt arrival refreshes the same financial view');
  ctx.state=ctx.fresh;ctx.history=false;ctx.render();
  assert.equal(ctx.historyTab.textContent,'Historia · 1');
  assert(!ctx.list.children.some(n=>n.dataset.postingKey),'only durable receipt moves the item to completed history');
  assert.equal(ctx.pendingPostings(ctx.fresh).length,0);

  // An old publication can omit receipt metadata even though the R2 ledger is current.
  const check=vm.createContext({postedR2Payments:async rows=>{
    assert.equal(rows[0].decision.action,'SECTION_ROW');
    return new Map([[row.key,posted.postedEvidence]]);
  },identifyTradeTransfer:()=>false});
  vm.runInContext(section('  async function reconcileExpenseRows(', '  const creditTab'),check);
  const older=structuredClone(row);await check.reconcileExpenseRows([older],[],{bookings:[]});
  assert.equal(older.postedEvidence,posted.postedEvidence,'selected rows also receive the fresh physical ledger proof');
  assert.equal(ctx.pendingPostings({...state,rows:[older]}).length,0);
  console.log('PASS: selected-but-unposted expenses stay visible without a second category choice, avoid completed history, expose worker failure, poll until receipt, and recover stale receipt metadata.');
})().catch(error=>{console.error(error);process.exitCode=1;});
