import assert from 'node:assert/strict';
import fs from 'node:fs';
const source=fs.readFileSync('budget-year-plan.js','utf8')+'\nexport {archiveHistorySpec,archiveHistoryLabels,archivedHistoryKey};';
const m=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const kids='Dzieci i edukacja',bucket='Szkoła, opieka, basen i zajęcia Olka',lunch='Obiady w szkole – Julka',school='Szkoła i przedszkole',food='Żywność i chemia',fb='Żywność, jedzenie na mieście i chemia';
const months=Array.from({length:12},(_,i)=>'2027-'+String(i+1).padStart(2,'0')),repeat=n=>Array(12).fill(n),zeros=repeat(0);
const p=(a,b,values,src='')=>[a,b,...values,0,src];
const kidsLimit=repeat(3000),foodLimit=repeat(4650),totalLimit=repeat(7650);
const plan=[['Rodzaj / kategoria','Pozycja',...months],
 p('Kategoria',kids,kidsLimit),p(kids,bucket,kidsLimit),p('Kategoria',food,foodLimit),p(food,fb,foodLimit),
 p('Wpływ','Pensja i świadczenie · Sebastian',repeat(9000)),p('Wpływ','Pensja i świadczenie · Ewa',repeat(1000)),
 p('Podsumowanie','Wpływy',repeat(10000),'Plan 2027!9'),p('Podsumowanie','Wydatki',totalLimit,'Plan 2027!21'),p('Podsumowanie','Rezerwa',zeros,'Plan 2027!23'),p('Podsumowanie','Pozostało',repeat(2350),'Plan 2027!27'),
 ...['Nadpłata hipoteczna · dobrowolna','Inwestycje i oszczędności dzieci','Rozliczenie PIT za 2026 r.','IKZE rodziców · razem','Oszczędności ogólne'].map(name=>p('Pozostałe przepływy',name,zeros))];
