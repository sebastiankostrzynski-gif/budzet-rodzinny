const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx=vm.createContext({window:{budgetViewerRole:'owner'},localStorage:{getItem:()=>null,setItem(){}},document:{dispatchEvent(){}},Event:class{}});
const plan=vm.runInContext(fs.readFileSync('budget-plan.js','utf8')+'\nBudgetPlan',ctx);
const rows=()=>Array.from({length:41},()=>({values:[{}]}));
const set=(rows,n,x)=>rows[n-4]={values:[{effectiveValue:{numberValue:x}}]};
const fixture=()=>{
 const p=rows(),a=rows(),d={year:2026,monthNumber:12,isCurrentMonth:true,isClosedMonth:false,wydatki:28000,wolneSrodki:10000,financialFlows:{savings:0},fundsBasis:{version:1,cents:1000000,forecastCents:0}};
 for(const r of [p,a])set(r,4,46357);
 set(p,5,38000);set(p,14,10000);set(p,15,30500);set(p,26,40500);
 set(a,14,11000);set(a,15,17000);set(a,26,28000);
 d.monthSummary=plan.readMonthSummary(d,p,a);return {p,a,d};
};
let {d}=fixture();assert.equal(plan.monthOutlook(d).result,-350000);assert.equal(plan.monthOutlook(d).remaining,1350000);
assert.match(plan.monthSummaryHtml(d),/is-negative/);assert.match(plan.monthSummaryHtml(d),/Do pokrycia z oszczędności/);
assert.doesNotMatch(plan.monthSummaryHtml(d),/<details[^>]+ open/);
for(const flow of [-2500,0,2900])assert.equal(plan.monthOutlook({...d,financialFlows:{savings:flow},wolneSrodki:10000-flow}).result,-350000);
plan.remember({revision:1,entries:[{id:'save',source:'2026-12',kind:'save',cents:100000},{id:'carry',source:'2026-11',target:'2026-12',kind:'carry',cents:30000}]});
assert.equal(plan.monthOutlook(d).result,-320000); // Saving isn't another cost, confirmed carry is available.
plan.remember({revision:2,entries:[]});
let positive={...d,fundsBasis:{version:1,cents:1600000,forecastCents:0}};
assert.equal(plan.monthOutlook(positive).result,250000);assert.match(plan.monthSummaryHtml(positive),/is-positive/);
assert.match(plan.monthSummaryHtml({...d,fundsBasis:{version:1,cents:1350000,forecastCents:0}}),/is-neutral/);
assert.equal(plan.monthOutlook({...d,isCurrentMonth:false}).result,-250000);
assert.equal(plan.monthOutlook({...d,isCurrentMonth:false,isClosedMonth:true}).result,1000000);
assert.equal(plan.monthOutlook({...d,monthNumber:1}),null);assert.match(plan.monthSummaryHtml({...d,monthSummary:null}),/Oczekuje na aktualne dane/);
let f=fixture();set(f.p,29,1000);set(f.p,30,2000);set(f.a,31,500);set(f.a,32,3000);set(f.a,37,-1000);
f.d.monthSummary=plan.readMonthSummary(f.d,f.p,f.a);assert.equal(f.d.monthSummary.actualCapital,250000);assert.equal(f.d.monthSummary.remainingCapital,50000);assert.equal(plan.monthOutlook(f.d).result,-400000);
set(f.p,4,46327);assert.equal(plan.readMonthSummary(f.d,f.p,f.a),null);
f=fixture();f.p[10].values[0].effectiveValue={errorValue:{type:'REF'}};assert.equal(plan.readMonthSummary(f.d,f.p,f.a),null);
f=fixture();f.d.wydatki+=1;assert.equal(plan.readMonthSummary(f.d,f.p,f.a),null);
// Annual boundary, cent precision, absence of own savings funding in planned income.
f=fixture();set(f.p,9,50000);set(f.p,10,25000);assert.equal(plan.readMonthSummary(f.d,f.p,f.a).plannedIncome,3800000);
f=fixture();f.d.year=2027;f.d.monthNumber=1;for(const r of [f.p,f.a])set(r,4,46388);assert.equal(plan.readMonthSummary(f.d,f.p,f.a).period,'2027-01');
const html=fs.readFileSync('index.html','utf8');for(const m of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))new vm.Script(m[1]);
assert.match(html,/outlookNode.open=outlookWasOpen/);
console.log('PASS month outlook: deficit/surplus/zero, overspent category, transfers, savings/carry, capital/redemption, future/closed/year boundary, missing/error/stale data, collapsed default.');
