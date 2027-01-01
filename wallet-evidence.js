'use strict';

const WalletEvidence = (() => {
  const mailId = /^[0-9a-f]{16}$/;
  const pln = new Intl.NumberFormat('pl-PL', {style:'currency',currency:'PLN'});
  const dateTime = new Intl.DateTimeFormat('pl-PL', {
    day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Warsaw'
  });
  const dateKey = new Intl.DateTimeFormat('sv-SE', {timeZone:'Europe/Warsaw'});
  function canonicalNotices(raw) {
    const groups=new Map(),rows=[],conflicts=new Set(),aliases=new Set(),accounts=new Map();
    for(const row of raw){
      const id=row[0];
      if(!id)continue;
      if(!groups.has(id))groups.set(id,[]);
      groups.get(id).push(row);
    }
    for(const [id,items] of groups){
      const signature=r=>JSON.stringify(Array.from({length:16},(_,i)=>r[i]??''));
      const first=signature(items[0]);
      if(items.every(r=>signature(r)===first)){rows.push(items[0]);continue;}
      conflicts.add(id);
      for(const key of [id,'external-mail|'+id,'alerty24-queue|'+id])aliases.add(key);
      for(const r of items){
        if(r[13]==='POTWIERDZONE W API' && r[14]){
          const key=String(r[14]).replace(/^bank-n26\|/,'');aliases.add(key);aliases.add('bank-n26|'+key);
        }
        const account=r[3]==='KARTA'?'R1':r[5],at=instant(r[1]);
        if(account)accounts.set(account,Math.max(accounts.get(account)||0,Number.isFinite(at)?at:Infinity));
      }
    }
    return {rows,conflicts,aliases,accounts};
  }
  function instant(value) {
    return typeof value === 'string' && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(value) ? Date.parse(value) : NaN;
  }
  function day(value) {
    return Number.isInteger(value) && value > 0 && value < 100000 ?
      new Date((value-25569)*86400000).toISOString().slice(0,10) : String(value||'');
  }
  function checkpoint(rows,now) {
    const [labels=[],values=[]] = rows||[];
    const [receipt,posted,available,limit]=values;
    const at=instant(receipt);
    if(!['R1_BANK_API_V1','Zaksięgowane PLN','Dostępne PLN','Limit karty PLN'].every((v,i)=>labels[i]===v) ||
       !Number.isFinite(at) || at>now || ![posted,available,limit].every(Number.isFinite) || limit<=0)return null;
    return {at,available,limit,posted};
  }
  function ownerReceipt(rows,account,now) {
    const [labels=[],...history]=rows||[];
    if(!['Potwierdzono (UTC)','Rachunek','Waluta','Dostępne środki','Źródło'].every((v,i)=>labels[i]===v))return null;
    const valid=history.filter(r=>r[1]===account && r[2]==='PLN' && r[4]==='Odczyt właściciela w Erste' &&
      Number.isFinite(r[3]) && Math.abs(r[3]*100-Math.round(r[3]*100))<0.00001 && instant(r[0])<=now);
    if(!valid.length)return null;
    const last=valid.reduce((a,b)=>instant(a[0])>=instant(b[0])?a:b);
    const at=instant(last[0]);
    if(valid.some(r=>instant(r[0])===at && r[3]!==last[3]))return null;
    return {at,available:last[3],cents:Math.round(last[3]*100),owner:true};
  }
  function matchingRow(rows,id) {
    const found=rows.filter(row=>row[0]===id);
    if(!found.length)return null;
    return found.every(row=>JSON.stringify(row)===JSON.stringify(found[0])) ? found[0] : null;
  }
  function cardSourcesReady(sources) {
    return ['messages','controls','refunds','repayments','trade','settlements'].every(key=>Array.isArray(sources[key]));
  }
  function bankId(value) {
    return typeof value==='string' ? value.replace(/^(?:bank-n26|api)\|/,'') : '';
  }
  function tradeCharge(trade,ids,ref,date,originalCents) {
    const rows=trade.filter(t=>ids.has(t[6]) || (typeof t[0]==='string' && t[0].startsWith('mail|') && ids.has(t[0].slice(5))) ||
      (ref && (bankId(t[7])===ref || t[0]==='api|'+ref)));
    if(!rows.length)return originalCents;
    // The funding ledger stores the current signed change on TR and the original hold separately.
    const cents=rows.map(t=>{
      const net=Math.round(t[4]*100), original=t[9]==null || t[9]==='' ? originalCents : Math.round(t[9]*100);
      if(day(t[1])!==date || !/\b(?:R1|9073)\b/i.test(t[2]) || !/^Trade Republic(?:\s*[-–·]\s*środki własne)?$/i.test(t[3]) ||
         !Number.isFinite(t[4]) || !Number.isSafeInteger(net) || net<0 || original!==originalCents)return null;
      if(/ANULOW|ODRZUC|COFNI|ZWOLN/i.test(t[8]||''))return net===0 ? 0 : null;
      return net>0 ? net : null;
    });
    return cents.every(v=>v===cents[0]) ? cents[0] : null;
  }
  function booking(value) {
    const key=bankId(value);
    return /^[^|\s]+\|\d{4}-\d{2}-\d{2}\/\d+\/\d+$/.test(key)?key:'';
  }
  function confirmedBooking(records) {
    if(!records || records[1]!=='POTWIERDZONE W API')return '';
    return booking(records[2]);
  }
  function settlementProof(row,now) {
    const debit=booking(row[0]),credit=booking(row[6]),recordedAt=instant(row[5]);
    const debitDay=day(row[1]),creditDay=credit.split('|')[1]?.slice(0,10);
    const cents=Math.round(row[2]*100);
    if(row[3]!=='POSTED_TEST' || row[4]!=='R2 API + R1 API' || !debit || !credit ||
       debit.split('|')[0]===credit.split('|')[0] || !Number.isFinite(row[2]) ||
       !Number.isSafeInteger(cents) || cents<=0 || !Number.isFinite(recordedAt) || recordedAt>now ||
       !/^\d{4}-\d{2}-\d{2}$/.test(debitDay) || debitDay>dateKey.format(now) || creditDay>dateKey.format(now))return null;
    return {debit,credit,recordedAt,debitDay,creditDay,cents};
  }
  // A source debit is separate from proof that the issuer received the money. The distinct
  // recipient booking and the original, later-dated source message establish one new credit.
  function repayment(id,message,receipt,sources,now) {
    const {repayments,settlements}=sources;
    const matches=repayments.filter(p=>p[4]===id || p[3]==='MAIL:'+id);
    if(!matches.length)return null;
    const cents=message[6],date=day(message[2]);
    const valid=matches.every(p=>(day(p[0])===date || day(p[5])===date) && Number.isFinite(p[1]) &&
      Math.round(p[1]*100)===cents && ['Potwierdzona na karcie','Wysłana z R2'].includes(p[2]));
    if(!valid)return {stage:'review'};
    const debits=new Set(matches.map(p=>booking(p[3])).filter(Boolean));
    const fromNotice=confirmedBooking(receipt);
    if(fromNotice)debits.add(fromNotice);
    if(debits.size>1)return {stage:'review'};
    const [debit]=debits;
    const settled=debit?settlements.filter(p=>booking(p[0])===debit):[];
    if(!settled.length){
      return {stage:matches.every(p=>p[2]==='Wysłana z R2')?'sent':'review'};
    }
    const proofs=settled.map(row=>settlementProof(row,now));
    const first=proofs[0];
    if(!first || !proofs.every(p=>p && p.credit===first.credit && p.cents===cents && p.debitDay>=date && p.creditDay>=date) ||
       settlements.some(p=>booking(p[6])===first.credit && booking(p[0])!==debit) ||
       repayments.some(p=>booking(p[3])===debit && p[4] && p[4]!==id))return {stage:'review'};
    return {stage:'credited',credit:first.credit,recordedAt:Math.min(...proofs.map(p=>p.recordedAt))};
  }
  function cardActivity(bank,sources,now) {
    const {messages,controls,refunds,trade}=sources;
    if(!cardSourcesReady(sources))return null;
    const holds=[],credits=[],sent=[],posted=[],seen=new Set(),bankRefs=new Map(),cardCredits=new Map();
    const byMessage=new Map(),byBank=new Map(),includedCredits=new Set();
    for(const [i,message] of messages.entries()){
      if(message[3]==='RACHUNEK' && message[4]==='CRDT' && message[5]==='R1' && message[7]==='PLN' &&
         instant(message[1])<=bank.at){
        const ref=confirmedBooking(sources.balances?.[i]);
        if(ref)includedCredits.add(ref);
      }
      if(!byMessage.has(message[0]))byMessage.set(message[0],[]);
      byMessage.get(message[0]).push(message);
    }
    let uncertain=false;
    // An API alias can be published after the checkpoint for a hold already included in it.
    // Seed the earlier aliases before processing any later messages, regardless of their row order.
    for(const control of controls){
      if(control[4]!=='R1')continue;
      const ref=bankId(control[8]);
      if(ref){
        if(!byBank.has(ref))byBank.set(ref,[]);
        byBank.get(ref).push(control);
      }
      const received=byMessage.get(control[0])||[];
      if(!received.length && day(control[2])>=dateKey.format(bank.at) && day(control[2])<=dateKey.format(now)){uncertain=true;continue;}
      if(!ref || !received.some(m=>m[3]==='KARTA' && m[7]==='PLN' && m[6]===control[3] && day(m[2])===day(control[2]) && instant(m[1])<=bank.at))continue;
      const identity=[day(control[2]),control[3],refunds.some(r=>r[0]===control[0])?'CRDT':'DBIT'].join('|');
      if(bankRefs.has(ref) && bankRefs.get(ref)!==identity)bankRefs.set(ref,null);
      else bankRefs.set(ref,identity);
    }
    for(const [index,row] of messages.entries()){
      const [id,receipt,date,kind,direction,account,cents,currency]=row;
      const received=instant(receipt);
      if(!Number.isFinite(received)||received<=bank.at||received>now||currency!=='PLN')continue;
      if(kind==='RACHUNEK' && account==='R2' && direction==='DBIT'){
        if(!mailId.test(id) || !Number.isSafeInteger(cents) || cents<=0 || seen.has(id))continue;
        const evidence=repayment(id,row,sources.balances?.[index],sources,now);
        if(!evidence)continue;
        seen.add(id);
        if(!matchingRow(messages,id) || day(date)<dateKey.format(bank.at) || day(date)>dateKey.format(received) ||
           evidence.stage==='review'){uncertain=true;continue;}
        if(evidence.stage==='sent')sent.push({cents,received});
        if(evidence.stage==='credited'){
          // An older recipient receipt or an already published confirmed pair predates this baseline,
          // even when the sender's notification was delivered late.
          if(evidence.recordedAt<=bank.at || includedCredits.has(evidence.credit))continue;
          const previous=cardCredits.get(evidence.credit);
          if(previous && (previous.id!==id || previous.cents!==cents))uncertain=true;
          else cardCredits.set(evidence.credit,{id,cents});
        }
        continue;
      }
      if(kind!=='KARTA'){
        if(account==='R1' || (kind==='GOTÓWKA' && !account)){
          if(kind==='RACHUNEK' && ['DBIT','CRDT'].includes(direction) &&
             mailId.test(id) && matchingRow(messages,id) && Number.isSafeInteger(cents) && cents>0){
            if(!seen.has(id))posted.push({amount:(direction==='DBIT'?-1:1)*cents,ref:confirmedBooking(sources.balances?.[index]),received,id,direct:Number.isSafeInteger(row[12])&&day(date)>=dateKey.format(bank.at)&&day(date)<=dateKey.format(received)});
            seen.add(id);
          }else uncertain=true;
        }
        continue;
      }
      if(!mailId.test(id)||!Number.isSafeInteger(cents)||cents<=0||!matchingRow(messages,id)){
        uncertain=true;continue;
      }
      if(seen.has(id))continue;
      seen.add(id);
      const control=matchingRow(controls,id), refund=matchingRow(refunds,id);
      if(control && control[4] && control[4]!=='R1')continue;
      if(!control || control[4]!=='R1'|| day(control[2])!==day(date) || control[3]!==cents ||
         !/^\d{4}-\d{2}-\d{2}$/.test(day(date)) || day(date)>dateKey.format(received)){
        uncertain=true;continue;
      }
      const ref=bankId(control[8]);
      if(ref){
        const identity=[day(date),cents,refund?'CRDT':'DBIT'].join('|');
        if(bankRefs.has(ref)){
          if(bankRefs.get(ref)!==identity)uncertain=true;
          continue;
        }
        bankRefs.set(ref,identity);
      }
      if(day(date)<dateKey.format(bank.at)){uncertain=true;continue;}
      const aliases=byBank.get(ref)||[control];
      if(aliases.some(c=>day(c[2])!==day(date) || c[3]!==cents)){uncertain=true;continue;}
      if(aliases.some(c=>['ANULOWANA','BLOKADA ZWOLNIONA','ODRZUCONA'].includes(c[5]))){
        if(aliases.some(c=>c[5]==='ZAKSIĘGOWANA'))uncertain=true;
        continue;
      }
      const charge=tradeCharge(trade,new Set(aliases.map(c=>c[0])),ref,day(date),cents);
      if(charge==null){uncertain=true;continue;}
      if(charge===0)continue;
      if(refunds.some(r=>r[0]===id) && !refund){uncertain=true;continue;}
      if(refund){
        if(refund[2]==='R1' && day(refund[1])===day(date) && refund[3]===cents && refund[6]!=='ANULOWANY')
          credits.push({cents,received});
        uncertain=true;
      }else if(['DO PRZYPISANIA','ZAKSIĘGOWANA'].includes(control[5])){
        holds.push({cents:charge,received});
      }else{
        uncertain=true;
      }
    }
    const observedCredits=new Map();
    for(const row of sources.settlements){
      const p=settlementProof(row,now);
      if(p && p.recordedAt>bank.at && p.creditDay>=dateKey.format(bank.at) &&
         !includedCredits.has(p.credit) && !cardCredits.has(p.credit))observedCredits.set(p.credit,p.cents);
    }
    // A distinct issuer-side mail with a post-operation balance is proof
    // of an actual movement. Do not count it a second time if a paired
    // repayment already supplied the very same credit.
    const directByRef=new Map(),directConflicts=new Set();
    for(const p of posted){
      if(!p.direct||cardCredits.has(p.ref))continue;
      if(!p.ref&&p.amount>0&&[...cardCredits.values(),...observedCredits.values()].some(c=>(c?.cents??c)===p.amount)){uncertain=true;continue;}
      const key=p.ref||p.id;
      if(directByRef.has(key)&&directByRef.get(key).amount!==p.amount){directConflicts.add(key);uncertain=true;}
      else if(!directByRef.has(key))directByRef.set(key,p);
    }
    const directPosted=[...directByRef].filter(([key])=>!directConflicts.has(key)).map(([,p])=>p);
    const credited=[...cardCredits.values()].map(p=>p.cents);
    const otherPosted=posted.filter(p=>cardCredits.get(p.ref)?.cents!==p.amount && observedCredits.get(p.ref)!==p.amount).map(p=>p.amount);
    if(otherPosted.length || observedCredits.size)uncertain=true;
    const net=credited.reduce((total,c)=>total+c,0)-holds.reduce((total,h)=>total+h.cents,0);
    const estimate=!uncertain && (holds.length || credited.length) ? (Math.round(bank.available*100)+net)/100:null;
    return {holds,credits,sent,credited,directPosted,unresolvedCredits:[...observedCredits.values()],posted:otherPosted,uncertain,estimate};
  }
  // The available credit limit is a separate cash-flow estimate, not the
  // expense journal. Start with a timestamped available limit and apply each
  // later, evidenced authorization once. API access and category assignment
  // are not prerequisites for a debit to affect the displayed limit.
  function cardMailLimit(bank,registry,projection,inputs={},now=Date.now()) {
    if(!Number.isFinite(bank?.available)||!Number.isFinite(bank?.at)||bank.at>now)return null;
    const raw=Array.isArray(registry)&&registry[0]?.[0]==='ID Gmail'?registry.slice(1):null;
    const projected=Array.isArray(projection)&&projection[0]?.[0]==='ID Gmail'&&projection[0]?.[17]==='Data księgowania z maila'?projection.slice(1):null;
    if(!raw&&!projected)return null;
    const canonical=canonicalNotices(raw||[]),messages=new Map(canonical.rows.map(r=>[r[0],r.slice()]));
    const controls=(inputs.controls||[]).map(r=>r.slice()),refunds=(inputs.refunds||[]).map(r=>r.slice());
    const conflicts=new Set(canonical.conflicts),projectedById=new Map();
    let partial=!raw||!projected||!cardSourcesReady({...inputs,messages:raw});
    for(const row of projected||[]){
      if(row[3]!=='KARTA'||row[5]!=='R1')continue;
      const id=row[0],t=instant(row[1]),d=day(row[17]);
      if(Number.isFinite(t)&&t>now)continue;
      if(!mailId.test(id)||!Number.isFinite(t)||t>now||!/^\d{4}-\d{2}-\d{2}$/.test(d)||row[18]!=='AUTORYZACJA'||
         row[7]!=='PLN'||!Number.isSafeInteger(row[6])||row[6]<=0||!['DBIT','CRDT'].includes(row[4])){if(!Number.isFinite(t)||t>bank.at)partial=true;continue;}
      const signature=JSON.stringify([t,d,row[4],row[6],row[7]]);
      if(projectedById.has(id)&&projectedById.get(id)!==signature){conflicts.add(id);continue;}
      projectedById.set(id,signature);
      const old=messages.get(id);
      if(old&&(instant(old[1])!==t||day(old[2])!==d||old[3]!=='KARTA'||old[6]!==row[6]||old[7]!==row[7]||
         (old[4]&&old[4]!==row[4])||(old[5]&&old[5]!=='R1'))){conflicts.add(id);continue;}
      if(conflicts.has(id))continue;
      const next=old||row.slice(0,16);next[2]=d;next[4]=row[4];next[5]='R1';messages.set(id,next);
      if(!controls.some(c=>c[0]===id))controls.push([id,row[1],d,row[6],'R1','DO PRZYPISANIA']);
      // An authorization of a return is not proof the issuer restored the limit.
      if(row[4]==='CRDT'&&!refunds.some(r=>r[0]===id))refunds.push([id,d,'R1',row[6],row[11]||'','','AUTORYZACJA']);
      if(row[4]==='DBIT'&&refunds.some(r=>r[0]===id))conflicts.add(id);
    }
    // A credit authorization must not be interpreted as a card purchase
    // while the refund registry or the yearly projection catches up.
    for(const [id,row] of messages){
      if(row[3]!=='KARTA')continue;
      if(row[4]==='CRDT'&&row[5]==='R1'&&!refunds.some(r=>r[0]===id))
        refunds.push([id,day(row[2]),'R1',row[6],row[11]||'','','AUTORYZACJA']);
      if(row[4]==='DBIT'&&refunds.some(r=>r[0]===id))conflicts.add(id);
      if(row[5]&&row[5]!=='R1'&&controls.some(c=>c[0]===id&&c[4]==='R1'))conflicts.add(id);
    }
    for(const id of conflicts){
      const message=messages.get(id),at=instant(message?.[1]);
      if(!Number.isFinite(at)||at>bank.at)partial=true;
      messages.delete(id);
    }
    const rows=[...messages.values()],sources={messages:rows,balances:rows.map(r=>r.slice(12)),controls,refunds,
      repayments:inputs.repayments||[],trade:inputs.trade||[],settlements:inputs.settlements||[]};
    const activity=cardActivity(bank,sources,now);
    if(!activity)return null;
    const debits=activity.holds.reduce((sum,h)=>sum+h.cents,0)+activity.directPosted.filter(p=>p.amount<0).reduce((sum,p)=>sum-p.amount,0),credits=activity.credited.reduce((sum,c)=>sum+c,0)+activity.directPosted.filter(p=>p.amount>0).reduce((sum,p)=>sum+p.amount,0);
    const pendingCredits=activity.credits.reduce((sum,h)=>sum+h.cents,0)+activity.sent.reduce((sum,h)=>sum+h.cents,0);
    // Verified debits must never be blocked just because a different alert or
    // an outgoing repayment is still waiting for matching bank evidence.
    const cents=Math.round(bank.available*100)-debits+credits;
    return {cents,baseCents:Math.round(bank.available*100),bankAt:bank.at,debits,credits,pendingCredits,
      count:activity.holds.length,uncertain:partial||activity.uncertain||activity.unresolvedCredits.length>0,
      latestMailAt:Math.max(bank.at,...activity.holds.map(h=>h.received),...activity.credits.map(h=>h.received),...activity.directPosted.map(p=>p.received))};
  }
  function cardRow(bank,sources,now) {
    const activity=cardActivity(bank,sources,now);
    const estimated=activity?.estimate!=null;
    const receiptTime=dateTime.format(bank.at);
    const details=estimated ? [activity.credited.length?'Szacunek po operacjach na karcie':'Szacunek po blokadach z maili Erste','Potwierdzone dostępne: '+pln.format(bank.available)+', '+receiptTime]
      : [(bank.owner?'Dostępne, potwierdzone przez Ciebie w Erste, ':'Dostępne według Erste, ')+receiptTime];
    if(activity){
      if(sources.lastReadAt)details.push('Ostatni odczyt alertów: '+dateTime.format(sources.lastReadAt));
      if(activity.uncertain)details.push('Późniejsze operacje wymagają uzgodnienia');
      if(activity.holds.length)details.push('Blokady po odczycie: '+activity.holds.map(h=>'−'+pln.format(h.cents/100)).join(', '));
      if(activity.credited.length)details.push('Spłaty potwierdzone po stronie karty: '+activity.credited.map(c=>'+'+pln.format(c/100)).join(', '));
      if(activity.unresolvedCredits.length)details.push('Spłaty potwierdzone w API, do sprawdzenia względem ostatniego limitu: '+activity.unresolvedCredits.map(c=>'+'+pln.format(c/100)).join(', '));
      if(activity.credits.length)details.push('Alerty o zwrocie: '+activity.credits.map(h=>'+'+pln.format(h.cents/100)).join(', '));
      if(activity.posted.length)details.push('Ruchy na rachunku karty po odczycie: '+activity.posted.map(c=>(c<0?'−':'+')+pln.format(Math.abs(c)/100)).join(', '));
      if(activity.sent.length)details.push('Spłata wysłana po odczycie z konta głównego, oczekuje na potwierdzenie karty: '+activity.sent.map(h=>pln.format(h.cents/100)).join(', '));
    }
    return {name:'Karta kredytowa · '+details.join(' · '),amount:estimated?activity.estimate:bank.available,bankAt:bank.at};
  }
  // The ledger/mail model is primary; bank readings are independent evidence only.
  function cardComparison(model,bank,sources,now) {
    const modelCents=Number.isFinite(model)?Math.round(model*100):null;
    const bankCents=Number.isFinite(bank?.available)?Math.round(bank.available*100):null;
    const at=bank?.at;
    const activity=bank && cardActivity(bank,sources,now);
    const later=Boolean(activity && (activity.uncertain || activity.holds.length || activity.credits.length || activity.sent.length || activity.credited.length || activity.posted.length || activity.unresolvedCredits.length));
    const conflict=(sources.conflictAccounts?.get('R1')??-Infinity)>=(at??-Infinity) && sources.conflictAccounts?.has('R1');
    const residual=modelCents===null||bankCents===null?null:modelCents-bankCents;
    const recent=Number.isFinite(at)&&at<=now&&now-at<=86400000;
    const status=modelCents===null||bankCents===null||!recent||!activity||later||conflict?'unverified':residual!==0?'difference':'ok';
    return {modelCents,bankCents,at:bankCents===null?null:at,residual,status,later};
  }
  function modelCardRow(model,bank,sources,now) {
    const control=cardComparison(model?.amount,bank,sources,now);
    const details=['Według alertów i rejestrów'];
    if(control.bankCents!==null && Number.isFinite(control.at)) {
      details.push('Kontrola Erste: '+pln.format(control.bankCents/100)+', '+dateTime.format(control.at));
      if(control.residual!==null && control.residual!==0)details.push('Różnica do uzgodnienia: '+pln.format(control.residual/100));
      else if(control.status==='ok')details.push('Zgodne z odczytem kontrolnym');
    }
    if(control.status==='unverified')details.push('Oczekuje na potwierdzenie kontrolne');
    if(control.modelCents===null)details.push('Brak odczytu rejestru');
    return {name:'Karta kredytowa · '+details.join(' · '),amount:control.modelCents===null?null:control.modelCents/100,bankAt:control.at};
  }
  function mainDay(receipt) { return receipt.balanceDay || (receipt.owner?dateKey.format(receipt.at):day(receipt.row[2])); }
  // Bank notices can arrive in the same second at the turn of a month/year.
  // Infer the last balance only if exactly two direct savings notices prove
  // a unique balance chain. Never use this inference to change booking dates.
  function pairedSavingsBalance(mail,eligible,latest,account) {
    if(!['R4','R5'].includes(account))return null;
    const pair=new Map();
    for(const entry of mail.filter(f=>f.at===latest.at)){
      const id=entry.row[0],old=pair.get(id);
      if(old && (old.cents!==entry.cents || JSON.stringify(old.row)!==JSON.stringify(entry.row)))return null;
      pair.set(id,entry);
    }
    if(pair.size!==2)return null;
    const rows=[...pair.values()],credit=rows.find(f=>f.row[4]==='CRDT'),debit=rows.find(f=>f.row[4]==='DBIT');
    if(!credit||!debit || !rows.every(f=>eligible.includes(f) && Number.isSafeInteger(f.row[6]) && f.row[6]>0))return null;
    const days=rows.map(mainDay).sort();
    const difference=Date.parse(days[1])-Date.parse(days[0]);
    if(!Number.isFinite(difference) || difference>86400000)return null;
    if(credit.cents-debit.row[6]!==debit.cents || debit.cents+credit.row[6]===credit.cents)return null;
    if(eligible.some(f=>f.at===latest.at && !rows.some(r=>r.cents===f.cents)))return null;
    return {...debit,balanceDay:days[1],pairedSavingsReceipt:true};
  }
  function mainReceipt(messages,balances,now,owner,previous,account='R2') {
    if(!Array.isArray(messages)||!Array.isArray(balances)){
      return owner && (!previous || owner.at>previous.at) ? owner : previous||null;
    }
    const found=messages.map((row,index)=>({row,cents:balances[index]?.[0],at:instant(row[1])}))
      .filter(({row,cents,at})=>row[3]==='RACHUNEK' && row[5]===account && row[7]==='PLN' &&
        ['CRDT','DBIT'].includes(row[4]) && mailId.test(row[0]) && Number.isSafeInteger(cents) && at<=now);
    const mail=found.slice();
    if(owner)found.push(owner);
    if(previous)found.push(previous);
    if(!found.length)return null;
    // A late-delivered notification can describe an older balance. Compare banking dates first.
    const eligible=found.filter(f=>/^\d{4}-\d{2}-\d{2}$/.test(mainDay(f)) && mainDay(f)<=dateKey.format(f.at));
    if(!eligible.length)return null;
    let latest=eligible.reduce((a,b)=>mainDay(a)===mainDay(b) ? (a.at>=b.at?a:b) : (mainDay(a)>mainDay(b)?a:b));
    if(found.some(f=>f.at===latest.at && f.cents!==latest.cents)){
      const paired=pairedSavingsBalance(mail,eligible,latest,account);
      if(!paired || found.some(f=>f.at===latest.at && !eligible.includes(f)))return null;
      latest=paired;
    }
    const later=(previous?.at===latest.at && previous.later) || messages.some(r=>r[3]==='RACHUNEK' && r[5]===account && r[7]==='PLN' &&
      mailId.test(r[0]) && instant(r[1])>latest.at && instant(r[1])<=now && day(r[2])>=mainDay(latest));
    return {...latest,later};
  }
  function selectState(rows,now) {
    const [headers=[],values=[],checkpoint=[]]=rows||[];
    if(headers[0]!=='SELECT_BALANCE_PROJECTION_V1' || !/^\d{4}-\d{2}$/.test(values[0]) ||
      !Number.isFinite(instant(values[7])) || instant(values[7])>now)return null;
    let proof;
    try{proof=JSON.parse(values[6]);}catch{return null;}
    if(proof?.schema!==headers[0] || proof.month!==values[0] || !proof.revision || !Array.isArray(proof.reviews) ||
      proof.reviews.length || !Number.isSafeInteger(proof.model?.r3Cents) || Math.round(values[1]*100)!==proof.model.r3Cents ||
      !Number.isSafeInteger(proof.pending?.ownCents) || values[5]!==proof.pending.ownCents)return null;
    let bank=null;
    if(checkpoint[0]==='R3_BANK_API_V1' && Number.isFinite(checkpoint[2]) && Number.isFinite(checkpoint[3]) &&
      Number.isFinite(instant(checkpoint[1])) && instant(checkpoint[1])<=now && checkpoint[6]){
      const at=instant(checkpoint[1]);
      bank={at,cents:Math.round(checkpoint[3]*100),bookedCents:Math.round(checkpoint[2]*100),bank:true,
        row:['',checkpoint[1],dateKey.format(at),'RACHUNEK','','R3']};
    }
    return {proof,bank,legs:rows.slice(4),at:instant(values[7])};
  }
  function selectIncoming(sources,receipt,account,now) {
    const state=selectState(sources.select,now);
    if(!state || !Array.isArray(sources.messages) || !Array.isArray(state.proof.pending.proofs))return [];
    const pending=new Set(state.proof.pending.proofs),groups=new Map();
    for(const row of state.legs){
      const [key,date,from,direction,cents,id,,,proof]=row;
      const to=row[7];
      if(!pending.has(key) || proof!=='ERSTE_OWN_R2_R3_V1' || direction!=='DBIT' || to!==account ||
        !['R2','R3'].includes(from) || from===to || !Number.isSafeInteger(cents) || cents<=0 || !mailId.test(id))continue;
      const message=matchingRow(sources.messages,id),at=message && instant(message[1]);
      if(!message || message[3]!=='RACHUNEK' || message[4]!=='DBIT' || message[5]!==from || message[6]!==cents ||
        message[7]!=='PLN' || !message[9] || day(message[2])!==day(date) || !Number.isFinite(at) || at>now ||
        receipt && (at<=receipt.at || day(date)<mainDay(receipt)))continue;
      const group=[date,from,to,cents,message[10]].join('|');
      if(!groups.has(group))groups.set(group,{ids:new Set(),cents:0,at,from,to,date:day(date),amountCents:cents,identityHash:message[10]});
      const g=groups.get(group);if(!g.ids.has(id)){g.ids.add(id);g.cents+=cents;g.at=Math.max(g.at,at);}
    }
    return [...groups.values()].map(g=>{
      const missing=state.proof.pending.groups?.filter(p=>p.from===g.from && p.to===g.to && p.date===g.date &&
        p.amountCents===g.amountCents && p.identityHash===g.identityHash);
      const maximum=missing?.length===1 && Number.isSafeInteger(missing[0].missingCreditCount) ?
        g.amountCents*Math.max(0,missing[0].missingCreditCount) : state.proof.pending.groups ? 0 : g.cents;
      return {id:[...g.ids].join(','),cents:Math.min(g.cents,maximum),at:g.at};
    }).filter(g=>g.cents>0);
  }
  function incomingAfterReceipt(sources,receipt,account,now) {
    const select=selectIncoming(sources,receipt,account,now);
    if(!receipt || !Array.isArray(sources.savings) || !Array.isArray(sources.messages))return select;
    const entries=new Map(),conflicts=new Set(),found=[];
    for(const row of sources.savings){
      const id=[row[0],row[6]].find(value=>mailId.test(String(value||'')));
      if(!id)continue;
      const signature=JSON.stringify(Array.from({length:8},(_,i)=>row[i]??''));
      if(entries.has(id) && entries.get(id).signature!==signature)conflicts.add(id);
      else entries.set(id,{row,signature});
    }
    for(const [id,{row}] of entries){
      if(conflicts.has(id) || row[7])continue;
      const source=String(row[2]||'').split(' ')[0],target=String(row[3]||'').split(' ')[0];
      if(target!==account || !['R2','R4'].includes(source) || source===target || !Number.isFinite(row[4]))continue;
      const delta=Math.round(row[4]*100),cents=Math.abs(delta);
      if(!Number.isSafeInteger(cents) || !cents || (target==='R4'?delta<0:delta>0))continue;
      const debit=matchingRow(sources.messages,id),at=debit && instant(debit[1]);
      if(!debit || debit[3]!=='RACHUNEK' || debit[4]!=='DBIT' || debit[5]!==source || debit[6]!==cents || debit[7]!=='PLN' ||
          day(debit[2])!==day(row[1]) || !Number.isFinite(at) || at<=receipt.at || at>now || day(debit[2])<mainDay(receipt))continue;
      found.push({id,cents,at});
    }
    return found.concat(select);
  }
  function unresolvedIncoming(sources,receipt,account,now) {
    if(account!=='R2' || !receipt?.row || receipt.owner || !Array.isArray(sources.messages) || !Array.isArray(sources.balances))return [];
    const seen=new Set(),pending=[],select=selectState(sources.select,now);
    for(const [index,row] of sources.messages.entries()){
      const [id,received,date,kind,direction,recipient,cents,currency]=row;
      const at=instant(received),proof=sources.balances[index];
      // This is a positive, authenticated-but-unclassified receipt state. An absent ledger
      // alone never proves that a credit is still outstanding or identifies its source account.
      if(!mailId.test(id) || seen.has(id) || !matchingRow(sources.messages,id) ||
         kind!=='RACHUNEK' || direction!=='CRDT' || recipient!==account || currency!=='PLN' ||
         !Number.isSafeInteger(cents) || cents<=0 || !Number.isFinite(at) || at>now || at>receipt.at ||
         day(date)!==mainDay(receipt) || day(date)>dateKey.format(at) || row[9] ||
         row[11]!=='Przelew przychodzący' || row[13]!=='OCZEKUJE NA POTWIERDZENIE API' || row[14] || row[15] ||
         !Number.isSafeInteger(row[12]) || !proof || proof[0]!==row[12] || proof[1]!==row[13] || proof[2] || proof[3])continue;
      // Dedicated identity proofs can precede the raw notice status update.
      const savingsPair=(Array.isArray(sources.savings)?sources.savings:[]).some(r=>r[7]===id && day(r[1])===day(date) &&
        String(r[2]||'').split(' ')[0]==='R4' && String(r[3]||'').split(' ')[0]===account &&
        Number.isFinite(r[4]) && Math.round(r[4]*100)===-cents);
      const selectPair=select?.legs.some(r=>r[8]==='ERSTE_OWN_R2_R3_V1' && r[5]===id && r[2]===account &&
        r[3]==='CRDT' && r[4]===cents && day(r[1])===day(date));
      if(savingsPair || selectPair)continue;
      seen.add(id);pending.push({id,cents,at});
    }
    return pending;
  }
  // Match each ATM authorization to the time of the balance being reconciled.
  // A later BOOK confirmation must not make an older mail balance jump back up.
  // The confirmation timestamp is an observation, not an exact booking time:
  // same-day BOOKs are eligible only for an explicitly labelled, exact-match estimate.
  function atmAdjustments(sources,receipt,now) {
    const empty={holds:0,settledAfterReceipt:0};
    if(receipt.bank || receipt.owner || !Array.isArray(sources.messages) ||
      !Array.isArray(sources.cashAlerts) || !Array.isArray(sources.atmSettlements))return empty;
    const settlements=sources.atmSettlements.filter(r=>r[4]==='POTWIERDZONE W API' && r[6]);
    const seen=new Set(),refs=new Map();
    for(const row of settlements){
      const ref=booking(row[6]);
      if(!ref)continue;
      if(!refs.has(ref))refs.set(ref,new Set());
      refs.get(ref).add(row[5]);
    }
    let holds=0,settledAfterReceipt=0;
    for(const [id,date,cents,account] of sources.cashAlerts){
      if(account!=='R2' || !mailId.test(id))continue;
      const r=matchingRow(sources.messages,id);
      if(!r || r[3]!=='GOTÓWKA' || r[4] || r[5] || r[7]!=='PLN' ||
        r[13]!=='ŚLAD W REJESTRZE' || r[14]!=='Alerty bankomatowe TEST')continue;
      const at=instant(r[1]),age=now-at;
      if(!Number.isFinite(at) || age<0 || age>7*86400000)continue;
      if(day(date)!==day(r[2]) || !Number.isSafeInteger(cents) || cents<=0 || r[6]!==cents)return empty;
      if(seen.has(id))continue;
      seen.add(id);
      const matches=settlements.filter(s=>s[5]===id);
      if(!matches.length){holds+=cents;continue;}
      // Never reclassify a booked withdrawal as an open hold, even if its proof is incomplete.
      // Carry it across the older checkpoint only with one consistent, dated identity proof.
      const first=matches[0];
      if(!matches.every(s=>JSON.stringify(s.slice(4,12))===JSON.stringify(first.slice(4,12))))continue;
      const ref=booking(first[6]),bookedDay=ref.split('|')[1]?.slice(0,10),confirmedAt=instant(first[11]);
      if(!ref || refs.get(ref)?.size!==1 || day(first[7])!==day(date) || first[8]!==cents ||
        !first[10] || !Number.isFinite(confirmedAt) || confirmedAt<at || confirmedAt>now ||
        bookedDay>dateKey.format(confirmedAt))continue;
      const anchorDay=mainDay(receipt);
      if(bookedDay>anchorDay || (bookedDay===anchorDay && confirmedAt>receipt.at))settledAfterReceipt+=cents;
    }
    return {holds,settledAfterReceipt};
  }
  function apply(accounts,execution,bank,sources,now,receipt=mainReceipt(sources.messages,sources.balances,now),savingsReceipt=mainReceipt(sources.messages,sources.balances,now,null,null,'R4'),selectReceipt,multiReceipt) {
    const result=accounts.slice();
    const main=execution.filter(r=>r[0]==='konto wspólne');
    function replace(matches,row) {
      const at=result.findIndex(matches);
      if(at<0){result.push(row);return;}
      result[at]=row;
      for(let i=result.length-1;i>at;i--)if(matches(result[i]))result.splice(i,1);
    }
    const mainMatch=r=>!r.currency || r.currency==='PLN';
    const isMain=r=>mainMatch(r) && /^Konto główne(?:\s+·|$)/i.test(r.name);
    const isCard=r=>mainMatch(r) && /^Karta kredytowa(?:\s+[·–-]|$)/i.test(r.name);
    function applyAccount(matches,accountName,base,receipt,account){
      const old=result.find(matches);
      if(!receipt && base==null)return;
      const parts=[old?.name||accountName];
      let amount=base;
      if(receipt){
        const bankAmount=receipt.cents/100;
        const current=!receipt.later;
        if(current || base==null){
          amount=bankAmount;
          parts.push((receipt.bank?'Dostępne środki według Erste, ':receipt.owner?'Saldo potwierdzone przez Ciebie w Erste, ':'Saldo po operacji z alertu Erste, ')+dateTime.format(receipt.at));
          if(receipt.bank)parts.push('Saldo księgowe wynosi '+pln.format(receipt.bookedCents/100));
          const incoming=incomingAfterReceipt(sources,receipt,account,now);
          const incomingCents=incoming.reduce((sum,item)=>sum+item.cents,0);
          if(incomingCents>0 && base!=null && Math.round(base*100)===receipt.cents)
            parts.push('Po tym odczycie wysłano na to konto własny przelew '+pln.format(incomingCents/100)+'. Oczekiwanie na potwierdzenie wpływu');
          if(base!=null && Math.round(base*100)!==receipt.cents){
            // Explain only the exact, proven transit amount. Keep the older bank balance and time;
            // a debit on a different account is never evidence of this account's newer bank balance.
            const {holds,settledAfterReceipt}=account==='R2' ? atmAdjustments(sources,receipt,now) : {holds:0,settledAfterReceipt:0};
            const gap=receipt.cents-Math.round(base*100);
            const openMatch=holds>0 && gap===holds;
            const bridgedMatch=settledAfterReceipt>0 && gap===holds+settledAfterReceipt;
            if(!incomingCents && (openMatch || bridgedMatch)){
              amount=base;
              parts.push('Szacowane dostępne środki po wypłacie z bankomatu. Saldo z alertu '+pln.format(bankAmount)+
                ', blokady '+pln.format(holds/100)+
                (!openMatch && bridgedMatch?', wypłaty rozliczone według późniejszego dowodu '+pln.format(settledAfterReceipt/100):''));
            }else if(incomingCents>0 && Math.round(base*100)===receipt.cents+incomingCents){
              const notice=incoming.length===1 ? 'odebrano alert o własnym przelewie ' : 'odebrano alerty o przelewach własnych na łączną kwotę ';
              parts.push('Po tym odczycie '+notice+pln.format(incomingCents/100)+' na to konto. Oczekiwanie na potwierdzenie wpływu');
              parts.push('Saldo według budżetu po tym przelewie wynosi '+pln.format(base));
            }else{
              const unclassified=unresolvedIncoming(sources,receipt,account,now);
              if(unclassified.length){
                parts.push('Saldo w budżecie: '+pln.format(base)+'; różnica względem alertu: '+pln.format((receipt.cents-Math.round(base*100))/100)+' do uzgodnienia');
                for(const credit of unclassified)parts.push('Wpływ '+pln.format(credit.cents/100)+' potwierdzony alertem '+dateTime.format(credit.at)+' oczekuje na identyfikację');
              }else parts.push('Saldo w budżecie: '+pln.format(base)+' (różnica do uzgodnienia)');
            }
          }
        }else{
          parts.push('Saldo według budżetu po późniejszej operacji');
          parts.push((receipt.owner?'Ostatnie saldo potwierdzone przez Ciebie w Erste: ':'Ostatnie saldo z alertu Erste: ')+pln.format(bankAmount)+', '+dateTime.format(receipt.at));
        }
      }
      if(!receipt && !/według budżetu/i.test(parts.join(' · ')))parts.push('Saldo według budżetu · Brak potwierdzenia banku');
      replace(matches,{...old,name:parts.join(' · '),amount,bankAt:receipt?.at});
    }
    applyAccount(isMain,'Konto główne',main.length===1&&Number.isFinite(main[0][1])?main[0][1]:null,receipt,'R2');
    {
      const isSavings=r=>mainMatch(r) && /^Konto oszczędnościowe(?:\s+·|$)/i.test(r.name);
      const base=result.find(isSavings)?.amount;
      applyAccount(isSavings,'Konto oszczędnościowe',Number.isFinite(base)?base:null,savingsReceipt,'R4');
    }
    const select=selectState(sources.select,now),isSelect=r=>mainMatch(r) && /^Select(?:\s+·|$)/i.test(r.name);
    const selectBase=result.find(isSelect)?.amount;
    if(selectReceipt===undefined)selectReceipt=mainReceipt(sources.messages,sources.balances,now,select?.bank,null,'R3');
    applyAccount(isSelect,'Select',Number.isFinite(selectBase)?selectBase:null,selectReceipt,'R3');
    if(!selectReceipt){
      const row=result.find(isSelect);
      if(row){
        const details=['Select','Saldo według budżetu'];
        if(select?.proof.opening)details.push('Saldo otwarcia z budżetu na '+select.proof.opening.day+'. Oczekiwanie na bankowe potwierdzenie');
        const pending=selectIncoming(sources,null,'R3',now).reduce((sum,r)=>sum+r.cents,0);
        if(pending)details.push('Wysłano na to konto własny przelew '+pln.format(pending/100)+'. Oczekiwanie na potwierdzenie wpływu');
        replace(isSelect,{...row,name:details.join(' · ')});
      }
    }
    // Multi is a separate account. A direct R5 alert verifies the ledger;
    // neither its balance nor the sender-side R2 alert is a second posting.
    const isMulti=r=>mainMatch(r) && /^Erste Multi oszczędnościowe(?:\s+·|$)/i.test(r.name);
    const multi=result.find(isMulti);
    if(multi){
      if(multiReceipt===undefined)multiReceipt=mainReceipt(sources.messages,sources.balances,now,null,null,'R5');
      const details=['Erste Multi oszczędnościowe','Według budżetu'];
      const conflicted=sources.conflictAccounts?.has('R5') && (sources.conflictAccounts.get('R5') >= (multiReceipt?.at??-Infinity));
      if(conflicted)details.push('Sprzeczne dane alertu R5 — saldo do uzgodnienia');
      else if(multiReceipt){
        details.push('Saldo z alertu Erste: '+pln.format(multiReceipt.cents/100)+', '+dateTime.format(multiReceipt.at));
        if(multiReceipt.later)details.push('Oczekuje na potwierdzenie późniejszej operacji');
        else if(Number.isFinite(multi.amount)){
          const gap=Math.round(multi.amount*100)-multiReceipt.cents;
          details.push(gap===0?'Zgodne z alertem R5':'Różnica do uzgodnienia: '+pln.format(gap/100));
        }
      }else details.push('Oczekuje na bezpośredni alert R5');
      // A uniquely proven pair is only a display balance. The ledger amount
      // remains intact and its difference visible until reconciliation.
      const showPair=multiReceipt?.pairedSavingsReceipt && !multiReceipt.later && !conflicted;
      if(showPair){
        details[1]='Saldo z alertów Erste';
        if(Number.isFinite(multi.amount))details.push('Saldo w budżecie: '+pln.format(multi.amount));
      }
      replace(isMulti,{...multi,amount:showPair?multiReceipt.cents/100:multi.amount,name:details.join(' · '),bankAt:multiReceipt?.at,sourceConflict:!!conflicted});
    }
    const card=result.find(isCard);
    // Never use an independent bank snapshot to overwrite the account model.
    if(card||bank)replace(isCard,modelCardRow(card,bank,sources,now));
    return result;
  }
  return {canonicalNotices,checkpoint,ownerReceipt,mainReceipt,cardSourcesReady,selectState,cardComparison,cardMailLimit,apply};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=WalletEvidence;

