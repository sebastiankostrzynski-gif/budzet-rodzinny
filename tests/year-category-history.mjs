import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const src=fs.readFileSync('budget-year-plan.js','utf8')+'\nexport {archiveHistorySpec,archiveHistoryLabels,archiveHistoryMap,archivedHistoryKey};';
const m=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const actual=Array.from({length:55},()=>[]); actual[0][0]='WYKONANIE';
const ranges=m.archiveHistorySpec.map((s,i)=>{
  const rows=Array.from({length:s.end},()=>Array(13).fill(''));
  rows[2]=['date',...Array.from({length:12},(_,n)=>Math.round((Date.UTC(2026,n,1)-Date.UTC(1899,11,30))/864e5))];
  rows[s.total-1][0]='RAZEM:';
  for(const [k,v] of Object.entries(m.archiveHistoryLabels)){
    const [tab,row]=k.split(':').map(Number);
    if(tab===i){rows[row-1][0]=v;for(let n=1;n<=12;n++)rows[row-1][n]=i*100+row+n;}
  }
  for(let n=1;n<=12;n++){const val=10000+i*100+n;rows[s.total-1][n]=val;actual[13+i][n+1]=val;}
  return {range:"'"+s.tab+"'!A1:M"+s.end,values:rows};
});
const mapped=m.buildArchiveExpenseHistory(ranges,actual);
assert.equal([...mapped].filter(([key])=>!JSON.parse(key)[1]).length,10);
assert.equal([...mapped].filter(([key])=>JSON.parse(key)[1]&&!JSON.parse(key)[2]).length,21);
assert.ok([...mapped.values()].every(h=>h.months.length===12&&h.months.every(x=>Number.isFinite(x.value))));
const dom=mapped.get(m.archivedHistoryKey('Dom i rachunki'));
assert.equal(dom.months[0].value,ranges[1].values[56][1]+ranges[4].values[3][1]);
const mismatch=structuredClone(ranges);mismatch[4].values[22][1]+=1;
const bad=m.buildArchiveExpenseHistory(mismatch,actual);
assert.equal(bad.get(m.archivedHistoryKey('Dom i rachunki')).months[0].value,null);
assert.ok(Number.isFinite(bad.get(m.archivedHistoryKey('Żywność i chemia')).months[0].value));
const renamed=structuredClone(ranges);renamed[4].values[3][0]='zmieniony nagłówek';
assert.ok(m.buildArchiveExpenseHistory(renamed,actual).get(m.archivedHistoryKey('Dom i rachunki')).months.every(x=>x.value===null));
const html=fs.readFileSync('index.html','utf8');
const code=html.slice(html.indexOf('    function renderHistoryHtml(data) {'),html.indexOf('    function revealSelectedHistory_'));
const c=vm.createContext({selectedYear:2027,selectedMonth:1,categoryStyle:{},categoryStyleAlias_:{},window:{},escapeHtml:String,formatPLN:n=>n.toFixed(2),formatHistoryValue:String});
vm.runInContext(code,c);
const data={category:'Dom i rachunki',history:{year:2027,months:[{month:'Styczeń',shortMonth:'Sty',value:0}],previous:dom}};
const rendered=c.renderHistoryHtml(data);
assert.equal((rendered.match(/data-key="/g)||[]).length,13);
assert.match(rendered,/2026–2027/);assert.match(rendered,/#7593ac/);assert.match(rendered,/#39aa6b/);
assert.match(rendered,/history-current[^>]*data-key="2027-1"/s);
assert.notEqual(rendered.match(/data-history-scope="([^"]+)"/)[1],c.renderHistoryHtml({...data,historyKey:'0',historyLabel:'Mieszkanie i media'}).match(/data-history-scope="([^"]+)"/)[1]);
console.log('PASS: all category and bucket histories, validated months, crosswalk, unknowns, 13-month chart and independent selections.');
