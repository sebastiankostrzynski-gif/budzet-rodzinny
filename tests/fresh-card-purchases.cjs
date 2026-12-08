const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const code=fs.readFileSync('private-budget.js','utf8');
const env=vm.createContext({});
for(const [start,end] of [['  function r2Day(','  function ikzeAddress('],['  function mergeCurrentCardPurchases(','  function includeExternalDebitExceptions(']]){
  vm.runInContext(code.slice(code.indexOf(start),code.indexOf(end)),env);
}

const id='a0a0a0a0a0a0a0a0', day='2025-03-08', key='alerty24-queue|'+id;
const proof={key,originKey:'gmail-alerty24|'+id,source:'ALERTY24_EMAIL',accountLabel:'R1',
  originGroup:'cardCandidates',direction:'DBIT',currency:'PLN',gmailMessageId:id,transactionDate:day,
  amountCents:3499,reconciliationStatus:'AUTORYZACJA_OCZEKUJACA',counterpartyName:'Sklep testowy'};
const notice=[id,'',day,'KARTA','','',3499,'PLN'];
const control=[id,'',day,3499,'R1','DO PRZYPISANIA'];
const fresh=()=>({rows:[],existingRows:[{month:'2025-03'}]});
const run=(data,p=[proof],c=[control],n=[notice],credits=[],cash=[],transfers=[],jobs=new Map(),ledger=[])=>{
  env.mergeCurrentCardPurchases(data,{cashAlerts:cash,notices:n,cardBookings:ledger},p,c,credits,transfers,jobs);
  return data.rows;
};
const d=fresh();
assert.equal(run(d)[0].key,key);
assert.equal(run(d).length,1);
assert.equal(d.rows[0].freshCardPurchase,true);
for(const change of [{source:'BANK_API'},{direction:'CRDT'},{transactionDate:'2025-02-28'},
  {accountLabel:'R2'},{currency:'EUR'},{reconciliationStatus:'WYJĄTEK'},{originGroup:''},
  {originKey:'innny'},{counterpartyName:'Revolut'},{counterpartyName:'ATM 100'},
  {amountCents:3498},{counterpartyName:''}]){
  assert.equal(run(fresh(),[{...proof,...change}]).length,0,JSON.stringify(change));
}
for(const args of [[[proof,proof]],[[],[control]],[[proof],[]],[[proof],[control],[]],[[proof],[control,control]],
  [[proof],[control],[notice,notice]],[[proof],[control],[notice],null],[[proof],[control],[notice],[{id}]],
  [[proof],[control],[notice],[],[[id,'',3499]]],[[proof],[control],[notice],[],[],[{aliases:new Set([key])}]],
  [[proof],[Object.assign([...control],{5:'ZAKSIĘGOWANA'})]],[[proof],[control],[Object.assign([...notice],{3:'RACHUNEK'})]]]){
  assert.equal(run(fresh(),...args).length,0);
}
const bankId='synthetic|2025-03-10/100/1',bank='bank-n26|'+bankId;
const confirmed={...proof,apiMatchedKey:bankId,reconciliationStatus:'POTWIERDZONE_API'};
const linked=Object.assign([...control],{8:bankId});
d.rows.push({...d.rows[0],key:bank});
const jobs=new Map([[bank,{result:'OK'}]]);
assert.equal(run(d,[confirmed],[linked],[notice],[],[],[],jobs).length,1);
assert.equal(d.rows[0].key,key);
assert.equal(jobs.get(key).result,'OK');
d.rows[0].decision={action:'EXISTING_ROW',targetManualKey:'test'};
assert.equal(run(d,[confirmed],[linked])[0].decision.targetManualKey,'test');
const collision=Object.assign([...linked],{0:'b1b1b1b1b1b1b1b1'});
assert.equal(run(fresh(),[confirmed],[linked,collision]).length,0);
assert.equal(run(fresh(),[confirmed],[Object.assign([...linked],{8:'other'})]).length,0);
assert.equal(run(fresh(),[confirmed],[linked],[notice],[],[],[],new Map(),[[bankId]]).length,0);
console.log('Verified card holds remain assignable once before queue publication and after bank confirmation.');
