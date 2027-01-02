const assert=require('node:assert/strict'),fs=require('node:fs');
const src=fs.readFileSync('private-budget.js','utf8');
const start=src.indexOf('      let yearCoreFlight=null'),end=src.indexOf('      function renderLegacyAssignment',start);
assert(start>=0&&end>start);
const section=src.slice(start,end);
const events=[],calls=[],timers=new Map();let sequence=0;
const later=(fn,ms)=>{const id=++sequence;timers.set(id,{fn,ms});return id;};
const cancel=id=>timers.delete(id);
const snapshot=(receipt,posted)=>({valueRanges:[
 {values:[['plan']]},{values:[['execution',posted?28.7:0]]},{values:[['alerts']]},
 {values:[['journal'],...(posted?[['row','MAIL|id','MAIL|id','','','','','','','','','ZAKSIĘGOWANO','OK']]:[])]},
 {values:[['archive plan']]},{values:Array.from({length:5},()=>[])},{values:[]},{values:[['decisions'],...(receipt?[['id','2027-01-02','R1',2870,'WYDATEK','Food','Groceries','TAK','','','{}']]:[])]}
]});
let core=snapshot(true,false),resolveLegacy,resolveControls;
const sheetRequest=async()=>{calls.push('core');return core;};
const readLegacyQueue=()=>new Promise(r=>{calls.push('legacy');resolveLegacy=r;});
const readYearControls=()=>new Promise(r=>{calls.push('controls');resolveControls=r;});
const w={budgetViewerRole:'owner',dispatchEvent:e=>events.push(e.type)};
const gate={hidden:true},document={hidden:false};
const engine=new Function('window','gate','document','sheetRequest','readLegacyQueue','readYearControls','setTimeout','clearTimeout',
 `const token='session',issued=token,role='owner',testFileId='synthetic';let yearRefreshFlight=null,yearReadAt=0,yearLegacyReady=true,yearCountAttempt=0,archiveReadAt=0;
 let data={values:[['plan']]},executionRows=[['execution',0]],alertRows=[['alerts']],journalRows=[['journal']],decisionRows=[['decisions']],archivePlan=null,archiveActual=null,priorSalary=null,legacyHistory=[],legacyReviews=[],legacyActive=[],merchantDescriptions=new Map(),reconciliation;
 const fallback=window.budgetYearFallback={},requireSheetSession=()=>{},sessionValid=()=>true,r2Day=()=>'',mergeVerifiedYearReceipts=x=>x,queueModel=()=>({known:true}),monthOfPlan=()=>{},yearDashboard=()=>({native:{known:true}}),paintYearCount=()=>{},yearDecisionRows=r=>r.slice(1),yearReconciliation=()=>{},estimateYearCard=()=>{};
 ${section}
 return {refreshYearSnapshot,refreshYearCore,scheduleYearPostingRefresh,hasUnpostedYearDecisions,state:()=>({executionRows,decisionRows,journalRows}),publishYearBudget};`
)(w,gate,document,sheetRequest,readLegacyQueue,readYearControls,later,cancel);
const tick=()=>new Promise(setImmediate);
(async()=>{
 let fullDone=false;
 const full=engine.refreshYearSnapshot().then(()=>{fullDone=true;});await tick();
 assert.deepEqual(calls,['core','legacy','controls']);
 assert.equal(fullDone,false,'slow legacy/bank reads are still blocked');
 assert.equal(engine.state().decisionRows.length,2);
 assert.deepEqual(events,['budget-year-data-updated'],'new budget state is published before unrelated reads finish');
 assert(engine.hasUnpostedYearDecisions());
 // Follow-up belongs to the session, not a mounted queue.
 engine.scheduleYearPostingRefresh(0);const t=[...timers.values()].find(x=>x.ms===0);assert(t);
 core=snapshot(true,true);await t.fn();await tick();
 assert.equal(engine.state().executionRows[0][1],28.7);
 assert.equal(engine.hasUnpostedYearDecisions(),false);assert.equal(events.length,2);
 assert.equal(fullDone,false,'posting confirmation does not wait for reconciliation');
 resolveLegacy(null);resolveControls(null);await full;assert(fullDone);
 assert(![...timers.values()].some(t=>t.ms===3000),'completed posting stops fast polling');
 const submit=src.slice(src.indexOf('async function submitYearDecision(req)'),src.indexOf('      if(!decisionRows)try'));
 assert.match(submit,/publishYearBudget\(\);postingDelay=1500;scheduleYearPostingRefresh\(0\)/);
 assert.match(submit,/Promise\.all\(\[read\('\/values:batchGet\?'/);
 console.log('PASS core publishes before legacy/bank reads, session-owned polling survives navigation and stops after journal receipt, preflight is parallel.');
})().catch(err=>{console.error(err);process.exitCode=1;});
