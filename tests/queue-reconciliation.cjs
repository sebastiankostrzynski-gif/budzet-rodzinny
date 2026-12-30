const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('private-budget.js', 'utf8');
function between(from, to) {
  assert(source.includes(from) && source.includes(to));
  return source.slice(source.indexOf(from), source.indexOf(to, source.indexOf(from)));
}
const ledger = new Map();
const context = vm.createContext({WalletEvidence:require('../wallet-evidence.js'),
  queueSheets: async path => ({values: ledger.get(decodeURIComponent(path).split("'")[1]) || []})
});
vm.runInContext(fs.readFileSync('income-reconciliation.js', 'utf8'), context);
vm.runInContext(between('  function childTransferName(', '  async function markSettledRedemptions('), context);
vm.runInContext(between('  function assignmentCommands(', '  async function readPhoneQueue('), context);
vm.runInContext(between('  function settlementPeriod(', '  function selectTransitForSettlement('),context);
vm.runInContext(between('  function historicalUnconfirmedCredit(', '  const formMethods'), context);

vm.runInContext(between('  function applyCardPostings(', '  async function reconcileExpenseRows('), context);
const cardId='abcdef0123456789';
const purchase={key:'alerty24-queue|'+cardId,amountCents:4560,date:'2026-12-05',currency:'PLN',accountLabel:'R1',
  decision:{sheetName:'T7 Wyżywienie i chemia'},postedEvidence:{status:'POSTED_TEST',target:'T7 Wyżywienie i chemia!M12'}};
const cardPosting=[cardId,46361,'Sklep','POSTED_TEST',-45.60,'T12 Ubrania i prezenty!M245','ALERTY24_EMAIL'];
for(const mismatch of [{0:'other'},{1:46362},{3:'PENDING'},{4:45.60},{4:-12.45},{5:'T12'},{6:'other'}]){
  const row=structuredClone(purchase);context.applyCardPostings([row],[Object.assign([...cardPosting],mismatch)]);
  assert.deepEqual(row,purchase);
}
const ambiguous=structuredClone(purchase);context.applyCardPostings([ambiguous],[cardPosting,cardPosting]);
assert.deepEqual(ambiguous,purchase);
const booked=structuredClone(purchase);context.applyCardPostings([booked],[cardPosting]);
assert.equal(booked.postedEvidence.caption,'T12 Ubrania i prezenty');
assert.equal(booked.postedEvidence.amountCents,4560);
const split=structuredClone(purchase);delete split.postedEvidence;
context.applyCardPostings([split],[[...cardPosting.slice(0,5),'T12 Ubrania i prezenty!M245 | T7 Wyżywienie i chemia!M12',cardPosting[6]]]);
assert.equal(split.postedEvidence.caption,'T12 Ubrania i prezenty / T7 Wyżywienie i chemia');

const id = '1234567890abcdef';
const mail = {key: 'external-mail|' + id, merchant: 'Wpływ z maila: Sklep', account: 'R2',
  date: '2026-11-26', amountCents: 12500, currency: 'PLN'};
const bank = {...mail, key: 'bank-n26|2026-11-26/9/1', merchant: 'Sklep'};
const command = result => ['INCOME_V1', 'receipt', JSON.stringify({key: mail.key}), result];
function pending(results) {
  const {incomeCommands} = context.assignmentCommands(results.map(command));
  return context.pendingIncome({data: {income: {rows: [mail]}}, incomeCommands}).length;
}
assert.equal(pending([]), 1);
assert.equal(pending(['Błąd: odrzucono']), 1);
assert.equal(pending(['']), 0);
assert.equal(pending(['OK']), 0);
assert.equal(pending(['OK', '', 'Błąd: ponowienie', 'Błąd: ponowienie']), 0);
const {byKey} = context.assignmentCommands(['OK','Błąd: odrzucono'].map(result =>
  ['ASSIGN_V1', 'receipt', JSON.stringify({key: bank.key}), result]));
assert.equal(byKey.get(bank.key).result, 'OK');
assert.equal(context.reconcileIncomeRows([mail, bank]).length, 1);
assert.equal(context.reconcileIncomeRows([mail, {...bank, merchant: 'Inny sklep'}]).length, 2);
assert.equal(context.reconcileIncomeRows([mail, bank, {...bank, key:'bank-n26|2026-11-26/9/2'}]).length, 3);
const settled = {...bank, settledRedemption: true};
const decision = new Map([[mail.key, {result: 'Błąd: odrzucono'}]]);
assert.equal(context.reconcileIncomeRows([mail, settled], decision)[0], settled);

