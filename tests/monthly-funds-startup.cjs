const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium,devices}=require('playwright');
const sample={year:2027,monthNumber:2,maxYear:2027,maxMonth:2,isCurrentMonth:true,isClosedMonth:false,
  categories:[],sync:{dayKey:'2027-02-03',sourceUpdatedMs:2000,buildVersion:'fixture'},
  dochody:2500,wydatki:700,wolneSrodki:2100,financialFlows:{savings:-300}};
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--no-sandbox']});
  try{
    for(const role of ['owner','viewer']){
      const ctx=await browser.newContext({...devices['iPhone 15 Pro'],serviceWorkers:'block'});
      await ctx.addInitScript(({sample,role})=>{
        localStorage.setItem('budzet-last-dashboard-v1',JSON.stringify({timestamp:Date.now(),
          data:{...sample,wolneSrodki:1860,financialFlows:{savings:-100}}}));
        window.budgetViewerRole=role;
        window.fixtureData=sample;
      },{sample,role});
      await ctx.route('https://budget.test/**',route=>{
        const pathname=new URL(route.request().url()).pathname;
        if(pathname==='/private-budget.js')return route.fulfill({contentType:'application/javascript',body:`
          window.freshRead=false;
          const wait=new Promise(resolve=>{window.finishFresh=resolve;});
          window.budgetPlanApi={read:async()=>({revision:0,entries:[]}),pending:()=>null};
          window.budgetRpc=async method=>{
            if(method==='getRefreshState')return fixtureData.sync;
            if(method==='getBudgetDataFresh'){window.freshRead=true;await wait;return fixtureData;}
            if(method==='getBudgetData'){await wait;return fixtureData;}
            return null;
          };
          document.documentElement.classList.remove('budget-locked');document.getElementById('budget-login').hidden=true;
          const app=document.createElement('script');app.textContent=document.getElementById('budget-app-source').textContent;
          document.body.append(app);`});
        const file=pathname==='/'?'index.html':pathname.slice(1);
        if(!/^[\w./-]+$/.test(file)||file.includes('..')||!fs.existsSync(file))return route.abort();
        return route.fulfill({path:file});
      });
      const page=await ctx.newPage();page.setDefaultTimeout(6000);
      await page.goto('https://budget.test/');
      const card=page.locator('.main-card-value');
      await card.filter({hasText:/1\s?760,00/}).waitFor();
      assert.doesNotMatch(await page.locator('.main-card-description').innerText(),/przeniesione z oszczędności/);
      await page.waitForFunction(()=>window.freshRead);
      await page.evaluate(()=>window.finishFresh());
      await card.filter({hasText:/1\s?800,00/}).waitFor();
      await ctx.close();
    }
    console.log('PASS: owner and viewer boot from last dashboard before delayed RPC, then refresh without counting either snapshot’s own transfers.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
