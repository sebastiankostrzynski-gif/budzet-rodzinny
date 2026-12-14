const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const {chromium,devices}=require('playwright');

(async()=>{
  const build='phone-audit-v18', prior='phone-audit-v17';
  let version=prior, browser;
  const server=http.createServer((request,response)=>{
    const file=new URL(request.url,'http://fixture').pathname.replace(/^\/app\/?/,'')||'index.html';
    if(file.includes('/') && !file.startsWith('icons/')){response.writeHead(404).end();return;}
    if(file==='index.html'){
      response.setHeader('content-type','text/html');
      response.end('<!doctype html><meta charset="utf-8"><section id="budget-login"></section><div id="view"></div><script src="phone-client.js"></script><script>window.rows=[];window.appClient=BudgetPhoneClient.start({isOwner:()=>window.owner===true,canReload:()=>!window.editing,append:row=>rows.push(row)});</script>');
    }else if(file==='launch-screen.html')response.end('<section id="budget-login"></section>');
    else if(fs.existsSync(file)){
      response.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');
      const content=fs.readFileSync(file);
      response.end(['sw.js','phone-client.js'].includes(file)?content.toString().replaceAll(build,version):content);
    }else response.writeHead(404).end();
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--no-sandbox']});
    const context=await browser.newContext({...devices['iPhone 15 Pro'],defaultBrowserType:'chromium'});
    const page=await context.newPage();
    await page.goto('http://127.0.0.1:'+server.address().port+'/app/');
    await page.waitForFunction(()=>navigator.serviceWorker.controller);
    const shell=()=>page.evaluate(async()=>{
      const channel=new MessageChannel();
      const reply=new Promise(resolve=>channel.port1.onmessage=e=>resolve(e.data));
      navigator.serviceWorker.controller.postMessage('budget-shell-version',[channel.port2]);return reply;
    });
    assert.equal(await shell(),'budzet-rodzinny-shell-'+prior);
    await page.evaluate(()=>{window.editing=true;document.querySelector('#view').textContent='unsaved';window.changed=new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));});
    version=build;
    await page.evaluate(async()=>(await navigator.serviceWorker.ready).update());
    await page.waitForFunction(async({build,prior})=>{const keys=await caches.keys();return keys.includes('budzet-rodzinny-shell-'+build) && !keys.includes('budzet-rodzinny-shell-'+prior);},{build,prior});
    await page.evaluate(()=>window.changed?.then(()=>true));
    assert.equal(await shell(),'budzet-rodzinny-shell-'+build);
    assert.equal(await page.locator('#view').innerText(),'unsaved','worker activated without discarding the editor');
    const navigation=page.waitForNavigation();
    await page.evaluate(()=>{window.editing=false;window.dispatchEvent(new Event('focus'));});
    await navigation;
    for(const name of ['phone-client.js','private-budget.js','income-category-search.js','budget-entry-notes.js','expense-editor.html','split-validation.js']){
      const cached=await page.evaluate(async({name,build})=>{
        const cache=await caches.open('budzet-rodzinny-shell-'+build);
        return await (await cache.match(name)).text();
      },{name,build});
      assert.equal(cached,fs.readFileSync(name,'utf8'));
    }
    await context.setOffline(true);
    await page.reload();
    assert.equal(await shell(),'budzet-rodzinny-shell-'+build);
    assert.equal(await page.evaluate(()=>typeof window.appClient.queue),'function','new page and JS boot offline');
    await context.setOffline(false);
    await page.evaluate(()=>{
      const view=document.querySelector('#view');
      view.innerHTML='<details data-state="difference" data-raw="-1200" data-explained="-700" data-residual="-500"><time datetime="2030-01-01T10:00:00Z"></time></details>';
      const panel=view.firstElementChild,stamp=new Date().toISOString();
      window.appClient.queue('PRZYPISZ_WYDATKI',stamp,3,14,panel);
    });
    await page.waitForTimeout(1000);
    assert.equal(await page.evaluate(()=>rows.length),0,'logged-out phone does not report');
    await page.evaluate(()=>{
      window.owner=true;
      window.appClient.queue('PRZYPISZ_WYDATKI',new Date().toISOString(),3,14,document.querySelector('#view details'));
    });
    await page.waitForFunction(()=>rows.length===1);
    const row=await page.evaluate(()=>rows[0]);
    assert.deepEqual(row.slice(2,6),['IOS_WEB',build,'budzet-rodzinny-shell-'+build,'PRZYPISZ_WYDATKI']);
    assert.deepEqual(row.slice(7,12),[3,14,-1200,-700,-500]);
    assert.equal(row.length,18);
    const pwa=await context.newPage();
    await pwa.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true}));
    await pwa.goto(page.url());
    await pwa.evaluate(()=>{
      window.owner=true;
      window.appClient.wallet([{name:'Konto główne',amount:12.34},{name:'Konto oszczędnościowe',amount:20},{name:'Karta kredytowa · Dostępne',amount:150}],new Date().toISOString(),'OK',document.querySelector('#view'));
    });
    await pwa.waitForFunction(()=>rows.length===1);
    const wallet=await pwa.evaluate(()=>rows[0]);
    assert.equal(wallet.length,18);assert.equal(wallet[2],'IOS_PWA');assert.notEqual(wallet[1],row[1]);
    assert.deepEqual(wallet.slice(13,16),[1234,2000,15000]);assert.deepEqual(wallet.slice(6,13),Array(7).fill(''));
    console.log('PASS: real mobile browser cache upgraded from earlier build, retained editor, loaded current JS offline; separate owner-only PWA and browser view receipts.');
  }finally{if(browser)await browser.close();server.closeAllConnections();server.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
