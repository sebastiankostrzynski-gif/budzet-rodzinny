const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const app = fs.readFileSync('private-budget.js', 'utf8');
const ctx = vm.createContext({});
vm.runInContext(app.slice(app.indexOf('  const creditTab ='),app.indexOf('  function assignmentCommands')),ctx);
const pending = ['aaaaaaaaaaaaaaaa','2026-12-31','R1',1200,'Test','','AUTORYZACJA','bank-msg','DO PRZYPISANIA',1200];
const [credit] = ctx.cardCredits([[],pending]);
assert.equal(credit.ledgerRow,3);
assert.equal(credit.decision,null);
const other = [...pending];other[0] = 'bbbbbbbbbbbbbbbb';
assert.equal(ctx.cardCredits([pending,other]).length,2);
assert.throws(()=>ctx.cardCredits([pending,pending]));
const settled = [...pending];settled[5]='account|2027-01-03/1/2';settled[6]='ZAKSIĘGOWANY';settled[8]='WPŁYW';
const [done] = ctx.cardCredits([settled]);
assert.ok(done.decision);
assert.equal(ctx.mergeCardCredits([{key:settled[5],account:'R1'},{key:settled[5],account:'R2'}],[done]).length,2);
const cancelled = [...settled];cancelled[3]=0;cancelled[6]='ANULOWANY';cancelled[8]='DO PRZYPISANIA';
assert.ok(ctx.cardCredits([cancelled])[0].decision);
console.log('PASS: mail authorization, duplicate delivery, independent equal credits, API alias, income decision and cancellation.');

async function verifyPurchaseMonths(){
  const target={sheet:'T12 Test',label:'Zakup',key:'test-target|123|8|2026-12',month:'2026-12'};
  const number=n=>({effectiveValue:{numberValue:n}});
  const headers=Array.from({length:12},(_,i)=>number(Date.UTC(2026,i,1)/86400000+25569));
  const values=[{effectiveValue:{stringValue:'Zakup'}}];
  values[11]=number(100);
  ctx.creditCells=async()=>[{properties:{sheetId:123},data:[
    {startRow:2,startColumn:1,rowData:[{values:headers}]},{startRow:7,rowData:[{values}]}
  ]}];
  const options=()=>ctx.creditPurchaseMonths(target,{amountCents:7500,date:'2026-12-02'});
  assert.equal((await options())[0].key,'test-target|123|8|2026-11');
  values[12]=number(80);
  assert.equal((await options()).map(t=>t.month).join(','),'2026-12,2026-11');
  values[11]=number(60);
  assert.equal((await options()).length,1);
}
verifyPurchaseMonths().catch(e=>{console.error(e);process.exitCode=1;});

const picker=vm.runInContext(fs.readFileSync('budget-picker.js','utf8')+'\nBudgetPicker',ctx);
const sheet='T12 Test', month='2026-12';
const makeTarget=n=>({key:'test-target|123|'+n+'|'+month,sheet,label:'Zakup '+n,month});
const targets=[5,6,7,8,9,10].map(makeTarget);
const headers=Array.from({length:13},(_,i)=>i?Date.UTC(2026,i-1,1)/86400000+25569:'');
const grid=[headers,[]];
for(const t of targets)grid.push([t.label]);
grid[4][11]=100; // Only the month of purchase is available.
grid[6][12]=100; // The dated purchase is later than the refund.
const history={sheets:new Map([[sheet,grid]]),postings:[{target:sheet+'!M6',date:'2026-12-03'},{target:sheet+'!M9',date:'2026-12-16'}]};
const payment={date:'2026-12-10',postedEvidence:{target:sheet+'!M5 | '+sheet+'!M8'},decision:{at:'2026-12-30'}};
const opts=picker.refundOptions(targets,[payment],{date:'2026-12-12',account:'R1'},history);
assert.equal(opts.items.find(i=>i.label==='Zakup 9').purchaseDate,undefined);
assert.equal(picker.search(opts.items,'zakup').map(i=>i.purchaseDate||'?').join(','),'2026-12-10,2026-12-10,2026-12-03,2026-11,?,?');
console.log('PASS: refund purchase order, split, month precision, future purchase, missing dates.');
