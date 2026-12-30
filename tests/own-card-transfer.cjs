const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const script = fs.readFileSync('private-budget.js', 'utf8');
const ctx = vm.createContext({crypto:crypto.webcrypto, TextEncoder, btoa, incomeReceiptActive:() => false});
function section(start, end) {
  const from = script.indexOf(start), to = script.indexOf(end, from + start.length);
  assert(from !== -1 && to > from);
  vm.runInContext(script.slice(from, to), ctx);
}
section('  function r2Day(', '  function ikzeAddress(');
section('  async function incomePaymentMarker(', '  async function freshIncomeTarget(');
section('  const ownTransferCaption', '  async function reconcileExpenseRows(');
section('  function settlementPeriod(', '  function selectTransitForSettlement(');
section('  function historicalUnconfirmedCredit(', '  const formMethods');
const card = 'aaaaaaaaaaaa0001', income = 'aaaaaaaaaaaa0002', other = 'aaaaaaaaaaaa0003';
const day = '2025-04-11', nextDay = '2025-04-12', amount = 67.89, cents = 6789;
const bank = 'income-account|2025-04-11/101/1', cardBank = 'card-account|2025-04-11/202/2';
const label = '* Revolut**0000* Dublin *';
const receipt = [card, day, label, 'SETTLED_OWN_TRANSFER', -amount, 'Revolut PLN → R2', 'R1_REVOLUT_TRANSFER_V1', income, bank];
const control = [card, '', day, cents, 'R1', 'DO PRZYPISANIA'];
const marker = key => 'PAY_' + crypto.createHash('sha256').update(key).digest('base64url') + '=';
const movement = [income, day, 'CRDT', cents, bank, marker('external-mail|' + income), marker(bank)];
const verify = (ledger=[receipt], cards=[control], incoming=[movement]) => ctx.verifiedOwnCardTransfers(ledger, cards, incoming);
const credit = key => ({key, date:day, amountCents:cents, account:'R2', merchant:'Revolut'});
const debit = key => ({key, date:day, amountCents:cents, accountLabel:'R1', currency:'PLN', description:label});
(async () => {
  for (const update of [{0:other}, {1:nextDay}, {2:'Other merchant'}, {3:'POSTED_TEST'}, {4:amount}, {5:'Other'}, {6:'ALERTY24_EMAIL'}, {7:other}, {8:cardBank}])
    assert.equal((await verify([Object.assign([...receipt], update)])).length, 0);
  for (const update of [{0:other}, {1:nextDay}, {2:'DBIT'}, {3:cents+1}, {4:cardBank}, {5:marker(other)}, {6:''}])
    assert.equal((await verify(undefined, undefined, [Object.assign([...movement], update)])).length, 0);
  for (const update of [{0:other}, {2:nextDay}, {3:cents+1}, {4:'R2'}, {8:bank}])
    assert.equal((await verify(undefined, [Object.assign([...control], update)])).length, 0);
  assert.equal((await verify([receipt, receipt])).length, 0);
  assert.equal((await verify(undefined, [control, control])).length, 0);
  assert.equal((await verify(undefined, undefined, [movement, [other, day, 'CRDT', cents, bank]])).length, 0);
  assert.equal((await verify([receipt.slice(0,8)])).length, 1); // durable movement link is sufficient
  for (const settled of [false,true]) {
    const rawCard = settled ? Object.assign([...control], {8:cardBank}) : control;
    const pairs = await verify(undefined, [rawCard]);
    assert.equal(pairs.length, 1);
    const otherDebit = 'alerty24-queue|' + other, otherCredit = 'external-mail|' + other;
    const data = {rows:[debit('alerty24-queue|' + card), debit(otherDebit)],
      income:{rows:[credit('external-mail|' + income), credit(bank), credit('bank-n26|' + bank), credit(otherCredit)]}};
    if (settled) data.rows.push(debit('bank-n26|' + cardBank));
    for (let i=0;i<2;i++) {
      ctx.projectOwnCardTransfers(data, pairs);
      assert.equal(data.rows.length, 2);
      assert.equal(data.rows.find(r => r.key === 'alerty24-queue|' + card).postedEvidence.status, 'SETTLED_OWN_TRANSFER');
      assert.equal(data.rows.find(r => r.key === otherDebit).postedEvidence, undefined);
      assert.equal(data.income.rows.length, 2);
      assert.equal(data.income.rows.find(r => r.key === 'external-mail|' + income).ownCardTransfer, true);
      assert.equal(data.income.rows.find(r => r.key === otherCredit).ownCardTransfer, undefined);
      assert.deepEqual(Array.from(ctx.pendingIncome({data, incomeCommands:new Map()}), row => row.key), [otherCredit]);
    }
    const conflict = {rows:[{...debit('alerty24-queue|' + card), decision:{action:'NEW_ROW'}}], income:{rows:[]}};
    ctx.projectOwnCardTransfers(conflict, pairs);
    assert.equal(conflict.rows[0].postedEvidence, undefined);
  }
  // A form or queued job opened before confirmation must also honor the receipt.
  const rawCard=Object.assign([...control],{8:cardBank});
  const sources={"'Automat karty DEV'!A9:I":[receipt],"'Kontrola alertów karty TEST'!A2:I":[rawCard],
    "'Ruchy zewnętrzne R2 TEST'!A2:G":[movement]};
  let writes=0;
  ctx.queueSheets=async(range,options)=>{
    if(options){writes++;throw Error('Unexpected write');}
    const values=sources[decodeURIComponent(range.split('?')[0])];
    assert(values);return {values};
  };
  for(const alias of ['external-mail|'+income,bank,'bank-n26|'+bank])
    assert.equal(await ctx.ownTransferReserved(alias,'incoming'),true);
  for(const alias of ['alerty24-queue|'+card,'bank-n26|'+cardBank])
    assert.equal(await ctx.ownTransferReserved(alias,'outgoing'),true);
  assert.equal(await ctx.ownTransferReserved('external-mail|'+other,'incoming'),false);
  assert.equal(await ctx.ownTransferReserved('alerty24-queue|'+other,'outgoing'),false);
  assert.equal(await ctx.ownTransferReserved('bank-n26|'+bank,'outgoing'),false);
  const stale={id:'local',phase:'ready',label:'Old card description',method:'ASSIGN_V1',
    guard:JSON.stringify([[card,cents,day,'PLN','R1']]),request:{key:'alerty24-queue|'+card}};
  Object.assign(ctx,{window:{budgetViewerRole:'owner'},navigator:{onLine:true},storedAssignment:()=>stale,
    recordAssignment:()=>{},queueRange:s=>s});
  section('  async function stopReservedAssignment(', '  const ownTransferCaption');
  section('  async function deliverAssignment(', '  function runAssignment(');
  await ctx.deliverAssignment(stale.request.key);
  assert.equal(stale.phase,'error');assert.match(stale.message,/Transfer własny/);assert.equal(writes,0);
  sources["'Automat karty DEV'!A9:I"]=[];
  assert.equal(await ctx.ownTransferReserved('external-mail|'+income,'incoming'),false);
  console.log('PASS: paired card transfer, independent receipts and markers, later card booking, stale aliases, replay and conflict isolation.');
})().catch(err => {console.error(err); process.exitCode=1;});
