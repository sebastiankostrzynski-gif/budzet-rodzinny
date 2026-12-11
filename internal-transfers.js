'use strict';
const BudgetTransfers=(()=>{
  const mailId=/^[0-9a-f]{16}$/;
  const bankId=/^[^|\s]+\|(\d{4}-\d{2}-\d{2})\/\d+\/\d+$/;
  const captions={R1:'karta kredytowa',R2:'konto główne',R3:'Select',R4:'konto oszczędnościowe'};
  const display=account=>captions[account]||account;
  function day(value){
    if(Number.isInteger(value)&&value>0&&value<100000)return new Date((value-25569)*86400000).toISOString().slice(0,10);
    return typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value)?value:'';
  }
  function bank(id){const raw=String(id||'').replace(/^(?:bank-n26|api)\|/,'');return bankId.test(raw)?raw:'';}
  function mail(id){const raw=String(id||'').replace(/^(?:MAIL:|mail\||alerty24-queue\||external-mail\|)/,'');return mailId.test(raw)?raw:'';}
  function aliases(values){
    const ids=new Set();
    for(const value of values){
      const b=bank(value),m=mail(value);
      if(b){ids.add('bank-n26|'+b);ids.add(b);}
      if(m){ids.add('external-mail|'+m);ids.add('alerty24-queue|'+m);}
    }
    return ids;
  }
  function compile({technical=[],notices=[],savings=[],repayments=[],history=[],trade=[],confirmations=[],knownAccounts=[],ownAccounts=[],cashAlerts=[],movements=[]}){
    const bankAccounts=new Set(['R1','R2','R4']);
    const legs=[],byId=new Map(),conflicts=new Set();
    function add(account,direction,date,cents,from,to,keys,phase='settled'){
      if(!date||!['DBIT','CRDT'].includes(direction)||!Number.isSafeInteger(cents)||cents<=0)return;
      const ids=aliases(keys);if(!ids.size)return;
      const existing=[...new Set([...ids].map(id=>byId.get(id)).filter(Boolean))];
      const label=phase==='cancelled'?'Anulowane zasilenie':phase==='authorized'?'Autoryzacja zasilenia':'Transfer własny';
      const caption=label+' · '+display(from)+' → '+display(to);
      if(existing.some(x=>x.account!==account||x.direction!==direction||x.date!==date||x.cents!==cents||x.caption!==caption) || existing.length>1){
        for(const id of ids)conflicts.add(id);
        return;
      }
      const leg=existing[0]||{account,direction,date,cents,from,to,phase,label,caption,ids:new Set()};
      if(!existing.length)legs.push(leg);
      for(const id of ids){leg.ids.add(id);byId.set(id,leg);}
    }
    // The same identity cannot authenticate two different counterparts.
    const linked=new Map(),ambiguous=new Set();
    function link(first,second){
      if(!first||!second)return;
      const previous=linked.get(first);
      if(previous && previous!==second){ambiguous.add(first);ambiguous.add(second);ambiguous.add(previous);}
      else linked.set(first,second);
    }
    for(const [m,b] of [
      ...notices.filter(n=>n[13]==='POTWIERDZONE W API').map(n=>[mail(n[0]),bank(n[14])]),
      ...confirmations.filter(Boolean).map(c=>[mail(c.gmailMessageId),bank(c.key)])
    ]){link(m,b);link(b,m);}
    for(const r of technical){
      if(!r||r.source!=='API'||r.currency!=='PLN'||r.createsExpense!==false||r.createsIncome!==false||
        !bank(r.key)||r.feeCents||r.commissionCents)continue;
      let from,to;
      if(r.transactionKind==='OWN_ACCOUNT_TRANSFER'&&bankAccounts.has(r.account)&&knownAccounts.includes(r.manualAccount)&&r.manualAccount!==r.account){
        from=r.direction==='DBIT'?r.account:r.manualAccount;to=r.direction==='DBIT'?r.manualAccount:r.account;
      }else if(r.transactionKind==='CARD_REPAYMENT' && ((r.account==='R1'&&r.direction==='CRDT')||(r.account==='R2'&&r.direction==='DBIT'))){
        from='R2';to='R1';
      }else continue;
      add(r.account,r.direction,day(r.date)||day(r.bookingDate),r.amountCents,from,to,[r.key]);
      const contra=bank(r.confirmedCounterleg?.key);
      if(r.transactionKind==='CARD_REPAYMENT'&&contra&&r.confirmedCounterleg.amountCents===r.amountCents){
        const other=r.account==='R2'?'R1':'R2';
        add(other,other==='R1'?'CRDT':'DBIT',contra.match(bankId)[1],r.amountCents,from,to,[contra]);
      }
    }
    // The signed publisher authenticates each Select leg against the complete owned IBAN.
    // Never infer its other side, or a mail/API alias, from the amount alone.
    for(const r of ownAccounts){
      if(r?.proof!=='ERSTE_OWN_R2_R3_V1' || r.transactionKind!=='OWN_ACCOUNT_TRANSFER' ||
        r.createsExpense!==false || r.createsIncome!==false || r.currency!=='PLN' || r.feeCents || r.commissionCents ||
        !['R2','R3'].includes(r.account) || !['R2','R3'].includes(r.manualAccount) || r.account===r.manualAccount ||
        !['DBIT','CRDT'].includes(r.direction) || !day(r.date) || !Number.isSafeInteger(r.amountCents) || r.amountCents<=0)continue;
      const sourceMail=mail(r.sourceGmailMessageId),originals=notices.filter(n=>n[0]===sourceMail);
      const original=originals.length===1 && originals[0][3]==='RACHUNEK' && originals[0][4]===r.direction &&
        originals[0][5]===r.account && originals[0][6]===r.amountCents && originals[0][7]==='PLN' &&
        day(originals[0][2])===r.date ? originals[0] : null;
      let keys;
      if(r.source==='API' && bank(r.key)===r.key){
        keys=[r.key];
        if(original && !ambiguous.has(sourceMail))keys.push(sourceMail);
      }else if(r.source==='MAIL' && sourceMail && original && r.key==='external-mail|'+sourceMail){
        if(r.direction==='DBIT' && original[9])keys=[sourceMail];
        else if(r.direction==='CRDT' && mail(r.sourceDebitMailId)){
          const senders=ownAccounts.filter(s=>s.proof===r.proof && s.direction==='DBIT' && s.account===r.manualAccount &&
            s.manualAccount===r.account && s.amountCents===r.amountCents && s.currency==='PLN' && s.sourceGmailMessageId===r.sourceDebitMailId &&
            s.transactionKind==='OWN_ACCOUNT_TRANSFER' && s.createsExpense===false && s.createsIncome===false &&
            !s.feeCents && !s.commissionCents && day(s.date) &&
            ((s.source==='MAIL' && s.key==='external-mail|'+r.sourceDebitMailId) || (s.source==='API' && bank(s.key)===s.key)));
          const senderBankKeys=new Set(senders.filter(s=>s.source==='API').map(s=>s.key));
          const claims=new Set(ownAccounts.filter(s=>s.source==='MAIL' && s.direction==='CRDT' &&
            s.proof===r.proof && s.sourceDebitMailId===r.sourceDebitMailId).map(s=>s.sourceGmailMessageId));
          const mails=notices.filter(n=>n[0]===r.sourceDebitMailId);
          const sender=senders.length && senderBankKeys.size<=1 && claims.size===1 && mails.length===1 ? mails[0] : null;
          const shortSender=String(sender?.[16]||''),shortRecipient=String(original[16]||'');
          const samePerson=sender?.[8] && sender[8]===original[8] ||
            shortSender.length>2 && shortRecipient.length>2 &&
            ['I|F|','F|I|'].includes(shortSender.slice(0,2)+shortRecipient.slice(0,2)) && shortSender.slice(2)===shortRecipient.slice(2);
          if(sender?.[9] && sender[3]==='RACHUNEK' && sender[5]===r.manualAccount && sender[4]==='DBIT' &&
            sender[6]===r.amountCents && sender[7]==='PLN' && samePerson &&
            senders.every(s=>day(sender[2])===s.date) && !ambiguous.has(sourceMail) && !ambiguous.has(r.sourceDebitMailId) &&
            sender[10] && sender[10]===original[10] && Number.isFinite(Date.parse(sender[1])) &&
            Math.abs(Date.parse(sender[1])-Date.parse(original[1]))<=120000)keys=[sourceMail];
          else continue;
        }else continue;
      }
      else continue;
      const from=r.direction==='DBIT'?r.account:r.manualAccount,to=r.direction==='DBIT'?r.manualAccount:r.account;
      add(r.account,r.direction,r.date,r.amountCents,from,to,keys);
    }
    for(const [key,date,amount,status,,,credit] of repayments){
      if(status!=='POSTED_TEST'||!bank(key)||!Number.isFinite(amount))continue;
      const cents=Math.round(amount*100);
      add('R2','DBIT',day(date),cents,'R2','R1',[key]);
      if(bank(credit))add('R1','CRDT',bank(credit).match(bankId)[1],cents,'R2','R1',[credit]);
    }
    for(const [date,amount,status,key,id] of history){
      if(!['Wysłana z R2','Potwierdzona na karcie'].includes(status)||!Number.isFinite(amount)||!(bank(key)||mail(key)))continue;
      add('R2','DBIT',day(date),Math.round(amount*100),'R2','R1',[key,id]);
    }
    for(const row of savings){
      const [key,date,source,destination,amount,status,proof,otherMail]=row;
      const from=String(source).split(' ')[0],to=String(destination).split(' ')[0];
      if(!['API_R2_R4','API_R4_R2','EMAIL_R2_R4','EMAIL_R4_R2','EMAIL_POTWIERDZONE_PRZEZ_UZYTKOWNIKA'].includes(status)||
        !Number.isFinite(amount)||!((from==='R2'&&to==='R4'&&amount>0)||(from==='R4'&&to==='R2'&&amount<0))||
        !aliases([key]).size||savings.filter(other=>other[0]===key).length!==1)continue;
      const cents=Math.round(Math.abs(amount)*100),dateKey=day(date),ids=aliases([key,proof]);
      const validSide=(account,direction)=>(account===from&&direction==='DBIT')||(account===to&&direction==='CRDT');
      const originals=notices.filter(n=>mail(key)&&n[0]===mail(key)&&n[3]==='RACHUNEK'&&n[7]==='PLN'&&
        n[6]===cents&&day(n[2])===dateKey);
      const origin=originals.length===1?originals[0]:null;
      const pointer='Oszczednosci transfery DEV · '+key;
      const hasOther=mail(otherMail)&&otherMail!==mail(key)&&savings.filter(r=>r[7]===otherMail).length===1;
      const peers=hasOther?notices.filter(n=>n[0]===otherMail):[];
      const peer=peers.length===1?peers[0]:null;
      const paired=origin&&peer&&peer[3]==='RACHUNEK'&&peer[7]==='PLN'&&peer[6]===cents&&
        validSide(peer[5],peer[4])&&peer[4]!==origin[4]&&(!origin[5]||validSide(origin[5],origin[4]))&&
        !ambiguous.has(mail(origin[0]))&&!ambiguous.has(mail(peer[0]));
      // From the actual transaction date through the next business day (weekends included).
      const next=new Date(dateKey+'T12:00:00Z');
      if(!Number.isFinite(next.getTime()))continue;
      do{next.setUTCDate(next.getUTCDate()+1);}while([0,6].includes(next.getUTCDay()));
      const nextDay=next.toISOString().slice(0,10);
      const api=technical.filter(t=>t&&bank(t.key)&&ids.has(bank(t.key))&&t.source==='API'&&t.currency==='PLN'&&
        !t.feeCents&&!t.commissionCents&&t.amountCents===cents&&validSide(t.account,t.direction)&&
        [day(t.date),day(t.bookingDate)].some(d=>d===dateKey||(paired&&d>=dateKey&&d<=nextDay)));
      const dates=new Set([dateKey,...api.flatMap(t=>[day(t.date),day(t.bookingDate)])]);
      const messages=notices.filter(n=>{
        if(n[3]!=='RACHUNEK'||n[7]!=='PLN'||n[6]!==cents||!validSide(n[5],n[4])||
          !mail(n[0])||ambiguous.has(mail(n[0]))||ambiguous.has(bank(n[14]))||
          notices.filter(other=>other[0]===n[0]).length!==1)return false;
        const second=hasOther&&n[0]===otherMail&&(!origin||origin[4]!==n[4]);
        const linked=ids.has('external-mail|'+n[0])||ids.has(bank(n[14]))||
          (n[13]==='ŚLAD W REJESTRZE'&&n[14]===pointer);
        if(!second&&!linked)return false;
        if(dates.has(day(n[2])))return true;
        // Weekend payments can be recorded on different dates on the two accounts.
        // A directly recorded counterpart ID and simultaneous bank notices establish the link.
        const received=Date.parse(n[1]),originTime=Date.parse(origin?.[1]);
        return second&&Number.isFinite(received)&&Number.isFinite(originTime)&&Math.abs(received-originTime)<=60000;
      });
      for(const account of [from,to]){
        const direction=account===from?'DBIT':'CRDT',mails=messages.filter(n=>n[5]===account),banks=api.filter(t=>t.account===account);
        if(mails.length>1||banks.length>1||(!mails.length&&!banks.length))continue;
        const t=banks[0];
        const anchored=paired&&!origin[5]&&t&&origin[4]===direction&&peer[5]!==account&&
          bank(proof)===bank(t.key) ? origin : null;
        const n=mails[0]||anchored;
        const nBank=n?.[13]==='POTWIERDZONE W API'?bank(n[14]):'';
        if(nBank&&t&&nBank!==bank(t.key))continue;
        const when=n?day(n[2]):day(t.date);
        add(account,direction,when,cents,from,to,[n?.[0],nBank,t?.key]);
      }
    }
    for(const e of trade){
      const from=e.cents>0?e.account:'Trade Republic',to=e.cents>0?'Trade Republic':e.account;
      add(e.account,e.cents>0?'DBIT':'CRDT',e.date,Math.abs(e.cents),from,to,[...e.aliases],e.phase);
    }
    for(const n of notices){
      if(ambiguous.has(mail(n[0]))||ambiguous.has(bank(n[14]))||n[3]!=='RACHUNEK'||n[7]!=='PLN'||n[13]!=='POTWIERDZONE W API'||!mail(n[0])||!bank(n[14]))continue;
      const leg=byId.get(bank(n[14]))||byId.get('external-mail|'+n[0]);
      if(leg&&leg.account===n[5]&&leg.direction===n[4]&&leg.date===day(n[2])&&leg.cents===n[6])
        add(leg.account,leg.direction,leg.date,leg.cents,leg.from,leg.to,[n[0],n[14]],leg.phase);
    }
    for(const c of confirmations){
      if(!c || ambiguous.has(mail(c.gmailMessageId))||ambiguous.has(bank(c.key)))continue;
      const leg=byId.get(bank(c.key));
      if(leg&&mail(c.gmailMessageId)&&c.amountCents===leg.cents&&day(c.bookingDate)===leg.date)
        for(const id of aliases([c.gmailMessageId])){if(byId.has(id)&&byId.get(id)!==leg)conflicts.add(id);else{leg.ids.add(id);byId.set(id,leg);}}
    }
    // A withdrawal moves money into the wallet. Only the verified alert register
    // and its original notice establish that fact. A later booking is an alias.
    const cashIds=new Set(cashAlerts.map(a=>a[0]).filter(id=>mailId.test(id)));
    const settlements=technical.filter(t=>t?.transactionKind==='ATM_SETTLEMENT' && t.relatedCashEmailId);
    for(const id of cashIds){
      const originals=notices.filter(n=>n[0]===id), n=originals[0];
      if(!n || ambiguous.has(id) || originals.some(row=>JSON.stringify(row)!==JSON.stringify(n)))continue;
      const date=day(n[2]),cents=n[6],debit=n[4]==='DBIT' && n[5]==='R2';
      if(!date || !Number.isSafeInteger(cents) || cents<=0 || n[7]!=='PLN' || (n[15] && n[15]!==id) ||
         !(n[3]==='RACHUNEK' && debit || n[3]==='GOTÓWKA' && (debit || (!n[4] && !n[5]))) ||
         !['ŚLAD W REJESTRZE','POTWIERDZONE W API','OCZEKUJE NA POTWIERDZENIE API'].includes(n[13]) ||
         cashAlerts.some(a=>a[0]===id && (day(a[1])!==date || a[2]!==cents || a[3]!=='R2')))continue;
      const receipts=settlements.filter(t=>t.relatedCashEmailId===id);
      const moves=movements.filter(m=>m[0]===id);
      const proofs=confirmations.filter(c=>c && mail(c.gmailMessageId)===id);
      if(receipts.some(t=>t.source!=='API' || t.account!=='R2' || t.direction!=='DBIT' || t.currency!=='PLN' ||
          t.amountCents!==cents || t.createsExpense!==false || t.createsIncome || t.feeCents || t.commissionCents) ||
         moves.some(m=>day(m[1])!==date || m[2]!=='DBIT' || m[3]!==cents) ||
         proofs.some(c=>c.amountCents!==cents))continue;
      const keys=new Set([...receipts.map(t=>t.key),...moves.filter(m=>m[4]).map(m=>m[4]),...proofs.map(c=>c.key),
        ...(n[13]==='POTWIERDZONE W API'?[n[14]]:[])].map(bank));
      if(keys.size>1 || keys.has(''))continue;
      const [key]=keys;
      const ids=[id,key];
      if(key){
        const booked=key.match(bankId)[1],owner=linked.get(key);
        if(booked<date || ambiguous.has(key) ||
           receipts.concat(proofs).some(t=>t.bookingDate && day(t.bookingDate)!==booked) ||
           movements.some(m=>bank(m[4])===key && m[0]!==id) ||
           technical.some(t=>bank(t?.key)===key && !receipts.includes(t)))continue;
        // The settlement notification has its own mail ID. Only the signed
        // ATM_SETTLEMENT links that booking to an earlier authorization.
        if(owner && owner!==id){
          const noticesForBooking=notices.filter(r=>r[0]===owner);
          const s=noticesForBooking[0];
          if(!receipts.length || cashIds.has(owner) || noticesForBooking.length!==1 ||
             s[3]!=='GOTÓWKA' || (s[4] && s[4]!=='DBIT') || (s[5] && s[5]!=='R2') ||
             s[6]!==cents || s[7]!=='PLN' || day(s[2])!==booked ||
             s[13]!=='POTWIERDZONE W API' || bank(s[14])!==key)continue;
          ids.push(owner);
        }
      }
      add('R2','DBIT',date,cents,'R2','Gotówka wspólna',ids);
      const movement=byId.get('external-mail|'+id);
      if(movement && movement.to==='Gotówka wspólna'){
        const blik=/^Wypłata BLIK\b/i.test(n[11]||'') || receipts.some(t=>/wypłaty BLIK\b/i.test(t.reason||''));
        const at=typeof n[1]==='string' && /T.*Z$/.test(n[1]) ? Date.parse(n[1]) : NaN;
        const time=Number.isFinite(at) ? new Intl.DateTimeFormat('pl-PL',{timeZone:'Europe/Warsaw',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(at) : '';
        movement.description=(blik?'Wypłata BLIK z bankomatu':'Wypłata z bankomatu')+(time?' · alert '+time:'');
      }
    }
    return legs.filter(leg=>![...leg.ids].some(id=>conflicts.has(id)||ambiguous.has(bank(id)||mail(id))));
  }
  function project(data,legs,includeHistory=true){
    const months=new Set([...(data.existingRows||[]).map(x=>x.month),...(data.bridge?.unavailableBudgetMonths||[])]);
    for(const leg of legs){
      const income=leg.direction==='CRDT',rows=income?data.income?.rows:data.rows;
      if(!rows)continue;
      const matches=rows.filter(r=>leg.ids.has(r.key));
      if(!matches.length&&(!includeHistory||!months.has(leg.date.slice(0,7))))continue;
      const dates=new Set([leg.date,...[...leg.ids].map(bank).filter(Boolean).map(id=>id.match(bankId)[1])]);
      const cash=leg.to==='Gotówka wspólna';
      if(matches.some(r=>(r.accountLabel||r.account)!==leg.account||!dates.has(r.date)||r.amountCents!==leg.cents||
        (r.currency||'PLN')!=='PLN'||r.decision||r.incomeLedgerReceipt||r.entrustedBank||r.fx||r.cardCredit||r.ikzeMail||r.settledRedemption||r.incomeLinkPending||
        r.targetNeedsReview||(r.bridgeBlocked&&!['TRADE_REPUBLIC_TRANSFER','SETTLED_INTERNAL_TRANSFER'].includes(r.bridgeBlocked)&&
          !(cash&&r.bridgeBlocked==='SETTLED_CASH_WITHDRAWAL'))||
        (r.postedEvidence&&r.postedEvidence.status!=='SETTLED_INTERNAL_TRANSFER'&&
          !(cash&&r.postedEvidence.status==='SETTLED_CASH_WITHDRAWAL'))))continue;
      const preferred=[...leg.ids].find(id=>id.startsWith('bank-n26|'))||
        [...leg.ids].find(id=>id.startsWith(leg.account==='R1'?'alerty24-queue|':'external-mail|'));
      const key=matches[0]?.key||preferred;
      const row={...matches[0],key,date:leg.date,amountCents:leg.cents,currency:'PLN',internalTransfer:leg.caption,internalTransferLabel:leg.label};
      if(income){row.account=leg.account;row.merchant=row.merchant||display(leg.account);}
      else Object.assign(row,{accountLabel:leg.account,description:row.description||display(leg.account),sourceLabel:leg.account==='R1'?'Karta':'Bank',
        bridgeArchived:false,bridgeBlocked:'SETTLED_INTERNAL_TRANSFER',postedEvidence:{status:'SETTLED_INTERNAL_TRANSFER',caption:leg.caption,amountCents:leg.cents}});
      if(cash)row.description=leg.description||'Wypłata z bankomatu';
      const next=rows.filter(r=>!leg.ids.has(r.key)).concat(row);
      if(income)data.income.rows=next;else data.rows=next;
    }
  }
  return {compile,project};
})();
