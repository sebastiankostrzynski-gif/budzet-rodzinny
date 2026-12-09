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
            if(!seen.has(id))posted.push({amount:(direction==='DBIT'?-1:1)*cents,ref:confirmedBooking(sources.balances?.[index])});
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
    const credited=[...cardCredits.values()].map(p=>p.cents);
    const otherPosted=posted.filter(p=>cardCredits.get(p.ref)?.cents!==p.amount && observedCredits.get(p.ref)!==p.amount).map(p=>p.amount);
    if(otherPosted.length || observedCredits.size)uncertain=true;
    const net=credited.reduce((total,c)=>total+c,0)-holds.reduce((total,h)=>total+h.cents,0);
    const estimate=!uncertain && (holds.length || credited.length) ? (Math.round(bank.available*100)+net)/100:null;
    return {holds,credits,sent,credited,unresolvedCredits:[...observedCredits.values()],posted:otherPosted,uncertain,estimate};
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
  function mainDay(receipt) { return receipt.owner?dateKey.format(receipt.at):day(receipt.row[2]); }
  function mainReceipt(messages,balances,now,owner,previous,account='R2') {
    if(!Array.isArray(messages)||!Array.isArray(balances)){
      return owner && (!previous || owner.at>previous.at) ? owner : previous||null;
    }
    const found=messages.map((row,index)=>({row,cents:balances[index]?.[0],at:instant(row[1])}))
      .filter(({row,cents,at})=>row[3]==='RACHUNEK' && row[5]===account && row[7]==='PLN' &&
        ['CRDT','DBIT'].includes(row[4]) && mailId.test(row[0]) && Number.isSafeInteger(cents) && at<=now);
    if(owner)found.push(owner);
    if(previous)found.push(previous);
    if(!found.length)return null;
    // A late-delivered notification can describe an older balance. Compare banking dates first.
    const eligible=found.filter(f=>/^\d{4}-\d{2}-\d{2}$/.test(mainDay(f)) && mainDay(f)<=dateKey.format(f.at));
    if(!eligible.length)return null;
    const latest=eligible.reduce((a,b)=>mainDay(a)===mainDay(b) ? (a.at>=b.at?a:b) : (mainDay(a)>mainDay(b)?a:b));
    if(found.some(f=>f.at===latest.at && f.cents!==latest.cents))return null;
    const later=(previous?.at===latest.at && previous.later) || messages.some(r=>r[3]==='RACHUNEK' && r[5]===account && r[7]==='PLN' &&
      mailId.test(r[0]) && instant(r[1])>latest.at && instant(r[1])<=now && day(r[2])>=mainDay(latest));
    return {...latest,later};
  }
  function incomingAfterReceipt(sources,receipt,account,now) {
    if(!receipt || !Array.isArray(sources.savings) || !Array.isArray(sources.messages))return [];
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
    return found;
  }
  function apply(accounts,execution,bank,sources,now,receipt=mainReceipt(sources.messages,sources.balances,now),savingsReceipt=mainReceipt(sources.messages,sources.balances,now,null,null,'R4')) {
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
          parts.push((receipt.owner?'Saldo potwierdzone przez Ciebie w Erste, ':'Saldo po operacji z alertu Erste, ')+dateTime.format(receipt.at));
          const incoming=incomingAfterReceipt(sources,receipt,account,now);
          const incomingCents=incoming.reduce((sum,item)=>sum+item.cents,0);
          if(base!=null && Math.round(base*100)!==receipt.cents){
            // Explain only the exact, proven transit amount. Keep the older bank balance and time;
            // a debit on a different account is never evidence of this account's newer bank balance.
            if(incomingCents>0 && Math.round(base*100)===receipt.cents+incomingCents){
              const notice=incoming.length===1 ? 'odebrano alert o własnym przelewie ' : 'odebrano alerty o przelewach własnych na łączną kwotę ';
              parts.push('Po tym odczycie '+notice+pln.format(incomingCents/100)+' na to konto. Oczekiwanie na potwierdzenie wpływu');
              parts.push('Saldo według budżetu po tym przelewie wynosi '+pln.format(base));
            }else{
              parts.push('Saldo w budżecie: '+pln.format(base)+' (różnica do uzgodnienia)');
            }
          }
        }else{
          parts.push('Saldo według budżetu po późniejszej operacji');
          parts.push((receipt.owner?'Ostatnie saldo potwierdzone przez Ciebie w Erste: ':'Ostatnie saldo z alertu Erste: ')+pln.format(bankAmount)+', '+dateTime.format(receipt.at));
        }
      }
      replace(matches,{...old,name:parts.join(' · '),amount});
    }
    applyAccount(isMain,'Konto główne',main.length===1&&Number.isFinite(main[0][1])?main[0][1]:null,receipt,'R2');
    if(savingsReceipt){
      const isSavings=r=>mainMatch(r) && /^Konto oszczędnościowe(?:\s+·|$)/i.test(r.name);
      const base=result.find(isSavings)?.amount;
      applyAccount(isSavings,'Konto oszczędnościowe',Number.isFinite(base)?base:null,savingsReceipt,'R4');
    }
    if(bank)replace(isCard,cardRow(bank,sources,now));
    else{
      const card=result.find(isCard);
      if(card && !/według budżetu/i.test(card.name))replace(isCard,{...card,name:'Karta kredytowa · dostępne według budżetu'});
    }
    return result;
  }
  return {canonicalNotices,checkpoint,ownerReceipt,mainReceipt,cardSourcesReady,apply};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=WalletEvidence;
