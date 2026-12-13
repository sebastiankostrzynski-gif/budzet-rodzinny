const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium, devices} = require('playwright');

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM,args:['--no-sandbox']});
  try {
    const context = await browser.newContext({...devices['iPhone 15 Pro']});
    const page = await context.newPage();
    await page.goto('about:blank');
    await page.addScriptTag({content:fs.readFileSync('income-category-search.js','utf8')});
    await page.evaluate(() => {
      const categories = [
        'T3 Zwroty i odsetki → Zwrot zakupu',
        'T1 Wynagrodzenia → Ewa',
        'T2 Bonusy → premia Seba XTB',
        'T2 Bonusy → sprzedaż Vinted',
        'T2 Bonusy → ZUS'
      ];
      window.picker = IncomeCategorySearch.create(categories,'',()=>{});
      document.body.append(window.picker.element);
      window.categories = categories;
    });
    const input=page.locator('.income-category-search input');
    await input.fill('zwrot');
    assert.equal(await page.locator('[role=option]').count(),1);
    assert.equal(await page.evaluate(()=>window.picker.value),'','typing is not a decision');
    await page.locator('[role=option]').first().tap();
    assert.equal(await page.evaluate(()=>window.picker.value), 'T3 Zwroty i odsetki → Zwrot zakupu');
    assert.equal(await page.locator('[role=listbox]').isHidden(),true);
    await input.fill('sprzedaz');
    assert.equal(await page.locator('[role=option]').count(),1,'match without Polish diacritics');
    await input.press('Enter');
    assert.equal(await page.evaluate(()=>window.picker.value),'T2 Bonusy → sprzedaż Vinted');
    await input.fill('zus');
    assert.equal(await page.evaluate(()=>window.picker.value),'');
    await input.press('Escape');
    assert.equal(await page.locator('[role=listbox]').isHidden(),true);
    assert.equal(await page.evaluate(()=>{
      const previous=IncomeCategorySearch.create(window.categories,'T1 Wynagrodzenia → Ewa');
      return previous.value;
    }),'T1 Wynagrodzenia → Ewa');
    console.log('PASS: iPhone income search filters, tap, keyboard, diacritics and preserved keys.');
  } finally {await browser.close();}
})().catch(err => {console.error(err); process.exitCode = 1;});
