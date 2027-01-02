import assert from 'node:assert/strict';
import fs from 'node:fs';
const m=await import('data:text/javascript;base64,'+fs.readFileSync('budget-year-plan.js').toString('base64'));
const food='Żywność i chemia',bucket='Żywność, jedzenie na mieście i chemia',reserve='Rezerwa ogólna',rb='Rezerwa na drobne wydatki';
const months=Array.from({length:12},(_,i)=>'2027-'+String(i+1).padStart(2,'0')),repeat=n=>Array(12).fill(n),zeros=repeat(0);
const p=(a,b,values,src='')=>[a,b,...values,0,src];
const plan=[['Rodzaj / kategoria','Pozycja',...months],
 p('Kategoria',food,repeat(4650)),p(food,bucket,repeat(4650)),p('Kategoria',reserve,repeat(210)),p(reserve,rb,repeat(210)),
 p('Wpływ','Pensja i świadczenie · Sebastian',repeat(6000)),p('Wpływ','Pensja i świadczenie · Ewa',repeat(1000)),p('Wpływ','800+ na dwoje dzieci',repeat(1600)),
 p('Podsumowanie','Wpływy',repeat(8600),'Plan 2027!9'),p('Podsumowanie','Wydatki',repeat(4860),'Plan 2027!21'),p('Podsumowanie','Rezerwa',zeros,'Plan 2027!23'),p('Podsumowanie','Pozostało',repeat(3740),'Plan 2027!27'),
 ...['Nadpłata hipoteczna · dobrowolna','Inwestycje i oszczędności dzieci','Rozliczenie PIT za 2026 r.','IKZE rodziców · razem','Oszczędności ogólne'].map(name=>p('Pozostałe przepływy',name,zeros))];
