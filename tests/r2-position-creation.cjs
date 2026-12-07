const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {webcrypto} = require('node:crypto');

const code = fs.readFileSync('private-budget.js','utf8');
const helpers = code.slice(code.indexOf('  function positionName('),code.indexOf('  let expenseCatalog,'));
const sheet = 'T6 Transport', month = '2025-03', name = '- Auto A', other = '- Auto B';
const monthStart = Date.UTC(2025,2,1)/86400000+25569;
const row = {key:'external-mail|0011223344556677',date:'2025-03-11',amountCents:8750,mailDebit:true,externalDebit:true};

function fixture() {
  const labels = {4:name+':',5:'* Serwis',6:'*',7:other+':',8:'* Kabel',9:'*',10:'RAZEM'};
  const amounts = {3:monthStart,4:'=SUM(D5:D6)',7:'=SUM(D8:D9)'};
  const picker = {group:'Serwis i utrzymanie auta'};
  const native = [{key:'test-target|33|5|'+month,sheet,month,label:'* Serwis',sectionName:name,picker},
    {key:'test-target|33|7|'+month,sheet,month,label:'* Kabel',sectionName:other,picker}];
  const column = values => Array.from({length:10},(_,i)=>[values[i+1]]);
  const base = () => ({revision:'live',expenseSheets:[sheet],sections:[{sheet,name},{sheet,name:other}],existingRows:structuredClone(native)});
  const counts = {reads:0,writes:0,claimed:0}, locks = new Map(), controls={};
  const ctx = vm.createContext({
    URLSearchParams,Date,TextEncoder,crypto:webcrypto,r2Day:v=>v===monthStart?month+'-01':'',creditQuote:t=>"'"+t+"'",
    cellRange:(gid,r)=>({sheetId:gid,startRowIndex:r-1,endRowIndex:r,startColumnIndex:0,endColumnIndex:1}),
    rangeLock:(n,range)=>({addNamedRange:{namedRange:{name:n,range}}}),
    async portfolioRequest(path) {
      counts.reads++;
      assert.equal(new URLSearchParams(path.slice(path.indexOf('?')+1)).getAll('ranges').length,2);
      return {valueRanges:[{values:column(labels)},{values:column(amounts)}]};
    },
    async readPhoneQueue(scope) {
      const data=base();await ctx.readPhysicalPositions(data,scope,true);
      return {data,pending:controls.settled?[]:[row]};
    },
    async creditCells(ranges) {
      return [{properties:{title:sheet,sheetId:33},data:ranges.map(range=>{
        const n=Number(range.match(/!A(\d+):/)[1]);
        const values=[{userEnteredValue:{stringValue:labels[n]}}];
        if(controls.used)values.push({userEnteredValue:{numberValue:12},effectiveValue:{numberValue:12}});
        return {startRow:n-1,rowData:[{values}]};
      })}];
    },
    async ikzeBatch(requests) {
      if(requests[0].deleteNamedRange){
        const id=requests[0].deleteNamedRange.namedRangeId;
        for(const [key,value] of locks)if(value===id)locks.delete(key);
        return {};
      }
      counts.writes++;
      assert.deepEqual(Array.from(requests,r=>Object.keys(r)[0]),['addNamedRange','findReplace'],'position creation must not write any amount');
      const lock=requests[0].addNamedRange.namedRange;
      if(locks.has(lock.name))throw Object.assign(Error('duplicate'),{status:400});
      locks.set(lock.name,lock.namedRangeId);
      const op=requests[1].findReplace, n=op.range.startRowIndex+1;
      assert.equal(n,6,'never take a reserve from the adjacent vehicle');
      if(controls.contend){labels[n]='* Równoległa pozycja';controls.contend=false;}
      if(labels[n]===op.find){labels[n]=op.replacement;counts.claimed++;}
      if(controls.lost){controls.lost=false;throw Object.assign(Error('lost'),{status:503});}
      return {};
    }
  });
  vm.runInContext(helpers,ctx);
  const choose=(text='Zakup opon',sectionName=name)=>ctx.chooseR2Position(row,{sheet,sectionName},text);
  return {ctx,choose,labels,amounts,counts,locks,controls,base};
}

(async()=>{
  const f=fixture(), first=f.base();await f.ctx.readPhysicalPositions(first);
  assert(first.existingRows.some(t=>t.key==='test-target|33|8|'+month && t.label==='* Kabel'));
  assert(!first.existingRows.some(t=>t.key==='test-target|33|7|'+month));
  await f.ctx.readPhysicalPositions(f.base());assert.equal(f.counts.reads,1,'reuse transport ranges during badge polling');
  const duplicate=await f.choose('SERWIS');assert.equal(duplicate.target.label,'* Serwis');assert.equal(f.counts.writes,0);
  await assert.rejects(f.choose('Opony','nieznana sekcja'),/potwierdzić sekcji/);
  await assert.rejects(f.choose('Kabel'),/już używana/);
  f.controls.used=true;await assert.rejects(f.choose(),/bez zapisanych kwot/);f.controls.used=false;
  f.controls.lost=true;
  const [a,b]=await Promise.all([f.choose(),f.choose()]);
  assert.equal(a.target.key,b.target.key);assert.equal(a.target.key,'test-target|33|6|'+month);
  assert.equal(f.counts.claimed,1);
  assert.equal((await f.choose()).target.key,a.target.key);
  await assert.rejects(f.choose('Kolejna pozycja'),/nie ma wolnego/);
  f.controls.settled=true;await assert.rejects(f.choose('Inny koszt'),/zmienił stan/);
  const racing=fixture();racing.controls.contend=true;
  await assert.rejects(racing.choose(),/Wiersz zmienił/);
  assert.equal(racing.labels[6],'* Równoległa pozycja');assert.equal(racing.locks.size,0);
  const bad=fixture();bad.amounts[4]='=SUM(D5:D8)';
  await assert.rejects(bad.choose(),/potwierdzić sekcji/);assert.equal(bad.counts.writes,0);
  console.log('PASS: scoped live targets, reuse, duplicate and lost replies, section boundaries, stale purchase, occupied / full sections and concurrent row changes.');
})().catch(e=>{console.error(e);process.exitCode=1;});
