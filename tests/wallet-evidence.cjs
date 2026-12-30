const assert=require('node:assert/strict');
const W=require('../wallet-evidence.js');
// The former bank-first display is now used only as a diagnostic estimate.
// Exercise the underlying estimate in isolation, separately from the ledger-first UI.
const fs=require('node:fs'),vm=require('node:vm');
const diagnostic={module:{exports:{}}};
const sourceText=fs.readFileSync(require.resolve('../wallet-evidence.js'),'utf8');
assert(sourceText.includes('return {canonicalNotices,checkpoint,'));
vm.runInNewContext(sourceText.replace('return {canonicalNotices,checkpoint,','return {cardRow,canonicalNotices,checkpoint,'),diagnostic);
const estimate=diagnostic.module.exports.cardRow;
const start='2030-04-18T11:15:00Z',after='2030-04-18T11:16:00Z',now=Date.parse('2030-04-18T11:17:00Z');
const debit='aaaaaaaaaaaaaaaa',credit='bbbbbbbbbbbbbbbb',pay='cccccccccccccccc';
const labels=['R1_BANK_API_V1','Zaksięgowane PLN','Dostępne PLN','Limit karty PLN'];
const checkpoint=W.checkpoint([labels,[start,-475,400,1000]],now);
const day='2030-04-18';
const card=[debit,after,day,'KARTA','','',753,'PLN'];
const hold=[debit,'',day,753,'R1','DO PRZYPISANIA'];
const sources={messages:[card],controls:[hold],refunds:[],repayments:[],balances:[],trade:[],settlements:[]};
const render=(source,bank=checkpoint)=>estimate(bank,source,now);
assert.equal(W.checkpoint([labels,['2030-04-18T12:15:00Z',-475,400,1000]],now),null);
assert.equal(W.checkpoint([labels,[start,-475,null,1000]],now),null);
assert.equal(W.checkpoint([labels,[start,-1475,-400,1000]],now).available,-400);
assert.match(render(sources).name,/Potwierdzone dostępne: 400,00/);
assert.equal(render(sources).amount,392.47);
assert.doesNotMatch(render({...sources,trade:[['mail|'+debit,day,'R1','Trade Republic',0,'',debit,'','ANULOWANY']]}).name,/Blokady|Szacunek/);
assert.equal(render({...sources,messages:[card,card]}).amount,392.47);
assert.doesNotMatch(render({...sources,controls:[[...hold.slice(0,4),'R2',hold[5]]]}).name,/Blokady|Szacunek/);
assert.doesNotMatch(render({...sources,controls:[hold,[...hold.slice(0,3),800,...hold.slice(4)]]}).name,/Szacunek/);
assert.doesNotMatch(render({...sources,messages:[card,[credit,after,day,'KARTA','','',111,'PLN']]}).name,/Szacunek/);
assert.doesNotMatch(render({...sources,refunds:[[debit,day,'R1',753,'','', 'ANULOWANY']]}).name,/Blokady|Szacunek/);
assert.match(render({...sources,refunds:[[debit,day,'R1',753,'','', 'AUTORYZACJA']]}).name,/Alerty o zwrocie: \+7,53/);
assert.doesNotMatch(render({...sources,messages:[card,[credit,after,day,'RACHUNEK','CRDT','R1',725,'PLN']]}).name,/Szacunek/);
assert.match(render({...sources,messages:[card,[credit,after,day,'RACHUNEK','CRDT','R1',725,'PLN']]}).name,/Ruchy na rachunku karty po odczycie: \+7,25/);
const payment=[pay,after,day,'RACHUNEK','DBIT','R2',4332,'PLN'];
assert.match(render({...sources,messages:[card,payment],repayments:[[day,43.32,'Wysłana z R2','MAIL:'+pay,pay]]}).name,/oczekuje na potwierdzenie karty: 43,32/);
assert.doesNotMatch(render({...sources,messages:[card,payment],repayments:[[day,43.32,'Potwierdzona na karcie','MAIL:'+pay,pay]]}).name,/Spłata wysłana/);
assert.doesNotMatch(render(sources,{...checkpoint,at:Date.parse(after)}).name,/Blokady|Szacunek/);
const own={...sources,messages:[payment],balances:[[550]]};
const main=(s,n)=>W.apply([{name:'Konto główne',amount:1000}],[['konto wspólne',5.38]],null,s,n)[0];
assert.equal(main(own,now).amount,5.50);
assert.match(main(own,now).name,/Saldo w budżecie: 5,38/);
assert.equal(main(own,now+86400000).amount,5.50);
assert.equal(main({...own,messages:[payment,[credit,'2030-04-18T11:16:30Z',day,'RACHUNEK','CRDT','R2',500,'PLN']]},now).amount,5.38);
console.log('PASS: dated card snapshot, hold identities, refund signs, repayment stages and dated main-bank evidence');