// A busy writer can rotate the attempt ID, while the expense ID remains stable.
const manualForm = fs.readFileSync('manual-entry.html', 'utf8');
const submitted = {id:'attempt-two', request:{id:'purchase-one',kind:'WYDATEK',account:'Gotówka',date:'2026-12-10',cents:100}, phase:'confirmed'};
const controls = new Map();
const receipt = {id:'purchase-one',phase:'waiting'};
const manual = vm.createContext({
  lastExpense:receipt,window:{parent:{manualExpenses:{list:()=>[submitted]}}},
  rememberReceipt:()=>{},money:()=>'', $: id => {
    if(!controls.has(id))controls.set(id,{});
    return controls.get(id);
  }
});
vm.runInContext(manualForm.slice(manualForm.indexOf('function showReceipt()'),manualForm.indexOf("$('anotherExpense').onclick")),manual);
manual.showReceipt();
assert.equal(controls.get('receiptStatus').textContent, 'Wydatek zapisany');
const removed=[];
const reconcile=between('    reconcile(caller,rows){', '  const planReceiptKey');
vm.runInContext('window.manualExpenses={'+reconcile, Object.assign(manual,{
  localStorage:{removeItem:key=>removed.push(key)},assignmentPrefix:'saved:',jobKey:j=>'manual:'+j.request.id
}));
manual.window.manualExpenses.list=()=>[submitted];
manual.window.manualExpenses.reconcile(null,[{id:'some-other-purchase'}]);
manual.window.manualExpenses.reconcile(null,[{...submitted.request,budgetStatus:'PENDING'}]);
assert.deepEqual(removed,[],'unposted expense must retain pending receipt');
manual.window.manualExpenses.reconcile(null,[{...submitted.request,budgetStatus:'POSTED_TEST_BUDGET',cents:99}]);
assert.deepEqual(removed,[],'mismatched posting must retain pending receipt');
manual.window.manualExpenses.reconcile(null,[{...submitted.request,budgetStatus:'POSTED_TEST_BUDGET'}]);
assert.deepEqual(removed,['saved:manual:purchase-one']);

const request={id:'manual-purchase',kind:'WYDATEK',account:'Rachunek A',date:'2025-03-31',cents:1234};
const failed={id:'delivery',method:'krSaveDEV',phase:'error',request};
let current=failed;
const recovered=vm.createContext({window:{dispatchEvent(){}},Event,storedAssignment:()=>current,recordAssignment:job=>{current=job;}});
vm.runInContext(between('  function jobKey(', '  // Anchor the expense side only'),recovered);
const entry={...request,budgetStatus:'POSTED_TEST_BUDGET'};
for(const mismatch of [{id:'other'},{kind:'BO'},{account:'Rachunek B'},{date:'2025-04-01'},{cents:1235},{budgetStatus:'PENDING'}]){
  recovered.confirmPostedManual([failed],[[''],[JSON.stringify({...entry,...mismatch})]]);
  assert.equal(current.phase,'error');
}
recovered.confirmPostedManual([failed],[[JSON.stringify(entry)]]);
assert.equal(current.phase,'confirmed');
const retry={...failed,id:'new-attempt'};
current=retry;
recovered.confirmPostedManual([failed],[[JSON.stringify(entry)]]);
assert.equal(current,retry);

// A cash withdrawal keeps its original posting when the API shortens the ATM address.
const atmId='fedcba0987654321', atmDay='2026-12-06';
const atmRow={key:'bank-n26|bank-atm',description:'12345 ABC12DEF34 UL. TESTOWA',accountLabel:'R2',
  date:atmDay,currency:'PLN',amountCents:40000};
const notice=[atmId,'',atmDay,'GOTÓWKA','DBIT','R2',40000,'PLN','','','','Wypłata BLIK 12345 ABC12DEF34 UL. TESTOWA 12A'];
const movement=[atmId,atmDay,'DBIT',40000,''];
const atmReceipt=[atmId,atmDay,40000,'R2'];
const cashMatch=(rows=[atmRow],notices=[notice],links=[movement],receipts=[atmReceipt])=>
  context.matchCashWithdrawals(rows,notices,links,receipts);
