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
}
retry().then(()=>{reconcile();console.log('PASS: busy retry, same operation, lost acknowledgement, terminal failure and matching later receipts.');}).catch(e=>{console.error(e);process.exitCode=1;});
