'use strict';

const BudgetPhoneClient = (() => {
  const build='fast-v56';
  const calendar = new Intl.DateTimeFormat('en-GB', {timeZone:'Europe/Warsaw', year:'numeric', month:'numeric'});
  function budgetPeriod(date = new Date()) {
    const parts = calendar.formatToParts(date);
    return {
      year: Number(parts.find(p => p.type === 'year').value),
      month: Number(parts.find(p => p.type === 'month').value)
    };
  }
  const expectedShell='budzet-rodzinny-shell-'+build;
  function start({isOwner,canReload,append}) {
    const workers=navigator.serviceWorker;
    let controller=workers?.controller, shell='', needsReload=false, reloading=false, checking=false, checkedAt=0;
    const session=crypto.randomUUID();
    const openedYear=budgetPeriod().year;
    let latest, timer, sending=false, previous='', sentAt=0, attemptedAt=0;
    const standalone=navigator.standalone===true || window.matchMedia('(display-mode: standalone)').matches;
    const ios=/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
    const client=(ios?'IOS_':'OTHER_')+(standalone?'PWA':'WEB');
    function safeReload() {
      if(!needsReload || reloading || document.hidden || !navigator.onLine || !canReload())return;
      reloading=true;location.reload();
    }
    function identify() {
      const current=workers?.controller;
      if(!current)return;
      const channel=new MessageChannel();
      const close=setTimeout(()=>channel.port1.close(),3000);
      channel.port1.onmessage=event=>{
        clearTimeout(close);channel.port1.close();
        if(current!==workers.controller || typeof event.data!=='string' || !/^budzet-rodzinny-shell-[\w-]{1,70}$/.test(event.data))return;
        shell=event.data;
        needsReload=shell!==expectedShell;
        safeReload();
      };
      try{current.postMessage('budget-shell-version',[channel.port2]);}catch{clearTimeout(close);channel.port1.close();}
    }
    let registration;
    async function check() {
      if(document.hidden)return;
      if(budgetPeriod().year!==openedYear)needsReload=true;
      safeReload();
      if(!workers || !navigator.onLine || checking || Date.now()-checkedAt<60000)return;
      checking=true;checkedAt=Date.now();
      try{
        registration ||= await workers.register('./sw.js',{updateViaCache:'none'});
        identify();
        await registration.update();
      }catch{/* Current shell remains usable offline. */}
      finally{checking=false;}
    }
    workers?.addEventListener('controllerchange',()=>{
      const next=workers.controller;
      if(controller && next!==controller)needsReload=true;
      controller=next;shell='';identify();
    });
    document.addEventListener('visibilitychange',check);
    for(const event of ['pageshow','online','focus'])window.addEventListener(event,check);
    setInterval(check,60000);
    check();
    function viewed(fields,signature,visible) {
      if(document.hidden || !visible() || !isOwner())return;
      latest={fields,signature:JSON.stringify(signature),visible};
      if(!timer && !sending)timer=setTimeout(send,Math.max(800,attemptedAt+15000-Date.now()));
    }
    async function send(){
      timer=null;
      const item=latest;
      if(!item || document.hidden || !item.visible() || !navigator.onLine || !isOwner() ||
         (previous===item.signature+shell && Date.now()-sentAt<15*60000))return;
      sending=true;attemptedAt=Date.now();
      const recordedShell=shell;
      try{
        await append([new Date().toISOString(),session,client,build,recordedShell,...item.fields]);
        previous=item.signature+recordedShell;sentAt=Date.now();
      }catch{/* Diagnostic delivery is independent from reading and posting expenses. */}
      finally{
        sending=false;
        if(latest!==item && latest && !timer)timer=setTimeout(send,15000);
      }
    }
    function queue(view,stamp,pending,history,panel) {
      if(!panel || !Number.isFinite(Date.parse(stamp)))return;
      const visible=()=>panel.isConnected && !panel.closest('[hidden]');
      const state=panel.dataset.state;
      const known=['difference','pending','ok'].includes(state);
      const hidden=document.body.classList.contains('amounts-hidden');
      const amounts=known && !hidden?[Number(panel.dataset.raw),Number(panel.dataset.explained),Number(panel.dataset.residual)]:['','',''];
      const stale=Date.now()-Date.parse(stamp)>15*60000;
      const status=stale?'STALE_QUEUE':hidden?'AMOUNTS_HIDDEN':known?'OK':String(state||'loading').toUpperCase();
      const fields=[view,stamp,pending??'',history??'',...amounts,known?panel.querySelector('time')?.dateTime||'':'','','','','',status];
      viewed(fields,[view,stamp,pending,history,...amounts,status],visible);
    }
    function wallet(accounts,stamp,status,list){
      const hidden=document.body.classList.contains('amounts-hidden');
      const money=re=>{
        const found=accounts.filter(r=>(r.currency||'PLN')==='PLN' && re.test(r.name));
        return !hidden && found.length===1 && Number.isFinite(found[0].amount)?Math.round(found[0].amount*100):'';
      };
      const amounts=[money(/^Konto główne(?: ·|$)/),money(/^Konto oszczędnościowe(?: ·|$)/),money(/^Karta kredytowa(?: ·|$)/)];
      const result=hidden?'AMOUNTS_HIDDEN':status;
      viewed(['SALDA','','','','','','','',...amounts,stamp||'',result],['SALDA',...amounts,result],()=>list.isConnected && !list.closest('[hidden]'));
    }
    function opened() {
      const selector={budget:['BUDŻET','#app #budget-refresh'],savings:['OSZCZĘDNOŚCI','#app .sav-wrap'],debts:['KREDYTY','#app .debt-wrap']};
      const tab=document.querySelector('.budget-tabs button.selected')?.dataset.tab;
      if(!selector[tab])return;
      const [view,query]=selector[tab], element=document.querySelector(query);
      if(!element)return;
      viewed([view,...Array(11).fill(''),'OPEN'],[view],()=>element.isConnected && element.getClientRects().length>0);
    }
    return {queue,wallet,opened};
  }
  return {start,budgetPeriod};
})();

