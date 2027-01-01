const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('private-budget.js','utf8');
function section(a,b){const x=source.indexOf(a),y=source.indexOf(b,x+a.length);assert(x>=0&&y>x);return source.slice(x,y);}
class Field {
 constructor(v=''){this.value=v;this.disabled=false;this.label={hidden:false};this.options=[];this.textContent='';this.hidden=false;}
 closest(){return this.label;}
 replaceChildren(){this.options=[];this.value='';}
 add(option){this.options.push(option);if(this.options.length===1)this.value=option.value;}
}
class MockDialog {
 constructor(){
  this.form={elements:{month:new Field(),account:new Field(),entryMode:new Field('gross'),amount:new Field(),gross:new Field(),tax:new Field()}};
  const nodes=Object.fromEntries(['[type=submit]','[role=status]','[data-result]','[data-split]','[data-close]'].map(x=>[x,new Field()]));
  this.form.querySelector=s=>nodes[s];
  const attrs={};this.form.setAttribute=(k,v)=>attrs[k]=v;this.form.getAttribute=k=>attrs[k];this.form.removeAttribute=k=>delete attrs[k];
 }
 setAttribute(){} querySelector(s){assert.equal(s,'form');return this.form;}
 showModal(){this.open=true;} close(){this.open=false;this.onclose?.();} remove(){}
}
(async()=>{
 let dialog;
 const context=vm.createContext({console,Intl,Date,setTimeout,document:{createElement:()=>new MockDialog(),body:{append(d){dialog=d;}}},Option:class{constructor(label,value){this.label=label;this.value=value;}}});
 context.window=context;context.budgetViewerRole='owner';context.budgetYearFallback={};
 context.gate={hidden:true};context.token='mock-access';context.expires=Date.now()+600000;context.sessionValid=()=>true;
 context.testFileId='synthetic';context.navigator={onLine:true};context.requireSheetSession=issued=>assert.equal(issued,context.token);
 context.legacyAssignmentWrite=()=>false;
 const mount={replaceChildren(...nodes){dialog=nodes[0]||dialog;this.children=nodes;}};
 let lost=false;
 vm.runInContext(`
    const ids={'Podział odsetek TR':1638452912,'Lokaty i obligacje kr':22,'Wykonanie 2026':33,'Otwarcie sald 2027':44};
    const slot={TRRazem:{sheetId:1638452912,startRowIndex:2,endRowIndex:3,startColumnIndex:1,endColumnIndex:2},TREwa:{sheetId:1638452912,startRowIndex:2,endRowIndex:3,startColumnIndex:6,endColumnIndex:7}};
    const amounts={TRRazem:0,TREwa:0},due=15116;
    window.posts=[];window.saved=[];window.changeTotal=(key,n)=>{amounts[key]=n};
    window.portfolioRequest=async()=>({sheets:Object.entries(ids).map(([title,sheetId])=>({properties:{title,sheetId}})),namedRanges:[]});
    window.creditQuote=name=>"'"+name+"'";
    window.creditReplace=async()=>{throw Error('Legacy write route forbidden in inline form')};
    window.mockPost=async(range,from,to)=>{
      const key=Object.keys(slot).find(k=>JSON.stringify(slot[k])===JSON.stringify(range));
      if(!key)throw Error('wrong write cell '+JSON.stringify(range));
      if('='+amounts[key]+'/100'!==from)return false;
      posts.push([key,to]);amounts[key]=Number(to.slice(1).split('/')[0]);return true;
    };
    const number=n=>({effectiveValue:{numberValue:n}});
    const str=s=>({effectiveValue:{stringValue:s}});
    const input=key=>({...number(amounts[key]/100),userEnteredValue:{formulaValue:'='+amounts[key]+'/100'}});
    window.creditCells=async ranges=>{
      const dad=Math.min(due,amounts.TRRazem),own=amounts.TRRazem-dad;
      const closing=[10000000+amounts.TREwa,5817835+own,4618006+dad];
      const data={};
      const put=(name,row,col,values)=>{(data[name]??=[]).push({startRow:row-1,startColumn:col-1,rowData:values.map(v=>({values:v}))});};
      for(const range of ranges){
        const [tab,cell]=range.split('!');const name=tab.replace(/^'|'$/g,'');
        const b=[input('TRRazem'),number(46180.06),number(due/100),number(dad/100),number(own/100)];
        if(name==='Podział odsetek TR'&&cell==='A3')put(name,3,1,[[number(46357)]]);
        else if(name==='Podział odsetek TR'&&cell==='B1')put(name,1,2,[[str('Odsetki netto łącznie (zł)')]]);
        else if(name==='Podział odsetek TR'&&cell==='G1')put(name,1,7,[[str('Odsetki netto · TR Ewa (zł)')]]);
        else if(name==='Podział odsetek TR'&&cell==='A1:G3')put(name,1,1,[[str('Miesiąc'),str('Odsetki netto łącznie (zł)'),str(''),str(''),str(''),str(''),str('Odsetki netto · TR Ewa (zł)')],[],[number(46357),...b,input('TREwa')]]);
        else if(name==='Podział odsetek TR'&&cell==='B3')put(name,3,2,[[input('TRRazem')]]);
        else if(name==='Podział odsetek TR'&&cell==='B3:F3')put(name,3,2,[b]);
        else if(name==='Podział odsetek TR'&&cell==='B3:G3')put(name,3,2,[[...b,input('TREwa')]]);
        else if(name==='Podział odsetek TR'&&cell==='G3')put(name,3,7,[[input('TREwa')]]);
        else if(name==='Lokaty i obligacje kr'&&cell==='L30')put(name,30,12,[[number(closing[1]/100)]]);
        else if(name==='Lokaty i obligacje kr'&&cell==='X62')put(name,62,24,[[number(closing[2]/100)]]);
        else if(name==='Wykonanie 2026'&&cell==='U31')put(name,31,21,[[number(closing[0]/100)]]);
        else if(name==='Otwarcie sald 2027'&&cell==='A14:D16')put(name,14,1,['Trade Republic Ewy','Trade Republic moje','Trade Republic taty'].map((a,i)=>[str(a),str('PLN'),number(closing[i]),str('opening')]));
        else throw Error('unexpected '+range);
      }
      return Object.entries(data).map(([title,data])=>({properties:{title,sheetId:ids[title]},data}));
    };

 `+section('  function portfolioCents(', '  function openPortfolioEditor(')+section('  function r2Day(', '  function operationMonths(')+section('  async function openInterestForm(', '  async function readWalletEuroRows(')+section('  function decemberTradeInterestRequest(', '  async function portfolioRequest('),context);
 context.fetch=async(url,options)=>{
   assert.equal(url,'https://sheets.googleapis.com/v4/spreadsheets/synthetic:batchUpdate');
   const {requests}=JSON.parse(options.body);assert.equal(requests.length,1);const {range,find,replacement}=requests[0].findReplace;
   const ok=await context.mockPost(range,find,replacement);
   if(lost){lost=false;throw new Error('test lost response');}
   return {ok:true,json:async()=>({replies:[{findReplace:{occurrencesChanged:ok?1:0}}]})};
 };
 const range={sheetId:1638452912,startRowIndex:2,endRowIndex:3,startColumnIndex:1,endColumnIndex:2};
 const req=context.decemberTradeInterestRequest('TRRazem',range,'=0/100','=40000/100');
 const url='https://sheets.googleapis.com/v4/spreadsheets/synthetic:batchUpdate',permit={account:'TRRazem',range,from:'=0/100',to:'=40000/100',session:context.token};
 assert(context.decemberTradeInterestWrite(url,req,permit));
 await assert.rejects(context.sheetRequest(url,req),/Zapis wstrzymany/);
 await assert.rejects(context.sheetRequest(url,{...req,body:'{}'},null,permit),/Zapis wstrzymany/);
 assert.equal(context.decemberTradeInterestRequest('TRRazem',{...range,startRowIndex:1},'=0/100','=40000/100'),null);
 assert.equal(context.decemberTradeInterestRequest('TREwa',range,'=0/100','=40000/100'),null);
 assert.equal(context.decemberTradeInterestRequest('TRRazem',range,'=0/100','=SUM(1;2)'),null);
 context.budgetViewerRole='viewer';await assert.rejects(context.sheetRequest(url,req,null,permit),/Zapis wstrzymany/);context.budgetViewerRole='owner';
 assert(!context.decemberTradeInterestWrite(url,req,{...permit,session:'expired'}));assert.equal(context.posts.length,0);
 async function open(key){await context.openInterestForm(m=>context.saved.push(m),key,mount,()=>mount.replaceChildren());assert.equal(mount.children.length,1);return dialog.form;}
 function fill(form,value){form.elements.amount.value=value;form.elements.amount.oninput();}
 async function save(form){assert(!form.querySelector('[type=submit]').disabled,form.querySelector('[role=status]').textContent);await form.onsubmit({preventDefault(){}});}
 const preview=form=>form.querySelector('[data-split]').textContent;
 let form=await open('TRRazem');assert.equal(form.elements.month.value,'2026-12');
 fill(form,'400,00');assert.match(preview(form),/151,16.*248,84/);await save(form);assert.equal(mount.children.length,0);
 assert.match(context.saved.at(-1),/151,16.*248,84.*potwierdzone/);
 form=await open('TREwa');assert.equal(form.elements.account.value,'TREwa');fill(form,'205,11');
 assert.match(preview(form),/Dla Ewy: 205,11/);assert.doesNotMatch(preview(form),/Dla taty/);await save(form);assert.equal(mount.children.length,0);
 assert.match(context.saved.at(-1),/205,11.*potwierdzone/);
 form=await open('TREwa');assert.equal(form.elements.amount.value,'205,11');await save(form);assert.equal(mount.children.length,0);
 assert.deepEqual(JSON.parse(JSON.stringify(context.posts)),[['TRRazem','=40000/100'],['TREwa','=20511/100']]);
 form=await open('TREwa');context.changeTotal('TREwa',30000);fill(form,'500');await save(form);
 assert.match(form.querySelector('[role=status]').textContent,/zmieniła się/);assert.equal(context.posts.length,2);
 form.querySelector('[data-close]').onclick();
 form=await open('TRRazem');assert.equal(form.elements.amount.value,'400,00');fill(form,'100');assert.match(preview(form),/100,00.*0,00/);lost=true;await save(form);assert.equal(mount.children.length,0);
 assert.match(context.saved.at(-1),/100,00.*0,00.*potwierdzone/);
 console.log('PASS inline forms, actual guarded HTTP writer (simulated DOM and Sheets): December, separate owner split, correct closing/opening, correction and conflict protection');
 const mod=await import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync('budget-year-plan.js')).toString('base64'));
 const opening=[['Rachunek'],['Trade Republic Ewy','PLN',10020511,'Dec'],['Trade Republic moje','PLN',5842719,'Dec'],['Trade Republic taty','PLN',4633122,'Dec']];
 const journal=[['ID wiersza'],['test','test','MANUAL|test','2027-01-02','2027-01','TRANSFER','','','Trade Republic moje','Trade Republic Ewy',10000,'ZAKSIĘGOWANO','OK',10000,JSON.stringify({currency:'PLN',nativeCents:10000})]];
 const h=Array(19).fill('');h[0]='ID Gmail';h[17]='Data księgowania z maila';
 const out=mod.yearWallet(opening,journal,[h],[h],[1,2,3]).accounts;
 const one=label=>{const hits=out.filter(r=>r.name.startsWith(label+' ·'));assert.equal(hits.length,1);return hits[0].amount;};
 assert.equal(one('Trade Republic · Ewa'),100305.11);assert.equal(one('Trade Republic · moje środki'),58327.19);
 assert.equal(one('Trade Republic · środki taty'),46331.22);assert.equal(one('Trade Republic · razem'),104658.41);
 console.log('PASS 2027 opening roll-forward, journal movement applied once, no duplicate portfolio balance');
})().catch(err=>{console.error(err);process.exitCode=1});