const headers=['Potwierdzono (UTC)','Rachunek','Waluta','Dostępne środki','Źródło'];
const owner=W.ownerReceipt([headers,['2030-04-18T11:15:40Z','R1','PLN',800,'Odczyt właściciela w Erste']],'R1',now);
assert.equal(render(sources,owner).amount,792.47);
assert.equal(render(sources,{...owner,at:Date.parse(after)}).amount,800);

const posted=[...hold];posted[5]='ZAKSIĘGOWANA';posted[8]='fixture-bank-id';
assert.equal(render({...sources,controls:[posted]}).amount,392.47);
const alias=[...card];alias[0]=credit;
const aliasControl=[...posted];aliasControl[0]=credit;
assert.equal(render({...sources,messages:[card,alias],controls:[posted,aliasControl]}).amount,392.47);


const tomorrow=Date.parse('2030-04-19T08:00:00Z');
const renderLater=(inputs,anchor=checkpoint)=>estimate(anchor,inputs,tomorrow);
assert.equal(renderLater(sources).amount,392.47);
const morning=[credit,'2030-04-19T07:50:00Z','2030-04-19','KARTA','','',420,'PLN'];
const morningControl=[credit,'','2030-04-19',420,'R1','DO PRZYPISANIA'];
const both={...sources,messages:[card,morning],controls:[hold,morningControl]};
assert.equal(renderLater(both).amount,388.27);
assert.equal(renderLater(both).amount,388.27);
assert.equal(renderLater({...both,messages:[morning]}).amount,400);
const cancelled=[...hold];cancelled[5]='BLOKADA ZWOLNIONA';
assert.equal(renderLater({...both,controls:[cancelled,morningControl]}).amount,395.80);
const funding=['mail|'+debit,day,'R1','Trade Republic',0,'',debit,'','ANULOWANY',7.53];
assert.equal(renderLater({...both,trade:[funding]}).amount,395.80);
assert.equal(renderLater({...both,trade:[[...funding.slice(0,4),5.20,'',debit,'','AUTORYZACJA',7.53]]}).amount,390.60);
const previousAuth=[...card];previousAuth[1]='2030-04-18T11:10:00Z';
const lateAlias=[...card];lateAlias[0]='dddddddddddddddd';lateAlias[1]='2030-04-19T07:00:00Z';
const lateControl=[...posted];lateControl[0]=lateAlias[0];lateControl[8]='bank-n26|fixture-bank-id';
const earlierAndLater={...both,messages:[lateAlias,morning,previousAuth],controls:[lateControl,morningControl,posted]};
assert.equal(renderLater(earlierAndLater).amount,395.80);
assert.equal(renderLater({...earlierAndLater,messages:[previousAuth,morning,lateAlias]}).amount,395.80);
assert.equal(renderLater(both,{...checkpoint,at:tomorrow,available:388.27}).amount,388.27);
const earlierDay=[...payment];earlierDay[0]=debit;earlierDay[1]='2030-04-19T07:00:00Z';earlierDay[2]='2030-04-17';
assert.equal(main({...own,messages:[payment,earlierDay],balances:[[550],[88000]]},tomorrow).amount,5.50);
console.log('PASS: cross-midnight holds, released and partial charges, pre-checkpoint API aliases, authoritative main balance and delayed mail');

const pendingAlias=[...hold];pendingAlias[8]='abc-ref';
const releasedAlias=[...cancelled];releasedAlias[0]=lateAlias[0];releasedAlias[8]='bank-n26|abc-ref';
const linkedRelease={...both,messages:[card,lateAlias,morning],controls:[pendingAlias,releasedAlias,morningControl]};
assert.equal(renderLater(linkedRelease).amount,395.80);
assert.equal(renderLater({...linkedRelease,messages:[lateAlias,card,morning]}).amount,395.80);

