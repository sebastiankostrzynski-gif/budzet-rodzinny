const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const context=vm.createContext({});vm.runInContext(fs.readFileSync(require.resolve('../internal-transfers.js'),'utf8'),context);
const T=vm.runInContext('BudgetTransfers',context);
const day='2030-04-18',mail='1111111111111111',otherMail='2222222222222222';
const outgoing='main|2030-04-18/101/1',incoming='select|2030-04-18/102/1';
const proof='ERSTE_OWN_R2_R3_V1';
const notice=(id,account,direction,cents)=>[id,'2030-04-18T10:01:00Z',day,'RACHUNEK',direction,account,cents,'PLN','party-proof','account-proof'];
const notices=[notice(mail,'R2','DBIT',8800),notice(otherMail,'R3','CRDT',8800)];
notices.forEach(row=>{row[10]='verified-transfer-title';});
const own=(key,account,direction,id,source='API')=>({proof,key,source,account,manualAccount:account==='R2'?'R3':'R2',
  date:day,bookingDate:day,direction,amountCents:8800,currency:'PLN',sourceGmailMessageId:id,
  transactionKind:'OWN_ACCOUNT_TRANSFER',createsExpense:false,createsIncome:false});
const debit=own(outgoing,'R2','DBIT',mail),credit=own(incoming,'R3','CRDT',otherMail);
const sent=own('external-mail|'+mail,'R2','DBIT',mail,'MAIL');
const empty=()=>({rows:[],income:{rows:[]},existingRows:[{month:'2030-04'}]});
const compile=ownAccounts=>T.compile({ownAccounts,notices});
const state=empty();
let legs=compile([sent]);
assert.equal(legs.length,1);assert.equal(legs[0].account,'R2');
T.project(state,legs);
assert.equal(state.rows.length,1);assert.equal(state.income.rows.length,0,'A debit must not fabricate a credit');
assert.match(state.rows[0].internalTransfer,/konto główne → Select/);
const originalKey=state.rows[0].key;
legs=compile([debit,credit]);T.project(state,legs);
assert.equal(state.rows.length,1);assert.equal(state.income.rows.length,1);
assert.equal(state.rows[0].key,originalKey,'Later API preserves the original mail identity');
assert.equal(state.income.rows[0].account,'R3');
const once=JSON.stringify(state);T.project(state,legs);assert.equal(JSON.stringify(state),once);
assert.equal(compile([sent,debit,debit,credit]).length,2,'Duplicate delivery and a late alias are one effect per side');

const apiFirst=empty();T.project(apiFirst,compile([{...debit,sourceGmailMessageId:''},{...credit,sourceGmailMessageId:''}]));
T.project(apiFirst,compile([debit,credit]));
assert.equal(apiFirst.rows.length,1);assert.equal(apiFirst.income.rows.length,1);
assert.equal(apiFirst.rows[0].key,'bank-n26|'+outgoing);
const reverseOut=own('select|2030-04-18/103/2','R3','DBIT','');
const reverseIn=own('main|2030-04-18/104/2','R2','CRDT','');
T.project(apiFirst,compile([debit,credit,reverseOut,reverseIn]));
assert.equal(apiFirst.rows.length,2);assert.equal(apiFirst.income.rows.length,2);
assert.match(apiFirst.rows.find(r=>r.accountLabel==='R3').internalTransfer,/Select → konto główne/);
for(const account of ['R2','R3']){
  const outgoing=apiFirst.rows.filter(r=>r.accountLabel===account).reduce((s,r)=>s+r.amountCents,0);
  const incoming=apiFirst.income.rows.filter(r=>r.account===account).reduce((s,r)=>s+r.amountCents,0);
  assert.equal(incoming-outgoing,0,'A return trip is neutral on each account');
}
const saved={key:'external-mail|'+mail,date:day,accountLabel:'R2',amountCents:8800,currency:'PLN',decision:{target:'existing user decision'}};
const preserved={...empty(),rows:[structuredClone(saved)]};T.project(preserved,compile([debit,credit]));
assert.deepEqual(JSON.parse(JSON.stringify(preserved.rows)),[saved],'Own-transfer evidence must not overwrite an existing user decision');

