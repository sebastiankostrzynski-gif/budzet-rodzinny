'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const crypto=require('node:crypto');
const ctx=vm.createContext({WalletEvidence:require('../wallet-evidence.js'),TextEncoder,crypto:crypto.webcrypto,btoa,atob,URLSearchParams,
  walletTransferAccounts:{extra:'Rachunek dodatkowy',alior:'Alior',millennium:'Millennium',select:'Select'},
  token:'session',shareRead:(_,fn)=>fn()});
const source=fs.readFileSync('private-budget.js','utf8');
function load(a,b){vm.runInContext(source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a))),ctx);}
vm.runInContext(fs.readFileSync('internal-transfers.js','utf8'),ctx);
const {compile,project}=vm.runInContext('BudgetTransfers',ctx);
const rules={project,compile:args=>compile({...args,knownAccounts:Object.values(ctx.walletTransferAccounts)})};
load('  function tradeLedgerEntries(', '  function applyCardPostings(');
load('  const internalRanges=', '  const ownTransferCaption');
const date='2025-03-13',month=date.slice(0,7),key=n=>'fixture|'+date+'/700/'+n,bank=n=>'bank-n26|'+key(n);
const id=n=>n.toString(16).padStart(16,'0');
const api=(n,account,direction,kind,patch={})=>({source:'API',currency:'PLN',amountCents:6200,date,
  createsExpense:false,createsIncome:false,key:key(n),account,direction,transactionKind:kind,...patch});
const supplied=(m,account,direction,b,status='POTWIERDZONE W API')=>
  Object.assign([id(m),'',date,'RACHUNEK',direction,account,6200,'PLN'],{13:status,14:b});
