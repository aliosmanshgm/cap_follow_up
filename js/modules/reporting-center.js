(function(){
  'use strict';

  const DEFAULT_TITLE={executive:'USOAP CMA Yönetim Brifingi',icao:'Türkiye – USOAP CMA Technical Status Package',validation:'Validasyon ve Ziyaret Hazırlık Paketi',weekly:'USOAP CMA Haftalık İç Yönetim Takibi'};
  const AREAS=['LEG','ORG','PEL','OPS','AIR','AIG','ANS','AGA'];
  const STORAGE_KEY='usoap_reporting_center_v15';
  const PROFILES={
    executive:{icon:'🏛️',label:'Yönetici / Bakanlık Brifingi',short:'Yönetici',description:'Resmî EI, dönemsel değişim, alan durumu, validasyon potansiyeli ve öncelikli yönetim konuları.'},
    icao:{icon:'🌐',label:'ICAO Teknik Durum Paketi',short:'ICAO Teknik',description:'Assessment Event, EI Snapshot, PQ sürümü, denominator, valide PQ izi, CAP/validasyon ve kaynak-provenance.'},
    validation:{icon:'🎯',label:'Validasyon / Ziyaret Hazırlık Paketi',short:'Validasyon',description:'Hedef ziyaret kapsamı, aday PQ’lar, kanıt hazırlığı, CAP adımları, açık takipler ve belge indeksi.'},
    weekly:{icon:'📋',label:'İç Yönetim / Haftalık Takip',short:'Haftalık',description:'Geciken ve yaklaşan işler, sorumlu birimler, validasyon hazırlığı, ziyaretler, veri bütünlüğü ve son belgeler.'}
  };

  const defaults=()=>({profile:'executive',area:'ALL',visitId:'',visitSource:'saved',recipient:'',preparedBy:'Sivil Havacılık Genel Müdürlüğü',summary:'',capAsOf:'',includeDraft:false,includeProjection:true,includeIntegrity:true,includeDocuments:true,reportDate:new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Istanbul'}),title:'',notes:''});
  let state=defaults();
  let lastModel=null;

  function esc(v){return String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));}
  function text(v){return String(v??'').replace(/\s+/g,' ').trim();}
  function num(v){return v==null||String(v).trim()===''||!Number.isFinite(Number(v))?null:Number(v);}
  function pct(v){const n=num(v);return n===null?'–':`%${n.toLocaleString('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2})}`;}
  function delta(v){const n=num(v);return n===null?'–':`${n>0?'+':''}${n.toLocaleString('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2})} puan`;}
  function arr(v){return Array.isArray(v)?v:Object.values(v||{});}
  function dateValue(v){if(!v)return null;const d=new Date(String(v).length===10?String(v)+'T00:00:00':v);return isNaN(d)?null:d;}
  function dateLabel(v){const d=dateValue(v);return d?d.toLocaleDateString('tr-TR',{day:'2-digit',month:'short',year:'numeric'}):(v||'–');}
  function eventDate(r){return String(r&&r.assessmentDate||r&&r.endDate||r&&r.startDate||'');}
  function eventName(r){return text(r&&r.name||r&&r.type||'ICAO Değerlendirmesi');}
  function profile(){return PROFILES[state.profile]||PROFILES.executive;}
  function visitName(v){return text(v&&v.visitName||v&&v.title||v&&v.name||'Adsız ziyaret');}
  function visitStatus(v){const s=String(v&&v.status||'planned');return ({planned:'Planlandı',active:'Devam ediyor',in_progress:'Devam ediyor',follow_up:'Takipte',completed:'Tamamlandı',cancelled:'İptal'})[s]||s;}
  function areaPass(area){return state.area==='ALL'||String(area||'').toUpperCase()===state.area;}
  function usableCapStep(r){if(!r)return false;try{if(typeof window.isUsableCapStep==='function')return !!window.isUsableCapStep(r);}catch(_){}return !!text(r.step||r.action);}
  function stepStatus(r){try{if(typeof window.getStatus==='function')return window.getStatus(r)||{};}catch(_){}if(window.CapCurrentSource.completed(r))return{type:'done',label:'Tamamlandı'};const d=dateValue(r&&r.estDate);if(d&&d<new Date())return{type:'late',label:'Gecikmiş'};return{type:'pending',label:'Bekliyor'};}

  function loadState(){try{const raw=JSON.parse(localStorage.getItem(STORAGE_KEY)||'{}');state={...state,...raw};}catch(_){}}
  function saveState(){try{localStorage.setItem(STORAGE_KEY,JSON.stringify(state));}catch(_){}}

  function source(){try{return typeof window.getSystemIntegritySourceSnapshot==='function'?window.getSystemIntegritySourceSnapshot():{};}catch(_){return{};}}
  function assessment(){try{return typeof window.getAssessmentImpactModel==='function'?window.getAssessmentImpactModel():{rows:[],periods:[],candidates:{rows:[]},pending:[],areaCurrent:[]};}catch(_){return{rows:[],periods:[],candidates:{rows:[]},pending:[],areaCurrent:[]};}}
  function integrity(){if(!state.includeIntegrity)return null;try{return typeof window.buildSystemIntegrityModel==='function'?window.buildSystemIntegrityModel({silent:true}):null;}catch(_){return null;}}
  function documents(){if(!state.includeDocuments)return[];try{return window.ICADriveDocuments&&typeof window.ICADriveDocuments.allRecords==='function'?window.ICADriveDocuments.allRecords():[];}catch(_){return[];}}

  function buildCapModel(src){
    const master=src.pqMasterData||{};
    const selection=window.CapCurrentSource.select(arr(src.rawData),master,state.capAsOf);
    const raw=selection.rows.filter(r=>areaPass(window.CapCurrentSource.areaOf(r,master)));
    const groups={};raw.filter(usableCapStep).forEach(r=>{const pq=String(r.pq||'');if(!pq)return;(groups[pq]||(groups[pq]=[])).push(r);});
    const pqRows=Object.entries(groups).map(([pq,steps])=>{
      const m=master[pq]||{},statuses=steps.map(stepStatus),done=statuses.filter(s=>s.type==='done').length,late=statuses.filter(s=>s.type==='late').length;
      const dates=steps.map(x=>dateValue(x.estDate)).filter(Boolean).sort((a,b)=>a-b);
      return{pq,area:window.CapCurrentSource.areaOf(steps[0],master),ce:m.ce||'',owner:m.sorumlu||'',steps:steps.length,done,late,complete:steps.length>0&&done===steps.length,nextDate:dates[0]||null,master:m};
    }).sort((a,b)=>a.area.localeCompare(b.area,'tr')||a.pq.localeCompare(b.pq,'tr',{numeric:true}));
    return{
      selection,raw,groups,pqRows,totalPq:pqRows.length,completedPq:pqRows.filter(x=>x.complete).length,openPq:pqRows.filter(x=>!x.complete).length,
      totalSteps:pqRows.reduce((s,x)=>s+x.steps,0),doneSteps:pqRows.reduce((s,x)=>s+x.done,0),lateSteps:pqRows.reduce((s,x)=>s+x.late,0),
      overdue:pqRows.filter(x=>x.late>0).sort((a,b)=>b.late-a.late||a.pq.localeCompare(b.pq,'tr',{numeric:true})),
      completed:pqRows.filter(x=>x.complete)
    };
  }


  function buildModel(){
    const src=source(), analysis=assessment(), cap=buildCapModel(src);
    const visits=arr(src.visits).filter(v=>v&&!v.isDeleted&&v.active!==false&&arr(v.areas).some(areaPass))
      .sort((a,b)=>String(a.plannedStart||'').localeCompare(String(b.plannedStart||'')));
    const selectedVisit=visits.find(v=>String(v.id)===state.visitId)||null;
    const scopedVisits=state.visitId?(selectedVisit?[selectedVisit]:[]):visits;
    const candidates=arr(window.getValidationCandidateRows?.(cap.selection.rows)??analysis.candidates?.rows)
      .filter(r=>areaPass(r.area)&&(!state.visitId||String(r.targetVisitId||'')===state.visitId));
    const documentsInScope=arr(documents()).filter(d=>areaPass(d.area)&&(!state.visitId||String(d.visitId||'')===state.visitId));
    const officialRows=arr(analysis.rows).filter((r,i)=>!i||state.area==='ALL'||arr(r.scopeAreas||r.snapshot?.scopeAreas).includes(state.area));
    const dashboardInput=window.DashboardOverview?.collect();
    const dash=dashboardInput?window.DashboardOverview.build({...dashboardInput,capAsOf:state.capAsOf}):null;
    const official=dash?.current;
    const area=state.area==='ALL'?'Overall':state.area;
    const officialEi=official?official.metrics[area]?.ei:num(state.area==='ALL'?analysis.latestEi:arr(analysis.areaCurrent).find(a=>a.area===area)?.value);
    const firstEi=dash?dash.baseline.metrics[area]?.ei:num(state.area==='ALL'?analysis.firstEi:null);
    const visitStage=selectedVisit?dash?.stages.find(s=>s.visitId===selectedVisit.id):null;
    const selectableStage=visitStage||(!state.visitId?dash?.selectedStage:null);
    const resultStage=selectableStage&&(selectableStage.phase==='final'||state.includeDraft&&['draft','working'].includes(selectableStage.phase))?selectableStage:null;
    // A selected visit keeps its own stage. The official reference remains independent of draft PQ results.
    const projectionDash=resultStage&&dash?.selectedStage!==resultStage
      ?window.DashboardOverview.build({...dashboardInput,capAsOf:state.capAsOf,stageId:resultStage.stageId}):dash;
    const projection=resultStage?projectionDash?.projection:dash?.referenceProjection;
    const areaRows=AREAS.filter(areaPass).map(area=>{
      const cur=arr(analysis.areaCurrent).find(x=>x.area===area), metric=official?official.metrics[area]?.ei:num(cur?.value);
      const pqRows=cap.pqRows.filter(r=>r.area===area);
      return [area,pct(metric),...resultStage?[pct(resultStage.metrics[area]?.ei),resultStage.cells?.[area]?.inScope===false?'Valide edilmedi':'—']:[],pqRows.length,pqRows.filter(r=>r.complete).length,pqRows.reduce((n,r)=>n+r.late,0)];
    });
    const scopedItems=(items,visitId)=>arr(items).filter(x=>{
      const pq=x.pq||x.source?.pq;
      const area=x.area||x.source?.targetSnapshot?.area||x.source?.area||(pq?window.CapCurrentSource.areaOf({pq},src.pqMasterData):'');
      return String(x.visitId||'')===String(visitId)&&(!area||areaPass(area));
    });
    const target=selectedVisit;
    const visitScope=window.buildVisitReportScope(target,state.profile==='validation'?state.visitSource:'saved',{includeCurrentPqSteps:true});
    const targetPqs=arr(visitScope.pqs).filter(p=>p&&areaPass(p.area||src.pqMasterData?.[p.pq]?.alan));
    const targetSteps=arr(visitScope.steps).filter(p=>p&&areaPass(p.area||src.pqMasterData?.[p.pq]?.alan||targetPqs.find(q=>q.pq===p.pq)?.area));
    return {generatedAt:new Date().toISOString(),cap,candidates,docs:documentsInScope,integrity:integrity(),firstEi,latestEi:num(officialEi),official,
      officialRows,areaRows,area,visits:scopedVisits,selectedVisit,visitScope,targetPqs,targetSteps,resultStage,projection,
      pending:state.includeDraft?arr(analysis.pending).filter(r=>(!state.visitId||String(r.linkedVisitId||r.snapshot?.linkedVisitId||'')===state.visitId)&&(state.area==='ALL'||arr(r.scopeAreas||r.snapshot?.scopeAreas).includes(state.area))):[],
      validatedPqs:arr(analysis.periods).flatMap(p=>arr(p.pqChanges).map(x=>({...x,assessment:eventName(p.curr),assessmentDate:eventDate(p.curr)})))
        .filter(p=>areaPass(p.area)&&(!state.visitId||String(p.visitId||'')===state.visitId)),
      follow:target?scopedItems(window.getAllVisitFollowUpItems?.(),target.id):[],
      consultations:target?scopedItems(window.getAllVisitConsultationItems?.(),target.id):[],
    };
  }

  function buildDocument(m){
    const selectedProfile=state.profile, technical=selectedProfile==='icao';
    const label=(tr,en)=>technical?en:tr;
    const scope=state.area==='ALL'?label('Tüm alanlar','All audit areas'):state.area;
    const phase=s=>s.phase==='final'?label('Nihai','Final'):s.phase==='draft'?label('Taslak','Draft'):label('Çalışma','Working');
    const resultDescription=m.resultStage?`${m.resultStage.name} · ${phase(m.resultStage)}`:'—';
    const subtitle=[`${label('Rapor tarihi','Report date')} ${state.reportDate}`,scope,m.selectedVisit?visitName(m.selectedVisit):''].filter(Boolean).join(' · ');
    const blocks=[];
    const addTable=(title,sheet,headers,rows,weights=headers.map(()=>1))=>{
      blocks.push({kind:'heading',text:title});
      blocks.push(rows.length?{kind:'table',title,sheet,headers,rows,weights}:{kind:'paragraph',sheet,text:label('Kayıt bulunamadı.','No records found.')});
    };
    const context=[
      [label('Rapor profili','Report profile'),profile().label],[label('Rapor tarihi','Report date'),state.reportDate],
      [label('Denetim alanı','Audit area'),scope],[label('CAP kaynak tarihi','CAP source date'),state.capAsOf||label('Her alanın en güncel kaynağı','Latest source per area')],
      [label('Hedef ziyaret','Target visit'),m.selectedVisit?visitName(m.selectedVisit):'—'],
      [label('Ziyaret aşaması','Visit stage'),resultDescription],
      ...(m.selectedVisit&&selectedProfile==='validation'?[[label('Ziyaret kapsam kaynağı','Visit scope source'),m.visitScope.label],
        [label('Kapsam kayıt tarihi','Scope saved at'),m.visitScope.date||'—']]:[]),
      [label('Sonuç kapsamı','Result scope'),state.includeDraft?label('Nihai ve ayrı gösterilen taslak/geçici','Final and separately listed draft/provisional'):label('Nihai','Final')]
    ];
    addTable(label('Rapor bağlamı','Report context'),'Rapor_Baglami',[label('Alan','Field'),label('Değer','Value')],context,[1,2]);
    const summary=[
      [label('Kayıtlı resmî EI','Registered official EI'),pct(m.latestEi)],
      [label('Resmî referans','Official reference'),[m.official?.name,m.official?.date].filter(Boolean).join(' · ')||'—'],
      [label('CMAA başlangıç EI','CMAA baseline EI'),pct(m.firstEi)],
      [label('CMAA başlangıcından fark','Change from CMAA baseline'),delta(m.latestEi===null||num(m.firstEi)===null?null:m.latestEi-m.firstEi)],
      ...(m.resultStage?[[label('Ziyaret aşaması sonrası EI','EI after visit stage'),pct(m.resultStage.metrics[m.area]?.ei)]]:[]),
      [label('CAP adımı','CAP steps'),m.cap.totalSteps],[label('Tamamlanan CAP adımı','Completed CAP steps'),m.cap.doneSteps],
      [label('Açık CAP / PQ','Open CAP / PQ'),m.cap.openPq],[label('Gecikmiş CAP adımı','Overdue CAP steps'),m.cap.lateSteps],
      [label('Atanmış aday','Assigned candidates'),m.candidates.filter(r=>r.effectiveStatus==='assigned').length],
    ];
    addTable(label('Durum özeti','Status summary'),'Durum_Ozeti',[label('Gösterge','Indicator'),label('Değer','Value')],summary,[1.6,2]);
    addTable(label('CAP kaynakları','CAP sources'),'CAP_Kaynaklari',[label('Alan','Area'),label('Tarih','Date'),label('Kaynak dosya','Source file')],
      m.cap.selection.sources.filter(s=>areaPass(s.area)).map(s=>[s.area,s.date||'—',s.files.join(', ')]),[.6,.8,3]);
    addTable(label('Resmî değerlendirme zaman çizgisi','Official assessment timeline'),'Resmi_EI_Tarihcesi',
      [label('Değerlendirme','Assessment'),label('Tarih','Date'),label('Kapsam','Scope'),'Overall EI','S PQ',label('Uygulanabilir PQ','Applicable PQ'),label('PQ sürümü','PQ edition')],
      m.officialRows.map(r=>[eventName(r),eventDate(r),arr(r.scopeAreas||r.snapshot?.scopeAreas).join(', '),pct(window.getAssessmentMetricValue?.(r,'Overall')??r.snapshot?.overall?.ei),r.snapshot?.overall?.satisfactory,r.snapshot?.overall?.applicable,[r.pqVersion,r.pqRevision].filter(Boolean).join(' / ')]),[2,1,1.4,1,.7,1,1]);
    addTable(label('Alan bazında durum','Status by audit area'),'Alan_Durumu',
      [label('Alan','Area'),label('Resmî EI','Official EI'),...m.resultStage?[label('Aşama EI','Stage EI'),label('Kapsam notu','Coverage note')]:[],label('CAP PQ','CAP PQ'),label('Tamamlanan PQ','Completed PQ'),label('Geciken adım','Overdue steps')],m.areaRows);
    if(state.includeProjection){
      addTable(label('Validasyon projeksiyonu','Validation projection'),'EI_Projeksiyonu',
        [label('Alan','Area'),label('Aday PQ','Candidate PQ'),label('Adaylar dahil EI','EI with candidates'),label('CAP’lı NS PQ','NS PQ with CAP'),label('CAP adımı olmayan NS PQ','NS PQ without CAP'),label('Teorik EI','Theoretical EI')],
        [m.area,...(state.area==='ALL'?AREAS:[])].map(area=>[area,m.projection?.[area]?.candidateCount,pct(m.projection?.[area]?.candidateEI),m.projection?.[area]?.theoreticalCount,m.projection?.[area]?.uncoveredCount??'—',pct(m.projection?.[area]?.theoreticalEI)]));
    }
    addTable(label('Validasyon adayları','Validation candidates'),'Validasyon_Adaylari',
      ['PQ',label('Aktif PQ','Active PQ'),label('Alan','Area'),label('Durum','Status'),label('Kanıt / inceleme','Evidence / review'),label('Hedef ziyaret','Target visit'),label('Not','Notes')],
      m.candidates.map(r=>[r.pq,r.currentPq||r.pq,r.area,r.effectiveStatus,[r.evidencePackageStatus,r.internalReviewStatus].filter(Boolean).join(' / '),r.targetVisitName,r.notes]),[.7,.7,.6,1,1.4,1.6,2]);
    if(selectedProfile==='weekly'||selectedProfile==='executive'||technical){
      const capRows=selectedProfile==='weekly'?m.cap.overdue:m.cap.pqRows;
      addTable(selectedProfile==='weekly'?'Geciken CAP / PQ':label('CAP portföyü','CAP portfolio'),'CAP_Ozeti',
        ['PQ',label('Alan','Area'),'CE',label('Sorumlu','Owner'),label('Adım','Steps'),label('Tamamlanan','Completed'),label('Geciken','Overdue')],
        capRows.map(r=>[r.pq,r.area,r.ce,r.owner,r.steps,r.done,r.late]),[.8,.7,.7,2,.75,1,1]);
    }
    addTable(label('Ziyaretler','Visits'),'Ziyaretler',[label('Ziyaret','Visit'),label('Tür','Type'),label('Alanlar','Areas'),label('Planlanan tarih','Planned date'),label('Durum','Status'),label('Amaç','Objective')],
      m.visits.map(v=>[visitName(v),v.icaoVisitType||v.visitType,arr(v.areas).join(', '),[v.plannedStart,v.plannedEnd].filter(Boolean).join(' / '),visitStatus(v),v.objective]),[1.5,.8,1,1.2,.8,2]);
    if(selectedProfile==='validation'){
      if(m.selectedVisit){
        addTable('Ziyaret kapsamındaki PQ’lar','Ziyaret_Kapsami',['PQ','Alan','Durum','PQ kimliği','Rapor kaynağı','Kaynak tarihi'],m.targetPqs.map(p=>[p.pq,p.area,p.statusLabel,p.pqConceptId,p.reportSource,p.sourceReportDate||p.snapshotAt||'—']),[.65,.6,1,1.2,1.7,1.2]);
        addTable('Ziyaret kapsamındaki CAP adımları','Ziyaret_CAP_Adimlari',['PQ','Adım','Eylem','Sorumlu','Hedef','Durum','Kanıt','Rapor kaynağı','Kaynak dosya / tarih'],m.targetSteps.map(s=>[s.pq,s.step,s.action,s.office,s.estDate,s.statusLabel,s.evidenceReference,s.reportSource,[s.sourceFile,s.sourceReportDate].filter(Boolean).join(' · ')]),[.6,.5,2.5,1,1,.8,1.7,1.5,1.7]);
        const replies=new Map(arr(m.selectedVisit.icaoValidation?.records).filter(r=>r&&!r.isDeleted).map(r=>[String(r.pq),r]));
        const responseRows=m.targetPqs.filter(p=>replies.has(String(p.pq))).map(p=>{const r=replies.get(String(p.pq));return[p.pq,p.area,window.IcaoVisitOutcomes.acceptanceLabel(r.stateAcceptanceReply),window.IcaoVisitOutcomes.label(r.draftResult),window.IcaoVisitOutcomes.label(r.finalResult),r.objectionStatus||'none',r.objectionDate||'—',String(r.objectionNotes||'')];});
        if(responseRows.length)addTable('Devlet yanıtları ve itiraz takibi','Devlet_Yanitlari',['PQ','Alan','State Acceptance Reply','Taslak PQ sonucu','Nihai PQ sonucu','İtiraz durumu','İtiraz tarihi','İtiraz / yorum notu'],responseRows,[.6,.5,1.4,1.2,1.2,1,1,3]);
        for(const [title,sheet,items] of [['Ziyaret takipleri','Ziyaret_Takipleri',m.follow],['Ziyaret danışmaları','Ziyaret_Danismalari',m.consultations]]){
          addTable(title,sheet,['PQ','Konu','Sorumlu','Tarih','Durum'],items.map(x=>[x.pq||x.source?.pq,x.title||x.subject||x.topic||x.expectedOutput||x.description||x.source?.targetLabel||x.source?.noteText,x.responsible||x.owner||x.responsibleUnit||x.unit,x.dueDate||x.targetDate||x.followUpDate||x.expectedResponseDate,x.statusLabel||x.status]),[.8,2.75,1.4,1,1]);
        }
      }else blocks.push({kind:'paragraph',text:'Ziyaret kapsamı ve takipleri için hedef ziyareti seçin.'});
    }
    if(technical)addTable('Traceable validated PQ changes','Valide_PQ_Izi',['Assessment','Date','Area','PQ','Visit','ICAO comment'],m.validatedPqs.map(x=>[x.assessment,x.assessmentDate,x.area,x.pq,x.visitName,x.comment]),[1.5,.9,.6,.65,1.4,3]);
    if(state.includeDraft)addTable(label('Taslak ve geçici değerlendirmeler','Draft and provisional assessments'),'Taslak_Gecici',
      [label('Değerlendirme','Assessment'),label('Tarih','Date'),label('Statü','Status'),label('Kapsam','Scope'),'Overall EI'],m.pending.map(r=>[eventName(r),eventDate(r),r.resultStatus||r.snapshot?.resultStatus||'draft',arr(r.scopeAreas||r.snapshot?.scopeAreas).join(', '),pct(r.snapshot?.overall?.ei)]),[2,1,1,1.4,.9]);
    if(state.includeDocuments)addTable(label('Doküman ve kanıt indeksi','Document and evidence index'),'Dokuman_Indeksi',
      [label('Belge','Document'),label('Tür','Type'),label('Alan','Area'),'PQ',label('Ziyaret','Visit'),'Drive'],m.docs.map(d=>[d.name||d.fileName,d.documentType,d.area,d.pq,d.visitName,d.webViewLink]),[1.7,1,.6,.6,1,2]);
    if(m.integrity)addTable(label('Veri bütünlüğü','Data integrity'),'Butunluk_Sorunlari',
      [label('Seviye','Severity'),label('Kayıt','Record'),label('Sorun','Issue'),label('Öneri','Recommendation')],arr(m.integrity.issues).filter(i=>['critical','high'].includes(i.severity)).map(i=>[i.severity,i.record,i.problem,i.recommendation]),[.7,1.2,2,2]);
    if(state.notes.trim())blocks.push({kind:'heading',text:label('Rapor notu','Report notes')},{kind:'paragraph',sheet:'Rapor_Notu',text:state.notes});
    blocks.push({kind:'heading',text:label('Hesap yöntemi','Methodology')},{kind:'paragraph',sheet:'Hesap_Yontemi',text:label(
      'Her alanın geçerli CAP kaynağı ayrı seçilir. Resmî EI, ICAO değerlendirme kayıtları ve PQ durum kaynakları üzerinden alınır. Ziyaret aşamaları ve projeksiyonlar kendi statüleriyle gösterilir. Genel CAP sayımları seçili denetim alanına, ziyaret kapsamı ve takipler ilgili ziyarete aittir.',
      'CAP sources are selected per audit area. Official EI uses ICAO assessment records and PQ status sources. Visit stages and projections are labelled separately. CAP portfolio totals follow the audit area filter. Visit scope and follow-up records follow the selected visit.')});
    const noteSummary=String(state.summary||'').trim()||[`Kayıtlı resmî EI ${pct(m.latestEi)}.`,`${m.cap.totalPq} CAP/PQ kapsamında ${m.cap.totalSteps} adım bulunmakta, ${m.cap.doneSteps} adım tamamlanmış durumdadır.`,m.resultStage?`${m.resultStage.name} ziyaretinin ${phase(m.resultStage).toLocaleLowerCase('tr-TR')} aşaması sonrası EI ${pct(m.resultStage.metrics[m.area]?.ei)} olarak hesaplanmaktadır.`:'',`${m.cap.lateSteps} CAP adımında termin aşımı bulunmaktadır.`].filter(Boolean).join(' ');
    return {title:state.title.trim()||DEFAULT_TITLE[selectedProfile],subtitle,blocks,format:'info-note',info:{recipient:state.recipient,preparedBy:state.preparedBy,date:dateValue(state.reportDate)?.toLocaleDateString('tr-TR',{day:'numeric',month:'long',year:'numeric'})||state.reportDate,summary:noteSummary,salutation:state.recipient?`Sayın ${state.recipient},`:'Sayın Yetkili,'}};
  }

  const cell=v=>v==null||v===''?'—':v;
  function previewHtml(doc){
    if(window.InfoNote)return window.InfoNote.preview(doc);
    const body=doc.blocks.map(b=>{
      if(b.kind==='heading')return `<h3>${esc(b.text)}</h3>`;
      if(b.kind==='paragraph')return `<p style="white-space:pre-wrap">${esc(b.text)}</p>`;
      return `<div class="report-center-table-wrap"><table class="report-center-table"><thead><tr>${b.headers.map(h=>`<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${b.rows.map(row=>`<tr>${row.map(v=>`<td>${esc(cell(v))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    }).join('');
    return `<div class="report-center-cover"><h2>${esc(doc.title)}</h2><p>${esc(doc.subtitle)}</p></div>${body}`;
  }

  function syncControls(){
    const set=(id,val)=>{const e=document.getElementById(id);if(e&&document.activeElement!==e)e.value=val??'';};
    set('reportCenterDate',state.reportDate);set('reportCenterTitle',state.title);set('managementNotes',state.notes);set('reportCenterArea',state.area);set('reportCenterCapDate',state.capAsOf);set('reportCenterVisitSource',state.visitSource);set('reportCenterRecipient',state.recipient);set('reportCenterPreparedBy',state.preparedBy);set('reportCenterSummary',state.summary);
    for(const key of ['Draft','Projection','Integrity','Documents']){
      const el=document.getElementById('reportCenterInclude'+key);if(el)el.checked=!!state['include'+key];
    }
    const visit=document.getElementById('reportCenterVisit');
    if(visit){
      const options=arr(source().visits).filter(v=>v&&!v.isDeleted&&v.active!==false&&arr(v.areas).some(areaPass));
      visit.innerHTML='<option value="">Tüm ziyaretler</option>'+options.map(v=>`<option value="${esc(v.id)}">${esc(visitName(v))} · ${esc(dateLabel(v.plannedStart))}</option>`).join('');
      if(state.visitId&&!options.some(v=>String(v.id)===state.visitId)){state.visitId='';saveState();}
      visit.value=state.visitId;
    }
    const scopeControl=document.getElementById('reportCenterVisitSource');if(scopeControl)scopeControl.disabled=!state.visitId||state.profile!=='validation';
    document.querySelectorAll('[data-report-profile]').forEach(b=>b.classList.toggle('active',b.dataset.reportProfile===state.profile));
    const desc=document.getElementById('reportCenterProfileDescription');if(desc)desc.textContent=profile().description;
  }

  function render(){
    if(!document.getElementById('reportCenterRoot'))return;
    syncControls();
    lastModel=buildModel();
    const preview=document.getElementById('reportPreview');if(preview)preview.innerHTML=previewHtml(buildDocument(lastModel));
    const generated=document.getElementById('reportCenterGeneratedAt');if(generated)generated.textContent=`Son üretim ${new Date(lastModel.generatedAt).toLocaleString('tr-TR')} · ${profile().short}`;
  }

  function readControls(){
    const value=id=>document.getElementById(id)?.value||'';
    state.reportDate=value('reportCenterDate')||defaults().reportDate;
    state.recipient=value('reportCenterRecipient');state.preparedBy=value('reportCenterPreparedBy')||'Sivil Havacılık Genel Müdürlüğü';state.summary=value('reportCenterSummary');
    state.capAsOf=value('reportCenterCapDate');state.title=value('reportCenterTitle');state.notes=value('managementNotes');
    state.area=value('reportCenterArea')||'ALL';state.visitId=value('reportCenterVisit');
    state.visitSource=value('reportCenterVisitSource')==='current'?'current':'saved';
    for(const key of ['Draft','Projection','Integrity','Documents'])state['include'+key]=!!document.getElementById('reportCenterInclude'+key)?.checked;
    saveState();render();
  }
  function setProfile(key){if(!Object.hasOwn(PROFILES,key))return;state.profile=key;if(key==='icao')state.includeDraft=true;saveState();render();}
  function clearSettings(){state=defaults();saveState();render();}
  function currentDocument(){return buildDocument(lastModel||buildModel());}
  function fileName(ext){return `USOAP_${state.profile}_${state.reportDate}.${ext}`;}
  async function copyText(){
    const doc=currentDocument();
    const parts=doc.blocks.map(b=>b.kind==='table'?[b.headers,...b.rows].map(row=>row.map(cell).join('\t')).join('\n'):b.text);
    const text=[doc.title,doc.subtitle,...parts].join('\n\n');
    try{await navigator.clipboard.writeText(text);}catch(_){const ta=document.createElement('textarea');ta.value=text;document.body.appendChild(ta);ta.select();document.execCommand('copy');ta.remove();}
    alert('Rapor metni panoya kopyalandı.');
  }
  function exportExcel(){
    if(typeof XLSX==='undefined')return alert('Excel kütüphanesi yüklenemedi.');
    const doc=currentDocument(),wb=XLSX.utils.book_new();
    if(window.InfoNote){const rows=window.InfoNote.excelRows(doc),sheet=XLSX.utils.aoa_to_sheet(rows);sheet['!cols']=[{wch:38},{wch:80}];XLSX.utils.book_append_sheet(wb,sheet,'Bilgi_Notu');}
    for(const b of doc.blocks){
      if(!b.sheet)continue;
      const rows=b.kind==='table'?[b.headers,...b.rows.map(r=>r.map(cell))]:[[b.text]];
      if(b.sheet==='Rapor_Baglami')rows.push(['Başlık',doc.title]);
      const sheet=XLSX.utils.aoa_to_sheet(rows);
      sheet['!cols']=rows[0].map((x,i)=>({wch:Math.max(14,Math.min(48,...rows.slice(0,100).map(r=>String(r[i]??'').length+2)))}));
      XLSX.utils.book_append_sheet(wb,sheet,b.sheet);
    }
    if(window.InfoNote)return window.InfoNote.excel(wb,doc,fileName('xlsx')).catch(error=>alert('Bilgi notu Excel hazırlanamadı: '+error.message));
    XLSX.writeFile(wb,fileName('xlsx'));
  }
  function exportPDF(){
    if(typeof pdfMake==='undefined')return alert('PDF kütüphanesi yüklenemedi.');
    const doc=currentDocument();if(window.InfoNote)return window.InfoNote.pdf({...doc,fileName:fileName('pdf')}).catch(error=>alert('Bilgi notu hazırlanamadı: '+error.message));
    return window.safeDownloadPdf(window.IcaoVisitReport.pdfDefinition(doc),fileName('pdf'));
  }
  async function exportWord(){
    try{if(window.InfoNote)await window.InfoNote.word(currentDocument(),fileName('docx'));else await window.IcaoVisitReport.downloadWord(currentDocument(),fileName('docx'));}
    catch(err){alert('Word raporu oluşturulamadı: '+err.message);}
  }

  window.renderReportingCenter=render;
  window.setReportingProfile=setProfile;
  window.openReportingProfile=key=>{setProfile(key);switchTab('report');};
  window.refreshReportingCenter=readControls;
  window.resetReportingCenter=clearSettings;
  window.copyReportingCenterText=copyText;
  window.exportReportingCenterExcel=exportExcel;
  window.exportReportingCenterPDF=exportPDF;
  window.exportReportingCenterWord=exportWord;
  window.getReportingCenterModel=()=>lastModel||buildModel();
  window.runReportingCenterSelfCheck=()=>({passed:!!document.getElementById('reportCenterRoot')&&currentDocument().blocks.length>0});

  loadState();
  if(state.visitSource!=='current')state.visitSource='saved';
  if(!Object.hasOwn(PROFILES,state.profile))state.profile='executive';
  document.addEventListener('DOMContentLoaded',()=>{if(document.getElementById('tab-report')?.classList.contains('active'))render();});
})();
