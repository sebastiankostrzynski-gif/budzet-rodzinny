const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium, devices} = require('playwright');

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM, args: ['--no-sandbox']});
  try {
    const context = await browser.newContext({...devices['iPhone 15 Pro'], timezoneId: 'America/New_York', serviceWorkers: 'block'});
    const root = 'https://budget.test/budzet-rodzinny/';
    await context.route('**/*', route => route.request().url() === root
      ? route.fulfill({path: 'index.html', contentType: 'text/html'})
      : route.abort());
    const page = await context.newPage();
    const regular = JSON.parse(fs.readFileSync('manifest.webmanifest', 'utf8'));
    const worker = fs.readFileSync('sw.js', 'utf8');
    function checkIcon(path, size) {
      const png = fs.readFileSync(path);
      assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a');
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [size, size]);
      assert.ok(worker.includes("'./" + path + "'"), 'offline asset ' + path);
    }
    async function check(suffix) {
      const touch = 'icons/wallet' + suffix + '-180.png';
      const path = 'manifest' + suffix + '.webmanifest';
      assert.equal(await page.locator('link[rel="apple-touch-icon"]').getAttribute('href'), './' + touch);
      assert.equal(await page.locator('link[rel="manifest"]').getAttribute('href'), './' + path);
      checkIcon(touch, 180);
      assert.ok(worker.includes("'./" + path + "'"));
      const manifest = JSON.parse(fs.readFileSync(path, 'utf8'));
      const icons = regular.icons.map(icon => ({...icon, src:icon.src.replace('wallet-', 'wallet' + suffix + '-')}));
      assert.deepEqual(manifest, {...regular, icons}, 'identity, start URL and scope must stay unchanged');
      for (const icon of icons) checkIcon(icon.src, parseInt(icon.sizes, 10));
    }
    const santa = '-santa-2026';
    await page.clock.setFixedTime(new Date('2026-12-11T22:59:59Z'));
    await page.goto(root);
    await check('');
    for (const [stamp, expected] of [
      ['2026-12-11T23:00:00Z', santa], ['2026-12-24T19:00:00Z', santa],
      ['2027-01-06T22:59:59Z', santa], ['2027-01-06T23:00:00Z', ''],
      ['2027-12-24T12:00:00Z', '']
    ]) {
      await page.clock.setFixedTime(new Date(stamp));
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await check(expected);
      await page.reload();
      await check(expected);
    }
    console.log('PASS: Warsaw holiday dates, resumed and newly opened app, PNGs, offline list and manifest identity.');
  } finally {await browser.close();}
})().catch(error => {console.error(error);process.exitCode=1;});
