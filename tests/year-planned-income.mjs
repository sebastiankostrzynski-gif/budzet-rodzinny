import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const src=fs.readFileSync('budget-year-plan.js','utf8')+'\nexport {archiveHistorySpec,archiveHistoryLabels,archivedHistoryKey};';
const m=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const reserve='Rezerwa ogólna',bucket='Rezerwa na drobne wydatki',display='Pozostałe wydatki',displayBucket='Drobne wydatki i usługi';
const ewa='Pensja i świadczenie · Ewa',seb='Pensja i świadczenie · Sebastian',benefit='800+ na dwoje dzieci';
const months=Array.from({length:12},(_,i)=>'2027-'+String(i+1).padStart(2,'0'));
const repeat=n=>Array(12).fill(n),zeros=repeat(0),limit=210;
const p=(a,b,values,src='')=>[a,b,...values,values.reduce((x,y)=>x+y,0),src];
const plan=[['Rodzaj / kategoria','Pozycja',...months],
 p('Kategoria',reserve,repeat(limit)),p(reserve,bucket,repeat(limit)),
 p('Wpływ',seb,repeat(3000)),p('Wpływ',ewa,repeat(1000)),p('Wpływ',benefit,repeat(1600)),
 p('Podsumowanie','Wpływy',repeat(5600),'Plan 2027!9'),
 p('Podsumowanie','Wydatki',repeat(limit),'Plan 2027!21'),
 p('Podsumowanie','Rezerwa',zeros,'Plan 2027!23'),
 p('Podsumowanie','Pozostało',repeat(5600-limit),'Plan 2027!27'),
 ...['Nadpłata hipoteczna · dobrowolna','Inwestycje i oszczędności dzieci','Rozliczenie PIT za 2026 r.','IKZE rodziców · razem','Oszczędności ogólne'].map(name=>p('Pozostałe przepływy',name,zeros))];
