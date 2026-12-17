const a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8');
const section=(s,e)=>{const i=html.indexOf(s),j=html.indexOf(e,i);a(i>0&&j>i);return html.slice(i,j)};
const ctx=vm.createContext({window:{budgetViewerRole:'owner',familyPlanning:{read:async()=>({state:{plan:null}})}},BudgetPlan:{reservedSavings:()=>5},localStorage:{getItem:()=>null},activeView_:'savings',document:{documentElement:{classList:{contains:()=>false}}}});
vm.runInContext(section('function formatPLN(value)','function formatHistoryValue')+section('function escapeHtml(value)','\n    }')+'\n    }\n'+section("const reserveKey_=","window.addEventListener('budget-assignment-saved',()=>{"),ctx);
const now=Date.now(),data={readAt:new Date(now).toISOString(),walletVerified:true,accounts:[
 ['Konto oszczędnościowe · BO 30.11.2026',201.12],['Trade Republic · moje środki',100],['Trade Republic · środki taty',3000],['Trade Republic · razem',3100],
 ['Konto Julki',5000],['Karta kredytowa',9000],['Konto główne',8000],['Konto oszczędnościowe',900,'EUR']
].map(([name,amount,currency])=>({name,amount,currency}))};
const plan={target:30000,goals:[{name:'Urlop',cents:10000}]};
const calc=(d=data,p=plan)=>ctx.reserveEstimate_(d,p,now);
a.equal(calc().net,20112);a.equal(calc().shortfall,9888);a.equal(calc().liquid,30112);
a.equal(calc(data,{target:0,goals:[{cents:40000}]}).net,-9888);
for(const change of [{walletPartial:true},{walletFallback:true},{source:'workbook'},{walletVerified:false},{readAt:new Date(now-300001).toISOString()},{accounts:data.accounts.slice(1)},{accounts:[...data.accounts,data.accounts[1]]}])a.equal(calc({...data,...change}),null);
for(const [i,change] of [[0,{amount:null}],[1,{sourceConflict:true}],[0,{name:'Konto oszczędnościowe · różnica do uzgodnienia'}],[3,{amount:3099.99}],[2,{currency:'EUR'}]]){let copy=structuredClone(data);Object.assign(copy.accounts[i],change);a.equal(calc(copy),null)}
a.equal(ctx.reserveAmount_('1 234,56'),123456);a.equal(ctx.reserveAmount_('0.01'),1);
for(const v of ['-2','1.235','2e6',''])a.equal(ctx.reserveAmount_(v),null);
a.equal(ctx.reserveGoals_('{'),null);a.equal(ctx.reserveGoals_(JSON.stringify({...plan,goals:[...plan.goals,...plan.goals]})),null);
a.equal(ctx.reserveMonth_(new Date('2026-12-31T23:01Z')),'2027-01');
const groups=Object.fromEntries(['children','retirement','bonds','cash','investments'].map(k=>[k,{value:10}]));
const view=()=>ctx.reservePanel_({key:ctx.reserveMonth_(),groups});
a.match(view(),/Poduszka i cele/);ctx.window.budgetViewerRole='viewer';a.doesNotMatch(view(),/Poduszka i cele/);
ctx.window.budgetViewerRole='owner';
a.doesNotMatch(ctx.reservePanel_({key:'2000-01',groups}),/Poduszka i cele/);
(async()=>{
 let reads=0;ctx.window.budgetRpc=async()=>{reads++;return data};
 const body={},button={},panel={open:false,dataset:{period:ctx.reserveMonth_()},isConnected:true,querySelector:q=>q==='[data-buffer-body]'?body:button};
 await ctx.reserveOpen_(panel);a.equal(reads,0);
 panel.open=true;await Promise.all([ctx.reserveOpen_(panel),ctx.reserveOpen_(panel)]);a.equal(reads,1);
 a.match(body.innerHTML,/301,12/);await ctx.reserveOpen_(panel);a.equal(reads,1);
 await ctx.reserveOpen_(panel,true);a.equal(reads,2);
 console.log('PASS isolated PLN, goals, duplicate/conflict, privacy, calendar boundary and lazy wallet');
})().catch(e=>{console.error(e);process.exitCode=1});
