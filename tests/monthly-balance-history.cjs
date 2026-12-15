const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('index.html', 'utf8');
for (const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
  new vm.Script(match[1]);
}
const start = html.indexOf('const balanceHistoryState_');
const end = html.indexOf('function renderSavingsContentV24_', start);
const debtStart = html.indexOf('function debtChart_()');
const debtEnd = html.indexOf('function installmentPanel_', debtStart);
const context = vm.createContext({
  savingsLabel_: key => key, savingsPLN_: n => Math.round(n)+' zł',
  savingsDelta_: n => (n>0?'+':'')+Math.round(n)+' zł', escapeHtml: String
});
const run = code => vm.runInContext(code, context);
run(html.slice(start, end) + html.slice(debtStart, debtEnd));
run(`
 const periods = [
   {key:'2024-12',value:100}, {key:'2025-12',value:200},
   {key:'2026-01',value:230}, {key:'2026-03',value:150}, {key:'2026-04',value:145},
   {key:'2026-11',value:120}, {key:'2026-12',value:110}
 ];
 const savingsData_={periods},debtData_={periods};
 let savingsPeriod_='2026-12',debtPeriod_='2026-12',savingsGroup_=null,debtId_=null,debtMetric_='total';
 const savingsValue_=p=>p.value;
 const savingsWithReserve_=p=>({...p, value:p.value+(p.key==='2026-12'?20:0)});
 const debtAmount_=(p,metric)=>debtId_&&p.key==='2026-11'?null:metric==='principal'?p.value/2:p.value;
`);
const savings = run('savingsChart_()');
const debt = run('debtChart_()');
for (const view of [savings,debt]) {
  assert.match(view,/data-mode="value"[^>]+aria-pressed="true"/);
  assert.match(view,/value="six" selected/);
  assert.match(view,/id="history-point-2026-12"/);
  assert.doesNotMatch(view,/id="history-point-2026-04"/);
  assert.match(view,/<th scope="col">Saldo<\/th><th scope="col">Zmiana m\/m/);
}
assert.match(savings,/<strong>130 zł<\/strong>/);
assert.match(debt,/<strong>110 zł<\/strong>/);
run("balanceHistoryState_.debt.mode='change';balanceHistoryState_.savings.mode='change'");
assert.match(run('savingsChart_()'),/history-good">\+10 zł/);
assert.match(run('debtChart_()'),/history-good">-10 zł/);
assert.doesNotMatch(run('savingsChart_()'),/id="history-row-2026-04"/);
assert.match(run('savingsChart_()'),/id="history-row-2026-11"[^>]+Brak danych z poprzedniego miesiąca/);
assert.equal(run("monthlyHistory_(periods,savingsValue_)[2].delta"),30);
assert.equal(run("monthlyHistory_(periods,savingsValue_)[1].delta"),null);
run("debtMetric_='principal'");
assert.match(run('debtChart_()'),/history-good">-5 zł/);
run("debtId_='individual'");
assert.match(run('debtChart_()'),/id="history-row-2026-12"[^>]+Brak danych z poprzedniego miesiąca/);
run("balanceHistoryState_.debt.mode='value';balanceHistoryState_.debt.ranges.value='all'");
assert.match(run('debtChart_()'),/id="history-point-2024-12"/);
assert.match(run('savingsChart_()'),/id="history-row-2026-12"/);
assert.equal(run('historyScale_([449126,684676]).step'),50000);
for (const values of [[0],[1],[200000,200000],[-20,10]]) {
  const scale=run('historyScale_('+JSON.stringify(values)+')');
  assert(scale.min<=Math.min(...values)&&scale.max>=Math.max(...values)&&scale.max>scale.min);
}
run(`
  const six=[-11407,-114209,-3401,-10815,-2555,0];
  const initial=427846;
  let balance=initial;
  const snapshot=[{key:'2026-06',value:initial}].concat(six.map((d,i)=>({key:'2026-'+String(7+i).padStart(2,'0'),value:balance+=d})));
  const panel=(kind='debt')=>historyPanel_(kind,snapshot,'2026-12','all',p=>p.value);
  balanceHistoryState_.debt.mode='change';debtMetric_='total';
`);
const changes=run('panel()');
assert.match(changes,/<strong>285459 zł<\/strong>/);
assert.match(changes,/Bez zmian względem poprzedniego miesiąca/);
assert.match(changes,/class="history-highlight history-good"><span>Największy spadek · 2026-08/);
assert.equal((changes.match(/id="history-row-2026-08"/g)||[]).length,1);
assert.match(changes,/id="history-row-2026-07"[^]*?width:100%/);
assert.match(changes,/<td>285459 zł<\/td><td class="history-good">-2555 zł/);
assert.match(run("panel('savings')"),/class="history-highlight history-bad"/);
run("balanceHistoryState_.debt.context='all|2026-12';balanceHistoryState_.debt.key='2026-08'");
assert.match(run('panel()'),/2026-08 · Pozostało do spłaty<\/span><strong>302230 zł/);
assert.match(run('panel()'),/Spadek o 114209 zł/);
for (const [deltas, peak] of [[[0,null,0],false],[[1,40],false],[[10,-12,9],false],[[-21,20,1],false],[[30,-10,5],true]]) {
  const values=deltas.map((delta,i)=>({key:'2026-0'+(i+1),year:2026,month:i+1,delta}));
  const block=run('historyChanges_('+JSON.stringify(values)+','+JSON.stringify(values[0])+',false)');
  assert.equal(block.includes('class="history-highlight'),peak);
  assert.doesNotMatch(block,/NaN|Infinity/);
}
console.log('PASS: shared history, six calendar months, missing periods, year boundary, reserves, debt colours, principal and individual loans');
