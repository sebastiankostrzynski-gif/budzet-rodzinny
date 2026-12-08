const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');

const source = fs.readFileSync('private-budget.js', 'utf8');
function section(start, end) {
  const pos = source.indexOf(start);
  assert(pos >= 0 && source.indexOf(end, pos) > pos);
  return source.slice(pos, source.indexOf(end, pos));
}

const day = '2025-03-08', month = day.slice(0,7);
const mailId = 'c0dec0dec0dec0de', bankId = day+'/7/8';
const bank = 'bank-n26|'+bankId, mail = 'external-mail|'+mailId;
const row = {key:bank,date:day,description:'Zakup testowy',accountLabel:'R2',currency:'PLN',amountCents:8750};
const positions = ['Transport','Dom'].map((sheet,i)=>({
  key:'test-target|'+(41+i)+'|7|'+month, sheet, month, label:'- Pozycja '+i
}));
const parts = positions.map((t,i)=>({mode:'EXISTING_ROW',sheetName:t.sheet,targetManualKey:t.key,amountCents:i?6325:2425}));
const request = {key:bank,parts};
const ledger = 'Automat konta R2 DEV', details = 'Podziały wydatków R2';
const headers = [['Id transakcji','Data','Opis','Status','Kwota PLN','Komórki','Źródło'],
  ['ID operacji','Data','Pozycja budżetu','Klucz pozycji','Kwota PLN']];

function fixture() {
  const sourceData = {rows:[row],existingRows:positions,expenseSheets:positions.map(t=>t.sheet)};
  const sources = {movements:[[mailId,day,'DBIT',8750,bankId]],bookings:[]};
  const cells = new Map([[42,{userEnteredValue:{numberValue:12},effectiveValue:{numberValue:12},formattedValue:'12'}]]);
  const jobs = new Map(), cmds = new Map(), legs = [], locks = new Set();
  const env = {
    crypto:webcrypto,TextEncoder,Event,window:{dispatchEvent(){}},navigator:{onLine:true},lastEditorData:null,
    storedAssignment:k=>jobs.get(k),localStorage:{removeItem:k=>jobs.delete(k)},assignmentPrefix:'',
    recordAssignment:j=>jobs.set(j.request.key,structuredClone(j)),runAssignment(){},isCardExpense(){return false;},
    portfolioRequest:async path=>{assert(path.startsWith('/values/'));return {values:legs};},
    async readPhoneQueue(){
      const data=structuredClone(sourceData);
      const current={...sources};
      if(sources.notices){
        current.movements=ctx.classifiedMailDebits(sources.movements,sources.notices,sources.classifications||[]);
        ctx.mergeExternalMailDebits(data,current,cmds);
      }
      ctx.mergeR2SplitReceipts(data,current);
      return {data,rows:data.rows,pending:data.rows.filter(r=>!r.bridgeArchived&&!r.postedEvidence&&!r.decision),sources:structuredClone(current),byKey:cmds};
    },
    async creditCells(ranges){
      if(ranges.includes("'"+ledger+"'!A1:G1"))return [ledger,details].map((title,i)=>({
        properties:{title,sheetId:i+10},data:[{rowData:[{values:headers[i].map(formattedValue=>({formattedValue}))}]}]
      }));
      const i=positions.findIndex(t=>ranges[0].startsWith("'"+t.sheet+"'!"));
      assert(i>=0);
      const grid=(r,c,v)=>({startRow:r-1,startColumn:c,rowData:[{values:[v]}]});
      return [{properties:{sheetId:41+i,title:positions[i].sheet},data:[
        grid(3,3,{effectiveValue:{numberValue:Date.UTC(2025,2,1)/86400000+25569}}),
        grid(7,0,{effectiveValue:{stringValue:positions[i].label}}),
        grid(7,3,structuredClone(cells.get(41+i)))]}];
    },
    async creditReplace(range,expected,formula){
      const c=cells.get(range.sheetId);
      if((c.userEnteredValue.formulaValue || c.formattedValue)!==expected)return false;
      c.userEnteredValue={formulaValue:formula};return true;
    },
    async ikzeBatch(requests){
      const names=requests.flatMap(r=>r.addNamedRange?[r.addNamedRange.namedRange.name]:[]);
      if(names.some(n=>locks.has(n)))throw Object.assign(Error('name exists'),{status:400});
      names.forEach(n=>locks.add(n));
      for(const r of requests){
        if(r.updateCells)cells.set(r.updateCells.range.sheetId,{...r.updateCells.rows[0].values[0],effectiveValue:{numberValue:0}});
        if(r.appendCells){
          const dest=r.appendCells.sheetId===10?sources.bookings:legs;
          for(const data of r.appendCells.rows)dest.push(data.values.map(c=>Object.values(c.userEnteredValue)[0]));
        }
      }
      if(requests.some(r=>r.appendCells)&&ctx.loseReply){
        ctx.loseReply=false;throw Object.assign(Error('lost reply'),{status:503});
      }
    }
  };
  const ctx=vm.createContext(env);
  for(const [a,b] of [
    ['  function r2Day(', '  function mergeIkzeMail('],
    ['  const creditQuote', '  async function creditCells('],
    ['  function rangeLock(', '  async function ikzeBatch('],
    ['  const splitLedger=', '  async function deliverIkze('],
    ['  function assignmentGuard(', '  async function deliverAssignment(']
  ])vm.runInContext(section(a,b),ctx);
  const submit=(req=request)=>{
    const original=sourceData.rows.find(r=>r.key===req.key);
    ctx.submitAssignment('pkDecideDevV1',req,original,sourceData,{});
    return jobs.get(req.key);
  };
  return {ctx,sourceData,sources,cells,cmds,jobs,submit,legs,locks};
}

