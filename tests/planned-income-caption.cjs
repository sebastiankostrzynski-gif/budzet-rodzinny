const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync('private-budget.js','utf8');
function part(from,to){const i=src.indexOf(from),j=src.indexOf(to,i);assert(i>=0&&j>i);return src.slice(i,j);}
const period='2028-02-01',day=Date.parse(period)/86400000+25569;
const marked='=D11-D26+N("BUDGET_OWN_TRANSFERS_NEUTRAL_V1")';
const legacy='=D11-D26-$D$44';
const cell=(row,v,formula)=>({startRow:row-1,rowData:[{values:[{effectiveValue:v==null?undefined:{numberValue:v},userEnteredValue:formula?{formulaValue:formula}:undefined}]}]});
let execution,salary,summaryPlan,summaryActual,reads=0;
const ctx=vm.createContext({Date,URLSearchParams,window:{budgetViewerRole:'owner'},token:'synthetic',expires:Infinity,testFileId:'fixture',
  fetch:async(url,req)=>{
    reads++;assert.equal(req.headers.Authorization,'Bearer synthetic');assert.equal(req.cache,'no-store');
    const ranges=new URL(url).searchParams.getAll('ranges');
    assert.deepEqual(ranges.slice(0,4),[4,26,44,49].map(row=>"'Wykonanie 2028'!D"+row));
    const sheets=[{properties:{title:'Wykonanie 2028'},data:execution}];
    assert(ranges.includes("'Budżet ogólny 2028'!D4:D39"));
    assert(ranges.includes("'Wykonanie 2028'!D4:D44"));
    if(summaryPlan){
      sheets.push({properties:{title:'Budżet ogólny 2028'},data:[{startRow:3,rowData:summaryPlan}]});
      sheets[0].data=[...execution,{startRow:3,rowData:summaryActual}];
    }
    const salaryRanges=ranges.filter(r=>r.includes('T1 Wynagrodzenia'));
    if(salaryRanges.length){
      assert.deepEqual(salaryRanges,[3,6,16].map(row=>"'T1 Wynagrodzenia'!C"+row));
      sheets.push({properties:{title:'T1 Wynagrodzenia'},data:salary});
    }
    return {ok:true,json:async()=>({sheets})};
  }});
vm.runInContext(part('  function r2Day(', '  function ikzeAddress(')+part('  async function verifyMonthlyFunds(', '  window.budgetPlanApi'),ctx);
const plan=vm.runInContext(fs.readFileSync('budget-plan.js','utf8')+'\nBudgetPlan',ctx);
const snapshot={year:2028,monthNumber:2,isCurrentMonth:true,isClosedMonth:false,wydatki:600};
(async()=>{
  for(const role of ['owner','viewer']){
    ctx.window.budgetViewerRole=role;
    for(const flow of [-225,0,190])for(const formula of [marked,legacy])for(const actual of [null,0,310]){
      const base=1220,forecast=actual==null?310:0;
      salary=[cell(3,day),cell(6,actual),cell(16,310)];
      execution=[cell(4,day),cell(26,600),cell(44,flow),cell(49,formula===legacy?base-flow:base,formula)];
      for(const remote of [base+forecast,base+forecast-flow]){
        const old={...snapshot,wolneSrodki:remote,financialFlows:{savings:flow}};
        const before=reads,value=await ctx.verifyMonthlyFunds(old);
        assert.equal(reads-before,1);assert.equal(value.fundsBasis.forecastCents,forecast*100);
        assert.equal(plan.baseCents(value),(base+forecast)*100);assert.equal(plan.canRestore(value),true);
        assert.equal(plan.canRestore(old),flow===0);
        // An older neutralizing client may read a snapshot written by the new version.
        assert.equal(Math.round((value.wolneSrodki+flow)*100),value.fundsBasis.cents);
      }
    }
  }
  ctx.window.budgetViewerRole='viewer';
  const data={...snapshot,wolneSrodki:1530,financialFlows:{savings:0}};
  salary=[cell(3,day),cell(6,null),cell(16,310)];
  for(const [date,spent,flow,base,formula] of [[day-1,600,0,1220,marked],[day,600,1,1220,marked],
    [day,600,0,1219,marked],[day,601,0,1220,marked],[day,600,0,1220,'=D11-D26'],
    [day,600,0,1220,legacy+'+N("BUDGET_OWN_TRANSFERS_NEUTRAL_V1")']]){
    execution=[cell(4,date),cell(26,spent),cell(44,flow),cell(49,base,formula)];
    assert.equal(await ctx.verifyMonthlyFunds(data),null);
  }
  execution=[cell(4,day),cell(26,600),cell(44,0),cell(49,1220,marked)];
  salary=[cell(3,day-1),cell(6,null),cell(16,310)];assert.equal(await ctx.verifyMonthlyFunds(data),null);
  const closed=await ctx.verifyMonthlyFunds({...data,wolneSrodki:1220,isCurrentMonth:false,isClosedMonth:true});
  assert.equal(closed.fundsBasis.forecastCents,0);assert.equal(plan.baseCents(closed),122000);
  summaryPlan=Array.from({length:36},()=>({values:[{}]}));
  summaryActual=Array.from({length:41},()=>({values:[{}]}));
  const set=(rows,n,value)=>rows[n-4]={values:[{effectiveValue:{numberValue:value}}]};
  for(const rows of [summaryPlan,summaryActual])set(rows,4,day);
  set(summaryPlan,5,1820);set(summaryPlan,14,1000);set(summaryPlan,26,1000);
  set(summaryActual,14,600);set(summaryActual,26,600);
  salary=[cell(3,day),cell(6,null),cell(16,310)];
  const fresh=await ctx.verifyMonthlyFunds(data);
  assert.equal(fresh.monthSummary.plannedExpenses,100000);
  assert.equal(fresh.monthSummary.remaining,40000);
  assert.equal(plan.monthOutlook(fresh).result,113000);
  console.log('PASS: old/new source and RPC cache, signed transfers, forecast with blank/zero/paid salary, history, both roles, formula and revision mismatches.');
})().catch(e=>{console.error(e);process.exitCode=1;});