const jh=['ID wiersza','ID operacji','ID źródła','Data operacji ISO','Miesiąc','Typ','Kategoria','Podkategoria','Z rachunku','Na rachunek','Grosze','Stan','Kontrola','Kwota zdarzenia gr','Dane operacji JSON'];
const dh=['ID Gmail','Data ISO','Rachunek','Grosze','Typ','Kategoria','Podkategoria','Zatwierdź TAK','Stan','Wynik','Dane operacji JSON'];
const ah=Array(19).fill('');ah[0]='ID Gmail';ah[17]='Data księgowania z maila';
const id='aaaaaaaaaaaaaaaa',prior='bbbbbbbbbbbbbbbb',splitId='cccccccccccccccc',refundId='dddddddddddddddd',manual='manual_'+'e'.repeat(32);
const event=(id,cents,direction='DBIT')=>{const row=Array(19).fill('');Object.assign(row,{0:id,1:'2027-01-02T09:00:00Z',3:'KARTA',4:direction,5:'R1',6:cents,7:'PLN',11:'Test alertu',17:'2027-01-02',18:'AUTORYZACJA'});return row;};
const alerts=[ah,event(id,2870),event(splitId,2000),event(refundId,400,'CRDT')];
const jr=(id,type,category,sub,cents,desc,i=0)=>['MAIL|'+id+'|'+i,'MAIL|'+id,'MAIL|'+id,'2027-01-02','2027-01',type,category,sub,'R1','',cents,'ZAKSIĘGOWANO','OK',Math.abs(cents),JSON.stringify({currency:'PLN',description:desc})];
const journal=[jh,jr(prior,'WYDATEK',food,bucket,6990,'[Jedzenie na mieście] Test')];
const req=(id,cents,category,sub,description,opts={})=>[id,'2027-01-02',opts.account||'R1',cents,opts.type||'WYDATEK',category,sub,'TAK',opts.status||'',opts.result||'',JSON.stringify({currency:'PLN',nativeCents:cents,description,...(opts.parts?{parts:opts.parts}:{})})];
const bakery=req(id,2870,food,bucket,'[Zakupy spożywcze] Piekarnia testowa');
const split=req(splitId,2000,food,bucket,'', {parts:[{category:food,sub:bucket,cents:1500,description:'[Zakupy spożywcze] Test'},{category:reserve,sub:rb,cents:500,description:'[Przesyłki i poczta] Test'}]});
const refund=req(refundId,400,food,bucket,'[Zakupy spożywcze] Zwrot',{type:'ZWROT'});
const manualReq=req(manual,500,food,bucket,'[Zakupy spożywcze] Zakup gotówką',{account:'Gotówka wspólna'});
function ex(foodValue=69.90,reserveValue=0){
 const e=Array.from({length:130},()=>[]),vals=n=>[n,...Array(11).fill('')];
 e[0]=['WYKONANIE 2027'];e[2]=['Rodzaj','Pozycja',...months];e[3]=['','',...zeros];
 e[4]=p('WPŁYW','Łącznie wpływy',vals(0));e[5]=p('WYDATEK','Wydatki z rezerwą',vals(Math.round((foodValue+reserveValue)*100)/100));
 e[10]=p('WYDATEK',food,vals(foodValue));e[11]=p('WYDATEK',reserve,vals(reserveValue));
 e[40]=p('WYDATEK',bucket,vals(foodValue));e[41]=p('WYDATEK',rb,vals(reserveValue));return e;
}
const draw=(decisions=[],j=journal,e=ex(),today='2027-01')=>m.yearDashboard(plan,e,j,1,today,6000,alerts,[dh,...decisions]);
const base=draw(),preview=draw([bakery]);
assert.equal(preview.native.pendingExpenseCount,1);assert.equal(preview.native.pendingExpense,28.7);
assert.equal(preview.native.actualExpense,69.9);assert.equal(preview.wydatki,98.6);assert.equal(preview.native.available,base.native.available-28.7);assert.equal(preview.native.outlook,base.native.outlook);
const category=preview.categories.find(c=>c.name===food);
assert.deepEqual([category.execution,category.confirmedExecution,category.remaining,category.pendingExpenseCount],[98.6,69.9,4551.4,1]);
assert.equal(category.subcategories[0].detailGroups.find(g=>g.name==='Zakupy spożywcze').entries[0].pending,true);
assert.equal(category.subcategories[0].detailGroups.find(g=>g.name==='Zakupy spożywcze').execution,28.7);
const details=m.yearCategory(plan,ex(),journal,1,food,6000,alerts,null,null,new Date('2027-01-02T10:00:00Z'),null,[dh,bakery]);
assert.equal(details.execution,98.6);assert.equal(details.history.months[0].value,69.9);assert.equal(details.subcategories[0].detailGroups.find(g=>g.name==='Zakupy spożywcze').history.months[0].value,0);
const posted=draw([bakery],[...journal,jr(id,'WYDATEK',food,bucket,2870,'[Zakupy spożywcze] Piekarnia testowa')],ex(98.6));
assert.equal(posted.native.pendingExpenseCount,0);assert.equal(posted.wydatki,preview.wydatki);assert.equal(posted.native.available,preview.native.available);assert.equal(posted.native.actualExpense,98.6);
const failed=structuredClone(bakery);failed[8]='BŁĄD';failed[9]='Odrzucono test';
assert.equal(draw([failed]).wydatki,base.wydatki);assert.equal(draw([bakery,bakery]).wydatki,base.wydatki);
const conflict=structuredClone(bakery);conflict[3]=100000;assert.equal(draw([conflict]).wydatki,base.wydatki);
const accepted=structuredClone(bakery);accepted[8]='ZAKSIĘGOWANO';accepted[9]='Zapis potwierdzony 7';assert.equal(draw([accepted]).wydatki,98.6);
const multiple=draw([bakery,split,refund,manualReq]);assert.equal(multiple.native.pendingExpenseCount,4);assert.equal(multiple.native.pendingExpense,49.70);assert.equal(multiple.wydatki,119.60);
assert.equal(multiple.categories.find(c=>c.name==='Pozostałe wydatki').execution,5);
const partial=draw([split],[...journal,jr(splitId,'WYDATEK',food,bucket,1500,'[Zakupy spożywcze]',0)],ex(84.9));assert.equal(partial.native.pendingExpenseCount,0);assert.equal(partial.wydatki,84.9);
const damaged=ex();damaged[3][2]=1;assert.equal(draw([bakery],journal,damaged).native.pendingExpenseCount,0);assert.equal(draw([bakery],journal,damaged).wydatki,null);
assert.equal(draw([bakery],journal,ex(),'2026-12').native.pendingExpenseCount,0);
assert.equal(draw([bakery],journal,ex(),'2027-02').native.pendingExpense,28.7);
assert.deepEqual(journal,[jh,jr(prior,'WYDATEK',food,bucket,6990,'[Jedzenie na mieście] Test')]);
console.log('PASS immediate validated preview, exact replacement on posting, split, refund, manual expense, failures, duplicate/conflict, partial journal, closed/future and confirmed-only history.');