const header=['ID wiersza','ID operacji','ID źródła','Data operacji ISO','Miesiąc','Typ','Kategoria','Podkategoria','Z rachunku','Na rachunek','Grosze','Stan','Kontrola','Kwota zdarzenia gr','Dane operacji JSON'];
function fixture(amounts=[],salary=null){
 const row=(id,type,cat,sub,cents,description)=>[id,'op-'+id,'MANUAL|'+id,'2027-01-02','2027-01',type,cat,sub,type==='WYDATEK'?'Gotówka wspólna':'',type==='WPŁYW'?'R2':'',cents,'ZAKSIĘGOWANO','OK',Math.abs(cents),JSON.stringify({currency:'PLN',description})];
 const j=[header,row('expense','WYDATEK',reserve,bucket,1849,'[Przesyłki i poczta] paczka'),...amounts.map((n,i)=>row('b'+i,'WPŁYW','Wpływ',benefit,n*100,'Świadczenie'))];
 if(salary!==null)j.push(row('ewa','WPŁYW','Wpływ',ewa,salary*100,'Wynagrodzenie'));
 const totals=[amounts.reduce((x,y)=>x+y,0)+(salary??0),...Array(11).fill('')];
 const expenses=[18.49,...Array(11).fill('')];
 const ex=Array.from({length:130},()=>[]);
 ex[0]=['WYKONANIE 2027'];ex[2]=['Rodzaj','Pozycja',...months];ex[3]=['','',...zeros];
 ex[4]=p('WPŁYW','Łącznie wpływy',totals);ex[5]=p('WYDATEK','Wydatki z rezerwą',expenses);
 ex[10]=p('WYDATEK',reserve,expenses);ex[40]=p('WYDATEK',bucket,expenses);
 return {j,ex};
}
const dashboard=(f,month=1,now='2027-01')=>m.yearDashboard(plan,f.ex,f.j,month,now,3000,null);
for(const [amounts,actual,expectedPlan,basis] of [[[],0,1600,'plan'],[[800],800,800,'partial'],[[800,800],1600,0,'actual'],[[1600],1600,0,'actual'],[[1800],1800,0,'actual']]){
 const d=dashboard(fixture(amounts));
 assert.equal(d.native.known,true);
 const i=d.native.incomes.find(i=>i.name===benefit);
 assert.deepEqual([i.actual,i.provisional,i.basis,i.usable],[actual,expectedPlan,basis,actual+expectedPlan]);
 assert.equal(d.dochody,3000+actual);
 assert.equal(d.native.provisional,1000+expectedPlan);
 assert.equal(d.native.available,3981.51+actual+expectedPlan);
 assert.equal(d.native.outlook,3790+actual+expectedPlan);
 const c=d.categories[0];
 assert.equal(c.name,display);assert.equal(c.budget,210);assert.equal(c.execution,18.49);assert.equal(c.remaining,191.51);
 assert.equal(c.subcategories[0].name,displayBucket);
 assert.equal(c.subcategories[0].detailGroups[0].execution,18.49);
 assert.equal(c.subcategories[0].entries[0].category,reserve);
}
const paid=dashboard(fixture([800,800],900));assert.equal(paid.native.provisional,0);assert.equal(paid.native.available,5481.51);assert.equal(paid.native.outlook,5290);
const closed=dashboard(fixture([800]),1,'2027-02');assert.equal(closed.native.provisional,0);assert.equal(closed.native.available,3781.51);assert.equal(closed.native.outlook,3781.51);
const future=dashboard(fixture(),2,'2027-01');assert.equal(future.native.provisional,0);assert.equal(future.native.incomes.find(i=>i.name===benefit).usable,1600);assert.equal(future.native.outlook,5390);
const broken=fixture();broken.ex[3][2]=1;const unknown=dashboard(broken);assert.equal(unknown.native.known,false);assert.equal(unknown.native.available,null);assert.equal(unknown.native.provisional,0);
const f=fixture(),ar=Array.from({length:55},()=>[]);ar[0]=['WYKONANIE'];ar[10]=['RAZEM WPŁYWY:',0,...zeros];ar[25]=['RAZEM WYDATKI STAŁE:',0,...zeros];
const ranges=m.archiveHistorySpec.map((s,i)=>{
 const rows=Array.from({length:s.end},()=>Array(13).fill(''));
 rows[2]=['date',...Array.from({length:12},(_,n)=>Math.round((Date.UTC(2026,n,1)-Date.UTC(1899,11,30))/864e5))];rows[s.total-1][0]='RAZEM:';
 for(const [k,v] of Object.entries(m.archiveHistoryLabels)){const [tab,r]=k.split(':').map(Number);if(tab===i){rows[r-1][0]=v;for(let n=1;n<=12;n++)rows[r-1][n]=0;}}
 const total=i===10?100:0;for(let n=1;n<=12;n++){rows[s.total-1][n]=total;ar[13+i][n+1]=total;}
 return {range:"'"+s.tab+"'!A1:M"+s.end,values:rows};
});
const archive=m.buildArchiveExpenseHistory(ranges,ar),now=new Date('2027-01-02T10:00:00Z');
const hist=m.yearCategory(plan,f.ex,f.j,1,display,3000,null,null,null,now,archive);
assert.equal(hist.history.previous.months[11].value,100);
assert.equal(hist.subcategories[0].history.previous.months[11].value,100);
assert.equal(hist.history.months[0].value,18.49);
assert.equal(m.yearCategory(plan,f.ex,f.j,1,reserve,3000,null,null,null,now,archive).category,display);
const html=fs.readFileSync('index.html','utf8');
const ctx=vm.createContext({formatPLN:n=>n.toFixed(2),escapeHtml:String});
vm.runInContext(html.slice(html.indexOf('    function nativeIncomeLine_('),html.indexOf('    function decemberClose_(')),ctx);
assert.match(ctx.nativeIncomeLine_(dashboard(fixture([800])).native.incomes.find(i=>i.name===benefit)),/Faktycznie 800.00 · jeszcze planowane 800.00/);
assert.match(html,/Plan 800\+/);assert.match(html,/'Pozostałe wydatki':'Inne wydatki'/);
console.log('PASS: expected 800+ prior to receipts, partial/full/above-plan receipts, salary, closed/future/unknown months, conservation of expense totals, renamed category and 2026–2027 history.');
