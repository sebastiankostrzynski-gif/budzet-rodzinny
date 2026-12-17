const fs=require('node:fs'),vm=require('node:vm'),a=require('node:assert/strict');
const h=fs.readFileSync('index.html','utf8'),p=fs.readFileSync('private-budget.js','utf8');
function part(s,start,end){const i=s.indexOf(start),j=s.indexOf(end,i);a(i>=0&&j>i);return s.slice(i,j)}
const calls=[],seen=[],stored=[];
const c=vm.createContext({monthReadVersion_:0,monthInflight:{},monthCacheKey:(y,m)=>y+'-'+m,
 adoptSnapshotMetadata_(){},setCachedMonth:d=>stored.push(d),budgetApi:{script:{get run(){
  let ok;return {withSuccessHandler(f){ok=f;return this},withFailureHandler(){return this},getBudgetDataFresh(){calls.push(ok)},getBudgetData(){calls.push(ok)}};
 }}}});
vm.runInContext(part(h,'    function fetchMonthData(','    function preloadMonth('),c);
c.fetchMonthDataFresh_(2026,12,d=>seen.push(d),e=>seen.push(e.superseded));
c.monthReadVersion_++;
c.fetchMonthDataFresh_(2026,12,d=>seen.push(d),()=>a.fail());
calls[1]('new');calls[0]('old');a.deepEqual(stored,['new']);a.deepEqual(seen,['new',true]);
c.fetchMonthData(2026,12,d=>seen.push(d));c.monthReadVersion_++;calls[2]('stale');calls[3]('current');a.deepEqual(stored,['new','current']);
const picker=vm.runInNewContext(fs.readFileSync('budget-picker.js','utf8')+';BudgetPicker');
const items=Array.from({length:170},(_,i)=>({key:String(i),date:'2026-12-01',accountLabel:'R1',currency:'PLN',amountCents:7050,description:i===169?'Mikołajki':'Sklep',postedEvidence:{status:'OK'}}));
class El{constructor(tag,text){this.tag=tag;this.textContent=text;this.children=[];this.dataset={};this.style={};this.isConnected=true}
append(...nodes){this.children.push(...nodes)}replaceChildren(){this.children=[]}setAttribute(){}querySelectorAll(){return this.children.filter(n=>n.tag==='article')}focus(){}}
const make=(t,s)=>new El(t,s),list=new El(),state={rows:items,pending:[],data:{existingRows:[]},byKey:new Map(),incomeCommands:new Map()};
const m=vm.createContext({BudgetPicker:picker,make,list,root:new El(),state,pendingTab:new El(),historyTab:new El(),historySearch:new El('input',''),history:true,income:false,queueMicrotask(){},reportView(){},progress(){},renderBankAlertArchive(){},renderCardReviews(){},tradeFundingPanel:()=>new El(),pendingPostings:()=>[]});
vm.runInContext(part(p,'      function render(keepEditors=false)','      function renderCardCredit('),m);
m.render();a.equal(list.querySelectorAll().length,25);a.equal(m.historyTab.textContent,'Historia · 170');
for(const n of [50,75,100,125,150,170]){list.children.at(-1).onclick();a.equal(list.querySelectorAll().length,n)}
m.historySearch.value='70,50 mikolajki';m.render();a.equal(list.querySelectorAll().length,1);a.equal(list.querySelectorAll()[0].children[0].textContent,'Mikołajki');
m.income=true;a(m.historyMatches({merchant:'Pracodawca',account:'R2',amountCents:145600,decision:{description:'Premia'}},'premia r2 1456,00'));
a(!m.historyMatches({merchant:'Pracodawca',account:'R2',amountCents:145600},'R1'));
console.log('PASS 170 rows, 25 first cards, all pages, multiword search in both directions, out-of-order reads rejected');
