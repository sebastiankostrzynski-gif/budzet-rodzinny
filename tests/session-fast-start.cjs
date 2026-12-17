'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const content=fs.readFileSync('private-budget.js','utf8');
const html=fs.readFileSync('index.html','utf8');
const sw=fs.readFileSync('sw.js','utf8');
const phone=fs.readFileSync('phone-client.js','utf8');

function portion(start,end){
 const a=content.indexOf(start),b=content.indexOf(end,a);
 assert(a>=0&&b>a,'Missing code section '+start);
 return content.slice(a,b);
}
const auth=portion("  const sessionKey = 'budget-google-session-v1';","  // Opt-in, owner-only, local diagnostics.");
function kv(initial={}){
 const m=new Map(Object.entries(initial));
 return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),has:k=>m.has(k)};
}
const local=kv({'budget-verified-test-file-v1':'test','budget-google-account-hint-v1':'owner@example.com'}),session=kv();
let message='',disabled=false;
const switchAccount={hidden:true,disabled:false},button={textContent:'',disabled:false};
const gate={hidden:true,querySelector:q=>q==='[data-switch-account]'?switchAccount:null};
const document={documentElement:{classList:{add(){}}}};
const window={budgetViewerRole:'owner',dispatchEvent(e){this.lastEvent=e.type}};
let token='still-valid',expires=Date.now()+240000,client={};
const mockFetch=async()=>({ok:true,json:async()=>({email:'verified@example.com',email_verified:true})});
const create=new Function('document','window','localStorage','sessionStorage','gate','button','status','testFileId','verifiedKey','fetch','initialToken','initialExpires','client',
  'let token=initialToken,expires=initialExpires;\n'+auth+
  '\nreturn {accountHint,sessionValid,rememberAccountHint,lock,clearSession,restoreSession,rememberSession,getToken:()=>token};');
const state=create(document,window,local,session,gate,button,{set textContent(v){message=v}},'test','budget-verified-test-file-v1',
 mockFetch,token,expires,client);
assert.equal(state.sessionValid(),true);
assert.equal(state.accountHint(),'owner@example.com');
state.rememberSession();assert(session.has('budget-google-session-v1'));
state.lock('Chwilowa awaria');
assert.equal(window.lastEvent,'budget-reserve-lock');
assert.equal(button.textContent,'Ponów otwarcie budżetu');
assert.equal(switchAccount.hidden,false);
state.clearSession();
assert(!session.has('budget-google-session-v1'),'explicit clear removes session token');
assert(local.has('budget-google-account-hint-v1'),'account hint should not be confused with bearer token');
const noHintLocal=kv({'budget-verified-test-file-v1':'test'});
const newState=create(document,window,noHintLocal,kv(),gate,button,{set textContent(v){message=v}},'test','budget-verified-test-file-v1',
 mockFetch,'still-valid',Date.now()+240000,client);
newState.rememberAccountHint();
assert(content.includes("identity.email_verified!==true"),'only verified Google identity becomes a hint');
assert(content.includes("token!==issued"),'old responses must not overwrite newer sign-ins');
assert(content.includes('const options={prompt:remembered()?'));
assert(content.includes('if(hint && remembered())options.login_hint=hint;'));
assert(content.includes('if(sessionValid() && remembered())'));
assert(content.includes('client.requestAccessToken(options);'));
assert(content.includes('client.requestAccessToken({prompt:\'select_account\'});'));
assert(!content.includes("showBudget().catch(err=>{clearSession();token='';report(err);})"));
assert(content.includes('const session=token'));
const single=portion('  let openingPromise;','  async function showBudget()');
let calls=0,resolve;
const deferred=new Promise(r=>resolve=r);
const once=new Function('showBudget',
  single+'\nreturn openBudgetOnce;')(()=>{calls++;return deferred;});
(async()=>{
 const a=once(),b=once();
 assert.equal(a,b,'two simultaneous startups must share one request');
 assert.equal(calls,1);
 resolve('ok');
 await Promise.all([a,b]);
 await Promise.resolve();
 await once();
 assert.equal(calls,2,'next retry starts a new request only after completion');
 assert(content.includes('},1500);'),'queue read must be deferred past first paint');
 assert(html.includes('data-switch-account hidden'),'explicit user account choice');
 const build=phone.match(/const build='([^']+)'/)[1];
 assert(sw.includes("const SHELL_CACHE = 'budzet-rodzinny-shell-"+build+"'"));
 const year=new Date().getFullYear(),month=new Date().getMonth()+1;
 const args=[year,month], period=year+'-'+String(month).padStart(2,'0');
 const dashboard={year,monthNumber:month,categories:[],sync:{dayKey:period+'-01'}};
 const entry={timestamp:Date.now()-86400000,data:dashboard};
 const startup=portion('  function savedOpeningDashboard(', '  function report(error)');
 function harness(last,months,role='viewer'){
   const local=kv({'cache':'test','budzet-last-dashboard-v1':JSON.stringify(last),
     'budzet-month-dashboard-cache-v1':JSON.stringify({schema:1,cache:months})});
   const calls=[],view={},status={};
   const open=new Function('localStorage','window','rpc','status',`
     const testFileId='test',cacheKey='cache',verifiedKey='verified';
     let token='fixture';
     const sessionValid=()=>true,remembered=()=>true,rememberAccountHint=()=>{};
     const BudgetPlan={canRestore:()=>true};
     const checkedDashboard=async d=>d;
     const startBudgetApp=()=>{window.opened=true;},scheduleExpenseCountWarmup=()=>{};
     `+startup+';return showBudget;')(local,view,async(method,params)=>{
       calls.push(method);
       if(method==='getViewerRole')return role;
       assert.equal(method,'getBudgetStartup');assert.deepEqual(params,args);
       return {role,dashboard};
     },status);
   return {calls,view,open};
 }
 const empty=harness(null,{});
 await empty.open();assert.deepEqual(empty.calls,['getBudgetStartup']);
 assert.equal(empty.view.budgetOpeningDashboard.data,dashboard);
 for(const sample of [harness(entry,{}),harness(null,{[period]:entry})]){
   await sample.open();assert.deepEqual(sample.calls,['getViewerRole']);
   assert.deepEqual(sample.view.budgetOpeningDashboard,entry);
   assert.equal(sample.view.budgetStartupSnapshot,undefined);
 }
 const expired=harness({...entry,timestamp:Date.now()-40*86400000},{});
 await expired.open();assert.deepEqual(expired.calls,['getBudgetStartup']);
 for(const last of [null,entry]){
   const denied=harness(last,{},'denied');
   await assert.rejects(denied.open(),/dostępu/);
   assert.equal(denied.view.opened,undefined);
 }
 console.log('PASS: session renewal, role-gated snapshots, single-flight cold start, month cache fallback, and matching shell version.');
})().catch(err=>{console.error(err);process.exitCode=1;});
