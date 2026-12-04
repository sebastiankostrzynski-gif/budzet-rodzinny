const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium,devices} = require('playwright');

const host = 'https://budget.test/';
const source = fs.readFileSync('private-budget.js','utf8');
const section=(from,to)=>source.slice(source.indexOf(from),source.indexOf(to,source.indexOf(from)));
const bridge = `(() => {
  const token='fixture',testFileId='fixture',expires=Infinity;
  window.budgetViewerRole='viewer';
  const shareRead=(key,fn)=>fn();
  const rpc=async(method,args)=>{
    const year=2026,month=12,sync={dayKey:'2026-12-01',sourceUpdatedMs:2000,buildVersion:'fixture'};
    if(['getBudgetData','getBudgetDataFresh'].includes(method))return {year,monthNumber:month,maxYear:year,maxMonth:month,categories:[],sync,dochody:412,wydatki:0,wolneSrodki:412};
    if(method==='getRefreshState')return sync;
    if(method==='getBudgetEntries')await window.waitForIncome;
    if(method==='getBudgetEntries')return {category:args[0],schema:1,year,month,total:412,difference:0,fetchedAt:Date.now(),groups:[
      {name:'Wynagrodzenia',amount:300,items:[{name:'Pensja',amount:300,status:'Planowane'}]},
      {name:'Bonusy i inne wpływy',amount:112,difference:window.nativeComplete?0:112,items:window.nativeComplete?[{name:'Opis aplikacji',amount:112}]:[]}
    ]};
    return null;
  };
  ${section('  function r2Day(', '  function ikzeAddress(')}
  ${section('  function bonusItemsFromSheet(', '  const portfolioTab')}
  document.documentElement.classList.remove('budget-locked');
  document.getElementById('budget-login').hidden=true;
  const app=document.createElement('script');
  app.textContent=document.getElementById('budget-app-source').textContent;
  document.body.append(app);
})();`;
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--no-sandbox']});
  try {
    const ctx=await browser.newContext({...devices['iPhone 15 Pro'],defaultBrowserType:'chromium',serviceWorkers:'block'});
    let value=100,reads=0,serial=46357,unavailable=false,releaseSheet;
    const sheetGate=new Promise(resolve=>{releaseSheet=resolve;});
    await ctx.addInitScript(()=>{
      localStorage.setItem('budget-entries-v22|Wpływy|2026|12',JSON.stringify({
        schema:1,category:'Wpływy',year:2026,month:12,total:412,fetchedAt:Date.now()-3600000,difference:0,
        groups:[{name:'Wynagrodzenia',amount:300,items:[{name:'Pensja',amount:300,status:'Planowane'}]},
          {name:'Bonusy i inne wpływy',amount:112,difference:112,items:[]}]
      }));
      window.waitForIncome=new Promise(resolve=>{window.releaseIncome=resolve;});
    });
    await ctx.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.hostname==='sheets.googleapis.com'){
        reads++;
        await sheetGate;
        if(unavailable)return route.fulfill({status:429,json:{error:'quota'}});
        assert.equal(route.request().method(),'GET');
        assert.equal(url.searchParams.get('valueRenderOption'),'UNFORMATTED_VALUE');
        assert.deepEqual(url.searchParams.getAll('ranges'),["'T2 Bonusy i inne wpływy'!A3:A","'T2 Bonusy i inne wpływy'!M3:M","'Księgowania wpływów TEST V4'!B2:F"]);
        const labels=['BONUSY','I. BONUSY','- Premia','V. POZOSTAŁE','A. Środki Julki:','- Prezent','C. Inne:','- Wyrównanie','RAZEM:','- Plan'];
        const receipts=['Pierwsza wypłata','Druga wypłata'].map(name=>['T2 Bonusy i inne wpływy → - Premia',name,5000,'2026-12-04','T2 Bonusy i inne wpływy!M5']);
        receipts.push(['T2 Bonusy i inne wpływy → - Premia','Stary wpis',10000,'2025-12-04','T2 Bonusy i inne wpływy!M5']);
        return route.fulfill({json:{valueRanges:[{values:labels.map(n=>[n])},{values:[serial,100,value,22,10,10,12,12,122,2000].map(n=>[n])},{values:receipts}]}});
      }
      if(!url.href.startsWith(host))return route.abort();
      const f=url.pathname==='/'?'index.html':url.pathname.slice(1);
      if(f==='private-budget.js')return route.fulfill({contentType:'application/javascript',body:bridge});
      if(!/^[\w./-]+$/.test(f)||f.includes('..')||!fs.existsSync(f))return route.abort();
      return route.fulfill({path:f});
    });
    const page=await ctx.newPage();
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    page.setDefaultTimeout(7500);
    await page.goto(host);
    await page.locator('.monthly-settlement > summary').click();
    await page.getByRole('button',{name:'Pokaż źródła wpływów'}).click();
    const group=page.locator('.entry-group').filter({has:page.locator('summary',{hasText:'Bonusy i inne wpływy'})});
    await group.locator('summary').click();
    await group.getByText('Sprawdzam pozycje bonusów…').waitFor();
    assert.equal(await group.locator('.entry-difference').count(),0);
    releaseSheet();
    await group.getByText('Pierwsza wypłata').waitFor();
    assert.equal(await page.locator('.entry-footer button').isDisabled(),true);
    await page.evaluate(()=>window.releaseIncome());
    await page.waitForFunction(()=>!document.querySelector('.entry-footer button').disabled);
    assert.equal(reads,1);
    assert.equal(await group.locator('.entry-row').count(),3);
    assert.deepEqual(await group.locator('.entry-row span').allTextContents(),['Pierwsza wypłata','Druga wypłata','Wyrównanie']);
    assert.equal(await group.locator('.entry-difference,.entry-muted').count(),0);
    assert.equal(await page.locator('.entry-badge').textContent(),'Planowane');
    const refresh=async()=>{await page.locator('.entry-footer button').click();await page.waitForFunction(()=>!document.querySelector('.entry-footer button').disabled);};
    await refresh();
    assert.equal(await group.locator('.entry-row').count(),3);
    unavailable=true;
    await refresh();
    assert.equal(await group.locator('.entry-row').count(),3);
    assert.equal(await group.locator('.entry-difference').count(),0);
    await page.getByRole('button',{name:'Spróbuj ponownie'}).waitFor();
    unavailable=false;
    value=99;
    await refresh();
    await group.locator('.entry-difference').waitFor();
    assert.equal(await group.locator('.entry-row').count(),0);
    value=100;serial=45992; // another December
    await refresh();
    assert.equal(await group.locator('.entry-difference').count(),1);
    unavailable=true;
    await refresh();
    await group.getByText('Nie udało się potwierdzić szczegółów bonusów.').waitFor();
    assert.equal(await group.locator('.entry-difference').count(),0);
    unavailable=false;
    await refresh();
    const before=reads;
    await page.evaluate(()=>{window.nativeComplete=true;});
    await refresh();
    await group.getByText('Opis aplikacji').waitFor();
    assert.equal(reads,before);
    assert.deepEqual(errors,[]);
    console.log('PASS: cached missing receipts during slow refresh, one source read, verified receipts, quota failure and retry, genuine differences, planned salary and period isolation.');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1);});
