const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium, devices} = require('playwright');

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM, args: ['--no-sandbox']});
  try {
    const context = await browser.newContext({...devices['iPhone 15 Pro'], timezoneId: 'America/New_York', serviceWorkers: 'block'});
    const root = 'https://budget.test/budzet-rodzinny/';
    await context.route('**/*', route => route.request().url() === root
      ? route.fulfill({path:'index.html',contentType:'text/html'})
      : route.abort());
    const page=await context.newPage();
    const manifest=JSON.parse(fs.readFileSync('manifest.webmanifest','utf8'));
    const legacy=JSON.parse(fs.readFileSync('manifest-santa-2026.webmanifest','utf8'));
    const worker=fs.readFileSync('sw.js','utf8');
    assert.deepEqual(legacy,manifest,'existing installed manifest remains compatible');
    assert.equal(manifest.id,'budzet-rodzinny');
    assert.equal(manifest.start_url,'./');
    assert.equal(manifest.scope,'./');
    assert.equal(manifest.name,'Budżet 2027');
    assert.equal(manifest.short_name,'Budżet 2027');
    function checkIcon(path,size){
      const png=fs.readFileSync(path);
      assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a');
      assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[size,size]);
      assert.ok(worker.includes("'./"+path+"'"),'offline asset '+path);
    }
    const touch='icons/wallet-private-2027-180.png';
    checkIcon(touch,180);
    for(const icon of manifest.icons){assert.match(icon.src,/wallet-private-2027-/);checkIcon(icon.src,parseInt(icon.sizes,10));}
    for(const path of ['manifest.webmanifest','manifest-santa-2026.webmanifest'])assert.ok(worker.includes("'./"+path+"'"));
    for(const stamp of ['2027-01-01T00:00:00Z','2027-01-06T22:59:59Z','2027-01-06T23:00:00Z','2027-12-24T12:00:00Z']){
      await page.clock.setFixedTime(new Date(stamp));
      await page.goto(root);
      await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
      assert.equal(await page.locator('link[rel="apple-touch-icon"]').getAttribute('href'),'./'+touch);
      assert.equal(await page.locator('link[rel="manifest"]').getAttribute('href'),'./manifest.webmanifest');
      assert.equal(await page.locator('meta[name="apple-mobile-web-app-title"]').getAttribute('content'),'Budżet 2027');
    }
    console.log('PASS: year-round icon, PNG dimensions, offline list, stable manifest identity and iPhone metadata.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
