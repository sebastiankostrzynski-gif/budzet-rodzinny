const SHELL_CACHE = 'budzet-rodzinny-shell-month-outlook-quiet-v24';
const RUNTIME_CACHE = 'budzet-rodzinny-runtime-v8';

const APP_SHELL = [
  './',
  './index.html',
  './icons/start-wallet.webp',
  './new-loans.js', './mortgage-payments.js', './loan-terms.js', './loan-terms.css',
  './category-art-test.css', './icons/credit-savings-atlas.webp',
  './icons/glass-savings.webp', './icons/glass-credit.webp', './icons/glass-wallet.webp',
  './queue.html',
  './manual-entry.html',
  './budget-plan.js', './budget-picker.js', './budget-entry-notes.js', './finance-ui.css',
  './inflows.html', './income-reconciliation.js', './income-category-search.js','./internal-transfers.js', './wallet-evidence.js', './revolut-eur.js',
  './queue-transport.js',
  './manifest.webmanifest',
  './manifest-santa-2026.webmanifest',
  './icons/wallet-santa-2026-192.png',
  './icons/wallet-santa-2026-512.png',
  './icons/wallet-santa-2026-180.png',
  './icons/wallet-192.png',
  './icons/wallet-512.png',
  './icons/wallet-180.png'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);

    // Kod aplikacji musi być kompletny. Ikony/manifest nie mogą
    // zablokować instalacji nowej wersji, gdy chwilowo zwrócą błąd CDN/GitHub.
    const criticalUrl = new URL('./index.html', self.registration.scope).href;
    const criticalResponse = await fetch(
      new Request(criticalUrl, { cache: 'no-store' })
    );

    if (!criticalResponse || !criticalResponse.ok) {
      throw new Error('Nie udało się zapisać krytycznego index.html.');
    }

    const authUrl = new URL('./private-budget.js', self.registration.scope).href;
    const authResponse = await fetch(authUrl, {cache:'no-store'});
    if (!authResponse.ok) throw new Error('Nie udało się pobrać modułu logowania.');
    await cache.put(authUrl,authResponse);
    await Promise.all(['expense-editor.html','split-validation.js','assignment-form.js','assignment-form.css','new-loans.js','budget-plan.js','budget-picker.js','finance-ui.css','phone-client.js','income-reconciliation.js','income-category-search.js','budget-entry-notes.js','internal-transfers.js','wallet-evidence.js','revolut-eur.js'].map(async name=>{
      const url=new URL(name,self.registration.scope);
      const asset=await fetch(url,{cache:'no-store'});
      if(!asset.ok)throw Error('Nie udało się przygotować aplikacji.');
      await cache.put(url,asset);
    }));
    const viewUrl = new URL('./launch-screen.html', self.registration.scope);
    const view = await fetch(viewUrl, {cache:'no-store'});
    if (!view.ok) throw Error('Nie udało się pobrać ekranu startowego.');
    const shell = await criticalResponse.text();
    const start = shell.indexOf('<section id="budget-login"');
    const end = shell.indexOf('</section>', start);
    if (start < 0 || end < 0) throw Error('Brak ekranu startowego w aplikacji.');
    const html = shell.slice(0,start) + await view.text() + shell.slice(end + '</section>'.length);
    const headers = new Headers(criticalResponse.headers);
    for (const key of ['content-length','content-encoding','etag']) headers.delete(key);
    const themedShell = new Response(html,{headers});
    await cache.put(criticalUrl, themedShell.clone());
    await cache.put(self.registration.scope, themedShell);

    const optionalPaths = APP_SHELL.filter(path => !['./index.html','./','./new-loans.js','./budget-plan.js','./budget-picker.js','./finance-ui.css','./income-reconciliation.js', './internal-transfers.js','./wallet-evidence.js','./revolut-eur.js'].includes(path));
    await Promise.all(
      optionalPaths.map(async path => {
        try {
          const absoluteUrl = new URL(path, self.registration.scope).href;
          const response = await fetch(
            new Request(absoluteUrl, { cache: 'no-store' })
          );
          if (response && response.ok) {
            await cache.put(absoluteUrl, response.clone());
          }
        } catch (_) {
          // Pliki opcjonalne nie mogą zablokować aktualizacji aplikacji.
        }
      })
    );
  })());
  self.skipWaiting();
});

self.addEventListener('message', event => {
  if (event.data==='budget-shell-version' && event.ports[0])event.ports[0].postMessage(SHELL_CACHE);
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(key =>
          key.startsWith('budzet-rodzinny-shell-') && key !== SHELL_CACHE
        )
        .map(key => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

async function matchShell_(request) {
  const cache = await caches.open(SHELL_CACHE);

  return (
    await cache.match(request, { ignoreSearch: true }) ||
    await cache.match('./index.html') ||
    await cache.match('./') ||
    null
  );
}

async function fetchAndCache_(request) {
  const response = await fetch(request, { cache: 'no-store' });

  if (response && response.ok) {
    const cache = await caches.open(SHELL_CACHE);
    await cache.put(request, response.clone());
  }

  return response;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const isNavigation =
    request.mode === 'navigate' ||
    url.pathname.endsWith('/index.html');

  if (isNavigation) {
    // TRUE LOCAL-FIRST:
    // podczas startu aplikacji NIE uruchamiamy sieci równolegle.
    // Najpierw oddajemy lokalny shell. Internet jest używany wyłącznie,
    // gdy na urządzeniu nie ma jeszcze żadnej kopii aplikacji.
    event.respondWith((async () => {
      const homePath = new URL(self.registration.scope).pathname;
      const isShell = url.pathname === homePath || url.pathname === homePath + 'index.html';
      if (!isShell) {
        const cache = await caches.open(SHELL_CACHE);
        const exact = await cache.match(request, { ignoreSearch: true });
        if (exact) return exact;
        try { return await fetchAndCache_(request); } catch (_) { return Response.error(); }
      }
      const cached = await matchShell_(request);
      if (cached) return cached;

      try {
        return await fetchAndCache_(request);
      } catch (_) {
        return new Response(
          '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Budżet rodzinny</title><p>Brak połączenia i brak lokalnej kopii aplikacji.</p>',
          { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      }
    })());
    return;
  }

  // Pozostałe lokalne pliki statyczne: także cache-first.
  event.respondWith((async () => {
    const cache = await caches.open(SHELL_CACHE);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;

    try {
      return await fetchAndCache_(request);
    } catch (_) {
      return Response.error();
    }
  })());
});




