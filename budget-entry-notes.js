'use strict';

// Presentation-only annotations, separate from bank proofs and budget amounts.
// The immutable group/item names identify the source row in this month.
const BudgetEntryNotes = (() => {
  const tab = "'Opisy wydatków UI TEST'";
  const maxRows = 1000;
  const source = 'PWA';

  const signature = scope => {
    if (!Array.isArray(scope) || scope.length !== 5 ||
        !Number.isInteger(scope[0]) || scope[0] < 2010 ||
        !Number.isInteger(scope[1]) || scope[1] < 1 || scope[1] > 12 ||
        !scope.slice(2).every(x=>typeof x==='string' && x.length>0 && x.length<240))
      throw Error('Nie można ustalić pozycji wydatku.');
    return JSON.stringify(scope);
  };
  // Clothing groups already show the recipient; retain the immutable source label
  // for identification, but omit a redundant, matching recipient prefix in the UI.
  function displayLabel(scope, value) {
    const label=String(value||'');
    if(scope?.[2]!=='Ubrania i prezenty')return label;
    const tokens=String(scope[3]||'').toLocaleLowerCase('pl-PL').split(/[^\p{L}]+/u);
    if(!tokens.includes('ubrania'))return label;
    const match=/^\s*dla\s+(Julka|Julki|Olek|Olka|Ewa|Ewy|Seba|Seby|Sebastian|Sebastiana)\s*[-–—]\s*(\S.*)$/iu.exec(label);
    if(!match)return label;
    const name=match[1].toLocaleLowerCase('pl-PL');
    const people=[['julka','julki'],['olek','olka'],['ewa','ewy'],['seba','seby','sebastian','sebastiana']];
    const person=people.find(names=>names.includes(name));
    return person?.some(n=>tokens.includes(n))?match[2].trim():label;
  }
  // Drop only internal bookkeeping/evidence lines from the presentation.
  // Keep the original notes and operation keys intact in the source sheet.
  function friendlyNote(value) {
    return String(value || '').split(/\r?\n/).map(x=>x.trim()).filter(line =>
      line &&
      !/^(?:Konta\s+r[ęe]czne\b|Alerty24\b|bank-n26\||external-mail\||kr-manual\||gmail(?:\b|:)|API\b|BOOK\b|Źródło:\s*Alerty24)/i.test(line) &&
      !/^\{\s*"kind"\s*:\s*"[A-Z0-9_]+"/.test(line) &&
      !/\b[a-f0-9]{16}\b/i.test(line) &&
      !/\b(?:kr-manual|bank-n26|external-mail)\|/i.test(line) &&
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}(?:\s*[·-]|$)/i.test(line) &&
      !/\b[A-Za-z0-9+/_-]{40,}\.[A-Za-z0-9+/_-]{10,}={0,2}\|/.test(line) &&
      !/^\d{4}-\d\d-\d\d\s*[·-]\s*\d+\s*gr$/i.test(line)
    ).join(' ').slice(0,350);
  }
  function create(request, isOwner) {
    let records = new Map(), loaded = false, inFlight;
    const range = a1 => '/values/' + encodeURIComponent(tab + '!' + a1);
    async function read(force = false) {
      if (!isOwner()) return records;
      if (inFlight) return inFlight;
      if (loaded && !force) return records;
      inFlight = (async () => {
        const response = await request(range('A2:F'+maxRows)+'?valueRenderOption=UNFORMATTED_VALUE');
        const next = new Map();
        for (const [i,row] of (response.values||[]).entries()) {
          if (!row?.[0]) continue;
          let scope;
          try {scope=JSON.parse(row[0]); signature(scope);}catch{continue;}
          const key = signature(scope);
          if(next.has(key))throw Error('Znaleziono kilka opisów tej pozycji. Nie zmieniono danych.');
          next.set(key,{
            key,row:i+2,
            label:String(row[1]||'').slice(0,90),
            details:String(row[2]||'').slice(0,350),
            updated:String(row[3]||''),
            version:Number(row[5])||0
          });
        }
        records = next; loaded = true;
        return records;
      })();
      try{return await inFlight;}finally{inFlight=null;}
    }
    const get=scope=>{
      try{return records.get(signature(scope))||null;}catch{return null;}
    };
    async function write(scope, expected, label, details) {
      const key = signature(scope);
      await read(true);
      const current = records.get(key);
      if ((current?.updated||'') !== (expected?.updated||'')) {
        throw Error('Opis został już zmieniony w innym miejscu. Otwórz go ponownie.');
      }
      const updated=new Date().toISOString();
      const values=[[key,label,details,updated,source,(current?.version||0)+1]];
      const payload={values,majorDimension:'ROWS'};
      const path=current
        ? range('A'+current.row+':F'+current.row)+'?valueInputOption=RAW'
        : range('A1:F1')+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS';
      const response=await request(path,{method:current?'PUT':'POST',body:JSON.stringify(payload)});
      if (current ? response.updatedCells < 6 : response.updates?.updatedRows !== 1)
        throw Error('Nie otrzymano pełnego potwierdzenia zapisu.');
      await read(true);
      const saved=records.get(key);
      if (!saved || saved.label!==label || saved.details!==details || saved.updated!==updated)
        throw Error('Opis wysłano, ale nie udało się potwierdzić jego odczytu. Nie zapisuj ponownie bez sprawdzenia.');
      window.dispatchEvent(new CustomEvent('budget-entry-note-saved',{
        detail:{year:scope[0],month:scope[1],category:scope[2]}
      }));
      return saved;
    }
    async function edit(scope) {
      if(!isOwner())return;
      const key=signature(scope);
      if(document.getElementById('budget-entry-note-dialog'))return;
      const dialog=document.createElement('dialog');
      dialog.id='budget-entry-note-dialog';
      dialog.className='entry-note-dialog';
      dialog.setAttribute('aria-labelledby','entry-note-heading');
      const heading=document.createElement('h2');heading.id='entry-note-heading';heading.textContent='Szczegóły wydatku';
      const legend=document.createElement('p');legend.className='entry-note-caption';
      legend.textContent=scope[2]+' · '+scope[3]+' · '+String(scope[1]).padStart(2,'0')+'.'+scope[0];
      const label=document.createElement('label');label.textContent='Nazwa w zestawieniu';
      const name=document.createElement('input');name.maxLength=90;name.required=true;
      label.append(name);
      const detailLabel=document.createElement('label');detailLabel.textContent='Co to był za wydatek?';
      const details=document.createElement('textarea');details.maxLength=350;details.rows=4;
      details.placeholder='Np. bilety wstępu na turniej, opłata dla organizatora…';
      detailLabel.append(details);
      const explanation=document.createElement('p');explanation.className='entry-note-caption';
      explanation.textContent='Edytujesz wyświetlaną nazwę i opis. Kwota, kategoria i dowody bankowe pozostaną bez zmian.';
      const feedback=document.createElement('p');feedback.setAttribute('role','status');
      const actions=document.createElement('div');actions.className='entry-note-actions';
      const close=document.createElement('button');close.type='button';close.textContent='Anuluj';
      const save=document.createElement('button');save.type='button';save.textContent='Zapisz opis';save.className='primary';
      actions.append(close,save);
      dialog.append(heading,legend,label,detailLabel,explanation,feedback,actions);
      document.body.append(dialog);
      dialog.addEventListener('close',()=>dialog.remove(),{once:true});
      dialog.showModal();
      let busy=false,expected=null;
      function update(){save.disabled=busy||!name.value.trim()||name.value.trim().length>90;}
      name.addEventListener('input',update);details.addEventListener('input',update);
      dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
      close.onclick=()=>{if(!busy)dialog.close();};
      save.disabled=true;
      feedback.textContent='Wczytuję zapisany opis…';
      try{
        await read(true);
        if(!dialog.isConnected)return;
        expected=records.get(key)||null;
        name.value=displayLabel(scope,expected?.label||scope[4]);details.value=expected?.details||'';
        feedback.textContent='';
        update();name.focus({preventScroll:true});
      }catch(error){feedback.textContent=error.message||'Nie udało się wczytać opisu.';return;}
      save.onclick=async()=>{
        if(busy||save.disabled)return;
        busy=true;update();close.disabled=true;
        feedback.textContent='Zapisuję opis…';
        try{
          await write(scope,expected,name.value.trim(),details.value.trim());
          if(dialog.isConnected)dialog.close();
        }catch(error){
          feedback.textContent=error.message||'Nie udało się zapisać.';
        }finally{busy=false;close.disabled=false;update();}
      };
    }
    return {read,get,edit,signature,friendlyNote};
  }
  return {create,friendlyNote,signature,displayLabel};
})();