assert.equal(cashMatch().get(atmRow.key).status,'SETTLED_CASH_WITHDRAWAL');
assert.equal(cashMatch(undefined,undefined,undefined,[]).size,0);
assert.equal(cashMatch([{...atmRow,description:'Sklep przy ul. Testowej'}]).size,0);
assert.equal(cashMatch([atmRow,{...atmRow,key:'bank-n26|another'}]).size,0);
assert.equal(cashMatch(undefined,[notice,notice]).size,0);
assert.equal(cashMatch(undefined,undefined,[[...movement.slice(0,4),'other']]).size,0);
assert.equal(cashMatch([{...atmRow,date:'2026-12-07',description:'Bankomat'}],undefined,
  [[...movement.slice(0,4),'bank-atm']]).size,1);

async function replayPayment() {
  const entry = {key: 'bank-n26|2026-11-26/3/8', amountCents: 80000, date: '2026-11-26',
    description: 'XTB S.A. Prosta 67 ref. 12345678', currency: 'PLN'};
  ledger.set('Automat konta R2 DEV', [[mail.key, '2026-11-26',
    'Zakup BLIK XTB S.A. ref. 12345678', 'POSTED_TEST_R2', 800, 'Oszczędności']]);
  ledger.set('Ruchy zewnętrzne R2 TEST', [[id, '2026-11-26', 'DBIT', 80000, '2026-11-26/3/8']]);
  for (let attempt=0; attempt<2; attempt++) {
    const evidence = await context.postedR2Payments([entry]);
    assert.equal(evidence.size, 1);
    assert.equal(evidence.get(entry.key).amountCents, 80000);
  }
  ledger.get('Ruchy zewnętrzne R2 TEST')[0][4] = '';
  const other = {...entry, key: 'bank-n26|2026-11-26/3/9', description: 'XTB S.A. ref. 99999999'};
  const evidence = await context.postedR2Payments([entry, other]);
  assert.equal(evidence.size, 0);
  assert(evidence.possibleRepeats.has(entry.key));
  assert(!evidence.possibleRepeats.has(other.key));

  const handoff=[id,'2026-11-25','Konto (R2)','Lekcja',800,'2026-11-26',800,0,entry.key,'fedcba0987654321'];
  const handoffs='Środki powierzone';
  ledger.set(handoffs,[handoff]);
  const settled=await context.postedR2Payments([entry,other]);
  assert.equal(settled.get(entry.key).status,'SETTLED_ENTRUSTED_CASH');
  assert.equal(settled.has(other.key),false);
  for(const [column,value] of [[4,900],[6,700],[7,100],[8,''],[9,'']]){
    const partial=handoff.slice();partial[column]=value;ledger.set(handoffs,[partial]);
    assert.equal((await context.postedR2Payments([entry])).has(entry.key),false);
  }
  const target={sheet:'Zakupy',key:'test-target|1234|6|2026-11',month:'2026-11'};
  const job={method:'ASSIGN_V1',phase:'error',request:{key:entry.key,date:entry.date,
    amountCents:entry.amountCents,sheetName:target.sheet,targetManualKey:target.key}};
  const booking=[entry.key,entry.date,'Sklep','POSTED_TEST_R2',800,'Zakupy!L6','BANK_API'];
  assert(context.matchesBookedR2Assignment(job,[target],[booking]));
  assert(!context.matchesBookedR2Assignment(job,[target],[booking,booking]));
  for(const [column,value] of [[0,other.key],[1,'2026-11-25'],[3,'PENDING'],[4,801],[5,'Zakupy!L7']]){
    const mismatch=booking.slice();mismatch[column]=value;
    assert(!context.matchesBookedR2Assignment(job,[target],[mismatch]));
  }
  ledger.set('Automat konta R2 DEV',[booking]);
  ledger.set('Ruchy zewnętrzne R2 TEST',[[id,'2026-11-25','DBIT',80000,'2026-11-26/3/8']]);
  const matchingMail={...entry,key:'external-mail|'+id};
  const paired=await context.postedR2Payments([entry,matchingMail]);
  assert.equal(paired.get(matchingMail.key).target,booking[5]);
}
replayPayment().then(() => console.log('PASS: pending, confirmed, rejected and repeated assignments; matching email and bank entries; ambiguous pairs; separate XTB references; replay.'));
