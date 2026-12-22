const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const script = fs.readFileSync('private-budget.js','utf8');
const start=script.indexOf('  function tradeLedgerEntries('), end=script.indexOf('  function applyCardPostings(',start);
assert(start>=0&&end>start);
const ctx=vm.createContext({});
vm.runInContext(script.slice(start,end),ctx);
const id='aaaaaaaaaaaa0001', date='2026-12-21', key='synthetic-account|2026-12-21/123/1', value=1200;
const row=['mail|'+id,date,'Erste R2','Trade Republic · Ewa',value,'',id,key,'ZAKSIĘGOWANY W API',value];
const get=r=>ctx.tradeLedgerEntries([r]);
assert.equal(get(row).length,1);
const entry=get(row)[0], queue={key:'external-mail|'+id,date,amountCents:value*100,accountLabel:'R2',currency:'PLN'};
assert.equal(ctx.identifyTradeTransfer(queue,[entry]),entry);
assert.equal(ctx.identifyTradeTransfer({...queue,key:'bank-n26|'+key},[entry]),entry);
assert.equal(ctx.identifyTradeTransfer({...queue,key:'other'},[entry]),undefined);
assert.equal(ctx.identifyTradeTransfer({...queue,decision:{action:'NEW_ROW'}},[entry]),undefined);
for(const [col,wrong] of [[0,'mail|bbbbbbbbbbbb0001'],[2,'Erste R3'],[7,''],[7,'incomplete'],[8,'AUTORYZACJA'],[9,value+1],[4,-value]]){
  const copy=row.slice();copy[col]=wrong;assert.equal(get(copy).length,0);
}
const card=row.slice();card[2]='Erste R1 · Visa Platinum 0000';card[5]='POZA R2';card[7]='';card[8]='AUTORYZACJA';
assert.equal(get(card).length,1);
const own=row.slice();own[3]='Trade Republic – środki własne';
assert.equal(get(own).length,1);
assert.equal(ctx.identifyTradeTransfer(queue,[entry,entry]),undefined);
console.log('PASS: confirmed R2 funding, exact aliases, malformed proof, card funding and duplicate isolation.');
