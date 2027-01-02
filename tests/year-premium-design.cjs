const assert=require('node:assert/strict'),fs=require('node:fs');
const src=fs.readFileSync('index.html','utf8');
const css=src.match(/<style id="budget-premium-2027">([\s\S]*?)<\/style>/)[1];
const headerSrc=src.slice(src.indexOf('function unifiedHeader_('),src.indexOf('// V22: on-demand monthly entries'));
const unifiedHeader=new Function('window','escapeHtml','getMonthLabel','privacyButton_',headerSrc+'\nreturn unifiedHeader_;')({budgetViewerRole:'owner'},String,(y,m)=>m+' '+y,()=>'<button>◉</button>');
const renderSummary=new Function('data','mainCardClass','return `'+src.match(/<summary class="main-card .*?">/)[0]+'`;');
const periods=Array.from({length:24},(_,i)=>({year:2026+Math.floor(i/12),month:i%12+1,key:(2026+Math.floor(i/12))+'-'+String(i%12+1).padStart(2,'0')}));
for(const p of periods){
 const theme=p.year===2027;
 assert.equal(unifiedHeader('budget','Budżet',periods,p.key,null).includes('budget-year-marker'),theme);
 for(const type of ['sav','debt'])assert(!unifiedHeader(type,'Inny widok',periods,p.key,null).includes('budget-year-marker'));
 for(const state of ['','main-card-negative','main-card-neutral']){
  assert.equal(renderSummary({year:p.year},state).includes('premium-2027'),theme);
  assert(renderSummary({year:p.year},state).includes(state));
 }
}
assert.match(css,/\.premium-2027:not\(\.main-card-negative\):not\(\.main-card-neutral\)/);
assert.match(css,/\.budget-year-marker/);
assert.match(src,/<img class="settlement-wallet" src="\.\/icons\/glass-wallet\.webp"/);
assert(!/category-icon|settlement-wallet|url\(/.test(css));
assert.match(fs.readFileSync('sw.js','utf8'),/shell-fast-v\d+/);
console.log('PASS premium layer is selected-period-only for all 24 months, original 3D assets and status styles retained, other tabs unaffected.');