const debitRef='source-account|2030-04-18/123/1',creditRef='card-account|2030-04-18/456/2';
const paymentDebit=[pay,'2030-04-18T11:15:30Z',day,'RACHUNEK','DBIT','R2',4332,'PLN'];
const receivedAt='2030-04-18T11:16:30Z';
const settled=[debitRef,day,43.32,'POSTED_TEST','R2 API + R1 API',receivedAt,creditRef];
const paymentHistory=[day,43.32,'Potwierdzona na karcie',debitRef,pay,day];
const paidSource={...sources,messages:[card,paymentDebit],repayments:[paymentHistory],settlements:[settled],balances:[[],[0,'POTWIERDZONE W API',debitRef]]};
assert.equal(render(paidSource).amount,435.79); // 400 - 7.53 + 43.32
assert.match(render(paidSource).name,/Spłaty potwierdzone po stronie karty: \+43,32/);
assert.equal(render({...paidSource,settlements:[settled,settled],repayments:[paymentHistory,paymentHistory]}).amount,435.79);
const incoming=[credit,receivedAt,day,'RACHUNEK','CRDT','R1',4332,'PLN'];
const recipientMail={...paidSource,messages:[...paidSource.messages,incoming],balances:[...paidSource.balances,[0,'POTWIERDZONE W API','bank-n26|'+creditRef]]};
assert.equal(render(recipientMail).amount,435.79);
assert.doesNotMatch(render(recipientMail).name,/Ruchy na rachunku karty/);
assert.doesNotMatch(render({...recipientMail,balances:paidSource.balances}).name,/Szacunek/);
const previousDebit=[...paymentDebit];previousDebit[1]='2030-04-18T11:10:00Z';
assert.equal(render({...paidSource,messages:[card,previousDebit]}).amount,400);
assert.match(render({...paidSource,messages:[card,previousDebit]}).name,/do sprawdzenia względem ostatniego limitu/);
const previousCredit=[...incoming];previousCredit[1]='2030-04-18T11:14:00Z';
assert.equal(render({...recipientMail,messages:[card,paymentDebit,previousCredit]}).amount,392.47);
const onlySender=[...settled];onlySender[4]='R2 API • spłata karty';onlySender[6]='';
assert.doesNotMatch(render({...paidSource,settlements:[onlySender]}).name,/Spłaty potwierdzone po stronie karty|Szacunek/);
const disputed=[...settled];disputed[2]=88;
assert.doesNotMatch(render({...paidSource,settlements:[disputed]}).name,/Szacunek/);
const other=[...settled];other[0]='source-account|2030-04-18/777/3';
assert.doesNotMatch(render({...paidSource,settlements:[settled,other]}).name,/Szacunek/);
const oldPosting=[...settled];oldPosting[5]='2030-04-18T11:10:00Z';
assert.equal(render({...paidSource,settlements:[oldPosting]}).amount,392.47);
assert.equal(render(recipientMail,{...checkpoint,at:Date.parse(receivedAt),available:435.79}).amount,435.79);
console.log('PASS: card repayment credited once on verified recipient evidence, before/after checkpoint timing, amount mismatch, duplicated and unrelated labels');

// A credit-only R2 receipt carries the R2 bank balance. R4 changes only on its own evidence.
const before=[{name:'Konto główne',amount:3},{name:'Konto oszczędnościowe',amount:120}];
const accountCredit=[credit,after,day,'RACHUNEK','CRDT','R2',750,'PLN'];
const accountDebit=[debit,after,day,'RACHUNEK','DBIT','R4',750,'PLN'];
const accountView=(messages,balances)=>W.apply(before,[],null,{...sources,messages,balances},now);
const oneSide=accountView([accountCredit],[[1050]]);
assert.equal(oneSide[0].amount,10.5);assert.match(oneSide[0].name,/Saldo po operacji z alertu Erste/);
assert.equal(oneSide[1].amount,120);
const bothSides=accountView([accountDebit,accountCredit,accountDebit],[[11250],[1050],[11250]]);
assert.deepEqual(bothSides.map(x=>x.amount),[10.5,112.5]);
assert.match(bothSides[1].name,/Saldo po operacji z alertu Erste/);

