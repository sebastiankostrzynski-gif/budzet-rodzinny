// Read-only rollover safety: no actual snapshot is invented and no 2027 writes
// are delivered to 2026 accounting paths while the backend rejects the year.
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const root=path.join(__dirname,'..');
const index=fs.readFileSync(path.join(root,'index.html'),'utf8');
const auth=fs.readFileSync(path.join(root,'private-budget.js'),'utf8');
const year=fs.readFileSync(path.join(root,'budget-year-plan.js'),'utf8');
const section=(src,start,end)=>{const a=src.indexOf(start),b=src.indexOf(end,a+start.length);assert(a>=0&&b>a);return src.slice(a,b)};
const render=section(index,'function drawBudgetYearFallback_()', 'function loadDashboard(');
const load=section(index,'function loadDashboard(', '    // ========================================================');
const show=section(index,'function showMainDashboard()', '    function showError(');
const rpc=section(auth,'async function rpcRequestRaw(', '  async function checkedDashboard(');
const sheets=section(auth,'async function sheetRequest(', '\n    for(let attempt=0;;attempt++)')+'\n return "allowed"; }';
let calls=[],host={classList:{add(){},remove(){}},innerHTML:''};
let globalWindow={budgetYearFallback:{period:{year:2027,month:1},archive:false,render:(h,callback)=>{assert.equal(h,host);calls.push('plan');globalWindow.archive=callback;}}};
let dataCallback;
const app=new Function('window','document','fetchMonthData','setBudgetTab_','cleanupDetailSticky_','notifyPwaReady_','renderDashboard','persistCurrentDashboard_','updateFreshnessIndicator_','showError','setTimeout','escapeHtml',
 'let dashboardRequestToken_=0,selectedYear=null,selectedMonth=null,dashboardData=null,isMonthLoading=false,activeView_="dashboard",activeCategory_=null,maxYear,maxMonth,expenseChangePending_=false;'+render+load+show+
 ';return {showMainDashboard,loadDashboard,drawBudgetYearFallback_,state:()=>({selectedYear,selectedMonth,dashboardData})};'
)(globalWindow,{getElementById:()=>host,querySelector:()=>null},(y,m,yes)=>{calls.push([y,m]);dataCallback=yes;},()=>{},()=>{},()=>{},d=>calls.push(['render',d.year,d.monthNumber]),()=>{},()=>{},()=>{},()=>{},String);
app.showMainDashboard();
assert.deepEqual(app.state(),{selectedYear:2027,selectedMonth:1,dashboardData:null});
assert.deepEqual(calls,['plan']);
globalWindow.archive();
assert.deepEqual(calls.at(-1),[2026,12]);
app.showMainDashboard();
dataCallback({year:2026,monthNumber:12,sync:{}});
assert.equal(app.state().dashboardData,null,'late December reply cannot become January actual');
globalWindow.archive();
dataCallback({year:2026,monthNumber:11});
assert.equal(app.state().selectedYear,2027,'wrong archive period rejected');
globalWindow.archive();
dataCallback({year:2026,monthNumber:12,sync:{}});
assert.equal(app.state().dashboardData.year,2026);
app.loadDashboard(2027,1);
assert.deepEqual(app.state(),{selectedYear:2027,selectedMonth:1,dashboardData:null});
const rejectRpc=new Function('window','readMethods',rpc+';return rpcRequestRaw;')(globalWindow,new Set(['getBudgetData']));
const rejectSheet=new Function('window','token','requireSheetSession',sheets+';return sheetRequest;')(globalWindow,'synthetic',()=>{});
async function run(){
 await assert.rejects(rejectRpc('saveEntry',[]),/Zapis wstrzymany/);
 await assert.rejects(rejectSheet('unused',{method:'POST'}),/Zapis wstrzymany/);
 assert.equal(await rejectSheet('unused',{method:'GET'}),'allowed');
 assert.match(auth,/window\.budgetYearFallback\s*=\s*\{/);
 assert.match(index,/if \(window\.budgetYearFallback\) \{ showMainDashboard\(\); return; \}/);
 assert.match(year,/host \? 'section' : 'dialog'/);
 console.log('year-rollover read-only routing and write guards: OK');
}
run().catch(e=>{console.error(e);process.exitCode=1;});