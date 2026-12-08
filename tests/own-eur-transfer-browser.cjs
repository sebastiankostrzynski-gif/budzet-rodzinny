const assert=require('node:assert/strict');
const {chromium,devices}=require('playwright');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--no-sandbox']});
  try{
    const page=await browser.newPage({...devices['iPhone 15 Pro']});
    page.setDefaultTimeout(4500);
    await page.route('https://budget.test/',r=>r.fulfill({contentType:'text/html',body:'<main><output></output></main>'}));
    await page.goto('https://budget.test/');
    await page.addScriptTag({path:'revolut-eur.js'});
    await page.evaluate(()=>{
      const accounts=['Revolut EUR','Erste EUR'];
      const rows=[[['ID']],[['ID']]];
      let batches=0;
      const api={
        cents:v=>/^\d+(?:[.,]\d{1,2})?$/.test(v)?Math.round(Number(v.replace(',','.'))*100):null,
        values:async()=>({values:[[46023]]}),
        cells:async()=>accounts.map((name,i)=>({properties:{title:'Operacje '+name,sheetId:i+1},
          data:[{rowData:rows[i].map(r=>({values:r.map(v=>({effectiveValue:typeof v==='number'?{numberValue:v}:{stringValue:v}}))}))}]})),
        request:async(path,options)=>{
          const operations=JSON.parse(options.body).requests;
          if(path!==':batchUpdate'||operations.length!==3||!operations[0].addNamedRange)throw Error('Expected a single atomic transfer.');
          for(const {appendCells:op} of operations.slice(1)){
            rows[op.sheetId-1].push(op.rows[0].values.map(c=>c.userEnteredValue?.stringValue??c.userEnteredValue?.numberValue??null));
          }
          batches++;
        }
      };
      window.openForm=()=>RevolutEUR.entryForm(api,msg=>{document.querySelector('output').textContent=msg;},'Wydatek');
      window.historyRows=async()=>{
        const {items}=await RevolutEUR.records(api);
        const cards=items.map(r=>{
          const card=document.createElement('article');
          RevolutEUR.cardActions(api,card,r,{},()=>{});
          return {label:card.innerText,buttons:card.querySelectorAll('button').length,settled:!!r.decision,account:r.account,eur:r.eur,booked:r.booked};
        });
        return {batches,cards};
      };
      window.openForm();
    });
    const dialog=page.getByRole('dialog');
    await dialog.getByLabel('Rachunek',{exact:true}).selectOption('Erste EUR');
    await dialog.locator('[name=type]').selectOption('EUR → PLN');
    await dialog.locator('[name=pln]').fill('4,90');
    await dialog.locator('[name=type]').selectOption('Przelew własny');
    assert.equal(await dialog.locator('[name=destination]').inputValue(),'Revolut EUR');
    assert.equal(await dialog.locator('[name=pln]').isVisible(),false);
    await dialog.getByLabel('Z rachunku',{exact:true}).selectOption('Revolut EUR');
    assert.equal(await dialog.locator('[name=destination]').inputValue(),'Erste EUR');
    await dialog.locator('[name=date]').fill('2026-03-04');
    await dialog.locator('[name=eur]').fill('2,80');
    await dialog.locator('[name=description]').fill('przykład');
    await dialog.getByRole('button',{name:'Zapisz operację'}).click();
    await dialog.waitFor({state:'detached'});
    const result=await page.evaluate(()=>window.historyRows());
    assert.equal(result.batches,1);assert.equal(result.cards.length,2);
    assert(result.cards.every(r=>r.settled && r.buttons===0 && r.booked===0 && !r.label.includes('PLN')));
    assert.deepEqual(result.cards.map(r=>[r.account,r.eur]),[['Revolut EUR',-2.8],['Erste EUR',2.8]]);
    console.log('PASS: iPhone own EUR transfer, actual accounts, one atomic batch, settled history, no PLN or assignment.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