const complete=[...payment,'sender','account','title','test transfer',1050,'POTWIERDZONE W API','bank-reference',payment[0]];
const duplicate=W.canonicalNotices([complete,[...complete]]);
assert.equal(duplicate.rows.length,1);assert.equal(duplicate.accounts.size,0);
const changed=[...complete];changed[8]='another sender';
const dispute=W.canonicalNotices([complete,changed]);
assert.equal(dispute.rows.length,0);assert(dispute.conflicts.has(payment[0]));
assert(dispute.aliases.has('bank-n26|bank-reference'));assert(dispute.accounts.has('R2'));
const independent=[...complete];independent[0]='1234567890abcdef';
assert.equal(W.canonicalNotices([complete,independent]).rows.length,2);


/* R2 balance is reconciled as of the selected mail checkpoint, not today's
   open-hold total. A later API confirmation must not resurrect spent cash. */
{
  const time=Date.parse('2030-04-20T20:00:00Z');
  const ids=['1111111111111111','2222222222222222','3333333333333333','4444444444444444'];
  const auth=(id,cents)=>[id,'2030-04-19T10:00:00Z','2030-04-19','GOTÓWKA','','',cents,'PLN','','','','',null,'ŚLAD W REJESTRZE','Alerty bankomatowe TEST'];
  const bankMail=(at,cents)=>[ids[3],at,'2030-04-20','RACHUNEK','DBIT','R2',100,'PLN','','','','',cents,'POTWIERDZONE W API','fixture'];
  const mail=bankMail('2030-04-20T12:00:00Z',82500);
  const notices=[auth(ids[0],15000),auth(ids[1],30000),auth(ids[2],35000),mail];
  const proof=['settlement','','','','POTWIERDZONE W API',ids[0],'r2-fixture|2030-04-20/123/1','2030-04-19',15000,'fixture-card','verified','2030-04-20T18:00:00Z'];
  const s={messages:notices,balances:notices.map(r=>r.slice(12)),cashAlerts:notices.slice(0,3).map(r=>[r[0],r[2],r[6],'R2']),atmSettlements:[proof]};
  const row=(input,base=25,receipt)=>W.apply([{name:'Konto główne',amount:base}],[['konto wspólne',base]],null,input,time,receipt)[0];
  const variant=(index,value)=>{const copy=[...proof];copy[index]=value;return {...s,atmSettlements:[copy]};};
  assert.equal(row({...s,atmSettlements:[]}).amount,25);
  assert.equal(row(s).amount,25);
  assert.match(row(s).name,/Szacowane.*rozliczone według późniejszego dowodu/);
  assert.equal(row({...s,atmSettlements:[proof,[...proof]]}).amount,25);
  assert.equal(row({...s,cashAlerts:[...s.cashAlerts,s.cashAlerts[0]]}).amount,25);
  assert.equal(row(variant(11,'2030-04-20T11:00:00Z')).amount,825);
  assert.equal(row(variant(6,'r2-fixture|2030-04-19/123/1')).amount,825);
  assert.equal(row(variant(8,16000)).amount,825);
  assert.equal(row(variant(10,'')).amount,825);
  assert.equal(row(variant(11,'2030-04-21T00:00:00Z')).amount,825);
  assert.equal(row(variant(11,'')).amount,825);
  assert.equal(row(s,26).amount,825);
  const newer=bankMail('2030-04-20T19:00:00Z',67500);
  const updated=[...notices.slice(0,3),newer];
  assert.equal(row({...s,messages:updated,balances:updated.map(r=>r.slice(12))}).amount,25);
  assert.equal(row(s,25,{at:Date.parse('2030-04-20T19:30:00Z'),owner:true,cents:2700}).amount,27);
  console.log('PASS: R2 ATM confirmation time, exact reconciliation, duplicate protection and newer bank receipts');
}

// Current UI must retain the accounting model regardless of the diagnostic estimate.
const ledgerCard=model=>W.apply([{name:'Karta kredytowa',amount:model}],[],checkpoint,sources,now).find(r=>r.name.startsWith('Karta'));
assert.equal(ledgerCard(350).amount,350);
assert.match(ledgerCard(350).name,/Według alertów i rejestrów/);
assert.match(ledgerCard(350).name,/Różnica do uzgodnienia/);
assert.equal(ledgerCard(null).amount,null);
assert.equal(W.cardComparison(400,checkpoint,{...sources,messages:[],controls:[]},now).status,'ok');
assert.equal(W.cardComparison(350,checkpoint,{...sources,messages:[],controls:[]},now).status,'difference');
assert.equal(W.cardComparison(350,checkpoint,sources,now).status,'unverified');
console.log('PASS: ledger-first card model, bank control, and unresolved activity');
