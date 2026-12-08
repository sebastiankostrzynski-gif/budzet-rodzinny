const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const {execFileSync} = require('node:child_process');
const {chromium, devices} = require('playwright');

// Run from the repository root: node tests/expense-details-browser.cjs [baseline ref]
// The live view is exercised with local fixtures; no Google sign-in or live data.
const current = fs.readFileSync('index.html');
const baseline = process.argv[2] && execFileSync('git',['show',process.argv[2]+':index.html']);
const server = http.createServer((req,res)=>{
  const path = new URL(req.url,'http://localhost').pathname;
  const html = path === '/' ? current : path === '/baseline' ? baseline : null;
  if(html){res.setHeader('content-type','text/html');res.end(html);return;}
  if(/^\/(?:[\w.-]+\/)*[\w.-]+$/.test(path) && !path.includes('..') && fs.existsSync('.'+path)){
    res.setHeader('content-type',path.endsWith('.js')?'application/javascript':path.endsWith('.css')?'text/css':'application/octet-stream');
    fs.createReadStream('.'+path).pipe(res);return;
  }
  res.writeHead(404).end();
});

const mock = `(() => {
  const name='Transport', year=2026, month=12;
  const summary={name,budget:800,execution:150,remaining:650};
  const detail={category:name,budget:800,execution:150,remaining:650,subcategories:[
    {name:'Paliwo i dojazdy',budget:500,execution:100,remaining:400},
    {name:'Wynajem samochodów',budget:300,execution:50,remaining:250}
  ]};
  const sync={dayKey:'2026-12-02',sourceUpdatedMs:2000,buildVersion:'fixture'};
  const dashboard={year,monthNumber:month,maxYear:year,maxMonth:month,categories:[summary],sync,
    isCurrentMonth:true,dochody:2000,wydatki:150,wolneSrodki:2050,financialFlows:{savings:-200},
    fundsBasis:{version:1,cents:185000,forecastCents:51000}};
  window.budgetPlanApi={read:async()=>({revision:1,entries:[{id:'one',source:'2026-12',kind:'save',cents:1000}]}),
    pending:()=>null,transferBreakdown:async()=>[{date:'2026-12-01',account:'Trade Republic',cents:-20000}]};
  window.fixtureCalls=[];
  window.failEntries=0;
  window.budgetViewerRole='viewer';
  window.budgetRpc=async (method,args) => {
    window.fixtureCalls.push({method,args,at:performance.now()});
    const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    if(['getBudgetData','getBudgetDataFresh'].includes(method))return dashboard;
    if(method==='getRefreshState')return sync;
    if(method==='getCategoryDetails'){await wait(430);return detail;}
    if(method==='getBudgetEntries'){
      await wait(550);if(window.failEntries>0){window.failEntries--;throw Error('fixture offline');}
      return {schema:1,category:args[0],year:args[1],month:args[2],fetchedAt:Date.now(),total:150,difference:0,groups:[
        {name:'Paliwo i dojazdy',items:[{name:'Test paliwa',amount:100}]},
        {name:'Wynajem samochodów',items:[{name:'Test wynajmu',amount:50}]}
      ]};
    }
    return null;
  };
  document.documentElement.classList.remove('budget-locked');
  document.getElementById('budget-login').hidden=true;
  const app=document.createElement('script');
  app.textContent=document.getElementById('budget-app-source').textContent;
  document.body.append(app);
})();`;

