'use strict';

const RevolutEUR = (() => {
  const accounts = new Map([
    ['Revolut EUR', {tab:'Operacje Revolut EUR', opening:'Revolut_EUR_BO', prefix:'rev_'}],
    ['Erste EUR', {tab:'Operacje Erste EUR', opening:'Erste_EUR_BO', prefix:'erste_'}]
  ]);
  function accountConfig(account) {
    if (!accounts.has(account)) throw Error('Wybierz rachunek w EUR.');
    return accounts.get(account);
  }
  const pending = 'Do przypisania';
  const types = ['Wpływ', 'Wydatek', 'EUR → PLN', 'PLN → EUR'];
  const dayMs = 86400000;
  const epoch = Date.UTC(1899, 11, 30);
  const dateText = day => new Date(epoch + day * dayMs).toISOString().slice(0, 10);
  const serial = date => (Date.parse(date + 'T00:00:00Z') - epoch) / dayMs;
  const quote = s => "'" + s.replace(/'/g, "''") + "'";
  const asCell = v => v == null ? {} : {userEnteredValue: typeof v === 'number' ? {numberValue:v} : {stringValue:v}};
  const range = (sheetId,r,c,w=1,h=1) => ({sheetId,startRowIndex:r-1,endRowIndex:r-1+h,startColumnIndex:c,endColumnIndex:c+w});
  const put = (where,values) => ({updateCells:{range:where,rows:[{values:values.map(asCell)}],fields:'userEnteredValue'}});
  const reserve = (name,where) => ({addNamedRange:{namedRange:{name,range:where}}});
  const batch = (api,requests) => api.request(':batchUpdate',{method:'POST',body:JSON.stringify({requests})});
  const el = (tag,text) => Object.assign(document.createElement(tag),{textContent:text || ''});
  const money = (value,currency) => value.toLocaleString('pl-PL',{style:'currency',currency});

  function ledgerItems(sheet, account) {
    const items = [], ids = new Set();
    const prefix=accountConfig(account).prefix;
    const rows = sheet.data[0].rowData || [];
    for (let i=1;i<rows.length;i++) {
      const [id,day,time,type,description,eur,pln,choice,booked,,commissionEur,ownersEur,commissionPln] = (rows[i].values||[]).map(c=>
        c.effectiveValue?.numberValue ?? c.effectiveValue?.stringValue);
      if (!id) continue;
      if (typeof id!=='string' || !id.startsWith(prefix) || !/^[a-zA-Z0-9_]+$/.test(id.slice(prefix.length)) || ids.has(id) || !Number.isInteger(day) ||
          !types.includes(type) || !Number.isFinite(eur) || !eur || !choice) throw Error('Sprawdź rejestr operacji '+account+'.');
      ids.add(id);
      let commission = null;
      if ([commissionEur, ownersEur, commissionPln].some(value => value != null)) {
        if (type !== 'Wpływ' || !Number.isFinite(commissionEur) || commissionEur <= 0 ||
            !Number.isFinite(ownersEur) || ownersEur <= 0 ||
            Math.round(commissionEur*100) + Math.round(ownersEur*100) !== Math.round(eur*100) ||
            (commissionPln != null && !(Number.isFinite(commissionPln) && commissionPln > 0))) {
          throw Error('Sprawdź podział wpływu na prowizję i środki właścicieli.');
        }
        commission = {eur:commissionEur, ownersEur, pln:commissionPln ?? null};
      }
      const decision = choice===pending ? null : {sheetName:choice,description:choice};
      items.push({id,key:id,day,date:dateText(day),time:time||'',type,description,merchant:description,eur,pln,booked,commission,
        amountCents:Math.round((commission?.eur ?? Math.abs(eur))*100),currency:'EUR',account,accountLabel:account,
        fx:true,choice,decision,postedEvidence:decision,ledgerRow:i+1});
    }
    return items;
  }

  async function records(api, categories = [], selectedAccounts = Array.from(accounts.keys())) {
    const published = new Set(categories);
    const names = new Set(categories.filter(s => /^T[123] .+ → .+/.test(s)).map(s => s.split(' → ')[0]));
    const ranges = selectedAccounts.map(name=>quote(accountConfig(name).tab)+'!A1:M');
    const sheets = await api.cells([...ranges,...Array.from(names,name=>quote(name)+'!A3:A')]);
    const items=[], sheetIds=new Map();
    for(const account of selectedAccounts){
      const sheet=sheets.find(s=>s.properties.title===accounts.get(account).tab);
      if(!sheet)throw Error('Nie udało się odczytać rejestru '+account+'.');
      sheetIds.set(account,sheet.properties.sheetId);
      items.push(...ledgerItems(sheet,account));
    }
    return {items,sheetIds,incomePositions:incomePositions(sheets.filter(s=>names.has(s.properties.title)),published)};
  }

  async function add(api, input) {
    const account=input.account, config=accountConfig(account);
    const latest=await records(api,[],[account]), sheetId=latest.sheetIds.get(account);
    const day = serial(input.date), cents=api.cents(input.eur), plnCents=api.cents(input.pln||'');
    const kind = types.indexOf(input.type), exchange=kind>=2;
    const description = input.description.trim() || (exchange ? 'Wymiana '+input.type : '');
    const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw'}).format(new Date());
    const opening = (await api.values(config.opening)).values?.[0]?.[0];
    if (!Number.isInteger(day) || dateText(day)!==input.date || !Number.isInteger(opening) || day<opening || input.date>today ||
        !cents || kind<0 || !description || (exchange && !plnCents) ||
        (input.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time))) throw Error('Sprawdź datę, opis i kwoty operacji.');
    const eur=cents/100*([1,2].includes(kind)?-1:1);
    const pln=exchange?plnCents/100*(kind===2?1:-1):null;
    const normalized = s=>String(s).trim().toLocaleLowerCase('pl').replace(/\s+/g,' ');
    const similar=latest.items.filter(r=>r.day===day && r.type===input.type && r.eur===eur && (r.pln??null)===pln);
    const match=similar.find(r=>(!input.time || r.time===input.time) && (exchange || normalized(r.description)===normalized(description)));
    if(match) return 'Ta operacja jest już zapisana.';
    if(!input.time && similar.length)throw Error('W tym dniu jest już operacja na tę kwotę. Sprawdź historię lub podaj godzinę odrębnej operacji.');
    const key=JSON.stringify([input.date,input.time,input.type,cents,exchange?plnCents:null,exchange?'':normalized(description)]);
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
    const id=config.prefix+Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
    const cells=[id,day,input.time,input.type,description,eur,pln,exchange?'Wymiana':pending];
    try {
      await batch(api,[reserve('FX_ADD_'+id,range(sheetId,1,0)),
        {appendCells:{sheetId,rows:[{values:cells.map(asCell)}],fields:'userEnteredValue'}}]);
    } catch(e) {
      if(!(await records(api,[],[account])).items.some(r=>r.id===id))throw e;
    }
    return exchange?'Zapisano wymianę.':'Dodano do przypisania.';
  }

  function incomePositions(sheets, published) {
    const targets=[];
    for(const sheet of sheets) {
      let section='';
      for(const [i,row] of (sheet.data[0].rowData||[]).entries()){
        const label=(row.values?.[0]?.formattedValue||'').trim(), name=sheet.properties.title;
        if(!label)continue;
        if(!published.has(name+' → '+label)){if(!label.startsWith('-'))section=label;continue;}
        if(label==='- Zwroty na kartę ujęte jako wpływ')continue;
        targets.push({sheet:name,label,sectionName:section,key:['test-target',sheet.properties.sheetId,i+(sheet.data[0].startRow??2)+1].join('|')});
      }
    }
    return targets;
  }

  // Sheets Find/Replace does not match an empty cell. Initialize it without
  // overwriting a number or formula entered since the read. The private staging
  // pair and the restore are in one atomic Sheets batch (blanks sort last).
  async function initializeEmpty(api,cell,ledgerId) {
    const scratch = range(ledgerId,1,9,1,2), first=range(ledgerId,1,9), second=range(ledgerId,2,9);
    const replace=(find,replacement)=>({findReplace:{range:cell,find,replacement,searchByRegex:true,includeFormulas:true,matchCase:true}});
    const copy=(source,destination)=>({copyPaste:{source,destination,pasteType:'PASTE_VALUES'}});
    await batch(api,[replace('^=','AFXFORM_'),put(first,['ZZFXEMPTY']),copy(cell,second),
      {sortRange:{range:scratch,sortSpecs:[{dimensionIndex:9,sortOrder:'ASCENDING'}]}},copy(first,cell),
      replace('^AFXFORM_','='),replace('^ZZFXEMPTY$','=0'),{updateCells:{range:scratch,fields:'userEnteredValue'}}]);
  }

  async function assign(api,row,target,pln) {
    const cents=api.cents(pln);
    const parts=/^test-target\|(\d+)\|(\d+)\|(\d{4}-\d{2})$/.exec(target.key);
    if(!cents||!parts||parts[3]!==row.date.slice(0,7))throw Error('Sprawdź pozycję i kwotę w PLN.');
    const month=Number(parts[3].slice(5)), col=String.fromCharCode(65+month), n=Number(parts[2]);
    const sheet=quote(target.sheet)+'!', address=sheet+col+n;
    const config=accountConfig(row.account);
    const fresh=await records(api,[],[row.account]), item=fresh.items.find(x=>x.id===row.id);
    const ledgerId=fresh.sheetIds.get(row.account);
    const choice=target.sheet+' → '+target.label+' ['+col+n+']';
    if(!item || !['Wpływ','Wydatek'].includes(item.type))throw Error('Nie znaleziono operacji do przypisania.');
    if(item.amountCents!==row.amountCents || item.commission?.eur!==row.commission?.eur ||
       item.commission?.ownersEur!==row.commission?.ownersEur ||
       (item.commission?.pln != null && Math.round(item.commission.pln*100)!==cents))
      throw Error('Podział lub wycena prowizji uległy zmianie. Odśwież operację.');
    const alreadyPosted=item.choice===choice && Math.round(item.booked*100)===cents;
    if(!alreadyPosted && item.choice!==pending)throw Error('Operacja została już przypisana. Odśwież historię.');
    const allowedSheet=item.type==='Wpływ'?/^T[123] /:/^T(?:[4-9]|1[0-5]) /;
    if(!allowedSheet.test(target.sheet))throw Error('Wybierz pozycję właściwą dla tego rodzaju operacji.');
    const check=async()=>{
      const [s]=await api.cells([sheet+col+'3',sheet+'A'+n,address]);
      const cell=(r,c)=>s.data.find(d=>(d.startRow||0)===r-1 && (d.startColumn||0)===c)?.rowData?.[0]?.values?.[0];
      const period=cell(3,month)?.effectiveValue?.numberValue;
      if(s.properties.sheetId!==Number(parts[1]) || !Number.isInteger(period) || dateText(period).slice(0,7)!==parts[3] ||
          cell(n,0)?.formattedValue?.trim()!==target.label.trim())throw Error('Zmieniła się pozycja lub miesiąc budżetu. Odśwież listę.');
      return cell(n,month);
    };
    const dest=range(Number(parts[1]),n,month), line=item.ledgerRow, source=quote(config.tab)+'!';
    const safe=s=>s.replace(/"/g,'""');
    const term='IF(AND('+source+'$A$'+line+'="'+safe(item.id)+'";'+source+'$H$'+line+'="'+safe(choice)+'");'+source+'$I$'+line+';0)';
    let value=await check();
    if(!value?.userEnteredValue){await initializeEmpty(api,dest,ledgerId);value=await check();}
    if(!value?.userEnteredValue?.formulaValue?.includes(term)){
      if(!Number.isFinite(value?.effectiveValue?.numberValue))throw Error('Wybrana komórka nie zawiera kwoty.');
      const formula=value.userEnteredValue.formulaValue, number=value.userEnteredValue.numberValue;
      const base=formula?formula.slice(1):String(number).replace('.',',');
      const next='=('+base+')+'+term;
      const variants=formula?[formula]:[value.formattedValue,base,String(number)];
      for(const old of new Set(variants))if(old && await api.replace(dest,old,next))break;
      if(!(await check())?.userEnteredValue?.formulaValue?.includes(term))throw Error('Pozycja zmieniła się podczas zapisu. Spróbuj ponownie.');
    }
    // Competing choices can install dormant terms. Only one receipt can activate
    // a term and the PLN amount, together, without touching the EUR movement.
    if(alreadyPosted)return;
    try{await batch(api,[reserve('FX_POST_'+item.id,dest),put(range(ledgerId,line,7,2),[choice,cents/100])]);}
    catch(e){
      if(e.status===429)throw e;
      const after=(await records(api,[],[row.account])).items.find(x=>x.id===item.id);
      if(after?.choice!==choice || Math.round(after?.booked*100)!==cents)throw e;
    }
  }

  async function saveAssignment(api,row,target,pln,onWait) {
    const delays=[5000,15000,45000];
    for(let attempt=0;;attempt++){
      try { return await assign(api,row,target,pln); }
      catch(error){
        if(error.status!==429)throw error;
        if(attempt===delays.length)throw Error('Arkusz nadal ogranicza zapisy. Wybór pozycji pozostał w formularzu. Spróbuj ponownie za chwilę.');
        const delay=Math.max(delays[attempt],error.retryAfterMs || 0);
        onWait(Math.ceil(delay/1000));
        await new Promise(resolve=>setTimeout(resolve,delay));
      }
    }
  }

  function entryForm(api,onSaved,initialType) {
    const dialog=el('dialog');dialog.className='fx-dialog';dialog.setAttribute('aria-label','Dodaj operację w EUR');
    dialog.innerHTML='<form><h2>Dodaj operację w EUR</h2><label>Rachunek<select name="account" required><option value="" disabled selected>Wybierz rachunek</option></select></label><label>Rodzaj<select name="type"></select></label><label>Data<input name="date" type="date" required></label><label>Godzina (opcjonalnie)<input name="time" type="time"></label><label>Kwota w EUR<input name="eur" inputmode="decimal" required placeholder="0,00"></label><label hidden>Kwota wymiany w PLN<input name="pln" inputmode="decimal" placeholder="0,00"></label><label>Opis<input name="description" maxlength="200" placeholder="Sklep, nadawca lub tytuł"></label><p role="status"></p><button type="submit">Zapisz operację</button> <button type="button" data-close>Zamknij</button></form>';
    const form=dialog.querySelector('form'), fields=form.elements, status=form.querySelector('[role=status]'), save=form.querySelector('[type=submit]');
    const close=form.querySelector('[data-close]');
    for(const account of accounts.keys())fields.account.add(new Option(account,account));
    for(const t of types)fields.type.add(new Option(t,t));
    fields.type.value=initialType==='Wydatek'?'Wydatek':'Wpływ';
    fields.date.value=fields.date.max=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw'}).format(new Date());
    fields.type.onchange=()=>{const swap=types.indexOf(fields.type.value)>=2;fields.pln.parentElement.hidden=!swap;fields.pln.required=swap;fields.description.required=!swap;};
    fields.type.onchange();close.onclick=()=>dialog.close();
    dialog.addEventListener('cancel',e=>{if(save.disabled)e.preventDefault()});
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    form.onsubmit=async e=>{
      e.preventDefault();if(save.disabled)return;
      save.disabled=close.disabled=true;status.textContent='Zapisywanie…';
      try{const msg=await add(api,Object.fromEntries(new FormData(form)));dialog.close();onSaved(msg);}
      catch(err){status.textContent=err.message;}
      finally{save.disabled=close.disabled=false;}
    };
    document.body.append(dialog);dialog.showModal();
  }

  function cardActions(api,card,row,data,onSaved,onBusy=()=>{}) {
    if(row.commission){
      card.append(el('small','Prowizja rodziny: '+money(row.commission.eur,'EUR')+
        ' · Pełny wpływ: '+money(row.eur,'EUR')+' · Dla właścicieli: '+money(row.commission.ownersEur,'EUR')));
    }
    if(row.decision){card.append(el('small',row.choice+' · '+money(row.booked,'PLN')));return;}
    const pick=el('button','Wybierz pozycję'), input=el('input');
    const label=el('label',row.commission?'Wartość prowizji w budżecie (PLN)':'Kwota do budżetu w PLN');
    if(row.commission?.pln != null){
      input.value=row.commission.pln.toFixed(2).replace('.',',');
      input.readOnly=true;
    }
    const save=el('button','Zapisz przypisanie'), status=el('small');
    input.inputMode='decimal';input.placeholder='0,00';label.append(input);label.className='fx-book-amount';status.setAttribute('role','status');
    let selected,busy=false,confirmed=false;
    const validate=()=>{save.disabled=confirmed||busy||!selected||!api.cents(input.value);};input.oninput=validate;
    pick.onclick=()=>{
      status.textContent='';
      try{const month=row.date.slice(0,7), targets=row.type==='Wpływ'
        ? (data.income?.revolutPositions||[]).map(t=>({...t,month,key:t.key+'|'+month}))
        : data.existingRows;
        const items=BudgetPicker.index(targets,month);
        if(!items.length)throw Error('Brak pozycji budżetu dla tego miesiąca.');
        BudgetPicker.open(items,{recent:[],suggested:[],frequency:new Map()},t=>{selected=t;pick.textContent=t.path;validate();});
      }catch(e){status.textContent=e.message;}
    };
    save.onclick=async()=>{
      if(save.disabled)return;busy=true;onBusy(true);validate();pick.disabled=input.disabled=true;status.textContent='Zapisywanie…';
      try{
        await saveAssignment(api,row,selected,input.value,seconds=>{status.textContent='Limit Google. Ponowienie zapisu za '+seconds+' s…';});
        confirmed=true;status.textContent='Zaksięgowano przypisanie '+row.account+'.';onSaved(status.textContent);
      }catch(e){status.textContent=e.message;}
      finally{busy=false;onBusy(false);pick.disabled=input.disabled=confirmed;validate();}
    };
    validate();card.append(pick,label,save,status);
  }
  return {records,entryForm,cardActions,add,assign};
})();
