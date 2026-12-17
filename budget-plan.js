'use strict';
const BudgetPlan = (() => {
  const firstTransferLedgerMonth = 202612;
  const pln=new Intl.NumberFormat('pl-PL',{style:'currency',currency:'PLN',useGrouping:true});
  const money = cents => pln.format(cents/100);
  function usesTransferLedger(data){
    return Number(data.year)*100+Number(data.monthNumber)>=firstTransferLedgerMonth;
  }
  function totals(entries, month, base) {
    let saved=0, reserved=0, incoming=0;
    for (const entry of entries) {
      if(entry.target===month) incoming+=entry.cents;
      if(entry.source!==month) continue;
      if(entry.kind==='save') saved+=entry.cents;
      else reserved+=entry.cents;
    }
    return {saved,reserved,incoming,available:base+incoming-saved-reserved};
  }
  // Cache only confirmed monthly adjustments. Dashboard amounts can refresh independently.
  const cacheKey='budget-2026-test-confirmed-plan-offsets-v1';
  let confirmed;
  function cachedOffsets(){
    if(confirmed)return confirmed;
    try{
      const value=JSON.parse(localStorage.getItem(cacheKey));
      if(value && Number.isSafeInteger(value.revision) && value.offsets &&
        Object.values(value.offsets).every(Number.isSafeInteger))confirmed=value;
    }catch{ /* Storage can be unavailable in private browsing. */ }
    return confirmed;
  }
  function canRestore(data){
    return !usesTransferLedger(data) || data.financialFlows?.savings===0 || (data.fundsBasis?.version===1 &&
      Number.isSafeInteger(data.fundsBasis.cents) && Number.isSafeInteger(data.fundsBasis.forecastCents));
  }
  // Newly fetched snapshots carry a verified budget amount. The legacy raw field
  // is retained only for restoring older card preview receipts and older releases.
  function baseCents(data,rawCents=Math.round(Number(data.wolneSrodki)*100)){
    if(data.fundsBasis?.version===1 && rawCents===Math.round(Number(data.wolneSrodki)*100))return data.fundsBasis.cents;
    const ownFlow=Number(data.financialFlows?.savings);
    return rawCents+(usesTransferLedger(data) && Number.isFinite(ownFlow) ? Math.round(ownFlow*100) : 0);
  }
  function available(data){
    const plan=cachedOffsets();
    if(!plan)return null;
    const month=data.year+'-'+String(data.monthNumber).padStart(2,'0');
    const preview=window.budgetViewerRole==='owner'?window.expensePreview?.base(data):null;
    return ((preview??baseCents(data))+(plan.offsets[month]||0))/100;
  }
  function fundsCaption(){
    return 'Środki pozostające po bieżących wydatkach';
  }
  function savingsCaption(month){
    const cents=cachedOffsets()?.monthlySaved?.[month]||0;
    if(!cents)return '';
    const decimals=cents%100===0?0:2;
    const amount=(cents/100).toLocaleString('pl-PL',{useGrouping:true,minimumFractionDigits:decimals,maximumFractionDigits:decimals});
    return 'Po odłożeniu '+amount+' zł na oszczędności';
  }
  function remember(state){
    if(!Number.isSafeInteger(state?.revision)||!Array.isArray(state.entries))return;
    const previous=cachedOffsets();
    if(previous && previous.revision>state.revision)return;
    const offsets={}, savings={}, monthlySaved={};
    for(const e of state.entries){
      if(!Number.isSafeInteger(e.cents))return;
      if(e.cancelled)continue;
      offsets[e.source]=(offsets[e.source]||0)-e.cents;
      if(e.kind==='save'){
        monthlySaved[e.source]=(monthlySaved[e.source]||0)+e.cents;
        if(!e.transfer)savings[e.source]=(savings[e.source]||0)+e.cents;
      }
      if(e.target)offsets[e.target]=(offsets[e.target]||0)+e.cents;
    }
    const next={revision:state.revision,offsets,savings,monthlySaved};
    if(JSON.stringify(previous)===JSON.stringify(next))return;
    confirmed=next;
    try{localStorage.setItem(cacheKey,JSON.stringify(confirmed));}catch{}
    document.dispatchEvent(new Event('budget-plan-balance'));
  }
  // All amounts are integer cents. Own-account transfers and savings funding
  // are deliberately excluded; they cannot turn a monthly deficit into income.
  function readMonthSummary(data, plan, actual){
    if(!Array.isArray(plan)||!Array.isArray(actual))return null;
    const period=data.year+'-'+String(data.monthNumber).padStart(2,'0');
    const get=(rows,row)=>{
      const v=rows[row-4]?.values?.[0]?.effectiveValue;
      if(!v || v.stringValue==='')return 0;
      return Number.isFinite(v.numberValue)?Math.round(v.numberValue*100):NaN;
    };
    const date=rows=>{
      const serial=rows[0]?.values?.[0]?.effectiveValue?.numberValue;
      return Number.isFinite(serial)?new Date((serial-25569)*86400000).toISOString().slice(0,7):'';
    };
    if(date(plan)!==period||date(actual)!==period)return null;
    const sum=(rows,start,end)=>Array.from({length:end-start+1},(_,i)=>get(rows,start+i)).reduce((a,b)=>a+b,0);
    const plannedIncome=sum(plan,5,8),plannedExpenses=sum(plan,14,25),spent=sum(actual,14,25);
    if(Math.abs(spent-Math.round(Number(data.wydatki)*100))>1 ||
       Math.abs(spent-get(actual,26))>1 || Math.abs(plannedExpenses-get(plan,26))>1)return null;
    let remaining=0;
    for(let row=14;row<=25;row++)remaining+=Math.max(0,get(plan,row)-get(actual,row));
    const capitalGroups=[
      [get(plan,29),get(actual,31)],
      [get(plan,30),sum(actual,32,36)+sum(actual,42,43)],
      [get(plan,31),get(actual,38)],
      [get(plan,32),get(actual,37)]
    ];
    const plannedCapital=capitalGroups.reduce((s,[p])=>s+p,0);
    const actualCapital=capitalGroups.reduce((s,[,a])=>s+a,0);
    // Redemption does not imply a new plan to repurchase the redeemed amount.
    const remainingCapital=capitalGroups.reduce((s,[p,a])=>s+Math.max(0,p-Math.max(0,a)),0);
    const values={plannedIncome,plannedExpenses,spent,remaining,plannedCapital,actualCapital,remainingCapital};
    if(!Object.values(values).every(Number.isSafeInteger))return null;
    return {version:1,period,...values};
  }
  function monthOutlook(data){
    const b=data.monthSummary, period=data.year+'-'+String(data.monthNumber).padStart(2,'0');
    if(b?.version!==1||b.period!==period)return null;
    const keys=['plannedIncome','plannedExpenses','spent','remaining','plannedCapital','actualCapital','remainingCapital'];
    if(!keys.every(k=>Number.isSafeInteger(b[k])))return null;
    const future=!data.isClosedMonth&&!data.isCurrentMonth;
    if(!future && (!canRestore(data)||!Number.isSafeInteger(data.fundsBasis?.cents)))return null;
    const offsets=cachedOffsets();
    // A saving decision is part of this month's surplus, not another expense.
    const carry=(offsets?.offsets?.[period]||0)+(offsets?.monthlySaved?.[period]||0);
    const remaining=data.isClosedMonth?0:future?b.plannedExpenses:b.remaining;
    const capital=data.isClosedMonth?b.actualCapital:future?b.plannedCapital:b.actualCapital+b.remainingCapital;
    const forecastExpenses=future?b.plannedExpenses:b.spent+remaining;
    const forecastIncome=future?b.plannedIncome:baseCents(data)+b.spent+b.actualCapital;
    const result=forecastIncome+carry-forecastExpenses-capital;
    return {...b,remaining,capital,forecastExpenses,forecastIncome,carry,result,future,closed:!!data.isClosedMonth};
  }
  const safeLabel=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
  const signed=n=>(n>0?'+':n<0?'−':'')+money(Math.abs(n));
  function paymentDays(rows,period,today){
    if(!Array.isArray(rows)||today.slice(0,7)!==period)return null;
    const days=new Date(Date.UTC(+period.slice(0,4),+period.slice(5),0)).getUTCDate();
    const events=[];
    for(const [header,end,account] of [[0,18,'Konto podstawowe'],[20,23,'Konto Select']]){
      if(rows[header]?.[0]!==account || !String(rows[end]?.[0]).startsWith('RAZEM'))return null;
      const seen=new Set();
      for(let col=1;col<=12;col++){
        const day=Number(rows[header][col]);
        if(!Number.isInteger(day)||day<1||day>31||seen.has(day))return null;
        seen.add(day);
        const date=period+'-'+String(day).padStart(2,'0');
        if(day>days||date<today)continue;
        for(let i=header+1;i<end;i++){
          const amount=rows[i]?.[col],name=rows[i]?.[0];
          if(amount==null||amount===''||amount===0)continue;
          if(!Number.isFinite(amount)||amount<0||typeof name!=='string'||!name.trim())return null;
          events.push({date,account,name,cents:Math.round(amount*100)});
        }
      }
    }
    return events.sort((a,b)=>a.date.localeCompare(b.date));
  }
  function attachCalendar(node,period){
    const box=node?.querySelector?.('[data-calendar]');
    if(!box||!window.budgetPlanApi?.paymentDays)return;
    let loading=false,loadedAt=0;
    node.ontoggle=async()=>{
      if(!node.isConnected||!node.open||loading||Date.now()-loadedAt<60000)return;
      loading=true;
      box.textContent='Sprawdzam terminy…';
      try{
        const rows=await window.budgetPlanApi.paymentDays();
        if(!node.isConnected)return;
        const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
        const events=paymentDays(rows,period,today);
        if(!events)throw Error();
        box.replaceChildren(element('h3','Najbliższe terminy'));
        box.append(element('p','Orientacyjny plan z arkusza „Planowanie”. Terminy mogą być nieaktualne. Nie potwierdzają zaległości i nie zmieniają prognozy.'));
        if(!events.length)box.append(element('p','Brak dalszych terminów w planie na ten miesiąc.'));
        function line(e){
          const row=element('div',''),name=element('span',e.name);
          row.className='due-line';
          name.append(element('small',e.account));
          row.append(element('b',e.date===today?'Dziś':e.date.slice(8)+'.'+e.date.slice(5,7)),name,element('strong',money(e.cents)));
          return row;
        }
        for(const e of events.slice(0,3))box.append(line(e));
        if(events.length>3){
          const more=element('details','');
          more.append(element('summary','Pozostałe terminy · '+(events.length-3)));
          for(const e of events.slice(3))more.append(line(e));
          box.append(more);
        }
        loadedAt=Date.now();
      }catch{
        box.replaceChildren(element('p','Nie udało się potwierdzić układu lub odczytać terminów.'),action('Spróbuj ponownie',()=>node.ontoggle()));
      }finally{loading=false;}
    };
    if(node.open)node.ontoggle();
  }
  function outlookBridge(data,o,row){
    if(o.future||o.closed)return '';
    const before=o.result+o.remaining+o.remainingCapital;
    const expected=data.fundsBasis.forecastCents;
    const saved=cachedOffsets()?.monthlySaved?.[o.period]||0;
    const preview=window.budgetViewerRole==='owner'&&window.expensePreview?.base(data)!=null;
    const categories=(Array.isArray(data.categories)?data.categories:[]).map(c=>({name:c.name,plan:Math.round(c.budget*100),spent:Math.round(c.execution*100)}));
    const sum=fn=>categories.reduce((s,c)=>s+fn(c),0);
    const consistent=categories.length&&data.categories.every(c=>Number.isFinite(c.budget)&&Number.isFinite(c.execution))&&sum(c=>c.plan)===o.plannedExpenses&&sum(c=>c.spent)===o.spent&&
      sum(c=>Math.max(0,c.plan-c.spent))===o.remaining;
    const unspent=consistent?categories.filter(c=>c.plan>c.spent).sort((a,b)=>(b.plan-b.spent)-(a.plan-a.spent)):[];
    const largest=consistent?categories.filter(c=>c.spent>c.plan).sort((a,b)=>(b.spent-b.plan)-(a.spent-a.plan)).slice(0,2):[];
    return '<h3>Do końca miesiąca</h3><dl>'+
      row('Po dotychczasowych wydatkach',before)+
      (expected>0?row('W tym oczekiwane wynagrodzenie',expected,'included'):'')+
      row('Pozostały plan wydatków',-o.remaining)+
      (o.remainingCapital?row('Pozostałe nadpłaty i inwestycje',-o.remainingCapital):'')+
      row('Prognozowany wynik',o.result,'outlook-total')+'</dl>'+
      (saved?'<p>Odłożono już '+money(saved)+'. Ta kwota jest częścią wyniku miesiąca.</p>':'')+
      (preview?'<p>Na głównej karcie widzisz podgląd po przypisaniu. Prognoza czeka na potwierdzenie zapisu.</p>':'')+
      (largest.length?'<h3>Największe przekroczenia planu</h3><dl>'+largest.map(c=>row(safeLabel(c.name),c.spent-c.plan)).join('')+'</dl>':'')+
      (unspent.length?'<details class="outlook-calculation"><summary>W tym miesiącu · pozostałe limity</summary><dl>'+unspent.map(c=>row(safeLabel(c.name),c.plan-c.spent)).join('')+'</dl><p>To niewykorzystane limity kategorii. Nie musisz wydać całej kwoty.</p></details>':'')+
      (window.budgetViewerRole==='owner'?'<section data-calendar aria-live="polite"></section>'+(window.datesButton_?.()||''):'');
  }
  function monthSummaryHtml(data){
    if(!usesTransferLedger(data))return '';
    const o=monthOutlook(data);
    if(!o)return '<details class="month-outlook is-unknown" id="month-outlook"><summary><span class="outlook-heading"><small>Bilans miesiąca</small><strong>Oczekuje na aktualne dane</strong></span><span class="outlook-chevron" aria-hidden="true">⌄</span></summary><div class="outlook-body">Odśwież budżet, aby odczytać plan i prognozę. Brak danych nie oznacza zbilansowanego miesiąca.</div></details>';
    const state=o.result>0?'positive':o.result<0?'negative':'neutral';
    const title=o.closed?(o.result<0?'Niedobór miesiąca':o.result>0?'Nadwyżka miesiąca':'Budżet się bilansuje'):
      o.result<0?'Do pokrycia z oszczędności':o.result>0?'Zostanie na oszczędności':'Budżet się bilansuje';
    const row=(label,cents,extra='')=>'<div class="'+extra+'"><dt>'+label+'</dt><dd>'+money(cents)+'</dd></div>';
    const planResult=o.plannedIncome-o.plannedExpenses-o.plannedCapital;
    const delta=o.result-o.carry-planResult;
    const compare=o.closed?'':delta<0?'Wynik gorszy od planu o '+money(-delta)+'.':delta>0?'Wynik lepszy od planu o '+money(delta)+'.':'Wynik zgodny z planem.';
    const current=!o.closed&&!o.future;
    const label=o.closed?'Wynik miesiąca':o.future?'Plan miesiąca':'Prognoza na koniec miesiąca';
    const direction=o.closed||o.future?(o.result<0?'Niedobór':o.result>0?'Nadwyżka':'Budżet się bilansuje'):
      (o.result<0?'Z oszczędności':o.result>0?'Na oszczędności':'Budżet się bilansuje');
    return '<details class="month-outlook is-'+state+'" id="month-outlook"><summary aria-label="'+label+'. '+title+' '+signed(o.result)+'">'+
      '<span class="outlook-heading"><small>'+label+'</small><span class="outlook-result"><span>'+direction+'</span><strong>'+signed(o.result)+'</strong></span></span><span class="outlook-chevron" aria-hidden="true">⌄</span></summary>'+
      '<div class="outlook-body">'+outlookBridge(data,o,row)+
      (current?'<details class="outlook-calculation"><summary>Pełne wyliczenie</summary>':'')+
      '<dl>'+row('Plan wpływów',o.plannedIncome)+row('Plan wydatków',o.plannedExpenses)+row('Plan nadpłat i inwestycji netto',o.plannedCapital)+
      (o.future?'':row('Wydano',o.spent))+
      (current?row('Pozostałe wydatki według planu',o.remaining)+row('Przewidywane wydatki razem',o.forecastExpenses,'outlook-subtotal'):'')+
      (o.future?'':row(o.closed?'Wpływy':'Wpływy w prognozie',o.forecastIncome)+row('Nadpłaty i inwestycje netto',o.capital))+
      (o.carry?row('Rezerwy z / na inne miesiące',o.carry):'')+row(label,o.result,'outlook-total')+'</dl>'+
      (current?'</details><p>'+compare+'</p>':'')+
      '<p class="outlook-note">'+(o.closed?'Miesiąc zamknięty.':o.future?'Kwoty według planu.':'Prognoza zakłada wykorzystanie pozostałych limitów. Pokazuje wynik budżetu, a nie saldo konta ani kwotę do przelania dziś.')+' Przelewy między własnymi kontami nie są dochodem.</p></div></details>';
  }
  function refreshMonthSummary(data){
    const node=document.getElementById('month-outlook');
    if(!node)return;
    const open=node.open;
    const expanded=Array.from(node.querySelectorAll?.('.outlook-calculation[open]')||[],d=>d.querySelector('summary').textContent);
    node.outerHTML=monthSummaryHtml(data);
    const next=document.getElementById('month-outlook');
    if(!next)return;
    next.open=open;
    for(const d of next.querySelectorAll?.('.outlook-calculation')||[])d.open=expanded.includes(d.querySelector('summary').textContent);
    attachCalendar(next,data.monthSummary?.period);
  }
  let updateActiveCard;
  const element=(tag,label)=>Object.assign(document.createElement(tag),{textContent:label});
  function action(label,run) {
    const button=element('button',label);
    button.type='button';button.onclick=run;return button;
  }
  async function mount(root,data,api) {
    if(!root)return;
    const month=data.year+'-'+String(data.monthNumber).padStart(2,'0');

    const transfers=root.closest('.monthly-settlement')?.querySelector('[data-own-transfers]');
    if(transfers && api.transferBreakdown && window.budgetViewerRole==='owner'){
      let loading=false,loaded=false;
      transfers.ontoggle=async()=>{
        if(!transfers.open||loading||loaded)return;
        loading=true;
        const body=transfers.querySelector('[data-transfer-lines]');
        body.textContent='Wczytywanie przelewów…';
        try{
          const lines=await api.transferBreakdown(month);
          if(!body.isConnected)return;
          if(lines.reduce((sum,r)=>sum+r.cents,0)!==Math.round(Number(data.financialFlows.savings)*100)){
            body.textContent='Saldo przelewów zmieniło się. Odśwież budżet, aby zobaczyć aktualny podział.';return;
          }
          const list=document.createElement('dl');
          for(const row of lines){
            const item=element('div','');
            const flow=row.cents<0?row.account+' → konto główne':'Konto główne → '+row.account;
            item.append(element('dt',row.date.slice(8)+'.'+row.date.slice(5,7)+' · '+flow),element('dd',money(Math.abs(row.cents))));
            list.append(item);
          }
          body.replaceChildren(list);loaded=true;
        }catch{body.textContent='Nie udało się odczytać przelewów. Zamknij i rozwiń szczegóły ponownie.';}
        finally{loading=false;}
      };
    }
    const salaryForecast=data.fundsBasis?.forecastCents || 0;
    const canEdit=window.budgetViewerRole==='owner';
    if(canEdit || window.budgetViewerRole==='viewer'){
      if(updateActiveCard)document.removeEventListener('budget-plan-balance',updateActiveCard);
      updateActiveCard=(event)=>{
        if(!root.isConnected)return;
        if(event)refreshMonthSummary(data);
        else attachCalendar(document.getElementById('month-outlook'),month);
        if(data.isClosedMonth)return;
        const card=root.closest('.monthly-settlement')?.querySelector('.main-card');
        if(!card)return;
        const value=available(data);
        const amount=card.querySelector('.main-card-value');
        amount.textContent=value===null?'…':money(Math.round(value*100));
        const caption=card.querySelector('.main-card-description');
        if(caption){
          const reserved=savingsCaption(month);
          const pending=canEdit && window.expensePreview?.base(data)!=null;
          const forecast=salaryForecast>0?'W tym planowane wynagrodzenie '+money(salaryForecast):'';
          caption.textContent=[pending?'Po przypisaniu · podgląd':'',reserved,forecast].filter(Boolean).join(' · ')||fundsCaption();
        }
        card.classList.toggle('main-card-negative',value!==null && value<0);
        const status=card.querySelector('.main-card-status');
        if(status)status.lastChild.textContent=canEdit && window.expensePreview?.base(data)!=null?'Po przypisaniu · podgląd':value===null?'Obliczanie…':value<0?'Saldo ujemne':value>0?'Dostępne':'Brak wolnych środków';
      };
      document.addEventListener('budget-plan-balance',updateActiveCard);
      updateActiveCard();
    }
    let state;
    const notice=element('p','');notice.setAttribute('role','status');
    root.append(notice);
    try {state=await api.read();}catch {notice.textContent='Nie udało się odczytać planu miesiąca.';root.append(action('Spróbuj ponownie',()=>{root.replaceChildren();mount(root,data,api);}));return;}
    function render(){
      if(!root.isConnected)return;
      remember(state);
      const closure=state.entries.find(e=>e.id==='zamkniecie-'+month);
      const base=data.isClosedMonth && Number.isSafeInteger(closure?.baseCents) ? closure.baseCents : baseCents(data);
      const t=totals(state.entries,month,base);
      const grid=root.closest('.monthly-settlement')?.querySelector('.disposition-grid');
      if(grid){
        const total=grid.parentElement.querySelector('.disposition-total-value[data-base-cents]');
        if(total){
          const cents=Number(total.dataset.baseCents)+t.saved;
          total.textContent=money(cents);
          total.style.color=cents<0?'#e74c3c':cents>0?'#39aa6b':'#777';
        }
        const recorded=usesTransferLedger(data)?0:Math.round((Number(data.financialFlows?.savings)||0)*100);
        const recordedTile=recorded>0 && grid.querySelector('.disposition-item:not([data-saved-plan]) [data-art="cash"]')?.parentElement;
        if(recordedTile)recordedTile.querySelector('.disposition-item-value').textContent='+'+money(recorded+t.saved);
        let tile=grid.querySelector('[data-saved-plan]');
        if(t.saved>0&&!recordedTile){
          if(!tile){
            tile=element('div','');tile.className='disposition-item positive';tile.dataset.savedPlan='';
            const icon=element('span','');icon.className='glass-mini';icon.dataset.art='cash';icon.setAttribute('aria-hidden','true');
            const label=element('div','Odłożono na oszczędności');label.className='disposition-item-label';
            const value=element('div','');value.className='disposition-item-value';
            tile.append(icon,label,value);grid.append(tile);
          }
          tile.querySelector('.disposition-item-value').textContent='+'+money(t.saved);
        }else if(tile){tile.remove();}
      }
      root.replaceChildren(element('h2',canEdit?'Zarządzaj nadwyżką':'Podsumowanie rezerwacji'));
      const dl=document.createElement('dl');
      for(const [label,value] of [['Wolne środki przed decyzjami',base],['Przeniesione z wcześniejszych miesięcy',t.incoming],['Odłożono na oszczędności',t.saved],['Na przyszłe miesiące',t.reserved],['Pozostałe wolne środki',t.available]]){
        const row=element('div','');row.append(element('dt',label),element('dd',money(value)));dl.append(row);
      }
      root.append(dl);
      if(!canEdit)return;
      if(t.available<0)root.append(Object.assign(element('p','Do pokrycia po zmianach w budżecie: '+money(-t.available)),{className:'plan-warning'}));
      const actions=element('div','');actions.className='plan-actions';
      const form=document.createElement('div');
      function open(kind,old){
        form.replaceChildren();notice.textContent='';
        const input=document.createElement('input');input.inputMode='decimal';input.placeholder='0,00';if(old)input.value=(old.cents/100).toFixed(2).replace('.',',');
        const field=(name,control)=>{const l=element('label',name);l.append(control);form.append(l);};
        field('Kwota w zł',input);
        const dest=document.createElement('input');dest.type='month';
        const next=new Date(Date.UTC(+data.year,+data.monthNumber,1)).toISOString().slice(0,7);
        dest.min=next;dest.value=old?.target||next;
        if(kind==='carry')field('Miesiąc docelowy',dest);
        const link=document.createElement('select');
        if(kind==='save'){
          link.add(new Option('Bez powiązania','')); if(old?.transfer)link.add(new Option('Powiązany przelew',old.transfer,true,true));
          const more=action('Powiąż z przelewem',async()=>{more.disabled=true;
            try{const transfers=await api.transfers();for(const r of transfers){if(![...link.options].some(o=>o.value===r[0]))link.add(new Option(r[1]+' · '+money(Math.round(Number(r[4])*100)),r[0]));}field('Przelew na oszczędności',link);more.remove();}catch{notice.textContent='Nie udało się pobrać przelewów.';more.disabled=false;}});
          form.append(more);
        }
        const preview=element('p','');form.append(preview);
        const amount=()=>/^\d+(?:[,.]\d{1,2})?$/.test(input.value.trim())?Math.round(Number(input.value.trim().replace(',','.'))*100):0;
        const submit=action('Zatwierdź',()=>write(false));submit.className='primary';
        const id=old?.id||crypto.randomUUID();let pending,signature;
        function update(){
          const cents=amount(), available=t.available+(old?.cents||0);
          submit.disabled=cents<=0||(cents>available&&(!old||cents>old.cents))||(kind==='carry'&&(!dest.value||dest.value<=month));
          preview.textContent='Pozostanie w '+month+': '+money(available-cents);
          if(kind==='carry'&&dest.value)preview.textContent+=' · Rezerwa w '+dest.value+': '+money(totals(state.entries,dest.value,0).incoming-(old?.target===dest.value?old.cents:0)+cents);
        }
        async function write(cancelled){
          const req={id,revision:state.revision,source:month,target:kind==='carry'?dest.value:'',kind,cents:cancelled?old.cents:amount(),transfer:link.value,cancelled};
          const key=JSON.stringify(req);if(key!==signature){pending=crypto.randomUUID();signature=key;}
          root.inert=true;notice.textContent='Zapisywanie decyzji…';
          try{state=await api.save({...req,requestId:pending},()=>{
            root.inert=false;notice.textContent='Przyjęto do realizacji. Możesz zamknąć rozliczenie. Kwoty zaktualizują się po potwierdzeniu.';
            render();
          });notice.textContent='Decyzja zapisana.';render();}
          catch(e){notice.textContent=e.message||'Nie udało się potwierdzić zapisu.';if(api.pending()){render();return;}form.append(action('Odczytaj aktualny plan',async()=>{try{state=await api.read();render();}catch{notice.textContent='Nie udało się pobrać planu.';}}));}
          finally{root.inert=false;}
        }
        input.oninput=dest.oninput=update;update();form.append(submit,action('Anuluj',()=>form.replaceChildren()));
        if(old)form.append(action('Cofnij decyzję',()=>{if(confirm('Cofnąć tę decyzję budżetową?'))write(true);}));
        input.focus();
      }
      const pending=api.pending();
      if(pending){
        if(!notice.textContent)notice.textContent='Decyzja oczekuje na potwierdzenie.';
        actions.append(action('Sprawdź poprzedni zapis',async()=>{
          root.inert=true;notice.textContent='Sprawdzanie decyzji…';
          try{state=await api.save(pending);notice.textContent='Zapis potwierdzony.';}
          catch(e){notice.textContent=e.message;state=await api.read().catch(()=>state);}
          finally{root.inert=false;render();}
        }));
      }else if(!data.isClosedMonth){actions.append(action('Odłóż na oszczędności',()=>open('save')),action('Przenieś na inny miesiąc',()=>open('carry')));}
      root.append(actions,form,notice);
      for(const e of state.entries.filter(e=>e.source===month||e.target===month)){
        const row=element('div',(e.kind==='save'?'Oszczędności':e.target===month?'Przeniesione z '+e.source:'Rezerwa na '+e.target)+' · '+money(e.cents));row.className='plan-row';
        if(!pending&&!data.isClosedMonth&&e.source===month)row.append(action('Edytuj',()=>open(e.kind,e)));root.append(row);
      }
    }
    render();
    if(!canEdit)return;
    const pending=api.pending();
    if(canEdit && pending && api.resume){
      try{const confirmed=await api.resume(pending);if(confirmed){state=confirmed;notice.textContent='Decyzja zapisana.';render();}}
      catch(error){notice.textContent=error.message;render();}
    }
  }
  function reservedSavings(month){
    const plan=cachedOffsets();
    const byMonth={...plan?.savings};
    // Older closing balances already include linked transfers. With budget-based
    // savings the decision counts once, whether or not a bank transfer is linked.
    for(const [source,cents] of Object.entries(plan?.monthlySaved || {})){
      if(Number(source.replace('-',''))>=firstTransferLedgerMonth)byMonth[source]=cents;
    }
    return Object.entries(byMonth).reduce((sum,[source,cents])=>source<=month?sum+cents:sum,0)/100;
  }
  return {paymentDays,readMonthSummary,monthOutlook,monthSummaryHtml,canRestore,mount,totals,baseCents,available,remember,reservedSavings,savingsCaption,usesTransferLedger,fundsCaption};
})();

