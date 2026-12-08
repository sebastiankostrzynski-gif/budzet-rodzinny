const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const storage = new Map();
function openPlan() {
  const context = {window:{budgetViewerRole:"viewer"},
    localStorage: {getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value)},
    document: new EventTarget(), Event
  };
  return vm.runInNewContext(fs.readFileSync('budget-plan.js', 'utf8') + '\nBudgetPlan', context);
}
const plan = openPlan();
const decision = (source, cents, transfer = '') => ({source, cents, transfer, kind:'save'});
const november = [decision('2026-11', 265747), decision('2026-11', 10000, 'historical transfer')];
plan.remember({revision:2, entries:november});
assert.equal(plan.reservedSavings('2026-12'), 2657.47);
const december = [decision('2026-12', 12000, 'own transfer'), decision('2026-12', 8000)];
const carry = {source:'2026-12', target:'2027-01', cents:36000, kind:'carry'};
plan.remember({revision:5, entries:[...november, ...december, carry]});
assert.equal(plan.reservedSavings('2026-11'), 2657.47);
assert.equal(plan.reservedSavings('2026-12'), 2857.47);
// Reload the existing cache format, whose savings field excludes linked decisions.
assert.equal(openPlan().reservedSavings('2027-01'), 2857.47);
plan.remember({revision:6, entries:[...november, {...december[0],cancelled:true}, december[1], carry]});
assert.equal(plan.reservedSavings('2027-01'), 2737.47);
console.log('PASS: historical balances, linked and unlinked savings, existing cache, cancellations and year rollover');

const period={year:2027,monthNumber:4,wolneSrodki:1510,financialFlows:{savings:-310}};
const saved={source:'2027-04',kind:'save',cents:4100,transfer:'reference'};
const moved={source:'2027-03',target:'2027-04',kind:'carry',cents:8500};
plan.remember({revision:10,entries:[saved,moved]});
assert.equal(plan.baseCents(period),120000);
assert.equal(plan.available(period),1244);
assert.equal(openPlan().available(period),1244);
assert.equal(plan.available({...period,wolneSrodki:965,financialFlows:{savings:235}}),1244);
assert.equal(plan.available({...period,wolneSrodki:1250,financialFlows:{savings:0}}),1294);
assert.equal(plan.baseCents({year:2026,monthNumber:11,wolneSrodki:1510,financialFlows:{savings:-310}}),151000);
assert.equal(plan.totals([saved,moved],'2027-04',plan.baseCents(period)).available,124400);
assert.doesNotMatch(plan.fundsCaption(period),/przeniesione z oszczędności/i);
console.log('PASS: own transfers in either direction have no budget effect, explicit allocations count once, old snapshots and historical rules.');
