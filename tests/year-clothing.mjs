import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const src=fs.readFileSync('budget-year-plan.js','utf8')+'\nexport {archiveHistorySpec,archiveHistoryLabels,archivedHistoryKey,clothesUnassigned};';
const m=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const combined='Zdrowie, uroda i odzież',clothes='Odzież i obuwie',health='Zdrowie i uroda',people=['Sebastian','Ewa','Julka','Olek'];
const months=Array.from({length:12},(_,i)=>'2027-'+String(i+1).padStart(2,'0'));
const shared=[...Array(11).fill(2750),2950],zeros=Array(12).fill(0);
const p=(a,b,values,src='')=>[a,b,...values,values.reduce((x,y)=>x+y,0),src];
const plan=[['Rodzaj / kategoria','Pozycja',...months],
  p('Kategoria',combined,shared),p(combined,combined,shared),
  p('Wpływ','Pensja i świadczenie · Sebastian',Array(12).fill(3000)),p('Wpływ','Pensja i świadczenie · Ewa',Array(12).fill(1000)),
  p('Podsumowanie','Wpływy',Array(12).fill(4000),'Plan 2027!9'),p('Podsumowanie','Wydatki',shared,'Plan 2027!21'),
  p('Podsumowanie','Rezerwa',zeros,'Plan 2027!23'),p('Podsumowanie','Pozostało',shared.map(n=>4000-n),'Plan 2027!27'),
  ...['Nadpłata hipoteczna · dobrowolna','Inwestycje i oszczędności dzieci','Rozliczenie PIT za 2026 r.','IKZE rodziców · razem','Oszczędności ogólne'].map(name=>p('Pozostałe przepływy',name,zeros))];
const l=m.healthClothesLimits(plan);
assert.equal(l.reduce((s,n)=>s+n.clothes,0),22500);assert.equal(l.reduce((s,n)=>s+n.health,0),10700);
assert.ok(l.every((n,i)=>n.clothes+n.health===shared[i]));
const j=[['ID wiersza','ID operacji','ID źródła','Data operacji ISO','Miesiąc','Typ','Kategoria','Podkategoria','Z rachunku','Na rachunek','Grosze','Stan','Kontrola','Kwota zdarzenia gr','Dane operacji JSON']];
function row(id,date,cents,description,correctionOf){
  return [id,'op-'+id,correctionOf?'CORRECTION|'+id:'MANUAL|'+id,date,date.slice(0,7),'WYDATEK',combined,combined,'Gotówka wspólna','',cents,'ZAKSIĘGOWANO','OK',Math.abs(cents),JSON.stringify({currency:'PLN',description,...(correctionOf?{correctionOf}:{})})];
}
j.push(row('s','2027-01-03',10000,'[Odzież i obuwie · Sebastian] buty'),
 row('e','2027-01-03',20000,'[Odzież i obuwie · Ewa] kurtka'),
 row('j','2027-01-05',30000,'[Odzież i obuwie · Julka] płaszcz'),
 row('o','2027-01-06',40000,'[Odzież i obuwie · Olek] spodnie'),
 row('refund','2027-01-07',-5000,'[Odzież i obuwie · Ewa] zwrot'),
 row('old','2027-01-08',1000,'[Odzież i obuwie] stary zakup'),
 row('unclear','2027-01-08',2000,'stara pozycja bez tagu'),
 row('health','2027-01-09',3000,'[Apteka] leki'),
 row('r','2027-01-10',-10000,'[Odzież i obuwie · Sebastian] buty','s'),
 row('replacement','2027-01-10',10000,'[Odzież i obuwie · Olek] buty','s'),
 row('feb','2027-02-01',12000,'[Odzież i obuwie · Julka] buty'));
