'use strict';
const BudgetPlan = (() => {
  const firstTransferLedgerMonth = 202612;
  const money = cents => (cents / 100).toLocaleString('pl-PL', {style:'currency',currency:'PLN',useGrouping:true});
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
  function monthSummaryHtml(data){
    if(!usesTransferLedger(data))return '';
    const o=monthOutlook(data);
    if(!o)return '<details class="month-outlook is-unknown" id="month-outlook"><summary><span class="outlook-sign" aria-hidden="true">○</span><span class="outlook-heading"><span>Bilans miesiąca</span><strong>Oczekuje na aktualne dane</strong></span><span class="outlook-chevron" aria-hidden="true">⌄</span></summary><div class="outlook-body">Odśwież budżet, aby odczytać plan i prognozę. Brak danych nie oznacza zbilansowanego miesiąca.</div></details>';
    const state=o.result>0?'positive':o.result<0?'negative':'neutral';
    const title=o.closed?(o.result<0?'Pokrycie z oszczędności':o.result>0?'Nadwyżka miesiąca':'Budżet się bilansuje'):
      o.result<0?'Do pokrycia z oszczędności':o.result>0?'Zostanie na oszczędności':'Budżet się bilansuje';
    const row=(label,cents,extra='')=>'<div class="'+extra+'"><dt>'+label+'</dt><dd>'+money(cents)+'</dd></div>';
    const planResult=o.plannedIncome-o.plannedExpenses-o.plannedCapital;
    const delta=o.result-o.carry-planResult;
    const compare=o.closed?'':delta<0?'Wynik gorszy od planu o '+money(-delta)+'.':delta>0?'Wynik lepszy od planu o '+money(delta)+'.':'Wynik zgodny z planem.';
    return '<details class="month-outlook is-'+state+'" id="month-outlook"><summary aria-label="'+title+' '+money(Math.abs(o.result))+'; rozwiń szczegóły"><span class="outlook-sign" aria-hidden="true">'+(o.result<0?'−':o.result>0?'+':'=')+'</span><span class="outlook-heading"><span>'+title+'</span><strong>'+money(Math.abs(o.result))+'</strong><small>'+(o.closed?'Wynik miesiąca':o.future?'Plan miesiąca':'Prognoza na koniec miesiąca')+'</small></span><span class="outlook-chevron" aria-hidden="true">⌄</span></summary><div class="outlook-body"><dl>'+row('Plan wpływów',o.plannedIncome)+row('Plan wydatków',o.plannedExpenses)+row('Plan nadpłat i inwestycji netto',o.plannedCapital)+row('Wydano dotychczas',o.spent)+row('Pozostałe wydatki według planu',o.remaining)+row('Przewidywane wydatki razem',o.forecastExpenses,'outlook-subtotal')+row('Wpływy uwzględnione w prognozie',o.forecastIncome)+row('Nadpłaty i inwestycje netto w prognozie',o.capital)+(o.carry?row('Rezerwy z / na inne miesiące',o.carry):'')+row(o.closed?'Wynik miesiąca':'Przewidywany wynik',o.result,'outlook-total')+'</dl><p>'+compare+'</p><p class="outlook-note">'+(o.closed?'Rozliczenie zakończonego miesiąca.':'Prognoza według bieżącego planu, nie saldo konta ani kwota do przelania dziś. Niewykorzystany plan każdej kategorii pozostaje do wydania; przekroczenia zwiększają prognozę.')+' Przelewy między własnymi kontami nie są dochodem.</p></div></details>';
  }
  function refreshMonthSummary(data){
    const node=document.getElementById('month-outlook');
    if(!node)return;
    const open=node.open;
    node.outerHTML=monthSummaryHtml(data);
    const next=document.getElementById('month-outlook');if(next)next.open=open;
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
      updateActiveCard=()=>{
        if(!root.isConnected)return;
        refreshMonthSummary(data);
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
  return {readMonthSummary,monthOutlook,monthSummaryHtml,canRestore,mount,totals,baseCents,available,remember,reservedSavings,savingsCaption,usesTransferLedger,fundsCaption};
})();

