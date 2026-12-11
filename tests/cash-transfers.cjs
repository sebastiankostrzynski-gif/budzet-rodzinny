'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {compile,project}=vm.runInNewContext(fs.readFileSync(require.resolve('../internal-transfers.js'),'utf8')+'\nBudgetTransfers');
const date='2032-01-31',bookingDate='2032-02-01',cents=8200;
const serial=Date.parse(date)/86400000+25569;
const id=i=>i.toString(16).padStart(16,'0'),bank=i=>'fixture|'+bookingDate+'/700/'+i;
const alert=i=>[id(i),serial,cents,'R2'];
const notice=(i,kind='RACHUNEK',blank=false,confirmed=false)=>[
  id(i),'',date,kind,blank?'':'DBIT',blank?'':'R2',cents,'PLN','','','','','',
  confirmed?'POTWIERDZONE W API':'ŚLAD W REJESTRZE',confirmed?bank(i):'Alerty bankomatowe TEST'
];
const settlement=i=>({key:bank(i),source:'API',account:'R2',currency:'PLN',direction:'DBIT',bookingDate,
  transactionKind:'ATM_SETTLEMENT',relatedCashEmailId:id(i),amountCents:cents,createsExpense:false});
const stale=i=>({key:'bank-n26|'+bank(i),date:bookingDate,currency:'PLN',amountCents:cents,accountLabel:'R2'});
const state=(rows=[])=>({existingRows:[{month:date.slice(0,7)}],rows,income:{rows:[]}});
const cashAlerts=[1,2,3,4,5].map(alert),notices=[notice(1),notice(2),notice(3),notice(4,'GOTÓWKA',true),notice(5,'GOTÓWKA')];
const source={cashAlerts,notices},all={...source,technical:[1,2,3,4,5].map(settlement)};
const view=state();
project(view,compile(source));
assert.equal(view.rows.length,5,'Distinct authenticated messages can have identical dates and amounts');
const firstKeys=view.rows.map(r=>r.key);
assert.equal(view.income.rows.length,0);
assert(view.rows.every(r=>r.description==='Wypłata z bankomatu' && r.internalTransfer.includes('Gotówka wspólna') &&
  r.postedEvidence.status==='SETTLED_INTERNAL_TRANSFER' && !r.decision));
view.rows.push(stale(5),stale(7));
project(view,compile(all));
const replay=JSON.stringify(view);
project(view,compile({...all,cashAlerts:[...cashAlerts,alert(1)],notices:[...notices,notice(2)],technical:[...all.technical,settlement(3)]}));
assert.equal(JSON.stringify(view),replay);
assert.equal(view.rows.length,6,'A stale bank copy folds into its matching mail and an unrelated expense survives');
assert.equal(view.rows.filter(r=>r.internalTransfer && r.date===date && firstKeys.includes(r.key)).length,5);
assert(!view.rows.find(r=>r.key===stale(7).key).internalTransfer);
const older=state([stale(5)]);
project(older,compile(all),false);
assert.equal(older.rows.length,1);
assert.equal(older.rows[0].date,date,'A later booking must preserve the withdrawal date');
assert.equal(older.rows[0].key,stale(5).key);
assert(older.rows[0].internalTransfer);
const base={cashAlerts:[alert(1)],notices:[notice(1)]};
for(const link of [
  {notices:[notice(1,'RACHUNEK',false,true)]},
  {movements:[[id(1),serial,'DBIT',cents,bank(1)]]},
  {technical:[settlement(1)]},
  {confirmations:[{key:bank(1),gmailMessageId:id(1),amountCents:cents,bookingDate}]}
]){
  const legs=compile({...base,...link});
  assert.equal(legs.length,1);
  assert(legs[0].ids.has('bank-n26|'+bank(1)));
  const saved=state([{...stale(1),decision:{target:'saved'}}]),before=JSON.stringify(saved);
  project(saved,legs);
  assert.equal(JSON.stringify(saved),before);
}
const booked=notice(8,'GOTÓWKA',true,true);
booked[2]=bookingDate;booked[14]=bank(1);
const late=compile({...base,notices:[notice(1,'GOTÓWKA',true),booked],technical:[settlement(1)]});
assert.equal(late.length,1,'A separate settlement notification is not a second withdrawal');
assert(late[0].ids.has('external-mail|'+id(8)));
assert(late[0].ids.has('external-mail|'+id(1)));
for(const invalid of [
  {cashAlerts:[]},{notices:[]},{cashAlerts:[alert(1),[id(1),serial,cents+1,'R2']]},
  {notices:[notice(1,'RACHUNEK',true)]},{notices:[notice(1),notice(1,'KARTA')]},
  {notices:[notice(1,'GOTÓWKA',true),booked],technical:[{...settlement(1),feeCents:1}]},
  {technical:[settlement(1),{...settlement(1),key:bank(2)}]},
  {technical:[settlement(1)],movements:[[id(1),date,'DBIT',cents,bank(2)]]},
  {technical:[settlement(1),{...settlement(2),key:bank(1)}]},
  ...[{currency:'EUR'},{account:'R1'},{direction:'CRDT'},{amountCents:cents+1},{createsExpense:true}].map(patch=>({technical:[{...settlement(1),...patch}]}))
])assert.equal(compile({...base,...invalid}).length,0,'Conflicting identities must not be auto-merged');
console.log('PASS: cash transfers, repeated amounts, late confirmed aliases, month boundary, replay and conflicting evidence.');
const labelled=notice(1);
labelled[1]=date+'T08:05:06.000Z';
labelled[11]='Wypłata BLIK z bankomatu';
const timed=state();
project(timed,compile({...base,notices:[labelled]}));
assert.match(timed.rows[0].description,/BLIK z bankomatu · alert 09:05:06/);
