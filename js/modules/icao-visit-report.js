(function(){
  'use strict';
  const AREA_ORDER=['LEG','ORG','PEL','OPS','AIR','AIG','ANS','AGA','SSP'];
  const areaRank=a=>AREA_ORDER.includes(a)?AREA_ORDER.indexOf(a):99;
  const TEXT={none:'Yok',planned:'Hazırlanıyor',submitted:"ICAO’ya iletildi",under_review:'ICAO değerlendirmesinde',accepted:'Kabul edildi',rejected:'Kabul edilmedi',withdrawn:'Geri çekildi'};
  const str=v=>String(v??'').replace(/\r\n?/g,'\n').trim();
  const esc=v=>str(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  const pct=v=>{if(v==null||str(v)==='')return null;const n=typeof v==='number'?v:Number(str(v).replace(/[%\s]/g,'').replace(',','.'));return Number.isFinite(n)&&n>=0&&n<=100?n:null;};
  const fmt=v=>v==null?'—':Number(v).toLocaleString('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';
  const result=v=>({satisfactory:'Satisfactory',not_satisfactory:'Not Satisfactory',no_change:'No Change',pending:'Değerlendirmede'})[str(v)]||str(v)||'—';
  const ROW_STYLES={objection:{fill:'#fff3cd',color:'#713f12'},history:{fill:'#e8f0fe',color:'#1e40af'}};
  const objectionStatuses=new Set(Object.entries(TEXT).filter(([key])=>key!=='none').flatMap(([key,label])=>[key,label.toLocaleLowerCase('tr-TR')]));
  // The selected workflow status is authoritative. Notes and dates never create an objection.
  const objection=r=>objectionStatuses.has(str(r['İtiraz / Yorum Durumu']).toLocaleLowerCase('tr-TR'));
  const code=v=>window.IcaoVisitOutcomes?.code(v)||null;
  function effectiveCode(r){
    const raw=code(r['ICAO Nihai PQ Sonucu'])||code(r['ICAO Taslak PQ Sonucu']);
    if(raw&&raw!=='NC')return raw;
    if(['S','NS','NA'].includes(r.effectiveStatus))return r.effectiveStatus;
    if(raw==='NC')return ['S','NS','NA'].includes(r.previousStatus)?r.previousStatus:null;
    if(r.hasExplicitResult||str(r['ICAO Taslak PQ Sonucu']))return null;
    return /^(CAP Kapatıldı \/ Validated|validated)$/i.test(str(r['ICAO / ICVM Sonucu']))?'S':null;
  }
  function review(r){
    const effective=effectiveCode(r),hasObjection=!!objection(r),inapplicable=['S','NA'].includes(effective)&&!hasObjection;
    const stored=str(r['Devletin Değerlendirmeye Yanıtı']),replyKnown=stored&&!/^(belirtilmedi|—|uygulanmaz)$/i.test(stored);
    const reply=inapplicable?'Uygulanmaz':replyKnown?stored:['S','NA'].includes(effective)&&hasObjection?'Geçmiş yanıt kaydı yok':effective==='NS'||hasObjection?'Yanıt bekleniyor':'Sonuç bekleniyor';
    const workflow=TEXT[str(r['İtiraz / Yorum Durumu'])]||str(r['İtiraz / Yorum Durumu']);
    const history=hasObjection&&['S','NA'].includes(effective),tone=hasObjection?(history?'history':'objection'):'';
    const objectionLabel=inapplicable?'Uygulanmaz':history?'İtiraz geçmişi':hasObjection?(workflow&&workflow!=='Yok'?workflow:'İtiraz / yorum kaydı'):'İtiraz kaydı yok';
    const raw=code(r['ICAO Nihai PQ Sonucu'])?r['ICAO Nihai PQ Sonucu']:r['ICAO Taslak PQ Sonucu'];
    const resultLabel=code(raw)==='NC'?'No Change · '+(({S:'Satisfactory',NS:'Not Satisfactory',NA:'N/A'})[effective]||'Önceki durum bilinmiyor'):raw?result(raw):({S:'Satisfactory',NS:'Not Satisfactory',NA:'N/A'})[effective]||r['ICAO / ICVM Sonucu']||'Sonuç bekleniyor';
    return{effective,hasObjection,inapplicable,reply,objectionLabel,tone,resultLabel:code(raw)==='NC'&&!effective?'No Change · Önceki durum bilinmiyor':resultLabel};
  }
  function exportRows(rows){return rows.map(r=>{const v=review(r),out={...r,'PQ sonucu':v.resultLabel,'Devletin Değerlendirmeye Yanıtı':v.reply,'İtiraz / Yorum Durumu':v.hasObjection?(TEXT[str(r['İtiraz / Yorum Durumu'])]||str(r['İtiraz / Yorum Durumu'])||'İtiraz / yorum kaydı'):v.objectionLabel,'İtiraz Kaydı':v.tone==='history'?'Geçmiş kayıt':v.hasObjection?'Var':v.inapplicable?'Uygulanmaz':'Yok'};delete out.effectiveStatus;delete out.hasExplicitResult;delete out.previousStatus;return out;});}

  function state(r){
    const effective=effectiveCode(r);if(effective==='S')return'closed';if(effective==='NA')return'na';if(effective==='NS')return'open';
    if(r.hasExplicitResult)return'open';
    return /^(CAP Kapatıldı \/ Validated|validated)$/i.test(str(r['ICAO / ICVM Sonucu']))?'closed':'open';
  }
  function eiChart(rows,opts={}){
    const data=(rows||[]).map(r=>({area:str(r.area||r.Alan),before:pct(r.baselinePct??r['Mevcut Resmî EI']),after:pct(r.newPct??r['Taslak/Çalışma EI'])})).filter(r=>r.area);
    if(!data.length)return'';
    const W=opts.width||760,H=opts.height||300,left=48,right=16,top=76,bottom=56,plotW=W-left-right,plotH=H-top-bottom;
    const group=plotW/data.length,gap=Math.min(10,group*.12),bar=Math.min(30,(group-gap*2)/2),baseY=H-bottom;
    let svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#fff"/>`;
    svg+=`<g data-region="legend"><rect x="${left}" y="15" width="12" height="12" rx="2" fill="#5b9bd5"/><text x="${left+20}" y="25" font-family="Arial" font-size="11" fill="#334155">Önceki aşama EI</text><rect x="${left+215}" y="15" width="12" height="12" rx="2" fill="#2f5597"/><text x="${left+235}" y="25" font-family="Arial" font-size="11" fill="#334155">Ziyaret sonrası EI</text></g>`;
    for(let n=0;n<=100;n+=20){const y=baseY-n*plotH/100;svg+=`<line x1="${left}" y1="${y}" x2="${W-right}" y2="${y}" stroke="#dbe3ef"/><text x="${left-8}" y="${y+4}" text-anchor="end" font-family="Arial" font-size="10" fill="#475569">${n}%</text>`;}
    data.forEach((r,i)=>{
      const center=left+(i+.5)*group,y1=r.before==null?baseY:baseY-r.before*plotH/100,y2=r.after==null?baseY:baseY-r.after*plotH/100;
      const ys=[y1-7,y2-7];if(r.before!=null&&r.after!=null&&Math.abs(ys[0]-ys[1])<17)ys[1]-=18;
      [r.before,r.after].forEach((v,j)=>{const x=center+(j?gap/2:-gap/2-bar),h=v==null?0:v*plotH/100;
        if(v!=null)svg+=`<rect x="${x.toFixed(2)}" y="${(baseY-h).toFixed(2)}" width="${bar.toFixed(2)}" height="${h.toFixed(2)}" rx="2" fill="${j?'#2f5597':'#5b9bd5'}"/>`;
        svg+=`<text data-role="value" x="${(x+bar/2).toFixed(2)}" y="${Math.max(42,ys[j]).toFixed(2)}" text-anchor="middle" font-family="Arial" font-size="9.5" font-weight="bold" fill="#334155">${esc(fmt(v))}</text>`;
      });
      svg+=`<text x="${center}" y="${baseY+21}" text-anchor="middle" font-family="Arial" font-size="11" font-weight="bold" fill="#334155">${esc(r.area)}</text>`;
      if(r.before!=null&&r.after!=null){const d=Math.round((r.after-r.before)*100)/100;svg+=`<text x="${center}" y="${baseY+39}" text-anchor="middle" font-family="Arial" font-size="10" fill="${d>0?'#166534':'#475569'}">${d>0?'+':''}${(d||0).toFixed(2).replace('.',',')} puan</text>`;}
    });
    return svg+'</svg>';
  }
  function build(input={}){
    const onlyObjections=input.mode==='objections';
    const rows=[...new Map((input.rows||[]).map(r=>[str(r.Alan)+'|'+str(r.PQ),{...r}])).values()].filter(r=>!onlyObjections||objection(r)).sort((a,b)=>areaRank(str(a.Alan))-areaRank(str(b.Alan))||str(a.Alan).localeCompare(str(b.Alan),'tr')||str(a.PQ).localeCompare(str(b.PQ),'tr',{numeric:true}));
    const summary={total:rows.length,closed:0,open:0,na:0,objections:0},areas=new Map();
    for(const r of rows){const key=str(r.Alan)||'DİĞER';if(!areas.has(key))areas.set(key,{area:key,total:0,closed:0,open:0,na:0,objections:0,pqs:[]});
      const area=areas.get(key),status=state(r);summary[status]++;area[status]++;area.total++;
      if(objection(r)){summary.objections++;area.objections++;area.pqs.push(str(r.PQ));}
    }
    const order=['LEG','ORG','PEL','OPS','AIR','AIG','ANS','AGA','SSP'];
    const areaRows=[...areas.values()].sort((a,b)=>(order.indexOf(a.area)<0?99:order.indexOf(a.area))-(order.indexOf(b.area)<0?99:order.indexOf(b.area)));
    const kpis=[{label:'Toplam PQ',value:summary.total,fill:'#f1f5f9'},{label:'Kapalı PQ',value:summary.closed,fill:'#dcfce7'},{label:'Açık PQ',value:summary.open,fill:'#fee2e2'},{label:'İtirazlı PQ',value:summary.objections,fill:'#ede9fe'}];
    if(summary.na)kpis.push({label:'N/A PQ',value:summary.na,fill:'#e2e8f0'});
    const blocks=[{kind:'heading',text:'Durum dağılımı'},{kind:'kpis',cards:kpis},
      {kind:'heading',text:'Denetim alanlarına göre PQ ve itiraz sayıları',pageBreak:true},
      {kind:'table',key:'areas',headers:['Alan','Toplam PQ','Kapalı','Açık','İtirazlı PQ','İtiraz edilen PQ’lar'],weights:[.65,.9,.85,.85,1,3.75],rows:[...areaRows.map(a=>[a.area,a.total,a.closed,a.open,a.objections,a.pqs.join(', ')||'—']),['Toplam',summary.total,summary.closed,summary.open,summary.objections,'']]}];
    if(summary.na){const table=blocks.find(b=>b.key==='areas');table.headers.splice(4,0,'N/A');table.weights.splice(4,0,.7);table.rows.forEach((r,i)=>r.splice(4,0,i<areaRows.length?areaRows[i].na:summary.na));}
    const eiRows=input.eiRows||[];
    if(!onlyObjections&&eiRows.length){blocks.push({kind:'heading',text:'Ziyaret EI etki özeti',pageBreak:true},{kind:'table',key:'ei',headers:['Alan','Uygulanabilir PQ','Önceki S','S değişimi','Önceki EI','Ziyaret sonrası EI','Değişim'],weights:[.75,1,1,1,1.1,1.2,1.15],rows:eiRows.map(r=>[r.Alan,r['Uygulanabilir PQ']??'—',r['Mevcut Resmî SAT']??'—',r['Taslak/Çalışma Satisfactory PQ']??'—',r['Mevcut Resmî EI']??'—',r['Taslak/Çalışma EI']??'—',r['Değişim']??'—'])});
      if(eiRows.length>6)blocks.push({kind:'heading',text:'EI karşılaştırması',pageBreak:true});
      const height=eiRows.length>6?340:300;blocks.push({kind:'chart',svg:eiChart(eiRows,{width:760,height}),width:760,height,title:'Önceki aşama ve ziyaret sonrası EI'});
    }
    blocks.push({kind:'heading',text:onlyObjections?'İtiraz kayıtlı PQ durumları':'Kapsamdaki PQ durumları',pageBreak:true},{kind:'paragraph',role:'reviewLegend',text:'Sarı: itiraz / yorum kaydı. Mavi: Satisfactory veya N/A sonucu bulunan itiraz geçmişi. İtiraz kaydı olmayan Satisfactory / N/A PQ’larda devlet yanıtı ve itiraz uygulanmaz.'},{kind:'table',key:'pqs',rowStyles:rows.map(r=>ROW_STYLES[review(r).tone]||null),headers:['PQ','Alan','CE','Doğrulama türü','PQ sonucu','Devlet yanıtı','İtiraz'],weights:[.7,.5,.5,1.1,1.8,1.8,1.2],rows:rows.map(r=>[r.PQ,r.Alan,r.CE||'—',r['Doğrulama Türü']||'—',review(r).resultLabel,review(r).reply,review(r).objectionLabel])});
    const objections=rows.filter(objection);
    if(objections.length){blocks.push({kind:'heading',text:`İtiraz edilen PQ’lar (${objections.length})`,pageBreak:true});
      objections.forEach((r,i)=>{
        blocks.push({kind:'heading',level:3,text:`PQ ${r.PQ} — ${r.Alan} · ${review(r).tone==='history'?'İtiraz geçmişi':'İtiraz / yorum'}`,pageBreak:i>0,...ROW_STYLES[review(r).tone]});
        blocks.push({kind:'table',key:'objectionMeta',rowStyles:[ROW_STYLES[review(r).tone]],headers:[],weights:[1,1.2,1,1],rows:[[`Taslak sonuç: ${result(r['ICAO Taslak PQ Sonucu'])}`,`İtiraz durumu: ${TEXT[str(r['İtiraz / Yorum Durumu'])]||str(r['İtiraz / Yorum Durumu'])||'—'}`,`İtiraz tarihi: ${str(r['İtiraz / Yorum Tarihi'])||'—'}`,`Nihai sonuç: ${result(r['ICAO Nihai PQ Sonucu'])}`]]});
        blocks.push({kind:'paragraph',text:'Devletin değerlendirmeye yanıtı: '+review(r).reply,role:'stateAcceptanceReply',pq:str(r.PQ)});
        if(onlyObjections)for(const [label,key] of [['PQ sorusu (ENG)','PQ Sorusu (ENG)'],['PQ sorusu (TR)','PQ Sorusu (TR)'],['Bulgu (ENG)','Bulgu (ENG)'],['Bulgu (TR)','Bulgu (TR)']])if(str(r[key]))blocks.push({kind:'heading',level:4,text:label},{kind:'paragraph',text:str(r[key])});
        blocks.push({kind:'heading',level:4,text:'İtiraz / yorum metni'});
        blocks.push({kind:'paragraph',text:str(r['İtiraz / Yorum Notu'])||'—',role:'objectionNote',pq:str(r.PQ)});
      });
    }
    const steps=input.stepRows||[];
    if(input.mode==='detailed'&&steps.length){
      blocks.push({kind:'heading',text:'CAP adımları ve kaynakları',pageBreak:true},
        {kind:'table',key:'steps',headers:['PQ','Adım','Kapsam kaynağı','CAP eylemi','Kanıt referansı'],weights:[.65,.55,1.65,2.75,2.2],
          rows:steps.map(s=>[s.PQ,s.Step||'—',[s['Kapsam Kaynağı'],s['Kaynak Tarihi'],s['Kaynak Dosya']].filter(Boolean).join('\n'),s['Planlanan Eylem']||'—',s['EVIDENCE REFERENCE']||'—'])});
    }
    if(input.mode==='screen'&&rows.length){blocks.push({kind:'heading',text:'PQ / CAP validasyon sonuçları',pageBreak:true});
      rows.forEach((r,i)=>{blocks.push({kind:'heading',level:3,text:`PQ ${r.PQ} — ${r.Alan}`,pageBreak:i>0});
        const fields=[['Devletin değerlendirmeye yanıtı','Devletin Değerlendirmeye Yanıtı'],['PQ Question (ENG)','PQ Sorusu (ENG)'],['PQ Sorusu (TR)','PQ Sorusu (TR)'],['Finding (ENG)','Bulgu (ENG)'],['Bulgu (TR)','Bulgu (TR)'],['Kanıt','ICAO’ya Sunulan Kanıt / Uygulama Kanıtı'],['ICAO görüşü','ICAO Görüşü / Ziyaret Notu'],['Ek kanıt talebi','Ek Kanıt / Açıklama Talebi'],['İç not','İç Not'],['CAP adımları','CAP Step’leri (Bilgi Amaçlı)']];
        for(const [label,key] of fields)if(str(r[key])){blocks.push({kind:'heading',level:4,text:label});blocks.push({kind:'paragraph',text:str(r[key])});}
      });
    }
    if(onlyObjections&&!rows.length)return{title:'ICAO Resmî Ziyareti / ICVM — İtiraz Raporu',subtitle:input.subtitle||str(input.visit?.visitName),mode:'objections',summary,areas:[],rows:[],objections:[],blocks:[{kind:'paragraph',text:'Seçili ziyaret ve denetim alanında kayıtlı itiraz / yorum bulunmuyor.'}]};
    return{title:onlyObjections?'ICAO Resmî Ziyareti / ICVM — İtiraz Raporu':input.mode==='screen'?'ICAO Resmî Ziyareti / ICVM':'ICAO Resmî Ziyareti / ICVM — Detaylı Rapor',subtitle:input.subtitle||str(input.visit?.visitName),mode:input.mode||'detailed',summary,areas:areaRows,rows,objections,blocks};
  }
  const tableLayout={hLineWidth:(i,node)=>(i===0||i===node.table.body.length)?0.7:0.35,vLineWidth:()=>0,hLineColor:()=> '#cbd5e1',paddingLeft:()=>7,paddingRight:()=>7,paddingTop:()=>6,paddingBottom:()=>6};
  function pdfDefinition(model){
    const content=[{text:model.title,style:'title'},{text:model.subtitle,style:'subtitle'}];
    for(const b of model.blocks){
      if(b.kind==='heading')content.push({text:b.text,style:b.level===3?'objectionHeading':b.level===4?'fieldHeading':'section',pageBreak:b.pageBreak?'before':undefined,headlineLevel:b.level===3?2:1,color:b.color,background:b.fill});
      else if(b.kind==='kpis')content.push({table:{widths:b.cards.map(()=>'*'),body:[b.cards.map(c=>({text:[{text:c.label+'\n',fontSize:11},{text:String(c.value),fontSize:18,bold:true}],fillColor:c.fill,alignment:'center',margin:[0,5,0,5]}))]},layout:'noBorders',margin:[0,0,0,14]});
      else if(b.kind==='table'){
        const total=b.weights.reduce((n,x)=>n+x,0),width=781.89-b.weights.length*14;
        const rows=b.rows.map((r,i)=>r.map((c,j)=>({text:String(c??'—'),alignment:j>0&&b.key==='areas'&&j<b.weights.length-1?'center':b.key==='ei'?'center':'left',fillColor:b.rowStyles?.[i]?.fill||(i%2?'#f8fafc':undefined),color:b.rowStyles?.[i]?.color})));
        if(b.headers.length)rows.unshift(b.headers.map(t=>({text:t,bold:true,fillColor:'#e2e8f0'})));
        content.push({table:{headerRows:b.headers.length?1:0,dontBreakRows:false,widths:b.weights.map(w=>width*w/total),body:rows},fontSize:11,layout:tableLayout,margin:[0,0,0,12]});
      }else if(b.kind==='chart')content.push({svg:b.svg,width:b.width,margin:[0,10,0,8]});
      else if(b.kind==='paragraph')for(const p of b.text.split(/\n\s*\n/))content.push({text:p,fontSize:11,lineHeight:1.16,margin:[0,2,0,9]});
    }
    return{pageSize:'A4',pageOrientation:'landscape',pageMargins:[30,28,30,30],defaultStyle:{font:'Roboto',fontSize:11},content,
      footer:(page,total)=>({text:page+' / '+total,alignment:'right',fontSize:8,color:'#64748b',margin:[0,5,30,0]}),
      styles:{title:{fontSize:17,bold:true,color:'#1d4ed8',margin:[0,0,0,5]},subtitle:{fontSize:10,color:'#475569',margin:[0,0,0,12]},section:{fontSize:13,bold:true,color:'#0f172a',margin:[0,6,0,9]},objectionHeading:{fontSize:12,bold:true,color:'#1e3a8a',margin:[0,12,0,6]},fieldHeading:{fontSize:11,bold:true,margin:[0,4,0,3]}},
      pageBreakBefore:(node,following)=>!!node.headlineLevel&&(following||[]).length===0};
  }
  async function downloadWord(model,fileName){const data=await window.NativeDocxWriter.create(model);const url=URL.createObjectURL(new Blob([data],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}));const a=document.createElement('a');a.href=url;a.download=fileName;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  async function downloadExcel(workbook,fileName,model){
    try{
      window.InfoNote?.prepareExcelWorkbook(workbook);
      const notes=[{Renk:'Sarı',Anlam:'İtiraz / yorum kaydı bulunan PQ'},{Renk:'Mavi',Anlam:'Satisfactory veya N/A sonuçlu PQ’nun korunmuş itiraz kaydı'}];
      XLSX.utils.book_append_sheet(workbook,XLSX.utils.json_to_sheet(notes),'Renk_Aciklamasi');
      const tones=new Map(model.rows.map(r=>[str(r.Alan)+'|'+str(r.PQ),review(r).tone])),byPq=new Map();
      for(const r of model.rows)if(review(r).tone)byPq.set(str(r.PQ),review(r).tone);
      const marked=new Map();
      for(const name of workbook.SheetNames){
        const sheet=workbook.Sheets[name],range=sheet['!ref']&&XLSX.utils.decode_range(sheet['!ref']),flags=new Map();if(!range){marked.set(name,flags);continue;}
        let pqCol=-1,areaCol=-1;
        for(let col=range.s.c;col<=range.e.c;col++){const value=str(sheet[XLSX.utils.encode_cell({r:range.s.r,c:col})]?.v);if(value==='PQ')pqCol=col;if(['Alan','Denetim Alanı'].includes(value))areaCol=col;}
        if(pqCol>=0)for(let row=range.s.r+1;row<=range.e.r;row++){
          const pq=str(sheet[XLSX.utils.encode_cell({r:row,c:pqCol})]?.v),area=areaCol>=0?str(sheet[XLSX.utils.encode_cell({r:row,c:areaCol})]?.v):'';
          const tone=areaCol>=0?tones.get(area+'|'+pq):byPq.get(pq);if(tone)flags.set(row+1,tone);
        }
        if(name==='Renk_Aciklamasi'){flags.set(2,'objection');flags.set(3,'history');}
        marked.set(name,flags);
      }
      // Continuation rows inherit their originating PQ row's highlight.
      for(const name of workbook.SheetNames.filter(n=>/^Uzun_Metinler/.test(n))){
        const sheet=workbook.Sheets[name],range=XLSX.utils.decode_range(sheet['!ref']);
        for(let row=1;row<=range.e.r;row++){const origin=sheet['A'+(row+1)]?.v,address=str(sheet['B'+(row+1)]?.v),number=Number(address.match(/\d+$/)?.[0]),tone=marked.get(origin)?.get(number);if(tone)marked.get(name).set(row+1,tone);}
      }
      const zip=await JSZip.loadAsync(XLSX.write(workbook,{type:'array',bookType:'xlsx'})),NS='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
      const parse=text=>new DOMParser().parseFromString(text,'application/xml'),serialize=node=>new XMLSerializer().serializeToString(node);
      const styles=parse(await zip.file('xl/styles.xml').async('string')),fills=styles.getElementsByTagNameNS(NS,'fills')[0],xfs=styles.getElementsByTagNameNS(NS,'cellXfs')[0],fillIds={};
      for(const [tone,style] of Object.entries(ROW_STYLES)){
        const fill=styles.createElementNS(NS,'fill'),pattern=styles.createElementNS(NS,'patternFill'),fg=styles.createElementNS(NS,'fgColor'),bg=styles.createElementNS(NS,'bgColor');
        pattern.setAttribute('patternType','solid');fg.setAttribute('rgb','FF'+style.fill.slice(1).toUpperCase());bg.setAttribute('indexed','64');pattern.append(fg,bg);fill.appendChild(pattern);fillIds[tone]=fills.children.length;fills.appendChild(fill);
      }
      fills.setAttribute('count',fills.children.length);const styleIds=new Map();
      for(let i=0;i<workbook.SheetNames.length;i++){
        const flags=marked.get(workbook.SheetNames[i]);if(!flags?.size)continue;
        const path='xl/worksheets/sheet'+(i+1)+'.xml',sheet=parse(await zip.file(path).async('string'));
        for(const row of [...sheet.getElementsByTagNameNS(NS,'row')]){
          const tone=flags.get(Number(row.getAttribute('r')));if(!tone)continue;
          for(const cell of [...row.getElementsByTagNameNS(NS,'c')]){
            const base=cell.getAttribute('s')||'0',key=base+'|'+tone;
            if(!styleIds.has(key)){const xf=(xfs.children[Number(base)]||xfs.children[0]).cloneNode(true);xf.setAttribute('fillId',fillIds[tone]);xf.setAttribute('applyFill','1');styleIds.set(key,xfs.children.length);xfs.appendChild(xf);}
            cell.setAttribute('s',styleIds.get(key));
          }
        }
        zip.file(path,serialize(sheet));
      }
      xfs.setAttribute('count',xfs.children.length);zip.file('xl/styles.xml',serialize(styles));
      const bytes=await zip.generateAsync({type:'uint8array',compression:'DEFLATE'}),url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),a=document.createElement('a');a.href=url;a.download=fileName;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);return true;
    }catch(error){console.error(error);alert('Excel raporu hazırlanamadı: '+error.message);return false;}
  }
  async function exportObjections(format){
    const input=window.buildIcaoVisitReportInput(true);if(!input)return alert('Önce bir ICAO ziyareti seçiniz.');
    const model=build({...input,mode:'objections'}),base=window.icaoOfficialVisitExportFileBase(input.visit)+window.icaoOfficialVisitAreaFileSuffix()+'_Itirazlar';
    if(format==='pdf')return window.safeDownloadPdf(pdfDefinition(model),base+'.pdf');
    if(format==='docx'){try{return await downloadWord(model,base+'.docx');}catch(error){return alert('Word raporu hazırlanamadı: '+error.message);}}
    const wb=XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet([{Alan:'Ziyaret / kapsam',Değer:model.subtitle},{Alan:'Rapor',Değer:'Yalnız itiraz / yorum kayıtlı PQ’lar'},{Alan:'PQ sayısı',Değer:model.rows.length}]),'Rapor_Baglami');
    const fields=['PQ','Alan','CE','Doğrulama Türü','PQ sonucu','Devletin Değerlendirmeye Yanıtı','ICAO Taslak PQ Sonucu','ICAO Nihai PQ Sonucu','İtiraz Kaydı','İtiraz / Yorum Durumu','İtiraz / Yorum Tarihi','İtiraz / Yorum Notu','PQ Sorusu (ENG)','PQ Sorusu (TR)','Bulgu (ENG)','Bulgu (TR)'];
    const rows=exportRows(model.rows).map(r=>Object.fromEntries(fields.map(key=>[key,r[key]??''])));
    XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows.length?rows:[{Bilgi:'Seçili kapsamda kayıtlı itiraz / yorum bulunmuyor.'}]),'Itirazli_PQ');
    XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(model.areas.map(a=>({Alan:a.area,'İtiraz kayıtlı PQ':a.total,'Satisfactory sonuç':a.closed,'NS / sonuç bekleyen':a.open,'N/A sonuç':a.na,'PQ listesi':a.pqs.join(', ')}))),'Alan_Ozeti');
    return downloadExcel(wb,base+'.xlsx',model);
  }
  window.exportIcaoOfficialVisitObjectionsPDF=()=>exportObjections('pdf');
  window.exportIcaoOfficialVisitObjectionsWord=()=>exportObjections('docx');
  window.exportIcaoOfficialVisitObjectionsExcel=()=>exportObjections('xlsx');

    function exportScreenExcel(){
        const visit=getActiveIcaoOfficialVisitRecord();
        if(!visit)return alert('Önce ICAO Resmî Ziyareti ekranından bir ziyaret kaydı seçiniz.');
        const {scope,rows,stepRows}=buildIcaoVisitExportData(visit,false),screenRows=buildIcaoScreenLanguageExportRows(window.IcaoVisitReport.exportRows(buildIcaoVisitReportInput(false).rows)),eiRows=buildIcaoOfficialVisitEiExportRows(visit);
        const wb=createReportWorkbook({title:'ICAO Resmî Ziyareti / ICVM',subject:'Aktif ekran raporu'});
        addJsonSheet(wb,'Rapor_Baglamı',[
            {'Başlık':'Aktif ekran','Değer':'ICAO Resmî Ziyareti / ICVM'},
            {'Başlık':'Ziyaret','Değer':visit.visitName||''},
            {'Başlık':'Ziyaret türü','Değer':ICAO_VISIT_TYPES[visit.icaoVisitType]||visit.icaoVisitType||'ICAO'},
            {'Başlık':'Alanlar','Değer':visitArrayValue(visit.areas).join(', ')},
            {'Başlık':'Planlanan tarih','Değer':formatVisitDateRange(visit.plannedStart,visit.plannedEnd)},
            {'Başlık':'Denetim alanı filtresi','Değer':icaoOfficialVisitAreaLabel()},
            {'Başlık':'Ekran araması','Değer':((document.getElementById('icaoVisitSearch')||{}).value||'')},
            {'Başlık':'Sonuç filtresi','Değer':((document.getElementById('icaoVisitStatusFilter')||{}).selectedOptions||[])[0]?.textContent||'Tüm sonuçlar'},
            {'Başlık':'Ekranda görünen PQ','Değer':rows.length},
            {'Başlık':'Rapor kapsamı kaynağı','Değer':visitReportScopeSourceText(scope)},
            {'Başlık':'PQ metin dili','Değer':getIcaoPqTextLanguage()==='both'?'ENG + TR':getIcaoPqTextLanguage().toUpperCase()}
        ]);
        addJsonSheet(wb,'ICVM_EI_Ozeti',eiRows);
        addJsonSheet(wb,'PQ_CAP_Validasyon',screenRows);
        addJsonSheet(wb,'CAP_Stepleri_Bilgi',stepRows);
        return window.IcaoVisitReport.downloadExcel(wb,icaoOfficialVisitExportFileBase(visit)+icaoOfficialVisitAreaFileSuffix()+'_Aktif_Ekran.xlsx',window.IcaoVisitReport.build(buildIcaoVisitReportInput(false)));
    }
    function exportDetailedExcel(){
        const visit=getActiveIcaoOfficialVisitRecord();
        if(!visit)return alert('Önce ICAO Resmî Ziyareti ekranından bir ziyaret kaydı seçiniz.');
        const {scope,rows,stepRows}=buildIcaoVisitExportData(visit,true), detailedRows=window.IcaoVisitReport.exportRows(buildIcaoVisitReportInput(true).rows).map(r=>{const x={...r};delete x['Bulgu / PQ Bilgisi'];return x;}), eiRows=buildIcaoOfficialVisitEiExportRows(visit), statusRows=buildIcaoOfficialVisitStatusSummaryRows(visit);
        const wb=createReportWorkbook({title:'ICAO Resmî Ziyareti / ICVM — Detaylı Rapor',subject:'Denetim alanı kapsamlı detaylı rapor'});
        addJsonSheet(wb,'Rapor_Baglamı',[
            {'Başlık':'Rapor türü','Değer':'Detaylı rapor'},
            {'Başlık':'Ziyaret','Değer':visit.visitName||''},
            {'Başlık':'Ziyaret türü','Değer':ICAO_VISIT_TYPES[visit.icaoVisitType]||visit.icaoVisitType||'ICAO'},
            {'Başlık':'Alanlar','Değer':visitArrayValue(visit.areas).join(', ')},
            {'Başlık':'Planlanan tarih','Değer':formatVisitDateRange(visit.plannedStart,visit.plannedEnd)},
            {'Başlık':'Denetim alanı filtresi','Değer':icaoOfficialVisitAreaLabel()},
            {'Başlık':'Rapor kapsamındaki PQ','Değer':rows.length},
            {'Başlık':'Rapor kapsamı kaynağı','Değer':visitReportScopeSourceText(scope)},
            {'Başlık':'PQ metin dili','Değer':'ENG + TR (detaylı raporda her iki dil ayrı alanlarda gösterilir)'},
            {'Başlık':'Not','Değer':'Bu detaylı rapor ekran araması ve sonuç filtresinden bağımsızdır; seçili denetim alanı filtresini esas alır.'}
        ]);
        addJsonSheet(wb,'ICVM_EI_Ozeti',eiRows);
        addJsonSheet(wb,'Durum_Ozeti',statusRows);
        addJsonSheet(wb,'PQ_CAP_Detay',detailedRows);
        addJsonSheet(wb,'CAP_Stepleri_Detay',stepRows);
        addJsonSheet(wb,'Ek_Kanit_Talepleri',rows.filter(r=>String(r['Ek Kanıt / Açıklama Talebi']||'').trim()).map(r=>({
            'PQ':r['PQ'],'Alan':r['Alan'],'ICAO / ICVM Sonucu':r['ICAO / ICVM Sonucu'],'Ek Kanıt / Açıklama Talebi':r['Ek Kanıt / Açıklama Talebi'],'Sorumlu SHGM Birimi':r['Sorumlu SHGM Birimi'],'Takip Tarihi':r['Takip Tarihi']
        })));
        addJsonSheet(wb,'Sunulan_Kanitlar',rows.filter(r=>String(r['ICAO’ya Sunulan Kanıt / Uygulama Kanıtı']||'').trim()).map(r=>({
            'PQ':r['PQ'],'Alan':r['Alan'],'ICAO / ICVM Sonucu':r['ICAO / ICVM Sonucu'],'ICAO’ya Sunulan Kanıt / Uygulama Kanıtı':r['ICAO’ya Sunulan Kanıt / Uygulama Kanıtı']
        })));
        return window.IcaoVisitReport.downloadExcel(wb,icaoOfficialVisitExportFileBase(visit)+icaoOfficialVisitAreaFileSuffix()+'_Detayli.xlsx',window.IcaoVisitReport.build(buildIcaoVisitReportInput(true)));
    }
  window.IcaoVisitReport={build,eiChart,pdfDefinition,downloadWord,resultLabel:result,review,exportRows,downloadExcel,exportScreenExcel,exportDetailedExcel};
})();
