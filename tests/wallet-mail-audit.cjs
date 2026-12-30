'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const W = require('../wallet-evidence.js');
const date='2030-12-10', at='2030-12-10T10:00:00Z', now=Date.parse('2030-12-10T11:00:00Z');
const id=n=>n.toString(16).padStart(16,'0');
const notice=(n,account,direction,cents,balance,time=at)=>[id(n),time,date,'RACHUNEK',direction,account,cents,'PLN','','','','Fixture',balance,'OCZEKUJE NA POTWIERDZENIE API'];
const source=(raw)=>{const a=W.canonicalNotices(raw);return {messages:a.rows,balances:a.rows.map(r=>r.slice(12)),conflictAccounts:a.accounts,controls:[],refunds:[],repayments:[],trade:[],settlements:[]};};
const r5=(amount,raw,receipt)=>W.apply([{name:'Erste Multi oszczędnościowe · Saldo według budżetu',amount,currency:'PLN'}],[],null,source(raw),now,undefined,undefined,undefined,receipt).find(r=>r.name.startsWith('Erste Multi'));
const sender=notice(1,'R2','DBIT',1100000,5000), recv=notice(2,'R5','CRDT',1100000,1100000,'2030-12-10T10:01:00Z');
assert.equal(r5(11000,[sender]).amount,11000);
assert.match(r5(11000,[sender]).name,/Oczekuje na bezpośredni alert R5/);
assert.match(r5(11000,[sender,recv,recv]).name,/Zgodne z alertem R5/);
assert.equal(r5(11000,[sender,recv,recv]).amount,11000);
const debit=notice(3,'R5','DBIT',40000,1060000,'2030-12-10T10:02:00Z');
assert.equal(r5(10600,[sender,recv,debit]).amount,10600);
assert.match(r5(10600,[sender,recv,debit]).name,/Zgodne z alertem R5/);
assert.equal(r5(11000,[sender,recv,debit]).amount,11000,'direct alert must not overwrite accounting ledger');
assert.match(r5(11000,[sender,recv,debit]).name,/Różnica do uzgodnienia: 400,00/);
const late=notice(4,'R5','CRDT',500,undefined,'2030-12-10T10:03:00Z');
assert.match(r5(10605,[sender,recv,debit,late]).name,/Oczekuje na potwierdzenie późniejszej operacji/);
const conflicting=[...debit];conflicting[12]=1050000;
assert.equal(r5(10600,[recv,debit,conflicting]).sourceConflict,true);
assert.equal(r5(10600,[recv,debit,conflicting]).amount,10600);
assert.equal(r5(11000,[sender,recv,recv]).name,r5(11000,[sender,recv]).name);
console.log('PASS: R5 sender-only, both directions, duplicate delivery, mismatch without ledger overwrite, later movement and conflicting evidence');

// Exercise the real wallet shell and its global confirmed-write listener.
const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
const from=html.indexOf('let walletWriteRevision_='), to=html.indexOf('// The allocation view and the wallet view overlap.',from);
assert(from>=0&&to>from);
const build=new Function('document','window','navigator','localStorage','setInterval','clearInterval','MutationObserver','setBudgetTab_','privacyButton_','applyAmountPrivacy_','formatPLN','Intl','Date',"let activeView_='dashboard';"+html.slice(from,to)+';return openBalances_;');
class Element{constructor(){this.children=[];this.isConnected=true;this.dataset={};this.style={};this.classList={add(){}};this.textContent='';}
append(...x){this.children.push(...x)} prepend(...x){this.children.unshift(...x)} replaceChildren(...x){this.children=x.flatMap(n=>n.children||[n])} setAttribute(){} addEventListener(){}}
function fixture(rpc,storageData=new Map()){
  const nodes=new Map(), listeners=new Map(), events=[], app=new Element(), online={onLine:true};
  const storage={getItem:k=>storageData.get(k)||null,setItem:(k,v)=>storageData.set(k,v),removeItem:k=>storageData.delete(k)};
  Object.defineProperty(app,'innerHTML',{set(){for(const k of ['balances-status','balances-list','wallet-refresh'])nodes.set(k,new Element());}});nodes.set('app',app);
  const document={hidden:false,getElementById:k=>nodes.get(k),createElement:()=>new Element(),createDocumentFragment:()=>new Element(),addEventListener(){},removeEventListener(){}};
  const window={budgetViewerRole:'owner',scrollTo(){},budgetRpc:rpc,addEventListener:(k,fn)=>{if(!listeners.has(k))listeners.set(k,[]);listeners.get(k).push(fn);},removeEventListener(){},budgetPhoneWallet:(rows,stamp,status)=>events.push({amount:rows[0]?.amount,status})};
  const open=build(document,window,online,storage,()=>1,()=>{},class{observe(){} disconnect(){}},()=>{},()=>'',()=>{},n=>n.toFixed(2),Intl,Date);
  open(); return {storageData,nodes,events,online,fire:k=>{for(const fn of listeners.get(k)||[])fn();}};
}
const cache='budget-wallet-last-success-test-v1';
const data=amount=>({accounts:[{name:'Gotówka wspólna',amount,currency:'PLN'}],source:'workbook',readAt:new Date().toISOString()});
const tick=async()=>{for(let i=0;i<30;i++)await Promise.resolve()};
(async()=>{
 let resolve,calls=0;
 const f=fixture(()=>{calls++;return calls===1?new Promise(r=>resolve=r):Promise.resolve(data(490));});
 // The old response arrives after the confirmed write; it must never be shown or cached.
 f.storageData.set(cache,JSON.stringify({schema:1,...data(1090)}));
 f.fire('budget-assignment-saved');assert(!f.storageData.has(cache));
 resolve(data(1090));await tick();assert.equal(calls,2);assert.equal(f.events.at(-1).amount,490);
 assert(!f.events.some(x=>x.amount===1090&&x.status==='OK'));
 assert.equal(JSON.parse(f.storageData.get(cache)).accounts[0].amount,490);
 // Failed network read with a saved snapshot is explicitly stale, never current or zero.
 const fail=fixture(async()=>{throw Error('Network failed')},f.storageData);await tick();
 assert(fail.events.some(e=>e.status==='STALE'&&e.amount===490));
 assert.equal(fail.events.at(-1).status,'ERROR');assert.match(fail.nodes.get('balances-status').textContent,/to nie są bieżące salda/);
 // A further confirmed change invalidates even the restored previous snapshot.
 fail.fire('budget-assignment-saved');await tick();assert(!fail.storageData.has(cache));
 console.log('PASS: confirmed-write cache invalidation, stale in-flight response suppression, retry, network failure labelled stale');
})().catch(err=>{console.error(err);process.exitCode=1;});
