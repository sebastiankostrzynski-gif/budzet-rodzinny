const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('private-budget.js', 'utf8');
const section = (start,end) => source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const key='alerty24-queue|0123456789abcdef';
const request={key,operationId:'same-operation',expected:{row:[key,4560,'PLN','2026-12-05','R1',null,false]}};
const failed={id:'first',method:'ebQueueReviseDev',request,phase:'error'};
let job,now=10000,appends=0,reply,loseReply=false;
const context=vm.createContext({
  window:{budgetViewerRole:'owner',dispatchEvent(){}},navigator:{onLine:true},Event,
  storedAssignment:()=>structuredClone(job),recordAssignment:j=>{job=structuredClone(j);},
  Date:{now:()=>now},crypto:require('node:crypto').webcrypto,formSheet:s=>s,lastEditorData:null,
  queueSheets:async(range,options)=>{
    if(options){appends++;const [id,,json]=JSON.parse(options.body).values[0];
      assert.equal(id,job.id);assert.equal(JSON.parse(json)[0].operationId,request.operationId);
      if(loseReply)throw Error('Network request lost');return {updates:{updatedRange:'Form!A11:C11'}};}
    if(range==='A:A')return {values:Array.from({length:11},(_,i)=>i===10?[job.id]:[])};
    return {values:[[job.id,'','',''+reply.status,'',reply.message]]};
  }
});
vm.runInContext(section('  async function deliverAssignment(', '  function runAssignment('),context);
vm.runInContext(section('  function confirmCardAssignments(', '  // Freeze the pre-click balance'),context);
async function retry(){
  job={...failed,row:10,phase:'waiting'};
  reply={status:'ERROR',message:'Kolejka jest zajęta. Spróbuj ponownie.'};
  await context.deliverAssignment(key);
  assert.equal(job.phase,'ready');assert.notEqual(job.id,failed.id);
  const retryId=job.id;
  await context.deliverAssignment(key);assert.equal(appends,0);
  now=job.retryAt;loseReply=true;
  await context.deliverAssignment(key);assert.equal(job.phase,'sending');assert.equal(appends,1);
  loseReply=false;reply={status:'OK'};
  await context.deliverAssignment(key);assert.equal(job.phase,'confirmed');assert.equal(job.id,retryId);
  await context.deliverAssignment(key);assert.equal(appends,1);
  job={...failed,row:10,phase:'waiting'};reply={status:'ERROR',message:'Niepoprawna kategoria.'};
  await context.deliverAssignment(key);assert.equal(job.phase,'error');
  await context.deliverAssignment(key);assert.equal(appends,1);
}
function reconcile(){
  const rejected=[failed.id,failed.method,'','ERROR'];
  const ok=r=>['second','ebQueueReviseDev',JSON.stringify([r]),'OK'];
  const check=(before,receipts,expected)=>{
    job=structuredClone(before);context.confirmCardAssignments([before],receipts);assert.equal(job.phase,expected);
  };
  check(failed,[ok(request),rejected],'error');
  check(failed,[rejected,ok({...request,key:'other'})],'error');
  check(failed,[rejected,ok(request)],'confirmed');
  const sheetName='T12 Ubrania i prezenty',t12Section='CLOTHES';
  const lines=[{person:'Olek',description:'Bluzka',amountCents:3000},{person:'Julka',description:'Sweter',amountCents:1560}];
  const split={...failed,method:'pkDecideDevV1',request:{key,parts:lines.map(line=>({...line,sheetName,t12Section,mode:'NEW_ROW'}))}};
  const native={...request,action:'NEW_ROW',sheetName,t12Section,splits:lines};
  check(split,[rejected,ok(native)],'confirmed');
  for(const field of [{person:'Ewa'},{amountCents:1500},{description:'Sukienka'}]){
    check(split,[rejected,ok(native),ok({...native,splits:[lines[0],{...lines[1],...field}]})],'error');
  }
  const mixed={...split,request:{key,parts:[
    {mode:'EXISTING_ROW',targetManualKey:'existing-item',sheetName:'T9',amountCents:3000},
    {mode:'NEW_ROW',sheetName:'T12',description:'Gift',t12Section:'CHRISTMAS',amountCents:1560}
  ]}};
  const splitReceipt=parts=>['another-delivery','pkDecideDevV1',JSON.stringify([{key,revision:'new',parts}]),'OK'];
  check(mixed,[rejected,splitReceipt(mixed.request.parts)],'confirmed');
  check(mixed,[rejected,splitReceipt([{...mixed.request.parts[0],targetManualKey:'another-item'},mixed.request.parts[1]])],'error');
}
async function retrySplit(){
  const guard=JSON.stringify([[key,4600,'2026-12-05','PLN','R1',0,null,false,false,false,false],[]]);
  const parts=[{mode:'EXISTING_ROW',amountCents:3000},{mode:'NEW_ROW',amountCents:1600}];
  const original={id:'split',row:10,method:'pkDecideDevV1',guard,phase:'waiting',request:{key,revision:'old',parts}};
  let liveGuard=guard,visible=true,writes=0;
  context.phoneQueue=async()=>({data:{revision:'latest'},pending:visible?[{key}]:[]});
  context.assignmentGuard=()=>liveGuard;
  context.stopReservedAssignment=async()=>null;
  context.queueSheets=async(range,options)=>{
    if(options){
      writes++;const payload=JSON.parse(JSON.parse(options.body).values[0][2])[0];
      assert.equal(payload.revision,'latest');assert.deepEqual(payload.parts,parts);
      return {updates:{updatedRange:'Form!A12:C12'}};
    }
    return {values:[[job.id,'','',job.row===10?'ERROR':'OK','',reply.message]]};
  };
  for(const message of ['Kolejka jest zajęta. Spróbuj ponownie.','Lista zmieniła się. Odśwież ją.']){
    job=structuredClone(original);reply={message};const before=writes;
    await context.deliverAssignment(key);assert.equal(job.phase,'ready');
    await context.deliverAssignment(key);assert.equal(writes,before);
    now=job.retryAt;await context.deliverAssignment(key);assert.equal(job.phase,'confirmed');
    await context.deliverAssignment(key);assert.equal(writes,before+1);
  }
  for(const changed of ['target','posted']){
    job=structuredClone(original);reply={message:'Kolejka jest zajęta.'};
    await context.deliverAssignment(key);now=job.retryAt;
    liveGuard=changed==='target'?'different':guard;visible=changed!=='posted';
    await context.deliverAssignment(key);assert.equal(job.phase,'error');assert.equal(writes,2);
  }
}
async function durableSplit(){
  const row={key,description:'Test',date:'2026-12-05',amountCents:300,currency:'PLN',accountLabel:'R1'};
  const target={key:'target',sheet:'T9 Dzieci',month:'2026-12',label:'Test',sectionName:'Section'};
  const data={rows:[row],existingRows:[target]};
  const parts=[{mode:'EXISTING_ROW',sheetName:target.sheet,targetManualKey:target.key,amountCents:100},
    {mode:'NEW_ROW',sheetName:target.sheet,description:'Test 2',amountCents:200}];
  context.runAssignment=()=>{};context.isCardExpense=()=>true;
  vm.runInContext(section('  function assignmentGuard(', '  async function deliverAssignment('),context);
  job=null;context.submitAssignment('pkDecideDevV1',{key,revision:'old',parts},row,data);
  const op=job.id,guard=JSON.parse(job.guard);
  assert.equal(job.request.operationId,op);assert.deepEqual(job.request.splitGuard,guard);
  let delivered=0,status='RETRY_LOCK';
  context.queueSheets=async(range,options)=>{
    if(options){
      delivered++;const [id,,json]=JSON.parse(options.body).values[0];
      assert.equal(id,op);assert.equal(JSON.parse(json)[0].operationId,op);
      if(delivered===1)throw Error('Request interrupted before reaching server');
      return {updates:{updatedRange:'Form!A12:C12'}};
    }
    if(range==='A:A')return {values:[['ID']]};
    return {values:[[op,'','',status]]};
  };
  await context.deliverAssignment(key);assert.equal(job.phase,'sending');
  now+=120001;await context.deliverAssignment(key);assert.equal(job.phase,'ready');
  await context.deliverAssignment(key);assert.equal(job.phase,'serverWaiting');
  await context.deliverAssignment(key);assert.equal(job.phase,'serverWaiting');assert.equal(delivered,2);
  status='OK';await context.deliverAssignment(key);assert.equal(job.phase,'confirmed');assert.equal(delivered,2);
}
retry().then(retrySplit).then(durableSplit).then(()=>{reconcile();console.log('PASS: durable server retries, reconnect, changed targets, lost acknowledgement and matching split receipts.');}).catch(e=>{console.error(e);process.exitCode=1;});
