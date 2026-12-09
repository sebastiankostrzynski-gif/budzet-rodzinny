const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium,devices}=require('playwright');
const code=fs.readFileSync('private-budget.js','utf8');
function production(start,end){
  const a=code.indexOf(start),b=code.indexOf(end,a+1);
  assert(a>=0 && b>a);
  return code.slice(a,b);
}
const bridge=`(() => {
  const token='fixture',expires=Infinity,testFileId='fixture';
  window.budgetViewerRole='owner';
  const rpc=async method=>{
    if(method==='getAccountBalances'){
      if(window.nativeDown)throw Error('Service temporarily unavailable');
      return {readAt:new Date().toISOString(),accounts:[{name:'Konto główne',amount:12.34},{name:'Karta kredytowa',amount:275}]};
    }
    return {year:2032,monthNumber:3,maxYear:2032,maxMonth:3,categories:[],sync:{dayKey:'2032-03-01',sourceUpdatedMs:1}};
  };
  const shareRead=(key,fn)=>fn();
  ${production('  function r2Day(', '  function ikzeAddress(')}
  ${production('  async function readWalletEuroRows(', '  const familyLoanRange')}
  ${production('  window.budgetRpc = ', '  const travelSheet')}
  document.documentElement.classList.remove('budget-locked');
  document.getElementById('budget-login').hidden=true;
  const script=document.createElement('script');
  script.textContent=document.getElementById('budget-app-source').textContent;
  document.body.append(script);
})();`;
function windowBankData(state,serial){
  if(state==='legacy')return [[],[],[],[],[],[],[],[],[],[],[]];
  const id='eeeeeeeeeeeeeeee',mail='aaaaaaaaaaaaaaaa',paid='bbbbbbbbbbbbbbbb';
  const day=serial+1;
  const stamp=state==='newer'?'2032-02-29T23:13:01Z':'2032-02-29T23:05:01Z';
  const deb='source|2032-03-01/1212/1',cred='recipient|2032-03-01/3434/1';
  const paidHistory=state==='credited' ? [day,10,'Potwierdzona na karcie',deb,paid,day] : [day,10,'Wysłana z R2','MAIL:'+paid,paid];
  const settled=state==='credited'?[[deb,day,10,'POSTED_TEST','R2 API + R1 API','2032-02-29T23:14:00Z',cred]]:[];
  return [
    [['R1_BANK_API_V1','Zaksięgowane PLN','Dostępne PLN','Limit karty PLN'],[stamp,-365,state==='newer'?114.50:125,500]],
    [[id,'2032-02-29T23:10:01Z',day,'KARTA','','',1050,'PLN'],
      [mail,'2032-02-29T23:12:00Z',day,'RACHUNEK','CRDT','R2',500,'PLN'],
      [paid,'2032-02-29T23:13:00Z',day,'RACHUNEK','DBIT','R2',1000,'PLN']],
    [[],[9750],[8750]],[[id,'',day,1050,'R1','DO PRZYPISANIA']],[],[paidHistory],[],settled,[],[],state==='owner'?[
      ['Potwierdzono (UTC)','Rachunek','Waluta','Dostępne środki','Źródło'],
      ['2032-02-29T23:14:00Z','R1','PLN',185.55,'Odczyt właściciela w Erste'],
      ['2032-02-29T23:14:00Z','R2','PLN',72.45,'Odczyt właściciela w Erste']]:[]
  ];
}
const walletSourceRanges=[
  "'Automat - status dostepu DEV'!H1:K2","'Rejestr wiadomości Erste TEST'!A2:L","'Rejestr wiadomości Erste TEST'!M2:P",
  "'Kontrola alertów karty TEST'!A2:I","'Zwroty na kartę TEST'!A2:G","'Historia spłat karty TEST'!A2:F",
  "'Trade Republic transfery TEST'!A2:J","'Spłaty karty DEV'!A2:G","'Oszczednosci transfery DEV'!A2:H",
  "'Transfery Select TEST'!A1:J","'Zamknięcia rachunków'!H1:L"
];
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--no-sandbox']});
  try{
    const ctx=await browser.newContext({...devices['iPhone 15 Pro'],defaultBrowserType:'chromium',serviceWorkers:'block'});
    let state='ok',bankState='ok',requests=0;
    const monthEnd='2032-02-29',serial=(Date.parse(monthEnd)/86400000)+25569;
    const yearRows=[['konto wspólne',-24.63],['konto select',0],['gotówka PLN',5],['konto Alior Bank',6],
      ['konto Millennium',7],['karta kredytowa',-432],['konto Santander EUR',176,44,'EUR',serial-30,11],
      ['konto Revolut EUR (Seba)',64,16,'EUR']];
    await ctx.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.hostname==='sheets.googleapis.com'){
        requests++;
        assert.equal(route.request().method(),'GET');
        assert.equal(route.request().headers().authorization,'Bearer fixture');
        if(state==='outage')return route.fulfill({status:503,json:{error:'fixture'}});
        if(decodeURIComponent(url.pathname).includes("Wykonanie 2032'!T1:Y60"))return route.fulfill({json:{values:yearRows}});
        const ranges=url.searchParams.getAll('ranges');
        if(ranges[0]?.includes('status dostepu')){
          if(bankState==='partialEvidence' && ranges.length>1)return route.fulfill({status:503,json:{}});
          if(bankState==='missingSelect' && ranges.includes("'Transfery Select TEST'!A1:J"))return route.fulfill({status:400,json:{error:'Missing Select register'}});
          const sources=windowBankData(bankState,serial);
          return route.fulfill({json:{valueRanges:ranges.map(range=>{
            const index=walletSourceRanges.indexOf(range);
            assert(index>=0,'A wallet source must have a matching fixture');
            return {values:sources[index]};
          })}});
        }
        if(ranges[0]?.includes("Zamknięcia rachunków'!H1:L"))return route.fulfill({json:{valueRanges:[{values:[]}]}});
        if(url.searchParams.has('fields'))return route.fulfill({json:{sheets:[{data:[{rowData:[{values:[{
          userEnteredValue:{formulaValue:'=$L$34+$X$54'},effectiveValue:{numberValue:410}
        }]}]}]}]}});
        if(ranges[0].endsWith('!L34')){
          const split=state==='partial'?[300,109]:[300,110];
          return route.fulfill({json:{valueRanges:split.map(v=>({values:[[v]]}))}});
        }
        const savings=[['',0,0,0,1,'luty'],['',0,0,0,75,'marzec'],['',0,0,0,82,'marzec']];
        const closing=[['2032-01-31','Konto główne','PLN',99],[monthEnd,'Konto główne','PLN',55],
          [monthEnd,'Karta kredytowa – dostępny limit','PLN',160],[monthEnd,'Erste EUR','EUR',40]];
        const card=[['Data salda z aplikacji banku',serial],['Wykorzystanie karty wg banku',-340]];
        return route.fulfill({json:{valueRanges:[savings,closing,card].map(values=>({values}))}});
      }
      if(url.hostname!=='budget.test')return route.abort();
      const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
      if(file==='private-budget.js')return route.fulfill({contentType:'application/javascript',body:bridge});
      if(!/^[\w./-]+$/.test(file)||file.includes('..')||!fs.existsSync(file))return route.abort();
      return route.fulfill({path:file});
    });
    const page=await ctx.newPage();
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    await page.clock.setFixedTime(new Date('2032-02-29T23:15:00Z'));
    await page.goto('https://budget.test/');
    await page.locator('.budget-tabs [data-tab="balances"]').click();
    const status=page.locator('#balances-status'),refresh=page.locator('#wallet-refresh');
    const row=name=>page.locator('.wallet-row').filter({hasText:name}).first();
    const amount=name=>row(name).locator('strong').textContent();
    await status.filter({hasText:/^Odczyt z /}).waitFor();
    assert.match(await amount('Konto główne'),/87,50/);
    assert.match(await row('Konto główne').innerText(),/Saldo w budżecie: -24,63/);
    assert.match(await amount('Karta kredytowa'),/114,50/);
    assert.match(await row('Karta kredytowa').innerText(),/Potwierdzone dostępne: 125,00/);
    assert.match(await row('Karta kredytowa').innerText(),/oczekuje na potwierdzenie karty: 10,00/);
    bankState='missingSelect';
    await refresh.click();await status.filter({hasText:/^Odczyt z /}).waitFor();
    assert.match(await amount('Konto główne'),/87,50/);
    assert.match(await amount('Karta kredytowa'),/114,50/);
    bankState='partialEvidence';
    await refresh.click();
    await row('Karta kredytowa').locator('small').filter({hasText:'Ostatni odczyt alertów'}).waitFor();
    assert.match(await amount('Karta kredytowa'),/114,50/);
    bankState='credited';
    await refresh.click();
    await row('Karta kredytowa').locator('small').filter({hasText:'Spłaty potwierdzone po stronie karty'}).waitFor();
    assert.match(await amount('Karta kredytowa'),/124,50/);
    await refresh.click();await status.filter({hasText:/^Odczyt z /}).waitFor();
    assert.match(await amount('Karta kredytowa'),/124,50/);
    bankState='newer';
    await refresh.click();
    await row('Karta kredytowa').locator('small').filter({hasText:/Dostępne według Erste/}).waitFor();
    assert.doesNotMatch(await row('Karta kredytowa').innerText(),/Szacunek po blokadach|Spłata wysłana/);
    bankState='owner';
    await refresh.click();await row('Karta kredytowa').locator('strong').filter({hasText:'185,55'}).waitFor();
    assert.match(await row('Karta kredytowa').innerText(),/potwierdzone przez Ciebie w Erste/);
    assert.doesNotMatch(await row('Karta kredytowa').innerText(),/Szacunek po blokadach|Spłata wysłana/);
    assert.match(await amount('Konto główne'),/72,45/);
    bankState='legacy';
    await refresh.click();await status.filter({hasText:/^Odczyt z /}).waitFor();
    assert.match(await amount('Konto główne'),/72,45/);
    await page.clock.setFixedTime(new Date('2032-03-01T23:15:00Z'));
    await page.evaluate(()=>{window.nativeDown=true;});
    await refresh.click();await status.filter({hasText:/^Odczyt z arkusza/}).waitFor();
    assert.match(await amount('Konto główne'),/72,45/);
    assert.match(await row('Konto główne').innerText(),/29\.02\.2032.*55,00/);
    assert.match(await amount('Select'),/0,00/);
    assert.match(await amount('Karta kredytowa'),/185,55/);
    assert.match(await amount('Julka'),/75,00/);
    assert.match(await amount('oszczędnościowe'),/82,00/);
    assert.match(await row('Erste EUR').innerText(),/29\.02\.2032.*40,00 EUR/);
    assert.match(await amount('moje środki'),/300,00/);
    assert.match(await amount('razem'),/410,00/);
    state='partial';
    await refresh.click();await status.filter({hasText:/^Częściowy odczyt z arkusza/}).waitFor();
    assert.match(await row('moje środki').innerText(),/Ostatni odczyt/);
    assert.match(await amount('moje środki'),/300,00/);
    state='outage';
    await refresh.click();await status.filter({hasText:/Nie udało się.*Ostatni odczyt/}).waitFor();
    assert.match(await amount('Konto główne'),/72,45/);
    state='ok';yearRows[0][1]=81.12;
    await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    await status.filter({hasText:/^Odczyt z arkusza/}).waitFor();
    assert.match(await amount('Konto główne'),/72,45/);
    assert.match(await row('Konto główne').innerText(),/Saldo w budżecie: 81,12/);
    assert.doesNotMatch(await row('moje środki').innerText(),/Ostatni odczyt/);
    const before=requests;
    await page.evaluate(()=>{window.budgetViewerRole='viewer';});
    await refresh.click();await status.filter({hasText:/Nie udało się/}).waitFor();
    assert.equal(requests,before);
    assert.deepEqual(errors,[]);
    console.log('PASS: wallet native, authenticated workbook fallback, month boundary and openings, exact currencies and credit, partial provenance, retry and viewer isolation');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
