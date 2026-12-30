const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const code = fs.readFileSync('private-budget.js','utf8');
function section(start, end) {
  const a=code.indexOf(start), b=code.indexOf(end,a+start.length);
  assert(a>=0 && b>a);
  return code.slice(a,b);
}
const tables = new Map();
const ctx = vm.createContext({WalletEvidence:require('../wallet-evidence.js'),
  queueSheets: async path => ({values:tables.get(decodeURIComponent(path).split("'")[1]) || []}),
  incomeReceiptActive: c => Boolean(c)
});
vm.runInContext(section('  function childTransferName(', '  async function markSettledRedemptions('),ctx);
vm.runInContext(section('  function settlementPeriod(', '  function selectTransitForSettlement('),ctx);
vm.runInContext(section('  function historicalUnconfirmedCredit(', '  const formMethods'),ctx);
const day='2025-03-08', later='2025-03-10', amount=56.78, cents=5678;
const mailIn='aaaaaaaaaaaa0001', mailOut='bbbbbbbbbbbb0002', other='cccccccccccc0003';
const bankIn='bank-n26|fake-account|2025-03-10/10001/1', bankOut='bank-n26|fake-account|2025-03-10/10002/2';
const mail=id=>'external-mail|'+id;
const record=[mailIn,day,'Konto (R2)','Wpłata testowa',amount,later,amount,0,bankOut,'',mailOut,bankIn];
const movements=[[mailIn,day,'CRDT',cents],[mailOut,later,'DBIT',cents,bankOut.slice(9)],[other,later,'DBIT',cents]];
const credit=key=>({key,date:day,merchant:'Wpłata',account:'R2',currency:'PLN',amountCents:cents});
const debit=key=>({key,date:later,description:'Przelew',accountLabel:'R2',currency:'PLN',amountCents:cents});
const pairs=ctx.entrustedBankPairs([record],movements);
assert.equal(pairs.length,1);
for(const keys of [[mail(mailIn),mail(mailOut)],[bankIn,bankOut],[],[mail(mailIn),mail(mailOut),bankIn,bankOut]]){
  const allCredits=keys.filter(k=>[mail(mailIn),bankIn].includes(k)).map(credit);
  const allDebits=keys.filter(k=>[mail(mailOut),bankOut].includes(k)).map(debit);
  const data={income:{rows:[...allCredits,credit('independent-credit')]},rows:[...allDebits,debit(mail(other))]};
  for(let n=0;n<2;n++){
    ctx.mergeEntrustedBankRows(data,pairs);
    assert.equal(data.income.rows.length,2);
    assert.equal(data.rows.length,2);
    assert.equal(data.rows.find(r=>r.key===mail(mailOut)).postedEvidence.status,'SETTLED_ENTRUSTED_TRANSFER');
    assert(!data.rows.find(r=>r.key===mail(other)).postedEvidence);
    assert.deepEqual(Array.from(ctx.pendingIncome({data,incomeCommands:new Map()}),r=>r.key),['independent-credit']);
    assert.equal(data.income.rows.find(r=>r.entrustedBank).key,mail(mailIn));
  }
}
const rawBankIn=bankIn.slice('bank-n26|'.length);
const unrelatedRaw=rawBankIn.replace('fake-account','different-account');
for(const keys of [[rawBankIn],[rawBankIn,mail(mailIn),bankIn]]){
  const view={rows:[],income:{rows:[...keys.map(credit),credit(unrelatedRaw)]}};
  ctx.mergeEntrustedBankRows(view,pairs);
  assert.equal(view.income.rows.length,2,'one neutral incoming receipt per transfer');
  assert.deepEqual(Array.from(ctx.pendingIncome({data:view,incomeCommands:new Map()}),r=>r.key),[unrelatedRaw]);
}
const noBankIn=record.slice(0,11);
assert.deepEqual(Array.from(ctx.entrustedBankPairs([noBankIn],movements)[0].incoming),[mail(mailIn)]);
const laterMapped=structuredClone(movements);laterMapped[0][4]=bankIn.slice(9);
assert(ctx.entrustedBankPairs([noBankIn],laterMapped)[0].incoming.includes(bankIn));
for(const bad of [{2:'R1'},{4:99},{6:0},{7:2},{8:'bank-n26|x'},{9:other},{10:mailIn},{11:bankOut}]){
  assert.equal(ctx.entrustedBankPairs([Object.assign([...record],bad)],movements).length,0);
}
for(const invalid of [movements.slice(1),[...movements,movements[0]],
  [Object.assign([...movements[0]],{2:'DBIT'}),...movements.slice(1)],
  [movements[0],Object.assign([...movements[1]],{4:bankIn}),movements[2]]]){
  assert.equal(ctx.entrustedBankPairs([record],invalid).length,0);
}
assert.equal(ctx.entrustedBankPairs([record,record],movements).length,0);
const wrongCurrency={income:{rows:[{...credit(mail(mailIn)),currency:'EUR'}]},rows:[]};
ctx.mergeEntrustedBankRows(wrongCurrency,pairs);
assert.equal(wrongCurrency.rows.length,0);
assert(!wrongCurrency.income.rows[0].entrustedBank);
(async()=>{
  tables.set('Środki powierzone',[record]);
  tables.set('Ruchy zewnętrzne R2 TEST',movements);
  for(const keys of [[mail(mailOut)],[bankOut],[mail(mailOut),bankOut,mail(other)]]){
    const posted=await ctx.postedR2Payments(keys.map(debit));
    for(const key of keys)assert.equal(posted.has(key),key!==mail(other));
    assert.equal(posted.get(keys[0]).caption,'Przekazanie środków powierzonych · poza budżetem');
  }
  console.log('PASS: bank handoff, mail/API aliases on both sides, independent equal payments, input conflicts, cash isolation and replay.');
})().catch(error=>{console.error(error);process.exitCode=1;});
