const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium, devices} = require('playwright');

// Exercise the owner form with separate spreadsheet tabs and exact-cell writes.
const js = fs.readFileSync('private-budget.js','utf8');
function source(from, to) {
  const start = js.indexOf(from);
  assert.notEqual(start,-1);
  const end = js.indexOf(to,start + from.length);
  assert.notEqual(end,-1);
  return js.slice(start,end);
}

async function test() {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM,args:['--no-sandbox']});
  try {
    const page = await browser.newPage({...devices['iPhone 15 Pro']});
    await page.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><main></main>');
    await page.addStyleTag({path:'finance-ui.css'});
    await page.evaluate(() => {
      const ledger=10, split=11;
      const names=[
        ['Erste',ledger,27,3,300], ['Julka',ledger,26,3,0], ['TRRazem',split,1,1,0],
        ['TR',ledger,28,10,0]
      ];
      const namedRanges=names.map(([account,sheetId,startRowIndex,startColumnIndex])=>({
        name:'OdsetkiNetto_'+account+'_2026_11',range:{sheetId,startRowIndex,startColumnIndex}
      }));
      const amounts=new Map(names.map(([account,,,,cents])=>[account,cents]));
      window.messages=[];
      window.posts=[];
      window.portfolioRequest=async()=>({sheets:[
        {properties:{title:'Lokaty i obligacje kr',sheetId:ledger}},
        {properties:{title:'Podział odsetek TR',sheetId:split}}
      ],namedRanges});
      window.creditQuote=name=>"'"+name+"'";
      window.creditReplace=async(range,from,to)=>{
        const idx=namedRanges.findIndex(n=>n.range===range);
        const account=names[idx][0];
        if('='+amounts.get(account)+'/100'!==from)return false;
        window.posts.push([account,to]);
        amounts.set(account,Number(to.slice(1).split('/')[0]));
        return true;
      };
      window.changeTotal=cents=>amounts.set('TRRazem',cents);
      window.creditCells=async()=>[split,ledger].map(sheetId=>({
        properties:{sheetId},data:names.filter(n=>n[1]===sheetId).map(([account,,startRow,startColumn])=>{
          const cents=amounts.get(account);
          const input={userEnteredValue:{formulaValue:'='+cents+'/100'},effectiveValue:{numberValue:cents/100}};
          const father=Math.min(3995,cents);
          const extras=account==='TRRazem'?[10000,39.95,father/100,(cents-father)/100]:[];
          return {startRow,startColumn,rowData:[{values:[input,...extras.map(n=>({effectiveValue:{numberValue:n}}))]}]};
        })
      }));
    });
    await page.addScriptTag({content:source('  function portfolioCents(', '  function openPortfolioEditor(')+
      source('  async function openInterestForm(', '  async function readWalletEuroRows(')});
    const open=()=>page.evaluate(()=>openInterestForm(m=>messages.push(m)));
    const form=page.locator('dialog[open]');
    const account=form.getByLabel('Rachunek'), amount=form.getByLabel(/Łączne odsetki/);
    const mode=form.getByLabel('Sposób wpisania');
    const gross=form.getByLabel('Odsetki brutto (zł)'), tax=form.getByLabel(/Podatek pobrany/);
    const net=form.locator('[data-result]'), split=form.locator('[data-split]');
    const save=form.getByRole('button',{name:'Zapisz odsetki'});
    await open();
    assert.equal(await account.locator('option').count(),3);
    assert.equal(await mode.inputValue(),'net');
    assert.equal(await amount.inputValue(),'3,00');
    await account.selectOption('Julka');
    assert.equal(await mode.inputValue(),'gross');
    assert.equal(await amount.isVisible(),false);
    await gross.fill('+10,00');
    assert.equal(await save.isDisabled(),true);
    await tax.fill('10,01');
    assert.match(await form.getByRole('status').innerText(),/przekracza/);
    assert.equal(await save.isDisabled(),true);
    await tax.fill('1,003');
    assert.equal(await save.isDisabled(),true);
    await tax.fill('0');
    assert.match(await net.innerText(),/10,00/);
    for(const entry of ['1,90','-1.90','−1,90']){
      await tax.fill(entry);
      assert.match(await net.innerText(),/8,10/);
    }
    await save.click();
    assert.deepEqual(await page.evaluate(()=>posts),[['Julka','=810/100']]);
    await open();await account.selectOption('Julka');
    assert.equal(await amount.inputValue(),'8,10');
    await mode.selectOption('gross');
    assert.equal(await gross.inputValue(),'');
    assert.equal(await tax.inputValue(),'');
    await gross.fill('20');await tax.fill('0');
    await account.selectOption('Erste');
    assert.equal(await amount.inputValue(),'3,00');
    await mode.selectOption('gross');
    assert.equal(await gross.inputValue(),'');
    await gross.fill('3,09');await tax.fill('0');await save.click();
    assert.deepEqual(await page.evaluate(()=>posts.at(-1)),['Erste','=309/100']);
    await open();await account.selectOption('TRRazem');
    await gross.fill('617,28');await tax.fill('-117,28');
    assert.match(await net.innerText(),/500,00/);
    assert.match(await split.innerText(),/39,95.*460,05/);
    await save.click();
    assert.match(await page.evaluate(()=>messages.at(-1)),/39,95.*460,05/);
    await open();await account.selectOption('TRRazem');assert.equal(await amount.inputValue(),'500,00');
    await amount.fill('10,00');await save.click();
    assert.match(await page.evaluate(()=>messages.at(-1)),/10,00.*0,00/);
    await open();await account.selectOption('TRRazem');await save.click();
    assert.equal(await page.evaluate(()=>posts.length),4,'retry must not post twice');
    await open();await account.selectOption('TRRazem');
    await page.evaluate(()=>changeTotal(12500));await amount.fill('300,00');await save.click();
    assert.match(await form.getByRole('status').innerText(),/zmieniła się/);
    assert.equal(await page.evaluate(()=>posts.length),4);
    console.log('PASS: bank interest and signed tax, validation, net corrections, account switching, TR split, repeated save and conflict');
  } finally { await browser.close(); }
}
test().catch(error=>{console.error(error);process.exitCode=1;});