const pick=m.yearDetailChoices(plan).find(([cat,detail])=>cat===kids&&detail===lunch);
assert.deepEqual(pick,[kids,lunch,bucket]);assert(!m.yearDetailChoices(plan).some(x=>x[0]===food&&x[1]===lunch));
const b=m.yearDetailBooking(pick,'Opłata za stołówkę');assert.deepEqual(b,{category:kids,sub:bucket,description:'['+lunch+'] Opłata za stołówkę'});
const j=[['ID wiersza','ID operacji','ID źródła','Data operacji ISO','Miesiąc','Typ','Kategoria','Podkategoria','Z rachunku','Na rachunek','Grosze','Stan','Kontrola','Kwota zdarzenia gr','Dane operacji JSON']];
const row=(id,date,amount,cat,buck,description)=>[id,'op-'+id,'MANUAL|'+id,date,date.slice(0,7),'WYDATEK',cat,buck,'Gotówka wspólna','',amount,'ZAKSIĘGOWANO','OK',Math.abs(amount),JSON.stringify({currency:'PLN',description})];
j.push(row('lunch','2027-01-03',14000,kids,bucket,b.description),row('refund','2027-01-04',-2000,kids,bucket,'['+lunch+'] Zwrot'),row('school','2027-01-05',5000,kids,bucket,'['+school+'] Składka'),row('unclassified','2027-01-06',1500,kids,bucket,'Bez jednoznacznego opisu'),row('food','2027-01-06',3000,food,fb,'[Posiłki w pracy i szkole] Zakup'),row('feb','2027-02-01',16000,kids,bucket,'['+lunch+'] Luty'));
const vals=(a,b)=>[a,b,...repeat(0).slice(2)],ex=Array.from({length:130},()=>[]);
ex[0]=['WYKONANIE 2027'];ex[2]=['Rodzaj','Pozycja',...months];ex[3]=['','',...zeros];
ex[4]=p('WPŁYW','Łącznie wpływy',zeros);ex[5]=p('WYDATEK','Wydatki z rezerwą',vals(215,160));
ex[10]=p('WYDATEK',kids,vals(185,160));ex[11]=p('WYDATEK',food,vals(30,0));ex[40]=p('WYDATEK',bucket,vals(185,160));ex[41]=p('WYDATEK',fb,vals(30,0));
const ar=Array.from({length:55},()=>[]);ar[0]=['WYKONANIE'];ar[10]=['RAZEM WPŁYWY:',0,...zeros];ar[25]=['RAZEM WYDATKI STAŁE:',0,...repeat(500)];
const ranges=m.archiveHistorySpec.map((s,i)=>{
 const rows=Array.from({length:s.end},()=>Array(13).fill(''));
 rows[2]=['date',...Array.from({length:12},(_,n)=>Math.round((Date.UTC(2026,n,1)-Date.UTC(1899,11,30))/864e5))];rows[s.total-1][0]='RAZEM:';
 for(const [k,v] of Object.entries(m.archiveHistoryLabels)){const [tab,r]=k.split(':').map(Number);if(tab===i){rows[r-1][0]=v;for(let n=1;n<=12;n++)rows[r-1][n]=0;}}
 const total=i===5?500:0;for(let n=1;n<=12;n++){rows[s.total-1][n]=total;ar[13+i][n+1]=total;}
 return {range:"'"+s.tab+"'!A1:M"+s.end,values:rows};
});
for(let n=1;n<=12;n++){ranges[5].values[5][n]=100+n;ranges[5].values[4][n]=50;}
const oldPlan=structuredClone(ar);oldPlan[0]=['BUDŻET 2026'];
const mapped=m.buildArchiveExpenseHistory(ranges,ar),key=(d)=>m.archivedHistoryKey(kids,bucket,d);
assert.equal(mapped.get(key(lunch)).months[11].value,112);
assert.equal(mapped.get(key(school)).months[11].value,50,'school summary must exclude school lunch');
const now=new Date('2027-02-03T10:00:00Z'),dashboard=m.yearDashboard(plan,ex,j,1,'2027-02',3000,null);
assert.equal(dashboard.native.known,true);assert.equal(dashboard.wydatki,215);
assert.deepEqual(dashboard.categories.map(c=>[c.name,c.budget,c.execution]),[[kids,3000,185],[food,4650,30]]);
const d=m.yearCategory(plan,ex,j,2,kids,3000,null,oldPlan,ar,now,mapped),groups=d.subcategories[0].detailGroups;
assert.equal(groups.find(x=>x.name===lunch).history.previous.months[11].value,112);
assert.deepEqual(groups.find(x=>x.name===lunch).history.months.map(x=>x.value),[120,160]);
assert.deepEqual(groups.find(x=>x.name===school).history.months.map(x=>x.value),[50,0]);
const archived=m.archiveCategory(oldPlan,ar,12,'Dzieci',mapped);
assert.equal(archived.execution,500);assert.deepEqual(archived.subcategories.map(x=>[x.name,x.execution]),[[lunch,112],['Pozostałe wydatki na dzieci',388]]);
assert.equal(archived.subcategories[0].history.months.length,12);
const unknown=m.archiveCategory(oldPlan,ar,12,'Dzieci',null);assert(unknown.subcategories.every(x=>x.execution===null));
const damaged=structuredClone(ranges);damaged[5].values[5][0]='wrong';const incomplete=m.buildArchiveExpenseHistory(damaged,ar);
assert.equal(m.archiveCategory(oldPlan,ar,12,'Dzieci',incomplete).subcategories[0].execution,null);
assert.equal(incomplete.get(key(school)).months[11].value,50);
const html=fs.readFileSync('index.html','utf8');assert.match(html,/year===2026&&\['Ubrania i prezenty','Dzieci'\]\.includes\(categoryName\)/);
console.log('PASS school-lunch dropdown, validated posting, refunds and month-specific histories 2026/27, archive reads and no double counting or data mutation.');
