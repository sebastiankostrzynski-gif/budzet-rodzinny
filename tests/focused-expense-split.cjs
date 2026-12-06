const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium, devices} = require('playwright');

const source = fs.readFileSync('private-budget.js', 'utf8');
const openForm = source.slice(source.indexOf('      async function openForm('), source.indexOf('      const expenseTools='));
const sheet = 'T7 Zakupy';
const key = 'card|purchase+/last';
const rows = ['Wcześniejszy zakup', 'Drugi zakup', 'Wybrany zakup'].map((description, i) => ({
  description, key: i === 2 ? key : String(i), date: '2026-12-06', amountCents: 31695,
  accountLabel: 'R1', sourceLabel: 'Karta', currency: 'PLN'
}));
const data = {revision: 1, rows, expenseSheets: [sheet], existingRows: []};
const fixture = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <div id="root" style="padding-top:120vh"><button id="split">Podziel kwotę</button></div>
  <script>
    const root=document.querySelector('#root'),list=root,pendingTab=root.firstElementChild,receiptKey='fixture';
    const state={data:${JSON.stringify(data)},stamp:new Date().toISOString()}; state.pending=state.data.rows;
    let activeForm,formNotice; const render=()=>{};
    const make=(tag,text)=>{const el=document.createElement(tag);if(text)el.textContent=text;return el;};
    ${openForm}
    window.start=key=>openForm('expense-editor.html','Podział wydatku',{key,mode:'split'});
    pendingTab.onclick=()=>start(${JSON.stringify(key)});
    window.callBudgetForm=async(caller,method)=>{if(method==='ebListSectionsDev')return state.data;throw Error(method);};
    window.expenseBackground={list:()=>[{phase:'error',label:'Inny błąd',request:{key:'0'}}],
      submit(caller,method,request){window.sent={method,request};activeForm.dispatchEvent(new Event('assignment-enqueued'));}};
  </script>`;

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM, args: ['--no-sandbox']});
  try {
    const page = await browser.newPage({...devices['iPhone 15 Pro'], defaultBrowserType: 'chromium'});
    page.setDefaultTimeout(5000);
    await page.route('https://budget.test/**', route => {
      const path = new URL(route.request().url()).pathname.slice(1);
      if (!path) return route.fulfill({contentType: 'text/html', body: fixture});
      return route.fulfill({path});
    });
    await page.goto('https://budget.test/');
    const frame = page.frameLocator('iframe');
    await page.getByText('Podziel kwotę').click();
    await frame.getByRole('heading', {name:'Wybrany zakup'}).waitFor();
    assert.equal(await frame.locator('.transaction').count(), 1);
    assert.equal(await frame.getByRole('searchbox').count(), 0);
    assert.equal(await frame.getByText('Inny błąd', {exact:false}).count(), 0);
    const first = frame.getByRole('heading', {name:'Część 1'});
    const bounds = await first.boundingBox();
    assert(bounds.y >= 0 && bounds.y + bounds.height < page.viewportSize().height);
    await page.getByRole('button', {name:'← Przypisz'}).click();
    assert.equal(await page.locator('iframe').count(), 0);
    assert.equal(await page.evaluate(() => window.sent), undefined);
    await page.getByText('Podziel kwotę').click();
    await frame.locator('.split').first().waitFor();
    const parts = frame.locator('.split');
    for (let i=0; i<2; i++) {
      await parts.nth(i).getByLabel('Kategoria', {exact:true}).selectOption(sheet);
      await parts.nth(i).getByLabel('Gdzie zapisać?').selectOption('NEW_ROW');
      await parts.nth(i).getByRole('textbox',{name:'Co kupiono w części '+(i+1)}).fill('Pozycja '+(i+1));
    }
    await parts.first().getByRole('textbox',{name:'Kwota części 1'}).fill('100');
    assert.equal(await parts.nth(1).getByRole('textbox',{name:'Kwota części 2'}).inputValue(), '216,95');
    await frame.getByRole('button', {name:'Zapisz podział'}).click();
    await page.locator('iframe').waitFor({state:'detached'});
    const sent = await page.evaluate(() => window.sent);
    assert.equal(sent.request.key, key);
    assert.deepEqual(sent.request.parts.map(p=>p.amountCents), [10000,21695]);
    await page.evaluate(() => start('brak'));
    await frame.getByText('Ten wydatek nie jest już dostępny do podziału.').waitFor();
    assert.equal(await frame.locator('.transaction').count(), 0);
    await page.getByRole('button', {name:'← Przypisz'}).click();
    await page.evaluate(() => openForm('expense-editor.html','Podział, nowa pozycja lub korekta'));
    await frame.getByRole('button', {name:'Do przypisania · 3'}).waitFor();
    assert.equal(await frame.locator('.transaction').count(), 3);
    await page.getByRole('button', {name:'← Przypisz'}).click();
    const cardKey='alerty24-queue|a1b2c3d4e5f67890',clothing='T12 Ubrania i prezenty';
    await page.evaluate(({cardKey,clothing})=>{
      state.data.rows[2].key=cardKey;state.data.expenseSheets.push(clothing);start(cardKey);
    },{cardKey,clothing});
    for(let i=0;i<2;i++){
      const part=parts.nth(i);
      await part.getByLabel('Kategoria',{exact:true}).selectOption(clothing);
      await part.getByLabel('Gdzie zapisać?').selectOption('NEW_ROW');
      await part.getByLabel('Rodzaj zakupu').selectOption('CLOTHES');
      await part.getByLabel('Dla kogo?').selectOption(i?'Julka':'Olek');
      await part.getByRole('textbox',{name:'Co kupiono w części '+(i+1)}).fill('Ubranie '+(i+1));
    }
    await parts.first().getByRole('textbox',{name:'Kwota części 1'}).fill('133');
    await frame.getByRole('button',{name:'Zapisz podział'}).click();
    await page.locator('iframe').waitFor({state:'detached'});
    const clothingSave=await page.evaluate(()=>window.sent);
    assert.equal(clothingSave.method,'ebQueueReviseDev');
    assert.equal(clothingSave.request.expected.row[0],cardKey);
    assert.equal(clothingSave.request.person,'Olek');
    assert(clothingSave.request.operationId);
    assert.deepEqual(clothingSave.request.splits,[
      {person:'Olek',description:'Ubranie 1',amountCents:13300},
      {person:'Julka',description:'Ubranie 2',amountCents:18395}]);
    console.log('OK: selected purchase only, first part in viewport, back, exact split, successful return, missing purchase and full queue.');
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
