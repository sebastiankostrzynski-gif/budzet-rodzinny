const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const js=fs.readFileSync('private-budget.js','utf8'),html=fs.readFileSync('index.html','utf8');
const slice=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert(i>=0&&j>i);return s.slice(i,j)};
const state={v:1,rev:'start',plan:null,dates:[]};
let raw=JSON.stringify(state),writes=0,reads=0,timeout=false;
const context=vm.createContext({window:{budgetViewerRole:'owner'},token:'test',expires:Date.now()+60000,URLSearchParams,crypto:require('crypto'),Intl,
 portfolioRequest:async(path,options)=>{
  if(path.startsWith('/values/')){reads++;return {values:[['BUDGET_SETTINGS_V1'],[raw]]};}
  assert.equal(path,':batchUpdate');
  const {findReplace:r}=JSON.parse(options.body).requests[0];
  assert(r.matchEntireCell&&r.matchCase&&!r.searchByRegex&&!r.includeFormulas);
  assert.deepEqual(r.range,{sheetId:191803172,startColumnIndex:0,endColumnIndex:1,startRowIndex:1,endRowIndex:2});
  if(raw===r.find){raw=r.replacement;writes++;}
  if(timeout)throw Error('response lost');
 }});
vm.runInContext(fs.readFileSync('budget-plan.js','utf8')+
 slice(js,'  function r2Day(','  function operationMonths(')+
 slice(html,'function reserveGoals_','function reserveEstimate_')+'window.reserveGoals_=reserveGoals_;'+
 slice(js,'  window.familyPlanning=','  window.budgetEntryNotes=').replace('return {read,save,year};','return {read,save,year,annualRows};')+
 slice(html,'function loanMonth_','const reserveKey_=')+slice(html,'function reserveLine_','function reservePanel_')+
 slice(html,'function formatPLN(value)','function formatHistoryValue')+slice(html,'function escapeHtml(value)','\n    }')+'\n}',context);
const api=context.window.familyPlanning;
assert.equal(reads,0);
const build=(start,end)=>Array.from({length:end-start+1},(_,i)=>({values:Array.from({length:14},(_,col)=>({effectiveValue:{numberValue:i?0:Date.UTC(2026,col-2,1)/86400000+25569}}))}));
const p=build(4,32),a=build(4,49),t=build(3,16);
for(let m=2;m<=13;m++){
 p[1].values[m].effectiveValue.numberValue=2000;
 for(const n of [10,22]){p[n].values[m].effectiveValue.numberValue=800;a[n].values[m].effectiveValue.numberValue=300;}
 a[45].values[m]={userEnteredValue:{formulaValue:'=A1-'+String.fromCharCode(65+m)+'44'},effectiveValue:{numberValue:700}};
 a[40].values[m].effectiveValue.numberValue=100;
}
t[0].values[1]=p[0].values[3];t[3].values[1]={};t[13].values[1].effectiveValue.numberValue=200;
a[45].values[3].userEnteredValue.formulaValue='=700+N("BUDGET_OWN_TRANSFERS_NEUTRAL_V1")';
const run=()=>api.annualRows(2026,'2026-02',p,a,t);
const rows=run();assert.equal(rows.length,12);assert.equal(rows[0].result,80000);assert.equal(rows[1].result,40000);assert.equal(rows[2].result,120000);
a[45].values[2].userEnteredValue.formulaValue='=700';assert.equal(run()[0],null);
p[22].values[4]={};assert.equal(run()[2],null);
const payments=[{key:'a',bank:'mBank · nadpłata',split:[0,0,'h',12345,0],paid:12345},{key:'a',bank:'Alior',paid:1000}];
assert.match(context.loanMonth_({key:'a'},'h',payments),/123,45/);
assert.match(context.loanMonth_({key:'a'},null,payments),/Niepełny/);
assert.doesNotMatch(context.loanMonth_({key:'b'},'h',payments),/123,45/);
(async()=>{
 const first=await api.read(),second=await api.read();
 const plan={goals:[],target:5000};
 const saved=await api.save(first,{plan});assert.equal(saved.state.plan.target,5000);
 await assert.rejects(api.save(second,{dates:[]}),/innym urządzeniu/);
 assert.equal(writes,1);
 timeout=true;
 const date={date:'2027-01-15',name:'Rata',account:'R2',id:'1',loan:'h',done:false,planned:true,cents:10000};
 const after=await api.save(saved,{dates:[date]});assert.equal(after.state.plan.target,5000);
 assert.equal(after.state.dates.length,1);assert.equal(writes,2);
 await assert.rejects(api.save(after,{dates:[date,date]}));
 context.window.budgetViewerRole='viewer';await assert.rejects(api.save(after,{dates:[]}));
 assert.equal(writes,2);
 console.log('PASS annual, partial, cash flow, loan rollups, lazy loading, conflict, timeout and role');
})().catch(e=>{console.error(e);process.exitCode=1;});