const debit=(k,account='R2',more={})=>({key:k,date,currency:'PLN',amountCents:6200,accountLabel:account,...more});
const credit=(k,account='R2',more={})=>({key:k,date,currency:'PLN',amountCents:6200,account,...more});
const newState=(rows=[],credits=[])=>({existingRows:[{month}],rows,income:{rows:credits}});
(async()=>{
  for(const peer of ['Alior','Millennium','Rachunek dodatkowy','Select'])for(const direction of ['CRDT','DBIT']){
    const tx=api(1,'R2',direction,'OWN_ACCOUNT_TRANSFER',{manualAccount:peer});
    const compiled=rules.compile({technical:[tx]});assert.equal(compiled.length,1);
    const state=newState([debit(bank(77),'R2',{description:peer+' fee'})],[credit(bank(78))]);
    rules.project(state,compiled);rules.project(state,compiled);
    const rows=direction==='DBIT'?state.rows:state.income.rows;
    assert.equal(rows.length,2);assert.match(rows.find(r=>r.key===bank(1)).internalTransfer,new RegExp(peer));
    assert.equal(state.rows[0].internalTransfer,undefined);assert.equal(state.income.rows[0].internalTransfer,undefined);
    for(const patch of [{feeCents:120},{currency:'EUR'},{createsIncome:true},{manualAccount:'Unknown'},
      {transactionKind:'TRANSFER_LUB_SPLATA'}])assert.equal(rules.compile({technical:[{...tx,...patch}]}).length,0);
    for(const patch of [{decision:{}},{amountCents:7000},{currency:'EUR'},{targetNeedsReview:true},
      {incomeLinkPending:true},{bridgeBlocked:'R2_LINK_REVIEW'}]){
      const conflict=direction==='DBIT'?newState([debit(bank(1),'R2',patch)]):newState([],[credit(bank(1),'R2',patch)]);
      rules.project(conflict,compiled);
      assert.equal((direction==='DBIT'?conflict.rows:conflict.income.rows)[0].internalTransfer,undefined);
    }
  }
  for(const [account,counterpart,eligible] of [['R4','Select',true],['R1','Millennium',true],['Millennium','R1',false],['R1','R1',false],['R3','Select',false]]){
    const legs=rules.compile({technical:[api(8,account,'DBIT','OWN_ACCOUNT_TRANSFER',{manualAccount:counterpart})]});
    assert.equal(legs.length,eligible?1:0);
    if(eligible){assert.equal(legs[0].from,account);assert.equal(legs[0].to,counterpart);}
  }
  const saver=[id(4),date,'R4','R2',-62,'EMAIL_R4_R2',key(4)];
  const debitNote=supplied(4,'R4','DBIT',key(4));
  const creditNote=supplied(9,'R2','CRDT','Oszczednosci transfery DEV · '+id(4),'ŚLAD W REJESTRZE');
  const looksSimilar=supplied(10,'R2','CRDT','Oszczednosci transfery DEV · '+id(7),'ŚLAD W REJESTRZE');
  const savings=rules.compile({savings:[saver],notices:[debitNote,creditNote,looksSimilar]});
  const data=newState([debit(bank(4),'R4')],[credit('external-mail|'+id(9)),credit('external-mail|'+id(10))]);
  rules.project(data,savings);assert.equal(data.rows.length,1);assert.equal(data.income.rows.length,2);
  assert(data.rows[0].internalTransfer.includes('oszczędnościowe'));assert(data.income.rows.find(r=>r.key.endsWith(id(9))).internalTransfer);
  assert(!data.income.rows.find(r=>r.key.endsWith(id(10))).internalTransfer);
  assert.equal(rules.compile({savings:[saver,saver],notices:[debitNote,creditNote]}).length,0);
  const originalDate='2025-03-15',bookingDate='2025-03-17',rawBooking=key(21).replace(date,bookingDate);
  const origin=supplied(21,null,'DBIT',null,'ŚLAD W REJESTRZE');
  const peer=supplied(22,'R2','CRDT',null,'OCZEKUJE NA POTWIERDZENIE API');
  origin[1]=peer[1]=bookingDate+'T10:00:00Z';
  origin[2]=originalDate;peer[2]=bookingDate;
  const both=[id(21),originalDate,'R4','R2',-62,'EMAIL_R4_R2','api|'+rawBooking,id(22)];
  const typed=api(21,'R4','DBIT',undefined,{key:rawBooking,date:bookingDate,bookingDate});
  const weekend=rules.compile({savings:[both],notices:[origin,peer],technical:[typed]});
  assert.equal(weekend.length,2);
  const movement=weekend.find(l=>l.account==='R4');
  assert(movement.ids.has('bank-n26|'+rawBooking));assert(movement.ids.has('external-mail|'+id(21)));
  assert.equal(weekend.find(l=>l.account==='R2').date,bookingDate);
  const after=newState([debit('bank-n26|'+rawBooking,'R4',{date:bookingDate})]);
  rules.project(after,weekend,false);assert.equal(after.rows.length,1);assert(after.rows[0].internalTransfer);
  const noPair=rules.compile({savings:[both],notices:[origin,{...peer,5:'R4'}],technical:[typed]});
  assert.equal(noPair.length,0);
  const reverse=[id(31),date,'R2','R4',62,'EMAIL_R2_R4','',id(32)];
  assert.equal(rules.compile({savings:[reverse],notices:[
    supplied(31,'R2','DBIT',key(31)),supplied(32,'R4','CRDT',key(32))]}).length,2);
  const repayments=rules.compile({repayments:[[key(2),date,62,'POSTED_TEST','','',key(3)]],
    notices:[supplied(2,'R2','DBIT',key(2))]});
  const payments=newState([debit(bank(2)),debit('external-mail|'+id(2))],[credit(bank(3),'R1')]);
  rules.project(payments,repayments);assert.equal(payments.rows.length,1);assert.equal(payments.income.rows.length,1);
  assert(payments.rows[0].internalTransfer);assert(payments.income.rows[0].internalTransfer);
  assert.equal(rules.compile({repayments:[[key(2),date,62,'POSTED_TEST']],
    notices:[supplied(2,'R2','DBIT',key(2)),supplied(2,'R2','DBIT',key(5))]}).length,0);
  const entries=ctx.tradeLedgerEntries([
    ['mail|'+id(16),date,'R1','Trade Republic',62,'',id(16),'','AUTORYZACJA Z MAILA'],
    ['mail|'+id(17),date,'R1','Trade Republic',0,'',id(17),'','ANULOWANA',62],
    ['api|'+key(18),date,'Trade Republic','R2',-62,'','','','ZAKSIĘGOWANY Z MAILA'],
    ['api|'+key(19),date,'R1','Trade Republic – konto powierzone',62]
  ]);
  assert.equal(entries.length,3);
  const trading=newState([debit('alerty24-queue|'+id(20),'R1',{description:'Trade Republic Berlin'})]);
  assert(!ctx.identifyTradeTransfer(trading.rows[0],entries));
  rules.project(trading,rules.compile({trade:entries}));assert.equal(trading.rows.length,3);
  assert(!trading.rows[0].internalTransfer);
  assert.equal(trading.rows.find(r=>r.key.endsWith(id(16))).internalTransferLabel,'Autoryzacja zasilenia');
  assert.equal(trading.rows.find(r=>r.key.endsWith(id(17))).internalTransferLabel,'Anulowane zasilenie');
  assert.equal(trading.income.rows[0].internalTransferLabel,'Transfer własny');
  assert(!trading.rows.some(r=>r.key===bank(19)));
  // Read today's private publication with a stale header, recover once, and keep
  // independent register/queue data available even when its transport is offline.
  const schema='BUDGET_NOVEMBER_BRIDGE_V1',tx=api(12,'R2','DBIT','OWN_ACCOUNT_TRANSFER',{manualAccount:'Millennium'});
  const json=JSON.stringify({schema,revision:'two',technical:[tx],
    purchases:[{source:'ALERTY24_EMAIL',direction:'DBIT',reconciliationStatus:'POTWIERDZONE_API',
      apiMatchedKey:key(15),gmailMessageId:id(15),counterpartyName:'Test merchant'}]});
  const digest=crypto.createHash('sha256').update(json).digest('base64').replace(/\+/g,'-').replace(/\//g,'_');
  const fresh=[schema,'two',digest],ranges=[{values:[]},{values:[[key(2),date,62,'POSTED_TEST']]},{values:[]},{values:[[schema,'old','old']]}];
  let reads=0;ctx.queueSheets=async range=>{reads++;return {values:decodeURIComponent(range).includes('A1:C1')?[fresh]:[[json]]};};
  const robust=await ctx.verifiedInternalLegs(ranges,[],[]);assert.equal(robust.partial,false);assert.equal(robust.legs.length,2);assert.equal(reads,3);
  ctx.queueSheets=async()=>{throw Error('Offline');};
  const partial=await ctx.verifiedInternalLegs([...ranges.slice(0,3),null],[],[]);
  assert(partial.partial);assert.equal(partial.legs.length,2);
  assert(ctx.transferWritePaused({transferEvidence:partial},bank(12)));assert(!ctx.transferWritePaused({transferEvidence:partial},bank(15)));
  ctx.token='new session';
  const onlyRegisters=await ctx.verifiedInternalLegs([...ranges.slice(0,3),null],[],[]);
  assert.equal(onlyRegisters.legs.length,1);assert.equal(onlyRegisters.ordinary.size,0);
  console.log('PASS: directed native transfers, independent fees, contradictory evidence, savings links, repayment, funding lifecycle, replay and partial bank source.');
})().catch(e=>{console.error(e);process.exitCode=1;});
