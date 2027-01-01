import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {foodDailyBudget,priorCategoryHistory,yearCategory,archiveCategory} from '../budget-year-plan.js';

const day=new Date('2027-01-01T11:00:00Z');
const food='Żywność i chemia',sub='Żywność, jedzenie na mieście i chemia';
assert.deepEqual(foodDailyBudget(2027,1,69.9,day),{
  dailyLimit:150,dayOfMonth:1,daysInMonth:31,monthNumber:1,year:2027,monthExecution:69.9,
  cumulativeAllowance:150,availableToday:80.1,monthlyAllowance:4650,status:'warning'
});
assert.equal(foodDailyBudget(2027,1,69.9,new Date('2027-01-01T23:00:00Z')).availableToday,230.1,'Warsaw midnight');
assert.equal(foodDailyBudget(2027,1,200,day).status,'over');
assert.equal(foodDailyBudget(2027,1,0,day).status,'ok');
assert.equal(foodDailyBudget(2026,12,4600,day).availableToday,50);
assert.equal(foodDailyBudget(2028,2,0,new Date('2028-03-01T00:00:00Z')).daysInMonth,29);
assert.equal(foodDailyBudget(2027,2,0,day),null);
assert.equal(foodDailyBudget(2027,1,null,day),null);

const months=Array.from({length:12},(_,i)=>'2027-'+String(i+1).padStart(2,'0'));
const row=(a,b,n,key)=>{const r=[a,b,...Array(12).fill(n)];if(key)r[15]='Plan 2027!'+key;return r;};
const plan=[['','',...months],
 row('Wpływ','Pensja i świadczenie · Sebastian',1000),row('','',1000,9),row('','',4650,21),row('','',-3650,27),row('','',0,23),
 row('Kategoria',food,4650),row(food,sub,4650),
 ...['Nadpłata hipoteczna · dobrowolna','Inwestycje i oszczędności dzieci','Rozliczenie PIT za 2026 r.','IKZE rodziców · razem','Oszczędności ogólne'].map(n=>row('Pozostałe przepływy',n,0))
];
const actual=Array.from({length:104},()=>[]);
actual[0]=['WYKONANIE 2027'];actual[2]=['Rodzaj','',...months];actual[3]=['','',...Array(12).fill(0)];
actual[4]=['WPŁYW','Łącznie wpływy',0];actual[5]=['WYDATEK','Wydatki z rezerwą',69.9];actual[10]=['WYDATEK',food,69.9];actual[40]=['WYDATEK',sub,69.9];
const journal=[['ID wiersza','ID operacji','ID źródła','Data operacji ISO','Miesiąc','Typ','Kategoria','Podkategoria','Z rachunku','Na rachunek','Grosze','Stan','Kontrola','Kwota zdarzenia gr','Dane operacji JSON'],
 ['record-1','operation-1','MAIL|abc','2027-01-01','2027-01','WYDATEK',food,sub,'R4','',6990,'ZAKSIĘGOWANO','OK',6990,'{"description":"McDonalds"}']];
const ap=Array.from({length:55},()=>['','',...Array(12).fill(0)]),aa=structuredClone(ap);
ap[0][0]='BUDŻET 2026';aa[0][0]='WYKONANIE';
for(const r of [ap,aa]){r[10][0]='RAZEM WPŁYWY:';r[25][0]='RAZEM WYDATKI STAŁE:';}
for(let m=1;m<=12;m++){aa[16][m+1]=3000+100*m;aa[25][m+1]=aa[16][m+1];ap[16][m+1]=4500;ap[25][m+1]=4500;}
const d=yearCategory(plan,actual,journal,1,food,1000,null,ap,aa,day);
assert.equal(d.nativeKnown,true);assert.equal(d.dailyBudget.availableToday,80.1);
assert.deepEqual(d.history.months,[{month:'Styczeń',shortMonth:'Sty',value:69.9}]);
assert.equal(d.history.previous.months.length,12);
assert.equal(d.history.previous.months[0].value,3100);
assert.equal(d.history.previous.months[11].value,4200);
assert.equal(priorCategoryHistory(ap,aa,'Dom i rachunki'),null,'no false equivalence');
const missing=structuredClone(aa);missing[16][2]='';
assert.equal(priorCategoryHistory(ap,missing,food).months[0].value,null,'blank is unknown');
const unknown=yearCategory(plan,actual,null,1,food,1000,null,ap,aa,day);
assert.equal(unknown.dailyBudget,null);assert.equal(unknown.history.months[0].value,null);
assert.equal(unknown.history.previous.months[11].value,4200);
const future=yearCategory(plan,actual,journal,2,food,1000,null,ap,aa,day);
assert.equal(future.dailyFuture,true);assert.equal(future.dailyBudget,null);assert.equal(future.history.months.length,1);
assert.equal(archiveCategory(ap,aa,12,'Wyżywienie i chemia').dailyBudget.monthlyAllowance,4650);

const html=readFileSync('index.html','utf8');
const clip=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));
const c=vm.createContext({window:{},selectedYear:2027,selectedMonth:1,categoryStyle:{},categoryStyleAlias_:{},formatPLN:n=>Number(n).toFixed(2)+' zł',formatHistoryValue:String,escapeHtml:String,Date:class extends Date{constructor(...args){super(...(args.length?args:[day]));}}});
vm.runInContext(clip("    const foodCategory_","    function updateVisibleDailyLimit_")+clip("    function renderHistoryHtml(data)","    // ========================================================"),c);
assert.match(c.dailyLimitHtml_(d,2027,1),/80\.10 zł/);
assert.match(c.dailyLimitHtml_(d,2027,1),/150\.00 zł \/ dzień/);
assert.match(c.dailyLimitHtml_(unknown,2027,1),/Brak potwierdzonego wykonania/);
assert.match(c.dailyLimitHtml_(future,2027,2),/od pierwszego dnia/);
const chart=c.renderHistoryHtml(d);
assert.equal((chart.match(/data-year="2026"/g)||[]).length,12);
assert.match(chart,/data-key="2027-1"[^>]+aria-pressed="true"/);
assert.match(chart,/2026–2027/);assert.match(chart,/#7593ac/);
assert.match(chart,/Łącznie od stycznia 2026/);assert.match(chart,/Łącznie od stycznia 2027/);
assert.match(c.renderHistoryHtml(unknown),/Brak potwierdzonych danych/);
c.selectedYear=2026;c.selectedMonth=12;
assert.doesNotMatch(c.renderHistoryHtml(archiveCategory(ap,aa,12,'Wyżywienie i chemia')),/history-comparison/);
console.log('PASS daily 150 PLN (Warsaw midnight, rollover, unknown and future) and verified archive history (12 months, selection and separate totals).');
