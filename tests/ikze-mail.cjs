const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('private-budget.js','utf8');
const env = vm.createContext({console,Date,JSON,Number,Math,Set,Map,TypeError,
  navigator:{onLine:true},Event,window:{dispatchEvent(){}},recordAssignment(){},lastEditorData:null});
function load(from,to) {
  vm.runInContext(source.slice(source.indexOf(from),source.indexOf(to,source.indexOf(from))),env);
}
vm.runInContext(fs.readFileSync('budget-picker.js','utf8'),env);
load('  function r2Day(','  async function postedR2Payments(');
load('  function sameIkzePosting(','  function refundChoice(');
load('  function assignmentCommands(','  async function readPhoneQueue(');
const mkTarget=(row,owner)=>({key:'test-target|101|'+row+'|2026-11',sheet:'T4 Finansowe',month:'2026-11',label:'Emerytura – IKZE '+owner});
const targets=[mkTarget(50,'Seba'),mkTarget(51,'Ewa')];
const historyId='aaaaaaaaaaaaaaaa', id='bbbbbbbbbbbbbbbb', second='cccccccccccccccc';
const key='external-mail|'+id, bank='bank-n26|bank/2', day='2026-11-30';
const notice=(mail,title,description='Fundusz IKZE')=>[mail,'',day,'RACHUNEK','DBIT','R2',150000,'PLN','counterparty','bank account',title,description,0,'OCZEKUJE NA POTWIERDZENIE API'];
const past=notice(historyId,'previous','Fundusz');
const real=notice(id,'next'), independent=notice(second,'next');
const booking=(key,target)=>[key,day,'Fundusz','POSTED_TEST_R2',1500,target,'ACCOUNT_EMAIL'];
const historical=booking('external-mail|'+historyId,'T4 Finansowe!L50');
const movements=[[id,day,'DBIT',150000,'bank/2','mail','api']];
function queue(n,m=[],b=[],rows=[],cmds=[]){
  const data={existingRows:targets,rows:structuredClone(rows)}, commands=env.assignmentCommands(cmds).byKey;
  env.mergeIkzeMail(data,[past,...n],m,[historical,...b],commands);
  return {data,rows:data.rows,pending:data.rows.filter(r=>!r.postedEvidence && !r.bridgeBlocked && !r.decision && !commands.has(r.key)),commands};
}
assert.equal(queue([real]).pending[0].key,key);
assert.equal(queue([real,independent]).pending.length,2);
assert.equal(queue([notice(id,'previous','Przelew')]).pending.length,1);
assert.equal(queue([notice(id,'other','Przelew')]).pending.length,1);
const unknown=notice(id,'other','Przelew');unknown[9]='different account';
assert.equal(queue([unknown]).pending.length,0);
assert.equal(queue([[...real.slice(0,4),'CRDT',...real.slice(5)]]).pending.length,0);
assert.equal(queue([real],movements,[],[{key:bank,date:day,amountCents:150000,accountLabel:'R2',currency:'PLN'}]).pending[0].key,key);
assert.equal(queue([real],movements,[booking(bank,'T4 Finansowe!L51')]).pending.length,0);
assert.equal(queue([real],movements,[booking(key,'T4 Finansowe!L51'),booking(bank,'T4 Finansowe!L51')]).rows.at(-1).bridgeBlocked,'IKZE_REVIEW');
assert.equal(queue([real],[[id,day,'DBIT',150001]]).rows.at(-1).bridgeBlocked,'IKZE_REVIEW');
const ledger=[], req={key,date:day,amountCents:150000,sheetName:targets[1].sheet,targetManualKey:targets[1].key};
const active=['ASSIGN_V1','receipt',JSON.stringify({...req,key:bank}),''];
assert.equal(queue([real],movements,[],[],[active]).pending.length,0);
assert.equal(queue([real],movements,[],[],[active]).rows.at(-1).key,bank);
const prepare=env.prepareIkzeMonth;
(async()=>{
  let cell, monthlyLock=false, race=false;
  env.ikzeTargetState=async()=>({address:'T4 Finansowe!L51',source:'ACCOUNT_EMAIL_IKZE_2026_11',bookId:2,
    value:cell,formula:cell?.userEnteredValue?.formulaValue||'',range:{},seed:'monthly',term:'SUMIFS(test)'});
  env.cellRange=()=>({});
  env.ikzeBatch=async requests=>{
    const seed=requests[0].addNamedRange.namedRange.name==='monthly';
    if(seed){
      assert(!monthlyLock);monthlyLock=true;
      cell={userEnteredValue:requests[1].updateCells.rows[0].values[0].userEnteredValue,effectiveValue:{numberValue:0}};
      return;
    }
    assert.equal(requests[0].addNamedRange.namedRange.name,'R2_ASSIGN_'+id);
    assert(!ledger.length);
    ledger.push(requests[1].appendCells.rows[0].values.map(v=>v.userEnteredValue.stringValue??v.userEnteredValue.numberValue));
    if(race)throw new TypeError('reply lost');
  };
  env.recordAssignment=()=>{};
  env.readPhoneQueue=async()=>queue([real],[],ledger);
  const job={phase:'ready',request:req};
  race=true;await env.deliverIkze(job);assert.equal(job.phase,'sending');
  await env.deliverIkze(job);assert.equal(job.phase,'confirmed');assert.equal(ledger.length,1);
  assert.equal(ledger[0][5],'T4 Finansowe!L51');assert.equal(ledger[0][4],1500);
  assert.equal(cell.userEnteredValue.formulaValue,'=(0)+SUMIFS(test)');
  await prepare(targets[1],day);assert.equal(cell.userEnteredValue.formulaValue,'=(0)+SUMIFS(test)');
  const reroute={phase:'ready',request:{...req,targetManualKey:targets[0].key}};
  await env.deliverIkze(reroute);assert.equal(reroute.phase,'error');assert.equal(ledger.length,1);
  if(process.argv[2]){
    const f=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
    const cmds=env.assignmentCommands(f.c).byKey;
    env.mergeIkzeMail(f.data,f.n,f.m,f.b,cmds);
    const entries=f.data.rows.filter(r=>r.ikzeMail);
    assert.equal(entries.length,2);
    assert(entries.every(r=>r.amountCents===150000 && r.postedEvidence && !r.bridgeBlocked));
    assert.deepEqual(new Set(entries.map(r=>r.postedEvidence.target)),new Set(['T4 Finansowe!L50','T4 Finansowe!L51']));
  }
  console.log('PASS: IKZE email before API, independent transfers, later bank alias, conflict, savings target, replay and lost receipt.');
})().catch(err=>{console.error(err);process.exitCode=1;});
