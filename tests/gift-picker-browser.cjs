const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium, devices} = require('playwright');

const sheet = 'T12 Ubrania i prezenty', month = '2031-02';
const groups = ['b) MONDELEZ pracownicy', 'a) XTB pracownicy', '- Wielkanoc'];
const items = groups.map((sectionName, i) => ({
  key: 'test-target|101|' + (i + 5) + '|' + month, sheet, month, sectionName,
  label: '- Wcześniejszy prezent ' + (i + 1), picker: {area: 'Wydatki', group: 'Prezenty', months: 1}
}));
const original = fs.readFileSync('private-budget.js', 'utf8');
const footer = original.indexOf("  lock('Łączenie z Google…');");
assert(footer > 0);
const script = original.slice(0, footer) + `
  token='fixture';expires=Infinity;window.budgetViewerRole='owner';gate.hidden=true;
  document.documentElement.classList.remove('budget-locked');
  const data=window.fixture;
  const snapshot={data,rows:data.rows,pending:data.rows,byKey:new Map(),incomeCommands:new Map(),stamp:new Date().toISOString()};
  phoneQueue=async()=>snapshot;queueSheets=async()=>({values:[[0]]});
  runAssignment=key=>{window.submitted.push(storedAssignment(key));};
  window.openAssignments_=()=>{document.querySelector('#app').innerHTML='<div class="assignment-wrap"></div>';};
  installAssignmentView();window.openAssignments_();
})();`;

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM, args:['--no-sandbox']});
  try {
    const cases = [
      {device:devices['iPhone 15 Pro'], key:'external-mail|aaaaaaaaaaaaaaaa', account:'R2', externalDebit:true, who:'Osoba testowa', what:'Album testowy'},
      {device:{viewport:{width:1280,height:840}}, key:'bank-n26|synthetic-ref', account:'R2', mailDebit:true, who:'', what:'Album testowy'},
      {device:devices['iPhone 15 Pro'], key:'alerty24-queue|bbbbbbbbbbbbbbbb', account:'R1', freshCardPurchase:true, who:'Osoba testowa', what:''}
    ];
    for (const sample of cases) {
      const row = {key:sample.key, accountLabel:sample.account, mailDebit:sample.mailDebit, externalDebit:sample.externalDebit,
        freshCardPurchase:sample.freshCardPurchase, date:month+'-09', amountCents:987, currency:'PLN', description:'Płatność testowa'};
      const ctx = await browser.newContext({...sample.device, defaultBrowserType:'chromium', serviceWorkers:'block'});
      await ctx.addInitScript(data=>{window.fixture=data;window.submitted=[];}, {
        revision:'fixture',existingRows:items,expenseSheets:[sheet],sections:groups.map(name=>({sheet,name})),rows:[row]
      });
      await ctx.route('**/*', route=>{
        const url=new URL(route.request().url()), file=url.pathname==='/'?'index.html':url.pathname.slice(1);
        if(url.hostname!=='test.local' || !/^[\w./-]+$/.test(file) || file.includes('..') || !fs.existsSync(file))return route.abort();
        if(file==='private-budget.js')return route.fulfill({contentType:'application/javascript',body:script});
        return route.fulfill({path:file});
      });
      const page = await ctx.newPage();
      page.setDefaultTimeout(6000);
      await page.goto('https://test.local/');
      const open = async()=>{
        await page.getByRole('button',{name:'Wybierz kategorię',exact:true}).click();
        const dialog=page.getByRole('dialog');
        await dialog.getByRole('button',{name:/^Ubrania i prezenty/}).click();
        await dialog.getByRole('button',{name:/^Prezenty/}).click();
        return dialog;
      };
      let dialog=await open();
      assert.equal(await dialog.getByRole('button',{name:'Dodaj prezent',exact:true}).count(),0);
      await dialog.getByRole('button',{name:/^Wielkanoc/}).click();
      assert.equal(await dialog.getByRole('button',{name:'Dodaj prezent',exact:true}).count(),0);
      await dialog.getByRole('button',{name:'‹ Prezenty',exact:true}).click();
      await dialog.getByRole('button',{name:/^MONDELEZ pracownicy/}).click();
      await dialog.getByText('Wybierz wcześniejszą pozycję',{exact:true}).click();
      await dialog.getByRole('button',{name:/Wcześniejszy prezent 1/}).waitFor();
      await dialog.getByRole('button',{name:'Dodaj prezent',exact:true}).click();
      await dialog.getByRole('button',{name:'‹ MONDELEZ pracownicy',exact:true}).click();
      await dialog.getByRole('button',{name:'Dodaj prezent',exact:true}).click();
      assert(await dialog.getByRole('button',{name:'Zapisz przypisanie'}).isDisabled());
      await dialog.getByLabel('Nazwa prezentu',{exact:true}).fill('Porzucony opis');
      await dialog.getByRole('button',{name:'Zamknij',exact:true}).click();
      assert.equal(await page.evaluate(()=>window.submitted.length),0);
      dialog=await open();
      await dialog.getByRole('button',{name:/^MONDELEZ pracownicy/}).click();
      await dialog.getByRole('button',{name:'Dodaj prezent',exact:true}).click();
      assert(await dialog.getByText('Prezenty → MONDELEZ pracownicy',{exact:true}).isVisible());
      if(sample.who)await dialog.getByLabel('Dla kogo?',{exact:true}).fill(sample.who);
      if(sample.what)await dialog.getByLabel('Nazwa prezentu',{exact:true}).fill(sample.what);
      await dialog.locator('form').evaluate(f=>{f.requestSubmit();f.requestSubmit();});
      await dialog.waitFor({state:'hidden'});
      const jobs=await page.evaluate(()=>window.submitted);
      assert.equal(jobs.length,1);
      const {method,request}=jobs[0];
      assert.equal(method,'ebQueueReviseDev');assert.equal(request.action,'NEW_ROW');assert.equal(request.key,sample.key);
      assert.equal(request.sheetName,sheet);assert.equal(request.giftSectionName,groups[0]);assert.equal(request.t12Section,'MONDELEZ_GIFTS');
      assert.equal(request.description,[sample.who,sample.what].filter(Boolean).join(' – '));
      assert.equal(request.expected.row[1],row.amountCents);assert.equal(request.expected.row[4],row.accountLabel);
      assert.match(request.operationId,/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/);
      if(sample.account==='R2')assert.deepEqual(request.freshGiftPurchase,{date:row.date,amountCents:row.amountCents});
      else assert.equal(request.freshCardPurchase.amountCents,row.amountCents);
      // A retry after reloading the same bank event retains the receipt identity even if the snapshot revision moved.
      const idAfterRefresh=await page.evaluate(async({request,row})=>{
        const {operationId,expected,freshGiftPurchase,freshCardPurchase,...retry}=request;
        retry.revision='next-queue-revision';await BudgetPicker.prepareAssignment(retry,{rows:[row],existingRows:[]});
        return retry.operationId;
      },{request,row});
      assert.equal(idAfterRefresh,request.operationId);
      await ctx.close();
    }
  } finally {await browser.close();}
  console.log('Gift creation: phone and desktop, bank/mail/card identities, optional recipient, correct section, cancel and retry.');
})().catch(error=>{console.error(error);process.exitCode=1;});
