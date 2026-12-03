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
    await page.setContent('<main></main>');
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
    const save=form.getByRole('button',{name:'Zapisz odsetki'});
    await open();
    assert.equal(await account.locator('option').count(),3);
    await account.selectOption('Julka');
    await amount.fill('7,45');await save.click();
    assert.deepEqual(await page.evaluate(()=>posts),[['Julka','=745/100']]);
    await open();await account.selectOption('TRRazem');
    await amount.fill('500,00');
    assert.match(await form.locator('[aria-live="polite"]').innerText(),/39,95.*460,05/);
    await save.click();
    assert.match(await page.evaluate(()=>messages.at(-1)),/39,95.*460,05/);
    await open();await account.selectOption('TRRazem');assert.equal(await amount.inputValue(),'500,00');
    await amount.fill('10,00');await save.click();
    assert.match(await page.evaluate(()=>messages.at(-1)),/10,00.*0,00/);
    await open();await account.selectOption('TRRazem');await save.click();
    assert.equal(await page.evaluate(()=>posts.length),3,'retry must not post twice');
    await open();await account.selectOption('TRRazem');
    await page.evaluate(()=>changeTotal(12500));await amount.fill('300,00');await save.click();
    assert.match(await form.getByRole('status').innerText(),/zmieniła się/);
    assert.equal(await page.evaluate(()=>posts.length),3);
    console.log('PASS: Julka, combined net total, preview, corrections, repeated save and conflict');
  } finally { await browser.close(); }
}
test().catch(error=>{console.error(error);process.exitCode=1;});
