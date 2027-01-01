const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('private-budget.js','utf8');
const section=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i);assert(i>=0&&j>i);return source.slice(i,j)};
const key='alerty24-queue|aaaaaaaaaaaaaaaa',date='2026-12-31',amountCents=1234,sheetName='T7 Test',targetManualKey='test-target|123|8|2026-12';
const request={key,date,amountCents,sheetName,targetManualKey};
const row={key,date,amountCents,currency:'PLN',accountLabel:'R1'};
const data={rows:[row],existingRows:[{key:targetManualKey,sheet:sheetName,month:'2026-12',label:'Test'}]};
const job={id:'11111111-2222-4333-8444-555555555555',method:'ASSIGN_V1',request,phase:'ready',startedAt:1};
let saved,appends=0,reads=0,events=[],fresh,reply='OK';
const clone=x=>structuredClone(x);
const ctx=vm.createContext({
  window:{budgetViewerRole:'owner',budgetYearFallback:{},dispatchEvent:e=>events.push(e.type)},navigator:{onLine:true},Event,
  gate:{hidden:true},testFileId:'synthetic',queueRange:r=>encodeURIComponent("'Kolejka iPhone TEST'!"+r),formSheet:r=>r,
  storedAssignment:()=>clone(saved),recordAssignment:j=>{saved=clone(j)},stopReservedAssignment:async()=>null,
  invalidateReadFlights(){},diagnosticMeasure:(_,fn)=>fn(),readPhoneQueue:async()=>{reads++;return fresh},lastEditorData:null,
  queueSheets:async()=>({values:[['ASSIGN_V1',job.id,JSON.stringify(request),reply]]}),
  sheetRequest:async(url,options,j)=>{assert(ctx.legacyAssignmentWrite(url,options,j));appends++;return {updates:{updatedRange:'Queue!A4:C4'}}}
});
vm.runInContext(section('  function legacyCardAssignment(', '  let sheetCooldownSession='),ctx);
vm.runInContext(section('  function assignmentGuard(', '  function submitAssignment('),ctx);
vm.runInContext(section('  async function deliverAssignment(', '  function runAssignment('),ctx);
job.guard=ctx.assignmentGuard(data,request);
const url='https://sheets.googleapis.com/v4/spreadsheets/synthetic/values/'+ctx.queueRange('A2:D')+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS';
const options={method:'POST',body:JSON.stringify({values:[['ASSIGN_V1',job.id,JSON.stringify(request)]]})};
const reset=()=>{saved=clone(job);fresh={rows:[row],pending:[row],data,byKey:new Map()};events=[];reply='OK';};
(async()=>{
  reset();assert(ctx.legacyCardAssignment(saved));saved.phase='sending';
  assert(ctx.legacyAssignmentWrite(url,options,saved));
  assert(!ctx.legacyAssignmentWrite(url.replace('synthetic','production'),options,saved));
  assert(!ctx.legacyAssignmentWrite(url,{...options,body:'{}'},saved));
  assert(!ctx.legacyAssignmentWrite(url,{...options,method:'PUT'},saved));
  ctx.window.budgetViewerRole='viewer';assert(!ctx.legacyAssignmentWrite(url,options,saved));ctx.window.budgetViewerRole='owner';
  for(const req of [{date:'2027-01-01'},{amountCents:0},{targetManualKey:'different'},{account:'R2'}])assert(!ctx.legacyCardAssignment({...saved,request:{...request,...req}}));

  reset();await ctx.deliverAssignment(key);
  assert.equal(appends,1);assert.equal(reads,1);assert.equal(saved.phase,'confirmed');assert(events.includes('budget-assignment-saved'));
  await ctx.deliverAssignment(key);assert.equal(appends,1,'confirmed save is never sent twice');
  reset();fresh={...fresh,pending:[],byKey:new Map([[key,{result:'OK',request}]])};
  await ctx.deliverAssignment(key);assert.equal(saved.phase,'confirmed');assert.equal(appends,1,'already acknowledged assignment is not submitted again');
  reset();fresh={...fresh,pending:[],rows:[{...row,postedEvidence:{status:'POSTED_TEST'}}]};
  await ctx.deliverAssignment(key);assert.equal(saved.phase,'confirmed');assert.equal(appends,1,'physical ledger receipt wins over stale outbox');
  reset();fresh={...fresh,pending:[]};
  await ctx.deliverAssignment(key);assert.equal(saved.phase,'error');assert.equal(appends,1,'changed source does not dispatch');
  reset();fresh={...fresh,data:{...data,existingRows:[{...data.existingRows[0],label:'Different'}]}};
  await ctx.deliverAssignment(key);assert.equal(saved.phase,'error');assert.equal(appends,1,'changed target does not dispatch');
  reset();saved.request.date='2027-01-01';await ctx.deliverAssignment(key);assert.equal(saved.phase,'error');assert.equal(appends,1,'no new year command via old route');
  reset();reply='Błąd: kategoria';await ctx.deliverAssignment(key);assert.equal(saved.phase,'error');assert.equal(appends,2);assert(!events.includes('budget-assignment-saved'));
  console.log('PASS narrow 2026 owner write, exact request, unchanged source and target, rejected write and duplicate prevention.');
})().catch(err=>{console.error(err);process.exitCode=1});
