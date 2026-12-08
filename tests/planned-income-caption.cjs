const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync('private-budget.js','utf8');
function part(from,to){const i=src.indexOf(from),j=src.indexOf(to,i);assert(i>=0&&j>i);return src.slice(i,j);}
const data={year:2028,monthNumber:2,isCurrentMonth:true,wolneSrodki:1530};
const day=(Date.parse('2028-02-01')/86400000)+25569;
let values,reads=0;
const ctx=vm.createContext({Date,URLSearchParams,window:{budgetViewerRole:'owner'},token:'synthetic',expires:Infinity,testFileId:'fixture',
  fetch:async(url,req)=>{
    reads++;assert.equal(req.headers.Authorization,'Bearer synthetic');assert.equal(req.cache,'no-store');
    assert.deepEqual(new URL(url).searchParams.getAll('ranges'),["'T1 Wynagrodzenia'!C3","'T1 Wynagrodzenia'!C6",
      "'T1 Wynagrodzenia'!C16","'Wykonanie 2028'!D4","'Wykonanie 2028'!D49"]);
    return {ok:true,json:async()=>({valueRanges:values.map(v=>v==null?{}:{values:[[v]]})})};
  }});
vm.runInContext(part('  function r2Day(', '  function ikzeAddress(')+part('  const salaryForecasts=', '  window.budgetPlanApi'),ctx);
(async()=>{
  for(const role of ['owner','viewer']){
    ctx.window.budgetViewerRole=role;values=[day,null,310,day,1220];
    const snapshot={...data};const before=reads;
    assert.equal(await ctx.plannedSalary(snapshot),31000);assert.equal(await ctx.plannedSalary(snapshot),31000);assert.equal(reads-before,1);
    for(const changed of [[day,310,310,day,1220],[day,0,310,day,1220],[day,null,310,day,1200],[day-1,null,310,day,1220],
      [day,null,310,day-1,1220],[day,null,null,day,1220]]){
      values=changed;assert.equal(await ctx.plannedSalary({...snapshot}),0);
    }
  }
  const before=reads;
  assert.equal(await ctx.plannedSalary({...data,isClosedMonth:true}),0);
  ctx.window.budgetViewerRole=null;assert.equal(await ctx.plannedSalary({...data}),0);assert.equal(before,reads);
  console.log('PASS: both roles, matching worksheet and period, optional salary forecast, actual zero, stale dashboard, closed period and read reuse.');
})().catch(e=>{console.error(e);process.exitCode=1;});
