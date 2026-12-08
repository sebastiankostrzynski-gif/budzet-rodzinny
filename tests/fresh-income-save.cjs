const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const crypto=require('node:crypto');
const src=fs.readFileSync(path.join(__dirname,'..','private-budget.js'),'utf8');
const part=(start,end)=>src.slice(src.indexOf(start),src.indexOf(end,src.indexOf(start)));
const sheet='T2 Bonusy i inne wpływy',book='Księgowania wpływów TEST V4',date='2026-12-08';
const labels=['','WYKONANIE','Pozycja','III. SPRZEDAŻ','- Sprzedaż A','- Sprzedaż B','RAZEM:','BUDŻET','- Sprzedaż A'];
const heads=['ID wpływu','Pozycja','Opis','Grosze','Data','Komórka'];
const name=sheet+' → '+labels[4],second=sheet+' → '+labels[5];
const value=x=>typeof x==='number'?{numberValue:x}:{stringValue:x};
const cell=x=>({userEnteredValue:value(x),effectiveValue:value(x),formattedValue:String(x)});
const marker=key=>'PAY_'+crypto.createHash('sha256').update(key).digest('base64').replace(/\+/g,'-').replace(/\//g,'_');
const move=(id,cents,bank='')=>[id,date,'CRDT',cents,bank,marker('external-mail|'+id),bank?marker(bank):''];
const notice=m=>[m[0],'',date,'RACHUNEK','CRDT','R2',m[3],'PLN',null,null,null,'Wpływ testowy',null,null,null,m[0]];
function fixture(movements,base){
  const receipts=[],targets=new Map(),commands=new Map(),locks=new Set();
  const notices=movements.map(notice), rows=movements.map(m=>({key:'external-mail|'+m[0],freshMailIncome:true,
    account:'R2',currency:'PLN',date,amountCents:m[3],incomeAliases:[m[4]].filter(Boolean)}));
  let dropReply=false,extraRead,serial=0;
  if(base!==undefined)targets.set(4,base);
  const heading=[...labels];
  const render=v=>v===undefined?undefined: typeof v==='string'&&v.startsWith('=')?
    {userEnteredValue:{formulaValue:v},effectiveValue:{numberValue:0},formattedValue:'0'}:cell(v);
  const read=()=>({data:{income:{categories:[name,second],rows}},incomeCommands:commands,sources:{notices,movements}});
  const ctx=vm.createContext({Set,Map,Date,Number,String,Array,JSON,Error,TextEncoder,Uint8Array,btoa,crypto:crypto.webcrypto,
    incomeReceiptActive:c=>!!c&&!/^Błąd/i.test(c.result||''),readPhoneQueue:async()=>{extraRead?.(++serial);return read();},creditQuote:n=>"'"+n+"'",
    creditCells:async()=>{
      const months=heading.map((_,i)=>({values:[i===2?cell(46357):render(targets.get(i))]}));
      return [{properties:{title:sheet,sheetId:10},data:[{rowData:heading.map(x=>({values:[cell(x)]}))},{startColumn:12,rowData:months}]},
        {properties:{title:book,sheetId:11},data:[{rowData:[heads,...receipts].map(r=>({values:r.map(cell)}))}]}];
    },
    creditReplace:async(range,old,next)=>{const i=range.startRowIndex;if(String(targets.get(i))!==old)return false;targets.set(i,next);return true;},
    ikzeBatch:async reqs=>{
      const names=reqs.flatMap(r=>r.addNamedRange?[r.addNamedRange.namedRange.name]:[]);
      if(names.some(n=>locks.has(n)))throw Object.assign(Error('Lock conflict'),{status:400});
      names.forEach(n=>locks.add(n));
      for(const r of reqs){
        if(r.updateCells)targets.set(r.updateCells.range.startRowIndex,r.updateCells.rows[0].values[0].userEnteredValue.formulaValue);
        if(r.appendCells){receipts.push(r.appendCells.rows[0].values.map(c=>c.userEnteredValue.stringValue??c.userEnteredValue.numberValue));if(dropReply){dropReply=false;throw TypeError('reply lost');}}
      }
    }
  });
  for(const [s,e] of [['  function r2Day(','  function ikzeAddress('],['  const cellRange =','  async function creditCells('],
    ['  function rangeLock(','  async function ikzeBatch('],['  function splitAppend(','  function splitCanPost('],
    ['  const r2IncomeSheet=','  function assignmentCommands(']])vm.runInContext(part(s,e),ctx);
  const req=i=>({key:rows[i].key,account:'R2',date,amountCents:movements[i][3],sheetName:name,description:'Sprzedaż przedmiotu'});
  return {ctx,rows,receipts,targets,commands,heading,notices,req,loseReply(){dropReply=true;},beforeRead(cb){extraRead=cb;}};
}
(async()=>{
  const id='1122334455667788',id2='1122334455667799',bank='fixture|2026-12-08/123/2';
  const f=fixture([move(id,2300,bank),move(id2,1175)],'=7+3');
  f.loseReply();
  await Promise.all([f.ctx.saveFreshMailIncome(f.req(0)),f.ctx.saveFreshMailIncome(f.req(0))]);
  assert.equal(f.receipts.length,1);assert.equal(f.receipts[0][5],sheet+'!M5');assert.equal(f.receipts[0][3],2300);
  assert(f.targets.get(4).startsWith('=(7+3)+SUMIFS('));assert(f.targets.get(4).includes(marker(f.req(0).key)));
  assert(f.targets.get(4).includes(marker(bank)));
  await f.ctx.saveFreshMailIncome(f.req(0));assert.equal(f.receipts.length,1);
  await assert.rejects(f.ctx.saveFreshMailIncome({...f.req(0),sheetName:second}),/inne przypisanie/);
  await f.ctx.saveFreshMailIncome(f.req(1));assert.equal(f.receipts.length,2);
  assert(f.targets.get(4).includes(marker(f.req(0).key)) && f.targets.get(4).includes(marker(f.req(1).key)));
  const blank=fixture([move(id,2300)]);await blank.ctx.saveFreshMailIncome(blank.req(0));
  assert.equal(blank.receipts.length,1);assert(blank.targets.get(4).startsWith('=(0)+SUMIFS('));assert(!blank.targets.has(8));
  for(const result of ['', 'OK']){
    const active=fixture([move(id,2300,bank)]);active.commands.set(bank,{result});
    await assert.rejects(active.ctx.saveFreshMailIncome(active.req(0)),/czeka na zapis/);assert.equal(active.receipts.length,0);assert.equal(active.targets.size,0);
  }
  const stale=fixture([move(id,2300,bank)]);stale.commands.set(stale.req(0).key,{result:'Błąd: Nieaktualny wpływ.'});
  await stale.ctx.saveFreshMailIncome(stale.req(0));assert.equal(stale.receipts.length,1);
  const late=fixture([move(id,2300,bank)]);
  late.beforeRead(i=>{if(i===2)late.commands.set(bank,{result:''});});
  await assert.rejects(late.ctx.saveFreshMailIncome(late.req(0)),/czeka na zapis/);assert.equal(late.receipts.length,0);
  const conflicting=fixture([move(id,2300,bank)]);
  conflicting.receipts.push([bank,name,'Inna sprzedaż',2300,date,sheet+'!M5']);
  await assert.rejects(conflicting.ctx.saveFreshMailIncome(conflicting.req(0)),/inne przypisanie/);
  const prior=fixture([move(id,2300,bank)],'=2300/100+N("'+marker(bank)+'")');
  prior.receipts.push([bank,name,'Sprzedaż przedmiotu',2300,date,sheet+'!M5']);
  await prior.ctx.saveFreshMailIncome(prior.req(0));assert.equal(prior.receipts.length,1);
  const ambiguous=fixture([move(id,2300)]);ambiguous.heading[5]=labels[4];
  await assert.rejects(ambiguous.ctx.saveFreshMailIncome(ambiguous.req(0)),/jednoznacznie/);assert.equal(ambiguous.receipts.length,0);
  const proofOnly=fixture([move(id,2300)]);proofOnly.notices[0][13]='POTWIERDZONE W API';proofOnly.notices[0][14]=bank;
  proofOnly.rows[0].incomeAliases=[proofOnly.req(0).key,bank,'bank-n26|'+bank];
  await proofOnly.ctx.saveFreshMailIncome(proofOnly.req(0));
  assert(proofOnly.targets.get(4).includes(marker(bank)));assert.equal(proofOnly.receipts.length,1);
  const badMarker=fixture([move(id,2300,bank)]);badMarker.notices[0][14]='different-reference';badMarker.notices[0][13]='POTWIERDZONE W API';
  await assert.rejects(badMarker.ctx.saveFreshMailIncome(badMarker.req(0)),/powiązanie/);
  const cleared=fixture([move(id,2300)]);cleared.rows[0].tradeTransfer=true;
  await assert.rejects(cleared.ctx.saveFreshMailIncome(cleared.req(0)),/zmieniły się/);
  const bad=fixture([move(id,2300)]);bad.notices[0][4]='DBIT';
  await assert.rejects(bad.ctx.saveFreshMailIncome(bad.req(0)),/potwierdzenia/);
  const unresolved=fixture([move(id,2300)]);unresolved.rows[0].incomeLinkPending=true;
  await assert.rejects(unresolved.ctx.saveFreshMailIncome(unresolved.req(0)),/zmieniły się/);
  const own=fixture([move(id,2300)]);own.notices[0][15]=null;
  await assert.rejects(own.ctx.saveFreshMailIncome(own.req(0)),/potwierdzenia/);
  assert(!bad.ctx.ordinaryR2Income(sheet+' → - zwrot obligacji (nominał)'));assert(!bad.ctx.ordinaryR2Income('T1 Wynagrodzenia → Ewa'));
  console.log('OK: fresh R2 income committed once, canonical receipt verified, aliases, retry, formulas, ordinary category and pending native operations.');
})().catch(e=>{console.error(e);process.exitCode=1;});
