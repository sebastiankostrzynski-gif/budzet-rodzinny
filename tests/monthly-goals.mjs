import assert from 'node:assert/strict';
import {monthTargets,actualForMonth,goalSummary} from '../monthly-goals.js';

const period='2027-04';
const targetNumbers=[22,23,24,29,30,32,33];
const plan=[['','',period], ...targetNumbers.map(n=>{
  const r=['','',n];
  r[15]='Limity!'+n;
  return r;
})];
assert.equal(monthTargets(plan,period,'savings').length,3);
assert.equal(monthTargets(plan,period,'loans').reduce((n,r)=>n+r.plan,0),9800);
assert.throws(()=>monthTargets([...plan,plan[1]],period,'loans'));
const grid=[['',period+'-01'],['- hipoteczny - przykład',30],['- rata kredytu Alior',2],['- kredyt iPhone 17 Pro',1],
  ['BUDŻET'],['- hipoteczny - przykład',999],['Rozliczenie miesiąca'],['Nadpłata kredytu',10],
  ['Emerytura – IKZE Seba',4],['Emerytura – IKZE Ewa',2],['Kapitał na start dzieci – ETF Julka',1],
  ['Kapitał na start dzieci – ETF Olek'],['Kapitał na start dzieci – XTB ETF po połowie',1],
  ['Odłożono na oszczędności',300]];
const splits=[[period,'mBank','hipoteka',2500,500],[period,'mBank · nadpłata 2027-04-14 · test','hipoteka',990,10]];
const current=actualForMonth(grid,splits,period);
assert.equal(current.extra.value,1000);
assert.equal(current.mortgage.value,3000);
assert.equal(current.children.value,200);
assert.equal(current.retirement.value,600);
assert.equal(current.moving.value,null);
assert.equal(actualForMonth([...grid,['Fundusz na przeprowadzkę',30]],splits,period).moving.value,3000);
assert.equal(actualForMonth(grid,splits,'2026-04').mortgage.value,null);
assert.equal(actualForMonth(grid,[...splits,splits[0]],period).mortgage.conflict,true);
assert.equal(actualForMonth(grid,[[period,'mBank','hipoteka',2100,700]],period).mortgage.conflict,true);
assert.equal(actualForMonth([],splits,period).extra.value,1000);
console.log('PASS month selection, planned vs posted, principal + interest, loan split deduplication, period reconciliation, earmarked funds');

const targets=[{id:'one',plan:1000},{id:'two',plan:250}];
assert.deepEqual(goalSummary(targets,{one:{value:300},two:{value:0}}),{plan:1250,paid:300,partial:false,conflict:false});
assert.deepEqual(goalSummary(targets,{one:{value:300},two:{value:null}}),{plan:1250,paid:300,partial:true,conflict:false});
assert.equal(goalSummary(targets,{}).paid,null);
assert.equal(goalSummary(targets,{one:{value:300},two:{conflict:true}}).paid,null);
assert.equal(goalSummary([{id:'one',plan:0}],{one:{value:50}}).paid,50);
assert.equal(goalSummary(targets,{one:{value:1500},two:{value:300}}).paid,1800);
console.log('PASS confirmed subtotals, missing data, zero plans and payments above target');
