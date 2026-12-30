'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const source=fs.readFileSync('index.html','utf8');
const start=source.indexOf('let walletWriteRevision_=');
const end=source.indexOf('// The allocation view and the wallet view overlap.',start);
assert(start>=0&&end>start,'wallet function must be present in published HTML');
const build=new Function('document','window','navigator','localStorage','setInterval','clearInterval','MutationObserver',
  'setBudgetTab_','privacyButton_','applyAmountPrivacy_','formatPLN','Intl','Date',
  "let activeView_='dashboard';"+source.slice(start,end)+";return openBalances_;");
const saved=new Map(),storage={getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,String(v))};
class Element {
  constructor(name){this.name=name;this.children=[];this.isConnected=true;this.className='';
    this.dataset={};this.style={};this.textContent='';this.attrs={};
    this.classList={add(){},remove(){},contains(){return false}};}
  append(...items){this.children.push(...items)}
  prepend(...items){this.children.unshift(...items)}
  replaceChildren(...items){this.children=items.flatMap(item=>item?.children??[item])}
  setAttribute(key,value){this.attrs[key]=value}
  addEventListener(){}
}
function fixture(handler,fallback){
  const nodes=new Map(),app=new Element('app');
  Object.defineProperty(app,'innerHTML',{set(){
    nodes.set('balances-status',new Element('status'));
    nodes.set('balances-list',new Element('list'));
    nodes.set('wallet-refresh',new Element('button'));
  }});
  nodes.set('app',app);
  const document={hidden:false,getElementById:id=>nodes.get(id),createElement:type=>new Element(type),
    createDocumentFragment:()=>new Element('fragment'),addEventListener(){},removeEventListener(){}};
  const events=[];
  const window={budgetViewerRole:'owner',scrollTo(){},budgetRpc:handler,
    budgetReadWalletFallback:fallback,
    budgetPhoneWallet:(rows,stamp,status)=>events.push({status,count:rows.length}),
    addEventListener(){},removeEventListener(){}};
  build(document,window,{onLine:true},storage,()=>1,()=>{},class{observe(){}disconnect(){}},
    ()=>{},()=>'',()=>{},n=>n.toFixed(2),Intl,Date)();
  return {nodes,events};
}
async function settle(){for(let i=0;i<30;i++)await Promise.resolve()}
const accounts=[{name:'Konto główne',amount:123.45,currency:'PLN'},
  {name:'Konto oszczędnościowe',amount:456.78,currency:'PLN'}];
const at=new Date().toISOString();
const fail=async()=>{throw Error('Network failed')};
const good=async()=>({accounts,readAt:at,source:'workbook'});
(async()=>{
  let t=fixture(async()=>({...await good(),walletPartial:true}),good);
  await settle();
  assert.equal(t.nodes.get('balances-list').children.length,1);
  assert.match(t.nodes.get('balances-status').textContent,/Częściowy odczyt z arkusza/);
  assert(t.events.some(e=>e.status==='PARTIAL'&&e.count===2));
  t=fixture(fail,fail);
  await settle();
  assert.equal(t.nodes.get('balances-list').children.length,1,'last good balances must survive cold refresh failure');
  assert.match(t.nodes.get('balances-status').textContent,/to nie są bieżące salda/);
  assert(t.events.some(e=>e.status==='STALE'&&e.count===2));
  t=fixture(good,fail);
  await settle();
  assert.equal(t.nodes.get('balances-list').children.length,1);
  assert(t.events.some(e=>e.status==='OK'&&e.count===2));
  console.log('PASS: wallet partial verified read, retained stale values on reboot, subsequent successful refresh.');
})().catch(err=>{console.error(err);process.exitCode=1;});
