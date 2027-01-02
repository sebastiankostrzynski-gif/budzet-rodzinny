// 2027 archive routing is independent from legacy Apps Script and the posting
// worker. Test the actual view functions, request generations and write guards.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..');
const index=fs.readFileSync(path.join(root,'index.html'),'utf8'),auth=fs.readFileSync(path.join(root,'private-budget.js'),'utf8');
const section=(src,start,end)=>{const a=src.indexOf(start),b=src.indexOf(end,a+start.length);assert(a>=0&&b>a,start);return src.slice(a,b)};
const routing=section(index,'function drawBudgetYearFallback_(month)', '    // ========================================================');
const refresh=section(index,'let yearDashboardRefreshFlight_=null;', '    function checkRefreshState_(');
const show=section(index,'function showMainDashboard()', '    function showError(');
let calls=[],status={textContent:''},host={classList:{add(){},remove(){}},innerHTML:'',querySelector:()=>status};
let archiveMissing=false,archiveFailure=false,resolveArchive,archiveReads=0,yearReads=0,oldReads=0;
const fallback={period:{year:2027,month:1},selected:{year:2027,month:1},archive:false,
 dashboard:m=>({year:2027,monthNumber:m,native2027:true,native:{readAt:1}}),
 archiveDashboard:m=>{if(archiveMissing)throw Error('Archiwum niedostępne');return {year:2026,monthNumber:m,archiveSummary:true,native:{readAt:2}}},
 refreshArchive:()=>{archiveReads++;if(archiveFailure)return Promise.reject(Error('offline'));return new Promise(r=>{resolveArchive=()=>{archiveMissing=false;r()}})},
 refresh:async()=>{yearReads++}};
const events={};const w={budgetYearFallback:fallback,scrollY:0,scrollTo(){},addEventListener:(name,fn)=>events[name]=fn};
const document={getElementById:()=>host,querySelector:()=>status,addEventListener(){},hidden:false};
const app=new Function('window','document','fetchMonthData','setBudgetTab_','cleanupDetailSticky_','notifyPwaReady_','escapeHtml','budgetPeriods_','unifiedHeader_','updateFreshnessIndicator_','calls','setInterval',
 'let dashboardRequestToken_=0,selectedYear=null,selectedMonth=null,dashboardData=null,isMonthLoading=false,activeView_="dashboard",activeCategory_=null,maxYear,maxMonth,lastRefreshSuccessAt,budgetReturnY_=0,expenseChangePending_=false;const renderDashboard=d=>{dashboardData=d;calls.push([d.year,d.monthNumber]);};'+routing+refresh+show+';return {showMainDashboard,loadDashboard,refreshYearDashboard_,state:()=>({selectedYear,selectedMonth,dashboardData}),setView:x=>activeView_=x};'
)(w,document,()=>{oldReads++;throw Error('Legacy RPC must not run')},()=>{},()=>{},()=>{},String,()=>[],()=>'<header>Okres</header>',()=>{},calls,()=>{});
const tick=()=>new Promise(r=>setTimeout(r,0));
(async()=>{
 app.showMainDashboard();assert.equal(app.state().dashboardData.monthNumber,1);
 for(let m=12;m>=1;m--){app.loadDashboard(2026,m);assert.equal(app.state().dashboardData.monthNumber,m);assert.equal(app.state().dashboardData.year,2026)}
 assert.equal(oldReads,0);assert(!host.innerHTML.includes('Pierwsze pobranie danych'));
 app.setView('category');app.showMainDashboard();assert.equal(app.state().selectedMonth,1);
 app.loadDashboard(2027,1);assert.equal(app.state().dashboardData.year,2027);
 archiveMissing=true;app.loadDashboard(2026,12);assert(host.innerHTML.includes('Odczytuję archiwum'));await tick();assert.equal(archiveReads,1);
 // A response for December must never replace a newly opened January.
 app.loadDashboard(2027,1);resolveArchive();await tick();assert.equal(app.state().dashboardData.year,2027);
 // The requested period remains visible if archive data needs a fresh read.
 archiveMissing=true;app.loadDashboard(2026,11);await tick();resolveArchive();await tick();assert.equal(app.state().dashboardData.monthNumber,11);
 app.refreshYearDashboard_();await tick();assert.equal(archiveReads,3);resolveArchive();await tick();assert.equal(app.state().dashboardData.year,2026);assert.equal(yearReads,0);
 archiveMissing=true;archiveFailure=true;app.loadDashboard(2026,12);await tick();assert.match(status.textContent,/Nie udało się odczytać archiwum/);assert(host.innerHTML.includes('Ponów odczyt'));
 app.loadDashboard(2027,1);app.refreshYearDashboard_();await tick();assert.equal(yearReads,1);assert.equal(oldReads,0);
 fallback.dashboard=m=>({year:2027,monthNumber:m,native2027:true,native:{readAt:3},wydatki:28.70});events['budget-year-data-updated']();assert.equal(app.state().dashboardData.wydatki,28.70);
 archiveMissing=false;archiveFailure=false;app.loadDashboard(2026,1);events['budget-year-data-updated']();assert.equal(app.state().dashboardData.year,2026);
 const rpc=section(auth,'async function rpcRequestRaw(', '  async function checkedDashboard(');
 const sheets=section(auth,'async function sheetRequest(', '\n    for(let attempt=0;;attempt++)')+'\n return "allowed"; }';
 const rejectRpc=new Function('window','readMethods',rpc+';return rpcRequestRaw;')(w,new Set(['getBudgetData']));
 const rejectSheet=new Function('window','token','requireSheetSession',sheets+';return sheetRequest;')(w,'synthetic',()=>{});
 await assert.rejects(rejectRpc('saveEntry',[]),/Zapis wstrzymany/);
 await assert.rejects(rejectSheet('unused',{method:'POST'}),/Zapis wstrzymany/);
 assert.equal(await rejectSheet('unused',{method:'GET'}),'allowed');
 assert.match(auth,/refreshArchive:refreshArchiveSnapshot/);
 console.log('PASS all 12 archive months, immediate direct summary, missing archive retry, stale-response rejection, independent refresh, guarded writes');
})().catch(err=>{console.error(err);process.exitCode=1;});
