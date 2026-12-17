const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('private-budget.js', 'utf8');
const preview = source.slice(source.indexOf('  const expensePreviews='),source.indexOf('  function recordAssignment'));
const id = 'ffffffff00000001', key = 'alerty24-queue|'+id;
const store = new Map();
let posted = [], expenses = 1000;
function page(){
  const context=vm.createContext({
    window:{budgetViewerRole:'owner'},document:{hidden:false,dispatchEvent(){}},
    dashboardData:{year:2026,monthNumber:11,wolneSrodki:900,wydatki:1000},
    Event,URLSearchParams,testFileId:'test',activeView_:'dashboard',refreshDashboardSilently_(){},
    jobKey:job=>job.request.key,setInterval(){},
    sessionStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
    portfolioRequest:async()=>({valueRanges:[{values:posted},{values:[[46327]]},{values:[[expenses]]}]})
  });
  vm.runInContext(fs.readFileSync('budget-plan.js','utf8'),context);
  vm.runInContext(preview,context);
  return context;
}
(async()=>{
  let c=page();
  const job={phase:'ready',request:{key},previewDate:'2026-11-27',previewCents:2500,previewEligible:true,cardExpense:true};
  const balance=()=>((c.window.expensePreview.base(c.dashboardData)??Math.round(c.dashboardData.wolneSrodki*100))-10000);
  c.trackPreview(job);
  assert.equal(balance(),77500);
  c.trackPreview({...job,phase:'confirmed'});
  c.window.expensePreview.settle(c.dashboardData,c.window.expensePreview.revision());
  assert.equal(balance(),77500,'OK for the decision is insufficient');
  c=page();
  assert.equal(balance(),77500,'reload');
  posted=[['another-id',0,'Shop','POSTED_TEST_NEW_ROW',-25,'T12!L1']];
  await c.checkCardPreview(c.dashboardData);
  assert.equal(balance(),77500,'equal amount on a different purchase');
  expenses+=25; posted.push([id,0,'Shop','POSTED_TEST_NEW_ROW',-25,'T12!L2']);
  await c.checkCardPreview(c.dashboardData);
  assert.equal(balance(),77500,'ledger is newer than dashboard');
  c.dashboardData={...c.dashboardData,wydatki:expenses,wolneSrodki:875};
  await c.checkCardPreview(c.dashboardData);
  assert.equal(c.window.expensePreview.base(c.dashboardData),null);
  assert.equal(balance(),77500,'handoff without double subtraction');
  c.trackPreview(job);c.trackPreview({...job,phase:'error'});
  assert.equal(balance(),77500,'rejected assignment rolls back');
  posted=[];c=page();expenses=c.dashboardData.wydatki;
  await c.checkCardPreview(c.dashboardData,[{key,amountCents:2500},{key,amountCents:2500}]);
  assert.equal(balance(),77500,'recover once from published decision on another session');
  // A bank transfer made during a pending card receipt must not change its base.
  c=page();c.dashboardData={year:2027,monthNumber:3,wolneSrodki:1320,wydatki:1000,financialFlows:{savings:-320}};
  const current={...job,previewDate:'2027-03-02'};
  c.trackPreview(current);
  assert.equal(c.window.expensePreview.base(c.dashboardData),97500);
  c.dashboardData={...c.dashboardData,wolneSrodki:1130,financialFlows:{savings:-130}};
  assert.equal(c.window.expensePreview.base(c.dashboardData),97500);
  const newData=c.dashboardData;c=page();c.dashboardData=newData;
  assert.equal(c.window.expensePreview.base(newData),97500);
  const storageKey='budget-card-preview:test2027-03';
  store.set(storageKey,JSON.stringify({base:113000,items:[[key,{cents:2500,card:true}]]}));
  c=page();c.dashboardData=newData;
  assert.equal(c.window.expensePreview.base(newData),97500,'migrates matching raw cache once');
  store.set(storageKey,JSON.stringify({base:132000,items:[[key,{cents:2500,card:true}]]}));
  c=page();c.dashboardData=newData;
  assert.equal(c.window.expensePreview.base(newData),null,'an old raw base awaits reconciliation with its card receipts');
  // A later income must not be masked by a pending or restored card.
  store.clear();posted=[];expenses=1000;c=page();
  c.dashboardData={year:2026,monthNumber:12,wydatki:expenses,wolneSrodki:5550};
  const dec={...job,previewDate:'2026-12-17',previewCents:5000};
  c.trackPreview(dec);
  const preview=()=>c.window.expensePreview.base(c.dashboardData);
  assert.equal(preview(),550000);
  c.dashboardData={...c.dashboardData,wolneSrodki:7150};
  assert.equal(preview(),710000);
  const fresh=c.dashboardData;c=page();c.dashboardData=fresh;
  assert.equal(preview(),710000,'reload with new income');
  expenses+=50; c.dashboardData={...fresh,wydatki:expenses,wolneSrodki:7100};
  assert.equal(preview(),710000,'do not subtract twice during handoff');
  posted=[[id,0,'Shop','POSTED_TEST_NEW_ROW',-50,'T12!M2']];
  c.portfolioRequest=async()=>({valueRanges:[{values:posted},{values:[[46357]]},{values:[[expenses]]}]});
  await c.checkCardPreview(c.dashboardData);
  assert.equal(preview(),null);
  store.set('budget-card-preview:test2026-12',JSON.stringify({base:555000,budgetBasis:true,items:[[key,{cents:5000,card:true}]]}));
  c=page();c.dashboardData=fresh;
  assert.equal(preview(),null,'v34 cache cannot override fresh funds');
  console.log('PASS: immediate budget balance, delayed posting, refresh, reload, errors and duplicate prevention');
})().catch(e=>{console.error(e);process.exitCode=1;});
