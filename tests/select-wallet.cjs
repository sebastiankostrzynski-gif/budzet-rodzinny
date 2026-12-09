'use strict';
const assert=require('node:assert/strict'),W=require('../wallet-evidence.js');
const at='2030-12-10T10:00:00Z',now=Date.parse('2030-12-10T11:00:00Z'),id=n=>n.toString(16).padStart(16,'0');
const notice=(n,account,direction,cents,balance,time,party='owned-account-proof')=>[id(n),time,'2030-12-10','RACHUNEK',direction,account,cents,'PLN','owner',direction==='DBIT'?party:'','title','Account movement',balance,'OCZEKUJE NA POTWIERDZENIE API'];
const empty={messages:[],balances:[],savings:[],controls:[],refunds:[],repayments:[],trade:[],settlements:[]};
function sources(messages=[],legs=[],patch={}){
 const proof={schema:'SELECT_BALANCE_PROJECTION_V1',revision:'synthetic-revision',month:'2030-12',opening:{day:'2030-11-30',cents:0,source:'WORKBOOK_OPENING_UNCONFIRMED'},model:{r3Cents:0},pending:{ownCents:0,ownLegCount:0,proofs:[]},reviews:[],...patch};
 return {...empty,messages,balances:messages.map(r=>r.slice(12)),select:[[proof.schema,'R3 model PLN','R3 source UTC','R3 source kind','R2 own delta PLN','Own transit grosze','Proof JSON','Published UTC'],['2030-12',proof.model.r3Cents/100,at,'MODEL_OPENING',0,proof.pending.ownCents,JSON.stringify(proof),at],[],['key','date','account','direction','cents','mail','api','peer','proof','received'],...legs]};
}
const select=(s,amount=0)=>W.apply([{name:'Konto główne',amount:200},{name:'Select',amount}],[['konto wspólne',200]],null,s,now).find(r=>r.name.startsWith('Select'));
let s=sources(),row=select(s);assert.equal(row.amount,0);assert.match(row.name,/Saldo według budżetu/);assert.match(row.name,/Oczekiwanie na bankowe potwierdzenie/);assert(!row.name.includes('Saldo potwierdzone'));
const sender=notice(1,'R2','DBIT',8800,11200,'2030-12-10T10:01:00Z');
const leg=['external-mail|'+id(1),'2030-12-10','R2','DBIT',8800,id(1),'','R3','ERSTE_OWN_R2_R3_V1',sender[1]];
s=sources([sender],[leg],{pending:{ownCents:-8800,ownLegCount:1,proofs:[leg[0]]}});row=select(s);assert.equal(row.amount,0);assert.match(row.name,/Oczekiwanie na potwierdzenie wpływu/);assert(!row.name.includes('różnica'));
const sender2=notice(6,'R2','DBIT',8800,2400,'2030-12-10T10:01:02Z');
const leg2=[...leg];leg2[0]='external-mail|'+id(6);leg2[5]=id(6);leg2[9]=sender2[1];
s=sources([sender,sender2],[leg,leg2],{pending:{ownCents:-8800,ownLegCount:1,proofs:[leg[0],leg2[0]],
  groups:[{from:'R2',to:'R3',date:'2030-12-10',amountCents:8800,identityHash:'title',missingCreditCount:1}]}});
row=select(s);assert.match(row.name,/88,00/);assert(!row.name.includes('176,00'));
const credit=notice(2,'R3','CRDT',8800,8800,'2030-12-10T10:02:00Z');
s=sources([credit]);row=select(s,0);assert.equal(row.amount,88);assert.match(row.name,/Saldo po operacji z alertu Erste/);assert.match(row.name,/10\.12\.2030, 11:02/);assert(!/konto oszczędnościowe/.test(row.name));
const expense=notice(3,'R3','DBIT',1700,7100,'2030-12-10T10:03:00Z','external-recipient');
s=sources([credit,expense]);row=select(s,71);assert.equal(row.amount,71);assert(!row.name.includes('różnica'));
const debit=notice(4,'R3','DBIT',7100,0,'2030-12-10T10:04:00Z');s=sources([credit,expense,debit]);row=select(s,0);assert.equal(row.amount,0);assert.match(row.name,/11:04/);
// An API checkpoint separates accounting balance from available funds, with its own time.
s=sources([],[],{model:{r3Cents:8800}});s.select[2]=['R3_BANK_API_V1','2030-12-10T10:05:00Z',88,70,'2030-12-10','','Verified synthetic account identity'];row=select(s,88);assert.equal(row.amount,70);assert.match(row.name,/Dostępne środki według Erste/);assert.match(row.name,/Saldo księgowe wynosi 88/);assert.match(row.name,/11:05/);
// Later mail wins; an older API reply never erases a later authenticated receipt.
s.messages=[notice(5,'R3','CRDT',1000,8000,'2030-12-10T10:06:00Z')];s.balances=s.messages.map(r=>r.slice(12));row=select(s,80);assert.equal(row.amount,80);assert.match(row.name,/11:06/);assert(!row.name.includes('Dostępne środki według Erste'));
for(let i=0;i<2;i++)assert.equal(JSON.stringify(select(s,80)),JSON.stringify(row));
console.log('PASS Select model provenance, sender-first without invented credit, credit/expense/debit mail balances, timestamped ITAV vs ITBD, API/mail ordering and retry.');
