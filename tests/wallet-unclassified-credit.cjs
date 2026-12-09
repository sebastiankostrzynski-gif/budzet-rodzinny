const assert=require('node:assert/strict');
const W=require('../wallet-evidence.js');

const date='2030-04-18',now=Date.parse('2030-04-18T11:03:00Z');
const prior=['1111111111111111','2030-04-18T11:00:00Z',date,'RACHUNEK','DBIT','R2',1100,'PLN','','','','Purchase',10000,'POTWIERDZONE W API','bank-proof',''];
const credit=['2222222222222222','2030-04-18T11:01:00Z',date,'RACHUNEK','CRDT','R2',3750,'PLN','party-proof','','title-proof','Przelew przychodzący',13750,'OCZEKUJE NA POTWIERDZENIE API','',''];
const make=rows=>({messages:rows,balances:rows.map(r=>r.slice(12)),savings:[]});
const input=make([prior,credit]);
const apply=(sources,base=100,receipt)=>W.apply([{name:'Konto główne',amount:base},{name:'Konto oszczędnościowe',amount:200}],
  [['konto wspólne',base]],null,sources,now,receipt);
const main=(sources,base,receipt)=>apply(sources,base,receipt)[0];
const before=JSON.stringify(input);
const shown=main(input);
assert.equal(shown.amount,137.50,'Keep the actual R2 bank receipt; do not infer the sender account');
assert.match(shown.name,/Saldo w budżecie: 100,00/);
assert.match(shown.name,/różnica względem alertu: 37,50.*do uzgodnienia/);
assert.match(shown.name,/Wpływ 37,50.*potwierdzony alertem 18\.04\.2030, 13:01 oczekuje na identyfikację/);
assert.doesNotMatch(shown.name,/przelew własny|oszczędności|R4/,'An unclassified credit has no inferred source account');
assert.equal(apply(input)[1].amount,200);
assert.deepEqual(main(input),shown);
assert.equal(JSON.stringify(input),before,'The label must not mutate receipts, balances or decisions');
assert.deepEqual(main(make([prior,credit,credit.slice()])),shown,'Duplicate delivery has one annotation');
const paired={...input,savings:[['4444444444444444',date,'R4 savings','R2 main',-37.50,'EMAIL_R4_R2','',credit[0]]]};
assert.doesNotMatch(main(paired).name,/oczekuje na identyfikację/,'A dedicated confirmed pair outranks an older raw notice status');

// Even when the amount happens to match a pending credit, it is not proof of the whole model delta.
assert.match(main(input,99.25).name,/różnica względem alertu: 38,25.*do uzgodnienia/);
assert.match(main(input,150).name,/różnica względem alertu: -12,50.*do uzgodnienia/);
assert.doesNotMatch(main(input,137.50).name,/różnica|identyfikację/,'No manufactured mismatch when the model already agrees');
const debit=['3333333333333333','2030-04-18T11:02:00Z',date,'RACHUNEK','DBIT','R2',1100,'PLN','','','','Independent expense',12650,'OCZEKUJE NA POTWIERDZENIE API','','3333333333333333'];
const later=main(make([prior,credit,debit]),89);
assert.equal(later.amount,126.50,'The independent later expense still reduces the bank balance');
assert.match(later.name,/różnica względem alertu: 37,50.*do uzgodnienia/);
assert.match(later.name,/Wpływ 37,50.*oczekuje na identyfikację/);

for(const change of [
  r=>{r[13]='';},
  r=>{r[13]='POTWIERDZONE W API';},
  r=>{r[14]='bank-proof';},
  r=>{r[15]=r[0];},
  r=>{r[9]='known-source-account';},
  r=>{r[11]='External merchant';},
  r=>{r[6]=37.5;}
]){
  const other=credit.slice();change(other);
  const result=main(make([prior,other]));
  assert.doesNotMatch(result.name,/oczekuje na identyfikację/,'Only an explicit consistent unclassified receipt earns the annotation');
  assert.match(result.name,/różnica do uzgodnienia/);
}
const disagreement=credit.slice();disagreement[6]=3700;
assert.doesNotMatch(main(make([prior,credit,disagreement])).name,/oczekuje na identyfikację/,'Conflicting same-ID sources are never explained by amount');
const old=credit.slice();old[2]='2030-04-17';old[1]='2030-04-17T11:01:00Z';
assert.doesNotMatch(main(make([old,prior])).name,/oczekuje na identyfikację/,'An old unresolved receipt is not attached to a newer-day balance');
const missing=make([prior,credit]);missing.balances[1]=[13750];
assert.doesNotMatch(main(missing).name,/oczekuje na identyfikację/,'A missing classification read does not prove a pending credit');
const owner={owner:true,at:now,cents:13750,available:137.50};
assert.doesNotMatch(main(input,100,owner).name,/oczekuje na identyfikację/,'Do not mix an owner snapshot with an older unresolved mail');
console.log('PASS: an authenticated unclassified R2 credit is explained neutrally, retains the exact unresolved difference, and never invents R4 or hides an independent expense');
