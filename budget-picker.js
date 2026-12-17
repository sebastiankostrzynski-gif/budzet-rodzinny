'use strict';
const BudgetPicker=(()=>{
  function fold(s){return String(s||'').toLowerCase().replace(/ł/g,'l').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();}
  function near(a,b){
    if(a.length<3||Math.abs(a.length-b.length)>1)return false;
    let i=0,j=0,edits=0;
    while(i<a.length&&j<b.length){if(a[i]===b[j]){i++;j++;continue;}
      if(++edits>1)return false;
      if(a.length===b.length&&a[i]===b[j+1]&&a[i+1]===b[j]){i+=2;j+=2;}
      else{if(a.length>=b.length)i++;if(a.length<=b.length)j++;}
    }
    return edits+a.length-i+b.length-j<=1;
  }
  const clean=s=>String(s||'').replace(/^T\d+\s+|^[-\s]+/g,'').trim();
  function ikzeLabel(target){
    if(target.sheet!=='T4 Finansowe')return '';
    const match=/^Emerytura\s*[-–—]\s*(IKZE (?:Seba|Ewa))$/i.exec(String(target.label||'').trim());
    return match?'Oszczędności · '+match[1]:'';
  }
  function ikzeOptions(rows,row){
    if(!row||row.currency!=='PLN'||(row.accountLabel||row.account)!=='R2')return [];
    const month=row.date.slice(0,7);
    return rows.filter(target=>target.month===month && target.key && ikzeLabel(target))
      .map(target=>({target,caption:ikzeLabel(target)}));
  }
  const tidy = value => String(value || '').trim().replace(/\s+/g,' ');
  const keyOf = (...parts) => JSON.stringify(parts.map(tidy));
  function catalogLookup(rows) {
    const exact = new Map(), labels=new Map(), sections = new Map();
    for (const [sheet, section, label, group, area, months] of rows) {
      if (!sheet || !label || !group) continue;
      const entry={group,area,months:Number(months)||0};
      exact.set(keyOf(sheet,section,label),entry);
      const labelKey=keyOf(sheet,label);
      if(!labels.has(labelKey))labels.set(labelKey,entry);
      else if(labels.get(labelKey)?.group!==group || labels.get(labelKey)?.area!==area)labels.set(labelKey,null);
      if (area !== 'Wydatki' || !section) continue;
      const key = keyOf(sheet,section);
      if (!sections.has(key)) sections.set(key,group);
      else if (sections.get(key)!==group) sections.set(key,null);
    }
    return row => exact.get(keyOf(row.sheet,row.sectionName,row.label)) || (!row.sectionName && labels.get(keyOf(row.sheet,row.label))) || {
      group:sections.get(keyOf(row.sheet,row.sectionName)) || clean(row.sectionName) || 'Pozostałe pozycje',
      area:'Wydatki',months:0
    };
  }
  function index(rows,month){
    return rows.filter(r=>r.month===month&&clean(r.label)).map(r=>{
      const group = r.picker?.group || clean(r.sectionName) || 'Pozycje';
      const path=ikzeLabel(r) || [...new Set([clean(r.sheet),group,clean(r.sectionName),clean(r.label)].filter(Boolean))].join(' → ');
      const words=fold(path).split(/[^a-z0-9]+/);
      if(ikzeLabel(r))words.push('oszczednosci');
      if(words.some(w=>w==='obuwie'||w==='buty'))words.push('obuwie','buty');
      return {...r,group,area:r.picker?.area || 'Wydatki',path,words,plain:fold(path)};
    });
  }
  function search(items,q,frequency=new Map()){
    const terms=fold(q).split(/\s+/).filter(Boolean);
    return items.map(item=>{let score=0;for(const term of terms){if(fold(clean(item.label))===term)score+=8;else if(fold(item.label).includes(term))score+=4;else if(item.plain.includes(term))score+=2;else if(item.words.some(w=>w.includes(term)||near(term,w)))score++;else return null;}return {item,score};})
      .filter(Boolean).sort((a,b)=>b.score-a.score||newestPurchase(a.item,b.item)||(frequency.get(b.item)||0)-(frequency.get(a.item)||0)).map(o=>o.item);
  }
  function recommendations(items,rows,merchant){
    const freq=new Map(),last=new Map(),match=new Map(),byKey=new Map(items.map(i=>[i.key,i]));
    const stable=k=>String(k||'').replace(/\|\d{4}-\d{2}$/,'');
    const byRow=new Map(items.map(i=>[stable(i.key),i]));
    const name=s=>fold(s).replace(/[*]/g,' ').replace(/\s+/g,' ').trim();
    const seller=name(merchant), seen=new Set(), active=new Set();let mixed=false;
    for(const row of rows){const d=row.decision;
      if(row.key && seen.has(row.key))continue;
      if(row.key)seen.add(row.key);
      const same=!!seller && seller===name(row.description);
      if(same && !row.bridgeArchived && d && d.action!=='EXISTING_ROW')mixed=true;
      if(row.bridgeArchived||!d||d.action!=='EXISTING_ROW')continue;
      const i=byKey.get(d.targetManualKey)||byRow.get(stable(d.targetManualKey));
      if(!i||(d.category&&fold(clean(d.category))!==fold(clean(i.label)))){if(same)mixed=true;continue;}
      if(row.date?.slice(0,7)===i.month)active.add(i.key);
      freq.set(i,(freq.get(i)||0)+1);last.set(i,Math.max(last.get(i)||0,Date.parse(d.at||row.date)||0));
      if(same)match.set(i,(match.get(i)||0)+1);
    }
    const top=m=>[...m].sort((a,b)=>b[1]-a[1]).slice(0,5).map(p=>p[0]);
    const broad=/\b(allegro|amazon|marketplace|paypal|payu|przelewy24|xtb)\b/.test(seller);
    return {recent:top(last).slice(0,3),frequency:freq,active,suggested:!mixed&&!broad&&match.size===1?top(match).filter(i=>match.get(i)>=2):[]};
  }
  function newestPurchase(a,b) {
    return (b.purchaseDate || '').localeCompare(a.purchaseDate || '');
  }
  function refundOptions(targets, payments, credit, history) {
    const month=credit.date.slice(0,7);
    const items=index(targets,month);
    const byKey=new Map(items.map(item=>[item.key,item]));
    const addresses=new Map(), sameSeller=new Set(), monthly=new Map(), datedMonths=new Map();
    const sellerName=text=>fold(text).replace(/[^a-z0-9]+/g,' ').trim();
    function record(item,date) {
      if(typeof date!=='string' || date.slice(0,4)!==month.slice(0,4))return;
      if(date.length===10){
        if(!datedMonths.has(item))datedMonths.set(item,new Set());
        datedMonths.get(item).add(date.slice(0,7));
      }
      if(date<=credit.date && date>(item.purchaseDate||''))item.purchaseDate=date;
    }
    for(const item of items){
      const parts=/^test-target\|\d+\|(\d+)\|\d{4}-\d{2}$/.exec(item.key);
      if(!parts)continue;
      const number=Number(parts[1]);
      const grid=history?.sheets?.get(item.sheet);
      const values=grid?.[number-3];
      const periods=[];
      const sameLabel=values && tidy(values[0])===tidy(item.label);
      for(let m=1;m<=Number(month.slice(5));m++){
        const address=item.sheet+'!'+String.fromCharCode(65+m)+number;
        addresses.set(address,item);
        if(!sameLabel || !(typeof values[m]==='number' && values[m]>0))continue;
        const period=month.slice(0,4)+'-'+String(m).padStart(2,'0');
        const header=grid[0]?.[m];
        if(typeof header==='number' && new Date((header-25569)*86400000).toISOString().slice(0,7)===period)periods.push(period);
      }
      monthly.set(item,periods);
    }
    function referenced(target){
      return String(target||'').split(/\s*\|\s*/).map(address=>addresses.get(address)).filter(Boolean);
    }
    for(const entry of history?.postings||[]){
      for(const item of referenced(entry.target))record(item,entry.date);
    }
    for(const payment of payments) {
      if(!payment.postedEvidence || !payment.date)continue;
      const matched=referenced(payment.postedEvidence.target);
      const chosen=byKey.get(payment.decision?.targetManualKey);
      if(!matched.length && chosen)matched.push(chosen);
      for(const item of matched) {
        record(item,payment.date);
        if(payment.date>credit.date || payment.accountLabel!==credit.account || payment.currency!=='PLN' || !payment.description)continue;
        const seller=sellerName(payment.description);
        item.plain+=' '+seller;
        item.words.push(...seller.split(' '));
        if(seller && seller===sellerName(credit.merchant))sameSeller.add(item);
      }
    }
    for(const [item,periods] of monthly){
      for(const period of periods)if(!datedMonths.get(item)?.has(period))record(item,period);
    }
    return {items,hints:{categoriesFirst:true,suggested:sameSeller.size===1?[...sameSeller]:[]}};
  }
  function giftType(section) {
    const name=fold(section).replace(/^(?:[a-z]\)|[-*])\s*/,'').replace(/:\s*$/,'').trim();
    return new Map([['mondelez pracownicy','MONDELEZ_GIFTS'],['xtb pracownicy','XTB_GIFTS'],
      ['imieniny i urodziny','BIRTHDAYS'],['urodziny i imieniny','BIRTHDAYS'],
      ['boze narodzenie','CHRISTMAS'],['inne','OTHER_GIFTS']]).get(name);
  }
  async function prepareAssignment(request,state) {
    const row = state.rows.find(item => item.key === request.key);
    if (!row) throw Error('Odśwież listę i ponownie wybierz zakup.');
    const target = state.existingRows.find(item => item.key === request.targetManualKey);
    if (request.action === 'EXISTING_ROW' && !target) throw Error('Odśwież listę i ponownie wybierz pozycję.');
    request.expected = {
      epoch: row.assignmentEpoch || 0,
      row: [row.key, row.amountCents, row.currency, row.date, row.accountLabel, row.decision || null, !!row.targetNeedsReview],
      target: target ? [target.key, target.sheet, target.label, target.month, target.sectionName || ''] : null
    };
    const signature = JSON.stringify({...request,revision:undefined});
    const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(signature));
    const hex = Array.from(new Uint8Array(hash).slice(0,16),byte=>byte.toString(16).padStart(2,'0')).join('');
    request.operationId = [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
  }
  function open(items,hints,onSelect,onNew){
    const refund = !!hints.categoriesFirst, initialSheet=hints.sheet || '';
    const title = refund ? 'Który wydatek pomniejszyć?' : 'Wybierz pozycję';
    let sheet=initialSheet, group='', detail='', special=false, limit=6, giftForm=false, savingGift=false;
    const dialog=document.createElement('dialog');dialog.className='pick-sheet';dialog.setAttribute('aria-label',title);
    const el=(tag,txt)=>Object.assign(document.createElement(tag),{textContent:txt||''});
    const btn=(title,fn)=>{const b=el('button',title);b.type='button';b.onclick=fn;return b;};
    const header=el('header'), heading=el('h2',title);
    const close=btn('Zamknij',()=>dialog.close());header.append(heading,close);
    const input=el('input');input.type='search';
    const results=el('div');results.className='pick-results';
    const back=btn('',()=>{
      if(giftForm){giftForm=false;paint();return;}
      if(detail)detail='';
      else if(group)group='';
      else if(special)special=false;
      else sheet='';
      navigate();
    });
    dialog.append(header,back,input,results);
    const choose=i=>{dialog.close();onSelect(i);};
    function option(i){
      const b=btn('',()=>choose(i));b.className='pick-option';
      b.append(el('strong',clean(i.label)),el('small',[clean(i.sheet),clean(i.sectionName)].filter(Boolean).join(' · ')));
      if(hints.compact && group && !input.value.trim() && !i.purchaseDate){b.lastElementChild.hidden=true;b.setAttribute('aria-label',i.path);}
      if(i.purchaseDate)b.lastElementChild.append(' · '+i.purchaseDate.split('-').reverse().join('.'));
      b.title=i.path;return b;
    }
    function section(name,parent=results){
      const box=el('section');if(name)box.append(el('h3',name));parent.append(box);return box;
    }
    function options(name,list,max,parent){
      if(!list.length)return;
      const box=section(hints.compact?name+' · '+list.length:name,parent);
      if(hints.compact && list.length<=12)max=list.length;
      function more(offset,count){
        list.slice(offset,offset+count).forEach(i=>box.append(option(i)));
        const shown=offset+count;
        if(shown<list.length){
          const next=btn('Pokaż więcej ('+(list.length-shown)+')',()=>{next.remove();more(shown,8);});
          box.append(next);
        }
      }
      more(0,max);
    }
    function links(name,values,select,caption=v=>v,parent){
      if(!values.length)return;
      const box=parent || section(name);
      for(const value of values){
        const b=btn(caption(value),()=>{select(value);navigate();});b.className='pick-category';box.append(b);
      }
    }
    const unique=list=>[...new Set(list.filter(Boolean))];
    const sectionLabel=s=>clean(s).replace(/^(?:[a-z]\)|[0-9]+\)|[IVX]+\.)\s*/i,'');
    const loadedSheets=new Set();
    function navigate(){
      input.value='';limit=6;results.scrollTop=0;paint();(back.hidden?close:back).focus({preventScroll:true});
      const selected=sheet;
      if(!selected || !hints.loadSheet || loadedSheets.has(selected))return;
      loadedSheets.add(selected);
      hints.loadSheet(selected).then(fresh=>{
        items=items.filter(item=>item.sheet!==selected).concat(fresh);
        if(dialog.open && sheet===selected && !giftForm)paint();
      }).catch(()=>loadedSheets.delete(selected));
    }
    function newEntry(label,context){dialog.close();onNew(label,context);}
    function editGift(context){
      giftForm=true;
      input.hidden=true;back.hidden=false;back.textContent='‹ '+sectionLabel(context.sectionName);
      heading.textContent='Nowy prezent';results.replaceChildren();
      results.append(el('p',context.group+' → '+sectionLabel(context.sectionName)));
      const form=el('form');form.className='pick-gift-form';results.append(form);
      function field(caption){
        const label=el('label',caption),field=el('input');
        field.maxLength=80;label.append(field);form.append(label);return field;
      }
      const who=field('Dla kogo?'),what=field('Nazwa prezentu');
      const hint=el('small','Wystarczy podać osobę lub nazwę prezentu.');
      const status=el('p');status.setAttribute('role','status');
      const save=el('button','Zapisz przypisanie');save.type='submit';save.disabled=true;
      form.append(hint,save,status);
      const description=()=>[who.value.trim(),what.value.trim()].filter(Boolean).join(' – ');
      function busy(value){
        savingGift=value;who.disabled=what.disabled=back.disabled=close.disabled=value;
        save.disabled=value || !description();save.textContent=value?'Zapisywanie…':'Zapisz przypisanie';
      }
      form.oninput=()=>{status.textContent='';busy(false);};
      form.onsubmit=async event=>{
        event.preventDefault();
        if(savingGift || !description())return;
        busy(true);
        try{await hints.saveGift(description(),context);dialog.close();}
        catch(error){status.textContent=error.message || 'Nie udało się zapisać prezentu.';busy(false);}
      };
      who.focus({preventScroll:true});
    }
    function addNew(scoped){
      if(!onNew || special)return;
      const clothing=group==='Ubrania i obuwie', gift=group==='Prezenty';
      const sections=unique(scoped.map(i=>i.sectionName));
      const sectionName=detail || (sections.length===1?sections[0]:'');
      const type=gift && giftType(sectionName);
      const context={sheet,group,sectionName,clothingType:clothing?'CLOTHES':type||'',person:clothing?sectionLabel(detail):''};
      if(gift && !type)return;
      if(gift && /^T12\s/.test(sheet) && hints.saveGift){
        const add=btn('Dodaj prezent',()=>editGift(context));
        add.className='pick-add';results.append(add);return;
      }
      if(hints.canCreate && !hints.canCreate(context))return;
      const b=btn(gift?'Dodaj prezent':clothing?'Dodaj zakup odzieży':'+ Dodaj pozycję',()=>{
        if(!gift){newEntry(input.value.trim(),context);return;}
        const box=section('Nowy prezent'), who=el('input'),occasion=el('input');
        who.placeholder='Dla kogo?';occasion.placeholder='Okazja (opcjonalnie)';
        who.setAttribute('aria-label',who.placeholder);occasion.setAttribute('aria-label',occasion.placeholder);
        who.maxLength=80;occasion.maxLength=80;
        const next=btn('Dalej',()=>newEntry([who.value.trim(),occasion.value.trim()].filter(Boolean).join(' – '),context));
        next.disabled=true;who.oninput=()=>next.disabled=!who.value.trim();box.append(who,occasion,next);b.remove();who.focus();
      });b.className='pick-add';results.append(b);
    }
    function paint(){
      input.hidden=false;results.replaceChildren();
      back.hidden=!detail&&!group&&!special&&(!sheet||sheet===initialSheet);
      back.textContent=detail?'‹ '+group:group?'‹ '+(special?'Rozliczenia i korekty':clean(sheet)):'‹ Wszystkie kategorie';
      heading.textContent=sectionLabel(detail)||group||(special?'Rozliczenia i korekty':clean(sheet))||title;
      input.placeholder=sheet||group?'Szukaj w tej kategorii':'Szukaj pozycji lub sklepu';input.setAttribute('aria-label',input.placeholder);
      const scope=items.filter(i=>(!sheet||i.sheet===sheet)&&(!group||i.group===group)&&(!detail||i.sectionName===detail));
      const q=input.value.trim();
      if(q){
        const matches=search(scope,q,hints.frequency);options('Wyniki',matches,limit);
        if(!matches.length){
          const outside=scope.length<items.length?search(items,q,hints.frequency):[];
          if(outside.length){
            results.append(el('p','Brak wyników w tej kategorii.'));
            options('W innych kategoriach',outside,limit);
          }else{
            results.append(el('p',refund?'Nie znaleziono pasującego zakupu.':'Brak pasujących pozycji. Sprawdź datę operacji lub skróć nazwę.'));
          }
        }
        addNew(scope);return;
      }
      const ordinary=scope.filter(i=>i.area==='Wydatki');
      const other=scope.filter(i=>i.area!=='Wydatki'&&i.area!=='Wyszukiwanie');
      if(!sheet&&!special){
        const suggestions=unique([...(hints.suggested||[]),...(refund?[]:hints.recent||[])]).filter(i=>refund||i.area==='Wydatki').slice(0,3);
        options(refund?'Wcześniejszy zakup u tego sprzedawcy':'Podpowiedzi',suggestions,3);
        links('Kategorie',unique(ordinary.map(i=>i.sheet)),v=>sheet=v,clean);
        if(!scope.length)results.append(el('p','Brak pozycji wydatków w tym miesiącu.'));
      }else if(!group){
        const choices=special?other:ordinary;
        links('Rodzaj wydatku',unique(choices.map(i=>i.group)),v=>group=v);
      }else{
        const list=(special?other:ordinary).slice().sort((a,b)=>(hints.sort==='alphabetical'?clean(a.label).localeCompare(clean(b.label),'pl'):0) || newestPurchase(a,b) || (hints.frequency?.get(b)||0)-(hints.frequency?.get(a)||0) || (b.picker?.months||0)-(a.picker?.months||0));
        const facets=unique(list.map(i=>i.sectionName));
        const splitSections=!detail&&facets.length>1&&(list.length>8||group==='Ubrania i obuwie'||group==='Wyjazdy'||Boolean(onNew));
        const apparel=group==='Ubrania i obuwie',gift=group==='Prezenty';
        if(gift || !splitSections)addNew(scope);
        if(splitSections){
          const pickSection=v=>detail=v;
          if(group==='Wyjazdy' && !refund){
            const active=unique(list.filter(i=>hints.active?.has(i.key)).map(i=>i.sectionName));
            links('Wyjazdy z przypisaniami w tym miesiącu',active,pickSection,sectionLabel);
            const rest=facets.filter(v=>!active.includes(v));
            if(rest.length){
              const archive=el('details');archive.append(el('summary','Wszystkie pozostałe wyjazdy'));
              const box=el('section');archive.append(box);results.append(archive);links('',rest,pickSection,sectionLabel,box);
            }
          }else links(apparel?'Dla kogo?':gift?'Okazja lub grupa odbiorców':'Sekcja',facets,pickSection,sectionLabel);
        }else if(onNew && (apparel||gift) && !refund){
          const archive=el('details');archive.append(el('summary','Wybierz wcześniejszą pozycję'));results.append(archive);
          archive.ontoggle=()=>{
            if(archive.open && !archive.querySelector('section')){
              options('Pozycje budżetu',list,limit,archive);
            }
          };
        }else options(refund?'Zakupy':'Pozycje budżetu',list,limit);
        if(group==='Wyjazdy'&&hints.onTrip)results.append(btn('+ Dodaj wyjazd',()=>{dialog.close();hints.onTrip();}));
        if(splitSections && !apparel && !gift)addNew(scope);
        return;
      }
      if(!special&&other.length)links('', ['Rozliczenia i korekty'],()=>special=true);
      addNew(scope);
    }
    input.oninput=()=>{limit=8;results.scrollTop=0;paint();};paint();const viewport=window.visualViewport;
    function fit(){if(viewport){
      dialog.style.maxHeight=Math.max(120,Math.min(viewport.height-12,window.innerHeight*.82))+'px';
      dialog.style.bottom=Math.max(0,window.innerHeight-viewport.offsetTop-viewport.height)+'px';
    }}
    dialog.oncancel=event=>{if(savingGift)event.preventDefault();};
    dialog.onclose=()=>{viewport?.removeEventListener('resize',fit);viewport?.removeEventListener('scroll',fit);dialog.remove();};
    document.body.append(dialog);dialog.showModal();fit();viewport?.addEventListener('resize',fit);viewport?.addEventListener('scroll',fit);
    close.focus({preventScroll:true});
  }
  return {fold,catalogLookup,index,search,recommendations,prepareAssignment,open,ikzeLabel,ikzeOptions,refundOptions};
})();
