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
assert.match(savings,/history-good">\+10 zł/);
assert.match(debt,/history-good">-10 zł/);
assert.doesNotMatch(savings,/id="history-row-2026-04"/);
assert.match(savings,/id="history-row-2026-11"[^>]+Brak danych z poprzedniego miesiąca/);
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
console.log('PASS: shared history, six calendar months, missing periods, year boundary, reserves, debt colours, principal and individual loans');