(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--no-sandbox']});
 try{
  for(const path of baseline ? ['/baseline','/'] : ['/']){
   const context=await browser.newContext({...devices['iPhone 15 Pro'],defaultBrowserType:'chromium',serviceWorkers:'block'});
   await context.route('**/*',route=>{
    const url=route.request().url();
    if(url.endsWith('/private-budget.js'))return route.fulfill({contentType:'application/javascript',body:mock});
    return url.startsWith(origin+'/')?route.continue():route.abort();
   });
   const page=await context.newPage();
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+path);
   const card=page.getByRole('button',{name:'Transport — pokaż szczegóły'});
   const fuel=page.locator('details[data-sub-name="Paliwo i dojazdy"]');
   const rental=page.locator('details[data-sub-name="Wynajem samochodów"]');
   const calls=()=>page.evaluate(()=>window.fixtureCalls.filter(x=>x.method==='getBudgetEntries'));
   assert.equal((await calls()).length,0,'no entries read at dashboard startup');
   if(path==='/'){
     await page.locator('.monthly-settlement > summary').click();
     const monthly=page.locator('.monthly-settlement');
     const transfers=monthly.locator('[data-own-transfers]');
     await transfers.locator('summary').waitFor();
     assert((await transfers.innerText()).includes('Przelewy między własnymi kontami'));
     const amount=text=>text.replace(/[^0-9,-]/g,'');
     assert.equal(amount(await monthly.locator('.main-card-value').innerText()),'1840,00');
     assert.match(await monthly.locator('.main-card-description').innerText(),/planowane wynagrodzenie 510,00/);
     assert.doesNotMatch(await monthly.locator('.main-card-description').innerText(),/przeniesione z oszczędności/);
     assert.equal(amount(await monthly.locator('.disposition-total-value').innerText()),'10,00');
     await transfers.locator('summary').click();
     assert.equal(amount(await transfers.locator('dd').first().innerText()),'200,00');
     await monthly.locator(':scope > summary').click();
   }
   await card.click();
   await fuel.locator('summary').waitFor();
   await page.waitForTimeout(410); // time spent reading the category after its 430 ms cold response
   assert.equal((await calls()).length,path==='/'?1:0,'only optimized view reads ahead');
   if(path==='/') {
     const records=await page.evaluate(()=>window.fixtureCalls);
     const since=records.find(r=>r.method==='getBudgetEntries').at-records.find(r=>r.method==='getCategoryDetails').at;
     assert(since<400,'category and detail reads overlap');
     assert.equal(await rental.locator('.entry-subcontent').innerHTML(),'');
   }
   const elapsed=await page.evaluate(async ()=>{
     const row=()=>[...document.querySelectorAll('details[open] .entry-row')].find(x=>x.textContent.includes('Test paliwa'));
     const started=performance.now();
     document.querySelector('details[data-sub-name="Paliwo i dojazdy"] summary').click();
     while(!row() && performance.now()-started<1800) await new Promise(requestAnimationFrame);
     if(!row())throw Error('Missing fuel entry');
     return Math.round(performance.now()-started);
   });
   console.log(path==='/'?'optimized':'baseline',elapsed+' ms from tap to line items');
   assert(elapsed<(path==='/'?150:1200));
   if(path==='/baseline')assert(elapsed>=500);
   assert.equal((await calls()).length,1,'prefetch and click share the same request');
   if(path==='/'){
    await fuel.locator('summary').click();await fuel.locator('summary').click();
    await fuel.getByText('Test paliwa').waitFor();
    assert.equal(await rental.locator('.entry-subcontent').innerHTML(),'');
    await rental.locator('summary').click();await rental.getByText('Test wynajmu').waitFor();
    assert.equal((await calls()).length,1);
    // A cold refresh already in flight must not be used after the source changes.
    await page.evaluate(()=>{invalidateCategoryMonth_(2026,12);entryFetchV22_(document.querySelector('#entry-panel'),true);invalidateCategoryMonth_(2026,12);});
    await page.waitForFunction(()=>window.fixtureCalls.filter(x=>x.method==='getBudgetEntries').length===3);
    await page.waitForFunction(()=>{const state=entryViewsV22_.get('Transport|2026|12');return state?.data && !state.busy;});
    await fuel.getByText('Test paliwa').waitFor();
    // Read-ahead errors keep the open list usable and allow an explicit retry.
    await page.evaluate(()=>{window.failEntries=1;invalidateCategoryMonth_(2026,12);entryFetchV22_(document.querySelector('#entry-panel'),true,true);});
    await page.locator('.entry-read-status').getByText(/Nie udało się odświeżyć/).waitFor();
    await fuel.getByText('Test paliwa').waitFor();
    await page.getByRole('button',{name:'Ponów odczyt'}).click();
    await page.waitForFunction(()=>!document.querySelector('.entry-read-status'));
    await fuel.getByText('Test paliwa').waitFor();
    assert.equal((await calls()).length,5);
   }
   assert.deepEqual(errors,[]);
   await context.close();
  }
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1);});
