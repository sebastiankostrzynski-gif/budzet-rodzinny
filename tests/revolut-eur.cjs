const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname,'../revolut-eur.js'),'utf8');
const waits=[];
const element=()=>({textContent:'',value:'',children:[],append(...nodes){this.children.push(...nodes);},setAttribute(){}});
const context=vm.createContext({crypto:require('node:crypto').webcrypto,TextEncoder,document:{createElement:element},
  setTimeout(fn,ms){waits.push(ms);fn();}});
const picker=vm.runInContext(fs.readFileSync(path.join(__dirname,'../budget-picker.js'),'utf8')+'\nBudgetPicker',context);
const Revolut = vm.runInContext(source+'\nRevolutEUR',context);
const sheetId=4, targetId=17;
const serial = iso => Date.parse(iso+'T00:00:00Z')/86400000+25569;
const cell = value => ({effectiveValue:typeof value==='number'?{numberValue:value}:{stringValue:value}});
const data = [['ID'],['rev_seed',serial('2026-01-05'),'10:15','Wpływ','Sprzedaż',12,null,'Do przypisania']];
const ersteData = [['ID']];
const ledgers = new Map([['Operacje Revolut EUR',{id:sheetId,rows:data}],['Operacje Erste EUR',{id:5,rows:ersteData}]]);
const names = new Set();
let formula='=2+3', loseReceipt=false, rejectBatch=false;
const api={
  cents:text=>/^\d+(?:[,.]\d{1,2})?$/.test(text)?Math.round(Number(text.replace(',','.'))*100):null,
  values:async key=>({values:[[serial(key==='Erste_EUR_BO'?'2026-01-03':'2026-01-01'),5]]}),
  cells:async ranges=>{
    if(ranges[0].includes('Operacje '))return [...ledgers].filter(([name])=>ranges.some(r=>r.includes(name))).map(([title,ledger])=>({
      properties:{sheetId:ledger.id,title},data:[{rowData:ledger.rows.map(row=>({values:row.map(v=>v==null?{}:cell(v))}))}]
    }));
    return [{properties:{sheetId:targetId},data:[
      {startRow:2,startColumn:1,rowData:[{values:[cell(serial('2026-01-01'))]}]},
      {startRow:7,rowData:[{values:[{formattedValue:'- Sprzedaż'}]}]},
      {startRow:7,startColumn:1,rowData:[{values:[{userEnteredValue:{formulaValue:formula},effectiveValue:{numberValue:5}}]}]}
    ]}];
  },
  replace:async(target,old,next)=>{if(old!==formula)return false;formula=next;return true;},
  request:async(path,opts)=>{
    const requests=JSON.parse(opts.body).requests;
    const receipt=requests[0].addNamedRange.namedRange.name;
    if(names.has(receipt))throw Error('duplicate');
    if(rejectBatch){rejectBatch=false;throw Error('rejected before commit');}
    names.add(receipt);
    for(const operation of requests.slice(1)){
      const write=operation.appendCells||operation.updateCells;
      const vals=write.rows[0].values.map(c=>c.userEnteredValue?.stringValue??c.userEnteredValue?.numberValue??null);
      const ledger=[...ledgers.values()].find(l=>l.id===(write.sheetId??write.range?.sheetId)).rows;
      if(operation.appendCells)ledger.push(vals);
      else ledger[write.range.startRowIndex].splice(7,2,...vals);
    }
    if(loseReceipt){loseReceipt=false;throw Error('response lost');}
    return {replies:[{},{}]};
  }
};
(async()=>{
  const draft={account:'Revolut EUR',date:'2026-01-06',time:'12:10',eur:'2,00',pln:'8,80',type:'EUR → PLN',description:''};
  loseReceipt=true;
  await Revolut.add(api,draft);
  await Revolut.add(api,draft);
  assert.equal(data.length,3);
  assert.deepEqual(data[2].slice(5,8),[-2,8.8,'Wymiana']);
  await assert.rejects(()=>Revolut.add(api,{...draft,date:'2025-12-31'}));
  await assert.rejects(()=>Revolut.add(api,{...draft,pln:''}));
  await Revolut.add(api,{...draft,type:'PLN → EUR',time:'12:12',eur:'1.01',pln:'4,50'});
  await Revolut.add(api,{...draft,type:'Wydatek',eur:'3,21',description:'Sklep'});
  assert.deepEqual(data[3].slice(5,8),[1.01,-4.5,'Wymiana']);
  assert.deepEqual(data[4].slice(5,8),[-3.21,null,'Do przypisania']);
  const ledger=await Revolut.records(api), sale=ledger.items[0];
  const target={sheet:'T2 Bonusy i inne wpływy',label:'- Sprzedaż',key:'test-target|17|8|2026-01'};
  await assert.rejects(()=>Revolut.assign(api,sale,target,''));
  loseReceipt=true;
  await Revolut.assign(api,sale,target,'51,99');
  const postedFormula=formula, count=names.size;
  await Revolut.assign(api,sale,target,'51,99');
  assert.equal(names.size,count);
  assert.equal(formula,postedFormula);
  assert.match(formula,/^=\(2\+3\)\+IF\(AND\(/);
  assert.match(formula,/\$I\$2/);
  assert.equal(data[1][8],51.99);
  await assert.rejects(()=>Revolut.assign(api,sale,target,'50,00'));
  await assert.rejects(()=>Revolut.assign(api,ledger.items[1],target,'8,80'));
  const split = ['rev_commission',serial('2026-01-08'),'12:00','Wpływ','Sprzedaż w imieniu właścicieli',42,null,'Do przypisania',null,null,4,38,16.84];
  data.push(split);
  const commission = (await Revolut.records(api)).items.at(-1);
  assert.equal(commission.eur,42);
  assert.equal(commission.amountCents,400);
  assert.equal(commission.commission.ownersEur,38);
  await assert.rejects(()=>Revolut.assign(api,commission,target,'176,82'));
  const catalog=target.sheet+' → '+target.label;
  const categorySheet={properties:{sheetId:targetId,title:target.sheet},data:[{startRow:2,rowData:
    ['Sekcja','','','','',target.label].map(label=>({values:[{formattedValue:label}]}))}]};
  let combined=0;
  const queue=await Revolut.records({cells:async ranges=>{
    combined++;assert.equal(ranges.length,3);
    return [categorySheet,...await api.cells(ranges)];
  }},[catalog,catalog]);
  assert.equal(combined,1);
  assert.equal(queue.incomePositions.length,1);
  let reads=0,limited=true,saved=0;
  const writeApi={...api,cells:async ranges=>{
    reads++;if(limited)throw Object.assign(Error('quota'),{status:429,retryAfterMs:7000});
    return api.cells(ranges);
  }};
  const card=element();
  picker.open=(items,hints,choose)=>{assert.equal(items[0].key,target.key);choose(items[0]);};
  Revolut.cardActions(writeApi,card,commission,{income:{revolutPositions:queue.incomePositions}},()=>{saved++;});
  const [,pick,label,save,status]=card.children;
  assert.equal(label.children[0].value,'16,84');
  pick.onclick();pick.onclick();
  assert.equal(reads,0);
  assert.equal(save.disabled,false);
  await save.onclick();
  assert.equal(saved,0);
  assert.deepEqual(waits,[7000,15000,45000]);
  assert.equal(save.disabled,false);
  assert.match(status.textContent,/Wybór pozycji/);
  limited=false;
  await save.onclick();await save.onclick();
  assert.equal(saved,1);
  assert.equal(save.disabled,true);
  await Revolut.assign(api,commission,target,'16,84');
  assert.equal(split[8],16.84);
  assert.equal(split[5],42);
  const other={...draft,account:'Erste EUR'};
  await assert.rejects(()=>Revolut.add(api,{...other,date:'2026-01-02'}));
  await assert.rejects(()=>Revolut.add(api,{...other,account:''}));
  await Revolut.add(api,other);
  await Revolut.add(api,other);
  assert.equal(ersteData.length,2);
  assert.deepEqual(ersteData[1].slice(5,8),[-2,8.8,'Wymiana']);
  assert.notEqual(ersteData[1][0],data[2][0]);
  const balanceBefore=data.reduce((total,line)=>total+(line[5]||0),0);
  await Revolut.add(api,{...other,type:'Wpływ',description:'Przykład'});
  const both=(await Revolut.records(api)).items;
  const incoming=both.find(r=>r.account==='Erste EUR' && r.type==='Wpływ');
  assert.equal(incoming.accountLabel,'Erste EUR');
  await assert.rejects(()=>Revolut.assign(api,{...incoming,account:'Revolut EUR'},target,'8,12'));
  await Revolut.assign(api,incoming,target,'8,12');
  assert.equal(ersteData[2][8],8.12);
  assert.match(formula,/'Operacje Erste EUR'!/);
  assert.equal(data.reduce((total,line)=>total+(line[5]||0),0),balanceBefore);
  const move={account:'Revolut EUR',destination:'Erste EUR',date:'2026-01-06',time:'13:45',eur:'3,00',type:'Przelew własny',description:'',pln:''};
  const balances=()=>[data,ersteData].map(rows=>Math.round(100*rows.reduce((s,r)=>s+(r[5]||0),0)));
  const before=balances(), lengths=[data.length,ersteData.length], savedFormula=formula;
  for(const changed of [{date:'2026-01-02'},{destination:'Revolut EUR'},{destination:'Unknown'},{pln:'11'},{eur:'0'}]){
    await assert.rejects(()=>Revolut.add(api,{...move,...changed}));
  }
  rejectBatch=true;
  await assert.rejects(()=>Revolut.add(api,move),/before commit/);
  assert.deepEqual(balances(),before);
  loseReceipt=true;
  await Promise.all([Revolut.add(api,move),Revolut.add(api,move)]);
  await Revolut.add(api,move);
  assert.deepEqual([data.length,ersteData.length],lengths.map(n=>n+1));
  assert.deepEqual(balances(),[before[0]-300,before[1]+300]);
  assert.deepEqual(data.at(-1).slice(3,9),['Wydatek','Revolut EUR → Erste EUR',-3,null,'Przelew własny',0]);
  assert.deepEqual(ersteData.at(-1).slice(3,9),['Wpływ','Revolut EUR → Erste EUR',3,null,'Przelew własny',0]);
  const transferRows=(await Revolut.records(api)).items.filter(r=>r.ownTransfer);
  assert.equal(transferRows.length,2);assert(transferRows.every(r=>r.transferComplete && r.postedEvidence && r.decision));
  assert.equal(transferRows[0].id.slice(4),transferRows[1].id.slice(6));
  await assert.rejects(()=>Revolut.assign(api,transferRows[1],target,'5'));
  const half=ersteData.pop();
  await assert.rejects(()=>Revolut.add(api,move),/niezgodne/);
  const partial=(await Revolut.records(api)).items;
  assert(partial.some(r=>r.ownTransfer&&!r.transferComplete&&r.decision));
  assert(partial.some(r=>r.type==='Wydatek'&&!r.ownTransfer&&!r.decision));
  assert.deepEqual([data.length,ersteData.length],[lengths[0]+1,lengths[1]]);
  ersteData.push(half);
  await assert.rejects(()=>Revolut.add(api,{...move,time:''}),/godzinę/);
  await Promise.all([Revolut.add(api,{...move,time:'14:45'}),Revolut.add(api,{...move,account:'Erste EUR',destination:'Revolut EUR'})]);
  assert.deepEqual([data.length,ersteData.length],lengths.map(n=>n+3));
  assert.deepEqual(balances(),[before[0]-300,before[1]+300]);
  assert.equal(formula,savedFormula);
  const referenced={...move,time:'15:00',description:' Ref  A '};
  await Revolut.add(api,referenced);
  await Revolut.add(api,{...referenced,description:'ref a'});
  await Revolut.add(api,{...referenced,description:'ref b'});
  assert.deepEqual([data.length,ersteData.length],lengths.map(n=>n+5));
  await assert.rejects(()=>Revolut.add(api,{...referenced,description:''}),/referencję/);
  split[11]=37;
  await assert.rejects(()=>Revolut.records(api),/podział wpływu/);
  console.log('PASS: manual EUR income, expense, both exchange legs, explicit PLN valuation and replay-safe allocation.');
})().catch(e=>{console.error(e);process.exitCode=1;});
