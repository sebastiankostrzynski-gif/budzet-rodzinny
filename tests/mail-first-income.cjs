const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync('income-reconciliation.js', 'utf8'), ctx);
const mail = 'abcdef0123456789';
const date = '2026-11-10';
const api = 'opaque-account-key|' + date + '/11/7';
const notice = [mail,'2026-11-10T09:56:00Z',date,'RACHUNEK','CRDT','R2',4210,'PLN',
  '', '', '', 'Wpływ z maila: Operator S.A. · PAYOUT-10001',0,'OCZEKUJE NA POTWIERDZENIE API','',mail];
const movement = [mail,date,'CRDT',4210];
const bank = {key:api, date, currency:'PLN', account:'R2', amountCents:4210, merchant:'Operator S.A. Warszawa'};
const taggedBank = {...bank, key:'bank-n26|' + api};
const receipt = ['external-mail|' + mail, 'T2 Bonusy i inne wpływy → - Vinted i inne', 'Sprzedaż',4210,date,
  'T2 Bonusy i inne wpływy!L16'];
function project(rows=[], updates={}, commands=new Map()) {
  return ctx.mergeMailIncome({rows}, {notices:[notice], movements:[movement], receipts:[],
    months:new Set(['2026-11']), technical:new Set(), ...updates}, commands, x=>x);
}
const early = project();
assert.equal(early.length,1);
assert.equal(early[0].key,'external-mail|' + mail);
assert.equal(early[0].freshMailIncome,true);
assert.equal(early[0].decision,undefined);
for (const key of [api, taggedBank.key]) {
  const result = project([{...bank,key}], {movements:[[...movement,api]], receipts:[receipt]});
  assert.equal(result.length,1);
  assert.equal(result[0].incomeLedgerReceipt,true);
  assert.equal(result[0].decision.description,'Sprzedaż');
  assert.equal(result[0].incomeAliases.includes(key),true);
}
assert.equal(project([],{notices:[Object.assign([...notice],{15:''})]}).length,0);
assert.equal(project([],{movements:[[mail,date,'DBIT',4210]]}).length,0);
assert.equal(project([],{technical:new Set([mail])}).length,0);
assert.equal(project([],{movements:[[...movement,'','PAY_salary=']],salaryMarkers:new Set(['PAY_salary='])}).length,0);
assert.equal(project([],{months:new Set(['2026-12'])}).length,0);
assert.equal(project([],{notices:[Object.assign([...notice],{5:'R4'})]}).length,0);
assert.equal(project([],{receipts:[[...receipt.slice(0,3),9999,...receipt.slice(4)]]}).length,0);
const unsettled = project([bank]);
assert.equal(unsettled.find(r=>r.key===api).incomeLinkPending,true);
assert.equal(unsettled.find(r=>r.key===api).decision,undefined);
const distinct = project([{...bank, incomeLinkPending:false, merchant:'Operator S.A. · PAYOUT-10002'}]);
assert.equal(Boolean(distinct.find(r=>r.key===api).incomeLinkPending),false);
const receiptFirst = project([],{receipts:[receipt]});
assert.equal(receiptFirst.length,1);
assert.equal(receiptFirst[0].decision.description,'Sprzedaż');
console.log('PASS: fresh mail income, confirmed API aliases and receipts, ambiguous independent payouts, own/special movements.');
