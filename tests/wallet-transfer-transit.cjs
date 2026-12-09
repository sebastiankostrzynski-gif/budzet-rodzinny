const assert=require('node:assert/strict');
const W=require('../wallet-evidence.js');

// Synthetic receipts: the sending account is debited in one refresh, the target receipt arrives later.
const day='2030-04-18',before='2030-04-18T11:00:00Z',sent='2030-04-18T11:01:00Z',received='2030-04-18T11:02:00Z';
const now=Date.parse('2030-04-18T11:03:00Z');
const oldId='1111111111111111',debitId='2222222222222222',creditId='3333333333333333',otherId='4444444444444444';
const targetBefore=[oldId,before,day,'RACHUNEK','CRDT','R2',10000,'PLN'];
const outgoing=[debitId,sent,day,'RACHUNEK','DBIT','R4',3750,'PLN'];
const incoming=[creditId,received,day,'RACHUNEK','CRDT','R2',3750,'PLN'];
const movement=[debitId,day,'R4 savings','R2 main',-37.50,'EMAIL_R4_R2','',''];
const sources={messages:[targetBefore,outgoing],balances:[[10000],[20000]],savings:[movement]};
const wallet=(input,base=137.50)=>W.apply([{name:'Konto główne',amount:base},{name:'Konto oszczędnościowe',amount:200}],
  [['konto wspólne',base]],null,input,now);
const main=(input,base)=>wallet(input,base)[0];
const snapshot=JSON.stringify(sources);

const first=main(sources);
assert.equal(first.amount,100,'Do not fabricate the target bank balance from the source debit');
assert.match(first.name,/18\.04\.2030, 13:00/,'Keep the older target bank receipt timestamp');
assert.match(first.name,/Po tym odczycie odebrano alert o własnym przelewie 37,50.*Oczekiwanie na potwierdzenie wpływu/);
assert.match(first.name,/Saldo według budżetu po tym przelewie wynosi 137,50/);
assert.doesNotMatch(first.name,/różnica do uzgodnienia/);
assert.equal(wallet(sources)[1].amount,200,'The source account uses its own receipt');
assert.deepEqual(main(sources),first,'Refreshing does not advance either bank receipt');
assert.equal(JSON.stringify(sources),snapshot,'Presentation does not mutate any transaction or decision');
assert.deepEqual(main({...sources,messages:[...sources.messages,outgoing],balances:[...sources.balances,[20000]],savings:[movement,movement]}),first);

const complete={...sources,messages:[...sources.messages,incoming],balances:[...sources.balances,[13750]],savings:[[...movement.slice(0,7),creditId]]};
assert.equal(main(complete).amount,137.50);
assert.doesNotMatch(main(complete).name,/Oczekiwanie|różnica do uzgodnienia/);
assert.deepEqual(main(complete),main(complete));
// A target receipt already includes the credit even if its ledger alias is published later.
assert.doesNotMatch(main({...complete,savings:[movement]}).name,/Oczekiwanie|różnica do uzgodnienia/);

const wrongAmount=[...movement];wrongAmount[4]=-36.50;
const wrongTarget=[...movement];wrongTarget[3]='R4 savings';
const conflictingRaw=[...outgoing];conflictingRaw[6]=3650;
const beforeReceipt=[...outgoing];beforeReceipt[1]='2030-04-18T10:59:00Z';
const future=[...outgoing];future[1]='2030-04-18T11:04:00Z';
for(const input of [
  {...sources,savings:undefined},
  {...sources,savings:[wrongAmount]},
  {...sources,savings:[wrongTarget]},
  {...sources,savings:[movement,wrongAmount]},
  {...sources,messages:[...sources.messages,conflictingRaw]},
  {...sources,messages:[targetBefore]},
  {...sources,messages:[targetBefore,beforeReceipt]},
  {...sources,messages:[targetBefore,future]},
  {...sources,savings:[[...movement.slice(0,7),creditId]]}
]){
  const output=main(input);
  assert.equal(output.amount,100);
  assert.match(output.name,/różnica do uzgodnienia/,'Ambiguous or missing evidence must not explain a balance difference');
  assert.doesNotMatch(output.name,/Oczekiwanie na potwierdzenie wpływu/);
}
assert.match(main(sources,140).name,/różnica do uzgodnienia/,'A proven transfer cannot hide an unrelated residual difference');

const otherDebit=[otherId,'2030-04-18T11:01:30Z',day,'RACHUNEK','DBIT','R4',1230,'PLN'];
const otherMovement=[otherId,day,'R4 savings','R2 main',-12.30,'EMAIL_R4_R2','',''];
const multiple=main({...sources,messages:[...sources.messages,otherDebit],balances:[...sources.balances,[18770]],savings:[movement,otherMovement,movement]},149.80);
assert.equal(multiple.amount,100);
assert.match(multiple.name,/Po tym odczycie odebrano alerty o przelewach własnych na łączną kwotę 49,80/);
assert.doesNotMatch(multiple.name,/różnica do uzgodnienia/);

// The same rule works when the savings account is the target.
const reverseSources={messages:[
  [oldId,before,day,'RACHUNEK','CRDT','R4',20000,'PLN'],
  [debitId,sent,day,'RACHUNEK','DBIT','R2',3750,'PLN']
],balances:[[20000],[6250]],savings:[[debitId,day,'R2 main','R4 savings',37.50,'EMAIL_R2_R4','','']]};
const reverse=W.apply([{name:'Konto główne',amount:62.50},{name:'Konto oszczędnościowe',amount:237.50}],
  [['konto wspólne',62.50]],null,reverseSources,now);
assert.equal(reverse[0].amount,62.50);
assert.equal(reverse[1].amount,200);
assert.match(reverse[1].name,/Po tym odczycie odebrano alert o własnym przelewie 37,50/);
assert.match(reverse[1].name,/Saldo według budżetu po tym przelewie wynosi 237,50/);
assert.doesNotMatch(reverse[1].name,/różnica do uzgodnienia/);
console.log('PASS: debit-first own transfer keeps bank amount and time, explains exact transit, converges on credit, and preserves real discrepancies');
