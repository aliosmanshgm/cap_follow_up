(function(){
  'use strict';
  const AREAS=['LEG','ORG','PEL','OPS','AIR','AIG','ANS','AGA'];
  const levels=[60,70,80,90,100],values=v=>Array.isArray(v)?v:Object.values(v||{});
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pct=v=>v===null||v===undefined?'—':`%${Number(v).toLocaleString('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
  const phase=s=>({final:'Nihai',draft:'Taslak',working:'Çalışma',pending:'Sonuç bekleniyor'})[s.phase]||'Taslak';
  function day(value){
    if(typeof window.parseDateObj==='function'){const d=window.parseDateObj(value);if(d instanceof Date&&!isNaN(d))return d;}
    const text=String(value||'').trim(),iso=text.match(/^(\d{4})-(\d{2})-(\d{2})$/),local=text.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
    if(!iso&&!local)return null;const year=Number(iso?iso[1]:local[3]),month=Number(iso?iso[2]:local[2]),date=Number(iso?iso[3]:local[1]),d=new Date(year,month-1,date,12);
    return d.getFullYear()===year&&d.getMonth()===month-1&&d.getDate()===date?d:null;
  }
  function build(input){
    const model=window.DashboardOverview.build(input),index=window.DashboardOverview.indexStates(model.current.data),groups=new Map();
    for(const row of model.cap.rows){
      if(!window.CapCurrentSource.usable(row))continue;
      const id=window.DashboardOverview.findState(index,row,input.master);if(!id)continue;
      if(!groups.has(id))groups.set(id,[]);groups.get(id).push(row);
    }
    const baseline=model.baseline,stages=model.stages.filter(s=>s.stageId!=='baseline:'+baseline.event?.id&&!s.relatedIds?.includes(baseline.event?.id));
    const rows=['Overall',...AREAS].map(area=>{
      const current=model.current.metrics[area],projection=model.referenceProjection[area],ready=[],scheduled=[],undated=[];
      for(const [id,state] of index.rows){
        if(state.status!=='NS'||state.applicable===false||area!=='Overall'&&state.area!==area)continue;
        const actions=groups.get(id)||[];if(!actions.length)continue;
        const key=String(state.conceptId||state.pqConceptId||`${state.area}__${state.pq}`).replace(/[.#$\[\]\/]/g,'_').replace(/\s+/g,'_');
        if(actions.every(window.CapCurrentSource.completed)){if(input.readiness?.[key]?.planningStatus!=='hold')ready.push(state.pq);else undated.push(state.pq);continue;}
        const dates=actions.filter(r=>!window.CapCurrentSource.completed(r)).map(r=>day(r.estDate));
        if(dates.length&&dates.every(Boolean))scheduled.push({pq:state.pq,date:new Date(Math.max(...dates.map(Number)))});else undated.push(state.pq);
      }
      scheduled.sort((a,b)=>a.date-b.date);
      const goals=levels.map(level=>{
        if(current.ei!==null&&current.ei>=level)return{label:'Resmî kayıtta sağlandı',note:model.current.name||'',kind:'official'};
        if(projection?.theoreticalEI===null||projection?.theoreticalEI===undefined)return{label:'Hesaplanamıyor',note:projection?.reason||'Resmî PQ kaynağı gerekli',kind:'missing'};
        const need=Math.ceil(level/100*current.applicable)-current.satisfactory;
        if(ready.length>=need)return{label:'CAP hazır',note:'ICAO validasyonu bekleniyor',kind:'candidate'};
        const event=scheduled[need-ready.length-1];
        if(event)return{label:event.date.toLocaleDateString('tr-TR'),note:`CAP planı · PQ ${event.pq}${event.date<new Date()?' · Termin geçti':''}`,kind:'planned'};
        return{label:projection.theoreticalEI>=level?'Tarih eksik':'CAP kapsamı yetersiz',note:projection.theoreticalEI>=level?`${undated.length} PQ tarihsiz`:`Teorik tavan ${pct(projection.theoreticalEI)}`,kind:'missing'};
      });
      return{area,current,projection,goals,ready,scheduled,undated};
    });
    return{model,baseline,stages,rows};
  }
  function collect(){return {...window.DashboardOverview.collect(),capAsOf:''};}
  function metric(m,note=''){const caption=note||(m&&m.satisfactory!==null&&m.applicable!==null?`${m.satisfactory}/${m.applicable} PQ`:'');return `<b>${pct(m?.ei)}</b><small>${esc(caption)}</small>`;}
  function selectedRows(data){const selected=typeof window.getCheckedValues==='function'?window.getCheckedValues('areaFilterList'):['all'];return data.rows.filter(r=>r.area==='Overall'||selected.includes('all')||selected.includes(r.area));}
  function render(){
    const head=document.getElementById('milestoneHeaderRow'),body=document.getElementById('milestoneTableBody');if(!head||!body)return;
    const data=build(collect());
    head.innerHTML='<th>Denetim alanı</th><th>CMAA · Başlangıç</th>'+data.stages.map(s=>`<th>${esc(s.type||s.name)}<small>${esc(phase(s))} · ${esc(s.date)}</small></th>`).join('')+'<th>Resmî EI</th><th>CAP adayları dahil</th><th>Teorik tavan</th>'+levels.map(l=>`<th>%${l} hedefi<small>CAP + validasyon varsayımı</small></th>`).join('');
    body.innerHTML=selectedRows(data).map(r=>`<tr class="${r.area==='Overall'?'ms-global-row':''}"><td>${r.area==='Overall'?'TÜRKİYE GENELİ':r.area}</td><td>${metric(data.baseline.metrics[r.area],data.baseline.event?.assessmentDate||'')}</td>${data.stages.map(s=>`<td class="goal-stage ${s.phase}">${metric(s.metrics[r.area],s.cells?.[r.area]?.inScope===false?'Valide edilmedi':phase(s))}</td>`).join('')}<td>${metric(r.current,data.model.current.name)}</td><td>${pct(r.projection?.candidateEI)}<small>${r.projection?.candidateCount||0} aday PQ</small></td><td>${pct(r.projection?.theoreticalEI)}<small>${esc(r.projection?.reason||`${r.projection?.theoreticalCount||0} CAP’lı NS · ${r.projection?.uncoveredCount??'—'} PQ için adım yok`)}</small></td>${r.goals.map(g=>`<td class="goal-${g.kind}"><b>${esc(g.label)}</b><small>${esc(g.note)}</small></td>`).join('')}</tr>`).join('');
    document.getElementById('milestoneTable').style.minWidth=`${1200+data.stages.length*135}px`;
  }
  function exportRows(){const data=build(collect());return selectedRows(data).map(r=>{
    const out={'Denetim alanı':r.area==='Overall'?'TÜRKİYE GENELİ':r.area,'CMAA · Başlangıç':pct(data.baseline.metrics[r.area].ei)};
    for(const s of data.stages)out[`${s.type||s.name} · ${phase(s)} · ${s.date}`]=pct(s.metrics[r.area].ei)+(s.cells?.[r.area]?.inScope===false?' · Valide edilmedi':'');
    out['Resmî EI']=pct(r.current.ei);out['CAP adayları dahil']=pct(r.projection?.candidateEI);out['Teorik tavan']=pct(r.projection?.theoreticalEI);out['CAP adımı olmayan NS PQ']=r.projection?.uncoveredCount??'—';
    levels.forEach((level,i)=>out[`%${level} hedefi`]=r.goals[i].label+' · '+r.goals[i].note);return out;
  });}
  function gaps(){return selectedRows(build(collect())).flatMap(r=>r.goals.map((g,i)=>({Kapsam:r.area,Hedef:`%${levels[i]}`,Durum:g.label,'Kaynak / Gerekçe':g.note})).filter((g,i)=>r.goals[i].kind==='missing'));}
  function contributions(){return selectedRows(build(collect())).filter(r=>r.area!=='Overall').flatMap(r=>[...r.ready.map(pq=>({Alan:r.area,PQ:pq,Durum:'CAP hazır · Validasyon bekleniyor'})),...r.scheduled.map(e=>({Alan:r.area,PQ:e.pq,Durum:'CAP planı',Tarih:e.date.toLocaleDateString('tr-TR')})),...r.undated.map(pq=>({Alan:r.area,PQ:pq,Durum:'Tarih eksik / beklemede'}))]);}
  function simulate(byDate=false){
    const area=document.getElementById(byDate?'dateSimAreaSelect':'simAreaSelect').value,data=build(collect()),row=data.rows.find(r=>r.area===(area==='GLOBAL'?'Overall':area)),el=document.getElementById(byDate?'dateSimResult':'simResult');el.style.display='block';
    if(!row||row.projection?.theoreticalEI==null){el.textContent='Hesaplanamıyor · '+(row?.projection?.reason||'Resmî PQ kaynağı eksik');return;}
    if(byDate){const target=day(document.getElementById('dateSimTargetDate').value);if(!target){el.textContent='Geçerli bir tarih girin.';return;}const added=row.ready.length+row.scheduled.filter(e=>e.date<=target).length;
      el.textContent=`CAP ve başarılı validasyon varsayımıyla ${target.toLocaleDateString('tr-TR')} EI projeksiyonu ${pct(100*Math.min(row.current.applicable,row.current.satisfactory+added)/row.current.applicable)}. Resmî EI ${pct(row.current.ei)}. ${row.undated.length} PQ için tarih eksik / beklemede.`;
    }else{const target=Number(document.getElementById('simTargetSelect').value),needed=Math.max(0,Math.ceil(target/100*row.current.applicable)-row.current.satisfactory);el.textContent=`Resmî EI ${pct(row.current.ei)}. %${target} hedefi için ${needed} ilave PQ'nun ICAO tarafından Satisfactory olarak doğrulanması gerekir. CAP kapsamının teorik tavanı ${pct(row.projection.theoreticalEI)}.`;}
  }
  function gapDialog(){const rows=gaps(),el=document.getElementById('gapModalBody');el.innerHTML=rows.length?rows.map(r=>`<p><b>${esc(r.Kapsam)} · ${esc(r.Hedef)}</b> ${esc(r.Durum)}<br>${esc(r['Kaynak / Gerekçe'])}</p>`).join(''):'Mevcut CAP kapsamı hedefler için yeterlidir. Gerçek EI, ICAO validasyonuyla güncellenir.';document.getElementById('gapModal').style.display='block';}
  function pdf(){const rows=exportRows(),doc={title:'Genel ve Alan Bazında Hedefler',info:{preparedBy:'Sivil Havacılık Genel Müdürlüğü',date:new Date().toLocaleDateString('tr-TR'),summary:'Ziyaret aşamaları statüleriyle gösterilmiştir. Hedef tarihleri CAP ve başarılı validasyon varsayımına dayanır.'},blocks:rows.flatMap(row=>[{kind:'heading',text:row['Denetim alanı']},{kind:'table',headers:['Gösterge','Değer'],rows:Object.entries(row),weights:[1,2]}])};return window.InfoNote.pdf({...doc,fileName:'Hedef_Tablolari_EI.pdf'});}
  function closedRows(areas,input=collect()){
    const data=window.DashboardOverview.build(input),before=window.DashboardOverview.indexStates(data.baseline.data),after=window.DashboardOverview.indexStates(data.current.data),out=[];
    for(const state of after.rows.values()){
      if(state.status!=='S'||areas&&!areas.includes(state.area))continue;
      const id=window.DashboardOverview.findState(before,state,input.master);
      if(id&&before.rows.get(id)?.status==='NS')out.push({PQ:state.pq,Alan:state.area,'Önceki sonuç':'Not Satisfactory','Resmî sonuç':'Satisfactory',Kaynak:data.current.name,Tarih:data.current.date});
    }
    return out;
  }
  function decorateStrategic(rows,areas,targetDate,capRows,input=collect()){
    const data=build({...input,capRows,capAsOf:''}),closed=closedRows(areas,input),closedKnown=window.DashboardOverview.indexStates(data.baseline.data).rows.size>0&&window.DashboardOverview.indexStates(data.model.current.data).rows.size>0,targetEnd=new Date(targetDate);targetEnd.setHours(23,59,59,999);
    for(const row of rows){
      const selected=data.rows.filter(r=>r.area!=='Overall'&&(AREAS.includes(row.Kapsam)?r.area===row.Kapsam:areas.includes(r.area)));
      const metrics=selected.map(r=>r.current),baseline=selected.map(r=>data.baseline.metrics[r.area]);
      const known=metrics.length&&metrics.every(m=>m.applicable!==null&&m.satisfactory!==null&&m.reliable!==false&&m.consistent);
      const total=metrics.reduce((n,m)=>n+(m.applicable||0),0),sat=metrics.reduce((n,m)=>n+(m.satisfactory||0),0);
      const baseKnown=baseline.length&&baseline.every(m=>m.applicable!==null&&m.satisfactory!==null&&m.reliable!==false),baseTotal=baseline.reduce((n,m)=>n+(m.applicable||0),0),baseSat=baseline.reduce((n,m)=>n+(m.satisfactory||0),0);
      const active=selected.filter(r=>r.current.applicable>0),projectable=known&&active.every(r=>r.projection?.theoreticalEI!=null);
      const dateCount=active.reduce((n,r)=>n+r.ready.length+r.scheduled.filter(e=>e.date<=targetEnd).length,0),theoretical=active.reduce((n,r)=>n+(r.projection?.theoreticalCount||0),0);
      row['Uygulanabilir Toplam PQ']=known?total:'—';row['CMAA Satisfactory']=baseKnown?baseSat:'—';row['CMAA EI']=pct(baseKnown&&baseTotal?100*baseSat/baseTotal:null);
      row['ICAO Validasyon Satisfactory']=known?sat:'—';row['Resmî EI']=pct(known&&total?100*sat/total:null);
      row['Resmî Açık Bulgu']=known?metrics.reduce((n,m)=>n+(m.notSatisfactory||0),0):'—';
      row['Resmî Kapalı PQ']=closedKnown?closed.filter(p=>!AREAS.includes(row.Kapsam)||p.Alan===row.Kapsam).length:'—';
      row['Seçili Tarihe Kadar Toplam Kapanış Beklentisi']=projectable?dateCount:'—';
      row['Seçili Tarihe Kadar Ek Kapanabilecek PQ']=projectable?dateCount-active.reduce((n,r)=>n+r.ready.length,0):'—';
      row['Seçili Tarih EI']=pct(projectable&&total?100*Math.min(total,sat+dateCount)/total:null);
      row['Tüm CAP Potansiyel EI']=pct(projectable&&total?100*Math.min(total,sat+theoretical)/total:null);
    }
    return rows;
  }
  window.EiGoals={build,render,exportRows,gaps,contributions,simulate,gapDialog,pdf,decorateStrategic,closedRows};
})();
