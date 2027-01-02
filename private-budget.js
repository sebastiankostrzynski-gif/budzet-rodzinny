(() => {
  'use strict';
  const endpoint = 'https://script.googleapis.com/v1/scripts/AKfycbxJ3Y1YJVX-PdJ0Nn68KuHCBFmX0t2Nl8xbubKF4WflS-7uXlilJKxCDpHsc5jL9RGsTA:run';
  const clientId = '346154367588-kd2si4cjh6hgelh9jhujbiph73e67l5m.apps.googleusercontent.com';
  const testFileId = '1ZgQJZ6_7BzwhBtRZMAP5UdVuPi0ynDYPmkDZNU3PWMo';
  const clientView=BudgetPhoneClient.start({
    isOwner:()=>!window.budgetYearFallback && window.budgetViewerRole==='owner' && gate.hidden && Boolean(token) && Date.now()<expires,
    canReload:()=>Boolean(document.querySelector('#app #budget-refresh')) && !document.querySelector('dialog[open]') &&
      !Array.from(document.querySelectorAll('iframe')).some(frame=>frame.getBoundingClientRect().height>10) &&
      !document.activeElement?.matches('input,textarea,select,[contenteditable=true]') &&
      !assignments().some(j=>j.phase!=='confirmed' && j.phase!=='error'),
    append:row=>queueSheets(encodeURIComponent("'Stan aplikacji iPhone'!A:R")+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',
      {method:'POST',body:JSON.stringify({values:[row]})})
  });
  window.budgetPhoneWallet=clientView.wallet;
  const gate = document.getElementById('budget-login');
  const status = gate.querySelector('[role=status]');
  const button = gate.querySelector('button');
  let calendarRead;
  let token = '', expires = 0, started = false, client;
  const verifiedKey = 'budget-verified-test-file-v1';
  const cacheKey = 'budget-fresh-cache-test-v1';
  const sessionKey = 'budget-google-session-v1';
  const accountHintKey = 'budget-google-account-hint-v1';
  const sessionValid = () => !!token && Date.now() + 30000 < expires;
  const accountHint = () => {
    try {
      const value=localStorage.getItem(accountHintKey)||'';
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length < 250 ? value : '';
    } catch {return '';}
  };
  // Only remember the email verified by Google after successful owner/viewer validation.
  // Never send the bearer token to GitHub Pages or use a guessed email as login_hint.
  function rememberAccountHint() {
    if(!sessionValid() || !['owner','viewer'].includes(window.budgetViewerRole))return;
    const issued=token;
    fetch('https://www.googleapis.com/oauth2/v3/userinfo',{
      headers:{Authorization:'Bearer '+issued},cache:'no-store',credentials:'omit',redirect:'error'
    }).then(async response=>{
      if(!response.ok)return;
      const identity=await response.json();
      const email=String(identity.email||'');
      if(![true,'true'].includes(identity.email_verified) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
         email.length>=250 || token!==issued || !sessionValid())return;
      try{localStorage.setItem(accountHintKey,email);}catch(_){}
    }).catch(()=>{});
  }
  function clearSession() {
    calendarRead=undefined;
    for (const name of ['sessionStorage','localStorage']) {
      try { window[name].removeItem(sessionKey); } catch (_) {}
    }
  }
  function rememberSession() {
    const saved=JSON.stringify({token, expires});
    // Keep the short-lived Google token across iOS PWA restarts. It is never
    // sent to GitHub Pages and is discarded as soon as it expires.
    for (const name of ['sessionStorage','localStorage']) {
      try { window[name].setItem(sessionKey, saved); } catch (_) {}
    }
  }
  function restoreSession() {
    let best=null;
    for (const name of ['sessionStorage','localStorage']) {
      try {
        const saved=JSON.parse(window[name].getItem(sessionKey)||'null');
        if(saved && typeof saved.token==='string' && saved.token && Number(saved.expires)>Date.now()+30000 &&
          (!best || Number(saved.expires)>Number(best.expires)))best=saved;
      } catch (_) {}
    }
    if(best){token=best.token;expires=Number(best.expires);rememberSession();return true;}
    clearSession(); return false;
  }
  const remembered = () => { try { return localStorage.getItem(verifiedKey) === testFileId; } catch (_) { return false; } };
  function script(src) {
    return new Promise((resolve,reject) => {
      const el = document.createElement('script');
      el.src = src; el.onload = resolve; el.onerror = () => reject(Error('Nie udało się pobrać logowania Google.')); document.head.append(el);
    });
  }
  function lock(message) {
    document.getElementById('budget-year-plan')?.remove();
    document.documentElement.classList.add('budget-locked');
    window.dispatchEvent(new Event('budget-reserve-lock'));
    gate.hidden=false;status.textContent=message;
    button.textContent=sessionValid()?'Ponów otwarcie budżetu':accountHint()||remembered()?'Otwórz budżet':'Zaloguj się przez Google';
    button.disabled=!client;
    const switchAccount=gate.querySelector('[data-switch-account]');
    if(switchAccount) {
      switchAccount.hidden=!client || (!accountHint() && !remembered());
      switchAccount.disabled=!client;
    }
  }

  // Opt-in, owner-only, local diagnostics. Never record arguments, URLs or responses.
  const diagnosticOps = new Set(['getViewerRole','getBudgetStartup','getBudgetData','getBudgetDataFresh','getCategoryDetails','getCategoryDetailsBundle','getBudgetEntries','getRefreshState','getSavingsData','getDebtsData','getAccountBalances','saveInstallmentSplit','sheets-read','sheets-write','form-read','form-write']);
  const diagnosticKey = 'budget-performance-v1';
  let diagnosticEnabled = false, diagnosticRows = [], diagnosticTrial = 0, diagnosticPanel;
  let diagnosticNetwork = 'unknown', diagnosticCache = 'unknown', diagnosticPhase = 'before';
  try { const d=JSON.parse(localStorage.getItem(diagnosticKey)||'null');
    if(d){diagnosticEnabled=d.enabled===true;diagnosticRows=Array.isArray(d.rows)?d.rows.slice(-300):[];diagnosticTrial=Number(d.trial)||0;
      diagnosticNetwork=['wifi','cellular','cloud','unknown'].includes(d.network)?d.network:'unknown';
      diagnosticCache=['cold','warm','unknown'].includes(d.cache)?d.cache:'unknown'; diagnosticPhase=d.phase==='after'?'after':'before';}
  } catch(_){}
  function diagnosticStore(){try{localStorage.setItem(diagnosticKey,JSON.stringify({enabled:diagnosticEnabled,rows:diagnosticRows,trial:diagnosticTrial,network:diagnosticNetwork,cache:diagnosticCache,phase:diagnosticPhase}));}catch(_){} }
  function diagnosticRecord(kind,operation,ms,ok,bytes){
    if(!diagnosticEnabled||window.budgetViewerRole!=='owner')return;
    diagnosticRows.push({build:'fast-v55',trial:diagnosticTrial,phase:diagnosticPhase,network:diagnosticNetwork,cache:diagnosticCache,
      kind,operation,ms:Math.max(0,Math.round(ms)),ok:!!ok,bytes:null,
      atMs:Math.round(performance.now()),mode:matchMedia('(display-mode: standalone)').matches?'pwa':'browser'});
    if(diagnosticRows.length>300)diagnosticRows.shift(); diagnosticStore();
    const count=diagnosticPanel?.querySelector('[data-count]');if(count)count.textContent='Zdarzenia: '+diagnosticRows.length;
  }
  async function diagnosticMeasure(operation,task){
    if(!diagnosticEnabled||window.budgetViewerRole!=='owner')return task();
    const name=diagnosticOps.has(operation)?operation:'other',start=performance.now();
    try{const result=await task(); diagnosticRecord('request',name,performance.now()-start,true,0);return result;}
    catch(e){diagnosticRecord('request',name,performance.now()-start,false,0);throw e;}
  }
  window.budgetDiagnosticMark=(stage)=>{
    if(!['budget-current','category-current','category-cache','queue-current','write-confirmed','view-rendered'].includes(stage))return;
    diagnosticRecord('milestone',stage,performance.now()-diagnosticActionStart,true,0);
  };
  let diagnosticActionStart=0;
  function mountDiagnostics(){
    if(window.budgetViewerRole!=='owner'||diagnosticPanel)return;
    diagnosticPanel=document.createElement('details');diagnosticPanel.id='budget-diagnostics';
    diagnosticPanel.style.cssText='margin:24px 20px 120px;padding:12px;font:14px system-ui;color:#315849';
    diagnosticPanel.innerHTML=`<summary>Pomiary szybkości · tylko właściciel</summary><p>Pomiar lokalny, bez kwot i danych transakcji. Zdarzenia „request” mierzą komunikację, a nie trwałość zapisu. „write-confirmed” pojawia się dopiero po potwierdzeniu operacji. Eksportujesz raport samodzielnie.</p>
      <label><input type="checkbox" data-enable> Włącz pomiar</label>
      <p><label>Połączenie <select data-network><option value="unknown">Nieokreślone</option><option value="wifi">Wi-Fi</option><option value="cellular">LTE / 5G</option><option value="cloud">Przeglądarka chmurowa</option></select></label></p>
      <p><label>Pamięć <select data-cache><option value="unknown">Nieokreślona</option><option value="cold">Zimny start</option><option value="warm">Dane w pamięci</option></select></label></p>
      <p><label>Seria <select data-phase><option value="before">Przed</option><option value="after">Po</option></select></label></p>
      <button type="button" data-trial>Nowa próba</button> <button type="button" data-export>Eksportuj pomiary</button> <button type="button" data-clear>Wyczyść pomiary</button><p data-count></p><p>Po „Nowa próba” wykonaj jedną czynność. Dla startu zamknij i otwórz PWA. Powtórz pięć razy na każdej sieci. Nie twórz fikcyjnych płatności. Etapy bez znacznika pozostają niezmierzone. Wersja fast-v55.</p>`;
    diagnosticPanel.hidden=!new URLSearchParams(location.search).has('diagnostyka');
    document.body.append(diagnosticPanel);
    const q=x=>diagnosticPanel.querySelector(x);
    q('[data-enable]').checked=diagnosticEnabled;q('[data-network]').value=diagnosticNetwork;q('[data-cache]').value=diagnosticCache;q('[data-phase]').value=diagnosticPhase;
    q('[data-enable]').onchange=e=>{diagnosticEnabled=e.target.checked;diagnosticStore();};
    for(const field of ['network','cache','phase'])q('[data-'+field+']').onchange=e=>{if(field==='network')diagnosticNetwork=e.target.value;if(field==='cache')diagnosticCache=e.target.value;if(field==='phase')diagnosticPhase=e.target.value;diagnosticStore();};
    q('[data-trial]').onclick=()=>{diagnosticTrial++;diagnosticActionStart=performance.now();diagnosticStore();q('[data-count]').textContent='Próba '+diagnosticTrial;diagnosticPanel.open=false;};
    q('[data-clear]').onclick=()=>{diagnosticRows=[];diagnosticStore();q('[data-count]').textContent='Wyczyszczono';};
    q('[data-export]').onclick=()=>{if(window.budgetViewerRole!=='owner')return;const blob=new Blob([JSON.stringify({schema:1,units:'ms',note:'bytes not measured; no network auto-detection; milestones absent = unmeasured',rows:diagnosticRows},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='budzet-pomiary.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);};
    document.addEventListener('click',e=>{if(!diagnosticEnabled||diagnosticPanel.contains(e.target)||!e.target.closest('button,summary,select'))return;
      diagnosticActionStart=performance.now();const clickedAt=diagnosticActionStart;diagnosticRecord('interaction','click',0,true,0);
      requestAnimationFrame(()=>diagnosticRecord('interaction','next-frame',performance.now()-clickedAt,true,0));},true);
    diagnosticRecord('lifecycle','owner-ready',performance.now(),true,0);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden){diagnosticActionStart=performance.now();diagnosticRecord('lifecycle','resume',0,true,0);}});
  }

  // Share only concurrent reads; never cache results or coalesce writes.
  const readFlights = new Map();
  const readMethods = new Set(['getBudgetData','getBudgetDataFresh','getCategoryDetails',
    'getCategoryDetailsBundle','getBudgetEntries','getRefreshState','getSavingsData',
    'getDebtsData','getAccountBalances']);
  const performanceSamples = [];
  window.budgetPerformance = () => performanceSamples.map(sample => ({...sample}));
  function invalidateReadFlights() { readFlights.clear(); }
  window.addEventListener('budget-assignment-saved', invalidateReadFlights);
  function shareRead(key, task) {
    if (readFlights.has(key)) return readFlights.get(key);
    const started = performance.now();
    const promise = Promise.resolve().then(task);
    readFlights.set(key, promise);
    const finish = ok => {
      if (readFlights.get(key) === promise) readFlights.delete(key);
      performanceSamples.push({operation:key.split('|')[0], milliseconds:Math.round(performance.now()-started), ok});
      if (performanceSamples.length > 100) performanceSamples.shift();
    };
    promise.then(() => finish(true), () => finish(false));
    return promise;
  }
  function rpc(method,args) {
    if (!readMethods.has(method)) { invalidateReadFlights(); return rpcRequest(method,args); }
    return shareRead(method+'|'+token+'|'+JSON.stringify(args), () => rpcRequest(method,args));
  }
  function rpcRequest(method,args) { return diagnosticMeasure(method,()=>rpcRequestRaw(method,args)); }
  async function rpcRequestRaw(method,args) {
    if (window.budgetYearFallback && !readMethods.has(method) && !['getViewerRole','getBudgetStartup'].includes(method))
      throw Error('Zapis wstrzymany: wykonanie 2027 nie jest potwierdzone.');
    if (!token || Date.now() >= expires) {
      lock('Zaloguj się, aby odświeżyć prywatny budżet.');
      throw Error('Sesja wygasła.');
    }
    const res = await fetch(endpoint,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({function:method,parameters:args})});
    if(res.status===401){token='';expires=0;clearSession();lock('Sesja wygasła. Zaloguj się ponownie.');}
    const data=await res.json();
    if(!res.ok || data.error) {
      const error=Error(data.error?.details?.[0]?.errorMessage || data.error?.message || 'Błąd połączenia z budżetem.');
      error.httpStatus=res.status;
      throw error;
    }
    if(!data.done || !data.response) throw Error('Google nie potwierdził wykonania operacji.');
    if (method==='getBudgetData' || method==='getBudgetDataFresh') {
      return checkedDashboard(data.response.result, args, method === 'getBudgetData');
    }
    return data.response.result;
  }
  async function checkedDashboard(snapshot, args, retryFresh) {
    if (!BudgetPlan.usesTransferLedger(snapshot)) return snapshot;
    const verified = await verifyMonthlyFunds(snapshot);
    if (verified) return verified;
    if (retryFresh) return rpc('getBudgetDataFresh', args);
    throw Error('Dane budżetu zmieniły się w trakcie odczytu. Odśwież budżet.');
  }
  const scheduleRange = encodeURIComponent("'Harmonogramy nadpłat TEST'!A2:E");
  let scheduleVersion = 0;
  let loadedSchedules = [];
  const recentSchedules = new Map();

  function scheduleCents(value) {
    if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+$/.test(value))) return null;
    const cents = Number(value);
    return Number.isSafeInteger(cents) && cents >= 0 ? cents : null;
  }

  // A bank-schedule balance is a dated observation, not a financial transaction.
  // Tie it to the exact capital/interest baseline and set of booked payments.
  function mortgageInterestKey(snapshot, period) {
    const mortgage=period?.items.find(i=>i.id==='hipoteka');
    if(!mortgage)return '';
    const principal=Math.round(mortgage.principal*100);
    const base=mortgage.scheduleBaseCents??Math.round(mortgage.interest*100);
    if(![principal,base].every(n=>Number.isSafeInteger(n)&&n>=0))return '';
    const payments=(snapshot.installments||[]).filter(p=>p.key===period.key&&p.split?.[2]==='hipoteka')
      .map(p=>JSON.stringify([p.bank,p.paid,p.split.slice(0,5)])).sort();
    return period.key+'|SALDO_ODSETEK_V1|'+JSON.stringify([principal,base,payments]);
  }

  function applySchedules(snapshot, rows) {
    const schedules = new Map();
    for (const row of rows) {
      if (scheduleCents(row[2]) !== null) schedules.set(row[0], row);
    }
    // Reconcile successive months against interest actually paid. A newer
    // independent bank balance takes precedence when the roll-forward differs.
    const history = new Map();
    const result = new Map();
    for (const period of [...snapshot.periods].sort((a,b) => a.key.localeCompare(b.key))) {
      const mortgage = period.items.find(item => item.id === 'hipoteka');
      if (!mortgage) continue;
      const original = mortgage.scheduleBaseCents ?? Math.round(mortgage.interest * 100);
      const payments = (snapshot.installments || []).filter(p =>
        p.key === period.key && p.split?.[2] === 'hipoteka');
      const charged = payments.map(p => scheduleCents(p.split[4]));
      const comparisons = payments.filter(p => p.bank.startsWith('mBank · nadpłata '))
        .map(p => schedules.get(p.key + '|' + p.bank))
        .filter(row => row && [row[1],row[2],row[3]].every(v => scheduleCents(v) !== null));
      const savings = comparisons.reduce((sum,row) =>
        sum + scheduleSaving(Number(row[1]),Number(row[2]),Number(row[3])), 0);
      const [year,month] = period.key.split('-').map(Number);
      const previous = history.get(new Date(Date.UTC(year,month-2,1)).toISOString().slice(0,7));
      const paid = charged.reduce((sum,cents) => sum + cents,0);
      let after = original;
      if (previous && charged.every(cents => cents !== null) &&
          (original === previous.original - paid || original === previous.after - paid)) {
        after = previous.after - paid - savings;
      } else if (comparisons.length === 1 && original === Number(comparisons[0][1]) - Number(comparisons[0][3])) {
        after = Number(comparisons[0][2]);
      }
      if (!Number.isSafeInteger(after) || after < 0) after = original;
      const observation=schedules.get(mortgageInterestKey(snapshot,period));
      if(observation && scheduleCents(observation[1])===original && scheduleCents(observation[2])!==null &&
        Number.isFinite(Date.parse(observation[4])))after=Number(observation[2]);
      history.set(period.key,{original,after});
      if (after === Math.round(mortgage.interest * 100)) continue;
      const delta = after - Math.round(mortgage.interest * 100);
      const adjust = amount => (Math.round(amount * 100) + delta) / 100;
      const items = period.items.map(i => i === mortgage ? {...i, scheduleBaseCents:original,
        interest:after / 100, total:adjust(i.total)} : i);
      result.set(period.key,{...period, items, interest:adjust(period.interest), total:adjust(period.total)});
    }
    return {...snapshot, periods:snapshot.periods.map(p => result.get(p.key) || p)};
  }

  const revolutApi = {request:portfolioRequest, cells:creditCells, replace:creditReplace, cents:portfolioCents,
    values:name=>queueSheets(encodeURIComponent(name)+'?valueRenderOption=UNFORMATTED_VALUE')};

  async function openInterestForm(onSaved,onlyAccount=null,mount=null,onClose=null) {
    // The 2027 queue uses a native inline disclosure, not a second modal.
    const dialog=document.createElement(mount?'div':'dialog');
    dialog.className=mount?'fx-dialog tr-interest-inline':'fx-dialog';
    const closeForm=()=>{if(mount){dialog.remove();onClose?.();}else dialog.close();};
    const interestTitle=onlyAccount==='TRRazem'?'Odsetki TR – Sebastian i tata':onlyAccount==='TREwa'?'Odsetki TR – Ewa':'Odsetki od oszczędności';
    dialog.setAttribute('aria-label',interestTitle);
    dialog.innerHTML=`<form>
      <h2>${interestTitle}</h2>
      <label>Miesiąc<select name="month" required></select></label>
      <label>Rachunek<select name="account" required></select></label>
      <label>Sposób wpisania<select name="entryMode" disabled>
        <option value="gross">Odsetki brutto i podatek</option><option value="net">Kwota netto</option>
      </select></label>
      <label>Odsetki brutto (zł)<input name="gross" inputmode="decimal" placeholder="0,00" required></label>
      <label>Podatek pobrany przez bank (zł)<input name="tax" inputmode="decimal" placeholder="0,00" required></label>
      <label hidden>Łączne odsetki netto za miesiąc (zł)<input name="amount" inputmode="decimal" placeholder="0,00" disabled required></label>
      <p data-result aria-live="polite"></p>
      <p data-split aria-live="polite" hidden></p>
      <p role="status"></p>
      <button type="submit" disabled>Zapisz odsetki</button> <button type="button" data-close>Zamknij</button>
    </form>`;
    const form=dialog.querySelector('form'), {month,account,entryMode,amount,gross,tax}=form.elements;
    const save=form.querySelector('[type=submit]'), status=form.querySelector('[role=status]');
    const result=form.querySelector('[data-result]'), preview=form.querySelector('[data-split]');
    form.querySelector('[data-close]').onclick=()=>{if(form.getAttribute('aria-busy')!=='true')closeForm();};
    if(mount){mount.replaceChildren(dialog);}else{dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();}
    status.textContent='Wczytywanie rachunków…';
    for(const field of [month,account,entryMode,amount,gross,tax])field.disabled=true;
    const labels={Erste:'Erste – konto oszczędnościowe',Julka:'Konto Julki',TRRazem:'Trade Republic – Sebastian i tata',TREwa:'Trade Republic – Ewa'};
    const splitTab='Podział odsetek TR';
    const money=new Intl.NumberFormat('pl-PL',{style:'currency',currency:'PLN'});
    try {
      const slots=[];
      let sheets;
      if(mount){
        // One small read: render immediately, then confirm period, exact tab,
        // headers, current amount and allocation preview in a single response.
        if(!['TRRazem','TREwa'].includes(onlyAccount))throw Error('Nieprawidłowy rachunek.');
        sheets=await creditCells([creditQuote(splitTab)+'!A1:G3']);
        const sheet=sheets.find(s=>s.properties.title===splitTab&&s.properties.sheetId===1638452912);
        const rows=sheet?.data?.find(g=>!(g.startRow||0)&&!(g.startColumn||0))?.rowData;
        const cell=(r,c)=>rows?.[r]?.values?.[c]?.effectiveValue;
        if(r2Day(cell(2,0)?.numberValue)!=='2026-12-01'||cell(0,1)?.stringValue!=='Odsetki netto łącznie (zł)'||
           cell(0,6)?.stringValue!=='Odsetki netto · TR Ewa (zł)')throw Error('Nie potwierdzono pól odsetek za grudzień 2026.');
        const split=onlyAccount==='TRRazem',col=split?1:6;
        slots.push({name:onlyAccount+'_2026_12',range:{sheetId:1638452912,startRowIndex:2,endRowIndex:3,startColumnIndex:col,endColumnIndex:col+1},
          key:'2026-12',account:onlyAccount,split,read:creditQuote(splitTab)+(split?'!B3:F3':'!G3')});
      }else{
        const metadata=await portfolioRequest('?fields=namedRanges(name,range),sheets(properties(title,sheetId))');
        const tabs=new Map(metadata.sheets.map(s=>[s.properties.title,s.properties.sheetId]));
        for(const {name,range} of metadata.namedRanges||[]){
          const match=/^OdsetkiNetto_(Erste|Julka|TRRazem)_(\d{4})_(0[1-9]|1[0-2])$/.exec(name);
          if(!match||(onlyAccount&&match[1]!==onlyAccount))continue;
          const split=match[1]==='TRRazem';
          if(range.sheetId!==tabs.get(split?splitTab:'Lokaty i obligacje kr'))continue;
          const row=range.startRowIndex+1;
          slots.push({name,range,key:match[2]+'-'+match[3],account:match[1],split,
            read:split?creditQuote(splitTab)+'!B'+row+':F'+row:name});
        }
        if(!slots.length)throw Error('Brak przygotowanego miesiąca do zapisu odsetek.');
        sheets=await creditCells(slots.map(s=>s.read));
      }
      function valuesFor(slot,sheets){
        const sheet=sheets.find(s=>s.properties.sheetId===slot.range.sheetId),r=slot.range.startRowIndex,c=slot.range.startColumnIndex;
        for(const grid of sheet?.data||[]){
          const row=grid.rowData?.[r-(grid.startRow||0)],offset=c-(grid.startColumn||0);
          if(offset>=0&&row?.values?.[offset])return row.values.slice(offset,offset+(slot.split?5:1));
        }
        return [];
      }
      for(const slot of slots){
        const [input,base,due]=valuesFor(slot,sheets);
        slot.formula=input?.userEnteredValue?.formulaValue;
        slot.current=input?.effectiveValue?.numberValue;
        slot.base=base?.effectiveValue?.numberValue;
        slot.due=due?.effectiveValue?.numberValue;
      }
      for(const key of [...new Set(slots.map(s=>s.key))].sort().reverse()){
        const date=new Date(key+'-15T12:00:00Z');
        month.add(new Option(date.toLocaleDateString('pl-PL',{year:'numeric',month:'long'}),key));
      }
      const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit'}).format(new Date());
      const [yearNow,monthNow]=today.split('-').map(Number);
      const lastClosed=new Date(Date.UTC(yearNow,monthNow-2,15)).toISOString().slice(0,7);
      if(slots.some(s=>s.key===lastClosed))month.value=lastClosed;
      const selected=()=>slots.find(s=>s.key===month.value && s.account===account.value);
      function netEntry(){
        const formatHint='Wpisz kwotę w złotych z dokładnością do grosza.';
        if(entryMode.value==='net'){
          const cents=portfolioCents(amount.value);
          return {cents,hint:amount.value && cents===null?formatHint:''};
        }
        const beforeTax=portfolioCents(gross.value.trim().replace(/^\+/,''));
        const withheld=portfolioCents(tax.value.trim().replace(/^[-−+]/,''));
        if((gross.value && beforeTax===null) || (tax.value && withheld===null))
          return {cents:null,hint:formatHint};
        if(beforeTax===null || withheld===null)
          return {cents:null,hint:'Wpisz obie kwoty z banku. Jeśli nie pobrano podatku, wpisz 0.'};
        if(withheld>beforeTax)return {cents:null,hint:'Podatek przekracza kwotę odsetek brutto.'};
        return {cents:beforeTax-withheld,hint:''};
      }
      function showSplit(total){
        const slot=selected();
        preview.hidden=!slot?.split&&slot?.account!=='TREwa';
        if(slot?.account==='TREwa'){preview.textContent=total===null?'Całość zasili wyłącznie oszczędności Ewy.':'Dla Ewy: '+money.format(total/100)+'.';return;}
        if(!slot?.split)return;
        if(!Number.isFinite(slot.due)||!Number.isFinite(slot.base)){
          preview.textContent='Sprawdź saldo taty i stawkę oprocentowania dla tego miesiąca.';
          return;
        }
        const due=Math.round(slot.due*100);
        preview.textContent='Saldo do naliczenia odsetek taty: '+money.format(slot.base)+'. ';
        if(total===null){
          preview.textContent+='Część taty za ten miesiąc: do '+money.format(slot.due)+'.';
        }else{
          const father=Math.min(total,due);
          preview.textContent+='Dla taty: '+money.format(father/100)+'. Dla Ciebie: '+money.format((total-father)/100)+'.';
          if(total>0 && total<due)preview.textContent+=' Wpisana suma jest niższa od wyliczonej części taty.';
        }
      }
      let ready=false;
      function refresh(){
        const netOnly=entryMode.value==='net';
        for(const field of [amount,gross,tax]){
          const hidden=netOnly ? field!==amount : field===amount;
          field.closest('label').hidden=hidden;
          field.disabled=hidden || !ready;
        }
        const {cents,hint}=netEntry();
        result.hidden=netOnly || cents===null;
        result.textContent=result.hidden?'':'Odsetki netto za miesiąc: '+money.format(cents/100);
        status.textContent=ready?hint:'Sprawdź dane w arkuszu odsetek.';
        save.disabled=!ready || cents===null;
        showSplit(cents);
      }
      function showAmount(){
        const slot=selected();
        ready=Number.isFinite(slot?.current) && /^=\d+\/100$/.test(slot?.formula) &&
          (!slot.split || (Number.isFinite(slot.base)&&slot.base>=0&&Number.isFinite(slot.due)&&slot.due>=0));
        amount.value=Number.isFinite(slot?.current)&&slot.current!==0?slot.current.toFixed(2).replace('.',','):'';
        gross.value=tax.value='';
        entryMode.value=amount.value||slot?.split||slot?.account==='TREwa'?'net':'gross';
        entryMode.disabled=!ready;
        refresh();
      }
      month.onchange=()=>{
        account.replaceChildren();
        for(const slot of slots.filter(s=>s.key===month.value))account.add(new Option(labels[slot.account],slot.account));
        showAmount();
      };
      account.onchange=showAmount;
      entryMode.onchange=refresh;
      for(const field of [amount,gross,tax])field.oninput=refresh;
      month.disabled=account.disabled=false;month.onchange();
      form.onsubmit=async event=>{
        event.preventDefault();
        if(save.disabled)return;
        const slot=selected(), {cents}=netEntry();
        if(cents===null){refresh();return;}
        const next='='+cents+'/100';
        for(const control of [save,month,account,entryMode,amount,gross,tax])control.disabled=true;
        try{
          form.setAttribute('aria-busy','true');
          if(next!==slot.formula){
            if(mount)await writeDecemberTradeInterest(slot.account,slot.range,slot.formula,next);
            else await creditReplace(slot.range,slot.formula,next);
          }
          const [input,,,father,owner]=valuesFor(slot,await creditCells([slot.read]));
          if(input?.userEnteredValue?.formulaValue!==next)throw Error('Kwota w arkuszu zmieniła się. Otwórz formularz ponownie.');
          let message='Zapisano odsetki netto · '+money.format(cents/100)+' · '+labels[slot.account]+' · '+slot.key;
          if(slot.split){
            const f=father?.effectiveValue?.numberValue, o=owner?.effectiveValue?.numberValue;
            if(!Number.isFinite(f)||!Number.isFinite(o)||Math.round(f*100)+Math.round(o*100)!==cents)
              throw Error('Kwota zapisana. Otwórz ponownie, żeby sprawdzić podział odsetek.');
            message+=' · Dla taty: '+money.format(f)+' · Dla Ciebie: '+money.format(o);
          }
          if(slot.key==='2026-12'&&['TRRazem','TREwa'].includes(slot.account)){
            const readClosing=async()=>{
              const proof=await creditCells(["'Podział odsetek TR'!B3:G3","'Lokaty i obligacje kr'!L30","'Lokaty i obligacje kr'!X62","'Wykonanie 2026'!U31","'Otwarcie sald 2027'!A14:D16"]);
              const get=(name,row,col)=>{
                const sheet=proof.find(s=>s.properties.title===name);
                for(const g of sheet?.data||[]){
                  const item=g.rowData?.[row-1-(g.startRow||0)]?.values?.[col-1-(g.startColumn||0)];
                  if(item)return item.effectiveValue?.numberValue??item.effectiveValue?.stringValue;
                }
                return null;
              };
              const asCents=v=>Number.isFinite(v)?Math.round(v*100):null;
              const split='Podział odsetek TR',balance='Otwarcie sald 2027';
              const net=asCents(get(split,3,2)),dad=asCents(get(split,3,5)),mine=asCents(get(split,3,6)),ewa=asCents(get(split,3,7));
              const close=[asCents(get('Wykonanie 2026',31,21)),asCents(get('Lokaty i obligacje kr',30,12)),asCents(get('Lokaty i obligacje kr',62,24))];
              const names=['Trade Republic Ewy','Trade Republic moje','Trade Republic taty'];
              return [net,dad,mine,ewa,...close].every(Number.isSafeInteger)&&dad+mine===net&&
                (slot.account==='TREwa'?ewa:net)===cents&&names.every((name,i)=>get(balance,14+i,1)===name&&get(balance,14+i,3)===close[i]);
            };
            let confirmed=false;
            for(let attempt=0;attempt<3&&!confirmed;attempt++){
              if(attempt)await new Promise(r=>setTimeout(r,500));
              try{confirmed=await readClosing();}catch{}
            }
            message+=confirmed?' · Salda 31.12.2026 i 01.01.2027 potwierdzone.':' · Kwota zapisana; trwa uzgadnianie sald zamknięcia i otwarcia. Nie zapisuj ponownie.';
          }
          onSaved(message);
          closeForm();
        }catch(error){
          month.disabled=account.disabled=entryMode.disabled=false;
          refresh();
          status.textContent=error.message||'Nie udało się potwierdzić zapisu. Otwórz formularz ponownie.';
        }finally{form.removeAttribute('aria-busy');}
      };
    }catch(error){status.textContent=error.message;}
  }

  async function readWalletEuroRows(year) {
    if (!['owner','viewer'].includes(window.budgetViewerRole) || !token || Date.now() >= expires)
      throw Error('Sesja wygasła.');
    const range = encodeURIComponent("'Wykonanie " + year + "'!T1:Y60");
    const response = await fetch('https://sheets.googleapis.com/v4/spreadsheets/' + testFileId + '/values/' + range + '?valueRenderOption=UNFORMATTED_VALUE',
      {headers:{Authorization:'Bearer ' + token}, cache:'no-store', redirect:'error'});
    if (!response.ok) throw Error('Nie udało się pobrać salda EUR.');
    return (await response.json()).values || [];
  }

  const walletEuroNames = new Map([
    ['Erste EUR', /^(?:konto )?(?:Santander|Erste) EUR$/i],
    ['Revolut EUR', /^(?:konto )?Revolut EUR(?: \(Seba\))?$/i]
  ]);
  function walletEuroName(label) {
    const name = String(label).split(/\s+·\s+/)[0].trim();
    for (const [canonical, pattern] of walletEuroNames) {
      if (pattern.test(name)) return canonical;
    }
    return null;
  }
  function walletEuroRow(rows, name) {
    const matches = rows.filter(([label,,,currency]) => currency === 'EUR' && walletEuroName(label) === name);
    return matches.length === 1 ? matches[0] : [];
  }
  // Older installed shells still call the single-account reader.
  window.readErsteEuroBalance = async function(year) {
    const amount = walletEuroRow(await readWalletEuroRows(year), 'Erste EUR')[2];
    return Number.isFinite(amount) ? amount : null;
  };
  function mergeWalletEuroBalances(rows, accounts) {
    const result = accounts.filter(account => !walletEuroName(account.name));
    const separate=rows.filter(([label])=>label==='Trade Republic · Ewa');
    if(separate.length===1 && !result.some(a=>a.name===separate[0][0])){
      const [name,value]=separate[0];
      result.push({name,amount:Number.isFinite(value)?Math.round(value*100)/100:null,currency:'PLN'});
    }
    // Other existing authorized wallet readers use this function too. The new
    // account is added only when its private workbook row actually exists.
    const multiRows=rows.filter(([label])=>/^Erste Multi oszczędnościowe(?: · \d{4})?$/.test(String(label||'')));
    if(multiRows.length===1){
      const [label,value]=multiRows[0],name=String(label).split(' · ')[0];
      const matches=a=>String(a.name).split(' · ')[0]===name && (!a.currency||a.currency==='PLN');
      const existing=result.findIndex(matches);
      const item={name:String(label)+' · Saldo według budżetu',amount:Number.isFinite(value)?Math.round(value*100)/100:null,currency:'PLN'};
      if(existing>=0){
        result[existing]=item;
        for(let i=result.length-1;i>existing;i--)if(matches(result[i]))result.splice(i,1);
      }else{
        const at=result.findIndex(a=>String(a.name).split(' · ')[0]==='Konto oszczędnościowe');
        result.splice(at>=0?at+1:result.length,0,item);
      }
    }
    for (const name of walletEuroNames.keys()) {
      const native = accounts.find(account => walletEuroName(account.name) === name &&
        account.currency === 'EUR' && Number.isFinite(account.amount));
      const [,,balance,,openingDay,openingAmount] = walletEuroRow(rows, name);
      const [, ...details] = String(native?.name || '').split(/\s+·\s+/);
      const date = new Date(Date.UTC(1899, 11, 30) + openingDay * 86400000);
      if (Number.isInteger(openingDay) && Number.isFinite(date.getTime()) && Number.isFinite(openingAmount)) {
        const day = date.toLocaleDateString('pl-PL', {day:'2-digit',month:'2-digit',year:'numeric',timeZone:'UTC'});
        const amount = openingAmount.toLocaleString('pl-PL', {minimumFractionDigits:2, maximumFractionDigits:2});
        details.push('BO ' + day + ' · ' + amount + ' EUR');
      }
      const sheetAmount = Number.isFinite(balance) ? balance : null;
      const amount = sheetAmount ?? native?.amount;
      result.push({name:[name, ...details].join(' · '), amount:amount ?? null, currency:'EUR'});
    }
    return result;
  }
  window.withWalletEuroBalances = async (year, accounts) =>
    mergeWalletEuroBalances(await readWalletEuroRows(year).catch(() => []),accounts);

  const walletTransferAccounts={select:'Select',additional:'Julka',alior:'Alior',millennium:'Millennium'};
  async function walletRanges(ranges) {
    const query=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE'});
    for(const range of ranges)query.append('ranges',range);
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
    let data;
    try{data=await portfolioRequest('/values:batchGet?'+query,{signal:controller.signal});}
    finally{clearTimeout(timer);}
    if(data.valueRanges?.length!==ranges.length)throw Error('Niepełna odpowiedź arkusza sald.');
    return data.valueRanges.map(part=>part.values||[]);
  }
  const walletEvidenceRanges=[
    "'Automat - status dostepu DEV'!H1:K2","'Rejestr wiadomości Erste TEST'!A2:L","'Rejestr wiadomości Erste TEST'!M2:P",
    "'Kontrola alertów karty TEST'!A2:I","'Zwroty na kartę TEST'!A2:G","'Historia spłat karty TEST'!A2:F","'Trade Republic transfery TEST'!A2:J","'Spłaty karty DEV'!A2:G","'Oszczednosci transfery DEV'!A2:H","'Transfery Select TEST'!A1:J","'Alerty bankomatowe TEST'!A2:D","'Bankomaty do sprawdzenia TEST'!A2:L","'Zamknięcia rachunków'!H1:L"
  ];
  let walletProof;
  async function readWalletEvidence() {
    let ranges;
    try{ranges=await walletRanges(walletEvidenceRanges);}
    catch(error){
      // Do not amplify quota, access or network failures into more requests.
      if(![400,404].includes(error?.status))throw error;
      try{
        // Earlier workbooks can still provide the original account evidence before Select is installed.
        const previousRanges=walletEvidenceRanges.filter(range=>!/^'(Transfery Select TEST|Alerty bankomatowe TEST|Bankomaty do sprawdzenia TEST)'!/.test(range));
        const previous=await walletRanges(previousRanges);
        ranges=walletEvidenceRanges.map(range=>previous[previousRanges.indexOf(range)]);
      }catch(error){
        if(![400,404].includes(error?.status))throw error;
        // A missing activity register cannot invalidate the independently timestamped bank balance.
        ranges=[];
        for(const index of [0,walletEvidenceRanges.length-1]){
          [ranges[index]]=await walletRanges([walletEvidenceRanges[index]]).catch(()=>[]);
        }
      }
    }
    const [checkpoint,messages,balances,controls,refunds,repayments,trade,settlements,savings,select,cashAlerts,atmSettlements,owner]=ranges;
    const common={checkpoint,controls,refunds,repayments,trade,settlements,savings,select,cashAlerts,atmSettlements,owner};
    if(!messages || !balances)return {...common,messages,balances};
    const verified=WalletEvidence.canonicalNotices(messages.map((row,i)=>[...Array.from({length:12},(_,k)=>row[k]),...(balances[i]||[])]));
    return {...common,messages:verified.rows,balances:verified.rows.map(r=>r.slice(12)),conflictAccounts:verified.accounts};
  }
  async function walletTradeBalances(deposits) {
    const query=new URLSearchParams({ranges:deposits+'I37',
      fields:'sheets(data(rowData(values(userEnteredValue(formulaValue),effectiveValue(numberValue)))))'});
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
    let data;
    try{data=await portfolioRequest('?'+query,{signal:controller.signal});}
    finally{clearTimeout(timer);}
    const cell=data.sheets?.[0]?.data?.[0]?.rowData?.[0]?.values?.[0];
    const total=cell?.effectiveValue?.numberValue;
    const parts=/^=\$?(L)\$?([1-9]\d*)\+\$?(X)\$?([1-9]\d*)$/i.exec(String(cell?.userEnteredValue?.formulaValue).replace(/\s/g,''));
    if(!parts || !Number.isFinite(total))return [null,null,total];
    const [first,second]=await walletRanges([deposits+parts[1]+parts[2],deposits+parts[3]+parts[4]]).catch(()=>[[],[]]);
    const mine=first[0]?.[0],family=second[0]?.[0];
    return Number.isFinite(mine) && Number.isFinite(family) && Math.round((mine+family)*100)===Math.round(total*100)
      ? [mine,family,total] : [null,null,total];
  }
  function ledgerCardLimit(execution,closing,card){
    const atBank=card[0]?.[0]==='Data salda z aplikacji banku' ? r2Day(card[0][1]) : '';
    const bankDebt=card[1]?.[0]==='Wykorzystanie karty wg banku' ? card[1][1] : null;
    const matches=closing.filter(row=>atBank && r2Day(row[0])===atBank && row[1]==='Karta kredytowa – dostępny limit' && row[2]==='PLN');
    const bankAvailable=matches.length===1 ? matches[0][3] : null;
    const debts=execution.filter(row=>row[0]==='karta kredytowa');
    const currentDebt=debts.length===1 ? debts[0][1] : null;
    return [bankAvailable,bankDebt,currentDebt].every(Number.isFinite) ? Math.round((bankAvailable-bankDebt+currentDebt)*100)/100:null;
  }
  // The assignment panel needs the card comparison only, not the complete
  // wallet/Trade Republic portfolio. Use one read and the identical ledger formula.
  async function readCardControl(){
    const issued=token;
    requireSheetSession(issued);
    if(window.budgetViewerRole!=='owner')throw Error('Sesja niedostępna.');
    return shareRead('card-control|'+issued,async()=>{
      const now=Date.now(),year=settlementPeriod().slice(0,4);
      const [execution,closing,card,checkpoint,messages,balances,controls,refunds,repayments,trade,settlements,owner]=await walletRanges([
        "'Wykonanie "+year+"'!T1:Y60","'Zamknięcia rachunków'!A2:D","'Automat karty DEV'!A3:B4",
        ...walletEvidenceRanges.slice(0,8),walletEvidenceRanges[walletEvidenceRanges.length-1]
      ]);
      requireSheetSession(issued);
      const verified=WalletEvidence.canonicalNotices(messages.map((row,i)=>[...Array.from({length:12},(_,k)=>row[k]),...(balances[i]||[])]));
      const sources={messages:verified.rows,balances:verified.rows.map(r=>r.slice(12)),conflictAccounts:verified.accounts,controls,refunds,repayments,trade,settlements};
      const api=WalletEvidence.checkpoint(checkpoint,now);
      const receipt=WalletEvidence.ownerReceipt(owner,'R1',now);
      const bank=receipt&&(!api||receipt.at>api.at)?receipt:api;
      return WalletEvidence.cardComparison(ledgerCardLimit(execution,closing,card),bank,sources,now);
    });
  }
  async function readWorkbookWallet(now) {
    if(window.budgetViewerRole!=='owner'||!token||Date.now()>=expires)throw Error('Sesja niedostępna.');
    const session=token;
    const parts=new Intl.DateTimeFormat('en',{year:'numeric',month:'numeric',timeZone:'Europe/Warsaw'}).formatToParts(now);
    const year=Number(parts.find(part=>part.type==='year').value),month=Number(parts.find(part=>part.type==='month').value);
    const openingDay=new Date(Date.UTC(year,month-1,0)).toISOString().slice(0,10);
    const deposits="'Lokaty i obligacje kr'!";
    const [execution,savings,closing,card]=await walletRanges([
      "'Wykonanie "+year+"'!T1:Y60",deposits+'A7:F34',"'Zamknięcia rachunków'!A2:D","'Automat karty DEV'!A3:B4"
    ]);
    const trade=await walletTradeBalances(deposits).catch(()=>[]);
    if(token!==session||Date.now()>=expires||window.budgetViewerRole!=='owner')throw Error('Sesja niedostępna.');
    const amountFor=label=>{
      const rows=execution.filter(row=>row[0]===label);
      return rows.length===1 ? rows[0][1] : null;
    };
    if(!Number.isFinite(amountFor('konto wspólne')))throw Error('Brak potwierdzonego salda konta głównego.');
    const closed=(day,name,currency)=>{
      const rows=closing.filter(row=>day && r2Day(row[0])===day && row[1]===name && row[2]===currency);
      return rows.length===1 && Number.isFinite(rows[0][3]) ? rows[0][3] : null;
    };
    const monthName=portfolioMonths[month-1];
    const monthSavings=savings.filter(row=>row[5]===monthName);
    const cardName='Karta kredytowa – dostępny limit';
    const available=ledgerCardLimit(execution,closing,card);
    const entry=(name,amount,openingName=name)=>{
      const opening=closed(openingDay,openingName,'PLN');
      if(opening!==null){
        const day=openingDay.split('-').reverse().join('.');
        name+=' · BO '+day+' · '+opening.toLocaleString('pl-PL',{minimumFractionDigits:2,maximumFractionDigits:2})+' zł';
      }
      return {name,amount:Number.isFinite(amount)?Math.round(amount*100)/100:null};
    };
    const accounts=[
      entry('Konto główne',amountFor('konto wspólne')),entry(walletTransferAccounts.select,amountFor('konto select')),
      entry('Konto oszczędnościowe',monthSavings.length===2 ? monthSavings[1][4] : null),
      entry('Karta kredytowa · dostępne według budżetu',available,cardName),
      entry('Gotówka wspólna',amountFor('gotówka PLN')),
      entry(walletTransferAccounts.additional,monthSavings.length===2 ? monthSavings[0][4] : null),
      entry(walletTransferAccounts.alior,amountFor('konto Alior Bank')),entry(walletTransferAccounts.millennium,amountFor('konto Millennium')),
      entry('Trade Republic · moje środki',trade[0],'Trade Republic – moje środki'),
      entry('Trade Republic · środki taty',trade[1],'Trade Republic – środki taty'),
      entry('Trade Republic · razem',trade[2])
    ];
    const wallet=mergeWalletEuroBalances(execution,accounts);
    for(const row of wallet.filter(row=>row.currency==='EUR')){
      const name=walletEuroName(row.name),opening=closed(openingDay,name,'EUR');
      if(opening!==null)row.name=name+' · BO '+openingDay.split('-').reverse().join('.')+' · '+
        opening.toLocaleString('pl-PL',{minimumFractionDigits:2,maximumFractionDigits:2})+' EUR';
    }
    return {readAt:new Date().toISOString(),source:'workbook',accounts:wallet};
  }
  // All owner wallet reads go through the same evidence-checked path below.

  const familyLoanRange=encodeURIComponent("'Zobowiązania dodatkowe'!A2:J");
  window.familyLoanApi={
    async readSnapshot(){
      if(!['owner','viewer'].includes(window.budgetViewerRole) || !token || Date.now()>=expires)
        throw Error('Zaloguj się ponownie do budżetu.');
      const ranges=["'Zobowiązania dodatkowe'!A2:J","'T4 Finansowe'!A3:M100"];
      const q=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE'});
      ranges.forEach(r=>q.append('ranges',r));
      const response=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+testFileId+'/values:batchGet?'+q,
        {headers:{Authorization:'Bearer '+token},cache:'no-store',redirect:'error'});
      if(!response.ok)throw Error('Nie udało się odczytać spłat zobowiązań.');
      const result=(await response.json()).valueRanges;
      if(result?.length!==2)throw Error('Niepełny odczyt zobowiązań.');
      const values=result[1].values||[], stop=values.findIndex(r=>/^BUDŻET$/i.test(String(r[0]||'').trim()));
      const actual=stop>0?values.slice(1,stop):[];
      const targets=actual.filter(r=>String(r[0]||'').trim()==='- kredyt iPhone 17 Pro');
      let repayments=null;
      if(targets.length===1){
        const months=Array.from({length:12},(_,i)=>r2Day(values[0]?.[i+1]).slice(0,7));
        if(months.every(m=>/^20[0-9]{2}-(0[1-9]|1[0-2])$/.test(m))&&new Set(months).size===12){
          // Empty cells inside a Sheets values row are returned as empty strings.
          const amounts=months.map((month,i)=>{const value=targets[0][i+1];return [month,value===''||value==null?0:value];});
          if(amounts.every(([,v])=>typeof v==='number'&&Number.isFinite(v)&&Number.isSafeInteger(Math.round(v*100))))
            repayments=amounts.map(([m,v])=>[m,Math.round(v*100)]);
        }
      }
      return {rows:result[0].values||[],repayments};
    },
    async read(){
      if(!['owner','viewer'].includes(window.budgetViewerRole) || !token || Date.now()>=expires)
        throw Error('Zaloguj się ponownie do budżetu.');
      const response=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+testFileId+'/values/'+familyLoanRange+'?valueRenderOption=UNFORMATTED_VALUE',
        {headers:{Authorization:'Bearer '+token},cache:'no-store',redirect:'error'});
      if(!response.ok)throw Error('Nie udało się pobrać zobowiązań.');
      return (await response.json()).values||[];
    },
    async append(row){
      const result=await queueSheets(familyLoanRange+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',
        {method:'POST',body:JSON.stringify({values:[row]})});
      if(result.updates?.updatedRows!==1)throw Error('Brak potwierdzenia zapisu.');
    }
  };
  // The monthly total comes from the execution sheet. Detail rows can include
  // formulas written by the income register as well as amounts entered by hand.
  function bonusItemsFromSheet(ranges, year, month, expectedCents) {
    const [labels, amounts, receipts] = ranges.map(range=>range.values || []);
    const period = year+'-'+String(month).padStart(2,'0');
    if (r2Day(amounts?.[0]?.[0]).slice(0,7)!==period) return null;
    const totalRow = labels.findIndex(([label])=>String(label).trim()==='RAZEM:');
    if (totalRow<1) return null;

    const column = String.fromCharCode(65+month);
    const receiptsByCell = new Map();
    for (const [category, description, cents, date, address] of receipts) {
      if (r2Day(date).slice(0,7)!==period || !Number.isSafeInteger(cents) || !cents || !description) continue;
      if (!receiptsByCell.has(address)) receiptsByCell.set(address, []);
      receiptsByCell.get(address).push({category, name:description, cents});
    }

    const items = [];
    let children = false, sum = 0;
    for (let i=1;i<totalRow;i++) {
      const label = String(labels[i]?.[0] || '').trim();
      if (/^(?:[IVX]+|[A-Z])\.\s/.test(label)) children = /^[A-Z]\.\s*Środki\s+.+:\s*$/i.test(label);
      if (children || !label.startsWith('-')) continue;
      const value = amounts[i]?.[0];
      if (value==null || value==='' || value===0) continue;
      if (!Number.isFinite(value)) return null;
      const cents = Math.round(value*100);
      const booked = receiptsByCell.get('T2 Bonusy i inne wpływy!'+column+(i+3)) || [];
      if (booked.length && booked.every(r=>String(r.category).split('→').pop().trim()===label) &&
          booked.reduce((subtotal,r)=>subtotal+r.cents,0)===cents) {
        items.push(...booked.map(r=>({name:r.name,amount:r.cents/100})));
      } else {
        items.push({name:label.replace(/^-\s*/,''),amount:cents/100});
      }
      sum+=cents;
    }
    return sum===expectedCents ? items : null;
  }
  async function readBonusRanges(month) {
    const column=String.fromCharCode(65+month);
    const query=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE'});
    for (const range of ["'T2 Bonusy i inne wpływy'!A3:A","'T2 Bonusy i inne wpływy'!"+column+'3:'+column,
                         "'Księgowania wpływów TEST V4'!B2:F"]) query.append('ranges',range);
    const response=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+testFileId+'/values:batchGet?'+query,
      {headers:{Authorization:'Bearer '+token},cache:'no-store',redirect:'error'});
    if (!response.ok) throw Error('Nie udało się odczytać szczegółów bonusów.');
    const {valueRanges}=await response.json();
    if (valueRanges?.length!==3) throw Error('Niepełny odczyt szczegółów bonusów.');
    return valueRanges;
  }
  async function completeBonusEntries(data,year,month,readRanges) {
    const bonus=data?.groups?.find(group=>group.name==='Bonusy i inne wpływy');
    if (!bonus || !Number.isFinite(bonus.amount) || !Math.round(bonus.difference*100) ||
        data.category!=='Wpływy' || data.year!==year || data.month!==month ||
        !Number.isInteger(month) || month<1 || month>12) return data;
    try {
      if (!['owner','viewer'].includes(window.budgetViewerRole) || !token || Date.now()>=expires)
        throw Error('Sesja wygasła.');
      const valueRanges=await readRanges();
      const items=bonusItemsFromSheet(valueRanges,year,month,Math.round(bonus.amount*100));
      if (!items) return data;
      const repaired={...bonus,items,difference:0};
      delete repaired.children;
      return {...data,groups:data.groups.map(group=>group===bonus?repaired:group)};
    } catch { return {...data,bonusReadFailed:true}; }
  }
  // Read the workbook directly, not through the slower Apps Script bridge. Independently
  // obtain bank evidence; a failed workbook read must not discard a valid bank checkpoint.
  // The checkpoint is a read of the workbook, never a request to the bank.
  // Retain a known anchor during the session when a newer API snapshot has
  // not caught up with mail authorizations. A matching snapshot or an explicit
  // owner-confirmed receipt can become the new anchor.
  const yearCardInputRanges=[...walletEvidenceRanges.slice(3,8)];
  function yearCardInputs(rows){
    if(!Array.isArray(rows)||rows.length!==yearCardInputRanges.length)return {};
    const [controls,refunds,repayments,trade,settlements]=rows;
    return {controls,refunds,repayments,trade,settlements};
  }
  let yearCardAnchor=null;
  function estimateYearCard(bank,registry,projection,inputs,session){
    const now=Date.now();
    if(yearCardAnchor?.session!==session)yearCardAnchor=null;
    let anchor=yearCardAnchor?.bank||bank;
    if(!anchor)return null;
    if(bank&&bank.at>anchor.at){
      const atNew=WalletEvidence.cardMailLimit(anchor,registry,projection,inputs,bank.at);
      if(bank.owner||atNew?.cents===Math.round(bank.available*100))anchor=bank;
    }
    const estimate=WalletEvidence.cardMailLimit(anchor,registry,projection,inputs,now);
    if(estimate&&Number.isSafeInteger(estimate.cents))yearCardAnchor={session,bank:anchor};
    return estimate;
  }
  let walletRetryAt=0,walletRetryError,walletRetrySession;
  async function verifiedWalletRead(){
    const session=token,now=new Date();
    if(!session||Date.now()>=expires||window.budgetViewerRole!=='owner')throw Error('Sesja wygasła.');
    if(window.budgetYearFallback){
      return shareRead('wallet-2027|'+session,async()=>{
        const [main,{yearWallet},trade,controls,inputs]=await Promise.all([
          walletRanges(["'Otwarcie sald 2027'!A1:D50","'Dziennik 2027'!A1:O","'Rejestr wiadomości Erste TEST'!A1:R","'Zdarzenia 2027'!A1:S"]),
          import('./budget-year-plan.js'),walletTradeBalances("'Lokaty i obligacje kr'!").catch(()=>[]),
          walletRanges(["'Automat - status dostepu DEV'!H1:K2","'Zamknięcia rachunków'!H1:L"]).catch(()=>[]),
          walletRanges(yearCardInputRanges).then(yearCardInputs).catch(()=>({}))
        ]);
        const [opening,journal,registry,projection]=main;
        const api=WalletEvidence.checkpoint(controls[0],Date.now()),owner=WalletEvidence.ownerReceipt(controls[1],'R1',Date.now());
        const bank=owner&&(!api||owner.at>api.at)?owner:api;
        requireSheetSession(session);
        const estimate=estimateYearCard(bank,registry,projection,inputs,session);
        return yearWallet(opening,journal,registry,projection,trade,bank,estimate);
      });
    }
    if(walletRetrySession===session && Date.now()<walletRetryAt)throw walletRetryError;
    return shareRead('wallet-verified|'+session,async()=>{
      const [model,evidence]=await Promise.allSettled([
        readWorkbookWallet(now),readWalletEvidence()
      ]);
      if(token!==session||Date.now()>=expires||window.budgetViewerRole!=='owner')throw Error('Sesja wygasła.');
      for(const result of [model,evidence]){
        if(result.status!=='rejected'||result.reason?.status!==429)continue;
        walletRetrySession=session;walletRetryError=result.reason;
        walletRetryAt=Date.now()+Math.max(60000,result.reason.retryAfterMs||0);
      }
      if(model.status==='rejected'&&evidence.status==='rejected')
        throw [model.reason,evidence.reason].find(e=>e?.status===429)||model.reason;
      const data=model.status==='fulfilled'?model.value:{readAt:new Date().toISOString(),source:'workbook',accounts:[]};
      const sources=evidence.status==='fulfilled'?evidence.value:{};
      const apiBank=WalletEvidence.checkpoint(sources.checkpoint,Date.now());
      const ownerCard=WalletEvidence.ownerReceipt(sources.owner,'R1',Date.now());
      const bank=ownerCard && (!apiBank || ownerCard.at>apiBank.at) ? ownerCard:apiBank;
      if(walletProof?.session!==session)walletProof={session,bank:null,main:null};
      if(bank && (!walletProof.bank || bank.at>walletProof.bank.at))walletProof.bank=bank;
      const ownerMain=WalletEvidence.ownerReceipt(sources.owner,'R2',Date.now());
      const main=WalletEvidence.mainReceipt(sources.messages,sources.balances,Date.now(),ownerMain,walletProof.main);
      if(main && !sources.conflictAccounts?.has('R2'))walletProof.main=main;
      const savings=WalletEvidence.mainReceipt(sources.messages,sources.balances,Date.now(),null,walletProof.savings,'R4');
      if(savings && !sources.conflictAccounts?.has('R4'))walletProof.savings=savings;
      const selectState=WalletEvidence.selectState(sources.select,Date.now());
      const select=WalletEvidence.mainReceipt(sources.messages,sources.balances,Date.now(),selectState?.bank,walletProof.select,'R3');
      if(select && !sources.conflictAccounts?.has('R3'))walletProof.select=select;
      const multi=WalletEvidence.mainReceipt(sources.messages,sources.balances,Date.now(),null,walletProof.multi,'R5');
      if(multi && !sources.conflictAccounts?.has('R5'))walletProof.multi=multi;
      // A partial Sheets failure can still supply a bank checkpoint. Preserve previously verified
      // movements for this session and recompute them against the newest available checkpoint.
      let activity=sources;
      if(WalletEvidence.cardSourcesReady(sources))walletProof.activity={...sources,lastReadAt:Date.now()};
      else if(walletProof.activity)activity=walletProof.activity;
      const accounts=data.accounts;
      const sourceRows=[['konto wspólne',accounts.find(row=>/^Konto główne(?: ·|$)/.test(row.name))?.amount]];
      const displayed=WalletEvidence.apply(accounts,sourceRows,walletProof.bank,activity,Date.now(),main,savings,select,multi);
      for(const [id,at] of new Map([...(activity.conflictAccounts||[]),...(sources.conflictAccounts||[])])){
        const code={R1:['Karta kredytowa',walletProof.bank],R2:['Konto główne',main],R3:['Select',select],R4:['Konto oszczędnościowe',savings],R5:['Erste Multi oszczędnościowe',multi]}[id];
        if(!code || (code[1] && code[1].at>at))continue;
        const row=displayed.find(r=>r.name.split(' · ')[0]===code[0]);
        if(row)Object.assign(row,{name:code[0]+' · Sprzeczne dane alertu bankowego. Saldo wymaga uzgodnienia.',amount:id==='R5'?row.amount:null,sourceConflict:true});
      }
      if(!displayed.length)throw model.reason||evidence.reason||Error('Brak sald.');
      const partial=model.status!=='fulfilled'||evidence.status!=='fulfilled'||!WalletEvidence.cardSourcesReady(sources)||
        !main||!savings||!bank||displayed.some(row=>!Number.isFinite(row.amount)||row.sourceConflict);
      const cardModel=accounts.find(row=>/^Karta kredytowa(?:\s+[·–-]|$)/i.test(row.name));
      const cardControl=WalletEvidence.cardComparison(cardModel?.amount,walletProof.bank,sources,Date.now());
      return {...data,walletVerified:true,walletPartial:partial,cardControl,accounts:displayed};
    });
  }
  window.budgetRpc = async (method, args, preview) => {
    if(method==='getAccountBalances' && window.budgetViewerRole==='owner')return verifiedWalletRead();
    if (method==='getBudgetEntries' && args[0]==='Wpływy') {
      const [,year,month]=args;
      let ranges;
      const readRanges=()=>ranges??=shareRead('bonus-ranges|'+token+'|'+year+'|'+month,()=>readBonusRanges(month));
      if(preview?.saved){
        completeBonusEntries(preview.saved,year,month,readRanges).then(repaired=>{
          if(repaired!==preview.saved && !repaired.bonusReadFailed)preview.show(repaired);
        });
      }
      return completeBonusEntries(await rpc(method,args),year,month,readRanges);
    }
    if (!['getDebtsData','saveInstallmentSplit'].includes(method) || window.budgetViewerRole !== 'owner')
      return rpc(method,args);
    const version = scheduleVersion;
    if (method === 'saveInstallmentSplit') return applySchedules(await rpc(method,args), loadedSchedules);
    const [snapshot, scheduleData] = await Promise.all([rpc(method,args),
      queueSheets(scheduleRange+'?valueRenderOption=UNFORMATTED_VALUE')]);
    const rows = scheduleData.values || [];
    const concurrent = [...recentSchedules.values()].filter(entry => entry.version > version);
    loadedSchedules = rows.concat(concurrent.map(entry => entry.row));
    return applySchedules(snapshot, loadedSchedules);
  };
  const portfolioTab = 'Lokaty - środki własne';
  const portfolioMonths = 'styczeń luty marzec kwiecień maj czerwiec lipiec sierpień wrzesień październik listopad grudzień'.split(' ');
  // Read all closed periods together on first archive visit, without delaying startup.
  const archiveSheets=["T5 Mieszkanie","T6 Transport","T7 Wyżywienie i chemia","T8 Rachunki i inne opłaty","T9 Dzieci","T10 Taniec Julki","T11 Zdrowie i uroda","T12 Ubrania i prezenty","T13 Urlop, hobby i rozrywka","T14 Inne wydatki","T15 Jednorazowe wydatki"];
  // Read only the fixed expense sources already shared with authorised budget viewers.
  // Never reuse the owner-only financial writer or expose the full assignment queue.
  const expenseReadAllowed=()=>['owner','viewer'].includes(window.budgetViewerRole)&&sessionValid()&&gate.hidden;
  async function expenseRead(path){
    if(!expenseReadAllowed())throw Error('Sesja budżetu wygasła.');
    const issued=token;
    const res=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+testFileId+path,
      {method:'GET',headers:{Authorization:'Bearer '+issued},cache:'no-store',credentials:'omit',redirect:'error'});
    if(!res.ok){const e=Error('Nie udało się odczytać wydatków.');e.status=res.status;throw e;}
    const data=await res.json();
    if(issued!==token||!expenseReadAllowed())throw Error('Sesja budżetu zmieniła się.');
    return data;
  }
  let viewerDecemberRead,viewerDecemberAt=0,viewerDecemberSession;
  window.largeExpenseDecember=()=>{
    if(!expenseReadAllowed())return Promise.reject(Error('Sesja budżetu wygasła.'));
    if(viewerDecemberRead&&viewerDecemberSession===token&&Date.now()-viewerDecemberAt<60000)return viewerDecemberRead;
    const issued=token;
    viewerDecemberSession=issued;viewerDecemberAt=Date.now();
    const ranges=["'Kolejka iPhone TEST'!1:1","'Automat konta R2 DEV'!A2:F","'Automat karty DEV'!A9:F",
      "'Konta ręczne DEV'!A3:A","'Zwroty na kartę TEST'!A2:J","'Zwroty wydatków TEST'!A2:F"];
    const query=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE'});
    for(const range of ranges)query.append('ranges',range);
    const task=expenseRead('/values:batchGet?'+query).then(async response=>{
      if(!Array.isArray(response.valueRanges)||response.valueRanges.length!==ranges.length)throw Error('Niepełny odczyt wydatków.');
      const [snapshot,bank,card,manual,refunds,expenseRefunds]=response.valueRanges.map(x=>x.values||[]);
      const [tag,stamp,parts,...chunks]=snapshot[0]||[];
      if(tag!=='QUEUE_V1'||!Number.isFinite(Date.parse(stamp))||!Number.isInteger(+parts)||+parts<1||chunks.length<+parts)throw Error('Niepełny odczyt historii.');
      const bytes=Uint8Array.from(atob(chunks.slice(0,+parts).join('')),c=>c.charCodeAt(0));
      const data=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
      if(issued!==token||!expenseReadAllowed()||!Array.isArray(data.rows))throw Error('Niepełny odczyt historii.');
      const posted=r=>/^POSTED_TEST(?:_|$)/.test(r[3])&&/^T(?:[5-9]|1[0-5]) .+!M/.test(String(r[5]))&&r2Day(r[1]).startsWith('2026-12-');
      const b=bank.filter(posted),c=card.filter(posted);
      const ids=new Set([...b,...c].flatMap(r=>[r[0],'alerty24-queue|'+r[0]]));
      const decisions=data.rows.filter(x=>ids.has(x.key)).map(x=>[x.key,x.date,x.amountCents,x.decision?.description,x.decision?.sheetName,x.decision?.budgetSection,x.decision?.category,x.decision?.person]);
      const receipts=manual.flatMap(([raw])=>{try{
        const x=JSON.parse(raw),d=x.budgetDecision;
        if(x.kind!=='WYDATEK'||x.budgetStatus!=='POSTED_TEST_BUDGET'||x.cancelled||!String(x.date).startsWith('2026-12-')||!/^T(?:[5-9]|1[0-5]) /.test(d?.sheetName))return [];
        return [[JSON.stringify({id:x.id,date:x.date,cents:x.cents,kind:x.kind,budgetStatus:x.budgetStatus,description:x.description,budgetDecision:{sheetName:d.sheetName,description:d.description,category:d.category,t10Section:d.t10Section,targetManualKey:d.targetManualKey}})]];
      }catch{return [];}});
      const credits=cardCredits(refunds).filter(x=>String(x.choice).includes('|2026-12 · ')).map(x=>({id:x.id,choice:x.choice,stage:x.stage,bank:Boolean(x.bank),amountCents:x.amountCents}));
      return {decisions,bank:b,card:c,manual:receipts,credits,expenseRefunds:expenseRefunds.filter(r=>String(r[4]).startsWith('2026-12'))};
    });
    viewerDecemberRead=task;
    task.catch(()=>{if(viewerDecemberRead===task)viewerDecemberRead=null;});
    return task;
  };
  let archiveRead,archiveStamp=0,archiveSession;
  window.largeExpenseArchive=()=>{
    if(!expenseReadAllowed())return Promise.reject(Error('Sesja budżetu wygasła.'));
    if(archiveSession===token&&archiveRead&&Date.now()-archiveStamp<60000)return archiveRead;
    archiveStamp=Date.now();archiveSession=token;
    const q=new URLSearchParams({fields:'sheets(properties(title),data(startRow,startColumn,rowData(values(userEnteredValue,effectiveValue))) )'.replace(/\s/g,'')});
    for(const sheet of archiveSheets)for(const range of ['A3:A','J3:L'])q.append('ranges',"'"+sheet+"'!"+range);
    const session=token;
    const task=expenseRead('?'+q).then(({sheets})=>{
      if(session!==token||!expenseReadAllowed()||!Array.isArray(sheets)||sheets.length!==archiveSheets.length)throw Error('Niepełny odczyt');
      const value=v=>v?.numberValue??v?.stringValue??v?.formulaValue??null;
      return archiveSheets.map(sheet=>{
        const grids=sheets.find(s=>s.properties.title===sheet)?.data;
        const names=grids?.find(g=>!g.startColumn&&g.startRow===2),cols=grids?.find(g=>g.startColumn===9&&g.startRow===2);
        if(!names?.rowData||!cols?.rowData)throw Error('Niepełny odczyt');
        const read=(grid,field)=>grid.rowData.map(r=>(r.values||[]).map(c=>value(c[field])));
        return {sheet,names:read(names,'effectiveValue'),cols:read(cols,'userEnteredValue'),actual:read(cols,'effectiveValue')};
      });
    });
    archiveRead=task;
    task.catch(()=>{if(archiveRead===task)archiveRead=null;});
    return task;
  };
  // A Sheets read uses the same session-expiry handling as Apps Script RPC.
  // Never resend mutations; retry only one transient network/5xx READ.
  function requireSheetSession(issued){
    if(issued!==token)throw Error('Sesja zmieniła się. Odśwież budżet.');
    if(!issued || Date.now()>=expires){
      token='';expires=0;clearSession();
      if(gate.hidden)lock('Sesja wygasła. Zaloguj się ponownie.');
      const error=Error('Sesja wygasła. Zaloguj się ponownie.');error.status=401;throw error;
    }
  }
  // The rollover guard stays closed except for the original, owner-initiated
  // 2026 R1 assignment command. This is not permission to edit budget cells.
  function legacyCardAssignment(job){
    try{
      const req=job?.request,[row,targets]=JSON.parse(job?.guard||'null');
      return job.method==='ASSIGN_V1' && /^[a-f0-9-]{36}$/i.test(job.id) &&
        /^alerty24-queue\|[a-f0-9]{16}$/.test(req.key) && /^2026-\d{2}-\d{2}$/.test(req.date) &&
        Number.isSafeInteger(req.amountCents) && req.amountCents>0 &&
        Object.keys(req).sort().join(',')==='amountCents,date,key,sheetName,targetManualKey' &&
        row?.[0]===req.key && row[1]===req.amountCents && row[2]===req.date && row[3]==='PLN' && row[4]==='R1' &&
        row.length===11 && !row.slice(6).some(Boolean) && targets?.length===1 &&
        targets[0]?.[0]===req.targetManualKey && targets[0][1]===req.sheetName && targets[0][2]===req.date.slice(0,7) &&
        typeof req.targetManualKey==='string' && !!req.targetManualKey && typeof req.sheetName==='string' && !!req.sheetName;
    }catch{return false;}
  }
  function legacyAssignmentWrite(url,options,job){
    if(!legacyCardAssignment(job)||job.phase!=='sending'||window.budgetViewerRole!=='owner'||!gate.hidden)return false;
    const saved=storedAssignment(job.request.key);
    return saved?.id===job.id && saved.phase==='sending' &&
      saved.guard===job.guard && JSON.stringify(saved.request)===JSON.stringify(job.request) &&
      url==='https://sheets.googleapis.com/v4/spreadsheets/'+testFileId+'/values/'+queueRange('A2:D')+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS' &&
      options.method==='POST' && options.body===JSON.stringify({values:[['ASSIGN_V1',job.id,JSON.stringify(job.request)]]});
  }
  // A single, owner-confirmed compare-and-replace of December 2026 interest.
  // Never unlock general archive/2027 writes. The verified TEST tab has fixed ID,
  // and only the B3 (combined) and G3 (Ewa) input cells may be changed.
  function decemberTradeInterestRequest(account,range,from,to){
    const col=account==='TRRazem'?1:account==='TREwa'?6:-1;
    const validFormula=f=>typeof f==='string'&&/^=\d+\/100$/.test(f)&&Number.isSafeInteger(Number(f.slice(1,-4)));
    const expected={sheetId:1638452912,startRowIndex:2,endRowIndex:3,startColumnIndex:col,endColumnIndex:col+1};
    if(col<0||!range||Object.keys(range).length!==5||Object.entries(expected).some(([k,v])=>range[k]!==v)||
       !validFormula(from)||!validFormula(to)||from===to)return null;
    return {method:'POST',body:JSON.stringify({requests:[{findReplace:{range:expected,find:from,replacement:to,matchCase:true,includeFormulas:true,matchEntireCell:true}}]})};
  }
  function decemberTradeInterestWrite(url,options,permit){
    if(!permit||window.budgetViewerRole!=='owner'||!gate.hidden||!window.budgetYearFallback||permit.session!==token||!sessionValid())return false;
    const req=decemberTradeInterestRequest(permit.account,permit.range,permit.from,permit.to);
    return !!req&&url==='https://sheets.googleapis.com/v4/spreadsheets/'+testFileId+':batchUpdate'&&options.method===req.method&&options.body===req.body;
  }
  async function writeDecemberTradeInterest(account,range,from,to){
    const req=decemberTradeInterestRequest(account,range,from,to);
    if(!req||window.budgetViewerRole!=='owner'||!gate.hidden||!window.budgetYearFallback||!sessionValid())throw Error('Zaloguj się jako właściciel i otwórz formularz ponownie.');
    const issued=token,permit={account,range,from,to,session:issued},url='https://sheets.googleapis.com/v4/spreadsheets/'+testFileId+':batchUpdate';
    // Confirm the live month and both input headers before granting this narrow write.
    const cells=await creditCells(["'Podział odsetek TR'!A1:G3"]);
    const tab=cells.find(x=>x.properties.title==='Podział odsetek TR'&&x.properties.sheetId===1638452912);
    const rows=tab?.data?.find(g=>!(g.startRow||0)&&!(g.startColumn||0))?.rowData;
    const read=(r,c)=>rows?.[r]?.values?.[c];
    if(r2Day(read(2,0)?.effectiveValue?.numberValue)!=='2026-12-01'||
       read(0,1)?.effectiveValue?.stringValue!=='Odsetki netto łącznie (zł)'||
       read(0,6)?.effectiveValue?.stringValue!=='Odsetki netto · TR Ewa (zł)')throw Error('Układ odsetek w arkuszu uległ zmianie.');
    const actual=read(2,range.startColumnIndex)?.userEnteredValue?.formulaValue;
    if(actual===to)return true;
    if(actual!==from)throw Error('Kwota w arkuszu zmieniła się. Otwórz formularz ponownie.');
    requireSheetSession(issued);
    if(!decemberTradeInterestWrite(url,req,permit))throw Error('Sesja zmieniła się. Otwórz formularz ponownie.');
    // No retries of mutations; read-and-verify below even after a lost response.
    let response,failed=false;
    try{response=await sheetRequest(url,req,null,permit);}catch{failed=true;}
    if(response?.replies?.[0]?.findReplace?.occurrencesChanged===1)return true;
    const rec=await creditCells(["'Podział odsetek TR'!"+(account==='TREwa'?'G3':'B3')]);
    const cell=rec.find(x=>x.properties.sheetId===1638452912)?.data.find(g=>g.startRow===2&&g.startColumn===range.startColumnIndex)?.rowData?.[0]?.values?.[0];
    if(cell?.userEnteredValue?.formulaValue===to)return true;
    throw Error(failed?'Nie potwierdzono zapisu. Otwórz formularz ponownie przed następną próbą.':'Kwota w arkuszu zmieniła się. Otwórz formularz ponownie.');
  }
  let sheetCooldownSession='',sheetCooldownUntil=0;
  async function sheetRequest(url,options={},legacyJob=null,interestPermit=null){
    const issued=token,read=!options.method||options.method==='GET';
    if (window.budgetYearFallback && !read && !(legacyJob&&legacyAssignmentWrite(url,options,legacyJob)) && !(interestPermit&&decemberTradeInterestWrite(url,options,interestPermit))) throw Error('Zapis wstrzymany: wykonanie 2027 nie jest potwierdzone.');
    requireSheetSession(issued);
    for(let attempt=0;;attempt++){
      requireSheetSession(issued);
      if(read&&sheetCooldownSession===issued&&Date.now()<sheetCooldownUntil){
        const error=Error('Google chwilowo ogranicza odczyty. Spróbuj za minutę.');
        error.status=429;error.retryAfterMs=sheetCooldownUntil-Date.now();throw error;
      }
      let response;
      try{
        response=await fetch(url,{...options,cache:'no-store',redirect:'error',
          headers:{Authorization:'Bearer '+issued,'Content-Type':'application/json'}});
      }catch(error){
        if(!read||attempt||options.signal?.aborted||!navigator.onLine||!(error instanceof TypeError))throw error;
        await new Promise(resolve=>setTimeout(resolve,900));continue;
      }
      if(response.status===401 && issued===token){
        token='';expires=0;clearSession();
        if(gate.hidden)lock('Sesja wygasła. Zaloguj się ponownie.');
      }
      if(!response.ok){
        const error=Error('Nie udało się połączyć z arkuszem (HTTP '+response.status+').');
        error.status=response.status;
        const retryAfter=response.headers.get('Retry-After');
        if(retryAfter)error.retryAfterMs=/^\d+$/.test(retryAfter)
          ? Number(retryAfter)*1000 : Math.max(0,Date.parse(retryAfter)-Date.now())||0;
        if(read&&response.status===429&&issued===token){
          sheetCooldownSession=issued;
          sheetCooldownUntil=Math.max(sheetCooldownUntil,Date.now()+Math.max(60000,error.retryAfterMs||0));
        }
        if(read&&!attempt&&!options.signal?.aborted&&[502,503,504].includes(response.status)&&!(error.retryAfterMs>1500)){
          await new Promise(resolve=>setTimeout(resolve,Math.max(900,error.retryAfterMs||0)));continue;
        }
        throw error;
      }
      if(read)requireSheetSession(issued);
      const result=await response.json();
      if(read)requireSheetSession(issued);
      return result;
    }
  }
  async function portfolioRequest(path, options = {}) {
    if(window.budgetViewerRole!=='owner')throw Error('Zaloguj się ponownie jako właściciel budżetu.');
    return sheetRequest('https://sheets.googleapis.com/v4/spreadsheets/'+testFileId+path,options);
  }

  // Owner-only, lazy reads. Keep planning separate from transaction writers.
  window.familyPlanning=(()=>{
    function check(session){
      if(!session||session!==token||Date.now()>=expires||window.budgetViewerRole!=='owner')throw Error('Sesja wygasła.');
    }
    const invalid=()=>{throw Error('Sprawdź dane planowania w arkuszu.');};
    function validate(x){
      if(x?.v!==1||typeof x.rev!=='string'||!Array.isArray(x.dates)||new Set(x.dates.map(d=>d.id)).size!==x.dates.length||
        (x.plan!==null&&!window.reserveGoals_(JSON.stringify(x.plan))))invalid();
      for(const d of x.dates){
        if(!d.id||!['id','name','account','loan','date'].every(k=>typeof d[k]==='string'&&d[k].length<=120)||
          !/^\d{4}-\d\d-\d\d$/.test(d.date)||new Date(d.date).toISOString().slice(0,10)!==d.date||
          !Number.isSafeInteger(d.cents)||d.cents<=0||typeof d.done!=='boolean'||typeof d.planned!=='boolean')invalid();
      }
    }
    async function read(){
      const session=token;
      const {values}=await portfolioRequest('/values/'+encodeURIComponent("'Cele i terminy aplikacji'!A1:A2"));
      check(session);
      if(values?.[0]?.[0]!=='BUDGET_SETTINGS_V1')invalid();
      const raw=values[1][0],state=JSON.parse(raw);
      validate(state);
      return {raw,state};
    }
    async function save(old,patch){
      const session=token;check(session);
      const next={...old.state,...patch,rev:crypto.randomUUID()};
      validate(next);
      const replacement=JSON.stringify(next);
      if(replacement.length>40000)throw Error('Brak miejsca. Usuń zakończone terminy.');
      const range={sheetId:191803172,startRowIndex:1,endRowIndex:2,startColumnIndex:0,endColumnIndex:1};
      const findReplace={range,find:old.raw,replacement,matchEntireCell:true,matchCase:true,searchByRegex:false,includeFormulas:false};
      try{await portfolioRequest(':batchUpdate',{method:'POST',body:JSON.stringify({requests:[{findReplace}]})});}
      catch(e){check(session);}
      check(session);
      let result;
      try{result=await read();}catch{throw Error('Brak potwierdzenia. Otwórz ponownie i sprawdź zapis.');}
      check(session);
      if(result.raw!==replacement)throw Error(result.raw===old.raw?'Nie potwierdzono zapisu. Sprawdź dane ponownie.':'Dane zmieniono na innym urządzeniu. Otwórz ponownie przed zapisem.');
      return result;
    }
    async function year(y,current){
      const session=token,plan='Budżet ogólny '+y,actual='Wykonanie '+y,pay='T1 Wynagrodzenia';
      const query=new URLSearchParams({fields:'sheets(properties(title),data(rowData(values(effectiveValue,userEnteredValue(formulaValue)))))'});
      const future=y>Number(current.slice(0,4));
      query.append('ranges',"'"+plan+"'!A4:N32");
      if(!future)query.append('ranges',"'"+actual+"'!A4:N49");
      if(y===Number(current.slice(0,4)))query.append('ranges',"'"+pay+"'!B3:M16");
      let sheets;
      try{({sheets}=await portfolioRequest('?'+query));}
      catch(e){
        if(e.status!==400)throw e;
        const meta=await portfolioRequest('?fields=sheets(properties(title))');check(session);
        if(!meta.sheets.some(s=>s.properties.title===plan))return null;
        throw e;
      }
      check(session);
      const rows=name=>sheets.find(s=>s.properties.title===name)?.data[0]?.rowData||[];
      return annualRows(y,current,rows(plan),rows(actual),rows(pay));
    }
    function annualRows(year,current,plan,actual,pay){
      return Array.from({length:12},(_,i)=>{
        const m=i+1,key=year+'-'+String(m).padStart(2,'0'),future=key>current,now=key===current;
        const col=rows=>rows.map(r=>({values:[r.values?.[m+1]]}));
        const p=col(plan),a=future?[p[0]]:col(actual);
        const value=(r,n)=>r[n-4]?.values[0]?.effectiveValue;
        const amount=v=>!v||v.stringValue===''?0:Number.isFinite(v.numberValue)?Math.round(v.numberValue*100):NaN;
        if(!Number.isFinite(value(p,26)?.numberValue)||(!future&&!Number.isFinite(value(a,26)?.numberValue)))return null;
        const b=BudgetPlan.readMonthSummary({year,monthNumber:m,wydatki:amount(value(a,26))/100},p,a);
        if(!b)return null;
        let result=b.plannedIncome-b.plannedExpenses-b.plannedCapital;
        if(!future){
          const formula=a[45]?.values[0]?.userEnteredValue?.formulaValue||'';
          const marked=formula.includes('N("BUDGET_OWN_TRANSFERS_NEUTRAL_V1")');
          const subtracts=new RegExp('-\\s*\\$?'+String.fromCharCode(66+m)+'\\$?44(?![0-9])','i').test(formula);
          if(marked===subtracts||!Number.isFinite(value(a,49)?.numberValue))return null;
          result=amount(value(a,49))+(subtracts?amount(value(a,44)):0);
          if(now){
            const salary=n=>pay[n-3]?.values?.[i]?.effectiveValue;
            if(r2Day(salary(3)?.numberValue??salary(3)?.stringValue).slice(0,7)!==key||!Number.isFinite(amount(salary(6))))return null;
            if(!Number.isFinite(salary(6)?.numberValue))result+=amount(salary(16));
            result-=b.remaining+b.remainingCapital;
          }
        }
        if(!Number.isSafeInteger(result))return null;
        const biggest=Array.from({length:12},(_,j)=>{
          const spent=amount(value(a,j+14)),limit=amount(value(p,j+14));
          return {name:(future?plan:actual)[10+j]?.values?.[0]?.effectiveValue?.stringValue,cents:now?Math.max(limit,spent):future?limit:spent};
        }).sort((l,r)=>r.cents-l.cents)[0];
        return {key,result,biggest,kind:now?'Prognoza':future?'Plan':'Wykonanie',plan:b.plannedExpenses,expenses:future?b.plannedExpenses:b.spent+(now?b.remaining:0)};
      });
    }
    return {read,save,year};
  })();

  window.budgetEntryNotes=BudgetEntryNotes.create(portfolioRequest,()=>window.budgetViewerRole==='owner' && !!token && Date.now()<expires);

  const travelSheet = 'T13 Urlop, hobby i rozrywka';
  const tripSheetId = 1660121585;
  async function travelBlocks() {
    const range = encodeURIComponent("'" + travelSheet + "'!A20:N86");
    const result = await portfolioRequest('/values/' + range + '?valueRenderOption=UNFORMATTED_VALUE');
    const blocks = [];
    for (const [index, cells] of result.values.entries()) {
      const match = /^(\d+)\)\s+(.+)$/.exec(String(cells[0] || '').trim());
      if (match) blocks.push({row:20+index, number:match[1], name:match[2], cells:[]});
      else if (blocks.length && /^-/.test(String(cells[0]))) blocks[blocks.length-1].cells.push(cells);
    }
    return blocks;
  }
  function tripCreator() {
    const btn=document.createElement('button');
    btn.type='button';btn.textContent='+ Dodaj wyjazd';
    btn.onclick=async()=>{
      const name=window.prompt('Nazwa nowego wyjazdu')?.trim().replace(/\s+/g,' ');
      if(!name)return;
      if(name.length>70 || /^xxx$/i.test(name)){window.alert('Wpisz nazwę wyjazdu (do 70 znaków).');return;}
      btn.disabled=true;
      try {
        const blocks=await travelBlocks();
        if(blocks.some(b=>b.name.localeCompare(name,'pl',{sensitivity:'base'})===0))throw Error('Ten wyjazd już istnieje.');
        const slot=blocks.find(b=>b.name==='XXX' && b.cells.length && b.cells.every(c=>c[0].trim()==='-' && c.slice(1,13).every(v=>v==null||v==='')));
        if(!slot)throw Error('W arkuszu nie ma już wolnej sekcji wyjazdu.');
        const start={sheetId:tripSheetId,rowIndex:slot.row-1,columnIndex:0};
        const rows=[slot.number+') '+name,'- '+name].map(stringValue=>({values:[{userEnteredValue:{stringValue}}]}));
        await portfolioRequest(':batchUpdate',{method:'POST',body:JSON.stringify({requests:[
          {addNamedRange:{namedRange:{name:'BudzetWyjazdSekcja_'+slot.row,range:{sheetId:tripSheetId,startRowIndex:slot.row-1,endRowIndex:slot.row,startColumnIndex:0,endColumnIndex:1}}}},
          {updateCells:{start,rows,fields:'userEnteredValue'}}
        ]})});
        window.alert('Dodano wyjazd „'+name+'”. W Przypisz odśwież listę po najbliższej synchronizacji.');
      } catch(e){window.alert(e.message);}
      finally{btn.disabled=false;}
    };
    return btn;
  }
  document.addEventListener('toggle',event=>{
    const panel=event.target;
    if(panel.matches?.('details.annual-trips') && panel.open && window.budgetViewerRole==='owner' && !panel.querySelector('[data-add-trip]')){
      const btn=tripCreator();btn.dataset.addTrip='1';panel.append(btn);
    }
  },true);

  function portfolioQuote(sheet, period) {
    const rows = sheet.data[0].rowData.map(r => r.values || []);
    const labels = rows[0].map(c => String(c.formattedValue || '').trim().toLocaleLowerCase('pl-PL'));
    const [year,month] = period.split('-');
    const label = portfolioMonths[Number(month)-1]+' '+year;
    const columns = labels.map((s,i) => s.split(/[\n(]/)[0].trim() === label ? i : -1).filter(i => i >= 0);
    const names = rows[1].findIndex(c => c.formattedValue === 'Cena zakupu akcji i ETF');
    if (columns.length !== 1 || names < 0 || rows[2][names]?.formattedValue !== 'Wycena')
      throw Error('Brak pozycji wyceny dla tego miesiąca.');
    const col = columns[0];
    let letters = '', number = col+1;
    while (number) { number--; letters = String.fromCharCode(65+number%26)+letters; number=Math.floor(number/26); }
    const formula = rows[2][col]?.userEnteredValue?.formulaValue || '';
    const match = /^=\(\s*(.+?)\s*(-\s*([A-Z]+)66\s*\)\s*\*\s*(\d+(?:[.,]\d+)?)%)$/.exec(formula);
    const split = match && /^\((\d+)\s*\+\s*(\d+(?:\s*\+\s*\d+)*)\)\s*\/\s*100$/.exec(match[1]);
    const legacy = match && /^(\d+(?:[.,]\d+)?)(\/100)?$/.exec(match[1]);
    if (!match || match[3] !== letters || (!legacy && !split))
      throw Error('Ta pozycja ma inny sposób obliczania wyceny.');
    const etfValues = split ? split[2].split('+').map(Number) : [];
    const stocks = split ? Number(split[1]) : null, etfs = split ? etfValues.reduce((a,b)=>a+b,0) : null;
    const price = split ? stocks + etfs : Math.round(Number(legacy[1].replace(',','.'))*(legacy[2] ? 1 : 100));
    return {formula,col,sheetId:sheet.properties.sheetId,stocks,etfs,etfValues,price,suffix:match[2],rate:Number(match[4].replace(',','.'))/100};
  }
  async function readPortfolio(period) {
    const params = new URLSearchParams({ranges:"'"+portfolioTab+"'!65:67",fields:'sheets(properties(sheetId),data(rowData(values(formattedValue,userEnteredValue))))'});
    return portfolioQuote((await portfolioRequest('?'+params)).sheets[0],period);
  }
  function portfolioCents(input) {
    const value = input.trim().replace(/[ \u00a0\u202f]/g,'');
    return /^\d{1,10}([,.]\d{1,2})?$/.test(value) ? Math.round(Number(value.replace(',','.'))*100) : null;
  }
  function openPortfolioEditor(period) {
    if (document.getElementById('portfolio-dialog') || document.body.classList.contains('amounts-hidden')) return;
    const dialog = document.createElement('dialog');
    dialog.id = 'portfolio-dialog'; dialog.setAttribute('aria-labelledby','portfolio-heading');
    dialog.style.cssText='box-sizing:border-box;width:min(92vw,420px);max-height:85dvh;border:1px solid #d9e3dc;border-radius:22px;padding:24px;color:#173d31;background:#fffcf6;font:inherit';
    dialog.innerHTML='<form><small></small><h2 id="portfolio-heading">Wycena akcji i ETF</h2><p class="old-price"></p><label>Akcje (zł)<input name="stocks" required inputmode="decimal" autocomplete="off" placeholder="0,00" style="display:block;box-sizing:border-box;width:100%;margin:8px 0;padding:12px;border:1px solid #9aafa5;border-radius:12px;font:inherit;font-size:20px"></label><fieldset style="border:0;padding:0;margin:18px 0"><legend>ETF — wartości poszczególnych funduszy (zł)</legend><div class="etf-rows"></div><button type="button" class="back-button" data-add-etf disabled>+ Dodaj ETF</button><p class="etf-total"></p></fieldset><p role="status" aria-live="polite"></p><button type="submit" class="back-button" disabled>Zapisz wycenę</button> <button type="button" class="back-button" data-close>Zamknij</button></form>';
    document.body.append(dialog);
    const form=dialog.querySelector('form'), stocks=form.querySelector('[name=stocks]'), rows=form.querySelector('.etf-rows'), add=form.querySelector('[data-add-etf]'), save=form.querySelector('[type=submit]'), close=form.querySelector('[data-close]'), status=form.querySelector('[role=status]');
    form.querySelector('small').textContent=savingsLabel_(period);
    dialog.onclose=()=>dialog.remove(); close.onclick=()=>dialog.close(); dialog.showModal();
    const money=c=>scheduleMoney(c);
    let quote, busy=false;
    let etfInputs=[];
    function addRow(value='') {
      const row=document.createElement('div');
      row.style.cssText='display:flex;gap:8px;align-items:center;margin:8px 0';
      const input=document.createElement('input');
      input.required=true; input.inputMode='decimal'; input.autocomplete='off'; input.placeholder='0,00'; input.value=value;
      input.setAttribute('aria-label','Wartość ETF');
      input.style.cssText='box-sizing:border-box;min-width:0;width:100%;padding:12px;border:1px solid #9aafa5;border-radius:12px;font:inherit;font-size:20px';
      const remove=document.createElement('button'); remove.type='button'; remove.textContent='Usuń'; remove.className='back-button';
      remove.onclick=()=>{if(busy)return; row.remove();etfInputs=etfInputs.filter(x=>x!==input); if(!etfInputs.length)addRow('0');preview();};
      input.oninput=preview; etfInputs.push(input);row.append(input,remove);rows.append(row);
    }
    function values(){return etfInputs.map(x=>portfolioCents(x.value));}
    function total(){const v=values();return !v.length || v.includes(null)?null:v.reduce((a,b)=>a+b,0);}
    add.onclick=()=>{if(!busy){addRow();preview();etfInputs.at(-1).focus();}};
    dialog.oncancel=e=>{if(busy)e.preventDefault();};
    function preview() {
      const a=portfolioCents(stocks.value), b=total();
      save.disabled=busy || !quote || a===null || b===null || (a===quote.stocks && JSON.stringify(values())===JSON.stringify(quote.etfValues));
      if (!quote) return;
      form.querySelector('.etf-total').textContent=b===null?'Uzupełnij kwoty ETF.':'Suma ETF: '+money(b);
      status.textContent=a===null || b===null ? 'Podaj obie wartości. Jeśli jedna wynosi zero, wpisz 0.' :
        'Razem: '+money(a+b)+' · Zmiana wyceny: '+money(a+b-quote.price)+' · Wpływ na oszczędności: '+money(Math.round((a+b-quote.price)*quote.rate));
    }
    stocks.disabled=true; status.textContent='Pobieram zapisaną wycenę…';
    readPortfolio(period).then(q=>{
      if (!dialog.open) return;
      quote=q;
      if (q.stocks!==null) {
        stocks.value=(q.stocks/100).toFixed(2).replace('.',',');
        q.etfValues.forEach(v=>addRow((v/100).toFixed(2).replace('.',',')));
      }
      if (!etfInputs.length) addRow();
      stocks.disabled=add.disabled=false;
      form.querySelector('.old-price').textContent='Obecna wycena: '+money(q.price);
      preview();
    }).catch(e=>{status.textContent=e.message;});
    stocks.oninput=preview;
    form.onsubmit=async event=>{
      event.preventDefault();
      const a=portfolioCents(stocks.value), b=total();
      if (!quote || busy || save.disabled || a===null || b===null) return;
      const savedValues=values();
      busy=true; stocks.disabled=add.disabled=save.disabled=close.disabled=true;
      rows.querySelectorAll('input,button').forEach(el=>el.disabled=true);
      status.textContent='Zapisuję wycenę…';
      try {
        // Whole grosze divided by 100 works in either spreadsheet locale.
        const replacement='=(('+a+'+'+savedValues.join('+')+')/100'+quote.suffix;
        const request={findReplace:{find:quote.formula,replacement,matchEntireCell:true,matchCase:true,includeFormulas:true,
          range:{sheetId:quote.sheetId,startRowIndex:66,endRowIndex:67,startColumnIndex:quote.col,endColumnIndex:quote.col+1}}};
        await portfolioRequest(':batchUpdate',{method:'POST',body:JSON.stringify({requests:[request]})});
        const verified=await readPortfolio(period);
        if (verified.stocks!==a || JSON.stringify(verified.etfValues)!==JSON.stringify(savedValues)) throw Error('Wycena w arkuszu uległa zmianie. Otwórz formularz ponownie.');
        status.textContent='Zapisano wycenę: '+money(a+b)+'.';
        form.querySelector('.old-price').textContent=savingsLabel_(period);
        if (activeView_==='savings') { savingsSerial_++; savingsBusy_=false; savingsRefresh_(); }
      } catch(e) { status.textContent=e.message+' Przed ponowieniem sprawdź zapisaną wartość.'; }
      finally {busy=false;close.disabled=false;}
    };
  }
  function mountPortfolioEditor() {
    if (window.budgetViewerRole!=='owner' || typeof savingsGroup_==='undefined' ||
        activeView_!=='savings' || savingsGroup_!=='investments') return;
    const hero=document.querySelector('#app .savings-hero');
    if (!hero || hero.dataset.savingsOpening==='true' || hero.querySelector('[data-portfolio-edit]')) return;
    const button=document.createElement('button');
    button.type='button';button.dataset.portfolioEdit=''; button.className='back-button';
    button.style.cssText='display:block;margin-top:16px;background:#fff;color:#25473b;padding:9px 16px;border-radius:20px';
    button.textContent='Zaktualizuj wycenę'; button.onclick=()=>openPortfolioEditor(savingsPeriod_);
    hero.append(button);
  }
  const portfolioStyle=document.createElement('style');
  portfolioStyle.textContent='body.amounts-hidden [data-portfolio-edit]{display:none!important}#portfolio-dialog::backdrop{background:rgb(17 36 29 / 35%)}';
  document.head.append(portfolioStyle);
  new MutationObserver(mountPortfolioEditor).observe(document.getElementById('app'),{childList:true});

  // Valuations are snapshots of investment gain; later deposits remain additive.
  const savingsAssetsV1 = {
    julka: {group:'children',name:'Julka — ETF',tab:portfolioTab,header:65,capital:73,gain:74,rate:.81,label:'Plany Inwestycyjne - Julka',labelRow:72},
    olek: {group:'children',name:'Olek — ETF',tab:portfolioTab,header:65,capital:76,gain:77,rate:.81,label:'Plany Inwestycyjne - Olek',labelRow:75},
    communion: {group:'children',name:'Julka — środki z komunii',tab:'Lokaty - środki dzieci',header:1,capital:3,gain:4,rate:.81,label:'Plany Inwestycyjne (ETF) - Julka (komunia)',labelRow:2},
    ikzeS: {group:'retirement',name:'IKZE — Sebastian',tab:portfolioTab,header:37,capital:47,gain:88,rate:1,label:'IKZE - wpłata',labelRow:47},
    ikzeE: {group:'retirement',name:'IKZE — Ewa',tab:portfolioTab,header:37,capital:50,gain:89,rate:1,label:'IKZE - wpłata',labelRow:50},
    ppk: {group:'retirement',name:'PPK — Sebastian',tab:portfolioTab,header:37,gain:85,employee:39,employer:40,employeeRate:1,label:'PPK - SEBA',labelRow:38},
    ppe: {group:'retirement',name:'PPE — Ewa',tab:portfolioTab,header:37,gain:99,employee:43,employer:44,employeeRate:1,label:'PPE - EWA',labelRow:42}
  };
  function savingsColumnV1(index) {
    let s='';for(let n=index+1;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;
  }
  async function savingsAssetReadV1(id,period) {
    const a=savingsAssetsV1[id];if(!a || !/^\d{4}-\d{2}$/.test(period))throw Error('Nieprawidłowy wybór.');
    const params=new URLSearchParams({ranges:"'"+a.tab+"'!A1:"+(a.tab===portfolioTab?'BP100':'AL8'),fields:'sheets(properties(sheetId),data(rowData(values(formattedValue,userEnteredValue,effectiveValue,dataValidation))))'});
    const sheet=(await portfolioRequest('?'+params)).sheets?.[0];
    const rows=sheet?.data?.[0]?.rowData||[];
    const cell=(r,c)=>rows[r-1]?.values?.[c]||{};
    const [year,month]=period.split('-');const heading=portfolioMonths[Number(month)-1]+' '+year;
    const cols=(rows[a.header-1]?.values||[]).map((c,i)=>String(c.formattedValue||'').split(/[\n(]/)[0].trim().toLocaleLowerCase('pl-PL')===heading?i:-1).filter(i=>i>=0);
    if(cols.length!==1)throw Error('Brak jednoznacznej kolumny miesiąca w arkuszu.');
    const col=cols[0], letter=savingsColumnV1(col);
    if(!(rows[a.labelRow-1]?.values||[]).some(c=>c.formattedValue===a.label))throw Error('Układ arkusza zmienił się. Zapis wstrzymany.');
    const value=r=>{const n=cell(r,col).effectiveValue?.numberValue;if(!Number.isFinite(n))throw Error('Brak wartości liczbowej w arkuszu.');return n;};
    const previous=r=>{const n=cell(r,col-1).effectiveValue?.numberValue;if(!Number.isFinite(n))throw Error('Brak poprzedniego miesiąca.');return n;};
    const gross=Boolean(a.employee&&period>='2025-12');
    if(gross){
      const label=String(cell(a.employer,26).formattedValue||'');
      if(!label.includes('100% od XII 2025'))throw Error('Nie potwierdzono nowego modelu składek. Odśwież później.');
      const current=value(a.employee)+value(a.employer)+value(id==='ppk'?41:45);
      const full=id==='ppk'?value(85)+value(83):value(99);
      if(Math.abs(current-full)>.015||Math.abs(value(id==='ppk'?38:42)-full)>.015)throw Error('Wycena i składki wymagają uzgodnienia.');
    }
    const employeeRate=gross||id==='ppk'?1:.7,employerRate=gross?1:.7;
    const capital=a.capital?value(a.capital):id==='ppk'?value(84):value(43)/employeeRate+value(44)/employerRate;
    const price=a.capital?capital+value(a.gain)/a.rate:id==='ppk'?value(85)+value(83):value(99);
    return {a,id,period,col,letter,sheetId:sheet.properties.sheetId,cell,value,previous,capital,price,gross,employeeRate,employerRate};
  }
  function savingsReplacementV1(q,mode,cents) {
    const {a,id,letter:c}=q;
    if(!Number.isSafeInteger(cents)||cents<0)throw Error('Podaj poprawną nieujemną kwotę.');
    if(mode==='valuation') {
      // The literal baseline is intentional: a new deposit must not reduce gain.
      const base=Math.round(q.capital*100);
      if(a.capital)return {row:a.gain,formula:'=('+cents+'-'+base+')/100*'+Math.round(a.rate*100)+'%'};
      if(!q.gross)throw Error('Dawne dane emerytalne pozostają w archiwalnym modelu.');
      // The bank/provider valuation is independent of the optional contribution breakdown.
      if(id==='ppk')return {row:85,formula:'='+cents+'/100-'+c+'83'};
      return {row:99,formula:'='+cents+'/100'};
    }
    const row=mode.startsWith('employee')?a.employee:mode.startsWith('employer')?a.employer:0;
    if(!row)throw Error('Ten produkt nie obsługuje takiej składki.');
    if(!q.gross||q.period==='2025-12')throw Error('Archiwalne saldo otwarcia zachowujemy bez zmian.');
    if(mode.endsWith('Total')){
      if(cents<Math.round(q.previous(row)*100))throw Error('Kwota narastająco jest niższa od poprzedniego miesiąca. Sprawdź dane instytucji.');
      return {row,formula:'='+cents+'/100'};
    }
    return {row,formula:'='+savingsColumnV1(q.col-1)+row+'+'+cents+'/100'};
  }
  function openSavingsAssetV1(group,period) {
    if(window.budgetViewerRole!=='owner'||document.body.classList.contains('amounts-hidden')||document.getElementById('savings-asset-dialog'))return;
    const dialog=document.createElement('dialog');dialog.id='savings-asset-dialog';
    dialog.style.cssText='box-sizing:border-box;width:min(92vw,440px);max-height:85dvh;border:1px solid #d9e3dc;border-radius:22px;padding:24px;background:#fffcf6;color:#173d31;font:inherit';
    dialog.innerHTML='<form><h2>Aktualizacja wyceny</h2><p class="period"></p><label>Oszczędności<select name="asset"></select></label><p class="summary"></p><label class="amount-label">Wartość rachunku przed pomniejszeniami (zł)<input name="amount" inputmode="decimal" required autocomplete="off"></label><p class="explanation"></p><p role="status" aria-live="polite"></p><button type="submit" class="back-button" disabled>Zapisz</button> <button type="button" class="back-button" data-close>Zamknij</button></form>';
    const form=dialog.querySelector('form'),asset=form.elements.asset,amount=form.elements.amount,save=form.querySelector('[type=submit]'),close=form.querySelector('[data-close]'),status=form.querySelector('[role=status]');
    form.querySelector('.period').textContent=savingsLabel_(period);
    form.querySelectorAll('input,select').forEach(x=>x.style.cssText='display:block;box-sizing:border-box;width:100%;padding:12px;margin:8px 0 18px;border:1px solid #9aafa5;border-radius:12px;font:inherit;font-size:16px');
    Object.entries(savingsAssetsV1).filter(([,a])=>a.group===group).forEach(([id,a])=>asset.add(new Option(a.name,id)));
    let q,busy=false,seq=0;
    const valid=()=>save.disabled=busy||!q||(q.a.employee&&!q.gross)||portfolioCents(amount.value)===null;
    function display(){
      if(!q)return;
      const a=q.a;
      amount.value='';
      form.querySelector('.amount-label').firstChild.textContent='Pełna wartość rachunku (zł)';
      form.querySelector('.summary').textContent='Ostatnia wycena: '+scheduleMoney(Math.round(q.price*100))+(a.employee?'':' · Wpłaty narastająco: '+scheduleMoney(Math.round(q.capital*100)));
      form.querySelector('.explanation').textContent=a.employee?'Wpisz pełną wartość rachunku z aplikacji PPK lub PPE.':'Wpisz aktualną pełną wartość rachunku, obejmującą pokazane wpłaty.';
      if(a.employee)amount.value=q.price.toFixed(2).replace('.',',');
      valid();
    }
    async function load(){const generation=++seq;q=null;valid();status.textContent='Pobieram dane…';try{const next=await savingsAssetReadV1(asset.value,period);if(generation!==seq||!dialog.open)return;q=next;display();status.textContent='';}catch(e){if(generation===seq)status.textContent=e.message;}}
    asset.onchange=load;amount.oninput=valid;
    close.onclick=()=>dialog.close();dialog.onclose=()=>{seq++;dialog.remove();};dialog.oncancel=e=>{if(busy)e.preventDefault();};
    form.onsubmit=async e=>{
      e.preventDefault();if(busy||!q||save.disabled)return;
      busy=true;form.querySelectorAll('input,select,button').forEach(x=>x.disabled=true);status.textContent='Zapisuję…';
      try{
        const change=savingsReplacementV1(q,'valuation',portfolioCents(amount.value));
        const old=q.cell(change.row,q.col),find=old.userEnteredValue?.formulaValue||(typeof old.userEnteredValue?.numberValue==='number'?String(old.userEnteredValue.numberValue).replace('.',','):'');
        if(!find||old.dataValidation)throw Error('Nieobsługiwany format komórki. Zapis wstrzymany.');
        if(old.userEnteredValue?.formulaValue!==change.formula){
          const result=await portfolioRequest(':batchUpdate',{method:'POST',body:JSON.stringify({requests:[{findReplace:{find,replacement:change.formula,matchEntireCell:true,matchCase:true,includeFormulas:true,range:{sheetId:q.sheetId,startRowIndex:change.row-1,endRowIndex:change.row,startColumnIndex:q.col,endColumnIndex:q.col+1}}}]})});
          if(result.replies?.[0]?.findReplace?.occurrencesChanged!==1)throw Error('Dane zostały zmienione. Otwórz formularz ponownie.');
        }
        const check=await savingsAssetReadV1(q.id,period);
        if(check.cell(change.row,check.col).userEnteredValue?.formulaValue!==change.formula)throw Error('Nie potwierdzono zapisu. Otwórz formularz ponownie.');
        status.textContent='Zapisano i potwierdzono w arkuszu.';
        invalidateReadFlights();if(activeView_==='savings'){savingsSerial_++;savingsBusy_=false;savingsRefresh_();}
      }catch(e){status.textContent=e.message+' Przed ponowieniem sprawdź zapis.';}
      finally{busy=false;close.disabled=false;}
    };
    document.body.append(dialog);dialog.showModal();load();
  }
  function mountSavingsAssetsV1(){
    if(window.budgetViewerRole!=='owner'||typeof savingsGroup_==='undefined'||activeView_!=='savings'||!['children','retirement'].includes(savingsGroup_))return;
    const hero=document.querySelector('#app .savings-hero');if(!hero||hero.dataset.savingsOpening==='true'||hero.querySelector('[data-savings-edit]'))return;
    const button=document.createElement('button');button.type='button';button.className='back-button';button.dataset.savingsEdit='';button.textContent=savingsGroup_==='children'?'Zaktualizuj wycenę dzieci':'Zaktualizuj wycenę emerytalną';button.style.cssText='display:block;margin-top:16px;background:white;color:#25473b';button.onclick=()=>openSavingsAssetV1(savingsGroup_,savingsPeriod_);hero.append(button);
  }
  new MutationObserver(mountSavingsAssetsV1).observe(document.getElementById('app'),{childList:true});
  portfolioStyle.textContent+='body.amounts-hidden [data-savings-edit]{display:none!important}#savings-asset-dialog::backdrop{background:rgb(17 36 29 / 35%)}';

  function prepareTestNavigation() {
    const bar = document.querySelector('nav.budget-tabs');
    const balances = bar?.querySelector('[data-tab="balances"]');
    const assignments = bar?.querySelector('[data-tab="assignments"]');
    if (!balances || !assignments || document.getElementById('pending-count')) return;
    balances.querySelector('span').textContent = 'Salda';
    balances.setAttribute('aria-label','Salda kont');
    balances.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 7V5.5L17 3v4"/><rect x="3" y="7" width="18" height="13" rx="3"/><path d="M21 12h-6v4h6"/></svg>');
    const badge = document.createElement('b');
    badge.id = 'pending-count';
    badge.hidden = true;
    assignments.append(badge);
    const style = document.createElement('style');
    style.textContent = `@media(max-width:760px){
  #app .unified-header.dashboard-month-sticky{position:relative;top:auto;margin-bottom:12px}
}
.budget-tabs button{position:relative;flex:1 1 0;min-width:0}
.budget-tabs button[data-tab="balances"].selected{background:#287c54;color:white}
#pending-count{position:absolute;top:2px;left:calc(50% + 5px);border-radius:14px;padding:1px 4px;min-width:16px;font:700 10px/14px system-ui;background:#943c25;color:white;box-shadow:0 0 0 2px #f4f6f8}
#pending-count[data-stale=true]{background:#946720}
@media(max-width:480px){.budget-tabs{gap:2px;padding-inline:4px}.budget-tabs button{font-size:clamp(9px,2.7vw,12px);padding-inline:0;gap:4px;letter-spacing:-.15px}}
`;
    style.textContent += '.phone-expense{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px 12px;margin:10px 0;padding:16px;background:white;border:1px solid #dfdfd4;border-radius:16px}.phone-expense small,.phone-expense select,.phone-expense button,.phone-expense p{grid-column:1/-1}.phone-expense select{max-width:100%;font-size:16px;padding:8px}.phone-expense b{white-space:nowrap}.assignment-wrap button{min-height:42px}.assignment-wrap button[aria-pressed=true]{background:#175a48;color:white}';
    document.head.append(style);
  }
  function queueSheets(path, options = {}) {
    if (options.method && options.method !== 'GET') {
      invalidateReadFlights();
      return queueSheetsRequest(path, options);
    }
    return shareRead('sheets|'+token+'|'+path, () => queueSheetsRequest(path, options));
  }
  function queueSheetsRequest(path, options = {}) { return diagnosticMeasure(options.method&&options.method!=='GET'?'sheets-write':'sheets-read',()=>queueSheetsRequestRaw(path,options)); }
  async function queueSheetsRequestRaw(path, options = {}) {
    const viewerPlanRead = window.budgetViewerRole==='viewer' && (!options.method || options.method==='GET') &&
      path===encodeURIComponent("'Decyzje budżetowe'!A2:B");
    if(!viewerPlanRead && window.budgetViewerRole!=='owner')
      throw Error('Zaloguj się ponownie jako właściciel budżetu.');
    return sheetRequest('https://sheets.googleapis.com/v4/spreadsheets/'+testFileId+'/values/'+path,options);
  }
  // Compare schedules from the same cutoff. Paid interest belongs to the old cash flow.
  function scheduleSaving(before, after, charged) {
    return before - after - charged;
  }
  function scheduleMoney(cents) {
    return (cents / 100).toLocaleString('pl-PL', {style:'currency', currency:'PLN'});
  }
  function interestBeforePayment(payment, rows, snapshot) {
    const key = payment.key + '|' + payment.bank;
    const saved = rows.filter(r => r[0] === key).pop();
    if (saved && scheduleCents(saved[1]) !== null) return Number(saved[1]);
    // The monthly mortgage figure can already include this payment's split.
    // Compare it with opening interest and all booked splits before reusing it.
    const period = snapshot.periods.find(p => p.key === payment.key);
    const [year, month] = payment.key.split('-').map(Number);
    const previousKey = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0,7);
    const previous = snapshot.periods.find(p => p.key === previousKey);
    const opening = previous?.items.find(x => x.id === 'hipoteka')?.interest;
    const current = period?.items.find(x => x.id === 'hipoteka')?.interest;
    const group = snapshot.installments.filter(x => x.key === payment.key && x.split?.[2] === 'hipoteka');
    const extra = group.filter(x => x.bank.includes('nadpłata'));
    if (![current,opening].every(Number.isFinite)) return null;
    if (extra.length > 1) {
      const ordered = extra.slice().sort((a,b) => a.bank.localeCompare(b.bank));
      const last = ordered.at(-1);
      const day = payment.bank.match(/nadpłata (\d{4}-\d{2}-\d{2})/)?.[1];
      if (!day || last.bank !== payment.bank || extra.filter(x => x.bank.includes(day)).length !== 1) return null;
      const prior = ordered.slice(0,-1);
      if (!prior.every(p => rows.some(r => r[0] === p.key + '|' + p.bank && scheduleCents(r[2]) !== null))) return null;
      const paid = scheduleCents(payment.split[4]);
      return paid === null ? null : Math.round(current * 100) + paid;
    }
    const cents = Math.round(opening * 100);
    const regular = group.filter(x => !x.bank.includes('nadpłata'));
    const base = cents - regular.reduce((sum,x) => sum + Number(x.split[4]),0);
    if (!Number.isSafeInteger(base) || base < 0) return null;
    const shown = Math.round(current * 100);
    return shown === base || shown === base - Number(payment.split[4]) ? base : null;
  }
  function scheduleEditor(payment, key) {
    const panel = document.createElement('details');
    panel.dataset.scheduleComparison = key;
    const summary = document.createElement('summary');
    summary.textContent = 'Porównaj harmonogramy';
    panel.append(summary);
    panel.addEventListener('toggle', async () => {
      if (!panel.open || panel.dataset.loaded) return;
      panel.dataset.loaded = '1';
      const form = document.createElement('form');
      form.innerHTML = '<p>Porównaj harmonogramy na dzień nadpłaty, przy tych samych założeniach oprocentowania.</p><label>Odsetki pozostałe przed nadpłatą (zł)<input name="before" inputmode="decimal" required></label><label>Odsetki pozostałe po nadpłacie (zł)<input name="after" inputmode="decimal" required></label><p></p><output></output><button type="submit" class="back-button">Zapisz porównanie</button><small role="status"></small>';
      panel.append(form);
      const fields = form.elements, button = form.querySelector('button'), status = form.querySelector('small');
      const charged = Number(payment.split[4]);
      form.querySelectorAll('p')[1].textContent = 'Odsetki pobrane przy nadpłacie: ' + scheduleMoney(charged) + '. Są uwzględnione w porównaniu.';
      const range = scheduleRange;
      let saved;
      function values() {
        return [fields.before.value,fields.after.value].map(v => /^\d{1,10}([,.]\d{1,2})?$/.test(v.trim()) ? Math.round(Number(v.trim().replace(',', '.'))*100) : NaN);
      }
      function preview() {
        const [a,b] = values(), valid = Number.isSafeInteger(a) && Number.isSafeInteger(b);
        button.disabled = !valid || (saved && a === saved[0] && b === saved[1]);
        const delta = scheduleSaving(a,b,charged);
        form.querySelector('output').textContent = valid ? (delta < 0 ? 'Wzrost prognozowanych odsetek: ' : 'Oszczędność na odsetkach: ') + scheduleMoney(Math.abs(delta)) : '';
      }
      form.hidden = true;
      try {
        const rows = (await queueSheets(range+'?valueRenderOption=UNFORMATTED_VALUE')).values || [];
        const last = rows.filter(row => row[0] === key).pop();
        if (last) {
          fields.before.value = (last[1]/100).toFixed(2);
          if (scheduleCents(last[2]) !== null) {
            fields.after.value = (Number(last[2])/100).toFixed(2);
            saved = [Number(last[1]), Number(last[2])];
          }
        }
        const baseline = interestBeforePayment(payment, rows, debtData_);
        if (baseline !== null) {
          fields.before.value = (baseline/100).toFixed(2);
          fields.before.readOnly = Boolean(last);
          form.querySelector('p').textContent = last ? 'Odsetki przed nadpłatą pobrano z zapisanego porównania. Wpisz pozostałe odsetki z nowego harmonogramu.' : 'Podstawiono odsetki z budżetu. Jeśli miesięczna rata została zapłacona później niż nadpłata, sprawdź kwotę na dzień nadpłaty.';
        } else {
          form.querySelector('p').textContent = 'Brak jednoznacznego salda sprzed tej nadpłaty. Sprawdź kwotę w poprzednim harmonogramie.';
        }
      } catch (_) {
        summary.textContent = 'Błąd odczytu porównania · zamknij i otwórz ponownie';
        form.remove(); delete panel.dataset.loaded; return;
      }
      form.hidden = false; preview(); form.oninput = preview;
      form.onsubmit = async event => {
        event.preventDefault();
        if (button.disabled) return;
        const [a,b] = values();
        if (![a,b].every(Number.isSafeInteger)) return;
        button.disabled = fields.before.disabled = fields.after.disabled = true;
        try {
          const row = [key,a,b,charged,new Date().toISOString()];
          await queueSheets(range+':append?valueInputOption=RAW', {method:'POST',body:JSON.stringify({values:[row]})});
          saved = [a,b];
          recentSchedules.set(key,{row, version:++scheduleVersion});
          loadedSchedules = loadedSchedules.filter(existing => existing[0] !== key).concat([row]);
          const updated = applySchedules(debtBase_, loadedSchedules);
          if (debtAdopt_(updated)) {
            try { localStorage.setItem(debtKey_, JSON.stringify(updated)); } catch (_) {}
            if (activeView_ === 'debts') { renderDebts_(); applyAmountPrivacy_(); }
          }
          status.textContent = 'Zapisano porównanie.';
        } catch (_) { status.textContent = 'Brak potwierdzenia zapisu. Otwórz ponownie zakładkę Kredyty i sprawdź wynik.'; }
        finally { fields.before.disabled = fields.after.disabled = false; preview(); }
      };
    });
    return panel;
  }
  function mountMortgageInterestEditor(){
    if(window.budgetViewerRole!=='owner'||typeof debtData_==='undefined'||!debtData_||
       (debtId_&&debtId_!=='hipoteka'))return;
    const hero=document.querySelector('#app .debt-hero');
    const period=debtData_.periods.find(p=>p.key===debtPeriod_);
    if(!hero||hero.querySelector('[data-mortgage-interest]')||!period?.inProgress||
       !period.items.some(i=>i.id==='hipoteka'))return;
    const btn=document.createElement('button');btn.type='button';btn.className='mortgage-interest-edit';
    btn.dataset.mortgageInterest='';btn.textContent='Aktualizuj odsetki hipoteczne';
    btn.onclick=()=>openMortgageInterestEditor(period.key);hero.append(btn);
  }
  async function readMortgageInterestEditor(periodKey){
    const session=token;
    const [snapshot,ledger]=await Promise.all([rpcRequest('getDebtsData',[]),
      portfolioRequest('/values/'+scheduleRange+'?valueRenderOption=UNFORMATTED_VALUE')]);
    if(session!==token||window.budgetViewerRole!=='owner'||!debtValid_(snapshot))throw Error('Nie udało się potwierdzić aktualnych danych.');
    const period=snapshot.periods.find(p=>p.key===periodKey);
    const key=mortgageInterestKey(snapshot,period);
    if(!period?.inProgress||!key)throw Error('Otwórz aktualny miesiąc kredytu.');
    const rows=ledger.values||[], previous=rows.filter(r=>r[0]===key&&scheduleCents(r[2])!==null).at(-1);
    const displayed=applySchedules(snapshot,rows).periods.find(p=>p.key===periodKey).items.find(x=>x.id==='hipoteka');
    return {snapshot,period,key,previous,rows,displayed,session};
  }
  function openMortgageInterestEditor(periodKey){
    if(document.getElementById('mortgage-interest-editor'))return;
    const dialog=document.createElement('dialog');dialog.id='mortgage-interest-editor';dialog.className='fx-dialog';
    dialog.setAttribute('aria-label','Aktualizacja odsetek hipotecznych');
    dialog.innerHTML='<form><h2>Odsetki hipoteczne</h2><p data-current>Sprawdzam aktualny kredyt…</p><label>Pozostałe odsetki z harmonogramu mBanku (zł)<input name="amount" inputmode="decimal" placeholder="0,00" required disabled></label><p>Wpisz pełną kwotę pozostałych odsetek, nie kwotę nadpłaty. Kapitał pozostanie bez zmian.</p><button type="submit" class="back-button" disabled>Zapisz</button> <button type="button" class="back-button" data-close>Anuluj</button><small role="status"></small></form>';
    const form=dialog.querySelector('form'), input=form.elements.amount, save=form.querySelector('[type=submit]'), close=form.querySelector('[data-close]'), status=form.querySelector('[role=status]');
    let state,busy=false;
    const val=()=>/^\d{1,10}([,.]\d{1,2})?$/.test(input.value.trim())?Math.round(Number(input.value.trim().replace(',','.'))*100):NaN;
    const preview=()=>{save.disabled=busy||!state||!Number.isSafeInteger(val())||val()<0;};
    close.onclick=()=>{if(!busy)dialog.close();};dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    input.oninput=preview;
    document.body.append(dialog);dialog.showModal();
    readMortgageInterestEditor(periodKey).then(next=>{
      if(!dialog.isConnected)return;state=next;input.disabled=false;
      form.querySelector('[data-current]').textContent='Obecnie w budżecie: '+scheduleMoney(Math.round(state.displayed.interest*100));
      preview();
    }).catch(e=>{status.textContent=e.message;});
    form.onsubmit=async e=>{
      e.preventDefault();if(save.disabled||!state)return;const amount=val();
      busy=true;input.disabled=save.disabled=close.disabled=true;status.textContent='Zapisuję…';
      try{
        const fresh=await readMortgageInterestEditor(periodKey);
        if(fresh.session!==state.session||fresh.key!==state.key||JSON.stringify(fresh.previous)!==JSON.stringify(state.previous))
          throw Error('Saldo kredytu zmieniło się. Zamknij i rozpocznij aktualizację ponownie.');
        const baseline=fresh.period.items.find(x=>x.id==='hipoteka');
        const base=baseline.scheduleBaseCents??Math.round(baseline.interest*100);
        const row=[fresh.key,base,amount,0,new Date().toISOString()];
        // Append once and verify with a fresh API read, even after a lost response.
        let failure;
        if(!fresh.previous||Number(fresh.previous[2])!==amount){
          try{await queueSheets(scheduleRange+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{method:'POST',body:JSON.stringify({values:[row]})});}catch(e){failure=e;}
        }
        const check=await readMortgageInterestEditor(periodKey);
        if(check.session!==fresh.session||check.key!==fresh.key||Number(check.previous?.[2])!==amount)
          throw failure||Error('Brak potwierdzenia zapisu. Sprawdź najnowsze saldo przed ponowieniem.');
        recentSchedules.set(fresh.key,{row:check.previous,version:++scheduleVersion});
        loadedSchedules=check.rows;
        const updated=applySchedules(check.snapshot,check.rows);
        if(debtAdopt_(updated)){
          try{localStorage.setItem(debtKey_,JSON.stringify(updated));}catch(_){}
          if(activeView_==='debts'){document.getElementById('app').dataset.balanceSignature='';renderDebts_();applyAmountPrivacy_();}
        }else if(activeView_==='debts')debtRefresh_();
        busy=false;dialog.close();
      }catch(e){status.textContent=e.message||'Nie udało się potwierdzić zapisu.';state=null;busy=false;close.disabled=false;close.textContent='Zamknij';}
      finally{if(dialog.isConnected&&state){input.disabled=false;close.disabled=false;preview();}}
    };
  }
  function mountScheduleEditors() {
    mountMortgageInterestEditor();
    if (window.budgetViewerRole !== 'owner' || typeof debtData_ === 'undefined' || !debtData_) return;
    const rows = document.querySelectorAll('.installment-panel .split-row');
    if (!rows.length) return;
    const payments = (debtData_.installments || []).filter(x => x.key === debtPeriod_);
    rows.forEach((row,i) => {
      const payment = payments[i];
      if (!payment?.split || !/^mBank · nadpłata /.test(payment.bank) || row.querySelector('[data-schedule-comparison]')) return;
      row.append(scheduleEditor(payment, payment.key+'|'+payment.bank));
    });
  }
  new MutationObserver(mountScheduleEditors).observe(document.getElementById('app'), {childList:true});
  mountScheduleEditors();
  const queueRange = range => encodeURIComponent("'Kolejka iPhone TEST'!" + range);
  function phoneQueue() {
    return shareRead('phoneQueue|'+token, readPhoneQueue);
  }
  function childTransferName(label){
    return String(label||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/gi,'l')
      .replace(/^Wydatek z maila:\s*/i,'').trim().match(/^XTB\s+SPOLKA\s+AKCYJNA\s*[-–]\s*(Julka|Olek)$/i)?.[1].toLowerCase();
  }
  function r2Day(value) {
    if (Number.isInteger(value) && value > 0 && value < 100000)
      return new Date((value - 25569) * 86400000).toISOString().slice(0,10);
    return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';
  }
  function operationMonths(data) {
    return new Set([...data.existingRows.map(row=>row.month),...(data.bridge?.unavailableBudgetMonths||[])]);
  }
  function unavailableBudget(data,row) {
    const month=row.date?.slice(0,7);
    if(!data.bridge?.unavailableBudgetMonths?.includes(month))return '';
    return 'Brak budżetu za '+month+'. Operacja czeka na udostępnienie budżetu za ten miesiąc.';
  }
  function ikzeAddress(target) {
    const parts = /^test-target\|(\d+)\|(\d+)\|(\d{4}-\d{2})$/.exec(target.key);
    if (!parts || target.month !== parts[3]) return '';
    return target.sheet+'!'+String.fromCharCode(65+Number(target.month.slice(5)))+parts[2];
  }
  function mergeIkzeMail(data, notices, movements, bookings, commands) {
    const byId = new Map(), bankOwners = new Map(), knownAccounts = new Set();
    function index(map,key,value) {
      if (!key) return;
      if (!map.has(key)) map.set(key,[]);
      map.get(key).push(value);
    }
    const byMail = new Map(), byBooking = new Map();
    for (const n of notices) index(byId,n[0],n);
    for (const movement of movements) index(byMail,movement[0],movement);
    for (const b of bookings) index(byBooking,b[0],b);
    const targets = new Set(data.existingRows.filter(t=>BudgetPicker.ikzeLabel(t)).map(t=>t.sheet+'!'+t.key.split('|')[2]));
    const destination = address => String(address||'').replace(/!\$?[A-Z]+\$?(\d+)$/,'!$1');
    const fingerprint = n => n[8] && n[9] && JSON.stringify([n[8],n[9]]);
    function bankKey(value) { return value && 'bank-n26|'+String(value).replace(/^bank-n26\|/,''); }
    for (const n of notices) {
      const key = 'external-mail|'+n[0], book = byBooking.get(key);
      if (book?.length===1 && book[0][3]==='POSTED_TEST_R2' && targets.has(destination(book[0][5])) &&
          r2Day(book[0][1])===r2Day(n[2]) && Math.round(book[0][4]*100)===n[6] && fingerprint(n) &&
          n[3]==='RACHUNEK' && n[4]==='DBIT' && n[5]==='R2' && n[7]==='PLN') {
        knownAccounts.add(fingerprint(n));
      }
      const bank = n[13]==='POTWIERDZONE W API' && bankKey(n[14]);
      if (bank) index(bankOwners,bank,n[0]);
    }
    for (const m of movements) if (m[4]) index(bankOwners,bankKey(m[4]),m[0]);
    const months = operationMonths(data);
    for (const n of notices) {
      const [id,,,type,dir,account,cents,currency] = n, date = r2Day(n[2]);
      if (!/^[a-f0-9]{16}$/.test(id) || type!=='RACHUNEK' || dir!=='DBIT' || account!=='R2' ||
          currency!=='PLN' || !Number.isSafeInteger(cents) || cents<=0 || !date) continue;
      const movs = byMail.get(id)||[], m = movs[0], key = 'external-mail|'+id;
      const explicit = /\bIKZE\b/i.test(n[11]);
      // A verified external institution and account identify an outgoing payment.
      // Its title may be masked or change; the owner still chooses the savings position.
      if (!knownAccounts.has(fingerprint(n)) && !(explicit && m && n[15]===id)) continue;
      const bank = bankKey(m?.[4]), proof = n[13]==='POTWIERDZONE W API' && bankKey(n[14]);
      const aliases = [...new Set([key,bank,proof].filter(Boolean))];
      const existing = data.rows.filter(r=>aliases.includes(r.key));
      const entries = aliases.flatMap(k=>byBooking.get(k)||[]);
      if(entries.length && !months.has(date.slice(0,7)) && !existing.length)continue;
      const decisions = existing.filter(r=>r.decision||r.bridgeArchived||r.postedEvidence||r.bridgeBlocked||r.targetNeedsReview);
      const receipts = aliases.map(k=>commands.get(k)).filter(Boolean);
      const active = receipts.filter(c=>!/^Błąd/i.test(c.result||''));
      // An unlinked bank booking can require review, but cannot prove identity.
      const payee=String(n[11]||'').replace(/^Wydatek z maila:\s*/i,'').split(' · ')[0].trim().toUpperCase();
      const orphan=!bank && !proof && !entries.length && payee && bookings.some(b=>
        String(b[0]).startsWith('bank-n26|') && !bankOwners.has(b[0]) &&
        b[3]==='POSTED_TEST_R2' && r2Day(b[1])===date && Math.round(b[4]*100)===cents &&
        String(b[2]||'').trim().toUpperCase()===payee);
      const conflict = orphan || byId.get(id).length!==1 || movs.length>1 ||
        (m && (m[2]!==dir || m[3]!==cents || r2Day(m[1])!==date || (m[4] && !m[6]))) ||
        (bank && proof && bank!==proof) || aliases.some(k=>new Set(bankOwners.get(k)).size>1) ||
        (n[15] && n[15]!==id) || !['POTWIERDZONE W API','OCZEKUJE NA POTWIERDZENIE API','ŚLAD W REJESTRZE'].includes(n[13]) ||
        entries.length>1 || entries.some(b=>b[3]!=='POSTED_TEST_R2' || Math.round(b[4]*100)!==cents || !b[5]) ||
        existing.some(r=>r.amountCents!==cents || r.currency!=='PLN' || r.accountLabel!=='R2') ||
        decisions.length>1 || active.length>1;
      if (conflict) {
        for (const r of existing) { r.targetNeedsReview=true; r.bridgeBlocked='IKZE_REVIEW'; }
        if (!existing.length && !data.rows.some(r=>r.key===key)) data.rows.push({key,date,currency,amountCents:cents,accountLabel:account,
          description:n[11]||'Wpłata IKZE',bridgeBlocked:'IKZE_REVIEW',targetNeedsReview:true});
        continue;
      }
      const row = decisions[0] || existing.find(r=>r.key===key) || existing[0] || {};
      // Preserve the key of a decision already in flight in either source.
      const stableKey = active[0]?.request.key || (decisions.length ? row.key : key);
      const receipt = active[0] || receipts.find(c=>c.request.key===stableKey);
      if (receipt) commands.set(stableKey,receipt);
      Object.assign(row,{key:stableKey,date,currency,amountCents:cents,accountLabel:account,
        description:n[11]||row.description||'Wpłata IKZE',ikzeMail:id,ikzeAliases:aliases});
      if (entries.length) row.postedEvidence={status:entries[0][3],target:entries[0][5],amountCents:cents};
      data.rows=data.rows.filter(r=>r===row || !aliases.includes(r.key));
      if (!data.rows.includes(row)) data.rows.push(row);
    }
  }
  function matchesBookedR2Assignment(job,targets,bookings){
    if(job.phase!=='error' || job.method!=='ASSIGN_V1' || job.r2Split || job.ikzeSaving)return false;
    const req=job.request;
    if(!req?.key?.startsWith('bank-n26|') || !Number.isSafeInteger(req.amountCents) || req.amountCents<=0)return false;
    const target=targets.find(t=>t.key===req.targetManualKey && t.sheet===req.sheetName && t.month===req.date?.slice(0,7));
    const matches=bookings.filter(b=>b[0]===req.key);
    if(!target || matches.length!==1)return false;
    const [,day,,status,amount,address]=matches[0];
    return status==='POSTED_TEST_R2' && r2Day(day)===req.date && Math.round(amount*100)===req.amountCents &&
      !!address && address===ikzeAddress(target);
  }
  function matchCashWithdrawals(rows, notices, movements, cashAlerts) {
    // The bank can abbreviate the street name but preserves the ATM terminal number.
    // A transfer between R2 and cash already processed by the ATM importer is not a purchase.
    const normalize = s => String(s||'').trim().toUpperCase().replace(/\s+/g,' ');
    const bankRows = rows.filter(r=>r.accountLabel==='R2' && r.currency==='PLN' &&
      r.key?.startsWith('bank-n26|') && Number.isSafeInteger(r.amountCents) && r.amountCents>0);
    const matches=new Map(), claims=new Map();
    for(const n of notices){
      const [id,,day,kind,direction,account,cents,currency,,,,label,,status,receipt]=n;
      if(kind!=='GOTÓWKA' || direction!=='DBIT' || account!=='R2' || currency!=='PLN' ||
         !cashAlerts.some(a=>a[0]===id && r2Day(a[1])===r2Day(day) && a[2]===cents && a[3]===account) ||
         !/^[a-f0-9]{16}$/.test(id))continue;
      const links=movements.filter(m=>m[0]===id);
      if(links.length!==1 || links[0][2]!=='DBIT' || links[0][3]!==cents)continue;
      const bankId=links[0][4] || (status==='POTWIERDZONE W API' && /\|\d{4}-\d{2}-\d{2}\/\d+\/\d+$/.test(receipt) ? receipt : '');
      const terminal=normalize(label).match(/^WYPŁATA BLIK (\d{4,8} [A-Z0-9]{8,16})\b/)?.[1];
      const candidates=bankRows.filter(row=>{
        if(row.amountCents!==cents)return false;
        if(bankId)return row.key==='bank-n26|'+String(bankId).replace(/^bank-n26\|/,'');
        const name=normalize(row.description);
        return terminal && row.date===r2Day(day) && (name===terminal || name.startsWith(terminal+' '));
      });
      if(candidates.length!==1)continue;
      const key=candidates[0].key;
      claims.set(key,(claims.get(key)||0)+1);
      matches.set(key,{status:'SETTLED_CASH_WITHDRAWAL',target:'Alerty bankomatowe TEST',
        caption:'Wypłata z bankomatu · konto → gotówka',amountCents:cents});
    }
    for(const [key,count] of claims)if(count!==1)matches.delete(key);
    return matches;
  }
  function entrustedBankPairs(handoffs,movements){
    const gmail=id=>typeof id==='string' && /^[a-f0-9]{16}$/.test(id);
    const bank=id=>typeof id==='string' && /^bank-n26\|(?:[^|\s]+\|)?\d{4}-\d{2}-\d{2}\/\d+\/\d+$/.test(id);
    const canonical=id=>id && (String(id).startsWith('bank-n26|')?id:'bank-n26|'+id);
    function identity(mail,proof,day,dir,cents){
      const linked=movements.filter(m=>m[0]===mail);
      if(linked.length!==1)return;
      const [id,date,direction,amount,api]=linked[0],known=canonical(api);
      if(r2Day(date)!==day||direction!==dir||amount!==cents||!gmail(id)||
         (known&&!bank(known))||(proof&&(!bank(proof)||(known&&known!==proof))))return;
      const confirmed=proof||known;
      if(confirmed && movements.some(m=>m[0]!==id && canonical(m[4])===confirmed))return;
      return ['external-mail|'+mail,confirmed].filter(Boolean);
    }
    const claims=new Map(),pairs=[];
    for(const [index,row] of handoffs.entries()){
      const [receipt,receivedOn,account,description,received,paidOn,paid,balance,bankOut,atm,mailOut,bankIn]=row;
      // The same incoming payment or outgoing bank booking cannot settle two obligations.
      for(const id of [receipt,mailOut,bankOut,bankIn].filter(Boolean))claims.set(id,(claims.get(id)||0)+1);
      if(!mailOut || atm)continue;
      const start=r2Day(receivedOn),end=r2Day(paidOn),cents=Math.round(received*100);
      if(!gmail(receipt)||!gmail(mailOut)||receipt===mailOut||!bank(bankOut)||(bankIn&&!bank(bankIn))||
         !/\bR2\b/.test(account)||typeof description!=='string'||!description.trim()||
         !start||!end||end<start||balance!==0||typeof received!=='number'||received!==paid||
         !Number.isSafeInteger(cents)||cents<=0||Math.abs(received*100-cents)>0.000001)continue;
      const incoming=identity(receipt,bankIn,start,'CRDT',cents),outgoing=identity(mailOut,bankOut,end,'DBIT',cents);
      if(!incoming || !outgoing || incoming.some(id=>outgoing.includes(id)))continue;
      pairs.push({incoming,outgoing,start,end,cents,description,target:'Środki powierzone!G'+(index+2),
        ids:[receipt,mailOut,bankOut,bankIn].filter(Boolean)});
    }
    return pairs.filter(p=>p.ids.every(id=>claims.get(id)===1));
  }
  // A verified, user-classified receipt is outside family income even before
  // its onward payment. Never infer custody from the amount or merchant alone.
  function mergeOpenEntrustedReceipts(data,sources,commands){
    const {handoffs,movements,notices}=sources;
    const canonical=id=>String(id||'').replace(/^bank-n26\|/,'');
    const validBank=id=>/^[^|\s]+\|\d{4}-\d{2}-\d{2}\/\d+\/\d+$/.test(id);
    const income=data.income?.rows;
    if(!Array.isArray(income))return;
    for(const entry of handoffs){
      const [id,day,account,description,received,paidOn,paid,balance,bankOut,atm,mailOut,bankIn]=entry;
      const date=r2Day(day),cents=Math.round(received*100);
      if(!/^[a-f0-9]{16}$/.test(id)||handoffs.filter(h=>h[0]===id).length!==1||
         !date||! /\bR2\b/.test(account)||typeof description!=='string'||!description.trim()||
         !Number.isSafeInteger(cents)||cents<=0||Math.abs(received*100-cents)>0.000001||
         (paid!==0&&paid!==''&&paid!=null)||balance!==received||paidOn||bankOut||atm||mailOut)continue;
      const ms=movements.filter(m=>m[0]===id),ns=notices.filter(n=>n[0]===id),m=ms[0],n=ns[0];
      if(ms.length!==1||ns.length!==1||r2Day(m[1])!==date||m[2]!=='CRDT'||m[3]!==cents||
         r2Day(n[2])!==date||n[3]!=='RACHUNEK'||n[4]!=='CRDT'||n[5]!=='R2'||n[6]!==cents||n[7]!=='PLN'||
         !['OCZEKUJE NA POTWIERDZENIE API','POTWIERDZONE W API'].includes(n[13])||
         (n[15]&&n[15]!==id))continue;
      const proof=n[13]==='POTWIERDZONE W API'?canonical(n[14]):'';
      const bank=canonical(m[4])||proof;
      if((n[13]==='POTWIERDZONE W API'&&!proof)||(proof&&proof!==bank)||(bankIn&&canonical(bankIn)!==bank)||
         (bank&&(!validBank(bank)||movements.some(o=>o[0]!==id&&canonical(o[4])===bank)||
         notices.some(o=>o!==n&&o[13]==='POTWIERDZONE W API'&&canonical(o[14])===bank))))continue;
      const aliases=['external-mail|'+id,...(bank?[bank,'bank-n26|'+bank]:[])];
      const matches=income.filter(r=>aliases.includes(r.key));
      if(aliases.some(k=>incomeReceiptActive(commands.get(k)))||matches.some(r=>r.decision||r.incomeLedgerReceipt||
         r.tradeTransfer||r.internalTransfer||r.ownCardTransfer||r.settledRedemption||
         r.account!=='R2'||(r.currency||'PLN')!=='PLN'||r.amountCents!==cents||r.date!==date))continue;
      const chosen=matches.find(r=>r.key===aliases[0])||matches[0]||{merchant:n[11]||description};
      Object.assign(chosen,{key:aliases[0],account:'R2',currency:'PLN',date,amountCents:cents,
        incomeAliases:aliases,entrustedBank:true,entrustedOpen:true,entrustedDescription:description});
      for(let i=income.length-1;i>=0;i--)if(aliases.includes(income[i].key))income.splice(i,1);
      income.push(chosen);
    }
  }
  function mergeEntrustedBankRows(data,pairs){
    for(const {incoming,outgoing,start,end,cents,description,target} of pairs){
      // The native income queue preserves the raw API reference. The custody register stores its bank-n26 form.
      const matchesIncome=r=>incoming.includes(r.key) || incoming.includes('bank-n26|'+r.key);
      const income=data.income?.rows||[],credits=income.filter(matchesIncome);
      const debits=data.rows.filter(r=>outgoing.includes(r.key));
      if(credits.some(r=>r.account!=='R2'||r.amountCents!==cents||(r.currency||'PLN')!=='PLN'||
         (r.decision && r.decision.sheetName!=='Środki powierzone'))||
         debits.some(r=>r.accountLabel!=='R2'||r.amountCents!==cents||(r.currency||'PLN')!=='PLN'||
         r.decision||(r.postedEvidence && r.postedEvidence.status!=='SETTLED_ENTRUSTED_TRANSFER')))continue;
      data.income ||= {rows:[],categories:[]};
      const credit=credits.find(r=>r.key===incoming[0]) || credits[0] || {merchant:description};
      Object.assign(credit,{key:incoming[0],account:'R2',currency:'PLN',date:start,amountCents:cents,entrustedBank:true});
      data.income.rows=income.filter(r=>!matchesIncome(r)).concat(credit);
      const debit=debits.find(r=>r.key===outgoing[0]) || debits[0] || {description,sourceLabel:'Bank'};
      Object.assign(debit,{key:outgoing[0],accountLabel:'R2',currency:'PLN',date:end,amountCents:cents,
        bridgeArchived:false,bridgeBlocked:null,postedEvidence:{status:'SETTLED_ENTRUSTED_TRANSFER',target,
          amountCents:cents,caption:'Przekazanie środków powierzonych · poza budżetem'}});
      data.rows=data.rows.filter(r=>!outgoing.includes(r.key)).concat(debit);
    }
  }
  async function postedR2Payments(rows, sources, allRows=rows){
    const read=(name,range='A2:G')=>queueSheets(encodeURIComponent("'"+name+"'!"+range)+'?valueRenderOption=UNFORMATTED_VALUE').then(response=>response.values||[]);
    const bankRows=rows.filter(r=>r.key?.startsWith('bank-n26|'));
    const hasTransfers=bankRows.length || rows.some(r=>r.key?.startsWith('external-mail|'));
    const [ledger,links,external,handoffs,notices,cashAlerts]=await Promise.all([sources?.bookings || read('Automat konta R2 DEV'),read('Przelewy hipoteczne TEST'),
      sources?.movements || (hasTransfers?read('Ruchy zewnętrzne R2 TEST'):[]),
      sources?.handoffs || (hasTransfers?read('Środki powierzone','A2:L'):[]),
      sources?.notices || (bankRows.length?read('Rejestr wiadomości Erste TEST','A2:P').then(rows=>WalletEvidence.canonicalNotices(rows).rows):[]),
      sources?.cashAlerts || (bankRows.length?read('Alerty bankomatowe TEST','A2:D'):[])]);
    const posted=new Map();
    for(const [key,,,status,amount,target,source] of ledger){
      if(status==='SETTLED_ENTRUSTED_CASH' && source==='ENTRUSTED_CASH_V1' && key?.startsWith('bank-n26|') && typeof amount==='number' && amount>0 && target)
        posted.set(key,{status,target,caption:'Przekazanie środków powierzonych · poza budżetem',amountCents:Math.round(amount*100)});
      if(status==='POSTED_TEST_R2' && target && typeof amount==='number')
        posted.set(key,{status,target,amountCents:Math.round(amount*100)});
    }
    for(const [index,entry] of handoffs.entries()){
      const [receipt,,account,,received,day,delivered,balance,bankKey,withdrawal]=entry;
      if(!bankKey?.startsWith('bank-n26|') || !/^[a-f0-9]{16}$/.test(receipt) ||
        !/^[a-f0-9]{16}$/.test(withdrawal) || !/\bR2\b/.test(account) || !r2Day(day) ||
        typeof delivered!=='number' || delivered<=0 || received!==delivered || balance!==0 || posted.has(bankKey))continue;
      posted.set(bankKey,{status:'SETTLED_ENTRUSTED_CASH',target:'Środki powierzone!G'+(index+2),
        caption:'Przekazanie środków powierzonych · poza budżetem',amountCents:Math.round(delivered*100)});
    }
    for(const pair of entrustedBankPairs(handoffs,external)){
      for(const key of pair.outgoing)if(!posted.has(key))posted.set(key,{status:'SETTLED_ENTRUSTED_TRANSFER',
        target:pair.target,amountCents:pair.cents,caption:'Przekazanie środków powierzonych · poza budżetem'});
    }
    for(const [alert,,,cents,,status,bankKey] of links){
      const entry=posted.get('mortgage-mail|'+alert);
      if(status==='ZAKSIĘGOWANA' && bankKey && entry?.amountCents===cents && !posted.has(bankKey))posted.set(bankKey,entry);
    }
    for(const [alert,,direction,cents,bankId] of external){
      if(direction!=='DBIT' || !bankId)continue;
      const bankKey=bankId.startsWith('bank-n26|')?bankId:'bank-n26|'+bankId;
      const mailKey='external-mail|'+alert;
      const entry=posted.get(mailKey);
      if(entry?.amountCents===cents && !posted.has(bankKey))posted.set(bankKey,entry);
      const bankEntry=posted.get(bankKey);
      if(bankEntry?.status==='POSTED_TEST_R2' && bankEntry.amountCents===cents && !posted.has(mailKey))posted.set(mailKey,bankEntry);
    }
    // A weekend transfer can appear at the bank on Monday before the importer
    // publishes its ID mapping. Flag a possible repeat instead of sending a second write.
    const blikReference=label=>String(label||'').match(/\bref[.:\s]+(\d{6,})\b/i)?.[1];
    const xtbPurchase=label=>/\bXTB\s+S\.?\s*A\b/i.test(label);
    const unresolved=new Set(external.filter(r=>r[2]==='DBIT' && !r[4]).map(r=>'external-mail|'+r[0]));
    const possibleRepeats=new Set();
    for(const row of bankRows){
      const child=childTransferName(row.description);
      if(row.currency!=='PLN' || posted.has(row.key))continue;
      const bankRef=blikReference(row.description);
      const bankPurchase=xtbPurchase(row.description);
      if(!bankPurchase && !(child && row.amountCents===50000))continue;
      const candidate=ledger.some(([id,date,label,,amount])=>{
        if(!unresolved.has(id)||!posted.has(id)||Math.round(amount*100)!==row.amountCents)return false;
        const mailRef=blikReference(label);
        const samePurchase=bankPurchase && /\bBLIK\b/i.test(label) && xtbPurchase(label) && mailRef && (!bankRef || bankRef===mailRef);
        if(!samePurchase && !(child && row.amountCents===50000 && childTransferName(label)===child))return false;
        const next=new Date(date+'T12:00:00Z');
        if(!Number.isFinite(next.getTime()))return false;
        do{next.setUTCDate(next.getUTCDate()+1);}while([0,6].includes(next.getUTCDay()));
        return row.date>=date && row.date<=next.toISOString().slice(0,10);
      });
      if(candidate)possibleRepeats.add(row.key);
    }
    for(const [key,withdrawal] of matchCashWithdrawals(allRows,notices,external,cashAlerts)){
      if(!posted.has(key))posted.set(key,withdrawal);
    }
    const result=new Map();
    result.possibleRepeats=possibleRepeats;
    for(const row of rows){
      const entry=posted.get(row.key);
      if(row.currency==='PLN' && entry && entry.amountCents===row.amountCents)result.set(row.key,entry);
    }
    return result;
  }
  // A durable redemption receipt is authoritative; never recreate a posted bond payout as ordinary income.
  function applyRedemptionReceipts(rows, receipts, movements, notices) {
    const bankId = value => String(value || '').replace(/^bank-n26\|/, '');
    const identifiers = b => ['external-mail|' + b[1], bankId(b[7]), 'bank-n26|' + bankId(b[7])].filter(k => k && k !== 'bank-n26|');
    for (const row of rows) {
      const keys = [row.key, ...(row.incomeAliases || [])];
      const matches = receipts.filter(b => b[1] && keys.some(k => identifiers(b).includes(k)));
      if (!matches.length) continue;
      const b = matches[0], id = b[1], bank = bankId(b[7]), date = r2Day(b[2]), cents = b[6];
      const ms = movements.filter(m => m[0] === id || (bank && bankId(m[4]) === bank));
      const ns = notices.filter(n => n[0] === id || (bank && n[13] === 'POTWIERDZONE W API' && bankId(n[14]) === bank));
      const m = ms[0], n = ns[0];
      if (matches.length !== 1 || !/^BOND\|/.test(b[0]) || !/^[a-f0-9]{16}$/.test(id) ||
          !/\|\d{4}-\d{2}-\d{2}\/[^/]+\/[^/]+$/.test(bank) || b[8] !== 'ROZLICZONY' ||
          !String(b[9] || '').startsWith('Wykonanie ' + date.slice(0,4) + '!') || !date || b[3] !== date.slice(0,7) ||
          !Number.isSafeInteger(cents) || cents <= 0 || row.date !== date || row.amountCents !== cents ||
          row.account !== 'R2' || (row.currency || 'PLN') !== 'PLN' || row.incomeLinkPending ||
          ms.length !== 1 || m[0] !== id || r2Day(m[1]) !== date || m[2] !== 'CRDT' || m[3] !== cents || bankId(m[4]) !== bank ||
          ns.length !== 1 || n[0] !== id || r2Day(n[2]) !== date || n[3] !== 'RACHUNEK' || n[4] !== 'CRDT' ||
          n[5] !== 'R2' || n[6] !== cents || n[7] !== 'PLN' || n[13] !== 'POTWIERDZONE W API' ||
          bankId(n[14]) !== bank || n[15] !== id) {
        row.incomeLinkPending = true;
        continue;
      }
      row.settledRedemption = true;
    }
  }
  async function markSettledRedemptions(rows, movements, notices) {
    const candidates = rows.filter(row => !row.decision && row.account === 'R2' &&
      (row.currency || 'PLN') === 'PLN' && row.amountCents > 0 &&
      /BIURO MAKLERSKIE PKO/i.test(row.merchant || '') && /^\d{4}-\d{2}-\d{2}$/.test(row.date));
    if (!candidates.length) return;
    let receipts;
    try {
      const ledger = await queueSheets(encodeURIComponent("'Wykupy obligacji TEST'!A2:M")+'?valueRenderOption=UNFORMATTED_VALUE');
      receipts = ledger.values || [];
    } catch (error) {
      // Fail closed on a ledger read error rather than permitting duplicate assignment.
      for (const row of candidates) row.incomeLinkPending = true;
      return;
    }
    applyRedemptionReceipts(candidates, receipts, movements, notices);
    const legacy = candidates.filter(row => !row.settledRedemption && !row.incomeLinkPending);
    if (!legacy.length) return;
    const years = [...new Set(legacy.map(row => row.date.slice(0,4)))];
    const query = new URLSearchParams({fields:'sheets(properties(title),data(rowData(values(effectiveValue,note))))'});
    for (const year of years) query.append('ranges', "'Wykonanie " + year + "'!A37:N37");
    const ledger = await portfolioRequest('?' + query);
    for (const sheet of ledger.sheets || []) {
      const cells = sheet.data?.[0]?.rowData?.[0]?.values || [];
      if (cells[0]?.effectiveValue?.stringValue !== 'Wykup obligacji') continue;
      for (const row of legacy) {
        if (sheet.properties.title !== 'Wykonanie ' + row.date.slice(0,4)) continue;
        const cell = cells[Number(row.date.slice(5,7)) + 1];
        if (!(cell?.effectiveValue?.numberValue < 0) || !cell.note) continue;
        const mail = /^external-mail\|([a-f0-9]{16})$/.exec(row.key);
        const bank = /\|(\d{4}-\d{2}-\d{2}\/\d+\/\d+)$/.exec(row.key);
        const ids = cell.note.match(/[a-f0-9]{16}|\d{4}-\d{2}-\d{2}\/\d+\/\d+/gi) || [];
        if ((mail && ids.includes(mail[1])) || (bank && ids.includes(bank[1]))) row.settledRedemption = true;
      }
    }
  }
  const trLedgerRange = encodeURIComponent("'Trade Republic transfery TEST'!A2:K");
  const trLabelsRange = encodeURIComponent("'Oznaczenia Trade Republic TEST'!A:B");
  const readTradeLedger = () => queueSheets(trLedgerRange+'?valueRenderOption=UNFORMATTED_VALUE');
  function tradeLedgerEntries(values) {
    const entries = [];
    for (const [id,date,from,to,value,,mail,bank,status,original] of values || []) {
      const cancelled=/ANULOW|ODRZUC|COFNI/i.test(status||'');
      const phase=cancelled?'cancelled':/AUTORYZACJA/i.test(status||'')?'authorized':'settled';
      const sign=/^Trade Republic/i.test(String(from))?-1:1;
      const cents=cancelled?Math.round(Math.abs(Number(original))*100)*sign:Math.round(Number(value)*100);
      if (!id || !Number.isSafeInteger(cents) || !cents) continue;
      const destination = String(cents>0 ? to : from);
      const manualTrade=destination==='Trade Republic · Ewa';
      if (!manualTrade && !/^Trade Republic(?:\s*[-–·]\s*środki własne)?$/i.test(destination)) continue;
      const source = String(cents>0 ? from : to);
      const account = /\bR2\b/i.test(source) ? 'R2' : /\b(R1|9073)\b/i.test(source) ? 'R1' : '';
      if (!account) continue;
      const aliases = new Set([String(id)]);
      const gmail = mail || (String(id).startsWith('mail|') && id.slice(5));
      if (gmail) for (const prefix of ['mail|','external-mail|','alerty24-queue|']) aliases.add(prefix+gmail);
      for (const raw of [bank, String(id).startsWith('api|') && id.slice(4)]) {
        if (!raw) continue;
        const key = String(raw).replace(/^(api|bank-n26)\|/,'');
        for (const prefix of ['','api|','bank-n26|']) aliases.add(prefix+key);
      }
      const day = typeof date==='number' ? new Date((date-25569)*86400000).toISOString().slice(0,10) : String(date);
      if(manualTrade){
        if(!gmail||id!=='mail|'+gmail)continue;
        // A separate Ewa account can also receive a confirmed transfer from R2.
        if(account==='R2'){
          if(from!=='Erste R2'||to!=='Trade Republic · Ewa'||status!=='ZAKSIĘGOWANY W API'||cents<=0||
            Math.round(Number(original)*100)!==cents||!(/^[a-f0-9]{16}$/.test(gmail))||
            !/^[^|]+\|\d{4}-\d{2}-\d{2}\/[^/]+\/[^/]+$/.test(String(bank||'')))continue;
        }else if(account!=='R1')continue;
      }
      entries.push({id,aliases,account,date:day,cents,phase,manualTrade});
    }
    return entries;
  }
  function identifyTradeTransfer(row, entries, incoming=false) {
    if (row.decision || row.postedEvidence || (row.currency||'PLN')!=='PLN' || !(row.amountCents>0)) return;
    const account = row.accountLabel || row.account;
    const matches=entries.filter(e=>e.account===account && e.date===row.date &&
      e.cents===(incoming?-row.amountCents:row.amountCents) && e.aliases.has(row.key));
    return matches.length===1 ? matches[0] : undefined;
  }
  function applyCardPostings(rows,ledger){
    const postings=new Map();
    for(const entry of ledger){
      const [id,,,,,,source]=entry;
      if(source!=='ALERTY24_EMAIL' || !/^[a-f0-9]{16}$/.test(id))continue;
      postings.set(id,postings.has(id)?null:entry);
    }
    for(const row of rows){
      if(row.accountLabel!=='R1' || row.currency!=='PLN' || !row.key.startsWith('alerty24-queue|'))continue;
      const entry=postings.get(row.key.slice('alerty24-queue|'.length));
      if(!entry)continue;
      const [,day,,status,amount,target]=entry;
      if(!['POSTED_TEST','POSTED_TEST_NEW_ROW'].includes(status) || r2Day(day)!==row.date || typeof amount!=='number' ||
         amount>=0 || Math.round(-amount*100)!==row.amountCents || typeof target!=='string')continue;
      const sheets=target.split(' | ').map(address=>/^(T(?:[4-9]|1[0-5]) [^!]+)![A-Z]{1,3}[1-9]\d*$/.exec(address)?.[1]);
      if(sheets.some(sheet=>!sheet))continue;
      const prior=row.postedEvidence?.target===target?row.postedEvidence:{};
      row.postedEvidence={...prior,status,target,amountCents:row.amountCents,
        caption:prior.caption||[...new Set(sheets)].join(' / ')};
    }
  }
  const internalRanges=["'Oszczednosci transfery DEV'!A2:H","'Spłaty karty DEV'!A2:G",
    "'Historia spłat karty TEST'!A2:E","'Automat - wymiana DEV'!A1:C1"];
  let transferPublication;
  async function readTransferPublication(header){
    if(!header || header[0]!=='BUDGET_NOVEMBER_BRIDGE_V1'||!header[1]||!header[2])throw Error('Brak potwierdzenia rejestru przelewów.');
    const [schema,revision,signature]=header;
    if(transferPublication?.session===token && transferPublication.revision===revision && transferPublication.signature===signature)return transferPublication;
    return shareRead('internal-transfer-source|'+token+'|'+revision+'|'+signature,async()=>{
      const result=await queueSheets(encodeURIComponent("'Automat - wymiana DEV'!D1:D")+'?valueRenderOption=UNFORMATTED_VALUE');
      const chunks=(result.values||[]).map(row=>row[0]);
      let json=chunks[0]||'';
      if(json.startsWith('GZ1|')){
        const parts=/^GZ1\|(\d+)\|([a-zA-Z0-9+/=]+)$/.exec(json),count=Number(parts?.[1]);
        if(!Number.isSafeInteger(count)||count<1||count>chunks.length)throw Error('Niepełny rejestr przelewów.');
        const tail=chunks.slice(1,count);
        if(tail.some(chunk=>typeof chunk!=='string'||!chunk.startsWith('C|')))throw Error('Niepełny rejestr przelewów.');
        const bytes=Uint8Array.from(atob(parts[2]+tail.map(chunk=>chunk.slice(2)).join('')),c=>c.charCodeAt(0));
        json=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
      }
      const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(json));
      const digest=btoa(String.fromCharCode(...new Uint8Array(hash))).replace(/\+/g,'-').replace(/\//g,'_');
      if(digest!==signature)throw Error('Rejestr przelewów zmienił się podczas odczytu. Odśwież listę.');
      const packet=JSON.parse(json);
      if(packet.schema!==schema||packet.revision!==revision||!Array.isArray(packet.technical))
        throw Error('Niespójny rejestr przelewów.');
      transferPublication={session:token,revision,signature,technical:packet.technical,confirmations:packet.apiConfirmations||[],
        purchases:packet.purchases||[],ownAccounts:packet.ownAccounts||[],ownAccountReviews:packet.ownAccountReviews||[],ownAccountRevision:packet.ownAccountRevision||''};
      return transferPublication;
    });
  }
  async function readTransferRanges(ranges){
    const query=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE'});
    for(const range of ranges)query.append('ranges',range);
    try{
      const response=await portfolioRequest('/values:batchGet?'+query);
      if(response.valueRanges?.length===ranges.length)return response.valueRanges;
    }catch(error){
      // A missing register can justify individual reads. Network, login and
      // quota failures cannot; avoid multiplying those failures.
      if(![400,404].includes(error?.status))throw error;
    }
    return Promise.all(ranges.map(range=>queueSheets(encodeURIComponent(range)+'?valueRenderOption=UNFORMATTED_VALUE').catch(()=>null)));
  }
  async function verifiedInternalLegs(ranges,notices,trade,bridge,cashAlerts=[],movements=[]){
    const [savings,repayments,history,header]=ranges.map(range=>range?.values||[]);
    let publication,partial=ranges.some(range=>!range);
    try{publication=await readTransferPublication(header?.[0]);}
    catch{
      try{
        const fresh=await queueSheets(encodeURIComponent(internalRanges[3])+'?valueRenderOption=UNFORMATTED_VALUE');
        publication=await readTransferPublication(fresh.values?.[0]);
      }catch{
        partial=true;
        publication=transferPublication?.session===token?transferPublication:bridge;
      }
    }
    if(publication?.ownAccountReviews?.some(review=>review.scope!=='BALANCE_MODEL'))partial=true;
    const ordinary=new Set();
    // Only explicitly matched card purchases can bypass an unavailable bank packet.
    // Dedicated card and funding registers still have to be readable for this exception.
    if(ranges.slice(0,3).every(Boolean)&&ranges.slice(4).every(Boolean))for(const purchase of publication?.purchases||[]){
      if(purchase.source==='ALERTY24_EMAIL' && purchase.direction==='DBIT' &&
        purchase.reconciliationStatus==='POTWIERDZONE_API' && purchase.apiMatchedKey &&
        !/Trade Republic|Revolut/i.test(purchase.counterpartyName||'')){
        ordinary.add('alerty24-queue|'+purchase.gmailMessageId);
        ordinary.add('bank-n26|'+String(purchase.apiMatchedKey).replace(/^bank-n26\|/,''));
      }
    }
    const legs=BudgetTransfers.compile({...publication,savings,repayments,history,notices,trade,cashAlerts,movements,knownAccounts:Object.values(walletTransferAccounts)});
    return {legs,partial,ordinary,purchases:partial ? [] : publication?.purchases||[],
      ownAccounts:publication?.ownAccounts||[],ownAccountRevision:publication?.ownAccountRevision||''};
  }
  async function readInternalLegs(){
    const ranges=await readTransferRanges([...internalRanges,"'Rejestr wiadomości Erste TEST'!A2:P","'Trade Republic transfery TEST'!A2:K","'Alerty bankomatowe TEST'!A2:D","'Ruchy zewnętrzne R2 TEST'!A2:E"]);
    const verified=WalletEvidence.canonicalNotices(ranges[4]?.values||[]);
    const result=await verifiedInternalLegs(ranges,verified.rows,tradeLedgerEntries(ranges[5]?.values),undefined,ranges[6]?.values||[],ranges[7]?.values||[]);
    return {...result,conflictedKeys:verified.aliases};
  }
  function transferWritePaused(state,key){
    return state.transferEvidence?.partial && !state.transferEvidence.ordinary.has(key);
  }
  async function stopReservedAssignment(key,side){
    if(typeof key!=='string'||!(/^(?:alerty24-queue|external-mail|bank-n26)\|/.test(key)||/\|\d{4}-\d{2}-\d{2}\/\d+\/\d+$/.test(key)))return;
    // Independent read-only guards. Never dispatch if either check is unavailable.
    const [own,internal]=await Promise.allSettled([ownTransferReserved(key,side),Promise.resolve().then(()=>readInternalLegs())]);
    if(own.status==='rejected')throw own.reason;
    if(own.value)return ownTransferCaption;
    if(internal.status==='rejected')throw internal.reason;
    const direction=side==='outgoing'?'DBIT':'CRDT';
    const evidence=internal.value;
    if(evidence.conflictedKeys?.has(key))throw Error('Sprzeczne kopie alertu. Zapis czeka na uzgodnienie operacji.');
    const leg=evidence.legs.find(leg=>leg.direction===direction&&leg.ids.has(key));
    if(leg)return leg.caption;
    if(transferWritePaused({transferEvidence:evidence},key))throw Error('Trwa sprawdzanie rejestru przelewów. Odśwież listę przed zapisem.');
  }
  const ownTransferCaption = 'Transfer własny · R1 → Revolut PLN → R2';
  async function verifiedOwnCardTransfers(ledger, controls, movements) {
    const gmail = id => typeof id === 'string' && /^[a-f0-9]{16}$/.test(id);
    const raw = id => String(id || '').replace(/^bank-n26\|/, '');
    const bank = id => /^[^|\s]+\|\d{4}-\d{2}-\d{2}\/\d+\/\d+$/.test(id);
    const pairs = [];
    for (const [id, day, label, status, amount, target, source, incomeId, proof] of ledger) {
      if (status !== 'SETTLED_OWN_TRANSFER' || source !== 'R1_REVOLUT_TRANSFER_V1' || target !== 'Revolut PLN → R2' ||
          !gmail(id) || !gmail(incomeId) || id === incomeId || !/\bRevolut\b/i.test(label) ||
          typeof amount !== 'number' || amount >= 0 || !r2Day(day)) continue;
      const date = r2Day(day), cents = Math.round(-amount * 100);
      if (!Number.isSafeInteger(cents) || cents <= 0 || Math.abs(-amount * 100 - cents) > 1e-6 ||
          ledger.filter(r => r[0] === id || r[7] === incomeId).length !== 1) continue;
      const cards = controls.filter(r => r[0] === id), credits = movements.filter(r => r[0] === incomeId);
      if (cards.length !== 1 || credits.length !== 1) continue;
      const row = cards[0], movement = credits[0], bankIn = raw(movement[4]), bankOut = raw(row[8]);
      if (r2Day(row[2]) !== date || row[3] !== cents || row[4] !== 'R1' ||
          r2Day(movement[1]) !== date || movement[2] !== 'CRDT' || movement[3] !== cents ||
          !bank(bankIn) || !movement[5] || !movement[6] || (proof && raw(proof) !== bankIn) ||
          movements.some(r => r !== movement && raw(r[4]) === bankIn) ||
          (bankOut && (!bank(bankOut) || bankOut === bankIn || controls.some(r => r !== row && raw(r[8]) === bankOut)))) continue;
      const [mailMarker, bankMarker] = await Promise.all([incomePaymentMarker('external-mail|' + incomeId), incomePaymentMarker(bankIn)]);
      if (movement[5] !== mailMarker || movement[6] !== bankMarker) continue;
      pairs.push({date, cents, label, incoming:['external-mail|' + incomeId, bankIn, 'bank-n26|' + bankIn],
        outgoing:['alerty24-queue|' + id, ...(bankOut ? ['bank-n26|' + bankOut] : [])]});
    }
    return pairs;
  }
  async function readOwnCardTransfers(ledger, movements, controlsFromBatch) {
    if (!ledger.some(row => row[6] === 'R1_REVOLUT_TRANSFER_V1')) return [];
    const read = range => queueSheets(encodeURIComponent(range) + '?valueRenderOption=UNFORMATTED_VALUE')
      .then(result => result.values || []);
    const [controls, incoming] = await Promise.all([controlsFromBatch ?? read("'Kontrola alertów karty TEST'!A2:I"),
      movements || read("'Ruchy zewnętrzne R2 TEST'!A2:G")]);
    return verifiedOwnCardTransfers(ledger, controls, incoming);
  }
  // A stale editor may still offer a category after an owner has linked the transfer.
  // Check the durable receipt by identity before dispatching an assignment.
  async function ownTransferReserved(key, side) {
    if(typeof key!=='string' || !key.includes('|'))return false;
    const result=await queueSheets(encodeURIComponent("'Automat karty DEV'!A9:I")+'?valueRenderOption=UNFORMATTED_VALUE');
    const receipts=(result.values||[]).filter(r=>r[3]==='SETTLED_OWN_TRANSFER' &&
      r[5]==='Revolut PLN → R2' && r[6]==='R1_REVOLUT_TRANSFER_V1');
    if(!receipts.length)return false;
    const raw=key.replace(/^bank-n26\|/,'');
    if(receipts.some(r=>(side!=='incoming' && key==='alerty24-queue|'+r[0]) ||
      (side!=='outgoing' && (key==='external-mail|'+r[7] || (r[8] && raw===String(r[8]).replace(/^bank-n26\|/,''))))))return true;
    // A later card statement carries an additional bank key. Older receipts may
    // also rely on the confirmed bank reference stored on the incoming movement.
    if(!/\|\d{4}-\d{2}-\d{2}\/\d+\/\d+$/.test(raw))return false;
    const pairs=await readOwnCardTransfers(result.values);
    return pairs.some(p=>(side!=='outgoing' && p.incoming.includes(key)) ||
      (side!=='incoming' && p.outgoing.includes(key)));
  }
  function projectOwnCardTransfers(data, pairs) {
    for (const {date, cents, label, incoming, outgoing} of pairs) {
      const debits = data.rows.filter(row => outgoing.includes(row.key));
      const credits = (data.income?.rows || []).filter(row => incoming.includes(row.key));
      if (debits.some(r => r.accountLabel !== 'R1' || r.currency !== 'PLN' || r.amountCents !== cents || r.date !== date || r.decision ||
          (r.postedEvidence && r.postedEvidence.status !== 'SETTLED_OWN_TRANSFER')) ||
          credits.some(r => r.account !== 'R2' || (r.currency || 'PLN') !== 'PLN' || r.amountCents !== cents || r.date !== date ||
          r.decision || r.tradeTransfer || r.entrustedBank || r.settledRedemption)) continue;
      const debit = debits.find(row => row.key === outgoing[0]) || debits[0] || {description:label, sourceLabel:'Karta'};
      Object.assign(debit, {key:outgoing[0], date, amountCents:cents, accountLabel:'R1', currency:'PLN', bridgeArchived:false,
        bridgeBlocked:'SETTLED_OWN_TRANSFER', postedEvidence:{status:'SETTLED_OWN_TRANSFER', target:'Revolut PLN → R2', caption:ownTransferCaption, amountCents:cents}});
      data.rows = data.rows.filter(row => !outgoing.includes(row.key)).concat(debit);
      if (data.income) {
        const credit = credits.find(row => row.key === incoming[0]) || credits[0] || {merchant:'Przelew z Revolut PLN'};
        Object.assign(credit, {key:incoming[0], date, amountCents:cents, account:'R2', currency:'PLN', ownCardTransfer:true});
        data.income.rows = data.income.rows.filter(row => !incoming.includes(row.key)).concat(credit);
      }
    }
  }
  async function reconcileExpenseRows(rows, transfers, sources){
    if(rows.some(row=>row.accountLabel==='R1')){
      const ledger=sources?.cardBookings ?? await queueSheets(encodeURIComponent("'Automat karty DEV'!A9:I")+'?valueRenderOption=UNFORMATTED_VALUE')
        .then(result=>result.values||[]).catch(()=>[]);
      applyCardPostings(rows,ledger);
      if (!sources) {
        const data = {rows};
        projectOwnCardTransfers(data, await readOwnCardTransfers(ledger));
        if (rows !== data.rows) rows.splice(0, rows.length, ...data.rows);
      }
    }
    if(!sources){
      const data={rows};
      BudgetTransfers.project(data,(await readInternalLegs()).legs,false);
      if(data.rows!==rows)rows.splice(0,rows.length,...data.rows);
    }
    if (!transfers) transfers=tradeLedgerEntries((await readTradeLedger()).values);
    for (const row of rows) {
      const tr = identifyTradeTransfer(row,transfers);
      if(tr)row.bridgeBlocked='TRADE_REPUBLIC_TRANSFER';
      else if(!row.postedEvidence && !row.decision && row.accountLabel==='R1' && /^Trade Republic Berlin$/i.test(String(row.description||'').trim()))
        row.transferReview='Możliwe zasilenie własnego rachunku. Sprawdź potwierdzenie przed przypisaniem.';
    }
    const unchecked=rows.filter(row=>row.accountLabel==='R2' && row.bridgeBlocked!=='TRADE_REPUBLIC_TRANSFER' && !row.postedEvidence && !row.targetNeedsReview);
    if(unchecked.length){
      const evidence=await postedR2Payments(unchecked,sources,rows);
      for(const row of unchecked){
        if(evidence.has(row.key))row.postedEvidence=evidence.get(row.key);
        else if(evidence.possibleRepeats.has(row.key))row.bridgeBlocked='XTB_PENDING_MATCH';
      }
    }
  }
  const creditTab = 'Zwroty na kartę TEST';
  const creditPending = 'DO PRZYPISANIA';
  function cardCredits(values) {
    const rows = [], seen = new Set();
    for (const [index, cells] of (values || []).entries()) {
      const [id,date,account,net,merchant,bank,stage,,choice,original] = cells;
      if (!id) continue;
      if (!/^[a-f0-9]{16}$/.test(id) || seen.has(id) || account !== 'R1' ||
          !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isSafeInteger(net) || net < 0 ||
          !Number.isSafeInteger(original) || original <= 0 || !merchant || !choice ||
          !['AUTORYZACJA','ZAKSIĘGOWANY','ANULOWANY'].includes(stage) ||
          (stage === 'ANULOWANY') !== (net === 0)) throw Error('Niespójny rejestr zwrotów na kartę.');
      seen.add(id);
      rows.push({id, key:'gmail-alerty24|'+id, date, account, merchant, bank, stage, choice,
        amountCents:net, original, ledgerRow:index+2, cardCredit:true,
        decision:choice === creditPending && net > 0 ? null : {description:choice}});
    }
    return rows;
  }
  const readCardCredits = async () => cardCredits((await queueSheets(
    encodeURIComponent("'"+creditTab+"'!A2:J")+'?valueRenderOption=UNFORMATTED_VALUE')).values);

  function mergeCardCredits(incomes, credits) {
    const refs = new Set(credits.flatMap(c => [c.key, 'alerty24-queue|'+c.id, c.bank, c.bank && 'bank-n26|'+c.bank].filter(Boolean)));
    return [...credits, ...incomes.filter(r => r.account !== 'R1' || !refs.has(r.key))];
  }
  const creditQuote = name => "'" + name.replace(/'/g,"''") + "'";
  const cellRange = (sheetId,row,col) => ({sheetId,startRowIndex:row-1,endRowIndex:row,startColumnIndex:col,endColumnIndex:col+1});
  async function creditCells(ranges) {
    const p = new URLSearchParams({fields:'sheets(properties(sheetId,title),data(startRow,startColumn,rowData(values(userEnteredValue,effectiveValue,formattedValue))))'});
    for (const r of ranges) p.append('ranges',r);
    return (await portfolioRequest('?'+p)).sheets;
  }
  async function creditReplace(range,find,replacement) {
    const res = await portfolioRequest(':batchUpdate',{method:'POST',body:JSON.stringify({requests:[
      {findReplace:{range,find,replacement,matchCase:true,includeFormulas:true,matchEntireCell:true}}
    ]})});
    return res.replies?.[0]?.findReplace?.occurrencesChanged === 1;
  }
  function sameIkzePosting(row,request,targets) {
    const target=targets.find(t=>t.key===request?.targetManualKey);
    return !!target && row.postedEvidence?.target===ikzeAddress(target) &&
      row.postedEvidence.amountCents===request.amountCents && row.date===request.date;
  }
  async function ikzeTargetState(target,date) {
    const address=ikzeAddress(target), month=Number(date.slice(5,7)), tab=creditQuote(target.sheet)+'!';
    if (!address || !BudgetPicker.ikzeLabel(target) || target.month!==date.slice(0,7))
      throw Error('Sprawdź pozycję IKZE i miesiąc wpłaty.');
    const [,gid,row]=target.key.split('|'), column=String.fromCharCode(65+month);
    const ledger='Automat konta R2 DEV';
    const sheets=await creditCells([tab+column+'3',tab+'A'+row,tab+column+row,creditQuote(ledger)+'!A1:G1']);
    const sheet=sheets.find(s=>s.properties.title===target.sheet), book=sheets.find(s=>s.properties.title===ledger);
    const cell=(r,c)=>sheet?.data.find(d=>(d.startRow||0)===r-1 && (d.startColumn||0)===c)?.rowData?.[0]?.values?.[0];
    const headers=book?.data[0]?.rowData?.[0]?.values?.map(v=>v.effectiveValue?.stringValue);
    if(sheet?.properties.sheetId!==Number(gid) || r2Day(cell(3,month)?.effectiveValue?.numberValue).slice(0,7)!==target.month ||
       cell(Number(row),0)?.effectiveValue?.stringValue?.trim()!==target.label.trim() ||
       headers?.join('|')!=='Id transakcji|Data|Opis|Status|Kwota PLN|Komórki|Źródło')
      throw Error('Pozycja oszczędności lub rejestr R2 uległy zmianie. Odśwież dane.');
    const value=cell(Number(row),month), source='ACCOUNT_EMAIL_IKZE_'+target.month.replace('-','_');
    const l=creditQuote(ledger)+'!';
    const term='SUMIFS('+l+'E:E;'+l+'G:G;"'+source+'";'+l+'F:F;"'+address+'";'+l+'D:D;"POSTED_TEST_R2")';
    return {range:cellRange(Number(gid),Number(row),month),bookId:book.properties.sheetId,
      address,source,term,value,formula:value?.userEnteredValue?.formulaValue||'',
      seed:'IKZE_MONTH_'+gid+'_'+row+'_'+target.month.replace('-','_')};
  }
  function rangeLock(name,range) { return {addNamedRange:{namedRange:{name,range}}}; }
  async function ikzeBatch(requests) {
    return portfolioRequest(':batchUpdate',{method:'POST',body:JSON.stringify({requests})});
  }
  async function prepareIkzeMonth(target,date) {
    let state=await ikzeTargetState(target,date);
    for(let i=0;i<3 && !state.formula.includes(state.term);i++){
      const {value,formula,term,range,seed}=state;
      const number=value?.userEnteredValue?.numberValue;
      if(value?.userEnteredValue && !formula && !Number.isFinite(number))
        throw Error('Sprawdź zawartość miesięcznej pozycji IKZE.');
      const base=formula?formula.slice(1):String(number||0).replace('.',',');
      const next='=('+base+')+'+term;
      if(!value?.userEnteredValue){
        // Only one client may initialise this empty position for the month.
        try { await ikzeBatch([rangeLock(seed,range),{updateCells:{range,fields:'userEnteredValue',
          rows:[{values:[{userEnteredValue:{formulaValue:next}}]}]}}]); }
        catch(error){if(error.status!==400)throw error;}
      }else{
        const candidates=formula?[formula]:[...new Set([value.formattedValue,String(number),base])];
        for(const old of candidates) if(old && await creditReplace(range,old,next))break;
      }
      state=await ikzeTargetState(target,date);
    }
    if(!state.formula.includes(state.term) || !Number.isFinite(state.value?.effectiveValue?.numberValue))
      throw Error('Pozycja IKZE wymaga sprawdzenia. Odśwież dane przed przypisaniem.');
    return state;
  }
  const splitLedger='Podziały wydatków R2';
  const splitBook='Automat konta R2 DEV';
  function r2SplitTargets(req,row,data,single=false){
    if(row.accountLabel!=='R2'||row.currency!=='PLN'||!Number.isSafeInteger(row.amountCents)||
       !Array.isArray(data.existingRows)||!Array.isArray(data.expenseSheets)||!Array.isArray(req.parts)||req.parts.length<(single?1:2)||req.parts.length>20)
      throw Error('Sprawdź rachunek, walutę i liczbę części.');
    const month=row.date.slice(0,7);
    let sum=0;
    const targets=req.parts.map(p=>{
      const target=data.existingRows.find(t=>t.key===p.targetManualKey);
      if(p.mode!=='EXISTING_ROW'||!target||p.sheetName!==target.sheet||!data.expenseSheets.includes(target.sheet)||
         target.month!==month||!ikzeAddress(target)||!Number.isSafeInteger(p.amountCents)||p.amountCents<=0)
        throw Error('Wybierz istniejącą pozycję z miesiąca przelewu dla każdej części.');
      sum+=p.amountCents;
      return {...target,cents:p.amountCents};
    });
    if(sum!==row.amountCents)throw Error('Suma części musi odpowiadać kwocie przelewu.');
    return targets;
  }
  function r2SplitIdentity(key,movements,date,cents){
    const mailKey=id=>'external-mail|'+id;
    const bankKey=id=>id && 'bank-n26|'+String(id).replace(/^bank-n26\|/,'');
    const matches=movements.filter(m=>key===mailKey(m[0])||key===bankKey(m[4]));
    if(matches.length>1)throw Error('Kilka alertów wskazuje ten przelew. Sprawdź uzgodnienie.');
    const m=matches[0];
    if(m && (m[2]!=='DBIT'||r2Day(m[1])!==date||m[3]!==cents||!/^[a-f0-9]{16}$/.test(m[0])))
      throw Error('Dane alertu różnią się od danych przelewu.');
    if(!m && !key.startsWith('bank-n26|'))throw Error('Brak potwierdzenia przelewu w rejestrze R2.');
    if(m && movements.some(other=>other!==m && (other[0]===m[0] || (m[4] && bankKey(other[4])===bankKey(m[4])))))
      throw Error('Kilka alertów wskazuje ten przelew. Sprawdź uzgodnienie.');
    return {bank:bankKey(m?.[4])||(key.startsWith('bank-n26|')?key:null),mail:m?.[0],
      aliases:[...new Set([key,bankKey(m?.[4]),m&&mailKey(m[0])].filter(Boolean))]};
  }
  async function splitPosition(target){
    const [,id,index]=target.key.split('|'), row=Number(index), month=Number(target.month.slice(5));
    const col=String.fromCharCode(65+month), tab=creditQuote(target.sheet)+'!';
    const [s]=await creditCells([tab+col+'3',tab+'A'+row,tab+col+row]);
    const cell=(r,c)=>s.data.find(g=>(g.startRow||0)===r-1&&(g.startColumn||0)===c)?.rowData?.[0]?.values?.[0];
    if(s?.properties.sheetId!==Number(id)||r2Day(cell(3,month)?.effectiveValue?.numberValue).slice(0,7)!==target.month||
       cell(row,0)?.effectiveValue?.stringValue?.trim()!==target.label.trim())throw Error('Pozycja wydatku zmieniła się. Wybierz ją ponownie.');
    const value=cell(row,month), term='SUMIF('+creditQuote(splitLedger)+'!D$2:D;"'+target.key+'";'+creditQuote(splitLedger)+'!E$2:E)';
    return {value,formula:value?.userEnteredValue?.formulaValue||'',range:cellRange(Number(id),row,month),term,
      seed:'R2_SPLIT_CELL_'+id+'_'+row+'_'+target.month.replace('-','_')};
  }
  // Prepare an inert link before committing any money. Subsequent posts share the link.
  async function prepareSplitPosition(target){
    for(let i=0;i<4;i++){
      const {value,formula,range,term,seed}=await splitPosition(target);
      if(formula.includes(term) && Number.isFinite(value?.effectiveValue?.numberValue))return;
      if(formula.includes(term))break;
      if(!value?.userEnteredValue){
        try{await ikzeBatch([rangeLock(seed,range),{updateCells:{range,fields:'userEnteredValue',
          rows:[{values:[{userEnteredValue:{formulaValue:'='+term}}]}]}}]);}
        catch(error){if(error.status!==400)throw error;}
      }else{
        const n=value.userEnteredValue.numberValue;
        if(!Number.isFinite(value.effectiveValue?.numberValue)||(!formula&&!Number.isFinite(n)))break;
        const base=formula?formula.slice(1):String(n).replace('.',',');
        const olds=formula?[formula]:[...new Set([value.formattedValue,String(n),base])];
        for(const old of olds)if(old && await creditReplace(range,old,'=('+base+')+'+term))break;
      }
    }
    throw Error('Pozycja wydatku zmieniła się podczas zapisu. Sprawdź podział.');
  }
  function splitReceipt(rows,identity,row){
    const matches=rows.filter(b=>identity.aliases.includes(b[0]));
    if(!matches.length)return false;
    const b=matches[0];
    if(matches.length!==1||b[3]!=='POSTED_TEST_R2'||b[6]!=='R2_SPLIT_V1'||
       r2Day(b[1])!==row.date||Math.round(b[4]*100)!==row.amountCents||!b[5])
      throw Error('Przelew ma już inne przypisanie. Sprawdź historię.');
    return b[0];
  }
  // The importer can publish the authenticated classification before its derived
  // movement row. Preserve the same receipt and bank aliases throughout that interval.
  // Retries can leave the very same source row twice. Conflicting rows for one ID
  // must still reach the link checks and block assignment.
  function uniqueR2Movements(rows) {
    const signatures=new Set();
    return rows.filter(row=>{
      if(!/^[a-f0-9]{16}$/.test(row[0]))return true;
      const signature=JSON.stringify(Array.from({length:7},(_,i)=>row[i]??''));
      if(signatures.has(signature))return false;
      signatures.add(signature);
      return true;
    });
  }
  function classifiedMailDebits(movements,notices,decisions){
    const result=movements.map(row=>row.slice());
    const bankOwners=new Map();
    for(const n of notices)if(n[13]==='POTWIERDZONE W API' && n[14])
      bankOwners.set(n[14],(bankOwners.get(n[14])||0)+1);
    for(const n of notices){
      const [id,,,type,dir,account,cents,currency]=n, date=r2Day(n[2]);
      if(type!=='RACHUNEK'||dir!=='DBIT'||account!=='R2'||currency!=='PLN'||!date||
         !/^[a-f0-9]{16}$/.test(id)||!Number.isSafeInteger(cents)||cents<=0||
         result.some(m=>m[0]===id)||notices.filter(row=>row[0]===id).length!==1)continue;
      if(!['OCZEKUJE NA POTWIERDZENIE API','POTWIERDZONE W API','ŚLAD W REJESTRZE'].includes(n[13]) ||
         (n[15] && n[15]!==id))continue;
      const matches=decisions.filter(row=>row[0]===id);
      if(matches.length){
        if(matches.length!==1)continue;
        const d=matches[0];
        if(r2Day(d[1])!==date || d[2]!==dir || d[3]!==cents || d[4]!==account ||
           d[5]!==currency || d[6]!=='EXTERNAL')continue;
      }else if(n[15]!==id)continue;
      const bank=n[13]==='POTWIERDZONE W API'?n[14]:'';
      if(n[13]==='POTWIERDZONE W API' && (!bank || bankOwners.get(bank)!==1 || result.some(m=>m[4]===bank)))continue;
      result.push([id,date,dir,cents,bank||'']);
    }
    return result;
  }
  // The signed bank packet can be newer than the iPhone queue. A card-control
  // amount alone cannot distinguish a shop purchase from a transfer or refund.
  function mergeCurrentCardPurchases(data,sources,purchases,controls,credits,transfers,commands){
    if(!Array.isArray(controls)||!Array.isArray(credits))return;
    const months=operationMonths(data);
    const bankKey=id=>id&&'bank-n26|'+String(id).replace(/^bank-n26\|/,'');
    const candidates=purchases.filter(p=>p.source==='ALERTY24_EMAIL' && p.accountLabel==='R1' &&
      p.originGroup==='cardCandidates' && p.direction==='DBIT' && p.currency==='PLN' &&
      /^[a-f0-9]{16}$/.test(p.gmailMessageId) && p.key==='alerty24-queue|'+p.gmailMessageId &&
      p.originKey==='gmail-alerty24|'+p.gmailMessageId);
    for(const p of candidates){
      const id=p.gmailMessageId,key=p.key,date=p.transactionDate,cents=p.amountCents;
      if(!r2Day(date)||!months.has(date.slice(0,7))||!Number.isSafeInteger(cents)||cents<=0||
         !['POTWIERDZONE_API','AUTORYZACJA_OCZEKUJACA'].includes(p.reconciliationStatus)||
         !p.counterpartyName?.trim() || /Trade Republic|Revolut|(?:^|\W)(ATM|BANKOMAT)(?:$|\W)/i.test(p.counterpartyName)||
         candidates.filter(x=>x.gmailMessageId===id).length!==1 ||
         transfers.some(t=>t.aliases.has(key)) || credits.some(c=>c.id===id) ||
         sources.cashAlerts.some(r=>r[0]===id))continue;
      const notices=sources.notices.filter(n=>n[0]===id), ctrls=controls.filter(c=>c[0]===id);
      if(notices.length!==1||ctrls.length!==1)continue;
      const n=notices[0],c=ctrls[0];
      if(n[3]!=='KARTA'||(n[4] && n[4]!=='DBIT')||(n[5] && n[5]!=='R1')||
         r2Day(n[2])!==date||n[6]!==cents||n[7]!=='PLN'||r2Day(c[2])!==date||
         c[3]!==cents||c[4]!=='R1'||c[5]!=='DO PRZYPISANIA')continue;
      const bank=bankKey(p.apiMatchedKey||c[8]);
      if(p.apiMatchedKey && c[8] && bankKey(c[8])!==bankKey(p.apiMatchedKey))continue;
      if(bank && (controls.some(other=>other[0]!==id && bankKey(other[8])===bank) ||
         candidates.some(other=>other.gmailMessageId!==id && bankKey(other.apiMatchedKey)===bank)))continue;
      const aliases=new Set([key,p.originKey,bank].filter(Boolean));
      if((sources.cardBookings||[]).some(b=>bank && [bank, p.apiMatchedKey,c[8]].filter(Boolean).includes(b[0])))continue;
      const rows=data.rows.filter(r=>aliases.has(r.key));
      if(rows.some(r=>r.accountLabel!=='R1'||r.amountCents!==cents||r.currency!=='PLN'))continue;
      const settled=rows.filter(r=>r.decision||r.postedEvidence||r.bridgeArchived||r.bridgeBlocked||r.targetNeedsReview);
      if(settled.length>1)continue;
      const row=settled[0] || rows.find(r=>r.key===key) || rows[0] ||
        {key,date,currency:'PLN',accountLabel:'R1',amountCents:cents,description:p.counterpartyName,sourceLabel:'Alerty24',freshCardPurchase:true};
      if(rows.includes(row) && bank && row.key===bank && !settled.length)row.key=key;
      for(const alias of aliases)if(commands.has(alias)&&!/^Błąd/i.test(commands.get(alias).result||''))commands.set(row.key,commands.get(alias));
      data.rows=data.rows.filter(r=>r===row||!aliases.has(r.key));
      if(!data.rows.includes(row))data.rows.push(row);
    }
  }
  function includeExternalDebitExceptions(data,sources,notices,commands){
    const months=operationMonths(data);
    const known=new Set(data.rows.map(row=>row.key));
    for(const entry of data.bridge?.exceptions||[]){
      if(entry.source!=='API'||entry.reason!=='TECHNICZNA_OPERACJA_DO_SPRAWDZENIA'||entry.account!=='R2'||
         entry.direction!=='DBIT'||entry.currency!=='PLN'||!entry.key||!entry.merchant||
         !months.has(entry.date?.slice(0,7))||!Number.isSafeInteger(entry.amountCents)||entry.amountCents<=0)continue;
      const key='bank-n26|'+entry.key;
      let id;
      try{id=r2SplitIdentity(key,sources.movements,entry.date,entry.amountCents);}catch{continue;}
      if(!id.mail||id.aliases.some(alias=>known.has(alias)||(commands.has(alias)&&!/^Błąd/.test(commands.get(alias).result||''))))continue;
      const evidence=notices.filter(n=>n[0]===id.mail);
      if(evidence.length!==1)continue;
      const n=evidence[0];
      if(r2Day(n[2])!==entry.date||n[3]!=='RACHUNEK'||n[4]!=='DBIT'||n[5]!=='R2'||
         n[6]!==entry.amountCents||n[7]!=='PLN'||n[13]!=='POTWIERDZONE W API'||n[14]!==entry.key)continue;
      data.rows.push({key,description:entry.merchant,date:entry.date,accountLabel:'R2',currency:'PLN',
        sourceLabel:'Bank',amountCents:entry.amountCents,externalDebit:true});
      id.aliases.forEach(alias=>known.add(alias));
    }
  }
  function mergeExternalMailDebits(data,sources,commands){
    const months=operationMonths(data);
    const cash=new Set(sources.cashAlerts.map(r=>r[0]));
    const posted=new Map(sources.bookings.map(b=>[b[0],b]));
    const bankKey=id=>id && 'bank-n26|'+String(id).replace(/^bank-n26\|/,'');
    const hasDecision=row=>row.decision || row.postedEvidence || posted.get(row.key)?.[3]==='POSTED_TEST_R2' ||
      (commands.has(row.key) && !/^Błąd/i.test(commands.get(row.key).result||''));
    const unlinked=[];
    for(const movement of sources.movements){
      const [id,day,direction,cents,proof]=movement, date=r2Day(day);
      if(direction!=='DBIT'||!months.has(date.slice(0,7))||cash.has(id)||
         !/^[a-f0-9]{16}$/.test(id)||!Number.isSafeInteger(cents)||cents<=0)continue;
      const notices=sources.notices.filter(n=>n[0]===id);
      if(notices.length!==1)continue;
      const n=notices[0];
      if(n[3]!=='RACHUNEK'||n[4]!==direction||n[5]!=='R2'||n[6]!==cents||n[7]!=='PLN'||
         r2Day(n[2])!==date||(n[15] && n[15]!==id)||
         !['OCZEKUJE NA POTWIERDZENIE API','POTWIERDZONE W API','ŚLAD W REJESTRZE'].includes(n[13]))continue;
      const mail='external-mail|'+id;
      const confirmed=n[13]==='POTWIERDZONE W API' ? bankKey(n[14]) : null;
      const bank=bankKey(proof)||confirmed;
      const aliases=new Set([mail,bank].filter(Boolean));
      const rows=data.rows.filter(r=>aliases.has(r.key));
      if(rows.some(r=>r.ikzeMail))continue;
      if(sources.movements.some(m=>m!==movement && (m[0]===id || (bank && bankKey(m[4])===bank))) ||
         (confirmed && bank!==confirmed) ||
         (bank && sources.notices.some(other=>other[0]!==id && other[13]==='POTWIERDZONE W API' && bankKey(other[14])===bank)) ||
         rows.some(r=>r.accountLabel!=='R2'||r.amountCents!==cents||(r.currency||'PLN')!=='PLN')){
        rows.forEach(r=>{r.bridgeBlocked='R2_LINK_REVIEW';});
        continue;
      }
      // A verified bank notice may arrive before the movement's bank-ID column is filled.
      if(confirmed && !proof)movement[4]=confirmed.slice('bank-n26|'.length);
      const booked=[...aliases].find(key=>posted.get(key)?.[3]==='POSTED_TEST_R2');
      if(!booked && n[13]==='ŚLAD W REJESTRZE')continue;
      const row=rows.find(hasDecision)||rows.find(r=>r.bridgeBlocked||r.targetNeedsReview)||
        rows.find(r=>r.key===mail)||rows[0]||{};
      const active=[...aliases].find(key=>commands.has(key)&&!/^Błąd/i.test(commands.get(key).result||''));
      const prior=posted.get(booked);
      const receipt=prior && Math.round(prior[4]*100)===cents && prior[5];
      if(!row.description)row.description=n[11]||'Przelew wychodzący';
      const stableKey=booked||active||(hasDecision(row)?row.key:mail);
      if(!rows.some(r=>r.key===stableKey))row.externalDebit=true;
      Object.assign(row,{key:stableKey,date,accountLabel:'R2',currency:'PLN',amountCents:cents,mailDebit:true});
      if(!row.sourceLabel)row.sourceLabel='Bank';
      if(prior && !receipt)row.bridgeBlocked='R2_LINK_REVIEW';
      if(receipt && !row.postedEvidence)row.postedEvidence={status:prior[3],target:receipt,amountCents:cents};
      if(active)commands.set(stableKey,commands.get(active));
      data.rows=data.rows.filter(r=>r===row || !aliases.has(r.key));
      if(!data.rows.includes(row))data.rows.push(row);
      if(!bank)unlinked.push({row,received:String(n[1]||'').slice(0,10)});
    }
    // A bank-only copy can precede its definitive ID link. Hold a possible second
    // write for review; a matching amount is never proof that two payments are one.
    const linkedBanks=new Set(sources.movements.map(m=>bankKey(m[4])).filter(Boolean));
    for(const {row,received} of unlinked){
      const next=new Date(row.date+'T12:00:00Z');
      if(!Number.isFinite(next.getTime()))continue;
      do{next.setUTCDate(next.getUTCDate()+1);}while([0,6].includes(next.getUTCDay()));
      const until=[next.toISOString().slice(0,10),received].sort().pop();
      for(const other of data.rows){
        if(!other.key?.startsWith('bank-n26|')||linkedBanks.has(other.key)||other.accountLabel!=='R2'||
           other.currency!=='PLN'||other.amountCents!==row.amountCents||other.date<row.date||other.date>until||
           other.bridgeArchived || (other.bridgeBlocked && other.bridgeBlocked!=='R2_LINK_REVIEW'))continue;
        if(hasDecision(other)){if(!hasDecision(row))row.bridgeBlocked='R2_LINK_REVIEW';}
        else other.bridgeBlocked='R2_LINK_REVIEW';
      }
    }
  }
  function mergeR2SplitReceipts(data,sources){
    const months=operationMonths(data);
    for(const [key,day,label,status,amount,target,source] of sources.bookings){
      const date=r2Day(day), cents=Math.round(amount*100);
      if(!['R2_SPLIT_V1','R2_RECURRING_MAIL_V1'].includes(source)||status!=='POSTED_TEST_R2'||!target||!Number.isSafeInteger(cents)||!months.has(date.slice(0,7)))continue;
      let ids=[key];
      try{ids=r2SplitIdentity(key,sources.movements,date,cents).aliases;}catch{/* The original receipt still identifies the booked transaction. */}
      const linked=data.rows.filter(r=>ids.includes(r.key)&&(r.date===date||r.mailDebit)&&r.amountCents===cents);
      const entry=linked.find(r=>r.key===key)||linked[0]||{key,date,description:label,accountLabel:'R2',currency:'PLN',amountCents:cents,sourceLabel:'Bank'};
      entry.bridgeArchived=false;
      entry.postedEvidence={status,target,amountCents:cents,split:source==='R2_SPLIT_V1'};
      if(source==='R2_RECURRING_MAIL_V1'){
        const t=data.existingRows.find(t=>t.month===date.slice(0,7) && ikzeAddress(t)===target);
        entry.postedEvidence.caption=t?[t.sheet,t.sectionName,t.label].filter(Boolean).join(' → '):target;
      }
      if(!linked.length)data.rows.push(entry);
      else data.rows=data.rows.filter(r=>r===entry||!linked.includes(r));
      for(const id of ids){
        const job=storedAssignment(id);
        if(job?.phase==='error' && job.method==='pkDecideDevV1' && !job.r2Split)localStorage.removeItem(assignmentPrefix+id);
      }
    }
  }
  function splitAppend(sheetId,rows){
    return {appendCells:{sheetId,fields:'userEnteredValue',rows:rows.map(r=>({values:r.map(v=>({
      userEnteredValue:typeof v==='number'?{numberValue:v}:{stringValue:v}
    }))}))}};
  }
  function splitCanPost(state,identity,req,guard){
    return !(state.transferEvidence?.partial && !state.transferEvidence.ordinary.has(req.key)) &&
      state.pending.some(row=>row.key===req.key) && assignmentGuard(state.data,req)===guard &&
      identity.aliases.every(key=>{
        const cmd=state.byKey.get(key);
        return (!cmd||/^Błąd/.test(cmd.result||'')) && !state.data.rows.some(row=>
          row.key===key && (row.decision||row.postedEvidence||row.bridgeBlocked||row.targetNeedsReview));
      });
  }
  async function deliverR2Split(job){
    const req=job.request;
    try{
      const data=await readPhoneQueue(job.positionScope);
      const guarded=JSON.parse(job.guard)[0];
      const identity=r2SplitIdentity(req.key,data.sources.movements,guarded[2],guarded[1]);
      const row=data.rows.find(r=>r.key===req.key)||data.rows.find(r=>identity.aliases.includes(r.key));
      if(!row||row.date!==guarded[2]||row.amountCents!==guarded[1]||row.bridgeBlocked||row.targetNeedsReview)
        throw Error('Przelew uległ zmianie. Sprawdź jego historię.');
      const targets=r2SplitTargets(req,row,data.data,job.externalDebit===true);
      let receipt=splitReceipt(data.sources.bookings,identity,row);
      if(!receipt){
        if(!splitCanPost(data,identity,req,job.guard))
          throw Error('Przelew lub pozycje zmieniły się. Sprawdź podział.');
        const tabs=await creditCells([creditQuote(splitLedger)+'!A1:E1',creditQuote(splitBook)+'!A1:G1']);
        const tab=(name,headers)=>{
          const s=tabs.find(t=>t.properties.title===name);
          if(s?.data[0]?.rowData?.[0]?.values?.map(c=>c.formattedValue).join('|')!==headers)
            throw Error('Zmieniono układ rejestru podziałów R2.');
          return s.properties.sheetId;
        };
        const book=tab(splitBook,'Id transakcji|Data|Opis|Status|Kwota PLN|Komórki|Źródło');
        const legs=tab(splitLedger,'ID operacji|Data|Pozycja budżetu|Klucz pozycji|Kwota PLN');
        for(const t of new Map(targets.map(t=>[t.key,t])).values())await prepareSplitPosition(t);
        const fresh=await readPhoneQueue(job.positionScope);
        const latest=r2SplitIdentity(req.key,fresh.sources.movements,row.date,row.amountCents);
        receipt=splitReceipt(fresh.sources.bookings,latest,row);
        if(!receipt){
          if(!splitCanPost(fresh,latest,req,job.guard))
            throw Error('Stan przelewu zmienił się przed zapisem. Sprawdź historię.');
          const anchor=cellRange(book,1,0), requests=[];
          if(latest.bank){
            const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(latest.bank));
            const hash=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
            requests.push(rangeLock('R2_SPLIT_'+hash,anchor));
          }
          if(latest.mail)requests.push(rangeLock('R2_ASSIGN_'+latest.mail,anchor));
          const label=targets.map(t=>ikzeAddress(t)+' · '+t.label.replace(/^-\s*/,'')+' ('+(t.cents/100).toFixed(2).replace('.',',')+' zł)').join(' / ');
          requests.push(splitAppend(legs,targets.map(t=>[req.key,row.date,t.label,t.key,t.cents/100])),
            splitAppend(book,[[req.key,row.date,row.description,'POSTED_TEST_R2',row.amountCents/100,label,'R2_SPLIT_V1']]));
          job.phase='sending';recordAssignment(job);
          try{await ikzeBatch(requests);}catch(error){if(error.status!==400)throw error;}
          const after=await readPhoneQueue();
          receipt=splitReceipt(after.sources.bookings,latest,row);
        }
      }
      if(!receipt)throw Error('Brak potwierdzenia podziału. Sprawdź historię.');
      const detail=await portfolioRequest('/values/'+encodeURIComponent(creditQuote(splitLedger)+'!A2:E')+'?valueRenderOption=UNFORMATTED_VALUE');
      const saved=(detail.values||[]).filter(r=>r[0]===receipt);
      const signature=xs=>JSON.stringify(xs.sort((a,b)=>a[0].localeCompare(b[0])||a[1]-b[1]));
      if(signature(saved.map(r=>[r[3],Math.round(r[4]*100)]))!==signature(targets.map(t=>[t.key,t.cents])))
        throw Error('W historii jest inny podział tego przelewu.');
      job.phase='confirmed';job.message='';recordAssignment(job);lastEditorData=null;
      window.dispatchEvent(new Event('budget-assignment-saved'));
    }catch(error){
      if(!navigator.onLine||error instanceof TypeError||error.status===429||error.status>=500)return;
      job.phase='error';job.message=error.message;recordAssignment(job);
    }
  }
  async function deliverIkze(job) {
    const req=job.request;
    try {
      const current=await readPhoneQueue();
      const row=current.rows.find(r=>r.ikzeMail && r.ikzeAliases.includes(req.key));
      const target=current.data.existingRows.find(t=>t.key===req.targetManualKey && t.sheet===req.sheetName);
      if (!row || row.date!==req.date || row.amountCents!==req.amountCents || !target ||
          target.month!==row.date.slice(0,7) || !BudgetPicker.ikzeLabel(target) ||
          row.bridgeBlocked || row.targetNeedsReview) throw Error('Źródła wpłaty IKZE lub pozycja zmieniły się. Sprawdź historię.');
      if (!row.postedEvidence) {
        if(!current.pending.includes(row))throw Error('Wpłata ma już decyzję lub oczekujące polecenie. Sprawdź historię.');
        const position=await prepareIkzeMonth(target,row.date);
        const check=await readPhoneQueue();
        const live=check.rows.find(r=>r.ikzeMail===row.ikzeMail);
        if(!live || live.bridgeBlocked || live.targetNeedsReview || (!live.postedEvidence && !check.pending.includes(live)) ||
           live.date!==row.date || live.amountCents!==row.amountCents)throw Error('Stan wpłaty zmienił się. Sprawdź historię.');
        if(live.postedEvidence){
          if(!sameIkzePosting(live,req,check.data.existingRows))throw Error('Wpłata ma już inne przypisanie.');
        }else{
          const key='external-mail|'+row.ikzeMail;
          const cells=[key,row.date,row.description,'POSTED_TEST_R2',row.amountCents/100,position.address,position.source]
            .map(v=>({userEnteredValue:typeof v==='number'?{numberValue:v}:{stringValue:v}}));
          // The budget formula reads only these ledger rows. A replay, a second device
          // or a later API alias cannot produce another increment for this email.
          job.phase='sending';recordAssignment(job);
          try {await ikzeBatch([rangeLock('R2_ASSIGN_'+row.ikzeMail,cellRange(position.bookId,1,0)),
            {appendCells:{sheetId:position.bookId,rows:[{values:cells}],fields:'userEnteredValue'}}]);}
          catch(error){if(error.status!==400)throw error;}
        }
        const after=await readPhoneQueue();
        const posted=after.rows.find(r=>r.ikzeMail===row.ikzeMail);
        if(!posted || !sameIkzePosting(posted,req,after.data.existingRows))
          throw Error('Brak zgodnego potwierdzenia przypisania IKZE. Sprawdź historię.');
      }else if(!sameIkzePosting(row,req,current.data.existingRows)){
        throw Error('Ta wpłata ma już inne przypisanie. Sprawdź historię.');
      }
      const targetState=await ikzeTargetState(target,row.date);
      if(!Number.isFinite(targetState.value?.effectiveValue?.numberValue))
        throw Error('Wpłata widnieje w historii. Sprawdź wartość miesięcznej pozycji IKZE.');
      job.phase='confirmed';recordAssignment(job);lastEditorData=null;
      window.dispatchEvent(new Event('budget-assignment-saved'));
    }catch(error){
      if(!navigator.onLine || error instanceof TypeError || error.status===429 || error.status>=500)return;
      job.phase='error';job.message=error.message;recordAssignment(job);
    }
  }
  function refundChoice(target) {
    return target.key+' · '+target.sheet+' → '+target.label;
  }
  async function creditPurchaseMonths(target,credit) {
    const parts=/^test-target\|(\d+)\|(\d+)\|(?:\d{4}-\d{2})$/.exec(target.key);
    if(!parts)throw Error('Odśwież listę pozycji wydatków.');
    const tab=creditQuote(target.sheet)+'!', row=Number(parts[2]);
    const [sheet]=await creditCells([tab+'B3:M3',tab+'A'+row+':M'+row]);
    const cells=(r,c)=>sheet.data.find(d=>(d.startRow||0)===r-1 && (d.startColumn||0)===c)?.rowData?.[0]?.values||[];
    const values=cells(row,0), headers=cells(3,1);
    if(sheet.properties.sheetId!==Number(parts[1]) || values[0]?.effectiveValue?.stringValue?.trim()!==target.label.trim())
      throw Error('Pozycja wydatku uległa zmianie. Odśwież listę.');
    const months=[];
    headers.forEach((header,index)=>{
      const date=header.effectiveValue?.numberValue, amount=values[index+1]?.effectiveValue?.numberValue;
      if(!Number.isFinite(date) || !Number.isFinite(amount) || Math.round(amount*100)<credit.amountCents)return;
      const month=new Date((date-25569)*86400000).toISOString().slice(0,7);
      if(Number(month.slice(5))===index+1 && month<=credit.date.slice(0,7))
        months.push({...target,month,key:target.key.replace(/[^|]+$/,month)});
    });
    return months.reverse();
  }
  async function prepareCreditExpense(credit, target) {
    const parts = /^test-target\|(\d+)\|(\d+)\|(\d{4}-\d{2})$/.exec(target.key);
    if (!parts || !/^T(?:[4-9]|1[0-5]) /.test(target.sheet) || parts[3] !== target.month)
      throw Error('Odśwież listę pozycji wydatków.');
    const number = Number(parts[2]), month = Number(target.month.slice(5));
    const col = String.fromCharCode(65+month);
    const tab = creditQuote(target.sheet)+'!';
    const address = tab+col+number;
    const [s] = await creditCells([tab+col+'3',tab+'A'+number,address]);
    const cell = (r,c) => s.data.find(d => (d.startRow||0)===r-1 && (d.startColumn||0)===c)?.rowData?.[0]?.values?.[0];
    const date = cell(3,month)?.effectiveValue?.numberValue;
    if (s.properties.sheetId !== Number(parts[1]) || !Number.isFinite(date) ||
        new Date((date-25569)*86400000).toISOString().slice(0,7) !== target.month ||
        cell(number,0)?.effectiveValue?.stringValue?.trim() !== target.label.trim())
      throw Error('Pozycja lub miesiąc wydatku uległy zmianie. Odśwież listę.');
    const value = cell(number,month);
    const link = creditQuote(creditTab)+'!';
    const choice = refundChoice(target).replace(/"/g,'""');
    // The budget cell follows the bank's net amount, including later partial or full reversals.
    const term = 'IF(AND('+link+'$A$'+credit.ledgerRow+'="'+credit.id+'";'+link+'$I$'+credit.ledgerRow+'="'+choice+'");'+link+'$D$'+credit.ledgerRow+'/100;0)';
    const formula = value?.userEnteredValue?.formulaValue;
    if (formula?.includes(term)) return;
    if (!Number.isFinite(value?.effectiveValue?.numberValue) || Math.round(value.effectiveValue.numberValue*100) < credit.amountCents)
      throw Error('Pozostały wydatek jest mniejszy od kwoty zwrotu.');
    const numeric = value.userEnteredValue?.numberValue;
    if (!formula && !Number.isFinite(numeric)) throw Error('Sprawdź wybraną pozycję wydatku.');
    const base = formula ? formula.slice(1) : String(numeric).replace('.',',');
    const expected = '=(' + base + ')-' + term;
    const range = cellRange(s.properties.sheetId,number,month);
    const candidates = formula ? [formula] : [...new Set([value.formattedValue,String(numeric).replace('.',','),String(numeric)])];
    for (const previous of candidates) {
      if (previous && await creditReplace(range,previous,expected)) break;
    }
    const [after] = await creditCells([address]);
    if (!after.data[0].rowData?.[0]?.values?.[0]?.userEnteredValue?.formulaValue?.includes(term))
      throw Error('Pozycja wydatku właśnie się zmieniła. Spróbuj ponownie.');
  }
  async function saveCardCredit(row,target) {
    const fresh = (await readCardCredits()).find(c => c.id === row.id);
    const choice = target ? refundChoice(target) : 'WPŁYW';
    if (fresh?.choice === choice) return;
    if (!fresh || fresh.choice !== creditPending || fresh.amountCents !== row.amountCents ||
        !fresh.amountCents || fresh.ledgerRow !== row.ledgerRow) throw Error('Zwrot uległ zmianie. Odśwież wpływy.');
    if (target) await prepareCreditExpense(fresh,target);
    else {
      const t = "'T2 Bonusy i inne wpływy'!";
      const m = Number(row.date.slice(5,7)), col = String.fromCharCode(65+m);
      const [s] = await creditCells([t+col+'3',t+'A1:A',t+col+'1:'+col]);
      const data = s.data, labels = data[1].rowData || [];
      const destination = labels.findIndex(r => r.values?.[0]?.effectiveValue?.stringValue === '- Zwroty na kartę ujęte jako wpływ');
      const serial = data[0].rowData?.[0]?.values?.[0]?.effectiveValue?.numberValue;
      const f = data[2].rowData?.[destination]?.values?.[0]?.userEnteredValue?.formulaValue || '';
      if (!Number.isFinite(serial) || new Date((serial-25569)*86400000).toISOString().slice(0,7) !== row.date.slice(0,7) ||
          !f.includes(creditTab) || !f.includes('"WPŁYW"')) throw Error('Brak pozycji zwrotów we wpływach za ten okres.');
    }
    const [ledger] = await creditCells([creditQuote(creditTab)+'!I'+fresh.ledgerRow]);
    await creditReplace(cellRange(ledger.properties.sheetId,fresh.ledgerRow,8),creditPending,choice);
    const confirmed = (await readCardCredits()).find(c=>c.id===row.id);
    if (confirmed?.choice !== choice) throw Error('Inna decyzja została zapisana lub brak potwierdzenia. Sprawdź historię.');
  }
  const r2IncomeSheet='T2 Bonusy i inne wpływy';
  const r2IncomeBook='Księgowania wpływów TEST V4';

  function ordinaryR2Income(category) {
    const prefix=r2IncomeSheet+' → ';
    if(typeof category!=='string' || !category.startsWith(prefix))return false;
    const label=category.slice(prefix.length);
    return label.startsWith('- ') && !/^[-\s]*(?:zwrot obligacji \(nominał\)|zwroty na kartę ujęte jako wpływ|gotówka \(ujęcie\)|przychody ręczne\b)/i.test(label);
  }
  function checkFreshIncomeSource(state,req) {
    const mail=req.key.match(/^external-mail\|([a-f0-9]{16})$/)?.[1];
    const rows=state.data.income?.rows||[], row=rows.find(r=>r.key===req.key || r.incomeAliases?.includes(req.key));
    const month=req.date?.slice(0,7);
    if((state.transferEvidence?.partial && !state.transferEvidence.ordinary.has(req.key))||!mail || !row || !month || r2Day(req.date)!==req.date || req.account!=='R2' ||
       !Number.isSafeInteger(req.amountCents) || req.amountCents<=0 ||
       row.account!=='R2' || (row.currency||'PLN')!=='PLN' || row.date!==req.date || row.amountCents!==req.amountCents ||
       !ordinaryR2Income(req.sheetName) || !state.data.income.categories.includes(req.sheetName) ||
       !req.description.trim() || req.description.length>200 || row.internalTransfer || row.ownCardTransfer || row.tradeTransfer || row.entrustedBank || row.settledRedemption ||
       row.cardCredit || row.fx || row.incomeLinkPending || (!row.freshMailIncome && !row.incomeLedgerReceipt)) {
      throw Error('Dane wpływu lub kategorii zmieniły się. Odśwież listę.');
    }
    const movements=state.sources.movements.filter(m=>m[0]===mail);
    const notices=state.sources.notices.filter(n=>n[0]===mail);
    const n=notices[0],m=movements[0];
    if(movements.length!==1 || notices.length!==1 || m[2]!=='CRDT' || r2Day(m[1])!==req.date || m[3]!==req.amountCents ||
       (!row.incomeLedgerReceipt && n[15]!==mail) || n[3]!=='RACHUNEK'||n[4]!=='CRDT'||n[5]!=='R2'||n[6]!==req.amountCents||n[7]!=='PLN'||r2Day(n[2])!==req.date) {
      throw Error('Brak jednoznacznego potwierdzenia tego wpływu w rejestrze R2.');
    }
    const raw=key=>String(key||'').replace(/^bank-n26\|/,'');
    const evidence=n[13]==='POTWIERDZONE W API'?raw(n[14]):'';
    const bank=raw(m[4])||evidence,aliases=new Set([req.key]);
    if(bank){
      if(!/\|\d{4}-\d{2}-\d{2}\/[^/]+\/[^/]+$/.test(bank) || (evidence && evidence!==bank) ||
         state.sources.movements.some(other=>other!==m && raw(other[4])===bank) ||
         state.sources.notices.some(other=>other!==n && other[13]==='POTWIERDZONE W API' && raw(other[14])===bank))
        throw Error('Niejednoznaczne powiązanie bankowe tego wpływu.');
      aliases.add(bank);aliases.add('bank-n26|'+bank);
    }
    if(row.incomeAliases?.some(key=>!aliases.has(key)))throw Error('Powiązania wpływu zmieniły się. Odśwież listę.');
    return {row,aliases,mail,movement:m,bank};
  }
  async function incomePaymentMarker(key) {
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
    return 'PAY_'+btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g,'-').replace(/\//g,'_');
  }
  async function freshIncomeTarget(req,source) {
    const month=Number(req.date.slice(5,7)), col=String.fromCharCode(65+month);
    const tab=creditQuote(r2IncomeSheet)+'!',book=creditQuote(r2IncomeBook)+'!';
    const sheets=await creditCells([tab+'A1:A',tab+col+'1:'+col,book+'A1:F']);
    const target=sheets.find(s=>s.properties.title===r2IncomeSheet), ledger=sheets.find(s=>s.properties.title===r2IncomeBook);
    const grid=(sheet,column)=>sheet?.data?.find(g=>(g.startColumn||0)===column && (g.startRow||0)===0)?.rowData || [];
    const labels=grid(target,0).map(r=>String(r.values?.[0]?.effectiveValue?.stringValue||'').trim());
    const amounts=grid(target,month);
    const stop=labels.findIndex((label,index)=>index>2 && /^RAZEM\s*:?$/i.test(label));
    const heading=req.sheetName.slice((r2IncomeSheet+' → ').length);
    const positions=labels.map((label,i)=>label===heading && i>2 && i<stop ? i+1 : 0).filter(Boolean);
    const rows=grid(ledger,0).map(r=>(r.values||[]).map(cell=>cell.effectiveValue?.stringValue ?? cell.effectiveValue?.numberValue));
    if(labels[1]!=='WYKONANIE' || !target || positions.length!==1 ||
       r2Day(amounts[2]?.values?.[0]?.effectiveValue?.numberValue).slice(0,7)!==req.date.slice(0,7) ||
       rows[0]?.join('|')!=='ID wpływu|Pozycja|Opis|Grosze|Data|Komórka')
      throw Error('Nie można jednoznacznie potwierdzić pozycji i miesiąca w budżecie.');
    const index=positions[0], address=r2IncomeSheet+'!'+col+index;
    const marker=await incomePaymentMarker(req.key);
    const bankMarker=source.bank ? await incomePaymentMarker(source.bank) : '';
    if(source.movement[5]!==marker || (source.movement[6] && source.movement[6]!==bankMarker))
      throw Error('Znaczniki rozliczenia różnią się od potwierdzonych identyfikatorów wpływu.');
    const markers=[...new Set([marker,bankMarker].filter(Boolean))];
    const term='SUMIFS('+book+'D$2:D;'+book+'A$2:A;"'+req.key+'";'+book+'F$2:F;"'+address+'")/100';
    const baseline=amounts[index-1]?.values?.[0], formula=baseline?.userEnteredValue?.formulaValue || '';
    const matches=rows.slice(1).filter(r=>source.aliases.has(r[0]));
    if(matches.length && (matches.length!==1 || matches[0][1]!==req.sheetName || matches[0][2]!==req.description ||
       matches[0][3]!==req.amountCents || r2Day(matches[0][4])!==req.date || matches[0][5]!==address))
      throw Error('Wpływ ma już inne przypisanie. Sprawdź historię.');
    const prepared=formula.includes(term);
    const hasMarker=(f)=>markers.some(m=>f.includes('"'+m+'"'));
    if(amounts.some((r,i)=>i!==index-1 && hasMarker(r.values?.[0]?.userEnteredValue?.formulaValue||'')) ||
       (!matches.length && hasMarker(formula) && !prepared))
      throw Error('W budżecie znajduje się już zapis tego wpływu. Sprawdź historię.');
    if(matches.length && (!(prepared||hasMarker(formula)) || !Number.isFinite(baseline?.effectiveValue?.numberValue)))
      throw Error('Kwota w budżecie i potwierdzenie zapisu wymagają uzgodnienia.');
    return {address,marker,markers,term,prepared,booked:matches.length===1,baseline,formula,
      range:cellRange(target.properties.sheetId,index,month),bookId:ledger.properties.sheetId};
  }
  function assertIncomeAvailable(state,source){
    if(source.row.decision || source.row.incomeLedgerReceipt ||
       [...source.aliases].some(k=>incomeReceiptActive(state.incomeCommands.get(k))))
      throw Error('Ten wpływ ma już decyzję lub czeka na zapis. Sprawdź historię.');
  }
  async function saveFreshMailIncome(req) {
    // The new term contributes zero until the receipt exists and matches both key and destination.
    let state=await readPhoneQueue(),source=checkFreshIncomeSource(state,req),cell=await freshIncomeTarget(req,source);
    for(let i=0;i<4 && !cell.booked && !cell.prepared;i++){
      assertIncomeAvailable(state,source);
      const {baseline,formula,range,term}=cell;
      const uv=baseline?.userEnteredValue, num=uv?.numberValue;
      if(uv && (!Number.isFinite(baseline.effectiveValue?.numberValue) || (!formula && !Number.isFinite(num))))
        throw Error('Wybrana komórka budżetu zawiera tekst lub błąd.');
      const base=formula?formula.slice(1):String(num||0).replace('.',',');
      const markers=cell.markers.map(id=>'N("'+id+'")').join('+');
      const replacement='=('+base+')+'+term+'+'+markers;
      if(uv){
        const attempts=formula?[formula]:[...new Set([baseline.formattedValue,String(num),base])];
        for(const old of attempts)if(old && await creditReplace(range,old,replacement))break;
      }else{
        const seed='R2_INCOME_CELL_'+range.sheetId+'_'+range.startRowIndex+'_'+range.startColumnIndex;
        try{await ikzeBatch([rangeLock(seed,range),{updateCells:{range,fields:'userEnteredValue',
          rows:[{values:[{userEnteredValue:{formulaValue:replacement}}]}]}}]);}
        catch(e){if(e.status!==400)throw e;}
      }
      cell=await freshIncomeTarget(req,source);
    }
    if(cell.booked)return;
    if(!cell.prepared || !Number.isFinite(cell.baseline?.effectiveValue?.numberValue))
      throw Error('Pozycja budżetu zmieniła się przed zapisem. Odśwież dane.');
    state=await readPhoneQueue();source=checkFreshIncomeSource(state,req);cell=await freshIncomeTarget(req,source);
    if(cell.booked)return;
    assertIncomeAvailable(state,source);
    if(!cell.prepared || !Number.isFinite(cell.baseline?.effectiveValue?.numberValue))throw Error('Brak potwierdzenia pozycji budżetu.');
    const anchor=cellRange(cell.bookId,1,0), locks=[rangeLock('R2_INCOME_'+source.mail,anchor)];
    if(source.bank) {
      const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(source.bank));
      const hex=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
      locks.push(rangeLock('R2_INCOME_BANK_'+hex,anchor));
    }
    let failure;
    try {
      await ikzeBatch([...locks,splitAppend(cell.bookId,[[req.key,req.sheetName,req.description,req.amountCents,req.date,cell.address]])]);
    }catch(err){failure=err;}
    if(!(await freshIncomeTarget(req,source)).booked)throw failure||Error('Brak potwierdzenia zapisu wpływu. Sprawdź historię.');
  }
  function assignmentCommands(rows) {
    const byKey=new Map(), incomeCommands=new Map();
    for(const [kind,,body,result] of rows){
      if(kind!=='ASSIGN_V1' && kind!=='INCOME_V1')continue;
      const request=JSON.parse(body);
      const commands=kind==='INCOME_V1'?incomeCommands:byKey;
      const receipt={request,result};
      const confirmed=result==='OK'?receipt:commands.get(request.key)?.confirmed;
      // A rejected retry must not reopen an earlier confirmed assignment.
      const effective=confirmed && /^Błąd/i.test(result || '')?confirmed:receipt;
      commands.set(request.key,{...effective,confirmed});
    }
    return {byKey,incomeCommands};
  }
  let refundHistoryCache;
  function readRefundHistory(data,bookings) {
    const groups=new Map();
    for(const row of data.existingRows){
      const key=/^test-target\|\d+\|(\d+)\|\d{4}-\d{2}$/.exec(row.key);
      if(key)groups.set(row.sheet,Math.max(groups.get(row.sheet)||3,Number(key[1])));
    }
    const names=[...groups.keys()];
    const ranges=names.map(name=>creditQuote(name)+'!A3:M'+groups.get(name));
    ranges.push("'Automat karty DEV'!B9:F","'Automat kont ręcznych DEV'!B2:F");
    const cacheKey=JSON.stringify(ranges);
    if(refundHistoryCache?.key!==cacheKey || Date.now()-refundHistoryCache.at>60000){
      const path='/values:batchGet?valueRenderOption=UNFORMATTED_VALUE&'+ranges.map(r=>'ranges='+encodeURIComponent(r)).join('&');
      const promise=portfolioRequest(path).then(({valueRanges})=>{
        const sheets=new Map(names.map((name,i)=>[name,valueRanges[i].values||[]]));
        const postings=[];
        for(const [date,,status,amount,target] of valueRanges[names.length].values||[])
          if(/^POSTED_TEST/.test(status) && amount<0)postings.push({date:r2Day(date),target});
        for(const [date,,amount,target,status] of valueRanges[names.length+1].values||[])
          if(/^POSTED_TEST/.test(status) && amount>0)postings.push({date:r2Day(date),target});
        return {sheets,postings};
      });
      refundHistoryCache={key:cacheKey,at:Date.now(),promise};
      promise.catch(()=>{if(refundHistoryCache?.promise===promise)refundHistoryCache=null;});
    }
    return refundHistoryCache.promise.then(({sheets,postings})=>({sheets,postings:postings.concat(
      bookings.filter(r=>r[3]==='POSTED_TEST_R2' && r[4]>0).map(r=>({date:r2Day(r[1]),target:r[5]}))
    )})).catch(()=>null);
  }
  function positionName(text) {
    return String(text || '').trim().replace(/^[-*]\s*/, '').replace(/\s+/g, ' ').toLocaleLowerCase('pl');
  }
  function positionSectionKey(sheet,month,name) {
    return JSON.stringify([sheet,month,name]);
  }
  function readPositionSections(data, sheet, month, gid, labels, amounts) {
    const col=String.fromCharCode(65+Number(month.slice(5)));
    if(r2Day(amounts[2]?.[0]).slice(0,7)!==month)return [];
    const stop=labels.findIndex(r=>/^razem\s*:?$/i.test(String(r[0]||'').trim()));
    if(stop<0)return [];
    const formula=new RegExp('^=(?:SUM|SUMA)\\(\\$?'+col+'\\$?(\\d+)(?::\\$?'+col+'\\$?(\\d+))?\\)$','i');
    const extension=stop+2;
    const loanExtension=sheet==='T4 Finansowe' && String(labels[extension-1]?.[0]||'').trim()==='- kredyt iPhone 17 Pro';
    const allowed=new Set((data.sections||[]).filter(s=>s.sheet===sheet).map(s=>s.name));
    const groups=[];
    for(let i=3;i<stop;i++){
      const name=String(labels[i]?.[0]||'').trim().replace(/:\s*$/,'').trim();
      let expression=String(amounts[i]?.[0]||'').replace(/\s/g,'');
      const suffix='+'+col+extension;
      const extra=loanExtension&&name==='Kredyty i zobowiązania'&&expression.endsWith(suffix)?extension:0;
      if(extra)expression=expression.slice(0,-suffix.length);
      const match=expression.match(formula);
      if(!allowed.has(name)||!match||Number(match[1])!==i+2)continue;
      const last=Number(match[2]||match[1]);
      if(last>=i+2&&last<=stop)groups.push({sheet,month,gid,name,first:i+2,last,extra});
    }
    const known=new Map(data.existingRows.filter(t=>t.sheet===sheet&&t.month===month).map(t=>[t.key,t]));
    const duplicate=new Set(),seen=new Set();
    for(const entry of labels.slice(3,stop).concat(loanExtension?[labels[extension-1]]:[])){
      const name=positionName(entry[0]);if(!name)continue;
      if(seen.has(name))duplicate.add(name);
      seen.add(name);
    }
    return groups.filter(s=>!groups.some(t=>s!==t && (s.name===t.name || s.first<=t.last && t.first<=s.last))).map(s=>{
      const targets=[],slots=[];
      for(const n of Array.from({length:s.last-s.first+1},(_,i)=>s.first+i).concat(s.extra?[s.extra]:[])){
        const label=String(labels[n-1]?.[0]||'').trim(), value=amounts[n-1]?.[0];
        if(/^[-*]$/.test(label)){slots.push({row:n,marker:label});continue;}
        if(!label || duplicate.has(positionName(label)) || /^[-*\s]+$|:$/.test(label) || /^=/.test(label) ||
           /\b(?:SUM|SUMA)\s*\([^)]*:/i.test(String(value||'')))continue;
        const key=['test-target',gid,n,month].join('|'), prior=known.get(key);
        if(prior?.label===label && prior.sectionName===s.name){if(!prior.disabledTarget)targets.push(prior);}
        else if(/^[-*]\s*\S/.test(label))targets.push({key,sheet,month,label,sectionName:s.name});
      }
      return {...s,targets,slots,names:seen};
    });
  }
  const positionGrids=new Map();
  function servicePosition(target){
    return target.sheet==='T6 Transport' && (target.picker || expenseCatalog?.(target))?.group==='Serwis i utrzymanie auta';
  }
  async function readPhysicalPositions(data, select, force=false) {
    const sheet=select?.sheet || 'T6 Transport';
    if(!/^T(?:[4-9]|10|11|13|14|15)\s/.test(sheet))return;
    const rows=data.existingRows.filter(t=>t.sheet===sheet && (!select?.month || t.month===select.month));
    const months=[...new Set(rows.map(t=>t.month))];
    const ids=rows.map(t=>/^test-target\|(\d+)\|(\d+)\|(\d{4}-\d{2})$/.exec(t.key)).filter(Boolean);
    if(!ids.length || !months.length || ids.some(k=>k[1]!==ids[0][1]))return;
    const gid=Number(ids[0][1]),end=Math.max(...ids.map(k=>Number(k[2])))+32;
    const cacheKey=JSON.stringify([sheet,months,end,data.revision]), cached=positionGrids.get(cacheKey);
    let grids=cached?.grids;
    if(force || !grids || Date.now()-cached.time>180000){
      const q=new URLSearchParams({valueRenderOption:'FORMULA'}),tab=creditQuote(sheet)+'!';
      q.append('ranges',tab+'A1:A'+end);
      for(const month of months){
        const col=String.fromCharCode(65+Number(month.slice(5)));
        q.append('ranges',tab+col+'1:'+col+end);
      }
      const result=await portfolioRequest('/values:batchGet?'+q);
      grids=result.valueRanges;
      if(grids?.length!==months.length+1)throw Error('Niepełny odczyt pozycji budżetu.');
      if(positionGrids.size>30)positionGrids.clear();
      positionGrids.set(cacheKey,{grids,time:Date.now()});
    }
    data.r2PositionSections ||= new Map();
    const changed=new Map();
    for(const [i,month] of months.entries()){
      const sections=readPositionSections(data,sheet,month,gid,grids[0].values||[],grids[i+1].values||[]);
      const serviceSections=select ? null : new Set(rows.filter(t=>t.month===month && servicePosition(t)).map(t=>t.sectionName));
      const required=select?.sectionName ? [select.sectionName] : serviceSections || [];
      if(Array.from(required).some(name=>!sections.some(sec=>sec.name===name)))
        throw Error('Nie można potwierdzić sekcji w arkuszu. Odśwież pozycje.');
      for(const sec of sections){
        if(select?.sectionName ? sec.name!==select.sectionName : serviceSections && !serviceSections.has(sec.name))continue;
        const key=positionSectionKey(sheet,month,sec.name);
        data.r2PositionSections.set(key,sec);
        changed.set(key,sec.targets);
      }
    }
    const verified=[...changed.values()].flat(), keys=new Set(verified.map(t=>t.key));
    data.existingRows=data.existingRows.filter(t=>!keys.has(t.key) && !changed.has(positionSectionKey(t.sheet,t.month,t.sectionName))).concat(verified);
  }
  async function chooseR2Position(row,context,name) {
    name=String(name||'').trim().replace(/\s+/g,' ');
    if(!name || name.length>120 || /^[-*=+@]/.test(name))throw Error('Wpisz nazwę pozycji (do 120 znaków), zaczynając od litery lub cyfry.');
    const scope={sheet:context.sheet,sectionName:context.sectionName,month:row.date.slice(0,7)};
    const current=await readPhoneQueue(scope);
    if(current.transferEvidence?.partial && !current.transferEvidence.ordinary.has(row.key))throw Error('Odśwież potwierdzenia przelewów przed utworzeniem pozycji.');
    const pending=current.pending.find(r=>r.key===row.key && r.amountCents===row.amountCents && r.date===row.date);
    if(!pending || pending.ikzeMail || !(pending.mailDebit||pending.externalDebit))throw Error('Ten przelew zmienił stan. Sprawdź historię.');
    const findSection=state=>state.data.r2PositionSections?.get(positionSectionKey(context.sheet,row.date.slice(0,7),context.sectionName));
    const section=findSection(current);
    if(!section)throw Error('Nie można potwierdzić sekcji w arkuszu. Odśwież pozycje.');
    const same=section.targets.filter(t=>positionName(t.label)===positionName(name));
    if(same.length===1)return {target:same[0],state:current};
    if(same.length>1)throw Error('W tej sekcji jest kilka pozycji o tej nazwie. Wybierz właściwą z listy.');
    if(section.names.has(positionName(name)))throw Error('Ta nazwa jest już używana w arkuszu. Wybierz istniejącą pozycję lub podaj inną nazwę.');
    if(!section.slots.length)throw Error('W tej sekcji nie ma wolnego wiersza. Przelew nadal czeka na przypisanie.');
    const tab=creditQuote(section.sheet)+'!';
    const grid=await creditCells(section.slots.map(s=>tab+'A'+s.row+':M'+s.row));
    const sheet=grid.find(s=>s.properties.title===section.sheet && s.properties.sheetId===section.gid);
    const slot=section.slots.find(s=>{
      const values=sheet?.data?.find(g=>g.startRow===s.row-1)?.rowData?.[0]?.values || [];
      return values[0]?.userEnteredValue?.stringValue===s.marker &&
        values.slice(1).every(c=>!c.userEnteredValue && !c.effectiveValue);
    });
    if(!slot)throw Error('W tej sekcji nie ma wolnego wiersza bez zapisanych kwot. Przelew nadal czeka na przypisanie.');
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([section.gid,section.name,positionName(name)])));
    const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
    const range=cellRange(section.gid,slot.row,0);
    const lockId=crypto.randomUUID(),lock=rangeLock('R2_POSITION_'+hash,range);
    lock.addNamedRange.namedRange.namedRangeId=lockId;
    const requests=[lock,
      {findReplace:{range,find:slot.marker,replacement:slot.marker+' '+name,matchCase:true,matchEntireCell:true,includeFormulas:true}}];
    let failure;
    try{await ikzeBatch(requests);}catch(error){failure=error;}
    // A lost response or simultaneous tap may already have created the exact position.
    const next=await readPhoneQueue(scope);
    const matches=findSection(next)?.targets.filter(t=>positionName(t.label)===positionName(name))||[];
    if(matches.length!==1){
      // findReplace can return zero if another editor claimed this slot. Release only this attempt's lock.
      try{await ikzeBatch([{deleteNamedRange:{namedRangeId:lockId}}]);}catch(error){if(error.status!==400)throw error;}
      throw failure||Error('Wiersz zmienił się. Wybierz ponownie pozycję.');
    }
    if(!next.pending.some(r=>r.key===row.key && r.amountCents===row.amountCents && r.date===row.date))
      throw Error('Pozycja jest zapisana. Przelew zmienił stan, sprawdź historię.');
    return {target:matches[0],state:next};
  }
  let expenseCatalog, catalogReadAt=0;
  function groupExpenseTargets(data) {
    if(expenseCatalog && Array.isArray(data?.existingRows))
      data.existingRows=data.existingRows.map(row=>({...row,picker:expenseCatalog(row)}));
    return data;
  }
  let phoneReadNumber=0;
  function olderQueue(next,old){
    if(!old)return false;
    const a=Date.parse(next.stamp),b=Date.parse(old.stamp);
    return !Number.isFinite(a) || a<b || (a===b && next.readNumber<old.readNumber);
  }
  async function readPhoneQueue(positionScope) {
    const readNumber=++phoneReadNumber;
    const ranges=[queueRange('1:1'),queueRange('A2:D'),trLedgerRange,
      ...["'Rejestr wiadomości Erste TEST'!A2:P","'Ruchy zewnętrzne R2 TEST'!A2:G","'Automat konta R2 DEV'!A2:G","'Środki powierzone'!A2:L"].map(encodeURIComponent)];
    ranges.push(encodeURIComponent("'Automat karty DEV'!A9:I"),encodeURIComponent("'Alerty bankomatowe TEST'!A2:D"),
      encodeURIComponent("'Księgowania wpływów TEST V4'!A2:F"));
    const failedManual=assignments().filter(job=>job.method==='krSaveDEV' && job.phase==='error');
    const decView=!!document.getElementById("big-dec");
    if(decView||failedManual.length)ranges.push(encodeURIComponent("'Konta ręczne DEV'!A3:A"));
    const failedCards=assignments().filter(job=>job.phase==='error' && /^alerty24-queue\|[a-f0-9]{16}$/.test(job.request.key) &&
      ['ebQueueReviseDev','pkDecideDevV1'].includes(job.method));
    const cardReceiptIndex=ranges.length;
    if(failedCards.length)ranges.push(formSheet('A2:D'));
    const catalogIndex=ranges.length;
    if(!expenseCatalog || Date.now()-catalogReadAt>600000) ranges.push(encodeURIComponent("'Katalog kategorii wydatków'!A2:F"));
    const postingCycleIndex=ranges.length;
    ranges.push(encodeURIComponent("'Kontrola ciągłości'!A2:E2"));
    const expenseRefundIndex=ranges.length;
    if(decView)ranges.push(encodeURIComponent("'Zwroty wydatków TEST'!A2:F"));
    const [core, credits, salary,transferRanges] = await Promise.all([
      portfolioRequest('/values:batchGet?valueRenderOption=UNFORMATTED_VALUE&'+ranges.map(r=>'ranges='+r).join('&')),
      readCardCredits().catch(() => null),
      queueSheets(encodeURIComponent("'T1 Wynagrodzenia'!B5:M6")+'?valueRenderOption=FORMULA').catch(()=>null),
      readTransferRanges([...internalRanges,"'Kontrola alertów karty TEST'!A2:I","'Klasyfikacja alertów R2 TEST'!A2:G"])
    ]);
    const [snapshot, commands, trLedger, notices, movements, bookings, handoffs, cardBookings, cashAlerts, incomeLedger, manualLedger]=core.valueRanges;
    const catalogRows=catalogIndex<postingCycleIndex?core.valueRanges[catalogIndex]?.values:null;
    const postingCycle=core.valueRanges[postingCycleIndex]?.values?.[0] || [];
    if(catalogRows){expenseCatalog=BudgetPicker.catalogLookup(catalogRows);catalogReadAt=Date.now();}
    if(failedManual.length && manualLedger)confirmPostedManual(failedManual,manualLedger.values||[]);
    const transfers=tradeLedgerEntries(trLedger.values);
    const [tag, stamp, parts, ...chunks] = snapshot.values[0];
    if (tag !== 'QUEUE_V1' || !Number.isFinite(Date.parse(stamp)) || !Number.isInteger(+parts) || +parts < 1 || chunks.length < +parts)
      throw Error('Niepełny odczyt kolejki.');
    const bytes = Uint8Array.from(atob(chunks.slice(0,+parts).join('')), c => c.charCodeAt(0));
    const data = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
    const decPurchases=decView?{decisions:data.rows.map(x=>[x.key,x.date,x.amountCents,x.decision?.description,x.decision?.sheetName,x.decision?.budgetSection,x.decision?.category,x.decision?.person]),manual:manualLedger?.values||[],bank:bookings.values||[],card:cardBookings.values||[],credits,expenseRefunds:core.valueRanges[expenseRefundIndex]?.values||[]}:null;
    // Currency records depend only on income categories, never on the position grid.
    const fxRead=RevolutEUR.records(revolutApi,data.income?.categories).catch(()=>null);
    try{await readPhysicalPositions(data,positionScope,Boolean(positionScope));}
    catch(error){
      if(positionScope)throw error;
      data.r2PositionSections=new Map();
      data.existingRows=data.existingRows.filter(t=>!servicePosition(t));
    }
    groupExpenseTargets(data);
    if(failedCards.length)confirmCardAssignments(failedCards,core.valueRanges[cardReceiptIndex]?.values||[]);
    const {byKey,incomeCommands}=assignmentCommands(commands.values || []);
    const noticeProof=WalletEvidence.canonicalNotices(notices.values||[]);
    notices.values=noticeProof.rows;
    const sourceMovements=uniqueR2Movements(movements.values||[]);
    const revolut=await fxRead;
    const fxRows = revolut?.items || [];
    if (!data.income && (credits?.length || fxRows.some(r=>r.type==='Wpływ'))) data.income={rows:[],categories:[]};
    data.creditReadFailed = !credits;
    if (data.income?.rows) {
      data.income.revolutPositions=revolut?.incomePositions || [];
      const technical=new Set((data.bridge?.technical || []).map(r=>String(r.key).replace(/^(bank-n26|external-mail)\|/,'')));
      const salaryMarkers=salary && new Set((salary.values || []).flat().flatMap(cell=>String(cell).match(/PAY_[\w-]+=/g) || []));
      data.income.rows=mergeMailIncome(data.income,{notices:notices.values || [],movements:sourceMovements,
        receipts:incomeLedger.values || [],months:operationMonths(data),technical,salaryMarkers},incomeCommands,r2Day);
      for(const row of data.income.rows) if(identifyTradeTransfer(row,transfers,true)) row.tradeTransfer=true;
      await markSettledRedemptions(data.income.rows, sourceMovements, notices.values || []);
      data.income.rows = [...fxRows.filter(r=>r.type==='Wpływ'),
        ...mergeCardCredits(reconcileIncomeRows(data.income.rows, incomeCommands),credits || [])];
    }
    const sources={cashAlerts:cashAlerts.values||[],notices:notices.values||[],movements:sourceMovements,bookings:bookings.values||[],handoffs:handoffs.values||[],cardBookings:cardBookings.values||[]};
    sources.movements=classifiedMailDebits(sources.movements,sources.notices,transferRanges[5]?.values||[]);
    for(const job of assignments())
      if(matchesBookedR2Assignment(job,data.existingRows,sources.bookings))localStorage.removeItem(assignmentPrefix+job.request.key);
    mergeIkzeMail(data,notices.values||[],sources.movements,sources.bookings,byKey);
    includeExternalDebitExceptions(data,sources,notices.values||[],byKey);
    mergeExternalMailDebits(data,sources,byKey);
    mergeR2SplitReceipts(data,sources);
    mergeEntrustedBankRows(data,entrustedBankPairs(sources.handoffs,sources.movements));
    mergeOpenEntrustedReceipts(data,sources,incomeCommands);
    projectOwnCardTransfers(data, await readOwnCardTransfers(sources.cardBookings, sources.movements, transferRanges[4]?.values));
    const transferEvidence=await verifiedInternalLegs(transferRanges.slice(0,4),sources.notices,transfers,data.bridge,sources.cashAlerts,sources.movements);
    mergeCurrentCardPurchases(data,sources,transferEvidence.purchases,transferRanges[4]?.values,credits,transfers,byKey);
    BudgetTransfers.project(data,transferEvidence.legs);
    const rows = data.rows.filter(r => !r.bridgeArchived);
    const [refundHistory]=await Promise.all([
      credits?.some(c=>!c.decision) ? readRefundHistory(data,sources.bookings) : null,
      reconcileExpenseRows(rows,transfers,sources)
    ]);
    rows.push(...fxRows.filter(r=>r.type==='Wydatek'));
    for(const row of rows)if(noticeProof.aliases.has(row.key) && !row.decision && !row.postedEvidence)row.bridgeBlocked='SOURCE_CONFLICT';
    for(const row of data.income?.rows||[])if(noticeProof.aliases.has(row.key) && !row.decision)row.incomeLinkPending=true;
    const pending = rows.filter(r => !r.decision && !r.postedEvidence && (!r.bridgeBlocked || r.bridgeBlocked==='BUDGET_PERIOD_UNAVAILABLE') &&
      (!byKey.has(r.key) || byKey.get(r.key).result?.startsWith('Błąd')));
    for(const row of rows){
      for(const alias of row.ikzeAliases||[]){
        const local=storedAssignment(alias);
        if(local?.phase==='error' && sameIkzePosting(row,local.request,data.existingRows)) localStorage.removeItem(assignmentPrefix+alias);
      }
      const job=storedAssignment(row.key);
      const obsoleteError = job?.phase==='error' && !job.r2Split && row.postedEvidence && job.request?.key===row.key &&
        (!row.ikzeMail || sameIkzePosting(row,job.request,data.existingRows));
      if(obsoleteError || (job?.phase==='confirmed' && (row.decision || row.postedEvidence || (job.method==='ASSIGN_V1' && byKey.has(row.key)))))
        localStorage.removeItem(assignmentPrefix+row.key);
    }
    observeCardDecisions(rows);
    return {readNumber,decPurchases,noticeConflicts:noticeProof.conflicts.size,data,rows,pending,byKey,incomeCommands,refundHistory,stamp,transfers,transferEvidence,fxRows,sources,postingCycle,fxReadFailed:!revolut};
  }
  function applyPublishedTargets(manual, published) {
    if (!Array.isArray(published.existingRows) || !Array.isArray(published.expenseSheets))
      throw Error('Lista pozycji budżetu jest chwilowo niedostępna.');
    const months = new Set(published.existingRows.map(row => row.month));
    const sheets = new Set(published.expenseSheets);
    return {...manual, existingRows: [
      ...manual.existingRows.filter(row => !months.has(row.month) || !sheets.has(row.sheet)),
      ...published.existingRows
    ]};
  }
  function historicalUnconfirmedCredit(row,month=settlementPeriod()){
    return row.cardCredit===true && !row.decision && row.stage==='AUTORYZACJA' &&
      !row.bank && /^\d{4}-\d{2}-\d{2}$/.test(row.date) && row.date.slice(0,7)<month;
  }
  function pendingIncome(state) {
    return (state.data.income?.rows || []).filter(row => {
      const command = state.incomeCommands.get(row.key);
      return !historicalUnconfirmedCredit(row) && !row.internalTransfer && !row.ownCardTransfer && !row.incomeLinkPending && !row.entrustedBank && !row.tradeTransfer && !row.settledRedemption && !row.decision && !incomeReceiptActive(command);
    });
  }
  const formMethods = {
    'expense-editor.html': ['ebListSectionsDev','ebQueueListDev','ebQueueReviseDev','pkDecideDevV1','kzGetDevV1','kzPreviewDevV1','kzPostDevV1'],
    'manual-entry.html': ['krGetDEV','krRefreshDEV','krSaveDEV','kkListaTest','kkPrzeniesTest']
  };
  const formWrites = new Set(['ebQueueReviseDev','pkDecideDevV1','kzPostDevV1','krSaveDEV','kkPrzeniesTest']);
  const formSheet = range => encodeURIComponent("'Formularze iPhone TEST'!" + range);
  const receiptKey = 'budget-test-form-receipt-v1';
  let activeForm, formNotice, lastEditorData, refreshEditor = false;
  async function waitForForm(receipt) {
    let row = receipt.row;
    if (!row) {
      const ids = await queueSheets(formSheet('A:A'));
      row = (ids.values || []).findIndex(values => values[0] === receipt.id) + 1;
      if (row < 2) {
        if (Date.now() - receipt.startedAt > 60000 && localStorage.getItem(receiptKey) === JSON.stringify(receipt))
          localStorage.removeItem(receiptKey);
        throw Error('Brak potwierdzenia wysyłki. Sprawdź historię przed ponowieniem.');
      }
    }
    const until = Date.now() + 240000;
    let firstCheck=true;
    while (Date.now() < until) {
      const result = await queueSheets(formSheet(row + ':' + row));
      const [id,,,status,,...chunks] = result.values?.[0] || [];
      if (id !== receipt.id) throw Error('Nie można potwierdzić operacji. Sprawdź historię.');
      if (status === 'ERROR' || status === 'OK') {
        if (localStorage.getItem(receiptKey) === JSON.stringify(receipt)) localStorage.removeItem(receiptKey);
        if (status === 'ERROR') throw Object.assign(Error(chunks[0] || 'Zapis wymaga sprawdzenia.'),{confirmedRejection:true});
        const bytes = Uint8Array.from(atob(chunks.join('')), c=>c.charCodeAt(0));
        return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
      }
      // Move one receipt check forward. No extra write, no tight polling under contention.
      const delay=status==='RETRY_LOCK'?4500:firstCheck?1200:4500;
      firstCheck=false;
      await new Promise(resolve=>setTimeout(resolve,delay));
    }
    throw Error('Brak potwierdzenia. Wróć do formularza, aby sprawdzić wynik.');
  }
  // Each expense has its own durable receipt. A lost HTTP reply is reconciled by ID.
  const assignmentPrefix='budget-assignment-outbox-v1:'+testFileId+':';
  const assignmentWork=new Map();
  const assignmentEvent='budget-assignment-progress';
  function storedAssignment(key){return JSON.parse(localStorage.getItem(assignmentPrefix+key)||'null');}
  function assignments(){
    return Object.keys(localStorage).filter(key=>key.startsWith(assignmentPrefix)).map(key=>JSON.parse(localStorage.getItem(key))).filter(Boolean);
  }
  function jobKey(job){return job.method==='krSaveDEV'?'manual:'+job.request.id:job.request.key;}
  function confirmPostedManual(jobs,rows){
    const posted=new Map();
    for(const [json] of rows){
      try{
        const entry=JSON.parse(json);
        if(entry?.budgetStatus==='POSTED_TEST_BUDGET' && entry.kind==='WYDATEK')posted.set(entry.id,entry);
      }catch{ /* Other rows are not expense receipts. */ }
    }
    for(const job of jobs){
      const request=job.request,entry=posted.get(request.id);
      if(!entry || entry.date!==request.date || entry.account!==request.account || entry.cents!==request.cents)continue;
      const latest=storedAssignment(jobKey(job));
      if(latest?.id===job.id && latest.phase==='error'){
        recordAssignment({...latest,phase:'confirmed',message:''});
        window.dispatchEvent(new Event('budget-assignment-saved'));
        window.dispatchEvent(new Event('budget-manual-confirmed'));
      }
    }
  }
  function confirmCardAssignments(failed,receipts){
    for(const job of failed){
      const req=job.request;
      const rejectedAt=receipts.findIndex(([id,,,status])=>id===job.id && status==='ERROR');
      if(rejectedAt<0)continue;
      let matches=false;
      for(let i=receipts.length-1;i>rejectedAt;i--){
        const [,method,json,status]=receipts[i];
        if(!['ebQueueReviseDev','pkDecideDevV1'].includes(method) || status!=='OK')continue;
        let saved;
        try{[saved]=JSON.parse(json);}catch{continue;}
        if(!saved || saved.key!==req.key)continue;
        if(method==='pkDecideDevV1' && job.method===method && Array.isArray(req.parts) &&
           req.parts.length>=2 && req.parts.length===saved.parts?.length){
          matches=req.parts.every((part,index)=>{
            const other=saved.parts[index];
            return other && Object.keys(other).length===Object.keys(part).length &&
              Object.keys(part).every(field=>Object.hasOwn(other,field) && part[field]===other[field]);
          });
        }else if(method==='ebQueueReviseDev' && job.method==='ebQueueReviseDev'){
          matches=!!req.operationId && saved.operationId===req.operationId;
        }else if(method==='ebQueueReviseDev' && saved.expected?.row?.[4]==='R1' && saved.action==='NEW_ROW' &&
                 saved.sheetName==='T12 Ubrania i prezenty' && saved.t12Section==='CLOTHES' &&
                 Array.isArray(req.parts) && req.parts.length>=2 && req.parts.length===saved.splits?.length){
          matches=req.parts.every((part,index)=>{
            const line=saved.splits[index];
            return line && part.mode==='NEW_ROW' && part.sheetName===saved.sheetName && part.t12Section===saved.t12Section &&
              part.person===line.person && part.description===line.description && part.amountCents===line.amountCents;
          });
        }
        break;
      }
      const latest=storedAssignment(req.key);
      if(matches && latest?.id===job.id && latest.phase==='error')recordAssignment({...latest,phase:'confirmed',message:''});
    }
  }
  // Anchor the expense side only. Fresh income and capital movements must
  // reach the dashboard even before the card posting receipt arrives.
  const expensePreviews=new Map();
  function previewAnchor(data){
    const n=BudgetPlan.baseCents(data)+Math.round(data.wydatki*100);
    return Number.isSafeInteger(n)?n:null;
  }
  let previewRevision=0;
  const previewMonth=data=>data.year+'-'+String(data.monthNumber).padStart(2,'0');
  // The command receipt acknowledges the decision. The card importer posts
  // its expense later, identified by the Gmail ID in column A of the ledger.
  const cardPreviewKey='budget-card-preview:'+testFileId;
  function rememberCardPreview(month,group){
    try{
      const items=Array.from(group?.items||[]).filter(([,item])=>item.card);
      if(items.length && items.length===group.items.size)sessionStorage.setItem(cardPreviewKey+month,JSON.stringify({base:group.base,anchor:group.anchor,budgetBasis:!group.legacy,items}));
      else sessionStorage.removeItem(cardPreviewKey+month);
    }catch{}
  }
  function previewGroup(month,data){
    if(!expensePreviews.has(month)){
      try{
        const saved=JSON.parse(sessionStorage.getItem(cardPreviewKey+month));
        if(saved && Number.isSafeInteger(saved.base))expensePreviews.set(month,{base:saved.base,anchor:saved.anchor,legacy:saved.budgetBasis!==true,items:new Map(saved.items)});
      }catch{}
    }
    const group=expensePreviews.get(month);
    if(group?.legacy && data && previewMonth(data)===month &&
        (!BudgetPlan.usesTransferLedger(data) || group.base===Math.round(data.wolneSrodki*100))){
      group.base=BudgetPlan.baseCents(data,group.base);
      group.legacy=false;
      group.anchor=previewAnchor(data);
      rememberCardPreview(month,group);
    }
    return group;
  }
  function isCardExpense(row,req){
    return row.accountLabel==='R1' && /^alerty24-queue\|[a-f0-9]+$/.test(row.key) &&
      /^T(?:[4-9]|1[0-5])\b/.test(req.sheetName||'');
  }
  // Restore decisions made before a reload or on another device. Establish
  // their baseline from the same Sheets read as their posting evidence.
  function observeCardDecisions(rows){
    const data=typeof dashboardData==='undefined'?null:dashboardData;
    if(!data || data.isClosedMonth)return;
    const month=previewMonth(data);
    const candidates=rows.filter(row=>row.date?.slice(0,7)===month && !row.postedEvidence &&
      !row.bridgeArchived && !row.bridgeBlocked && !row.targetNeedsReview && row.currency==='PLN' &&
      ['NEW_ROW','EXISTING_ROW'].includes(row.decision?.action) && isCardExpense(row,row.decision));
    if(candidates.length)checkCardPreview(data,candidates);
  }
  let cardCheckBusy=false;
  async function checkCardPreview(data,candidates=[],allowRefresh=true){
    const month=previewMonth(data);
    const group=previewGroup(month,data);
    if(cardCheckBusy || document.hidden || window.budgetViewerRole!=='owner' ||
      (!candidates.length && !Array.from(group?.items.values()||[]).some(i=>i.card)))return;
    cardCheckBusy=true;
    const revision=previewRevision;
    try{
      // Row 4 contains the month dates. Resolve the selected month in the same read.
      const ranges=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE'});
      ranges.append('ranges',"'Automat karty DEV'!A9:F");
      const sheet="'Wykonanie "+Number(data.year)+"'!";
      ranges.append('ranges',sheet+'C4:N4');
      ranges.append('ranges',sheet+'C26:N26');
      const {valueRanges}=await portfolioRequest('/values:batchGet?'+ranges);
      const column=valueRanges[1].values?.[0]?.findIndex(serial=>typeof serial==='number' &&
        new Date((serial-25569)*86400000).toISOString().slice(0,7)===month);
      const actual=valueRanges[2].values?.[0]?.[column];
      if(typeof actual!=='number' || !Number.isFinite(data.wydatki) || !Number.isFinite(data.wolneSrodki) ||
        data!==dashboardData || revision!==previewRevision)return;
      const posted=new Set((valueRanges[0].values||[]).filter(r=>/^POSTED_TEST(?:_|$)/.test(r[3]) && r[5]).map(r=>'alerty24-queue|'+r[0]));
      const current=group||{base:BudgetPlan.baseCents(data),anchor:previewAnchor(data),items:new Map()};
      const caughtUp=Math.round(actual*100)===Math.round(data.wydatki*100);
      for(const row of candidates){
        if((!posted.has(row.key) || !caughtUp) && !current.items.has(row.key) && Number.isSafeInteger(row.amountCents) && row.amountCents>0){
          current.items.set(row.key,{cents:row.amountCents,confirmed:true,card:true});
        }
      }
      if(!current.items.size)return;
      expensePreviews.set(month,current);
      const entries=Array.from(current.items.entries());
      const cards=entries.filter(([,i])=>i.card);
      if(!cards.length)return;
      if(cards.every(([k])=>posted.has(k)) && entries.every(([k,i])=>i.confirmed || posted.has(k)) && caughtUp){
        expensePreviews.delete(month);
        rememberCardPreview(month,null);
      }else{
        if(cards.length===entries.length){
          const included=cards.reduce((sum,[key,item])=>sum+(posted.has(key)?item.cents:0),0);
          current.legacy=false;
          current.anchor=previewAnchor(data);
          current.base=BudgetPlan.baseCents(data)+Math.round(data.wydatki*100)-Math.round(actual*100)+included;
        }
        rememberCardPreview(month,current);
        if(allowRefresh && !caughtUp && activeView_==='dashboard')refreshDashboardSilently_();
      }
      previewRevision++;
      document.dispatchEvent(new Event('budget-plan-balance'));
    }catch{/* Keep the last preview until a verified read succeeds. */}
    finally{
      cardCheckBusy=false;
      if(dashboardData && dashboardData!==data && !dashboardData.isClosedMonth && activeView_==='dashboard')
        checkCardPreview(dashboardData,[],false);
    }
  }
  setInterval(()=>{
    if(typeof dashboardData!=='undefined' && dashboardData && !dashboardData.isClosedMonth && activeView_==='dashboard')
      checkCardPreview(dashboardData);
  },15000);
  function trackPreview(job){
    const key=jobKey(job), req=job.request;
    const month=(job.previewDate||req.date)?.slice(0,7);
    let group=previewGroup(month,typeof dashboardData==='undefined'?null:dashboardData);
    if(job.phase==='ready' && job.previewEligible && !group?.items.has(key)){
      const data=typeof dashboardData==='undefined'?null:dashboardData;
      if(!data || data.isClosedMonth || previewMonth(data)!==month)return;
      const cents=job.previewCents;
      if(!Number.isSafeInteger(cents)||cents<=0||(data.wolneSrodki==null||!Number.isFinite(Number(data.wolneSrodki))))return;
      if(!group){group={base:BudgetPlan.baseCents(data),anchor:previewAnchor(data),items:new Map()};expensePreviews.set(previewMonth(data),group);}
      group.items.set(key,{cents,confirmed:false,card:job.cardExpense===true});previewRevision++;
    }
    const item=group?.items.get(key);if(!item)return;
    if(job.phase==='error'){group.items.delete(key);previewRevision++;if(!group.items.size)expensePreviews.delete(month);}
    if(job.phase==='confirmed' && !item.confirmed){item.confirmed=true;previewRevision++;}
    rememberCardPreview(month,group);
    document.dispatchEvent(new Event('budget-plan-balance'));
  }
  window.expensePreview={
    revision:()=>previewRevision,
    verify(data){if(!data.isClosedMonth)checkCardPreview(data,[],false);},
    base(data){
      const g=previewGroup(previewMonth(data),data);
      if(!g || g.legacy || !g.items.size)return null;
      const anchor=previewAnchor(data);
      // Old sessions have no expense baseline. Prefer confirmed funds until
      // the ledger check reconstructs the pending preview by message ID.
      if(!Number.isSafeInteger(g.anchor) || anchor===null)return null;
      return g.base+(anchor-g.anchor)-Array.from(g.items.values()).reduce((sum,i)=>sum+i.cents,0);
    },
    settle(data,revision){
      const month=previewMonth(data),g=expensePreviews.get(month);
      if(g && revision===previewRevision && Array.from(g.items.values()).every(i=>i.confirmed && !i.card)){
        expensePreviews.delete(month);previewRevision++;
      }
    }
  };
  function recordAssignment(job){
    localStorage.setItem(assignmentPrefix+jobKey(job),JSON.stringify(job));
    trackPreview(job);
    if(job.phase==='confirmed' && typeof diagnosticRecord==='function' && Number.isFinite(job.startedAt))
      diagnosticRecord('milestone','assignment-confirmed',Date.now()-job.startedAt,true,0);
    window.dispatchEvent(new CustomEvent(assignmentEvent,{detail:{key:jobKey(job),phase:job.phase}}));
  }
  function assignmentGuard(data,req){
    const row=data.rows.find(r=>r.key===req.key);
    const targets=(req.parts||[req]).filter(p=>p.targetManualKey).map(p=>{
      const t=data.existingRows.find(x=>x.key===p.targetManualKey);
      return t && [t.key,t.sheet,t.month,t.label,t.sectionName];
    });
    return JSON.stringify([row && [row.key,row.amountCents,row.date,row.currency,row.accountLabel,row.assignmentEpoch||0,
      row.decision||null,!!row.bridgeArchived,!!row.postedEvidence,!!row.bridgeBlocked,!!row.targetNeedsReview],targets]);
  }
  function submitAssignment(method,req,row,data,editorDraft){
    if(row.internalTransfer)throw Error(row.internalTransfer);
    if (row.postedEvidence?.status==='SETTLED_OWN_TRANSFER') throw Error(ownTransferCaption);
    if (row.postedEvidence?.status==='SETTLED_ENTRUSTED_TRANSFER') throw Error('Przelew jest już rozliczony jako przekazanie środków powierzonych.');
    if (row.postedEvidence?.status==='SETTLED_CASH_WITHDRAWAL') throw Error('Wypłata jest już ujęta jako gotówka.');
    if (row.bridgeBlocked==='TRADE_REPUBLIC_TRANSFER') throw Error('To zasilenie Trade Republic.');
    const prev=storedAssignment(req.key);
    if(prev && prev.phase!=='error')throw Error('Ten wydatek już czeka na potwierdzenie.');
    const job={id:crypto.randomUUID(),method,request:req,label:row.description,phase:'ready',
      previewEligible:!row.decision&&!row.postedEvidence&&!row.bridgeBlocked&&!row.bridgeArchived&&!row.targetNeedsReview && row.currency==='PLN' &&
        (method==='ASSIGN_V1'||['EXISTING_ROW','NEW_ROW','MULTI_SPLIT'].includes(req.action)),
      cardExpense:isCardExpense(row,req),previewCents:row.amountCents,previewDate:row.date,guard:assignmentGuard(data,req),editorDraft,startedAt:Date.now()};
    if(method==='ebQueueReviseDev' && req.action==='NEW_ROW' && /^T12\s/.test(req.sheetName) &&
       ['BIRTHDAYS','CHRISTMAS','OTHER_GIFTS','XTB_GIFTS','MONDELEZ_GIFTS'].includes(req.t12Section) &&
       row.accountLabel==='R2' && row.currency==='PLN' && !row.ikzeMail && /^(external-mail|bank-n26)\|/.test(req.key) &&
       (row.mailDebit || row.externalDebit || req.key.startsWith('bank-n26|'))){
      job.request={...req,freshGiftPurchase:{date:row.date,amountCents:row.amountCents}};
    }
    if(row.freshCardPurchase){
      job.request={...req,freshCardPurchase:{date:row.date,amountCents:row.amountCents,targets:JSON.parse(job.guard)[1]}};
    }
    if(method==='pkDecideDevV1' && row.accountLabel==='R1' && row.currency==='PLN' &&
       /^alerty24-queue\|[a-f0-9]{16}$/.test(req.key) && Array.isArray(req.parts) &&
       !row.decision && !row.postedEvidence && !row.bridgeArchived && !row.bridgeBlocked && !row.targetNeedsReview){
      const [expense,targets]=JSON.parse(job.guard);
      if(!expense || targets.some(target=>!target))throw Error('Odśwież zmienioną pozycję podziału.');
      job.request={...job.request,operationId:job.id,splitGuard:[expense,targets.map(
        ([key,sheet,month,label,section])=>[key,sheet,month,label,section||'']
      )]};
    }
    if(method==='pkDecideDevV1' && row.accountLabel==='R2' && !row.ikzeMail && /^(bank-n26|external-mail)\|/.test(req.key) &&
       Array.isArray(req.parts) && req.parts.every(p=>p.mode==='EXISTING_ROW')){
      r2SplitTargets(req,row,data);
      job.r2Split=true;job.previewEligible=!row.decision&&!row.postedEvidence&&!row.bridgeBlocked&&!row.bridgeArchived&&!row.targetNeedsReview;
    }
    if(method==='ASSIGN_V1' && (row.externalDebit||row.mailDebit) && !row.decision && !row.postedEvidence){
      const parts=[{mode:'EXISTING_ROW',sheetName:req.sheetName,targetManualKey:req.targetManualKey,amountCents:row.amountCents}];
      job.request={...req,parts};
      r2SplitTargets(job.request,row,data,true);
      job.r2Split=true;job.externalDebit=true;
      const target=data.existingRows.find(t=>t.key===req.targetManualKey);
      if(target?.sectionName && data.r2PositionSections?.has(positionSectionKey(target.sheet,target.month,target.sectionName)))
        job.positionScope={sheet:target.sheet,month:target.month,sectionName:target.sectionName};
    }
    if(method==='ASSIGN_V1' && row.ikzeMail && BudgetPicker.ikzeOptions(data.existingRows,row).some(o=>o.target.key===req.targetManualKey)) {
      job.ikzeSaving=true; job.previewEligible=false;
    }
    recordAssignment(job);
    runAssignment(req.key);
  }
  async function deliverAssignment(key){
    const job=storedAssignment(key);
    if(!job || ['error','confirmed'].includes(job.phase) || window.budgetViewerRole!=='owner' || !navigator.onLine)return;
    if(job.retryAt>Date.now())return;
    const quick=job.method==='ASSIGN_V1';
    if(job.r2Split){await deliverR2Split(job);return;}
    if(job.ikzeSaving){await deliverIkze(job);return;}
    const range=quick?queueRange:formSheet;
    try{
      if(job.phase==='ready'){
        if(job.method==='krSaveDEV' && (!token || Date.now()>=expires))return;
        const guardedRow=JSON.parse(job.guard||'null')?.[0];
        if(job.retryCardSplit){
          const current=await phoneQueue();
          if(!current.data.revision || !current.pending.some(row=>row.key===key) ||
             assignmentGuard(current.data,job.request)!==job.guard){
            job.phase='error';job.message='Zmienił się wydatek lub wybrana pozycja. Sprawdź zapisany podział.';
            recordAssignment(job);return;
          }
          job.request.revision=current.data.revision;
        }
        if(['R1','R2','R4'].includes(guardedRow?.[4])){
          const reserved=await stopReservedAssignment(key,'outgoing');
          if(reserved){job.phase='error';job.message=reserved;recordAssignment(job);return;}
        }
        if(guardedRow?.[4]==='R2' && (quick || ['pkDecideDevV1','ebQueueReviseDev'].includes(job.method)) && !guardedRow[6] && !guardedRow[8]){
          const evidence=await postedR2Payments([{...job.request,description:job.label,accountLabel:guardedRow[4],amountCents:guardedRow[1],date:guardedRow[2],currency:guardedRow[3]}]);
          if(evidence.possibleRepeats.has(key)){job.phase='error';job.message='Oczekuje na uzgodnienie z wpłatą XTB z maila.';recordAssignment(job);return;}
          if(evidence.has(key)){
            job.phase='confirmed';recordAssignment(job);window.dispatchEvent(new Event('budget-assignment-saved'));return;
          }
        }
        if(job.request.freshCardPurchase){
          const current=await readPhoneQueue();
          const row=current.pending.find(r=>r.key===key);
          if(!row || row.accountLabel!=='R1' || row.currency!=='PLN' ||
             row.amountCents!==guardedRow[1] || row.date!==guardedRow[2]){
            if(current.transferEvidence.partial || current.data.creditReadFailed)return;
            job.phase='error';job.message='Zakup zmienił stan. Sprawdź historię przed przypisaniem.';recordAssignment(job);return;
          }
        }
        const legacyRollover=!!window.budgetYearFallback;
        if(legacyRollover){
          if(!legacyCardAssignment(job)){
            job.phase='error';job.message='Zapis wstrzymany – ta operacja nie należy do kolejki karty z 2026 r.';recordAssignment(job);return;
          }
          // Check physical receipts and the original target immediately before
          // dispatch, also after a reconnect or a reopened app.
          const fresh=await readPhoneQueue();
          const receipt=fresh.byKey?.get(key);
          const booked=fresh.rows.find(r=>r.key===key&&r.date===job.request.date&&r.amountCents===job.request.amountCents&&r.accountLabel==='R1'&&/^POSTED_TEST(?:_|$)/.test(r.postedEvidence?.status||''));
          if(booked || (receipt?.result==='OK' && ['key','date','amountCents','sheetName','targetManualKey'].every(f=>receipt.request?.[f]===job.request[f]))){
            job.phase='confirmed';recordAssignment(job);window.dispatchEvent(new Event('budget-assignment-saved'));return;
          }
          if(!fresh.pending.some(r=>r.key===key&&!r.internalTransfer&&!r.tradeTransfer&&!r.ownCardTransfer) ||
             assignmentGuard(fresh.data,job.request)!==job.guard){
            job.phase='error';job.message='Stan operacji się zmienił. Sprawdź historię lub wybierz kategorię ponownie.';recordAssignment(job);return;
          }
        }
        job.phase='sending';recordAssignment(job);
        const values=quick?[job.method,job.id,JSON.stringify(job.request)]:[job.id,job.method,JSON.stringify([job.request])];
        const path=range(quick?'A2:D':'A:C')+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS';
        const options={method:'POST',body:JSON.stringify({values:[values]})};
        if(legacyRollover)invalidateReadFlights();
        const res=legacyRollover
          ? await diagnosticMeasure('sheets-write',()=>sheetRequest('https://sheets.googleapis.com/v4/spreadsheets/'+testFileId+'/values/'+path,options,job))
          : await queueSheets(path,options);
        job.row=Number(res.updates?.updatedRange?.match(/!A(\d+):/)?.[1]);
        job.phase='waiting';recordAssignment(job);
      }
      if(!job.row){
        const ids=(await queueSheets(range(quick?'B:B':'A:A'))).values||[];
        job.row=ids.findIndex(r=>r[0]===job.id)+1;
        if(job.row<2){
          if(Date.now()-job.startedAt>120000){
            if(job.method==='pkDecideDevV1' && job.request.splitGuard && job.request.operationId){
              // No form receipt was found. Resend the same guarded operation after reconnecting.
              job.phase='ready';job.startedAt=Date.now();recordAssignment(job);return;
            }
            job.phase='error';job.message='Brak potwierdzenia wysyłki. Sprawdź historię przed ponowieniem.';recordAssignment(job);
          }
          return;
        }
        job.phase='waiting';recordAssignment(job);
      }
      const cells=(await queueSheets(range('A'+job.row+':'+(quick?'D':'F')+job.row))).values?.[0]||[];
      if(cells[quick?1:0]!==job.id)return;
      const result=cells[3];
      if(!result)return;
      if(result==='RETRY_LOCK'){
        if(job.phase!=='serverWaiting'){job.phase='serverWaiting';recordAssignment(job);}
        return;
      }
      if(quick?/^Błąd/i.test(result):result==='ERROR'){
        job.message=quick?result:String(cells[5]||'Sprawdź wybrane pozycje.');
        const splitGuard=job.method==='pkDecideDevV1' && JSON.parse(job.guard||'null')?.[0];
        if(splitGuard?.[4]==='R1' && !splitGuard.slice(6).some(Boolean) &&
           Array.isArray(job.request.parts) && job.request.parts.length>=2 &&
           /^(?:Kolejka jest zajęta\.(?: Spróbuj ponownie\.)?|Lista zmieniła się\. Odśwież ją\.|STALE_REVISION)$/i.test(job.message.trim())){
          // Both responses reject the command before applying a decision. A lost
          // response keeps the original delivery ID in the waiting path above.
          job.lockRetries=(job.lockRetries||0)+1;
          job.retryAt=Date.now()+Math.min(60000,5000*2**Math.min(job.lockRetries-1,4));
          job.retryCardSplit=true;job.id=crypto.randomUUID();job.row=0;
          job.phase='ready';job.startedAt=job.retryAt;recordAssignment(job);return;
        }
        if(job.method!=='krSaveDEV' && !quick && !job.rebased && /STALE_REVISION|Lista zmieniła się/i.test(job.message)){
          const fresh=(await phoneQueue()).data;
          if(fresh.revision!==job.request.revision && assignmentGuard(fresh,job.request)===job.guard){
            job.id=crypto.randomUUID();job.request.revision=fresh.revision;job.row=0;
            job.phase='ready';job.rebased=true;job.startedAt=Date.now();recordAssignment(job);return;
          }
        }
        if(job.method==='ebQueueReviseDev' && job.request.operationId &&
           /^Kolejka jest zajęta\.(?: Spróbuj ponownie\.)?$/i.test(job.message.trim())){
          // The worker explicitly rejected this delivery. Keep its guarded operation ID on the next attempt.
          job.lockRetries=(job.lockRetries||0)+1;
          job.retryAt=Date.now()+Math.min(60000,5000*2**Math.min(job.lockRetries-1,4));
          job.id=crypto.randomUUID();job.row=0;job.phase='ready';job.startedAt=job.retryAt;
          recordAssignment(job);return;
        }
        if(job.method==='krSaveDEV' && /^Trwa inna operacja\.?$/i.test(job.message) && (job.lockRetries||0)<3){
          job.lockRetries=(job.lockRetries||0)+1;
          job.id=crypto.randomUUID();job.row=0;job.phase='ready';job.startedAt=Date.now();
          recordAssignment(job);return;
        }
        job.phase='error';
      }else{
        if(result!=='OK')return;
        job.phase='confirmed';
        lastEditorData=null;
      }
      recordAssignment(job);
      if(job.phase==='confirmed'){
        window.dispatchEvent(new Event('budget-assignment-saved'));
        if(job.method==='krSaveDEV')window.dispatchEvent(new Event('budget-manual-confirmed'));
      }
    }catch(error){
      // Keep the same receipt across network errors and app restarts.
      if(job.phase==='sending' && /HTTP (400|403|401)\b|Zapis wstrzymany/.test(error.message)){
        job.phase='error';job.message=error.message;recordAssignment(job);
      }
    }
  }
  function runAssignment(key){
    if(assignmentWork.has(key))return;
    const work=()=>deliverAssignment(key);
    const task=navigator.locks?navigator.locks.request(assignmentPrefix+key,{ifAvailable:true},lock=>lock&&work()):work();
    assignmentWork.set(key,task);
    task.finally(()=>assignmentWork.delete(key));
  }
  function resumeAssignments(){
    if(document.hidden || window.budgetViewerRole!=='owner')return;
    assignments().filter(j=>!['confirmed','error'].includes(j.phase)).forEach(j=>runAssignment(jobKey(j)));
  }
  // The 2027 queue has its own view and counter. Forward durable outbox
  // transitions there too, rather than waiting for the user to reopen it.
  window.addEventListener(assignmentEvent,event=>{
    if(/^alerty24-queue\|[a-f0-9]{16}$/.test(event.detail?.key||'')&&['confirmed','error'].includes(event.detail?.phase))
      window.budgetYearFallback?.assignmentProgress?.();
  });
  window.addEventListener('online',resumeAssignments);
  document.addEventListener('visibilitychange',resumeAssignments);
  setInterval(resumeAssignments,5000);
  function assignmentHost(caller){
    return window.budgetViewerRole==='owner' && activeForm?.isConnected &&
      activeForm.dataset.form==='expense-editor.html' && activeForm.contentWindow===caller;
  }
  window.expenseBackground={
    list(caller){return assignmentHost(caller)?assignments().filter(j=>j.method!=='krSaveDEV'):[];},
    submit(caller,method,req,row,data,editorDraft){
      if(!assignmentHost(caller)||!['pkDecideDevV1','ebQueueReviseDev'].includes(method))throw Error('Brak dostępu do zapisu.');
      submitAssignment(method,req,row,data,editorDraft);
      activeForm.dispatchEvent(new Event('assignment-enqueued'));
    }
  };
  function manualHost(caller){
    return window.budgetViewerRole==='owner' && activeForm?.isConnected &&
      activeForm.dataset.form==='manual-entry.html' && activeForm.contentWindow===caller;
  }
  const manualChoicesKey='budget-manual-choices-v1:'+testFileId;
  let manualPublished,manualChoices;
  function manualPickerChoices(saved,published){
    // Account labels are selectable even if Sheets throttles the balance read.
    // No synthetic balances, postings or transaction history.
    const accounts=[...(saved?.accounts||[])];
    for(const name of ['Julka','Millennium','Alior','Gotówka wspólna','Trade Republic · Ewa']){
      if(!accounts.some(a=>a.name===name))accounts.push({name});
    }
    const current=Array.isArray(published?.existingRows)&&Array.isArray(published?.expenseSheets)&&published.expenseSheets.length;
    if(!saved && !current)return null;
    const choices=saved?{...saved,accounts}:{accounts,expenseSheets:published.expenseSheets,existingRows:[]};
    return current?applyPublishedTargets(choices,published):choices;
  }
  function choicesFrom(data){
    return {accounts:data.accounts.map(a=>({name:a.name})),expenseSheets:data.expenseSheets,
      existingRows:data.existingRows.map(({key,label,sheet,month,sectionName,picker})=>({key,label,sheet,month,sectionName,picker}))};
  }
  function rememberChoices(data){
    manualChoices={time:Date.now(),choices:choicesFrom(data)};
    try{localStorage.setItem(manualChoicesKey,JSON.stringify(manualChoices));}catch{}
    return manualChoices.choices;
  }
  window.manualExpenses={
    async targets(caller,sheet,month){
      if(!manualHost(caller))throw Error('Brak dostępu do formularza.');
      // Refresh category membership on each explicit picker opening. Cached choices
      // can predate a new catalogue entry even when the published row is present.
      const catalog=await queueSheets(encodeURIComponent("'Katalog kategorii wydatków'!A2:F")+'?valueRenderOption=UNFORMATTED_VALUE');
      if(!Array.isArray(catalog.values))throw Error('Nie udało się odświeżyć kategorii.');
      expenseCatalog=BudgetPicker.catalogLookup(catalog.values);catalogReadAt=Date.now();
      const choices=await this.choices(caller);
      if(!manualHost(caller) || !choices)throw Error('Nie udało się odświeżyć pozycji.');
      return groupExpenseTargets({...choices}).existingRows.filter(row=>row.sheet===sheet && row.month===month);
    },
    async choices(caller){
      if(!manualHost(caller))throw Error('Brak dostępu do formularza.');
      let saved=manualChoices;
      try{saved=saved||JSON.parse(localStorage.getItem(manualChoicesKey));}catch{}
      if(saved?.choices && Date.now()-saved.time<86400000){
        return manualPickerChoices(saved.choices,manualPublished);
      }
      const immediate=manualPickerChoices(null,manualPublished);
      if(immediate)return immediate;
      // The worker retains completed reads. Reuse a verified response while the new read runs.
      const [methods,statuses]=await Promise.all(['B2:B','D2:D'].map(range=>queueSheets(formSheet(range))));
      const index=(methods.values||[]).findLastIndex((r,i)=>r[0]==='krGetDEV' && statuses.values?.[i]?.[0]==='OK');
      if(index<0 || !manualHost(caller))return null;
      const row=(await queueSheets(formSheet((index+2)+':'+(index+2)))).values?.[0];
      if(!row || row[1]!=='krGetDEV' || row[3]!=='OK' || !manualHost(caller))return null;
      const bytes=Uint8Array.from(atob(row.slice(5).join('')),c=>c.charCodeAt(0));
      const data=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
      if(!manualHost(caller))return null;
      const choices=choicesFrom(data);
      return manualPickerChoices(choices,manualPublished);
    },
    submit(caller,request,label){
      if(!manualHost(caller) || request.kind!=='WYDATEK')throw Error('Brak dostępu do zapisu.');
      const job={id:request.id,method:'krSaveDEV',request,label,previewEligible:true,previewCents:request.cents,phase:'ready',startedAt:Date.now()};
      const key=jobKey(job);
      if(!storedAssignment(key))recordAssignment(job);
      runAssignment(key);
    },
    list(caller){
      return manualHost(caller)?assignments().filter(j=>j.method==='krSaveDEV'):[];
    },
    reconcile(caller,rows){
      const posted=new Map(rows.filter(r=>r.kind==='WYDATEK' && r.budgetStatus==='POSTED_TEST_BUDGET' && !r.cancelled).map(r=>[r.id,r]));
      let recovered=false;
      for(const job of this.list(caller)){
        const row=posted.get(job.request.id);
        if(!row || row.date!==job.request.date || row.account!==job.request.account || row.cents!==job.request.cents)continue;
        if(job.phase!=='confirmed'){
          recordAssignment({...job,phase:'confirmed',message:''});
          recovered=true;
        }
        localStorage.removeItem(assignmentPrefix+jobKey(job));
      }
      if(recovered)window.dispatchEvent(new Event('budget-assignment-saved'));
    }
  };
  const planReceiptKey='budget-plan-pending-v1';
  const planDeliveryKey='budget-plan-delivery-v1';
  let activePlanSave;
  // Read values and the formula in one Sheets response. Apps Script can still return
  // a pre-migration snapshot, even after its row 49 formula has been replaced.
  async function verifyMonthlyFunds(data){
    if(!['owner','viewer'].includes(window.budgetViewerRole)||!token||Date.now()>=expires)
      throw Error('Sesja budżetu wygasła.');
    const month=Number(data.monthNumber),year=Number(data.year);
    if(!Number.isInteger(month)||month<1||month>12||!Number.isInteger(year))return null;
    const period=year+'-'+String(month).padStart(2,'0');
    const execution='Wykonanie '+year, column=String.fromCharCode(66+month);
    const salary='T1 Wynagrodzenia', salaryColumn=String.fromCharCode(65+month);
    const query=new URLSearchParams({fields:'sheets(properties(title),data(startRow,rowData(values(effectiveValue,userEnteredValue(formulaValue)))))'});
    for(const row of [4,26,44,49])query.append('ranges',"'"+execution+"'!"+column+row);
    if(data.isCurrentMonth && !data.isClosedMonth){
      for(const row of [3,6,16])query.append('ranges',"'"+salary+"'!"+salaryColumn+row);
    }
    const summaryPlan='Budżet ogólny '+year;
    query.append('ranges',"'"+summaryPlan+"'!"+column+'4:'+column+'39');
    query.append('ranges',"'"+execution+"'!"+column+'4:'+column+'44');
    const res=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+testFileId+'?'+query,
      {headers:{Authorization:'Bearer '+token},cache:'no-store',redirect:'error'});
    if(!res.ok)throw Error('Nie udało się odczytać źródła wolnych środków.');
    const {sheets}=await res.json();
    const cell=(title,row)=>sheets?.find(s=>s.properties?.title===title)?.data?.find(d=>d.startRow===row-1)?.rowData?.[0]?.values?.[0];
    const date=(title,row)=>{const v=cell(title,row)?.effectiveValue;return r2Day(v?.numberValue??v?.stringValue).slice(0,7);};
    const value=(title,row)=>cell(title,row)?.effectiveValue?.numberValue;
    const cents=v=>typeof v==='number' && Number.isFinite(v)?Math.round(v*100):null;
    if(date(execution,4)!==period)return null;
    const base=cents(value(execution,49)),flow=cents(value(execution,44)??0);
    const raw=cents(data.wolneSrodki);
    if(base===null||flow===null||raw===null||flow!==cents(data.financialFlows?.savings??0)||
       cents(value(execution,26)??0)!==cents(data.wydatki))return null;
    let forecast=0;
    if(data.isCurrentMonth && !data.isClosedMonth){
      if(date(salary,3)!==period)return null;
      const actual=cell(salary,6)?.effectiveValue;
      if(actual && !Number.isFinite(actual.numberValue) && actual.stringValue!=='')return null;
      if(!Number.isFinite(actual?.numberValue)){
        const planned=cell(salary,16)?.effectiveValue;
        if(planned && !Number.isFinite(planned.numberValue) && planned.stringValue!=='')return null;
        forecast=cents(planned?.numberValue??0);
      }
    }
    const formula=cell(execution,49)?.userEnteredValue?.formulaValue||'';
    const marked=formula.includes('N("BUDGET_OWN_TRANSFERS_NEUTRAL_V1")');
    const subtracts=new RegExp('-\\s*\\$?'+column+'\\$?44(?![0-9])','i').test(formula);
    if(marked===subtracts)return null;
    const neutral=base+forecast+(subtracts?flow:0);
    if(raw!==neutral && raw!==neutral-flow)return null;
    // Keep the legacy raw representation for releases sharing this disk cache.
    const summaryRows=title=>sheets?.find(s=>s.properties?.title===title)?.data?.find(d=>d.startRow===3 && d.rowData?.length>1)?.rowData;
    const monthSummary=BudgetPlan.readMonthSummary(data,summaryRows(summaryPlan),summaryRows(execution));
    return {...data,wolneSrodki:(neutral-flow)/100,fundsBasis:{version:1,cents:neutral,forecastCents:forecast},monthSummary};
  }

  window.budgetPlanApi = {
    async paymentDays(){
      if(window.budgetViewerRole!=='owner'||!token||Date.now()>=expires)throw Error('Sesja wygasła.');
      if(calendarRead?.session===token && Date.now()-calendarRead.time<60000)return calendarRead.rows;
      const session=token;
      const result=await queueSheets(encodeURIComponent("'Planowanie'!A2:M25")+'?valueRenderOption=UNFORMATTED_VALUE');
      if(session!==token||Date.now()>=expires||window.budgetViewerRole!=='owner')throw Error('Sesja wygasła.');
      calendarRead={session,time:Date.now(),rows:result.values};
      return result.values;
    },
    pending(){return JSON.parse(localStorage.getItem(planReceiptKey)||'null');},
    async read() {
      const rows=(await queueSheets(encodeURIComponent("'Decyzje budżetowe'!A2:B"))).values||[];
      const entries=new Map();
      const pending=this.pending();
      for(const [id,json] of rows){
        const entry=JSON.parse(json);entries.set(entry.id,entry);
        if(pending?.requestId===id && this.pending()?.requestId===id)localStorage.removeItem(planReceiptKey);
      }
      return {revision:rows.length,entries:[...entries.values()].filter(entry=>!entry.cancelled)};
    },
    async transferBreakdown(month){
      const ranges=["'Oszczednosci transfery DEV'!A2:F","'Trade Republic transfery TEST'!A2:I"];
      const res=await portfolioRequest('/values:batchGet?valueRenderOption=UNFORMATTED_VALUE&'+ranges.map(r=>'ranges='+encodeURIComponent(r)).join('&'));
      const [erste,tr]=res.valueRanges.map(range=>range.values||[]);
      const lines=[];
      function add(row,account){
        const date=r2Day(row[1]);
        if(date.slice(0,7)===month && typeof row[4]==='number' && row[4]!==0)
          lines.push({date,account,cents:Math.round(row[4]*100)});
      }
      for(const row of erste)if(row[0])add(row,'Erste oszczędnościowe');
      for(const row of tr)if(row[0] && (row[2]==='Erste R2'||row[3]==='Erste R2') &&
        !['W SALDZIE OTWARCIA R2','POZA R2'].includes(row[5])&&!/ANULOW/i.test(row[8]||''))add(row,'Trade Republic');
      return lines.sort((a,b)=>a.date.localeCompare(b.date));
    },
    async transfers() {
      const rows=(await queueSheets(encodeURIComponent("'Oszczednosci transfery DEV'!A2:F")+'?valueRenderOption=UNFORMATTED_VALUE')).values||[];
      return rows.filter(r=>/R2/.test(r[2])&&/R4/.test(r[3])).map(r=>{if(typeof r[1]==='number')r[1]=new Date((r[1]-25569)*86400000).toISOString().slice(0,10);return r;});
    },
    resume(request){
      const receipt=JSON.parse(localStorage.getItem(planDeliveryKey)||'null');
      return receipt?.requestId===request.requestId?this.save(request):null;
    },
    save(request,onQueued) {
      if(activePlanSave?.id===request.requestId)return activePlanSave.promise;
      const promise=this.deliver(request,onQueued).finally(()=>{
        if(activePlanSave?.id===request.requestId)activePlanSave=null;
      });
      activePlanSave={id:request.requestId,promise};return promise;
    },
    async deliver(request,onQueued) {
      const prior=this.pending();
      if(prior && prior.requestId!==request.requestId)throw Error('Najpierw sprawdź poprzedni zapis.');
      localStorage.setItem(planReceiptKey,JSON.stringify(request));
      let receipt=JSON.parse(localStorage.getItem(planDeliveryKey)||'null');
      if(receipt?.requestId!==request.requestId){
        const id=crypto.randomUUID();
        const res=await queueSheets(formSheet('A:C')+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{
          method:'POST',body:JSON.stringify({values:[[id,'budgetPlanV1',JSON.stringify([request])]]})});
        const row=Number(res.updates?.updatedRange?.match(/!A(\d+):C\d+$/)?.[1]);
        receipt={id,row,startedAt:Date.now(),requestId:request.requestId};
        localStorage.setItem(planDeliveryKey,JSON.stringify(receipt));
      }
      onQueued?.();
      try {
        const state=await waitForForm(receipt);
        if(this.pending()?.requestId===request.requestId)localStorage.removeItem(planReceiptKey);
        return state;
      }catch(error){
        if(error.confirmedRejection && this.pending()?.requestId===request.requestId)localStorage.removeItem(planReceiptKey);
        throw error;
      }
    }
  };
  const callBudgetFormQueued = async (caller, method, args) => {
    const frame=activeForm;
    if (!frame?.isConnected || caller!==frame.contentWindow || window.budgetViewerRole!=='owner' ||
        !formMethods[frame.dataset.form]?.includes(method)) throw Error('Brak dostępu do formularza.');
    const manualRefresh=method==='krRefreshDEV';
    if (manualRefresh) method = 'krGetDEV';
    if(method==='ebListSectionsDev' && frame.initialSplitData){
      const data=frame.initialSplitData;
      delete frame.initialSplitData;
      if(!refreshEditor)return data;
    }
    if ((method==='ebListSectionsDev' || method==='ebQueueListDev') && !refreshEditor) {
      const snapshot=await phoneQueue();
      if (lastEditorData && Date.parse(snapshot.stamp)<lastEditorData.time) {
        const neutral=r=>r.internalTransfer || r.bridgeBlocked==='SETTLED_OWN_TRANSFER';
        const settled=new Set(snapshot.rows.filter(neutral).map(r=>r.key));
        if(lastEditorData.data.rows.some(r=>neutral(r) && !settled.has(r.key)))return snapshot.data;
        await reconcileExpenseRows(lastEditorData.data.rows);
        return lastEditorData.data;
      }
      return snapshot.data;
    }
    if(['ebQueueReviseDev','pkDecideDevV1'].includes(method)){
      const reserved=await stopReservedAssignment(args[0]?.key,'outgoing');
      if(reserved)throw Error(reserved);
    }
    const write=formWrites.has(method);
    if (write && localStorage.getItem(receiptKey)) throw Error('Poprzedni zapis czeka na potwierdzenie. Wróć do formularza i sprawdź jego wynik.');
    const id=crypto.randomUUID();
    formNotice.textContent='';
    if (write) localStorage.setItem(receiptKey,JSON.stringify({id,startedAt:Date.now()}));
    const res=await queueSheets(formSheet('A:C')+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{
      method:'POST',body:JSON.stringify({values:[[id,method,JSON.stringify(args)]]})
    });
    const row=Number(res.updates?.updatedRange?.match(/!A(\d+):C\d+$/)?.[1]);
    if (!row || row<2 || res.updates.updatedRows!==1) throw Error('Brak potwierdzenia. Sprawdź historię przed ponowieniem.');
    const receipt={id,row};
    if(write)localStorage.setItem(receiptKey,JSON.stringify(receipt));
    try {
      let data;
      if (method === 'krGetDEV') {
        const previous=manualPublished;
        const targets=previous && !manualRefresh ? Promise.resolve(previous) :
          phoneQueue().then(snapshot=>snapshot.data,()=>previous);
        const [manual, published] = await Promise.all([waitForForm(receipt),targets]);
        if(!manualHost(caller))throw Error('Formularz zamknięty.');
        data=published?applyPublishedTargets(manual,published):manual;
        rememberChoices(data);
      } else {
        data = groupExpenseTargets(await waitForForm(receipt));
      }
      if(data?.revision && Array.isArray(data.rows) && Array.isArray(data.expenseSheets)){
        await reconcileExpenseRows(data.rows);
        lastEditorData={data,time:Date.now()};
      }
      if(method==='ebListSectionsDev')refreshEditor=false;
      if(method==='kzPostDevV1'){lastEditorData=null;refreshEditor=true;}
      if(write) { window.budgetDiagnosticMark('write-confirmed'); window.dispatchEvent(new Event('budget-assignment-saved')); }
      if(frame===activeForm)formNotice.textContent='';
      return data;
    }catch(error){if(frame===activeForm)formNotice.textContent=error.message;throw error;}
  };


  // Reuse a completed read, never a write. Saving still runs kzPreview/kzPost.
  const correctionReads = new Map();
  async function completedCorrectionRead(key) {
    const rows = (await queueSheets(formSheet('A2:E'))).values || [];
    const today = new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit',day:'2-digit'});
    for (let i=rows.length-1;i>=0;i--) {
      const [id,method,raw,status,stamp] = rows[i];
      // Any intervening mutation may invalidate the old allocation.
      if (formWrites.has(method)) return null;
      if (method!=='kzGetDevV1') continue;
      let args; try { args=JSON.parse(raw); } catch { continue; }
      if(args?.[0]?.key!==key) continue;
      if(status!=='OK' || !Number.isFinite(Date.parse(stamp)) ||
         today.format(new Date(stamp))!==today.format(new Date())) return null;
      const row=(await queueSheets(formSheet((i+2)+':'+(i+2)))).values?.[0] || [];
      if(row[0]!==id || row[3]!=='OK' || row[2]!==raw) return null;
      const bytes=Uint8Array.from(atob(row.slice(5).join('')),c=>c.charCodeAt(0));
      const data=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
      if(!data || !Array.isArray(data.current) || !Number.isSafeInteger(data.amountCents) || data.version === null || data.version === undefined) return null;
      return {...data,cachedReadAt:stamp};
    }
    return null;
  }
  window.callBudgetForm = async (caller,method,args) => {
    const frame=activeForm;
    if(!frame?.isConnected || caller!==frame.contentWindow || window.budgetViewerRole!=='owner' ||
       !formMethods[frame.dataset.form]?.includes(method)) throw Error('Brak dostępu do formularza.');
    if(method!=='kzGetDevV1') return callBudgetFormQueued(caller,method,args);
    const key=args?.[0]?.key;
    if(typeof key!=='string' || !key) throw Error('Brak identyfikatora zakupu.');
    if(correctionReads.has(key)) return correctionReads.get(key);
    const task=(async()=>{
      if(!args[0].fresh) {
        try {
          const prior=await completedCorrectionRead(key);
          if(prior) {if(frame===activeForm)formNotice.textContent='';return prior;}
        } catch (_) { /* A failed cache read falls back to the verified queue. */ }
      }
      return callBudgetFormQueued(caller,method,[{key}]);
    })();
    correctionReads.set(key,task);
    try {return await task;} finally {if(correctionReads.get(key)===task)correctionReads.delete(key);}
  };

  function settlementCandidates(state) {
    if(!state?.sources || !state.transferEvidence || state.transferEvidence.partial)return [];
    const debits=pendingExpenses(state).filter(row=>row.mailDebit && row.accountLabel==='R2');
    const credits=pendingIncome(state).filter(row=>row.incomeAliases?.length && row.account==='R2');
    return [...debits,...credits].filter(row=>(row.currency||'PLN')==='PLN' && !row.decision && !row.postedEvidence &&
      !row.internalTransfer && !row.tradeTransfer && !row.entrustedBank && !row.ownCardTransfer && !row.ikzeMail &&
      !row.cardCredit && !row.fx && !row.targetNeedsReview && !row.bridgeArchived && !row.bridgeBlocked);
  }

  // Read the balance, control formula and posting registers together. A phone
  // publication can predate a receipt or contain an alert not yet counted in R2.
  function compactParty(value){
    const text=String(value||'').replace(/^(Wydatek|Wpływ) z maila:\s*/i,'').trim();
    return /^ZUS Centrum Obsługi Świadczeń dla R\s*odzin\b/i.test(text)?'ZUS · Świadczenia dla rodzin':text;
  }
  function settlementPeriod() {
    const current=new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',timeZone:'Europe/Warsaw'}).format(new Date());
    return current;
  }
  function selectTransitForSettlement(state, rows, month, mainFormula, selectFormula) {
    const schema = 'SELECT_BALANCE_PROJECTION_V1';
    const headers = [schema, 'R3 model PLN', 'R3 source UTC', 'R3 source kind',
      'R2 own delta PLN', 'Own transit grosze', 'Proof JSON', 'Published UTC'];
    if (!headers.every((name, index) => rows[0]?.[index] === name)) return null;
    const [period, model, , , mainDelta, transit, rawProof, publishedAt] = rows[1] || [];
    if (period !== month || !Number.isSafeInteger(transit) || !transit ||
        !Number.isFinite(model) || !Number.isFinite(mainDelta) ||
        !Number.isFinite(Date.parse(publishedAt)) || Date.parse(publishedAt) > Date.now() ||
        !/\+'Transfery Select TEST'!E2$/i.test(mainFormula) ||
        selectFormula !== "='Transfery Select TEST'!B2") return null;
    let proof;
    try { proof = JSON.parse(rawProof); } catch { return null; }
    const evidence = state.transferEvidence;
    if (proof.schema !== schema || proof.month !== month ||
        !/^[A-Za-z0-9_-]{43}=?$/.test(proof.revision || '') ||
        proof.revision !== evidence?.ownAccountRevision || evidence.partial ||
        !Array.isArray(proof.reviews) || proof.reviews.length ||
        !Array.isArray(proof.proofs) || !proof.proofs.length ||
        new Set(proof.proofs).size !== proof.proofs.length ||
        !/^\d{4}-\d{2}-\d{2}$/.test(proof.opening?.day || '') ||
        !Number.isSafeInteger(proof.opening?.cents)) return null;
    const legs = (evidence.legs || []).filter(leg =>
      ['R2', 'R3'].includes(leg.from) && ['R2', 'R3'].includes(leg.to) && leg.from !== leg.to &&
      leg.date > proof.opening.day && leg.date.slice(0,7) === month);
    if (!legs.length || legs.some(leg => !proof.proofs.some(key => leg.ids.has(key))) ||
        proof.proofs.some(key => !legs.some(leg => leg.ids.has(key)))) return null;
    let mainCents = 0, selectCents = 0;
    for (const leg of legs) {
      if (!Number.isSafeInteger(leg.cents) || leg.cents <= 0 ||
          !['DBIT', 'CRDT'].includes(leg.direction)) return null;
      const signed = leg.direction === 'DBIT' ? -leg.cents : leg.cents;
      if (leg.account === 'R2') mainCents += signed;
      else if (leg.account === 'R3') selectCents += signed;
      else return null;
    }
    const saved = proof.model;
    if (!saved || !Number.isSafeInteger(saved.r3OtherDeltaCents) ||
        !Number.isSafeInteger(proof.pending?.unclassifiedR3Cents) ||
        saved.r2OwnDeltaCents !== mainCents || saved.r3OwnDeltaCents !== selectCents ||
        saved.r3Cents !== proof.opening.cents + selectCents + saved.r3OtherDeltaCents + proof.pending.unclassifiedR3Cents ||
        Math.round(model * 100) !== saved.r3Cents || Math.round(mainDelta * 100) !== mainCents ||
        proof.pending?.ownCents !== transit || transit !== mainCents + selectCents) return null;
    return {kind: 'transfer', label: 'Oczekiwanie na potwierdzenie drugiej strony przelewu przez Select', cents: transit};
  }
  async function settlementFromRegisters(state,candidates) {
    const month=settlementPeriod(),budget='Wykonanie '+month.slice(0,4), salary='T1 Wynagrodzenia', moves='Ruchy zewnętrzne R2 TEST';
    const column=String.fromCharCode(65+Number(month.slice(5)));
    const bookings='Automat konta R2 DEV', income='Księgowania wpływów TEST V4', cash='Alerty bankomatowe TEST';
    const query=new URLSearchParams({fields:'sheets(properties(title),data(startRow,rowData(values(effectiveValue,userEnteredValue/formulaValue))))'});
    const ranges=[[budget,'U28'],[budget,'U29'],[budget,'U47'],[salary,column+'3:'+column+'6'],[moves,'A2:G'],[bookings,'A2:A'],[income,'A2:A'],[cash,'A2:A']];
    if(state.transferEvidence?.ownAccountRevision)ranges.push(['Transfery Select TEST','A1:H2']);
    for(const [name,range] of ranges)
      query.append('ranges',"'"+name+"'!"+range);
    const result=await portfolioRequest('?'+query);
    const grid=(title,row)=>result.sheets?.find(sh=>sh.properties?.title===title)?.data?.find(g=>(g.startRow??0)===row-1);
    const cell=(title,row)=>grid(title,row)?.rowData?.[0]?.values?.[0];
    const value=c=>c?.effectiveValue?.numberValue??c?.effectiveValue?.stringValue;
    const control=cell(budget,47), raw=value(control);
    if(!Number.isFinite(raw))throw Error('Brak odczytu rozliczenia.');
    const readings={value:raw,items:[]};
    const formula=String(cell(budget,28)?.userEnteredValue?.formulaValue||'').replace(/\$/g,'');
    if(!/^=U44-\(O47-'Automat karty DEV'!B7\)$/i.test(String(control.userEnteredValue?.formulaValue||'').replace(/\$/g,'')))return readings;
    const selectRows=(grid('Transfery Select TEST',1)?.rowData||[]).map(row=>(row.values||[]).map(value));
    const selectFormula=String(cell(budget,29)?.userEnteredValue?.formulaValue||'').replace(/\$/g,'');
    const transit=selectTransitForSettlement(state,selectRows,month,formula,selectFormula);
    if(transit)readings.items.push(transit);
    if(!candidates.length)return readings;
    const salaryRows=grid(salary,3)?.rowData||[];
    const period=r2Day(value(salaryRows[0]?.values?.[0])).slice(0,7);
    const payroll=salaryRows[3]?.values?.[0];
    if(period!==month || !Number.isFinite(value(cell(budget,28))) ||
       !["'Ruchy zewnętrzne R2 TEST'!A2:A","'T1 Wynagrodzenia'!"+column+'3',"'T1 Wynagrodzenia'!"+column+'6','POSTED_TEST_R2','-cents',';0;cents'].every(
         term=>formula.replace(/,/g,';').includes(term)))return readings;
    if(![moves,bookings,income,cash].every(name=>grid(name,2)))return readings;
    const rows=name=>(grid(name,2).rowData||[]).map(r=>(r.values||[]).map(value));
    const recorded=new Set([...rows(bookings),...rows(income)].map(r=>r[0]));
    const atms=new Set(rows(cash).map(r=>r[0]));
    const movements=uniqueR2Movements(rows(moves));
    const notices=state.sources.notices;
    const bankId=v=>String(v||'').replace(/^bank-n26\|/,'');
    for(const m of movements){
      const [id,date,direction,cents,bank,mailMarker,bankMarker]=m;
      if(!/^[a-f0-9]{16}$/.test(id) || typeof date!=='string' || date.slice(0,7)!==period ||
          !['CRDT','DBIT'].includes(direction) || !Number.isSafeInteger(cents) || cents<=0 || atms.has(id) ||
          movements.some(other=>other!==m && (other[0]===id || (bank && bankId(other[4])===bankId(bank)))))continue;
      const matches=notices.filter(n=>n[0]===id);
      if(matches.length!==1)continue;
      const n=matches[0];
      if(r2Day(n[2])!==date || n[3]!=='RACHUNEK' || n[4]!==direction || n[5]!=='R2' ||
          n[6]!==cents || n[7]!=='PLN' || n[15]!==id)continue;
      const proof=n[13]==='POTWIERDZONE W API'?bankId(n[14]):'';
      if(proof && bank && proof!==bankId(bank))continue;
      const api=bankId(bank)||proof;
      if(api && notices.some(other=>other!==n && other[13]==='POTWIERDZONE W API' && bankId(other[14])===api))continue;
      const aliases=['external-mail|'+id,...(api?[api,'bank-n26|'+api]:[])];
      if(aliases.some(key=>recorded.has(key)))continue;
      const queue=candidates.filter(r=>aliases.includes(r.key) || r.incomeAliases?.some(key=>aliases.includes(key)));
      if(queue.length!==1)continue;
      const row=queue[0], debit=direction==='DBIT';
      if(row.date!==date || row.amountCents!==cents || (debit?!row.mailDebit:!row.incomeAliases?.length))continue;
      if(!debit){
        // U28 adds an external credit only while neither salary marker is present.
        const content=payroll?.userEnteredValue?.formulaValue||'';
        if(!payroll || !Number.isFinite(value(payroll)) || !mailMarker ||
          content.includes(mailMarker) || (bankMarker && content.includes(bankMarker)))continue;
      }
      readings.items.push({label:row.description||row.merchant||n[11],cents:debit?-cents:cents});
    }
    return readings;
  }

  function mountSettlementControl(root) {
    // showBudget checks getViewerRole on the server before installing this view.
    if (window.budgetViewerRole !== 'owner') return;
    const panel = document.createElement('details');
    panel.className = 'u47-control';
    panel.dataset.state = 'loading';
    panel.innerHTML = `<summary><span class="u47-title">Sprawdzanie rozliczenia…</span></summary>
      <div class="u47-result"><strong>—</strong></div><div class="u47-explanation"></div>
      <div class="u47-footer"><time></time><button type="button" aria-label="Odśwież kontrolę rozliczenia">Odśwież</button></div>`;
    root.append(panel);
    const amount = panel.querySelector('strong');
    const title = panel.querySelector('.u47-title');
    const time = panel.querySelector('time');
    const button = panel.querySelector('button');
    let dirty=false,nextSnapshot;
    async function read(event) {
      if(event)nextSnapshot=event.detail?.snapshot;
      if (button.disabled){dirty=true;return;}
      const supplied=nextSnapshot;nextSnapshot=null;
      dirty=false;
      button.disabled = true;
      panel.setAttribute('aria-busy','true');
      button.textContent = 'Odświeżanie…';
      try {
        let resolution,queue=supplied;
        try{
          queue ||= await phoneQueue();
          const candidates=settlementCandidates(queue);
          resolution=await settlementFromRegisters(queue,candidates);
        }catch{/* The raw control remains available if evidence cannot be read. */}
        if(!resolution){
          const range=encodeURIComponent("'Wykonanie "+settlementPeriod().slice(0,4)+"'!U47");
          const result=await queueSheets(range+'?valueRenderOption=UNFORMATTED_VALUE');
          resolution={value:result.values?.[0]?.[0],items:[]};
        }
        if(!Number.isFinite(resolution.value))throw Error('Brak kwoty');
        if(!panel.isConnected || dirty)return;
        const toCents=value=>Math.sign(value)*Math.round(Math.abs(value)*100);
        const firstResidual=toCents(resolution.value)-resolution.items.reduce((sum,item)=>sum+item.cents,0);
        // A posting can disappear from the queue just before Sheets recalculates U47.
        // Confirm a new difference after the previously fully explained balance once.
        // Do not net by matching amounts or conceal a difference that survives the reread.
        if(firstResidual!==0 && ['pending','ok'].includes(panel.dataset.state)){
          title.textContent='Sprawdzanie rozliczenia…';
          panel.dataset.state='loading';
          await new Promise(resolve=>setTimeout(resolve,1500));
          if(!panel.isConnected||dirty)return;
          try{
            const freshQueue=await phoneQueue();
            const check=await settlementFromRegisters(freshQueue,settlementCandidates(freshQueue));
            if(Number.isFinite(check?.value))resolution=check;
          }catch{/* Keep reporting the actual first reading if the retry failed. */}
        }
        if(!panel.isConnected || dirty)return;
        const cents=toCents(resolution.value);
        const pending=resolution.items.reduce((sum,item)=>sum+item.cents,0);
        const transfers=resolution.items.filter(item=>item.kind==='transfer').reduce((sum,item)=>sum+item.cents,0);
        const residual=cents-pending;
        const card=await readCardControl().catch(()=>null);
        if(!panel.isConnected||dirty)return;
        const cardStatus=card?.status||'unverified';
        const state=residual!==0||cardStatus==='difference'?'difference':resolution.items.length||cardStatus!=='ok'?'pending':'ok';
        Object.assign(panel.dataset,{raw:cents,explained:pending,assignments:pending-transfers,transfers,residual});
        if(state!==panel.dataset.state)panel.open=state==='difference';
        panel.dataset.state=state;
        const format=n=>(n/100).toLocaleString('pl-PL',{style:'currency',currency:'PLN',useGrouping:true});
        amount.textContent=format(residual!==0?residual:cardStatus==='difference'?card.residual:Math.abs(pending));
        const hasTransfer=resolution.items.some(item=>item.kind==='transfer');
        const hasAssignment=resolution.items.some(item=>item.kind!=='transfer');
        const pendingTitle=hasTransfer ? (hasAssignment?'Oczekujące rozliczenie operacji':'Oczekujące potwierdzenie transferu') : 'Oczekujące na przypisanie';
        title.textContent=residual!==0?'Różnica budżetu do wyjaśnienia':
          cardStatus==='difference'?'Budżet zgodny · karta do uzgodnienia':
          resolution.items.length?pendingTitle:
          cardStatus!=='ok'?'Budżet zgodny · karta do potwierdzenia':'✓ Rozliczenie zgodne';
        const explanation=panel.querySelector('.u47-explanation');
        explanation.replaceChildren();
        if(resolution.items.length){
          const line=text=>{const p=document.createElement('p');p.textContent=text;explanation.append(p);};
          line('Przed rozliczeniem · '+format(cents));
          for(const item of resolution.items)line((item.kind==='transfer'?'Transfer własny':item.cents<0?'Wydatek':'Wpływ')+' · '+compactParty(item.label||'R2')+' · '+format(item.cents));
          line('Pozostaje · '+format(residual));
        }
        const cardLine=text=>{const p=document.createElement('p');p.textContent=text;explanation.append(p);};
        cardLine('Różnica budżetu: '+format(residual));
        if(card?.modelCents!=null)cardLine('Karta – limit według alertów i rejestrów: '+format(card.modelCents));
        if(card?.bankCents!=null)cardLine('Karta – odczyt kontrolny Erste: '+format(card.bankCents)+(Number.isFinite(card.at)?' · '+new Date(card.at).toLocaleString('pl-PL',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Warsaw'}):''));
        if(card?.residual!=null)cardLine('Różnica karty względem ostatniego odczytu: '+format(card.residual));
        if(cardStatus==='unverified')cardLine('Kontrola karty wymaga aktualnego potwierdzenia bankowego; saldo z rejestrów nie jest nadpisywane.');
        const now = new Date();
        time.dateTime = now.toISOString();
        time.textContent = 'Odczyt ' + now.toLocaleString('pl-PL', {day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
      } catch(error) {
        panel.dataset.state = 'unknown';
        panel.open = true;
        title.textContent = error?.status===429?'Google ogranicza odczyty. Spróbuj za minutę':
          !navigator.onLine?'Brak połączenia. Rozliczenie nieodświeżone':'Nie udało się odświeżyć rozliczenia';
        if (time.dateTime) time.textContent = time.textContent.replace(/^Odczyt /,'Ostatni odczyt ');
      } finally {
        button.disabled = false;
        button.textContent = 'Odśwież';
        panel.setAttribute('aria-busy','false');
        panel.dispatchEvent(new Event('budget-control-rendered',{bubbles:true}));
        if(dirty && panel.isConnected)read();
      }
    }
    button.onclick = read;
    panel.addEventListener('refresh-settlement',read);
    read();
  }

  function installAssignmentView() {
    const original = window.openAssignments_;
    window.openAssignments_ = function() {
      if (window.budgetViewerRole !== 'owner') return;
      if (window.budgetYearFallback) {
        activeView_='assignments'; activeCategory_=null; setBudgetTab_('assignments');
        cleanupDetailSticky_();
        const root = document.getElementById('app');
        if (typeof window.budgetYearFallback.renderQueue==='function') window.budgetYearFallback.renderQueue(root);
        else {
          root.innerHTML='<section class="assignment-wrap"><h1>Przypisz transakcje</h1><p>Ręczne przypisywanie wstrzymane do potwierdzenia wykonania 2027. Nie dodawaj ponownie operacji z banku.</p><button class="back-button" type="button">Sprawdź dostęp do wykonania</button></section>';
          root.querySelector('button').onclick=()=>window.showMainDashboard();
        }
        window.scrollTo(0,0);
        return;
      }
      original();
      const root = document.querySelector('#app .assignment-wrap');
      if (!root) return;
      root.replaceChildren();
      function make(tag,text) {
        const el = document.createElement(tag);
        if (text != null) el.textContent = text;
        return el;
      }
      const head = make('h1','Przypisz wydatki'), status = make('p'), list = make('section');
      status.setAttribute('role','status');
      const tabs = make('div'), pendingTab = make('button','Do przypisania'), historyTab = make('button','Historia'), refresh = make('button','Odśwież');
      tabs.className='assignment-filters';tabs.append(pendingTab,historyTab,refresh);
      const advanced = make('div');
      const links = make('div'); links.className='assignment-links';
      async function openForm(file,title,selection) {
        const panel=make('section'), back=make('button','← Przypisz'), notice=make('p');
        const split=selection?.mode==='split',queueScroll=window.scrollY;
        const returnToQueue=()=>{
          if(!panel.isConnected)return;
          activeForm=null;formNotice=null;panel.remove();root.hidden=false;
          render(true);
          if(split)window.scrollTo(0,queueScroll);
          (list.querySelector('.pick-quick,.pick-open')||pendingTab).focus({preventScroll:true});
        };
        back.onclick=returnToQueue;notice.setAttribute('role','status');notice.className='form-return-status';
        root.hidden=true;root.after(panel);panel.className='assignment-wrap';panel.append(back,notice);formNotice=notice;
        if(split){window.scrollTo(0,0);back.focus({preventScroll:true});}
        const prior=localStorage.getItem(receiptKey);
        if(prior){
          notice.textContent='Sprawdzam poprzedni zapis…';
          try{await waitForForm(JSON.parse(prior));notice.textContent='Poprzedni zapis potwierdzony.';}
          catch(err){notice.textContent=err.message;}
        }
        if(!panel.isConnected)return;
        const frame=make('iframe');frame.title=title;frame.dataset.form=file;
        if(split && state?.pending.some(row=>row.key===selection.key) && Date.now()-Date.parse(state.stamp)<120000)
          frame.initialSplitData=state.data;
        const formURL=new URL('./'+file,location.href);
        if(selection){formURL.hash=new URLSearchParams(selection.mode?{entryKey:selection.key,entryMode:selection.mode,entryLabel:selection.label||'',entrySheet:selection.sheet||'',entrySection:selection.sectionName||'',entryType:selection.clothingType||'',entryPerson:selection.person||''}:{newClothingKey:selection.key}).toString();}
        frame.src=formURL.href;
        frame.style.cssText='display:block;width:100%;height:calc(100dvh - 175px);min-height:320px;border:0';
        if(file==='manual-entry.html')manualPublished=state?.data;
        if(selection)frame.addEventListener('assignment-enqueued',()=>queueMicrotask(returnToQueue),{once:true});
        activeForm=frame;panel.append(frame);
      }
      const expenseTools=[];
      for (const [file,title] of [['expense-editor.html','Podział, nowa pozycja lub korekta'],['manual-entry.html','Dodaj wydatek ręcznie']]) {
        const btn=make('button',title);btn.type='button';btn.onclick=()=>openForm(file,title);links.append(btn);
        expenseTools.push(btn);
      }
      const addEuro=make('button','Dodaj operację w EUR');
      addEuro.type='button';
      addEuro.onclick=()=>RevolutEUR.entryForm(revolutApi,fxSaved,income?'Wpływ':'Wydatek');
      const interest=make('button','Odsetki od oszczędności');
      interest.type='button';interest.onclick=()=>openInterestForm(fxSaved);
      links.append(addEuro,interest);
      const modes=make('div'), expenses=make('button','Wydatki'), incomes=make('button','Wpływy');
      modes.className='assignment-modes';modes.setAttribute('role','group');modes.setAttribute('aria-label','Rodzaj operacji');
      modes.append(expenses,incomes); advanced.append(links);root.append(head);
      mountSettlementControl(root);
      const historySearch=make('input');
      historySearch.type='search';historySearch.hidden=true;historySearch.className='expense-history-search';
      historySearch.placeholder='Szukaj sklepu, pozycji lub kwoty';historySearch.setAttribute('aria-label',historySearch.placeholder);
      let searchFrame;
      const searches=['',''];
      historySearch.oninput=()=>{
        searches[Number(income)]=historySearch.value;
        cancelAnimationFrame(searchFrame);
        searchFrame=requestAnimationFrame(()=>{if(history && root.isConnected)render();});
      };
      root.append(modes,tabs,historySearch,list,status,advanced);
      function fxSaved(message){
        status.textContent=message;
        window.dispatchEvent(new Event('budget-assignment-saved'));
      }
      const progressNote=make('p');
      progressNote.className='assignment-progress';
      progressNote.setAttribute('role','status');list.before(progressNote);
      let confirmationUntil=0, confirmationTimer;
      function progress(){
        if(income){progressNote.replaceChildren();return;}
        const jobs=assignments();
        const waiting=jobs.filter(j=>!['error','confirmed'].includes(j.phase));
        progressNote.replaceChildren();
        if(waiting.length)progressNote.append(make('span',(navigator.onLine?'Trwa zapis · ':'Czeka na połączenie · ')+waiting.length));
        if(waiting.some(job=>job.phase==='serverWaiting'))progressNote.append(make('p','Serwer ponowi zapis. Możesz zamknąć aplikację.'));
        if(!waiting.length && Date.now()<confirmationUntil)progressNote.append(make('span','✓ Zapisano wybór'));
        const data=typeof dashboardData==='undefined'?null:dashboardData;
        if(data && window.expensePreview.base(data)!==null){
          const preview=BudgetPlan.available(data);
          if(preview!==null && !history && !pendingPostings(state||{}).length && waiting.length)progressNote.append(make('small','Po przypisaniu · '+formatPLN(preview)));
        }
        for(const j of jobs.filter(j=>j.phase==='error')){
          const line=make('p','Do sprawdzenia · '+j.label+' · '+j.message+' ');
          const review=make('button','Sprawdź');
          review.onclick=()=>j.method==='krSaveDEV'?openForm('manual-entry.html','Sprawdź wydatek ręczny'):openForm('expense-editor.html','Sprawdź przypisanie',{key:j.request.key,mode:'restore'});
          line.append(review);progressNote.append(line);
        }
        if(state && !income)pendingTab.textContent='Do przypisania · '+pendingExpenses(state).length;
      }
      function onJobChanged(event){
        if(!progressNote.isConnected){window.removeEventListener(assignmentEvent,onJobChanged);clearTimeout(confirmationTimer);return;}
        const phase=event.detail?.phase;
        if(phase==='confirmed'){
          confirmationUntil=Date.now()+3500;
          clearTimeout(confirmationTimer);confirmationTimer=setTimeout(progress,3600);
        }
        // The row already left the editable list at 'ready'. Keep adjacent forms intact.
        if(phase==='sending' || phase==='waiting' || phase==='serverWaiting'){
          progress();return;
        }
        if(state && !income && !history && phase){
          render(true);
        }else progress();
        if(state)showExpenseCount(state);
      }
      window.addEventListener(assignmentEvent,onJobChanged);
      let confirmedTimer;
      function onConfirmed(event){
        clearTimeout(confirmedTimer);
        const seq=++generation;
        const snapshot=event.detail?.snapshot;
        // Only coalesce view reads. Financial commands and receipts stay independent.
        if(snapshot)refreshConfirmed(seq,snapshot);
        else confirmedTimer=setTimeout(()=>refreshConfirmed(seq),60);
      }
      function refreshConfirmed(seq,snapshot){
        if(seq!==generation)return;
        if(!root.isConnected || !root.contains(progressNote)){window.removeEventListener('budget-assignment-saved',onConfirmed);return;}
        root.querySelector('.u47-control')?.dispatchEvent(new CustomEvent('refresh-settlement',{detail:{snapshot}}));
        const read=snapshot?Promise.resolve(snapshot):phoneQueue();
        read.then(next=>{
          if(seq!==generation || !root.isConnected || !root.contains(progressNote) || olderQueue(next,state))return;
          state=next;render(true);followPosting(next);refreshExpenseCount(next);
        }).catch(()=>{});
      }
      window.addEventListener('budget-assignment-saved',onConfirmed);
      let income=false;
      function reportView(){
        if(!root.isConnected || root.hidden)return;
        const panel=root.querySelector('.u47-control');
        const number=el=>{const m=el.textContent?.match(/ · (\d+)$/);return m?Number(m[1]):null;};
        clientView.queue(income?'PRZYPISZ_WPŁYWY':'PRZYPISZ_WYDATKI',state?.stamp,number(pendingTab),number(historyTab),panel);
      }
      root.addEventListener('budget-control-rendered',reportView);
      function switchMode(next) {
        if(saving || next===income)return;
        income=next;history=false;
        historySearch.value=searches[Number(income)];
        historySearch.placeholder=income?'Szukaj wpływu, konta lub kwoty':'Szukaj sklepu, pozycji lub kwoty';
        historySearch.setAttribute('aria-label',historySearch.placeholder);
        head.textContent=income?'Przypisz wpływy':'Przypisz wydatki';
        incomes.setAttribute('aria-pressed',String(income));expenses.setAttribute('aria-pressed',String(!income));
        for(const btn of expenseTools)btn.hidden=income;
        if(state)render();
        if(!state || Date.now()-Date.parse(state.stamp)>120000)reload();
      }
      incomes.onclick=()=>switchMode(true);expenses.onclick=()=>switchMode(false);
      expenses.setAttribute('aria-pressed','true');incomes.setAttribute('aria-pressed','false');
      let state, history=false, saving=false, generation=0, fxWrites=0;
      function onFxBusy(busy){fxWrites+=busy?1:-1;}
      const creditChoices = new Map();
      let focusedKey, focusedIndex=0;
      function focusExpense(rows){
        if(!rows.length){focusedKey=null;focusedIndex=0;return [];}
        const same=rows.findIndex(row=>row.key===focusedKey);
        focusedIndex=same>=0?same:Math.min(focusedIndex,rows.length-1);
        focusedKey=rows[focusedIndex].key;
        const nav=make('nav');nav.className='expense-pager';nav.setAttribute('aria-label','Wydatki do przypisania');
        const position=make('span',(focusedIndex+1)+' z '+rows.length);
        nav.append(position);
        if(rows.length>1){
          for(const [step,label,arrow] of [[-1,'Poprzedni wydatek','‹'],[1,'Następny wydatek','›']]){
            const b=make('button',arrow);b.type='button';b.setAttribute('aria-label',label);
            b.disabled=!rows[focusedIndex+step];
            b.onclick=()=>{focusedKey=rows[focusedIndex+step].key;render();list.querySelector('article strong')?.focus({preventScroll:true});};
            nav.append(b);
          }
        }
        list.append(nav);
        return [rows[focusedIndex]];
      }
      function renderBankAlertArchive() {
        const previous = root.querySelector('.account-notice-list');
        const keepOpen = previous?.open && previous.dataset.direction === (income ? 'CRDT' : 'DBIT');
        previous?.remove();
        if (!history) return;
        const direction = income ? 'CRDT' : 'DBIT';
        const notices = (state.data.bridge?.accountNoticesTEST || []).filter(row => row.direction === direction);
        if (!notices.length) return;
        const section = make('details'), body = make('div');
        section.className = 'account-notice-list';
        section.dataset.direction = direction;
        section.append(make('summary','Archiwum alertów bankowych'),body);
        let limit = keepOpen ? Number(previous.dataset.limit) || 10 : 10;
        function show() {
          if (!section.open) return;
          body.replaceChildren();
          notices.sort((a,b)=>String(b.received || b.date).localeCompare(String(a.received || a.date)));
          for (const row of notices.slice(0,limit)) {
            const card = make('article');
            card.className = 'phone-expense';
            card.append(make('strong',row.label));
            if (row.currency === 'PLN' && Number.isSafeInteger(row.amountCents) && row.amountCents > 0)
              card.append(make('b',formatPLN(row.amountCents/100)));
            card.append(make('small',row.date));
            body.append(card);
          }
          section.dataset.limit = String(limit);
          if (limit < notices.length) {
            const older = make('button','Pokaż starsze alerty');
            older.type = 'button';
            older.onclick = () => { limit += 10; show(); };
            body.append(older);
          }
        }
        section.ontoggle = show;
        section.open = !!keepOpen;
        list.after(section);
      }
      function tradeFundingPanel() {
        const panel=make('details'), summary=make('summary','Zasilenia Trade Republic');
        panel.className='phone-expense'; panel.append(summary);
        panel.ontoggle=async()=>{
          if (!panel.open || panel.childElementCount>1) return;
          const body=make('div'), message=make('small','Wczytywanie…');panel.append(body);body.append(message);
          try {
            const receipts=(await queueSheets(trLabelsRange)).values||[];
            const entries=state.transfers.filter(e=>e.cents>0 && e.phase!=='cancelled');
            for(const row of state.rows){
              if(row.bridgeBlocked!=='TRADE_REPUBLIC_TRANSFER')continue;
              const entry=identifyTradeTransfer(row,entries);
              if(entry && entry.phase!=='cancelled' && !entries.some(e=>e.aliases.has(entry.id)))entries.push(entry);
            }
            body.replaceChildren();
            if (!entries.length) body.append(make('p','Brak zasileń.'));
            for(const entry of entries.sort((a,b)=>b.date.localeCompare(a.date))){
              const label=make('label'), select=make('select'), status=make('small');
              status.setAttribute('role','status');
              const amount=(entry.cents/100).toLocaleString('pl-PL',{style:'currency',currency:'PLN'});
              if(entry.manualTrade){
                body.append(make('p',entry.date+' · Trade Republic · Ewa · '+amount));
                continue;
              }
              label.append(make('span',entry.date+' · '+entry.account+' · '+amount+(entry.card?' · zasilenie kartą':'')),select);
              for(const [val,name] of [['','Bez oznaczenia'],['Moje środki','Moje środki'],['Dla taty','Dla taty']])select.add(new Option(name,val));
              let previous=receipts.filter(r=>entry.aliases.has(r[0])).pop()?.[1]||'';
              select.value=previous;
              select.onchange=async()=>{
                const value=select.value;select.disabled=true;status.textContent='Zapisuję…';
                try {
                  const receipt=await queueSheets(trLabelsRange+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{
                    method:'POST',body:JSON.stringify({values:[[entry.id,value||'']]})
                  });
                  if(receipt.updates?.updatedRows!==1)throw Error('Brak potwierdzenia zapisu.');
                  previous=value;status.textContent='Zapisano';
                }catch(err){select.value=previous;status.textContent='Zapis wymaga sprawdzenia. Otwórz historię ponownie.';}
                finally{select.disabled=false;}
              };
              body.append(label,status);
            }
          }catch(err){body.textContent='Nie udało się odczytać zasileń. Odśwież historię.';}
        };
        return panel;
      }
      function renderCardReviews(){
        const reviews=state.data.bridge?.openCardReviews||[];
        if(income || history || !reviews.length)return;
        const panel=make('details');
        panel.open=true;
        panel.append(make('summary','Płatności kartą do uzgodnienia · '+reviews.length));
        for(const row of reviews){
          const amount=new Intl.NumberFormat('pl-PL',{style:'currency',currency:'PLN'}).format(row.amountCents/100);
          panel.append(make('p',row.date+' · '+amount+' · '+row.reason));
        }
        panel.append(make('small','Aplikacja sprawdza te wcześniejsze autoryzacje w kolejnych odczytach banku.'));
        list.append(panel);
      }
      function render(keepEditors=false) {
        if (!state || !root.isConnected) return;
        queueMicrotask(reportView);
        const editors=keepEditors && !income && !history
          ? new Map(Array.from(list.querySelectorAll('[data-expense-key]'),card=>[card.dataset.expenseKey,card])) : new Map();
        const incomeEditors=income && !history
          ? new Map(Array.from(list.querySelectorAll('[data-fx-income]'),card=>[card.dataset.fxIncome,card])) : new Map();
        list.replaceChildren();
        renderCardReviews();
        if(state.noticeConflicts)list.append(make('p','Sprzeczne kopie alertów bankowych wymagają uzgodnienia: '+state.noticeConflicts+'.'));
        if(state.transferEvidence?.partial)list.append(make('p','Historia przelewów własnych jest częściowa. Wybierz „Odśwież”, aby pobrać najnowsze potwierdzenia.'));
        if(state.fxReadFailed)list.append(make('p','Nie udało się odczytać operacji w EUR. Wybierz „Odśwież”.'));
        if(history && state.fxRows?.some(r=>r.type.includes('→'))){
          const swaps=make('details');swaps.append(make('summary','Wymiany walut'));
          const exchanges=state.fxRows.filter(r=>r.type.includes('→')).reverse().sort((a,b)=>b.date.localeCompare(a.date)||b.time.localeCompare(a.time));
          for(const swap of exchanges){
            const fmt=(value,currency)=>value.toLocaleString('pl-PL',{style:'currency',currency,signDisplay:'always'});
            swaps.append(make('p',swap.date+' · '+swap.account+' · '+swap.type+' · '+fmt(swap.eur,'EUR')+' / '+fmt(swap.pln,'PLN')));
          }
          list.append(swaps);
        }
        renderBankAlertArchive();
        historySearch.hidden=!history;
        if(income){progress();renderIncome(incomeEditors);return;}
        if(history)list.append(tradeFundingPanel());
        const pending = new Set(state.pending);
        const processing = new Set(pendingPostings(state));
        const saved = state.rows.filter(r=>!pending.has(r) && !processing.has(r));
        pendingTab.textContent='Do przypisania · '+pending.size;
        historyTab.textContent='Historia · '+saved.length;
        pendingTab.setAttribute('aria-pressed',String(!history));historyTab.setAttribute('aria-pressed',String(history));
        const query=BudgetPicker.fold(historySearch.value);
        const targets=history || processing.size ? new Map((state.data.existingRows||[]).map(t=>[t.key,t])) : new Map();
        const visible=history?saved.filter(row=>historyMatches(row,query,targets)):pendingExpenses(state);
        progress();
        if(!history && processing.size){
          const group=make('details');group.className='compact-pending';
          group.append(make('summary','W trakcie · '+processing.size));
          group.open=!!root.showProcessing;
          group.ontoggle=()=>{if(group.isConnected)root.showProcessing=group.open;};
          list.append(group);
          for(const row of processing){
            const card=make('article');card.className='phone-expense';card.dataset.postingKey=row.key;
            const decision=row.decision || state.byKey.get(row.key)?.request || storedAssignment(row.key)?.request || {};
            card.append(make('strong',row.description),make('b',formatPLN(row.amountCents/100)),
              make('small',[row.date,row.accountLabel||row.account].filter(Boolean).join(' · ')),
              make('p',expensePostingMessage(state,row)));
            const target=targets.get(decision.targetManualKey);
            const selected=[decision.sheetName||target?.sheet,decision.budgetSection||target?.sectionName,
              decision.description||target?.label].filter(Boolean).join(' → ');
            if(selected)card.append(make('small',selected));
            card.setAttribute('role','status');
            if(row.targetNeedsReview||row.bridgeBlocked||expensePostingMessage(state,row).includes('zgłosiło błąd'))group.open=true;
            group.append(card);
          }
        }
        if (!visible.length && (history || !processing.size)) list.append(make('p',history?(query?'Brak pasujących wydatków.':'Historia jest pusta.'):'Brak kolejnych wydatków do przypisania.'));
        const pickerMonths=new Map();
        const ordered=visible.slice().sort((a,b)=>b.date.localeCompare(a.date));
        const rowsToShow=history?historyPage(ordered):focusExpense(ordered);
        for (const row of rowsToShow) {
          const unavailable=!history && unavailableBudget(state.data,row);
          const version=history?'':JSON.stringify([row.date,row.amountCents,row.description,row.currency,row.accountLabel,row.assignmentEpoch,row.transferReview,unavailable]);
          if(!unavailable && editors.get(row.key)?.dataset.rowVersion===version){list.append(editors.get(row.key));continue;}
          const card=make('article'), command=state.byKey.get(row.key);
          if(!history){card.dataset.expenseKey=row.key;card.dataset.rowVersion=version;}
          card.className='phone-expense';
          card.append(make('strong',row.description), make('b',historyMoney(row)), make('small',[row.date,row.accountLabel||row.account||row.sourceLabel].filter(Boolean).join(' · ')));
          if(unavailable){card.append(make('p',unavailable));list.append(card);continue;}
          if(row.fx){
            RevolutEUR.cardActions(revolutApi,card,row,state.data,fxSaved,onFxBusy);
            list.append(card);
            continue;
          }
          if(history) {
            if(row.internalTransfer){card.append(make('p',row.internalTransfer));list.append(card);continue;}
            if(row.bridgeBlocked==='SETTLED_OWN_TRANSFER'){card.append(make('p',ownTransferCaption));list.append(card);continue;}
            if(row.bridgeBlocked==='SOURCE_CONFLICT'){card.append(make('p','Sprzeczne kopie tego alertu bankowego. Przypisanie czeka na uzgodnienie.'));list.append(card);continue;}
            if(row.bridgeBlocked==='R2_LINK_REVIEW'){card.append(make('p','Trwa uzgadnianie przelewu z potwierdzeniem bankowym.'));list.append(card);continue;}
            if(row.bridgeBlocked==='IKZE_REVIEW'){card.append(make('p','Sprawdź zgodność alertu IKZE z rejestrem R2 i wcześniejszym przypisaniem.'));list.append(card);continue;}
            if(row.bridgeBlocked==='TRADE_REPUBLIC_TRANSFER'){card.append(make('p','Zasilenie Trade Republic'));list.append(card);continue;}
            card.append(make('p',row.postedEvidence?'Zaksięgowano':row.bridgeBlocked==='XTB_PENDING_MATCH'?'Oczekuje na uzgodnienie z wpłatą XTB z maila':row.bridgeBlocked?'Do sprawdzenia':row.decision?.action==='DEFER'?'Odłożone':'Oczekuje na zaksięgowanie'));
            const saving=BudgetPicker.ikzeOptions(state.data.existingRows,row).find(o=>row.postedEvidence?.target===ikzeAddress(o.target));
            const category=(row.postedEvidence?.split && row.postedEvidence.target) || row.postedEvidence?.caption || saving?.caption || row.decision?.sheetName || command?.request.sheetName;
            if(category)card.append(make('small',category));
          } else {
            card.querySelector('strong').tabIndex=-1;
            if(row.transferReview)card.append(make('p',row.transferReview));
            if(command?.result)card.append(make('p',command.result));
            const save=make('button','Zapisz przypisanie');
            const ikze=BudgetPicker.ikzeOptions(state.data.existingRows,row);
            if(row.ikzeMail && !ikze.length)card.append(make('p','Brak opublikowanej pozycji IKZE za '+row.date.slice(0,7)+'. Sprawdź miesiąc w budżecie.'));
            let selectedTarget;
            save.disabled=true;
            let renderedData=state.data;
            save.onclick=()=>{
              if(save.disabled||!selectedTarget)return;
              const {sheet:sheetName,key:targetManualKey}=selectedTarget;
              const valid=state.data.existingRows.some(t=>t.key===targetManualKey && t.sheet===sheetName && t.month===row.date.slice(0,7));
              const req={key:row.key,date:row.date,amountCents:row.amountCents,sheetName,targetManualKey};
              if(!valid || assignmentGuard(renderedData,req)!==assignmentGuard(state.data,req)){
                render();status.textContent='Dane zakupu lub kategorii zmieniły się. Sprawdź wybór.';return;
              }
              try{
                submitAssignment('ASSIGN_V1',req,row,state.data,null);
                (list.querySelector('.pick-quick,.pick-open')||pendingTab).focus({preventScroll:true});
              }catch(error){status.textContent=error.message;}
            };
            const previous=storedAssignment(row.key);
            const split=make('button','Podziel kwotę');split.className='expense-split-link';
            split.onclick=()=>openForm('expense-editor.html','Podział wydatku',{key:row.key,mode:'split'});
            const pick=make('button','Wybierz kategorię');pick.className='pick-open';
            const freshItem=(label,context)=>openForm('expense-editor.html','Nowa pozycja',{...context,key:row.key,mode:'new',label});
            const month=row.date.slice(0,7);
            if(!pickerMonths.has(month))pickerMonths.set(month,BudgetPicker.index(state.data.existingRows,month));
            const items=pickerMonths.get(month),hints=BudgetPicker.recommendations(items,state.rows,row.description);
            hints.onTrip=()=>tripCreator().click();
            if(row.externalDebit){
              hints.canCreate=context=>/^T(?:[4-9]|10|11|13|14|15)\s/.test(context.sheet) &&
                state.data.sections?.some(s=>s.sheet===context.sheet && s.name===context.sectionName);
              hints.loadSheet=async sheet=>{
                const data=state.data;
                await readPhysicalPositions(data,{sheet,month});
                groupExpenseTargets(data);
                return BudgetPicker.index(data.existingRows.filter(t=>t.sheet===sheet),month);
              };
            }
            if(!row.ikzeMail && row.currency==='PLN' && ['R1','R2'].includes(row.accountLabel)){
              hints.saveGift=async(description,context)=>{
                const req={revision:renderedData.revision,key:row.key,action:'NEW_ROW',sheetName:context.sheet,
                  t12Section:context.clothingType,giftSectionName:context.sectionName,description};
                const guard=assignmentGuard(renderedData,req);
                const valid=()=>state.pending.some(r=>r.key===row.key) && guard===assignmentGuard(state.data,req) &&
                  state.data.sections?.some(section=>section.sheet===context.sheet && section.name===context.sectionName);
                if(!valid())throw Error('Zakup lub grupa prezentów zmieniły się. Odśwież listę.');
                await BudgetPicker.prepareAssignment(req,renderedData);
                if(!valid())throw Error('Zakup lub grupa prezentów zmieniły się. Odśwież listę.');
                submitAssignment('ebQueueReviseDev',req,row,state.data,null);
              };
            }
            const shortcut=hints.suggested.find(t=>t.area==='Wydatki' && (!row.ikzeMail || !BudgetPicker.ikzeLabel(t)));
            let quick;
            function selectItem(item){
              selectedTarget=item;save.disabled=false;pick.textContent=item.label.replace(/^[-*\s]+/,'');
              if(quick)quick.hidden=true;
            }
            function newR2Item(label,context){
              const dialog=make('dialog'),title=make('h2','Nowa pozycja'),field=make('label','Nazwa pozycji');
              dialog.className='pick-sheet';dialog.setAttribute('aria-label','Nowa pozycja');
              const path=make('p',[context.sheet.replace(/^T\d+\s+/,''),context.sectionName.replace(/^[-*]\s*/,'')].join(' → '));
              const name=make('input');name.maxLength=120;name.value=label;field.append(name);
              const result=make('p');result.setAttribute('role','status');
              const choose=make('button','Dodaj i wybierz'),cancel=make('button','Anuluj');
              choose.type=cancel.type='button';cancel.onclick=()=>dialog.close();
              name.oninput=()=>{choose.disabled=!name.value.trim();result.textContent='';};name.oninput();
              choose.onclick=async()=>{
                choose.disabled=cancel.disabled=name.disabled=true;
                try{
                  const next=await chooseR2Position(row,context,name.value);
                  state=next.state;renderedData=state.data;selectItem(next.target);dialog.close();
                }catch(error){result.textContent=error.message;}
                finally{name.disabled=cancel.disabled=false;choose.disabled=!name.value.trim();}
              };
              dialog.oncancel=e=>{if(name.disabled)e.preventDefault();};
              dialog.onclose=()=>{dialog.remove();pick.focus({preventScroll:true});};
              dialog.append(title,path,field,choose,cancel,result);document.body.append(dialog);dialog.showModal();name.focus();
            }
            pick.onclick=()=>BudgetPicker.open(items,hints,selectItem,row.ikzeMail?null:row.externalDebit?newR2Item:freshItem);
            if(previous?.phase==='error' && previous.method==='ASSIGN_V1'){
              const item=items.find(t=>t.key===previous.request.targetManualKey && t.sheet===previous.request.sheetName);
              if(item)selectItem(item);
            }
            if(shortcut && !previous){
              quick=make('button','Przypisz do: '+shortcut.label.replace(/^[-\s]+/,''));quick.className='pick-quick';
              quick.onclick=()=>{selectItem(shortcut);save.click();};card.append(quick);pick.textContent='Wybierz inną';
            }
            card.append(pick);
            if(ikze.length && (row.ikzeMail || /\bIKZE\b|\bING AKCJI EUROPEJSKICH\b/i.test(row.description))){
              const choices=make('div');choices.className='split-toggle';
              for(const option of ikze){
                const choice=make('button',option.caption);choice.onclick=()=>selectItem(option.target);choices.append(choice);
              }
              card.append(choices);
            }
            if(row.currency==='PLN' && /\bXTB\b/i.test(row.description)){
              const group=make('div');group.className='split-toggle';
              for(const [label,caption] of [['ETF Julka','Julka'],['ETF Olek','Olek'],['XTB ETF po połowie','Po połowie']]){
                const position=state.data.existingRows.find(t=>t.month===row.date.slice(0,7) &&
                  t.sheet==='T4 Finansowe' && t.label==='Kapitał na start dzieci – '+label);
                if(!position)continue;
                const choice=make('button','Oszczędności · '+caption);
                choice.onclick=()=>selectItem(position);
                group.append(choice);
              }
              if(group.childElementCount)card.append(group);
            }
            save.className='expense-save';card.append(save);if(!row.externalDebit)card.append(split);
          }
          list.append(card);
        }
        if(history)moreHistory(ordered.length);
      }
      function historyMoney(row){
        const currency=row.currency||'PLN';
        const formats=historyMoney.formats ||= new Map();
        if(!formats.has(currency))formats.set(currency,new Intl.NumberFormat('pl-PL',{style:'currency',currency,useGrouping:true}));
        return formats.get(currency).format(row.amountCents/100);
      }
      function historyMatches(row,query,targets){
        if(!query)return true;
        const d=row.decision || (income?state.incomeCommands:state.byKey)?.get(row.key)?.request || {};
        const terms=[row.description,row.merchant,row.accountLabel,row.account,row.date,
          (row.amountCents/100).toFixed(2),row.postedEvidence?.target,row.postedEvidence?.caption,
          row.internalTransfer,d.sheetName,d.description,d.category,d.person,row.choice];
        for(const part of d.parts || d.splits || [d]){
          const target=targets?.get(part.targetManualKey);
          terms.push(target?.picker?.group,target?.sectionName,target?.label,part.description,part.person,part.sheetName);
        }
        const text=BudgetPicker.fold(terms.filter(Boolean).join(' '));
        return BudgetPicker.fold(query).replace(/(\d),(\d)/g,'$1.$2').split(/\s+/).every(word=>text.includes(word));
      }
      function historyPage(rows){
        if(rows.length<=25)return rows;
        const key=Number(income)+'|'+historySearch.value;
        if(historyPage.key!==key){historyPage.key=key;historyPage.limit=25;}
        return rows.slice(0,historyPage.limit);
      }
      function moreHistory(total){
        const shown=historyPage.limit||25;
        if(total<=shown)return;
        const more=make('button','Pokaż kolejne '+Math.min(25,total-shown)+' · widoczne '+shown+' z '+total);
        more.type='button';more.style.cssText='width:100%;min-height:48px;margin:12px 0';
        more.onclick=()=>{
          if(!more.isConnected || !history)return;
          const before=list.querySelectorAll('article.phone-expense').length;
          historyPage.limit=shown+25;
          render();
          const first=list.querySelectorAll('article.phone-expense')[before];
          if(first){first.tabIndex=-1;first.focus({preventScroll:true});}
        };
        list.append(more);
      }
      function renderCardCredit(card,row) {
        const bankStatus = {AUTORYZACJA:'Autoryzacja z maila',ZAKSIĘGOWANY:'Zaksięgowano',ANULOWANY:'Anulowano'};
        card.append(make('small','Zwrot na kartę · '+bankStatus[row.stage]));
        if (row.decision) {
          if(row.choice !== creditPending) card.append(make('p',row.choice==='WPŁYW'?'Zapisano jako wpływ':row.choice.split(' · ').slice(1).join(' · ')));
          return;
        }
        const form = make('div'), actions = make('div'), detail = make('small');
        const expense = make('button','Pomniejsz wydatek'), incomeButton = make('button','Zapisz jako wpływ');
        const save = make('button'), period=make('select');
        period.setAttribute('aria-label','Miesiąc zakupu');
        form.className = 'credit-form';
        actions.className = 'credit-actions';
        actions.setAttribute('role','group');
        actions.setAttribute('aria-label','Jak rozliczyć zwrot');
        detail.setAttribute('aria-live','polite');
        save.className = 'expense-save';
        for (const button of [expense,incomeButton,save]) button.type = 'button';
        const amount = formatPLN(row.amountCents/100);
        const targets = state.data.existingRows || [];
        let target;
        function update() {
          const choice = creditChoices.get(row.key);
          target = choice?.target;
          period.replaceChildren();
          for(const option of choice?.months||[])period.add(new Option(option.month,option.key));
          if(target)period.value=target.key;
          period.hidden=!target; period.disabled=saving || period.options.length<2;
          const asIncome = choice === 'WPŁYW';
          expense.setAttribute('aria-pressed',String(!!target));
          incomeButton.setAttribute('aria-pressed',String(asIncome));
          expense.disabled = incomeButton.disabled = saving;
          detail.hidden = !target;
          detail.textContent = target ? target.sheet.replace(/^T\d+\s+/, '')+' → '+target.label.replace(/^[-\s]+/,'') : '';
          save.hidden = !target && !asIncome;
          save.disabled = saving || save.hidden;
          save.textContent = asIncome ? 'Dodaj '+amount+' do wpływów' : 'Pomniejsz o '+amount;
        }
        expense.onclick = () => {
          const {items,hints} = BudgetPicker.refundOptions(targets,state.rows,row,state.refundHistory);
          BudgetPicker.open(items,hints,async item=>{
            try{
              const months=await creditPurchaseMonths(item,row);
              if(!months.length)throw Error('Brak wydatku w tej pozycji, który pokrywa kwotę zwrotu.');
              creditChoices.set(row.key,{target:months[0],months});
            }catch(error){creditChoices.delete(row.key);update();status.textContent=error.message;return;}
            if (card.isConnected) { update(); save.focus({preventScroll:true}); }
            else if (root.isConnected && income && !history) render();
          });
        };
        period.onchange=()=>{const choice=creditChoices.get(row.key);choice.target=choice.months.find(t=>t.key===period.value);update();};
        incomeButton.onclick = () => { creditChoices.set(row.key,'WPŁYW'); update(); };
        save.onclick = async () => {
          if (saving || save.disabled) return;
          saving = true; update();
          try {
            await saveCardCredit(row,target);
            creditChoices.delete(row.key);
            saving=false;history=true;
            window.dispatchEvent(new Event('budget-assignment-saved'));
            await reload('Zwrot zapisany.');
          } catch(error) {
            saving=false;update();
            status.textContent=error.message || 'Sprawdź historię przed ponowieniem.';
          }
        };
        actions.append(expense,incomeButton);
        form.append(actions,detail,period,save);
        card.append(form);
        update();
      }
      function renderIncome(editors) {
        const data=state.data.income;
        if(state.data.creditReadFailed)list.append(make('p','Nie udało się odczytać zwrotów na kartę. Odśwież listę.'));
        if(!data){pendingTab.textContent='Do przypisania';historyTab.textContent='Historia';list.append(make('p','Oczekiwanie na odczyt wpływów. Odśwież po następnym cyklu.'));return;}
        const unreflected=row=>!row.decision && incomeReceiptActive(state.incomeCommands.get(row.key));
        const pending=pendingIncome(state);
        const saved=data.rows.filter(row=>row.internalTransfer||row.ownCardTransfer||row.entrustedBank||row.tradeTransfer||row.settledRedemption||row.decision||unreflected(row));
        pendingTab.textContent='Do przypisania · '+pending.length;historyTab.textContent='Historia · '+saved.length;
        pendingTab.setAttribute('aria-pressed',String(!history));historyTab.setAttribute('aria-pressed',String(history));
        const visible=history?saved.filter(row=>historyMatches(row,historySearch.value)):pending;
        if(!visible.length)list.append(make('p',history?(historySearch.value.trim()?'Brak pasujących wpływów.':'Brak zapisanych wpływów.'):'Brak wpływów do przypisania.'));
        if(!history && !pending.length && data.rows.some(row=>row.incomeLinkPending))
          {
            const info=make('details');info.className='compact-pending';
            info.append(make('summary','Weryfikacja · '+data.rows.filter(r=>r.incomeLinkPending).length),make('p','Sprawdzamy, czy to osobny wpływ. Nie musisz nic robić.'));
            list.append(info);
          }
        // Historyczne, niepotwierdzone zwroty obsługuje kontrola techniczna.
        for(const row of history?historyPage(visible):visible) {
          const editable=!history&&!row.fx&&!row.cardCredit&&!row.decision&&!row.incomeLedgerReceipt&&!state.incomeCommands.has(row.key);
          const editorKey=row.fx && !history ? JSON.stringify([row.key,row.date,row.eur,row.amountCents,row.commission]) :
            editable && JSON.stringify([row.key,row.date,row.amountCents,row.currency,row.account,row.merchant,row.freshMailIncome,row.incomeAliases,data.categories]);
          const unavailable=!history && unavailableBudget(state.data,row);
          if(!unavailable && editorKey && editors.has(editorKey)){
            const old=editors.get(editorKey);old.refreshIncome?.();list.append(old);continue;
          }
          const card=make('article'), command=state.incomeCommands.get(row.key);
          if(editorKey)card.dataset.fxIncome=editorKey;
          card.className='phone-expense';list.append(card);
          card.append(make('strong',history?row.merchant:compactParty(row.merchant)),make('b',historyMoney(row)),make('small',row.date+' · '+row.account));
          if(!history && compactParty(row.merchant).startsWith('ZUS ·')){
            const more=make('details');more.style.gridColumn='1/-1';more.append(make('summary','Dane przelewu'),make('small',row.merchant));card.append(more);
          }
          if(unavailable){card.append(make('p',unavailable));continue;}
          if(row.fx){RevolutEUR.cardActions(revolutApi,card,row,state.data,fxSaved,onFxBusy);continue;}
          if(row.cardCredit){renderCardCredit(card,row);continue;}
          if(row.internalTransfer){card.append(make('p',row.internalTransfer));continue;}
          if(row.ownCardTransfer){card.append(make('p',ownTransferCaption));continue;}
          if(row.entrustedBank){card.append(make('p',row.entrustedOpen?row.entrustedDescription+' · środki powierzone · do rozliczenia':'Środki powierzone · przekazano przelewem · poza budżetem'));continue;}
          if(row.tradeTransfer){card.append(make('p','Transfer z Trade Republic'));continue;}
          if(row.settledRedemption){card.append(make('p','Wykup obligacji · rozliczono'));continue;}
          if(row.incomeLedgerReceipt){
            card.append(make('p',row.decision?.sheetName||'Wpływ zaksięgowany'),make('small',row.decision?.description||''));
            continue;
          }
          if(unreflected(row) || (command && !command.result)){
            card.append(make('p',command.result==='OK'?'Przypisanie potwierdzone':'Oczekuje na potwierdzenie'),make('small',command.request.sheetName+' · '+command.request.description));continue;
          }
          if(command?.result?.startsWith('Błąd'))card.append(make('p',command.result));
          if(row.decision)card.append(make('p',row.decision.sheetName+' · '+row.decision.description));
          const form=make('details');form.style.gridColumn='1 / -1';card.append(form);
          form.className='income-form';
          form.append(make('summary',row.decision?'Zmień przypisanie':'Przypisz wpływ'));
          const desc=make('input'),save=make('button','Zapisz przypisanie');
          desc.setAttribute('aria-label','Opis wpływu');desc.placeholder='Czego dotyczy wpływ?';desc.maxLength=200;
          const picker=IncomeCategorySearch.create(
            data.categories.filter(name=>!name.endsWith('→ - Zwroty na kartę ujęte jako wpływ')),
            row.decision?.sheetName||'',()=>validate()
          );
          const zus=compactParty(row.merchant).startsWith('ZUS ·');
          desc.value=row.decision?.description||(zus?'ZUS · Świadczenia dla rodzin':'');
          const hint=make('small');hint.setAttribute('role','status');
          const validate=()=>{
            hint.textContent=saving?'Zapisuję…':!picker.value?'Wybierz pozycję z listy.':!desc.value.trim()?'Dodaj krótki opis.':'';
            hint.hidden=!hint.textContent;
            save.disabled=saving||!picker.value||!desc.value.trim();
          };
          const benefit='T2 Bonusy i inne wpływy → - 800+';
          if(zus&&!row.decision&&data.categories.includes(benefit)){
            const quick=make('button','Wybierz 800+');quick.type='button';
            quick.onclick=()=>{picker.select(benefit);quick.hidden=true;};
            form.append(quick);
          }
          desc.oninput=validate;validate();form.append(picker.element,desc,hint,save);
          card.refreshIncome=validate;
          save.onclick=async()=>{
            if(saving||!picker.value||!desc.value.trim())return;
            saving=true;validate();form.inert=true;
            const req={key:row.key,account:row.account,date:row.date,amountCents:row.amountCents,previous:row.decision||null,sheetName:picker.value,description:desc.value.trim()};
            try {
              const reserved=await stopReservedAssignment(req.key,'incoming');
              if(reserved)throw Error(reserved);
              if(row.freshMailIncome && ordinaryR2Income(req.sheetName)){
                await saveFreshMailIncome(req);
                saving=false;history=true;window.dispatchEvent(new Event('budget-assignment-saved'));
                await reload('Wpływ zapisany w budżecie.');return;
              }
              const receipt=await queueSheets(queueRange('A2:D')+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{method:'POST',body:JSON.stringify({values:[['INCOME_V1',crypto.randomUUID(),JSON.stringify(req)]]})});
              if(receipt.updates?.updatedRows!==1)throw Error();
                window.dispatchEvent(new Event('budget-assignment-saved'));
              saving=false;history=true;await reload('Przyjęto do księgowania.');
            } catch(error){
              saving=false;
              const message=error.message||'Sprawdź historię przed ponowieniem zapisu.';
              await reload(message);
              hint.textContent=message;hint.hidden=false;
            }finally{form.inert=false;if(!saving && form.isConnected && !history && hint.textContent==='Zapisuję…')validate();}
          };
        }
        if(history)moreHistory(visible.length);
      }
      let postingTimer;
      function followPosting(snapshot,delay=5000) {
        clearTimeout(postingTimer);
        const awaiting=new Set(pendingPostings(snapshot).map(row=>row.key));
        const waiting=awaiting.size>0;
        if(!waiting || !root.isConnected)return;
        const seq=generation;
        postingTimer=setTimeout(async()=>{
          if(seq!==generation || !root.isConnected)return;
          if(document.hidden || saving || fxWrites || (income && list.querySelector?.('.income-form[open]'))){followPosting(snapshot,delay);return;}
          const nextDelay=Math.min(30000,delay*2);
          try{
            const fresh=await phoneQueue();
            if(seq!==generation || !root.isConnected || olderQueue(fresh,state))return;
            const posted=fresh.rows.some(row=>row.postedEvidence && awaiting.has(row.key) &&
              !snapshot.rows.find(old=>old.key===row.key)?.postedEvidence);
            if(posted){
              window.dispatchEvent(new CustomEvent('budget-assignment-saved',{detail:{snapshot:fresh}}));
              status.textContent='Zaksięgowano.';
              return;
            }
            state=fresh;render(true);refreshExpenseCount(fresh);followPosting(fresh,nextDelay);
          } catch {if(seq===generation)followPosting(snapshot,nextDelay);}
        },delay);
      }
      function stampText(stamp){
        const age=Date.now()-Date.parse(stamp);
        const date=new Date(stamp).toLocaleString('pl-PL');
        return age>15*60000?'Publikacja kolejki opóźniona. Ostatnia z '+date:'Stan kolejki z '+date;
      }
      async function reload(message) {
        const seq=++generation;status.textContent='Pobieranie kolejki…';
        try {
          const next=await phoneQueue();if(seq!==generation||!root.isConnected || olderQueue(next,state))return;
          state=next;render();followPosting(next);window.budgetDiagnosticMark('queue-current');status.textContent=message||stampText(state.stamp);
          refreshExpenseCount(next);
        }catch(e){
          if(seq!==generation || !root.isConnected)return;
          console.warn('Assignment queue refresh failed',e);
          const reason=e?.status===429?'Google chwilowo ogranicza odczyty. Spróbuj za minutę.':
            !navigator.onLine?'Brak połączenia z internetem.':
            e?.status===401?'Sesja Google wygasła. Zaloguj się ponownie.':'Nie udało się odświeżyć kolejki.';
          status.textContent=state?reason+' Ostatni odczyt: '+new Date(state.stamp).toLocaleString('pl-PL')+'.':
            reason+' Wybierz „Odśwież”, aby spróbować ponownie.';
        }
      }
      const onQueueRead=event=>{
        if(!root.isConnected){window.removeEventListener('budget-queue-read',onQueueRead);return;}
        const next=event.detail;
        if(!next || state===next || saving || fxWrites || (root.querySelector('.income-form[open]')?.matches?.(':focus-within')) || olderQueue(next,state))return;
        state=next;
        render(true);
        followPosting(next);
        status.textContent=stampText(next.stamp);
        root.querySelector('.u47-control')?.dispatchEvent(new CustomEvent('refresh-settlement',{detail:{snapshot:next}}));
      };
      window.addEventListener('budget-queue-read',onQueueRead);
      refresh.onclick=()=>{if(!saving){reload();root.querySelector('.u47-control')?.dispatchEvent(new Event('refresh-settlement'));}};pendingTab.onclick=()=>{history=false;render();};historyTab.onclick=()=>{history=true;render();};
      reload();
    };
  }
  function pendingExpenses(snapshot) {
    return snapshot.pending.filter(row => {
      const job = storedAssignment(row.key);
      return !job || job.phase === 'error';
    });
  }
  function pendingPostings(snapshot) {
    return (snapshot.rows||[]).filter(row=>{
      if(row.postedEvidence || row.bridgeArchived || row.fx || row.internalTransfer ||
         row.tradeTransfer || row.ownCardTransfer || row.entrustedBank ||
         ['TRADE_REPUBLIC_TRANSFER','SETTLED_OWN_TRANSFER','SETTLED_CASH_WITHDRAWAL'].includes(row.bridgeBlocked))return false;
      const command=snapshot.byKey?.get(row.key),job=storedAssignment(row.key);
      const decision=row.decision || command?.request || job?.request;
      if(['DEFER','ALREADY_IN_BUDGET'].includes(decision?.action))return false;
      if(['EXISTING_ROW','NEW_ROW','SECTION_ROW','MULTI_SPLIT'].includes(row.decision?.action))return true;
      if(command && !/^Błąd/i.test(command.result||''))return true;
      return !!job && job.phase!=='error' && ['ASSIGN_V1','ebQueueReviseDev','pkDecideDevV1'].includes(job.method);
    });
  }
  function expensePostingMessage(snapshot,row) {
    const job=storedAssignment(row.key);
    if(!row.decision && !snapshot.byKey?.get(row.key)?.result && job && !['confirmed','error'].includes(job.phase))
      return 'Czekam na potwierdzenie zapisu. Nie musisz wybierać ponownie.';
    if(row.bridgeBlocked || row.targetNeedsReview)return 'Księgowanie wymaga sprawdzenia. Wybór kategorii został zachowany.';
    const cycle=snapshot.postingCycle||[],since=Date.parse(row.decision?.at || row.postingSince || '');
    if(cycle[3]==='BŁĄD' && (!Number.isFinite(since) || Date.parse(cycle[1])>=since))
      return 'Ostatnie automatyczne księgowanie zgłosiło błąd. Sprawdzam potwierdzenie tej operacji.';
    if(Number.isFinite(since) && Date.now()-since>15*60000)
      return 'Księgowanie trwa dłużej. Nie musisz wybierać kategorii ponownie.';
    return row.decision || job?.phase==='confirmed' ? 'Kategoria zapisana. Trwa księgowanie.' : 'Czekam na potwierdzenie zapisu.';
  }
  function showExpenseCount(snapshot) {
    const badge = document.getElementById('pending-count');
    if (!badge || window.budgetViewerRole !== 'owner' || !gate.hidden) return;
    const tab = badge.closest('button');
    const count = pendingExpenses(snapshot).length + pendingIncome(snapshot).length;
    const partial = snapshot.data.creditReadFailed || snapshot.fxReadFailed || snapshot.transferEvidence?.partial || !snapshot.data.income;
    const label = (partial ? 'Widoczne operacje do przypisania: ' : 'Operacje do przypisania: ') + count;
    badge.hidden = count === 0;
    badge.textContent = count ? String(count) : '';
    tab.title = label + ' · stan kolejki z ' + new Date(snapshot.stamp).toLocaleString('pl-PL');
    if (partial) tab.title += ' · część danych jest niedostępna';
    tab.setAttribute('aria-label', 'Przypisz. ' + tab.title);
  }
  let lastCountSnapshot,countSession;
  let countBusy = false;
  let lastCountRead = 0;
  let countGeneration = 0;
  async function refreshExpenseCount(publishedSnapshot) {
    const badge = document.getElementById('pending-count');
    const fromView = Array.isArray(publishedSnapshot?.pending);
    if (!badge || window.budgetViewerRole !== 'owner' || !gate.hidden ||
        document.hidden || (!fromView && (countBusy || Date.now() - lastCountRead < 4000))) return;
    // New-year queue includes prior-year reviews. Never let the old snapshot
    // overwrite its count, even if a stale legacy read completes later.
    if(window.budgetYearFallback){
      if(!fromView)await window.budgetYearFallback.refreshCount?.();
      return;
    }
    if(!fromView)clientView.opened();
    const generation = ++countGeneration;
    if (!fromView) countBusy = true;
    lastCountRead = Date.now();
    try {
      const snapshot = fromView ? publishedSnapshot : await phoneQueue();
      if (generation !== countGeneration || window.budgetYearFallback) return;
      if(countSession!==token){countSession=token;lastCountSnapshot=null;}
      if(olderQueue(snapshot,lastCountSnapshot))return;
      lastCountSnapshot={stamp:snapshot.stamp,readNumber:snapshot.readNumber};
      showExpenseCount(snapshot);
      window.dispatchEvent(new CustomEvent('budget-queue-read',{detail:snapshot}));
    } catch (_) {
      if (generation !== countGeneration || window.budgetYearFallback) return;
      window.dispatchEvent(new Event('dec-history-error'));
      badge.hidden = true;
      badge.textContent = '';
      const tab = badge.closest('button');
      tab.title = 'Nie udało się odświeżyć liczby operacji do przypisania';
      tab.setAttribute('aria-label', 'Przypisz. ' + tab.title);
    } finally {
      if (!fromView) countBusy = false;
    }
  }
  // Keep the first dashboard paint responsive: the full compressed bank queue is
  // a background read, not a prerequisite for opening the main budget.
  let expenseCountWarmupTimer;
  function scheduleExpenseCountWarmup() {
    clearTimeout(expenseCountWarmupTimer);
    expenseCountWarmupTimer=setTimeout(()=>{
      expenseCountWarmupTimer=null;
      if(gate.hidden && !document.hidden)refreshExpenseCount();
    },1500);
  }
  function startBudgetApp() {
    mountDiagnostics();
    gate.hidden=true;
    document.documentElement.classList.remove('budget-locked');
    requestAnimationFrame(clientView.opened);
    if(started)mountMonthlyGoal();
    if(!started) {
      started=true;
      const artwork = document.createElement('link');
      artwork.rel = 'stylesheet';
      artwork.href = './category-art-test.css';
      document.head.append(artwork);
      const app=document.createElement('script');
      app.textContent=document.getElementById('budget-app-source').textContent;
      document.body.append(app);
      installAssignmentView();
      prepareTestNavigation();
      document.addEventListener('visibilitychange',refreshExpenseCount);
      window.addEventListener('online',refreshExpenseCount);
      window.addEventListener('focus',refreshExpenseCount);
      window.addEventListener('pageshow',refreshExpenseCount);
      setInterval(refreshExpenseCount,60000);
    }
  }
  let openingPromise;
  function openBudgetOnce() {
    if(openingPromise)return openingPromise;
    openingPromise=showBudget().finally(()=>{openingPromise=null;});
    return openingPromise;
  }
  function savedOpeningDashboard(year, month) {
    function current(entry) {
      const data = entry?.data;
      const age = Date.now() - Number(entry?.timestamp);
      return age >= 0 && age <= 30 * 86400000 && Number(data?.year) === year &&
        Number(data.monthNumber) === month && Array.isArray(data.categories) && BudgetPlan.canRestore(data);
    }
    try {
      if (!remembered() || localStorage.getItem(cacheKey) !== testFileId) return null;
      const last = JSON.parse(localStorage.getItem('budzet-last-dashboard-v1'));
      if (current(last)) return last;
      const months = JSON.parse(localStorage.getItem('budzet-month-dashboard-cache-v1'));
      const entry = months?.schema === 1 && months.cache?.[year + '-' + String(month).padStart(2,'0')];
      return current(entry) ? entry : null;
    } catch { return null; }
  }
  let fileVerifiedToken='';
  async function verifyBudgetFile(){
    const issued=token;
    if(!sessionValid())throw Error('Sesja wygasła.');
    if(fileVerifiedToken===issued)return true;
    const check=await fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(testFileId)+'?fields=id',
      {headers:{Authorization:'Bearer '+issued},cache:'no-store',redirect:'error',credentials:'omit'});
    if(issued!==token)throw Error('Sesja zmieniła się.');
    if(check.status===401){token='';expires=0;clearSession();throw Error('Sesja wygasła.');}
    if(check.status===403||check.status===404){
      gate.querySelector('[data-file]').hidden=false;
      lock('Wybierz udostępniony arkusz budżetu.');
      return false;
    }
    if(!check.ok)throw Error('Chwilowo nie udało się sprawdzić dostępu. Spróbuj ponownie.');
    if((await check.json()).id!==testFileId||issued!==token)throw Error('Nie potwierdzono arkusza budżetu.');
    fileVerifiedToken=issued;
    try{localStorage.setItem(verifiedKey,testFileId);}catch(_){}
    return true;
  }
  // Private to this login. Both tabs and the plan preview share one in-flight read.
  let goalCache, goalFlight, goalGeneration=0;
  async function readMonthlyGoals(force=false){
    const issued=token, generation=goalGeneration;
    const valid=()=>issued===token && sessionValid() && generation===goalGeneration;
    if(!valid())throw Error('Sesja wygasła.');
    if(goalFlight?.issued===issued)return goalFlight.promise;
    if(!force && goalCache?.issued===issued && Date.now()-goalCache.time<60000)return goalCache.snapshot;
    async function ranges(names){
      const params=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE'});
      names.forEach(r=>params.append('ranges',r));
      const response=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+testFileId+'/values:batchGet?'+params,
        {headers:{Authorization:'Bearer '+issued},cache:'no-store',redirect:'error',credentials:'omit'});
      if(!response.ok)throw Error('Brak odczytu.');
      const data=(await response.json()).valueRanges;
      if(!valid() || data?.length!==names.length)throw Error('Odczyt niepełny.');
      return data.map(r=>r.values||[]);
    }
    const promise=(async()=>{
      if(!await verifyBudgetFile() || !valid())throw Error('Brak dostępu do pliku.');
      const role=await rpc('getViewerRole',[]);
      if(!['owner','viewer'].includes(role) || !valid())throw Error('Brak dostępu do planu.');
      const [plan,actual]=await Promise.all([
        ranges(["'Plan aplikacji 2027'!A1:P100"]),
        ranges(["'T4 Finansowe'!3:100","'Podział rat TEST'!A2:F"]).catch(()=>null)
      ]);
      if(!valid())throw Error('Sesja wygasła.');
      const snapshot={plan:plan[0],grid:actual?.[0]||[],splits:actual?.[1]||[],unavailable:!actual};
      goalCache={issued,time:Date.now(),snapshot};
      return snapshot;
    })();
    goalFlight={issued,promise};
    try{return await promise;}
    finally{if(goalFlight?.promise===promise)goalFlight=null;}
  }
  window.addEventListener('budget-reserve-lock',()=>{
    goalGeneration++;goalCache=null;goalFlight=null;
    document.querySelectorAll('[data-goals-inline]').forEach(host=>host.replaceChildren());
  });
  const goalPainted=new WeakMap();
  async function mountMonthlyGoal(force=false){
    const host=document.querySelector('#app [data-goals-inline]');
    if(!host || !expenseReadAllowed())return;
    const issued=token, generation=goalGeneration;
    const active=()=>host.isConnected && token===issued && goalGeneration===generation && expenseReadAllowed();
    try{
      const [api,snapshot]=await Promise.all([import('./monthly-goals.js'),readMonthlyGoals(force)]);
      if(!active() || goalPainted.get(host)===snapshot)return;
      api.paintMonthlyGoal(host,snapshot,host.dataset.goalsInline,host.dataset.period);
      goalPainted.set(host,snapshot);
      if(typeof applyAmountPrivacy_==='function')applyAmountPrivacy_();
    }catch{
      if(!active())return;
      goalPainted.delete(host);
      const retry=document.createElement('button');
      retry.type='button';retry.className='back-button';retry.textContent='Ponów odczyt';
      retry.onclick=()=>mountMonthlyGoal(true);
      host.replaceChildren('Nie udało się potwierdzić planu miesiąca. ',retry);
    }
  }
  window.addEventListener('budget-monthly-goal',event=>mountMonthlyGoal(event.detail?.force===true));
  window.addEventListener('budget-assignment-saved',()=>{
    goalGeneration++;goalFlight=null;goalCache=null;mountMonthlyGoal();
  });
  document.addEventListener('click',async event=>{
    const button=event.target.closest?.('[data-monthly-goals]');
    if(!button || button.disabled)return;
    const issued=token, generation=goalGeneration;
    const valid=()=>issued===token && sessionValid() && generation===goalGeneration;
    button.disabled=true;
    try{
      if(!valid())throw Error('Sesja wygasła.');
      const [{showMonthlyGoals},snapshot]=await Promise.all([import('./monthly-goals.js'),readMonthlyGoals()]);
      if(!valid() || !button.isConnected)return;
      button.parentElement?.querySelector('[data-goals-error]')?.remove();
      let initial=snapshot;
      const read=()=>{if(!initial)return readMonthlyGoals(true);const result=initial;initial=null;return result;};
      showMonthlyGoals(button.dataset.monthlyGoals,button.dataset.period,read,valid);
    }catch{
      let message=button.parentElement?.querySelector('[data-goals-error]');
      if(!message && button.isConnected){message=document.createElement('span');message.dataset.goalsError='';message.setAttribute('role','status');button.after(message);}
      if(message)message.textContent=' Nie udało się odczytać planu. Spróbuj ponownie.';
    }finally{button.disabled=false;}
  });

  async function showBudget(period = BudgetPhoneClient.budgetPeriod()) {
    const issued = token;
    if(!await verifyBudgetFile())return;
    gate.querySelector('[data-file]').hidden=true;
    const args = [period.year, period.month];
    const cached = period.year===2027 ? null : savedOpeningDashboard(...args);
    status.textContent = cached ? 'Sprawdzanie dostępu…' : 'Otwieranie bieżącego miesiąca…';
    let result;
    try {
      if(period.year===2027)throw Error('Brak wykonania dla wybranego okresu 2027.');
      result = cached ? {role: await rpc('getViewerRole', [])} : await rpc('getBudgetStartup', args);
      if (!cached && period.year === 2027 && ['owner','viewer'].includes(result?.role) &&
          (Number(result.dashboard?.year) !== period.year || Number(result.dashboard?.monthNumber) !== period.month)) {
        throw Error('Brak wykonania dla wybranego okresu 2027.');
      }
    } catch (error) {
      if (period.year !== 2027 || !/Dostępne są miesiące 2026|Nieprawidłowy miesiąc|Brak wykonania dla wybranego okresu 2027/i.test(String(error.message))) throw error;
      const role = await rpc('getViewerRole', []);
      if (!['owner','viewer'].includes(role) || issued !== token || !sessionValid()) throw Error('Brak dostępu do budżetu.');
      const range=encodeURIComponent("'Plan aplikacji 2027'!A1:P100");
      const url='https://sheets.googleapis.com/v4/spreadsheets/'+testFileId+'/values/'+range+'?valueRenderOption=UNFORMATTED_VALUE';
      const query=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE'});
      for(const r of ["'Plan aplikacji 2027'!A1:P100","'Wykonanie 2027'!A1:N130","'Zdarzenia 2027'!A1:S","'Dziennik 2027'!A1:O","'Budżet ogólny 2026'!A1:Q55","'Wykonanie 2026'!A1:Q55","'T1 Wynagrodzenia'!M3:M5","'Dyspozycje 2027'!A:K"])query.append('ranges',r);
      const request=async target=>{const response=await fetch(target,{headers:{Authorization:'Bearer '+issued},cache:'no-store',credentials:'omit',redirect:'error'});if(!response.ok)throw Error('Nie udało się odczytać prywatnego budżetu.');return response.json();};
      const moduleFlight=import('./budget-year-plan.js');
      const initial=await request('https://sheets.googleapis.com/v4/spreadsheets/'+testFileId+'/values:batchGet?'+query).catch(()=>null);
      const {showYearPlan,showYearQueue,monthOfPlan,yearDecisionRows,yearChoices,canRequestYear,alertEvidence,validYearRequest,yearDashboard,yearCategory,archiveDashboard,archiveCategory,decemberClose,archiveExpenseHistoryRanges,buildArchiveExpenseHistory,legacyQueueHistory,queueModel,yearReconciliation,yearQueueBadge,merchantDescription,alertMerchantIndex}=await moduleFlight;
      const batch=Array.isArray(initial?.valueRanges)&&initial.valueRanges.length===8?initial.valueRanges:null;
      const data=batch?.[0]?.values?{values:batch[0].values}:await request(url);
      monthOfPlan(data.values,period.year,period.month);
      let executionRows=batch?.[1]?.values||null,alertRows=batch?.[2]?.values||null,journalRows=batch?.[3]?.values||null,archivePlan=batch?.[4]?.values||null,archiveActual=batch?.[5]?.values||null,decisionRows=batch?.[7]?.values||null,priorSalary=null,legacyReviews=[],legacyHistory=[],legacyActive=[],merchantDescriptions=new Map(),reconciliation=null;
      const salary=batch?.[6]?.values||[],v=salary[2]?.[0];
      if(r2Day(salary[0]?.[0]).slice(0,7)==='2026-12'&&Number.isFinite(v)&&v>0&&Math.round(v*100)===Math.round(Number(archiveActual?.[4]?.[13])*100))priorSalary=Math.round(v*100)/100;

      // 2027 uses its own journal; authenticated 2026 card expenses use the existing guarded assignment queue.
      async function readLegacyQueue(signal){
        const query=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE'});
        for(const r of ["'Kolejka iPhone TEST'!1:1","'Automat karty DEV'!A9:F","'Automat konta R2 DEV'!A2:F","'Księgowania wpływów TEST V4'!A2:F","'Rejestr wiadomości Erste TEST'!A1:R","'Kolejka iPhone TEST'!A2:D"])query.append('ranges',r);
        const vals=(await sheetRequest('https://sheets.googleapis.com/v4/spreadsheets/'+testFileId+'/values:batchGet?'+query,{signal})).valueRanges;
        if(!Array.isArray(vals)||vals.length!==6)throw Error('Niepełny odczyt historii.');
        const [tag,stamp,parts,...chunks]=vals[0].values?.[0]||[];
        if(tag!=='QUEUE_V1'||!Number.isFinite(Date.parse(stamp))||!Number.isInteger(+parts)||+parts<1||chunks.length<+parts)throw Error('Niepełna migawka kolejki.');
        const bytes=Uint8Array.from(atob(chunks.slice(0,+parts).join('')),c=>c.charCodeAt(0));
        const snapshot=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
        requireSheetSession(issued);
        const history=legacyQueueHistory(vals[1].values,vals[2].values,vals[3].values);
        const historyIds=new Set(history.map(x=>x.id));
        const descriptions=alertMerchantIndex(vals[4].values);
        const reviews=(snapshot.bridge?.openCardReviews||[]).filter(r=>!historyIds.has(r.gmailMessageId)).map(r=>({...r,description:merchantDescription(descriptions.get(r.gmailMessageId),r.description)||'Zakup kartą'}));
        const {byKey}=assignmentCommands(vals[5].values||[]);
        const active=(snapshot.rows||[]).filter(r=>/^alerty24-queue\|[a-f0-9]{16}$/.test(r.key)&&r.date?.startsWith('2026-')&&r.accountLabel==='R1'&&r.currency==='PLN'&&Number.isSafeInteger(r.amountCents)&&r.amountCents>0&&!r.bridgeArchived&&!r.postedEvidence&&!r.bridgeBlocked&&!r.targetNeedsReview&&r.decision?.action!=='DEFER'&&!historyIds.has(r.key.split('|').pop())&&snapshot.existingRows?.some(t=>t.month===r.date.slice(0,7))).map(r=>{
          const command=byKey.get(r.key),job=storedAssignment(r.key),id=r.key.split('|').pop();
          return {key:r.key,gmailMessageId:id,date:r.date,amountCents:r.amountCents,reason:'DO PRZYPISANIA',description:merchantDescription(descriptions.get(id),r.description)||'Zakup kartą',requested:!!r.decision||!!(command&&!/^Błąd/i.test(command.result||''))||!!(job&&job.phase!=='error'),receiptConfirmed:command?.result==='OK'||job?.phase==='confirmed',assignmentError:job?.phase==='error'?job.message:command&&/^Błąd/i.test(command.result||'')?command.result:''};
        });
        return {history,reviews,active,descriptions,registry:vals[4].values||null};
      }
      async function readYearControls(signal){
        const query=new URLSearchParams({valueRenderOption:"UNFORMATTED_VALUE"});
        for(const r of ["'Otwarcie sald 2027'!A1:D50","'Automat - status dostepu DEV'!H1:K2","'Zamknięcia rachunków'!H1:L","'Wykonanie 2026'!U47","'Kontrola ciągłości'!A1:D8",...yearCardInputRanges])query.append("ranges",r);
        const rows=(await sheetRequest("https://sheets.googleapis.com/v4/spreadsheets/"+testFileId+"/values:batchGet?"+query,{signal})).valueRanges;
        if(!Array.isArray(rows)||rows.length!==5+yearCardInputRanges.length)throw Error("Niepełna kontrola sald.");
        const [opening,checkpoint,receipts,raw,cycle]=rows.map(x=>x.values||[]);
        const api=WalletEvidence.checkpoint(checkpoint,Date.now()),owner=WalletEvidence.ownerReceipt(receipts,"R1",Date.now());
        return {opening,bank:owner&&(!api||owner.at>api.at)?owner:api,raw:raw[0]?.[0],cycle:cycle.find(r=>r[0]==="BANK")||null,inputs:yearCardInputs(rows.slice(5).map(x=>x.values||[]))};
      }
      let yearRefreshFlight=null, yearReadAt=Date.now(), yearLegacyReady=false;
      let archiveReadAt=archivePlan&&archiveActual?yearReadAt:0,archiveRefreshFlight=null;
      // Fetch all 2026 category crosswalk rows in one lazy batch. Do not slow
      // launch, transaction assignment or bank reconciliation with this read.
      let archivedExpenseHistory=null,expenseHistoryAt=0,expenseHistoryFlight=null;
      async function refreshCategoryHistory(){
        requireSheetSession(issued);
        if(!gate.hidden||window.budgetViewerRole!==role||window.budgetYearFallback!==fallback)throw Error('Sesja zmieniła się.');
        if(expenseHistoryAt&&Date.now()-expenseHistoryAt<120000&&archivedExpenseHistory)return;
        if(expenseHistoryFlight)return expenseHistoryFlight;
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
        const task=(async()=>{
          const query=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE'});
          const ranges=archiveExpenseHistoryRanges();
          for(const r of [...ranges,"'Wykonanie 2026'!A1:Q55"])query.append('ranges',r);
          const values=(await sheetRequest('https://sheets.googleapis.com/v4/spreadsheets/'+testFileId+'/values:batchGet?'+query,{signal:controller.signal})).valueRanges;
          if(!Array.isArray(values)||values.length!==ranges.length+1)throw Error('Niepełny odczyt historii.');
          const history=buildArchiveExpenseHistory(values.slice(0,-1),values.at(-1)?.values);
          requireSheetSession(issued);
          if(!gate.hidden||window.budgetViewerRole!==role||window.budgetYearFallback!==fallback)throw Error('Sesja zmieniła się.');
          archivedExpenseHistory=history;expenseHistoryAt=Date.now();
        })();
        expenseHistoryFlight=task;
        try{await task;}finally{clearTimeout(timer);controller.abort();if(expenseHistoryFlight===task)expenseHistoryFlight=null;}
      }
      const verifiedYearReceipts=new Map();
      function mergeVerifiedYearReceipts(rows){
        if(!yearDecisionRows(rows))return rows;
        const result=rows.slice(),ids=new Set(result.slice(1).map(r=>String(r[0])));
        for(const [id,row] of verifiedYearReceipts)if(!ids.has(id))result.push(row);
        return result;
      }
      async function refreshArchiveSnapshot(){
        requireSheetSession(issued);
        if(!gate.hidden||window.budgetViewerRole!==role||window.budgetYearFallback!==fallback)throw Error('Sesja zmieniła się.');
        if(archiveRefreshFlight)return archiveRefreshFlight;
        const startedAt=Date.now(),controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
        const task=(async()=>{
          const query=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE'});
          for(const r of ["'Budżet ogólny 2026'!A1:Q55","'Wykonanie 2026'!A1:Q55","'T1 Wynagrodzenia'!M3:M5"])query.append('ranges',r);
          const rows=(await sheetRequest('https://sheets.googleapis.com/v4/spreadsheets/'+testFileId+'/values:batchGet?'+query,{signal:controller.signal})).valueRanges;
          if(!Array.isArray(rows)||rows.length!==3||rows.some(r=>!Array.isArray(r.values)))throw Error('Niepełny odczyt archiwum.');
          const [ap,aa,salary]=rows.map(x=>x.values),v=salary[2]?.[0];
          const previousSalary=r2Day(salary[0]?.[0]).slice(0,7)==='2026-12'&&Number.isFinite(v)&&v>0&&Math.round(v*100)===Math.round(Number(aa?.[4]?.[13])*100)?Math.round(v*100)/100:null;
          for(let m=1;m<=12;m++)archiveDashboard(ap,aa,m,previousSalary);
          requireSheetSession(issued);
          if(!gate.hidden||window.budgetViewerRole!==role||window.budgetYearFallback!==fallback)throw Error('Sesja zmieniła się.');
          if(startedAt>=archiveReadAt){archivePlan=ap;archiveActual=aa;priorSalary=previousSalary;archiveReadAt=startedAt;fallback.priorSalary=priorSalary;}
        })();
        archiveRefreshFlight=task;
        try{await task;}finally{clearTimeout(timer);controller.abort();if(archiveRefreshFlight===task)archiveRefreshFlight=null;}
      }
      let yearCountAttempt=0,lastGoodYearCount=null,lastGoodYearCountAt=0;
      function paintYearCount(model,complete){
        if(role!=='owner'||window.budgetViewerRole!=='owner'||!gate.hidden||issued!==token||!sessionValid()||window.budgetYearFallback!==fallback)return;
        const badge=document.getElementById('pending-count');if(!badge)return;
        const next=yearQueueBadge(model,complete,lastGoodYearCount);
        if(!next.stale){lastGoodYearCount=next;lastGoodYearCountAt=Date.now();}
        badge.hidden=!next.text;badge.textContent=next.text;
        if(next.stale)badge.dataset.stale='true';else delete badge.dataset.stale;
        const tab=badge.closest('button');
        const stamp=lastGoodYearCountAt?' · '+new Date(lastGoodYearCountAt).toLocaleString('pl-PL'):'';
        tab.title=next.label+stamp;tab.setAttribute('aria-label','Przypisz. '+tab.title);
      }
      async function refreshYearCount(){
        if(role!=='owner'||issued!==token||!sessionValid())return;
        if(yearRefreshFlight){try{await yearRefreshFlight;}catch{}return;}
        if(Date.now()-yearCountAttempt<15000)return;
        try{await refreshYearSnapshot();}catch{}
      }
      // Fast financial snapshot: do not wait for the compressed legacy queue,
      // bank API controls or reconciliation before publishing new budget data.
      let yearCoreFlight=null,yearPostingTimer=null,postingDelay=1500;
      const yearSessionCurrent=()=>gate.hidden&&issued===token&&sessionValid()&&window.budgetViewerRole===role&&window.budgetYearFallback===fallback;
      function publishYearBudget(){if(yearSessionCurrent())window.dispatchEvent(new Event('budget-year-data-updated'));}
      async function refreshYearCore(){
        requireSheetSession(issued);
        if(!yearSessionCurrent())throw Error('Sesja zmieniła się.');
        if(yearCoreFlight)return yearCoreFlight;
        const task=(async()=>{
          const startedAt=Date.now(),controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
          try{
            const query=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE'});
            for(const r of ["'Plan aplikacji 2027'!A1:P100","'Wykonanie 2027'!A1:N130","'Zdarzenia 2027'!A1:S","'Dziennik 2027'!A1:O","'Budżet ogólny 2026'!A1:Q55","'Wykonanie 2026'!A1:Q55","'T1 Wynagrodzenia'!M3:M5","'Dyspozycje 2027'!A:K"])query.append('ranges',r);
            const reading=await sheetRequest('https://sheets.googleapis.com/v4/spreadsheets/'+testFileId+'/values:batchGet?'+query,{signal:controller.signal});
            const rows=reading.valueRanges;
            if(!Array.isArray(rows)||rows.length!==8||rows.some(r=>!Array.isArray(r.values)))throw Error('Niepełny odczyt danych.');
            const [plan,execution,alerts,journal,ap,aa,salary,decisions]=rows.map(x=>x.values);
            const v=salary[2]?.[0];
            const previousSalary=r2Day(salary[0]?.[0]).slice(0,7)==='2026-12'&&Number.isFinite(v)&&v>0&&Math.round(v*100)===Math.round(Number(aa?.[4]?.[13])*100)?Math.round(v*100)/100:null;
            const mergedDecisions=mergeVerifiedYearReceipts(decisions);
            const nextQueue=queueModel(alerts,{journal,decisions:mergedDecisions,legacyHistory,legacyReviews,legacyActive,legacyReady:yearLegacyReady,merchantDescriptions});
            if(!nextQueue.known)throw Error('Niepełny odczyt dziennika lub kolejki.');
            for(let m=1;m<=12;m++)monthOfPlan(plan,2027,m);
            // Real accounting discrepancies remain visible; never manufacture
            // confirmed journal values or overwrite the user's worksheets.
            yearDashboard(plan,execution,journal,1,undefined,previousSalary,alerts,mergedDecisions);
            requireSheetSession(issued);
            if(!yearSessionCurrent())throw Error('Sesja zmieniła się.');
            const changed=JSON.stringify([data.values,executionRows,alertRows,journalRows,decisionRows,priorSalary])!==JSON.stringify([plan,execution,alerts,journal,mergedDecisions,startedAt>=archiveReadAt?previousSalary:priorSalary]);
            data.values=plan;executionRows=execution;alertRows=alerts;journalRows=journal;decisionRows=mergedDecisions;
            if(startedAt>=archiveReadAt){archivePlan=ap;archiveActual=aa;priorSalary=previousSalary;archiveReadAt=startedAt;}
            yearReadAt=Date.now();fallback.priorSalary=priorSalary;
            paintYearCount(nextQueue,yearLegacyReady);
            if(changed)publishYearBudget();
          }finally{clearTimeout(timer);controller.abort();}
        })();
        yearCoreFlight=task;
        try{await task;}finally{if(yearCoreFlight===task)yearCoreFlight=null;}
      }
      function hasUnpostedYearDecisions(){
        const booked=new Set((journalRows||[]).slice(1).filter(r=>r[0]&&r[11]==='ZAKSIĘGOWANO'&&r[12]==='OK').flatMap(r=>[r[0],r[1],r[2]].flatMap(x=>String(x||'').split('|'))));
        return (yearDecisionRows(decisionRows)||[]).some(r=>r[0]&&String(r[1]).startsWith('2027-')&&r[7]==='TAK'&&!booked.has(String(r[0]))&&
          ((!r[8]&&!r[9])||r[8]==='ZAKSIĘGOWANO'));
      }
      // The timer is owned by the authenticated session, not by the queue
      // DOM. Leaving "Przypisz" no longer cancels confirmation reads.
      function scheduleYearPostingRefresh(delay=postingDelay){
        clearTimeout(yearPostingTimer);yearPostingTimer=null;
        if(!yearSessionCurrent()||!hasUnpostedYearDecisions())return;
        yearPostingTimer=setTimeout(async()=>{
          yearPostingTimer=null;
          if(!yearSessionCurrent())return;
          if(document.hidden){scheduleYearPostingRefresh(30000);return;}
          try{await refreshYearCore();}catch{}
          postingDelay=Math.min(30000,Math.max(3000,postingDelay*2));
          scheduleYearPostingRefresh();
        },delay);
      }
      function warmYearBudget(){
        if(yearSessionCurrent()&&!document.hidden&&Date.now()-yearReadAt>=5000)refreshYearCore().catch(()=>{});
      }
      async function refreshYearSnapshot() {
        requireSheetSession(issued);
        if(yearRefreshFlight)return yearRefreshFlight;
        yearCountAttempt=Date.now();
        const task=(async()=>{
          const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
          try{
            // The core publishes as soon as its own response arrives.
            const [,legacy,controls]=await Promise.all([
              refreshYearCore(),
              role==='owner'?readLegacyQueue(controller.signal).catch(()=>null):Promise.resolve(null),
              role==='owner'?readYearControls(controller.signal).catch(()=>null):Promise.resolve(null)
            ]);
            requireSheetSession(issued);
            if(!yearSessionCurrent())throw Error('Sesja zmieniła się.');
            yearLegacyReady=!!legacy; if(legacy){legacyHistory=legacy.history;legacyReviews=legacy.reviews;legacyActive=legacy.active;merchantDescriptions=legacy.descriptions;}
            reconciliation=null;
            if(controls&&legacy?.registry)try{reconciliation=yearReconciliation(controls.opening,journalRows,legacy.registry,alertRows,controls.bank,controls.cycle,controls.raw,[...legacy.reviews,...legacy.active],estimateYearCard(controls.bank,legacy.registry,alertRows,controls.inputs,issued));}catch(_){}
            paintYearCount(queueModel(alertRows,{journal:journalRows,decisions:decisionRows,legacyHistory,legacyReviews,legacyActive,legacyReady:yearLegacyReady,merchantDescriptions}),yearLegacyReady);
          }finally{clearTimeout(timer);controller.abort();}
        })();
        yearRefreshFlight=task;
        try{await task;}catch(error){yearLegacyReady=false;paintYearCount(null,false);throw error;}finally{if(yearRefreshFlight===task)yearRefreshFlight=null;}
      }
      function renderLegacyAssignment(d,e,refresh){
        const note=document.createElement('p');note.className='y-meta';note.setAttribute('role','status');
        const pick=document.createElement('button');pick.type='button';pick.textContent='Wybierz pozycję z grudnia 2026';pick.className='pick-open';
        const save=document.createElement('button');save.type='button';save.textContent='Zapisz przypisanie';save.className='expense-save';save.disabled=true;
        let prior=null,target=null,busy=false;
        const authorized=()=>{requireSheetSession(issued);if(role!=='owner'||window.budgetViewerRole!=='owner'||window.budgetYearFallback!==fallback)throw Error('Zaloguj się jako właściciel.');};
        const exact=(state)=>{
          const rows=pendingExpenses(state).filter(r=>r.key===e.legacyKey&&r.date===e.date&&r.amountCents===e.cents&&r.accountLabel==='R1'&&r.currency==='PLN'&&!r.decision&&!r.postedEvidence&&!r.bridgeArchived&&!r.bridgeBlocked&&!r.targetNeedsReview&&!r.internalTransfer&&!r.tradeTransfer&&!r.ownCardTransfer);
          if(rows.length!==1)throw Error('Operacja nie jest już dostępna do przypisania. Odśwież kolejkę.');
          return rows[0];
        };
        function setBusy(v){busy=v;d.setAttribute('aria-busy',String(v));pick.disabled=v;save.disabled=v||!target;}
        pick.onclick=async()=>{if(busy)return;setBusy(true);note.textContent='Wczytuję pozycje budżetu 2026…';try{
          authorized();const state=await readPhoneQueue();authorized();const row=exact(state);
          if(!d.isConnected)return;
          const items=BudgetPicker.index(state.data.existingRows,e.date.slice(0,7)),hints=BudgetPicker.recommendations(items,state.rows,row.description);
          if(!items.length)throw Error('Brak pozycji dla miesiąca '+e.date.slice(0,7)+'.');
          note.textContent='';BudgetPicker.open(items,hints,item=>{target=item;prior=state.data;pick.textContent=item.label;save.disabled=false;},null);
        }catch(error){note.textContent=error.message;}finally{setBusy(false);}};
        save.onclick=async()=>{if(busy||!target||!prior)return;setBusy(true);note.textContent='Sprawdzam, czy operacja nie została już rozliczona…';
          try{authorized();const req={key:e.legacyKey,date:e.date,amountCents:e.cents,sheetName:target.sheet,targetManualKey:target.key};const now=await readPhoneQueue();authorized();const row=exact(now);
            if(!now.data.existingRows.some(t=>t.key===target.key&&t.sheet===target.sheet&&t.month===e.date.slice(0,7))||assignmentGuard(prior,req)!==assignmentGuard(now.data,req))throw Error('Zmieniły się dane. Wybierz kategorię ponownie.');
            submitAssignment('ASSIGN_V1',req,row,now.data,null);target=null;prior=null;note.textContent='Dyspozycja przekazana do księgowania grudnia. Nie przypisuj ponownie.';pick.hidden=true;save.hidden=true;
            setBusy(false);refresh();
          }catch(error){note.textContent=error.message;setBusy(false);}
        };
        d.append(pick,save,note);
      }
      const decisionRange=encodeURIComponent("'Dyspozycje 2027'!A:K");
      async function submitYearDecision(req){
        if(role!=='owner'||window.budgetViewerRole!=='owner'||issued!==token||!sessionValid())throw Error('Zaloguj się jako właściciel.');
        if(!yearLegacyReady||!validYearRequest(req,alertEvidence(alertRows)||[],data.values,journalRows))throw Error('Niepoprawna dyspozycja.');
        const base='https://sheets.googleapis.com/v4/spreadsheets/'+testFileId;
        const read=path=>sheetRequest(base+path);
        const verify=async(rows)=>{
          const list=yearDecisionRows(rows??(await read('/values/'+decisionRange+'?valueRenderOption=UNFORMATTED_VALUE')).values);
          if(list===null)throw Error('Nieprawidłowy rejestr dyspozycji.');
          const found=list.filter(r=>String(r[0])===req[0]);
          if(!found.length)return null;
          if(found.some(r=>req.some((v,i)=>(i<8||i===10)&&String(v)!==String(r[i]??''))))throw Error('Istnieje inna dyspozycja dla tego alertu; odśwież i sprawdź.');
          const last=found[found.length-1].slice();
          requireSheetSession(issued);
          if(window.budgetViewerRole!=='owner'||window.budgetYearFallback!==fallback||!gate.hidden)throw Error('Sesja zmieniła się.');
          verifiedYearReceipts.set(String(last[0]),last);
          const header=decisionRows?.[0]||['ID Gmail','Data ISO','Rachunek','Grosze','Typ','Kategoria','Podkategoria','Zatwierdź TAK','Stan','Wynik','Dane operacji JSON'];
          decisionRows=mergeVerifiedYearReceipts([header,...list]);
          publishYearBudget();postingDelay=1500;scheduleYearPostingRefresh(0);
          paintYearCount(queueModel(alertRows,{journal:journalRows,decisions:decisionRows,legacyHistory,legacyReviews,legacyActive,legacyReady:yearLegacyReady,merchantDescriptions}),yearLegacyReady);
          return {message:(last[8]||'Zapisano')+(last[9]?' · '+last[9]:' · oczekuje na księgowanie.'),receipt:last};
        };
        const q=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE'});q.append('ranges',"'Dziennik 2027'!A1:O");q.append('ranges',"'Dyspozycje 2027'!A:K");q.append('ranges',"'Zdarzenia 2027'!A1:S");
        const [latestRead,meta]=await Promise.all([read('/values:batchGet?'+q),read('?fields=sheets(properties(sheetId,title))')]);
        const latest=latestRead.valueRanges;const latestJournal=latest?.[0]?.values,latestDecisions=latest?.[1]?.values,latestAlerts=latest?.[2]?.values;
        if(!latestJournal||!latestDecisions||!latestAlerts)throw Error('Niepełny odczyt rejestru dyspozycji.');
        const before=await verify(latestDecisions);if(before)return before;
        const check=queueModel(latestAlerts,{journal:latestJournal,decisions:latestDecisions,legacyHistory});
        const peer=JSON.parse(req[10]).peer;
        const correction=req[4]==='KOREKTA',original=JSON.parse(req[10]).original;
        if(!check.known||!validYearRequest(req,alertEvidence(latestAlerts)||[],data.values,latestJournal)||(!correction&&!req[0].startsWith('manual_')&&!check.pending.some(e=>e.id===req[0]))||(peer&&!check.pending.some(e=>e.id===peer))||(correction&&latestDecisions.slice(1).some(r=>{try{return r[4]==='KOREKTA'&&JSON.parse(r[10]).original===original;}catch{return false;}})))throw Error('Stan źródła się zmienił. Odśwież kolejkę przed przypisaniem.');
        const id=meta.sheets?.find(x=>x.properties?.title==='Dyspozycje 2027')?.properties?.sheetId;
        if(!Number.isInteger(id))throw Error('Brak rejestru dyspozycji.');
        requireSheetSession(issued);
        if(window.budgetViewerRole!=='owner')throw Error('Brak dostępu.');
        const cell=x=>({userEnteredValue:typeof x==='number'?{numberValue:x}:{stringValue:x}});
        const requests=[
          ...[req[0],...(peer?[peer]:[])].map(key=>({addNamedRange:{namedRange:{name:'BUDGET27_REQUEST_'+key,range:{sheetId:id,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:1}}}})),
          {appendCells:{sheetId:id,fields:'userEnteredValue',rows:[{values:req.map(cell)}]}}
        ];
        try{
          const answer=await fetch(base+':batchUpdate',{method:'POST',headers:{Authorization:'Bearer '+issued,'Content-Type':'application/json'},cache:'no-store',credentials:'omit',redirect:'error',body:JSON.stringify({requests})});
          if(!answer.ok)throw Error('HTTP '+answer.status);
        }catch(error){
          const recovered=await verify();if(recovered)return recovered;
          throw Error('Nie potwierdzono dyspozycji. Odśwież przed kolejną próbą.');
        }
        const observed=await verify();
        if(!observed)throw Error('Nie potwierdzono dyspozycji. Odśwież przed ponowieniem.');
        return observed;
      }

      if(!decisionRows)try{decisionRows=(await sheetRequest('https://sheets.googleapis.com/v4/spreadsheets/'+testFileId+'/values/'+decisionRange+'?valueRenderOption=UNFORMATTED_VALUE')).values||null;}catch(_){}
      if (issued !== token || !sessionValid()) throw Error('Sesja zmieniła się. Otwórz budżet ponownie.');
      if (started && window.budgetViewerRole !== role) { location.reload(); return; }
      window.budgetViewerRole = role;
      rememberAccountHint();
      // Do not seed the live dashboard with fabricated zero values or December actuals.
      let selected=period;
      try{const saved=JSON.parse(sessionStorage.getItem('budget-period-v73'));if((saved?.year===2026||saved?.year===2027)&&Number.isInteger(saved.month)&&saved.month>=1&&saved.month<=12)selected=saved;sessionStorage.removeItem('budget-period-v73');}catch(_){}
      const stamped=d=>{d.native.readAt=yearReadAt;return d;};
      const fallback = window.budgetYearFallback = { period, selected, archive:false,
        dashboard: month=>stamped(yearDashboard(data.values,executionRows,journalRows,month,undefined,priorSalary,alertRows,decisionRows)),
        category: (month,name)=>yearCategory(data.values,executionRows,journalRows,month,name,priorSalary,alertRows,archivePlan,archiveActual,new Date(),archivedExpenseHistory,decisionRows),
        refreshCategoryHistory,categoryHistoryFresh:()=>!!archivedExpenseHistory&&Date.now()-expenseHistoryAt<120000,
        archiveDashboard: month=>{const d=archiveDashboard(archivePlan,archiveActual,month,priorSalary);d.native.readAt=archiveReadAt;return d;},
        decemberClose:()=>decemberClose(archiveActual,priorSalary),
        priorSalary,
        archiveCategory:(month,name)=>archiveCategory(archivePlan,archiveActual,month,name,archivedExpenseHistory),
        refresh: refreshYearSnapshot, refreshBudget:refreshYearCore, warmBudget:warmYearBudget, refreshArchive:refreshArchiveSnapshot, refreshCount:refreshYearCount,
        assignmentProgress:()=>{
          const root=document.querySelector('#app #budget-year-plan.assignment-wrap');
          if(root)root.dispatchEvent(new Event('budget-year-queue-refresh'));
          else refreshYearSnapshot().catch(()=>{});
        },
        renderQueue: host => {
          const opts=()=>({planRows:data.values,decisions:decisionRows,journal:journalRows,legacyReviews,legacyHistory,legacyActive,legacyReady:yearLegacyReady,merchantDescriptions,reconciliation,renderLegacyAssignment:role==='owner'&&yearLegacyReady?renderLegacyAssignment:null,submit:role==='owner'&&yearLegacyReady?submitYearDecision:null,openTradeInterest:role==='owner'?(account,mount,onSaved,onClose)=>{if(issued!==token||!sessionValid()||!gate.hidden||window.budgetViewerRole!=='owner'||window.budgetYearFallback!==fallback||!['TRRazem','TREwa'].includes(account))throw Error('Sesja wygasła lub zmieniła się. Otwórz budżet ponownie.');return openInterestForm(message=>{onSaved(message);window.dispatchEvent(new Event('budget-assignment-saved'));refreshYearSnapshot().catch(()=>{}).then(()=>refreshArchiveSnapshot().catch(()=>{}));},account,mount,onClose);}:null});
          const retry=async()=>{await refreshYearSnapshot();return {alerts:alertRows,options:opts()};};
          const loading=document.createElement('section');loading.className='assignment-wrap';loading.textContent='Wczytuję kolejkę i historię…';host.replaceChildren(loading);
          const render=()=>{
            if(!loading.isConnected)return null;
            return showYearQueue(alertRows,retry,host,()=>window.showMainDashboard(),opts());
          };
          // Read the latest journal and both histories on entry as well as manual refresh.
          refreshYearSnapshot().then(render).catch(()=>{const root=render();if(root){const p=document.createElement('p');p.className='y-note';p.dataset.yearQueueWarning='';p.textContent='Nie udało się odświeżyć kolejki. Zachowano ostatni odczyt. Spróbuj ponownie.';root.append(p);}});
        } };
      status.textContent='Budżet 2027';
      const alreadyStarted=started;
      startBudgetApp();
      scheduleYearPostingRefresh();
      if(role==='owner'){paintYearCount(null,false);scheduleExpenseCountWarmup();}
      if (alreadyStarted && typeof window.showMainDashboard === 'function') window.showMainDashboard();
      try{if(sessionStorage.getItem('budget-open-queue-v74')==='1'){sessionStorage.removeItem('budget-open-queue-v74');if(role==='owner')setTimeout(()=>window.openAssignments_(),0);}}catch(_){}
      return;
    }
    if (token !== issued || !sessionValid()) throw Error('Sesja zmieniła się. Otwórz budżet ponownie.');
    if (started && window.budgetYearFallback) { location.reload(); return; }
    if (!['owner','viewer'].includes(result?.role)) throw Error('To konto nie ma dostępu do tego wdrożenia.');
    const previousRole=window.budgetViewerRole;
    window.budgetViewerRole = result.role;
    try{localStorage.setItem(verifiedKey,testFileId);}catch(_){}
    rememberAccountHint();
    // A changed role requires a new application instance, not the previous role's controls.
    if(started&&previousRole!==result.role){location.reload();return;}
    if (cached) {
      window.budgetOpeningDashboard = cached;
      startBudgetApp();
      scheduleExpenseCountWarmup();
      return;
    }
    const dashboard = result.dashboard;
    if (!Array.isArray(dashboard?.categories) || Number(dashboard.year) !== args[0] || Number(dashboard.monthNumber) !== args[1])
      throw Error('Serwer nie zwrócił danych za bieżący miesiąc.');
    const fresh = await checkedDashboard(dashboard, args, true);
    if (token !== issued || !sessionValid()) throw Error('Sesja zmieniła się. Otwórz budżet ponownie.');
    const stamp=Date.now();
    try {
      if(localStorage.getItem(cacheKey)!==testFileId) {
        for(const key of ['budzet-last-dashboard-v1','budzet-month-dashboard-cache-v1','budzet-category-details-v1','budzet-last-refresh-state-v1','budzet-pwa-dashboard-cache-v1','budzet-pwa-month-cache-v1','budzet-pwa-category-cache-v1','budzet-pwa-refresh-state-v1']) localStorage.removeItem(key);
        // Cache cleanup cannot invalidate a verified Google grant.
        try{const runtime=await caches.open('budzet-rodzinny-runtime-v8');
          for(const path of ['./__budget_runtime_v10__.json','./__budget_runtime_v8__.json']) await runtime.delete(new URL(path,location.href).href);
        }catch(_){} 
      }
      localStorage.setItem('budzet-last-dashboard-v1',JSON.stringify({timestamp:stamp,data:fresh}));
      localStorage.setItem(verifiedKey,testFileId);
      localStorage.setItem(cacheKey,testFileId);
    } catch (_) { /* Private mode can deny local storage. Current result still renders. */ }
    window.budgetOpeningDashboard = {timestamp:stamp,data:fresh};
    window.budgetStartupSnapshot = fresh.sync;
    startBudgetApp();
    scheduleExpenseCountWarmup();
  }
  function report(error){lock(error.message||'Nie udało się otworzyć budżetu. Spróbuj ponownie.');button.disabled=false;}
  async function chooseFile(){
    if(!window.gapi)await script('https://apis.google.com/js/api.js');
    await new Promise((ok,fail)=>window.gapi.load('picker',{callback:ok,onerror:fail,timeout:15000,ontimeout:fail}));
    const p=window.google.picker;
    new p.PickerBuilder().setAppId('346154367588').setDeveloperKey('AIzaSyBCaybFVVbdmHD7k15icRep3CrYouw7I58').setOAuthToken(token)
      .setOrigin(location.origin).addView(new p.DocsView(p.ViewId.SPREADSHEETS).setFileIds(testFileId))
      .setCallback(async e=>{
        if(e.action===p.Action.CANCEL){status.textContent='Nie wybrano arkusza.';return;}
        if(e.action!==p.Action.PICKED)return;
        const selected=e.docs?.[0];
        if(!selected?.id){report(Error('Google nie zwrócił identyfikatora wybranego arkusza.'));return;}
        if(selected.id!==testFileId){
          report(Error('Wybrano inny plik. Wybierz arkusz budżetu rodzinnego.'));
          return;
        }
        try{
          status.textContent='Sprawdzanie dostępu do wybranego arkusza…';
          const check=await fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(selected.id)+'?fields=id,name,mimeType',
            {headers:{Authorization:'Bearer '+token},cache:'no-store'});
          if(!check.ok)throw Error('Google Drive nie przyznał aplikacji dostępu do wybranego arkusza (HTTP '+check.status+').');
          const file=await check.json();
          if(file.id!==testFileId)throw Error('Odpowiedź Google Drive dotyczy innego arkusza.');
          // The exact file was checked with Drive; remember this grant even if the budget API is temporarily unavailable.
          fileVerifiedToken=token;
          try { localStorage.setItem(verifiedKey,testFileId); } catch (_) {}
          status.textContent='Otwieranie budżetu…';
          await openBudgetOnce();
        }catch(err){report(err);}
      }).build().setVisible(true);
  }
  gate.querySelector('[data-file]').onclick=()=>{
    status.textContent='Otwieranie wyboru arkusza…';
    chooseFile().catch(err=>report(Error(err?.message||'Nie udało się otworzyć wyboru arkusza.')));
  };
  lock('Łączenie z Google…');
  // A valid session can verify access without waiting for the login UI library.
  const startupSessionRestored = restoreSession();
  if (startupSessionRestored) {
    gate.querySelector('[data-file]').hidden=true;
    status.textContent='Otwieranie budżetu…';
    openBudgetOnce().catch(err=>{
      // Network failures, service quotas or slow backend responses are NOT token revocation.
      // Keep the valid session and allow one-tap retry without another Google account chooser.
      if(sessionValid())report(Error('Chwilowo nie udało się otworzyć budżetu. Dotknij „Ponów otwarcie budżetu”.'));
      else report(err);
    });
  }
  script('https://accounts.google.com/gsi/client').then(()=>{
    client=window.google.accounts.oauth2.initTokenClient({client_id:clientId,scope:'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email',include_granted_scopes:false,
      error_callback:()=>lock('Logowanie zostało przerwane. Możesz spróbować ponownie.'),
      callback:async result=>{
        if(result.error || !result.access_token){lock('Google nie udzielił dostępu.');return;}
        if(!window.google.accounts.oauth2.hasGrantedAllScopes(result,'https://www.googleapis.com/auth/drive.file')){lock('Google nie udzielił dostępu do pliku budżetu.');return;}
        token=result.access_token;expires=Date.now()+(Number(result.expires_in)-30)*1000;rememberSession();
        status.textContent='Sprawdzanie dostępu…';
        try {
          await openBudgetOnce();
        } catch(err) { report(err); }
      }});
    // Google requires a user gesture for browser token authorization on iOS.
    // Retry a still-valid session first, without requesting an unnecessary new token.
    button.onclick=()=>{
      if(button.disabled)return;
      button.disabled=true;
      if(sessionValid()) {
        openBudgetOnce().catch(err=>report(err));
        return;
      }
      const hint=accountHint();
      const options={prompt:(remembered()||hint)?'':'select_account'};
      if(hint)options.login_hint=hint;
      client.requestAccessToken(options);
    };
    const switchAccount=gate.querySelector('[data-switch-account]');
    if(switchAccount)switchAccount.onclick=()=>{
      // Explicit account change only. No account guessing or automatic bypass.
      try{for(const key of [accountHintKey,verifiedKey,cacheKey])localStorage.removeItem(key);}catch(_){}
      fileVerifiedToken='';clearSession();token='';expires=0;
      button.disabled=true;switchAccount.disabled=true;
      client.requestAccessToken({prompt:'select_account'});
    };
    if (!startupSessionRestored) {
      lock(accountHint() ? 'Witaj ponownie' : 'Witaj w budżecie rodzinnym');
    } else {
      // The SDK may finish while the startup read is still running.
      // Avoid duplicate requests if the user taps while it is in flight.
      if(!openingPromise && !gate.hidden) lock(status.textContent||'Ponów otwarcie budżetu.');
      button.disabled=!!openingPromise;
    }
  }).catch(error=>{
    // Failure of the login UI must not hide an already authorized session.
    if (!token || Date.now() >= expires) report(error);
  });
})();






