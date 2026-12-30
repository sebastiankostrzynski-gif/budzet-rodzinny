const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../private-budget.js'), 'utf8');
const parts = (a,b) => source.slice(source.indexOf(a), source.indexOf(b,source.indexOf(a)));
const ctx = vm.createContext({Date:class extends Date {
  constructor(...args){super(...(args.length?args:['2026-12-09T08:00:00Z']));}
  static now(){return new this().getTime();}
}, URLSearchParams, Event, console, navigator:{onLine:true}, setTimeout, storedAssignment: () => null});
for (const [a,b] of [
  ['  function r2Day(', '  function ikzeAddress('],
  ['  function uniqueR2Movements(', '  // The signed bank packet'],
  ['  function mergeExternalMailDebits(', '  function mergeR2SplitReceipts('],
  ['  function historicalUnconfirmedCredit(', '  const formMethods'],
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
  const selectHeaders=['SELECT_BALANCE_PROJECTION_V1','R3 model PLN','R3 source UTC','R3 source kind',
    'R2 own delta PLN','Own transit grosze','Proof JSON','Published UTC'];
  const selectRevision='A'.repeat(43), ownKey='external-mail|dddddddddddddddd';
  const ownLeg={account:'R2',direction:'DBIT',date:day,cents:8800,from:'R2',to:'R3',ids:new Set([ownKey])};
  const ownState={...state,transferEvidence:{partial:false,ownAccountRevision:selectRevision,legs:[ownLeg]}};
  const mainFormula="=OLD_MODEL()+'Transfery Select TEST'!E2", selectFormula="='Transfery Select TEST'!B2";
  function selectProof(main=-8800,select=0,other=0,unclassified=0) {
    return {schema:selectHeaders[0],revision:selectRevision,month:'2026-12',
      opening:{day:'2026-11-30',cents:50000,source:'WORKBOOK_OPENING_UNCONFIRMED'},
      model:{r2OwnDeltaCents:main,r3Cents:50000+select+other+unclassified,r3OwnDeltaCents:select,r3OtherDeltaCents:other},
      pending:{ownCents:main+select,unclassifiedR3Cents:unclassified},reviews:[],bankConfirmed:false,proofs:[ownKey]};
  }
  function selectRows(proof) {
    return [selectHeaders,[proof.month,proof.model.r3Cents/100,'2026-12-09T07:30:00Z','MODEL_OPENING',
      proof.model.r2OwnDeltaCents/100,proof.pending.ownCents,JSON.stringify(proof),'2026-12-09T07:31:00Z']];
  }
  function explainSelect(proof=selectProof(),current=ownState,rows=selectRows(proof)) {
    return ctx.selectTransitForSettlement(current,rows,'2026-12',mainFormula,selectFormula);
  }
  assert.equal(explainSelect().cents,-8800,'A documented debit explains only its own signed side');
  for(const change of [
    p=>p.revision='B'.repeat(43),p=>p.month='2027-01',p=>p.reviews=['conflicting source'],
    p=>p.proofs=['external-mail|eeeeeeeeeeeeeeee'],p=>p.proofs.push(ownKey),
    p=>p.model.r2OwnDeltaCents=-8700,p=>p.model.r3Cents=50100,p=>p.pending.ownCents=-8700,
    p=>delete p.opening.cents
  ]){
    const proof=selectProof();change(proof);
    assert.equal(explainSelect(proof),null,'An inconsistent projection must retain the unexplained residual');
  }
  assert.equal(explainSelect(selectProof(),{...ownState,transferEvidence:{...ownState.transferEvidence,partial:true}}),null);
  assert.equal(explainSelect(selectProof(),{...ownState,transferEvidence:{...ownState.transferEvidence,legs:[]}}),null);
  assert.equal(ctx.selectTransitForSettlement(ownState,selectRows(selectProof()),'2026-12','=UNRELATED()',selectFormula),null);
  assert.equal(ctx.selectTransitForSettlement(ownState,selectRows(selectProof()),'2026-12',mainFormula,'=0'),null);
  const alteredCell=selectRows(selectProof());alteredCell[1][5]=-8700;
  assert.equal(explainSelect(selectProof(),ownState,alteredCell),null);
  const delayed=selectRows(selectProof());delayed[1][7]='2026-12-10T07:31:00Z';
  assert.equal(explainSelect(selectProof(),ownState,delayed),null);
  const creditedState={...ownState,transferEvidence:{...ownState.transferEvidence,
    legs:[{...ownLeg,account:'R3',direction:'CRDT'}]}};
  assert.equal(explainSelect(selectProof(0,8800),creditedState).cents,8800,'A proved credit-first side has the opposite sign');
  assert.equal(explainSelect(selectProof(-8800,8800)),null,'A settled pair has zero transit effect');
  assert.equal(explainSelect(selectProof(-8800,0,0,1234)).cents,-8800,'An additional unclassified R3 change stays outside own transit');
  const historical={...ownLeg,date:'2026-11-30',ids:new Set(['historical|2030-01-01/1/1'])};
  assert.equal(explainSelect(selectProof(),{...ownState,transferEvidence:{...ownState.transferEvidence,
    legs:[historical,ownLeg]}}).cents,-8800,'The closing balance already contains the earlier month');
  function selectGrid(raw,proof=selectProof()) {
    const result=grid(raw,moves);
    const execution=result.sheets[0];
    execution.data[0].rowData[0].values[0].userEnteredValue.formulaValue+="+'Transfery Select TEST'!E2";
    execution.data.push(data(28,[[fcell(proof.model.r3Cents/100,selectFormula)]]));
    result.sheets.push({properties:{title:'Transfery Select TEST'},data:[data(0,selectRows(proof).map(row=>row.map(vcell)))]});
    return result;
  }
  // Sheets omits the zero startRow in the A1:H2 response, including after a salary is posted.
  const firstRow=selectGrid(-122);
  delete firstRow.sheets.at(-1).data[0].startRow;
  firstRow.sheets[1].data[0].rowData[3].values[0]=fcell(7,'=700/100+N("'+m3[5]+'")');
  firstRow.sheets[4].data[0].rowData.push({values:[vcell('external-mail|'+m3[0])]});
  ctx.portfolioRequest=async()=>firstRow;
  const result=await ctx.settlementFromRegisters(ownState,candidates);
  assert.deepEqual(Array.from(result.items,x=>x.cents),[-8800,-1100,-2300],
    'The Select debit still counts once and the posted salary is absent from open items');
  assert.equal(Math.round(result.value*100)-result.items.reduce((sum,item)=>sum+item.cents,0),0);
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
  ctx.readCardControl=async()=>({status:'ok',modelCents:10000,bankCents:10000,residual:0});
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
  assert(detail.children.some(n=>/Różnica budżetu: -23,00/.test(n.textContent)));
  ctx.portfolioRequest=async()=>grid(-27,moves);
  await panel.querySelector('button').onclick();
  assert.equal(panel.dataset.state,'pending');
  assert(detail.children.some(n=>/Różnica budżetu: 0,00/.test(n.textContent)));
  ctx.portfolioRequest=async()=>{throw Error('offline');};
  await panel.querySelector('button').onclick();
  assert.equal(panel.dataset.state,'unknown');
  assert.match(panel.querySelector('time').textContent,/^Ostatni odczyt/);
  ctx.phoneQueue=async()=>ownState;
  ctx.portfolioRequest=async()=>selectGrid(-115);
  await panel.querySelector('button').onclick();
  assert.equal(panel.dataset.raw,-11500);
  assert.equal(panel.dataset.assignments,-2700);
  assert.equal(panel.dataset.transfers,-8800);
  assert.equal(panel.dataset.residual,0);
  assert.equal(panel.dataset.state,'pending');
  assert.equal(panel.querySelector('.u47-title').textContent,'Oczekujące rozliczenie operacji');
  const ownOnly={...ownState,pending:[],data:{...ownState.data,rows:[],income:{rows:[]}}};
  ctx.phoneQueue=async()=>ownOnly;
  ctx.portfolioRequest=async()=>selectGrid(-88);
  await panel.querySelector('button').onclick();
  assert.equal(panel.dataset.assignments,0);
  assert.equal(panel.dataset.transfers,-8800);
  assert.equal(panel.dataset.residual,0);
  assert.equal(panel.querySelector('.u47-title').textContent,'Oczekujące potwierdzenie transferu');
  const once=JSON.stringify(panel.dataset);
  await panel.querySelector('button').onclick();
  assert.equal(JSON.stringify(panel.dataset),once,'A repeated control read has no additional effect');
  ctx.phoneQueue=async()=>({...ownOnly,transferEvidence:creditedState.transferEvidence});
  ctx.portfolioRequest=async()=>selectGrid(88,selectProof(0,8800));
  await panel.querySelector('button').onclick();
  assert.equal(panel.dataset.transfers,8800);
  assert.equal(panel.dataset.residual,0);
  ctx.phoneQueue=async()=>ownOnly;
  ctx.portfolioRequest=async()=>selectGrid(-75.66,selectProof(-8800,0,0,1234));
  await panel.querySelector('button').onclick();
  assert.equal(panel.dataset.transfers,-8800);
  assert.equal(panel.dataset.residual,1234);
  assert.equal(panel.dataset.state,'difference');
  // A zero settlement residual is not enough if card control differs or is unavailable.
  ctx.phoneQueue=async()=>ownOnly;ctx.portfolioRequest=async()=>selectGrid(-88);
  ctx.readCardControl=async()=>({status:'difference',residual:1234,modelCents:11234,bankCents:10000});
  await panel.querySelector('button').onclick();assert.equal(panel.dataset.residual,0);assert.equal(panel.dataset.state,'difference');
  ctx.readCardControl=async()=>({status:'unverified'});
  await panel.querySelector('button').onclick();assert.equal(panel.dataset.state,'pending');
  state.transferEvidence.partial=true;
  assert.equal(ctx.settlementCandidates(state).length,0);
  console.log('Verified source identity, duplicate/conflict handling, signed residuals, and posting races.');
})().catch(err=>{console.error(err);process.exit(1);});
