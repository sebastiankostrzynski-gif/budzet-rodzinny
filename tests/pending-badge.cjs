const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const source = read('private-budget.js');
const now = Date.parse('2026-12-07T09:00:00Z');
const stamp = new Date(now - 3 * 3600000).toISOString();
function section(start, end) {
  const first = source.indexOf(start);
  const last = source.indexOf(end, first);
  assert(first >= 0 && last > first, 'Missing application section');
  return source.slice(first, last);
}
const countSection = section("      window.addEventListener('budget-queue-read',onQueueRead);", '  function startBudgetApp(');
const controller = countSection.slice(countSection.indexOf('\n  }\n') + '\n  }\n'.length);
function snapshot(pending = [], income = []) {
  return {pending, stamp, data: {income: {rows: income}}, incomeCommands: new Map()};
}
function fixture(readQueue = async () => snapshot()) {
  const tab = {setAttribute(name, value) { this[name] = value; }};
  const badge = {textContent: '', hidden: true, closest: () => tab};
  const jobs = new Map();
  const events = [];
  const context = vm.createContext({
    Date: class extends Date { static now() { return now; } },
    document: {hidden: false, getElementById: () => badge},
    window: {budgetViewerRole: 'owner', dispatchEvent: e => events.push(e.detail)},
    Event, CustomEvent: class { constructor(type, {detail}) { this.type = type; this.detail = detail; } },
    clientView:{opened(){}},token: "session", gate: {hidden: true}, storedAssignment: key => jobs.get(key), phoneQueue: readQueue
  });
  vm.runInContext(read('income-reconciliation.js'), context);
  vm.runInContext(section('  function settlementPeriod(', '  function selectTransitForSettlement('),context);
  vm.runInContext(section('  function historicalUnconfirmedCredit(', '  const formMethods'), context);
  vm.runInContext(section('  function olderQueue(','  async function readPhoneQueue('),context);
  vm.runInContext(controller, context);
  return {badge, jobs, events, refresh: context.refreshExpenseCount};
}

(async () => {
  const empty = fixture();
  await empty.refresh();
  assert.equal(empty.badge.hidden, true, 'old publication with a successfully read empty list');

  const count = fixture();
  count.jobs.set('saving', {phase: 'sending'});
  count.jobs.set('failed', {phase: 'error'});
  const mixed = snapshot(['pending','saving','failed'].map(key => ({key})), [
    {key: 'income'}, {key: 'transfer', tradeTransfer: true}, {key: 'saved', decision: {}},
    {key: 'redemption', settledRedemption: true}, {key: 'accepted'}
  ]);
  mixed.incomeCommands.set('accepted', {result: 'OK'});
  await count.refresh(mixed);
  assert.equal(count.badge.hidden, false);
  assert.equal(count.badge.textContent, '3', 'two actionable expenses and one income');
  await count.refresh(snapshot());
  assert.equal(count.badge.hidden, true, 'an already available snapshot need not wait for polling');

  for (const fail of [false, true]) {
    let resolve, reject;
    const slow = new Promise((ok, err) => { resolve = ok; reject = err; });
    const race = fixture(() => slow);
    const earlier = race.refresh();
    const fresh = snapshot([{key: 'new'}]);
    await race.refresh(fresh);
    assert.equal(race.badge.textContent, '1', 'a published result updates immediately during an older read');
    const older = snapshot();
    if (fail) reject(Error('offline')); else resolve(older);
    await earlier;
    assert.equal(race.badge.hidden, false);
    assert.equal(race.badge.textContent, '1', 'later completion cannot replace the newer result');
    assert(!race.events.includes(older), 'do not send an obsolete snapshot back to the open queue');
  }
  const guarded=fixture();
  const newer={...snapshot([{key:'arrived'}]),readNumber:5};
  await guarded.refresh(newer);
  await guarded.refresh({...snapshot(),readNumber:6,stamp:new Date(Date.parse(stamp)-60000).toISOString()});
  await guarded.refresh({...snapshot(),readNumber:4});
  assert.equal(guarded.badge.textContent,'1','older publication and older direct-register read cannot replace the newest data');
  const paint=[],control=[];
  const shell=vm.createContext({
    root:{isConnected:true,querySelector:()=>({dispatchEvent:event=>control.push(event.detail.snapshot)})},
    window:{addEventListener:(_,fn)=>shell.listener=fn},status:{},stampText:String,
    saving:false,fxWrites:0,state:null,render:keep=>paint.push([shell.state,keep]),followPosting:()=>{},
    CustomEvent:class{constructor(type,options){this.detail=options.detail;}}
  });
  vm.runInContext(section('  function olderQueue(','  async function readPhoneQueue('),shell);
  vm.runInContext(section('      const onQueueRead=event=>','      refresh.onclick'),shell);
  shell.listener({detail:newer});
  assert.equal(shell.state,newer,'a successful background poll recovers an already-open empty screen after its own read failed');
  assert.equal(control[0],newer,'settlement panel receives the same snapshot used by the open queue');
  shell.listener({detail:{...snapshot(),readNumber:4}});
  assert.equal(paint.length,1);
  shell.listener({detail:{...snapshot(),readNumber:6}});
  assert.equal(paint.length,2,'a newer direct read of source ledgers refreshes history even if publication has the same timestamp');

  for (const unavailable of ['fx', 'card', 'network']) {
    const current = snapshot();
    current.fxReadFailed = unavailable === 'fx';
    current.data.creditReadFailed = unavailable === 'card';
    const partial = fixture(async () => {
      if (unavailable === 'network') throw Error('offline');
      return current;
    });
    await partial.refresh();
    assert.equal(partial.badge.hidden, true, unavailable + ' failure must not show a red badge for an empty list');
  }
  console.log('PASS: assignment badge follows actionable expenses and incomes, handles stale publication and partial reads, and rejects superseded results.');
})().catch(error => { console.error(error); process.exitCode = 1; });