for(const change of [
  {proof:''},{manualAccount:'R4'},{manualAccount:'R2'},{amountCents:-8800},{amountCents:0},
  {currency:'EUR'},{feeCents:1},{commissionCents:1},{createsExpense:true},{createsIncome:true},
  {key:'amount-only'},{source:'UNVERIFIED'}
])assert.equal(compile([{...debit,...change}]).length,0);
assert.equal(compile([{...sent,direction:'CRDT'}]).length,0,'A credit mail alone does not identify its source');
assert.equal(T.compile({ownAccounts:[sent],notices:[]}).length,0);
const pairedCredit={...own('external-mail|'+otherMail,'R3','CRDT',otherMail,'MAIL'),sourceDebitMailId:mail};
for(const delivery of [[sent,pairedCredit],[pairedCredit,sent],[sent,sent,pairedCredit,pairedCredit]]){
  const mailOnly=empty();
  T.project(mailOnly,compile(delivery));
  assert.equal(mailOnly.rows.length,1,'The authenticated sending side is preserved before API');
  assert.equal(mailOnly.income.rows.length,1,'A positively paired credit is preserved before API');
  const result=JSON.stringify(mailOnly);
  T.project(mailOnly,compile(delivery));
  assert.equal(JSON.stringify(mailOnly),result);
  T.project(mailOnly,compile([debit,credit]));
  assert.equal(mailOnly.rows.length,1);
  assert.equal(mailOnly.income.rows.length,1);
  assert.equal(mailOnly.income.rows[0].key,'external-mail|'+otherMail,'Later API preserves both original mail identities');
}
assert.equal(compile([pairedCredit]).length,0,'A credit without its documented debit cannot authenticate an owned source');
assert.equal(compile([{...sent,source:'UNVERIFIED'},pairedCredit]).length,0);
assert.equal(compile([{...sent,createsExpense:true},pairedCredit]).length,0);
assert.equal(compile([{...sent,feeCents:1},pairedCredit]).length,0);
const changedPerson=notices.map(row=>row.slice());changedPerson[1][8]='different-owner';
assert.equal(T.compile({ownAccounts:[sent,pairedCredit],notices:changedPerson}).filter(leg=>leg.direction==='CRDT').length,0);
const delayedCredit=notices.map(row=>row.slice());delayedCredit[1][1]='2030-04-18T10:05:00Z';
assert.equal(T.compile({ownAccounts:[sent,pairedCredit],notices:delayedCredit}).filter(leg=>leg.direction==='CRDT').length,0);
const thirdMail='3333333333333333',claimedCredit={...pairedCredit,key:'external-mail|'+thirdMail,sourceGmailMessageId:thirdMail};
assert.equal(T.compile({ownAccounts:[sent,pairedCredit,claimedCredit],notices:[...notices,[thirdMail,...notices[1].slice(1)]]})
  .filter(leg=>leg.direction==='CRDT').length,0,'Two credits claiming one debit remain ambiguous');
assert.equal(compile([debit,{...debit,amountCents:9900}]).length,0,'Conflicting bank identity must not be resolved by amount');
assert.equal(T.compile({technical:[{...debit,proof:undefined,transactionKind:undefined},
  {...credit,proof:undefined,transactionKind:undefined}],notices}).length,0,'Equal opposite amounts alone prove no own transfer');
const yearNotice=notice(mail,'R2','DBIT',8800);yearNotice[1]='2031-01-02T10:00:00Z';yearNotice[2]='2030-12-31';
const yearMail={...sent,date:'2030-12-31',bookingDate:''};
const yearAPI={...debit,date:'2030-12-31',bookingDate:'2031-01-02',key:'main|2031-01-02/801/1'};
const across={...empty(),existingRows:[{month:'2030-12'},{month:'2031-01'}]};
T.project(across,T.compile({ownAccounts:[yearMail],notices:[yearNotice]}));
T.project(across,T.compile({ownAccounts:[yearAPI],notices:[yearNotice]}));
assert.equal(across.rows.length,1);assert.equal(across.rows[0].date,'2030-12-31');assert.equal(across.rows[0].key,'external-mail|'+mail);
assert(!across.rows.some(r=>r.date.startsWith('2031-01')),'Later booking must not create another January transfer');
console.log('PASS: Select mail/API order, return trip, one effect per side, preserved decisions, and rejection of amount-only or conflicting identities');

(async()=>{
  const client=fs.readFileSync(require.resolve('../private-budget.js'),'utf8');
  const section=(start,end)=>client.slice(client.indexOf(start),client.indexOf(end,client.indexOf(start)));
  vm.runInContext(section('  async function verifiedInternalLegs(', '  async function readInternalLegs('),context);
  vm.runInContext(section('  function transferWritePaused(', '  async function stopReservedAssignment('),context);
  context.walletTransferAccounts={};
  const available=[{values:[]},{values:[]},{values:[]},{values:[['published']]}];
  let publication={ownAccounts:[],ownAccountRevision:'',ownAccountReviews:[{scope:'BALANCE_MODEL',reason:'BRAK_PLANU_ROCZNEGO'}]};
  context.readTransferPublication=async()=>publication;
  const deferred=await context.verifiedInternalLegs(available,[],[],{});
  assert.equal(deferred.partial,false,'A missing new-year balance model must preserve valid earlier-period assignments');
  assert.equal(deferred.ownAccountRevision,'','A deferred projection cannot authorize a U47 offset');
  assert.equal(context.transferWritePaused({transferEvidence:deferred},'external-mail|'+mail),false);
  publication={...publication,ownAccountReviews:[...publication.ownAccountReviews,{reason:'CONFLICTING_BANK_ID'}]};
  const conflicted=await context.verifiedInternalLegs(available,[],[],{});
  assert.equal(conflicted.partial,true,'A contradictory transaction source still pauses ambiguous assignment');
  assert.equal(context.transferWritePaused({transferEvidence:conflicted},'external-mail|'+mail),true);
  console.log('PASS: deferred annual balance projection preserves earlier assignments and keeps conflicting source protection');
})().catch(error=>{console.error(error);process.exitCode=1;});