const totals=months.map(month=>j.slice(1).filter(r=>r[4]===month).reduce((a,r)=>a+r[10],0)/100);
const ex=Array.from({length:130},()=>[]);
ex[0]=['WYKONANIE 2027'];ex[2]=['Rodzaj','Pozycja',...months];ex[3]=['','',...zeros];
ex[4]=p('WPŁYW','Łącznie wpływy',zeros);ex[5]=p('WYDATEK','Wydatki z rezerwą',totals);ex[10]=p('WYDATEK',combined,totals);ex[40]=p('WYDATEK',combined,totals);
const now=new Date('2027-02-03T10:00:00Z'),d=m.yearDashboard(plan,ex,j,1,'2027-02',1000,null);
assert.equal(d.native.known,true);assert.equal(d.wydatki,totals[0]);
assert.deepEqual(d.categories.map(x=>[x.name,x.execution]),[[health,30],[clothes,960],['Zdrowie / odzież – do doprecyzowania',20]]);
const c=d.categories.find(x=>x.name===clothes);assert.deepEqual(c.subcategories.map(x=>[x.name,x.execution]),[['Sebastian',0],['Ewa',150],['Julka',300],['Olek',500],[m.clothesUnassigned,10]]);
const ar=Array.from({length:55},()=>[]);ar[0]=['WYKONANIE'];ar[10]=['RAZEM WPŁYWY:',0,...zeros];ar[25]=['RAZEM WYDATKI STAŁE:',0,...zeros];
const ranges=m.archiveHistorySpec.map((s,i)=>{
 const rows=Array.from({length:s.end},()=>Array(13).fill(''));
 rows[2]=['date',...Array.from({length:12},(_,n)=>Math.round((Date.UTC(2026,n,1)-Date.UTC(1899,11,30))/864e5))];rows[s.total-1][0]='RAZEM:';
 for(const [k,v] of Object.entries(m.archiveHistoryLabels)){const [tab,r]=k.split(':').map(Number);if(tab===i){rows[r-1][0]=v;for(let n=1;n<=12;n++)rows[r-1][n]=0;}}
 const total=i===8?800:0;for(let n=1;n<=12;n++){rows[s.total-1][n]=total;ar[13+i][n+1]=total;}
 return {range:"'"+s.tab+"'!A1:M"+s.end,values:rows};
});
for(let n=1;n<=12;n++){
 const rr=ranges[8].values;rr[173][n]=100;rr[131][n]=200;rr[4][n]=300;rr[83][n]=150;
 rr[3][n]=n===12?700:750;rr[198][n]=800-rr[3][n];ar[25][n+1]=800;
}
const oldPlan=structuredClone(ar);oldPlan[0]=['BUDŻET 2026'];
const mapped=m.buildArchiveExpenseHistory(ranges,ar);
const history=m.yearCategory(plan,ex,j,2,clothes,1000,null,oldPlan,ar,now,mapped);
assert.equal(history.history.previous.months[11].value,700);
assert.deepEqual(history.subcategories.map(x=>x.history.previous.months[11].value),[100,200,300,150,-50]);
assert.deepEqual(history.subcategories.map(x=>x.history.months.map(m=>m.value)),[[0,0],[150,0],[300,120],[500,0],[10,0]]);
assert.ok(history.subcategories.every(x=>x.history.previous.months.length===12&&x.history.months.length===2));
const archived=m.archiveCategory(oldPlan,ar,12,'Ubrania i prezenty',mapped);
assert.equal(archived.subcategories[0].execution,700);assert.equal(archived.subcategories[1].execution,100);
assert.deepEqual(archived.subcategories[0].detailGroups.map(x=>x.execution),[100,200,300,150,-50]);
assert.equal(archived.subcategories[0].detailGroups[2].history.months.length,12);
const damaged=structuredClone(ranges);damaged[8].values[131][0]='wrong';const incomplete=m.buildArchiveExpenseHistory(damaged,ar);
assert.equal(incomplete.get(m.archivedHistoryKey(clothes,'Ewa')).months[0].value,null);
assert.equal(incomplete.get(m.archivedHistoryKey(clothes,m.clothesUnassigned)).months[0].value,null);
assert.equal(incomplete.get(m.archivedHistoryKey(clothes,'Julka')).months[0].value,300);
// Render the real chart markup and verify independent scopes, selected months
// and exact values for each individual on both the rollover and archive paths.
const html=fs.readFileSync('index.html','utf8');
const chart=html.slice(html.indexOf('    function renderHistoryHtml(data) {'),html.indexOf('    function revealSelectedHistory_'));
const context=vm.createContext({selectedYear:2027,selectedMonth:2,categoryStyle:{},categoryStyleAlias_:{},window:{},escapeHtml:String,formatPLN:n=>n.toFixed(2),formatHistoryValue:String});
vm.runInContext(chart,context);
const scopes=new Set();
for(const [i,person] of history.subcategories.entries()){
 const out=context.renderHistoryHtml({category:clothes,historyLabel:person.name,historyKey:String(i),history:person.history});
 assert.match(out,/2026–2027/);assert.equal((out.match(/data-key="/g)||[]).length,14);
 assert.match(out,/history-current[^>]*data-key="2027-2"/s);
 scopes.add(out.match(/data-history-scope="([^"]+)"/)[1]);
}
assert.equal(scopes.size,5);
context.selectedYear=2026;context.selectedMonth=12;
for(const person of archived.subcategories[0].detailGroups){
 const out=context.renderHistoryHtml({category:'Ubrania i prezenty',historyLabel:person.name,historyKey:person.name,history:person.history});
 assert.equal((out.match(/data-key="/g)||[]).length,12);assert.match(out,/history-current[^>]*data-key="2026-12"/s);
}
console.log('PASS: approved annual/monthly limits, split/refund/correction and legacy balance, 12-month individual archives, current-month and prior-month individual histories, intact historic gift total, missing source protection.');