(async()=>{
  const f=fixture(), job=f.submit();
  assert.equal(job.r2Split,true);
  f.ctx.loseReply=true;
  await f.ctx.deliverR2Split(job);
  assert.equal(job.phase,'sending');
  assert.equal(f.sources.bookings.length,1);
  assert.deepEqual(f.legs.map(r=>r[4]),[24.25,63.25]);
  assert.match(f.cells.get(41).userEnteredValue.formulaValue,/^=SUMIF/);
  assert.match(f.cells.get(42).userEnteredValue.formulaValue,/^=\(12\)\+SUMIF/);
  assert.equal(f.sources.bookings[0][4],87.5);
  assert(f.locks.has('R2_ASSIGN_'+mailId));
  f.sourceData.rows.push({...row,key:mail});
  f.sourceData.rows[0]={...row,bridgeArchived:true};
  f.jobs.set(mail,{phase:'error',method:'pkDecideDevV1'});
  await f.ctx.deliverR2Split(job);
  assert.equal(job.phase,'confirmed');
  const after=await f.ctx.readPhoneQueue();
  assert.equal(after.rows.length,1);
  assert.equal(after.pending.length,0);
  assert.equal(f.jobs.has(mail),false);
  assert(after.rows[0].postedEvidence.target.includes('24,25 zł'));
  assert(after.rows[0].postedEvidence.target.includes('63,25 zł'));
  await f.ctx.deliverR2Split({...job,request:{key:mail,parts}});
  assert.equal(f.jobs.get(mail).phase,'confirmed');
  const changed=parts.map((p,i)=>({...p,amountCents:i?6324:2426}));
  const conflict={...job,request:{key:bank,parts:changed}};
  await f.ctx.deliverR2Split(conflict);
  assert.equal(conflict.phase,'error');
  assert.match(conflict.message,/inny podział/);
  await f.ctx.readPhoneQueue();
  assert.equal(f.jobs.get(bank).phase,'error');
  assert.equal(f.sources.bookings.length,1);
  assert.equal(f.legs.length,2);

  const g=fixture();
  assert.throws(()=>g.submit({key:bank,parts:[{...parts[0],amountCents:0},parts[1]]}));
  assert.throws(()=>g.submit({key:bank,parts:[{...parts[0],amountCents:10},parts[1]]}));
  assert.throws(()=>g.submit({key:bank,parts:[{...parts[0],sheetName:'Wrong'},parts[1]]}));
  g.cmds.set(mail,{result:'OK'});
  const blocked=g.submit();await g.ctx.deliverR2Split(blocked);
  assert.equal(blocked.phase,'error');
  assert.equal(g.locks.size,0);
  assert.equal(g.sources.bookings.length,0);
  g.sources.movements.push(['aa11aa11aa11aa11',day,'DBIT',8750,bankId]);
  assert.throws(()=>g.ctx.r2SplitIdentity(mail,g.sources.movements,day,8750),/Kilka alertów/);

  const h=fixture();
  const first=h.submit(), second=structuredClone(first);
  await Promise.all([h.ctx.deliverR2Split(first),h.ctx.deliverR2Split(second)]);
  assert.equal(first.phase,'confirmed');assert.equal(second.phase,'confirmed',second.message);
  assert.equal(h.legs.length,2);assert.equal(h.sources.bookings.length,1);

  const tech=fixture();
  const raw={key:bankId,source:'API',reason:'TECHNICZNA_OPERACJA_DO_SPRAWDZENIA',
    account:'R2',direction:'DBIT',currency:'PLN',amountCents:8750,date:day,merchant:'Sklep testowy'};
  const n=[mailId,'',day,'RACHUNEK','DBIT','R2',8750,'PLN','','','','','','POTWIERDZONE W API',bankId];
  const data=tech.sourceData;
  data.rows=[];data.bridge={exceptions:[raw]};
  for(const bad of [{5:'R4'},{6:8751},{13:''},{14:'other'}]){
    tech.ctx.includeExternalDebitExceptions(data,tech.sources,[Object.assign([...n],bad)],tech.cmds);
    assert.equal(data.rows.length,0);
  }
  for(const alias of [bank,mail]){
    tech.cmds.set(alias,{result:'OK'});
    tech.ctx.includeExternalDebitExceptions(data,tech.sources,[n],tech.cmds);
    assert.equal(data.rows.length,0);
    tech.cmds.clear();
  }
  tech.ctx.includeExternalDebitExceptions(data,tech.sources,[n],tech.cmds);
  tech.ctx.includeExternalDebitExceptions(data,tech.sources,[n],tech.cmds);
  assert.equal(data.rows.length,1);assert(data.rows[0].externalDebit);
  const target=positions[0];
  const quick={key:bank,date:day,amountCents:8750,sheetName:target.sheet,targetManualKey:target.key};
  tech.ctx.submitAssignment('ASSIGN_V1',quick,data.rows[0],data,null);
  const recovered=tech.jobs.get(bank);
  await tech.ctx.deliverR2Split(recovered);
  assert.equal(recovered.phase,'confirmed',recovered.message);
  assert.equal(tech.legs.length,1);assert.equal(tech.sources.bookings.length,1);
  assert.equal((await tech.ctx.readPhoneQueue()).pending.length,0);
  // Weekend payment: the mail arrives before the published list or the bank ID.
  const early=fixture();
  const notice=[mailId,'2025-03-10T05:10:00Z',Date.parse(day)/86400000+25569,'RACHUNEK','DBIT','R2',8750,'PLN','','','','Opłata za zajęcia','','OCZEKUJE NA POTWIERDZENIE API','',mailId];
  Object.assign(early.sources,{movements:[[mailId,day,'DBIT',8750]],notices:[notice],cashAlerts:[]});
  early.sourceData.rows=[];
  let view=await early.ctx.readPhoneQueue();
  assert.equal(view.pending.length,1);assert.equal(view.pending[0].key,mail);
  assert.equal(view.pending[0].description,notice[11]);
  assert.equal(view.pending[0].externalDebit,true);
  // A second independent email for the same amount is a separate payment.
  const secondId='afafafafafafafaf';
  early.sources.movements.push([secondId,day,'DBIT',8750]);
  early.sources.notices.push(Object.assign([...notice],{0:secondId,15:secondId}));
  assert.equal((await early.ctx.readPhoneQueue()).pending.length,2);
  early.sources.notices.pop();early.sources.movements.pop();
  early.sources.cashAlerts=[[mailId,day,8750,'R2']];
  assert.equal((await early.ctx.readPhoneQueue()).rows.length,0);
  early.sources.cashAlerts=[];
  // Unlinked bank candidate: never offer it as a second payable item.
  early.sourceData.rows=[{...row,date:'2025-03-10'}];
  view=await early.ctx.readPhoneQueue();
  assert.equal(view.rows.find(r=>r.key===bank).bridgeBlocked,'R2_LINK_REVIEW');
  const firstView=view.rows.find(r=>r.key===mail);
  early.ctx.submitAssignment('ASSIGN_V1',{...quick,key:mail},firstView,view.data,null);
  const earlyJob=early.jobs.get(mail);
  await early.ctx.deliverR2Split(earlyJob);
  assert.equal(earlyJob.phase,'confirmed',earlyJob.message);
  assert.equal(early.sources.bookings.length,1);
  // The notice may hold the definitive link before the movement register does.
  notice[13]='POTWIERDZONE W API';notice[14]=bankId;
  for(let i=0;i<2;i++){
    view=await early.ctx.readPhoneQueue();
    assert.equal(view.rows.length,1);assert.equal(view.rows[0].key,mail);
    assert.equal(view.pending.length,0);assert.equal(early.legs.length,1);
  }
  // With the API already present, preserve a pending assignment under its alias.
  early.sources.bookings=[];early.cmds.set(bank,{request:{key:bank},result:'OK'});
  view=await early.ctx.readPhoneQueue();
  assert.equal(view.rows.length,1);assert.equal(view.rows[0].key,bank);
  // Without a prior decision it still collapses both sources to one mail key.
  early.cmds.clear();early.sourceData.rows.push({...row,key:mail,date:day});
  view=await early.ctx.readPhoneQueue();
  assert.equal(view.rows.length,1);assert.equal(view.rows[0].key,mail);
  assert(!view.rows[0].externalDebit,'keep the published editor for original rows');
  assert(view.rows[0].mailDebit,'ordinary saves use the payment identity lock');
  // The native external-recipient decision can precede the derived movement register.
  const classified=fixture();
  classified.sourceData.rows=[];
  const freshNotice=[...notice];freshNotice[13]='OCZEKUJE NA POTWIERDZENIE API';freshNotice[14]='';freshNotice[15]='';
  const decision=[mailId,day,'DBIT',8750,'R2','PLN','EXTERNAL'];
  Object.assign(classified.sources,{movements:[],notices:[freshNotice],cashAlerts:[],classifications:[]});
  const freshView=()=>classified.ctx.readPhoneQueue();
  assert.equal((await freshView()).pending.length,0);
  for(const bad of [{6:'INTERNAL'},{2:'CRDT'},{3:8749},{4:'R4'},{5:'EUR'}]){
    classified.sources.classifications=[Object.assign([...decision],bad)];
    assert.equal((await freshView()).pending.length,0);
  }
  classified.sources.classifications=[decision,decision];
  assert.equal((await freshView()).pending.length,0);
  classified.sources.classifications=[];
  freshNotice[15]=mailId;
  assert.equal((await freshView()).pending.length,1);
  freshNotice[15]='';
  classified.sources.classifications=[decision];
  view=await freshView();
  assert.equal(view.pending.length,1);assert.equal(view.pending[0].key,mail);
  classified.ctx.submitAssignment('ASSIGN_V1',{...quick,key:mail},view.pending[0],view.data,null);
  const pendingJob=classified.jobs.get(mail);
  await classified.ctx.deliverR2Split(pendingJob);
  assert.equal(pendingJob.phase,'confirmed',pendingJob.message);
  freshNotice[13]='POTWIERDZONE W API';freshNotice[14]=bankId;
  classified.sourceData.rows=[row];
  for(const hasMovement of [false,true]){
    if(hasMovement)classified.sources.movements.push([mailId,day,'DBIT',8750,bankId]);
    view=await freshView();
    assert.equal(view.pending.length,0);assert.equal(view.rows.length,1);
    assert.equal(view.rows[0].key,mail);
    await classified.ctx.deliverR2Split({...pendingJob,request:{...pendingJob.request,key:bank}});
    assert.equal(classified.sources.bookings.length,1);assert.equal(classified.legs.length,1);
  }
  const posted=fixture();
  posted.sourceData.rows=[];
  posted.sources.bookings=[[mail,day,'Ubezpieczenie testowe','POSTED_TEST_R2',87.5,'Transport!D7','R2_RECURRING_MAIL_V1']];
  const history=await posted.ctx.readPhoneQueue();
  assert.equal(history.pending.length,0);assert(history.rows[0].postedEvidence.caption.includes(positions[0].label));

  const form=fs.readFileSync('expense-editor.html','utf8');
  assert(form.includes("backgroundSave('pkDecideDevV1',request,parts)"));
  assert(source.includes('if(job.r2Split){await deliverR2Split(job);return;}'));
  console.log('R2 split: validated, posted once, recovered after lost reply, reconciled aliases and concurrent saves.');
})().catch(err=>{console.error(err);process.exitCode=1;});
