const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../private-budget.js'), 'utf8');
const parts = (a,b) => source.slice(source.indexOf(a), source.indexOf(b,source.indexOf(a)));
const ctx = vm.createContext({Date:class extends Date { constructor(...args){super(...(args.length?args:['2026-12-09T08:00:00Z']));} }, URLSearchParams, Event, console, storedAssignment: () => null});
for (const [a,b] of [
  ['  function r2Day(', '  function ikzeAddress('],
  ['  function uniqueR2Movements(', '  // The signed bank packet'],
  ['  function mergeExternalMailDebits(', '  function mergeR2SplitReceipts('],
  ['  function pendingIncome(', '  const formMethods'],
  ['  function pendingExpenses(', '  function showExpenseCount('],
  ['  function settlementCandidates(', '  function mountSettlementControl(']
]) vm.runInContext(parts(a,b),ctx);
vm.runInContext(fs.readFileSync(require.resolve('../income-reconciliation.js'),'utf8'),ctx);

const day='2026-12-09', serial=46365;
const makeMove=(id,dir,cents)=>[id,day,dir,cents,'','PAY_'+id+'=',''];
const m1=makeMove('aaaaaaaaaaaaaaaa','DBIT',1100),m2=makeMove('bbbbbbbbbbbbbbbb','DBIT',2300),m3=makeMove('cccccccccccccccc','CRDT',700);
const makeNotice=m=>[m[0],'',day,'RACHUNEK',m[2],'R2',m[3],'PLN','','','','Przykład',null,'OCZEKUJE NA POTWIERDZENIE API','',m[0]];
const row=m=>({key:'external-mail|'+m[0],date:day,currency:'PLN',amountCents:m[3],accountLabel:'R2',description:'Przykład'});
function makeState(movements,notices) {
  const sources={movements:ctx.uniqueR2Movements(movements),notices,bookings:[],cashAlerts:[]};
  const data={bridge:{period:{to:day}},rows:[row(m1),row(m2)],income:{rows:[{...row(m3),account:'R2',incomeAliases:['external-mail|'+m3[0]]}]},existingRows:[{month:'2026-12'}]};
  ctx.mergeExternalMailDebits(data,sources,new Map());
  return {data,sources,pending:data.rows.filter(r=>!r.bridgeBlocked&&!r.decision&&!r.postedEvidence),incomeCommands:new Map(),transferEvidence:{partial:false}};
}
const value=v=>typeof v==='number'?{numberValue:v}:{stringValue:v};
const vcell=v=>({effectiveValue:value(v)});
const fcell=(v,f)=>({...vcell(v),userEnteredValue:{formulaValue:f}});
const data=(startRow,rows)=>({startRow,rowData:rows.map(values=>({values}))});
function grid(raw,movements,receipts=[],pay='',controlFormula="=U44-(O47-'Automat karty DEV'!B7)") {
  const sh=(title,...groups)=>({properties:{title},data:groups});
  const ranges=(name,rows)=>sh(name,data(1,rows.map(r=>r.map(vcell))));
  return {sheets:[
    sh('Wykonanie 2026',data(27,[[fcell(10,"='Ruchy zewnętrzne R2 TEST'!A2:A+'T1 Wynagrodzenia'!M3+'T1 Wynagrodzenia'!M6+IF(POSTED_TEST_R2;-cents;IF(X;0;cents))")]]),data(46,[[fcell(raw,controlFormula)]])),
    sh('T1 Wynagrodzenia',data(2,[[vcell(serial-8)],[],[],[fcell(0,pay)]])),
    ranges('Ruchy zewnętrzne R2 TEST',movements),ranges('Automat konta R2 DEV',receipts),
    ranges('Księgowania wpływów TEST V4',[]),ranges('Alerty bankomatowe TEST',[])
  ]};
}
(async()=>{
  const moves=[m1,m2,m2.slice(),m3], notices=[m1,m2,m3].map(makeNotice);
  const state=makeState(moves,notices), candidates=ctx.settlementCandidates(state);
  assert.equal(state.pending.length,2,'two identical source rows keep one actionable published expense');
  assert.equal(candidates.length,3);
  const read=async(raw,records,receipts,pay,formula)=>{
    ctx.portfolioRequest=async()=>grid(raw,records,receipts,pay,formula);
    return ctx.settlementFromRegisters(state,candidates);
  };
  const full=await read(-50,moves);
  assert.deepEqual(Array.from(full.items,x=>x.cents),[-1100,-2300,700]);
  assert.equal(Math.round(full.value*100)-full.items.reduce((s,x)=>s+x.cents,0),-2300,'raw duplicate remains visible as residual');
  const cleared=await read(-27,moves);
  assert.equal(Math.round(cleared.value*100)-cleared.items.reduce((s,x)=>s+x.cents,0),0);
  assert.equal((await read(0,moves,[['external-mail|'+m2[0]]],m3[5])).items.length,1,'fresh receipt and payroll marker take precedence over stale queue');
  assert.equal((await read(-50,[m1,m3])).items.length,2,'a synthesized mail without a physical movement cannot affect the control');
  assert.equal((await read(-50,moves,[],'','=UNRELATED()')).items.length,0);
  const conflict=[m1,m2,[...m2.slice(0,3),2001,...m2.slice(4)],m3];
  assert.equal(makeState(conflict,notices).pending.length,1,'conflicting mail identities still block assignment');
  assert.equal((await read(-50,conflict)).items.length,2);
  const future=[...m2];future[1]='2027-01-09';
  assert.equal((await read(-50,[m1,future,m3])).items.length,2,'other months never offset this control');
  const january={date:'2027-01-02'},missing={rows:[],existingRows:[{month:'2026-12'}],bridge:{unavailableBudgetMonths:['2027-01']}};
  const nextMove=[...m1];nextMove[1]=january.date;
  const nextNotice=makeNotice(nextMove);nextNotice[2]=january.date;
  ctx.mergeExternalMailDebits(missing,{movements:[nextMove],notices:[nextNotice],bookings:[],cashAlerts:[]},new Map());
  assert.equal(missing.rows.length,1,'verified expense remains visible until a new-year budget is available');
  assert.match(ctx.unavailableBudget(missing,missing.rows[0]),/2027-01/);
  assert.equal(ctx.unavailableBudget(missing,{date:day}),'');
  const filter=parts('    const pending = rows.filter(', '    for(const row of rows){');
  const held={date:january.date,bridgeBlocked:'BUDGET_PERIOD_UNAVAILABLE'};
  const visible=vm.runInNewContext(filter+';pending',{rows:[held,{...held,bridgeBlocked:'SOURCE_CONFLICT'},{...held,decision:{}}],byKey:new Map()});
  assert.equal(visible.length,1);assert.equal(visible[0],held,'published unavailable-month row stays pending without a category selector');
  const OtherYear=vm.runInContext('Date',ctx);
  ctx.Date=class extends OtherYear {constructor(...a){super(...(a.length?a:['2027-01-01T10:00:00Z']));}};
  assert.equal(ctx.settlementPeriod(state),'2027-01','stale December queue cannot show last year’s U47 as a January control');
  let ranges;
  ctx.portfolioRequest=async path=>{ranges=new URLSearchParams(path.slice(1)).getAll('ranges');throw Error('missing annual sheet');};
  await assert.rejects(()=>ctx.settlementFromRegisters(state,candidates));
  assert(ranges.includes("'Wykonanie 2027'!U47") && ranges.includes("'T1 Wynagrodzenia'!B3:B6"));
  ctx.Date=OtherYear;
  // Drive the actual expandable panel through its open, refresh and offline paths.
  class Node {
    constructor(){this.dataset={};this.nodes=new Map();this.children=[];this.isConnected=true;}
    querySelector(selector){if(!this.nodes.has(selector))this.nodes.set(selector,new Node());return this.nodes.get(selector);}
    append(child){this.children.push(child);}
    replaceChildren(){this.children=[];}
    setAttribute(){}
    addEventListener(){}
    dispatchEvent(){}
  }
  ctx.window={budgetViewerRole:'owner'};
  ctx.document={createElement:()=>new Node()};
  ctx.phoneQueue=async()=>state;
  ctx.queueSheets=async()=>{throw Error('offline');};
  ctx.portfolioRequest=async()=>grid(-50,moves);
  vm.runInContext(parts('  function mountSettlementControl(', '  function installAssignmentView('),ctx);
  const root=new Node();
  ctx.mountSettlementControl(root);
  await new Promise(resolve=>setImmediate(resolve));
  const panel=root.children[0], detail=panel.querySelector('.u47-explanation');
  assert.equal(panel.dataset.state,'difference');
  assert.match(panel.querySelector('strong').textContent,/-23,00/);
  assert.match(detail.children[0].textContent,/-50,00/);
  assert.match(detail.children.at(-1).textContent,/-23,00/);
  ctx.portfolioRequest=async()=>grid(-27,moves);
  await panel.querySelector('button').onclick();
  assert.equal(panel.dataset.state,'pending');
  assert.match(detail.children.at(-1).textContent,/ 0,00/);
  ctx.portfolioRequest=async()=>{throw Error('offline');};
  await panel.querySelector('button').onclick();
  assert.equal(panel.dataset.state,'unknown');
  assert.match(panel.querySelector('time').textContent,/^Ostatni odczyt/);
  state.transferEvidence.partial=true;
  assert.equal(ctx.settlementCandidates(state).length,0);
  console.log('Verified source identity, duplicate/conflict handling, signed residuals, and posting races.');
})().catch(err=>{console.error(err);process.exit(1);});
