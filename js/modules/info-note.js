(function(){
  'use strict';
  const W='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const esc=v=>String(v??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  const val=v=>v===null||v===undefined||v===''?'—':String(v);
  let assetsPromise=null;
  function sections(doc){
    const result=[];let current=null;
    for(const block of doc.blocks){if(block.kind==='heading'){current={title:block.text,blocks:[]};result.push(current);}else{if(!current){current={title:'Açıklama',blocks:[]};result.push(current);}current.blocks.push(block);}}
    return result;
  }
  function rowText(block,row){return block.headers.map((h,i)=>`${h}: ${val(row[i])}`).join('\n');}
  function metadata(doc){const info=doc.info||{};return [['Konu',doc.title],['Arz Edildiği/Gönderildiği Yer Makam',info.recipient||'—'],['Hazırlayan Birim/Kurum',info.preparedBy||'—'],['Hazırlanış Tarihi',info.date||'—']];}
  function summary(doc){return [doc.info?.salutation||'Sayın Yetkili,',doc.info?.summary||'', 'Bilgilerinize arz olunur.'].filter(Boolean);}
  function preview(doc){
    const text=sections(doc).map((s,i)=>`<section class="info-note-section"><h3>${i+1}. ${esc(s.title)}</h3>${s.blocks.map(b=>b.kind==='table'?b.rows.map(row=>`<div class="info-note-record">${b.headers.map((h,j)=>`<p><b>${esc(h)}</b> ${esc(val(row[j]))}</p>`).join('')}</div>`).join(''):`<p>${esc(b.text||'').replace(/\n/g,'<br>')}</p>`).join('')}</section>`).join('');
    return `<article class="info-note"><div class="info-note-letterhead"><div><img src="assets/info-note/ministry-logo.png" alt="T.C. Ulaştırma ve Altyapı Bakanlığı"></div><strong>BİLGİ NOTU</strong></div><dl>${metadata(doc).map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl><h2>ÖZET</h2><div class="info-note-summary">${summary(doc).map(t=>`<p>${esc(t)}</p>`).join('')}</div>${text}</article>`;
  }
  function base64(bytes){let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(binary);}
  async function assets(){
    if(!assetsPromise)assetsPromise=(async()=>{
      const files=['P052-Roman.otf','P052-Bold.otf','P052-Italic.otf','P052-BoldItalic.otf'];
      const content=await Promise.all(files.map(async file=>{const response=await fetch('assets/fonts/'+file);if(!response.ok)throw Error('Bilgi notu yazı tipi yüklenemedi.');return[file,base64(new Uint8Array(await response.arrayBuffer()))];}));
      const response=await fetch('assets/info-note/ministry-logo.png');if(!response.ok)throw Error('Bilgi notu logosu yüklenemedi.');
      return {fonts:Object.fromEntries(content),logo:'data:image/png;base64,'+base64(new Uint8Array(await response.arrayBuffer()))};
    })().catch(error=>{assetsPromise=null;throw error;});
    return assetsPromise;
  }
  function pdfDefinition(doc,logo){
    const header=[{image:logo,width:132,fillColor:'#DA291C',margin:[8,7,8,7]},{text:'BİLGİ NOTU',alignment:'center',color:'#DA291C',bold:true,margin:[0,17,0,0]}];
    const merged=content=>[{...content,colSpan:2},{}];
    const body=[header,...metadata(doc).map(([k,v])=>[{text:k,bold:true},{text:val(v)}]),merged({text:'ÖZET',bold:true,alignment:'center',fillColor:'#F2F2F2'}),merged({stack:summary(doc).map(text=>({text,margin:[0,2,0,6]}))})];
    for(const [i,section] of sections(doc).entries()){
      const stack=[{text:`${i+1}. ${section.title}`,bold:true,margin:[0,4,0,7],headlineLevel:1}];
      for(const b of section.blocks){
        if(b.kind==='table'&&b.headers.length<=4)stack.push({table:{headerRows:1,widths:b.headers.map(()=>'*'),body:[b.headers.map(text=>({text,bold:true,fillColor:'#F2F2F2'})),...b.rows.map(row=>row.map(x=>({text:val(x)})))]},layout:'lightHorizontalLines',fontSize:10,margin:[0,0,0,6]});
        else if(b.kind==='table')for(const row of b.rows)stack.push({text:rowText(b,row),fontSize:11,margin:[0,2,0,9]});
        else stack.push({text:b.text||'',margin:[0,2,0,6]});
      }
      body.push(merged({stack}));
    }
    return {pageSize:'A4',pageOrientation:'portrait',pageMargins:[70.85,42.55,70.85,49.65],defaultStyle:{font:'InfoNote',fontSize:12,lineHeight:1.12,color:'#000000'},content:[{table:{headerRows:1,widths:[148.5,'*'],body},layout:{hLineWidth:()=>.6,vLineWidth:()=>.6,hLineColor:()=> '#000000',vLineColor:()=> '#000000',paddingLeft:()=>5,paddingRight:()=>5,paddingTop:()=>3,paddingBottom:()=>3}}],footer:(page,total)=>({text:`Sayfa ${page} / ${total}`,font:'InfoNote',fontSize:10,bold:true,alignment:'center',margin:[0,12,0,0]})};
  }
  async function pdf(doc){
    const loaded=await assets();pdfMake.vfs={...(pdfMake.vfs||{}),...loaded.fonts};
    pdfMake.fonts={Roboto:{normal:'Roboto-Regular.ttf',bold:'Roboto-Medium.ttf',italics:'Roboto-Italic.ttf',bolditalics:'Roboto-MediumItalic.ttf'},...(pdfMake.fonts||{}),InfoNote:{normal:'P052-Roman.otf',bold:'P052-Bold.otf',italics:'P052-Italic.otf',bolditalics:'P052-BoldItalic.otf'}};
    return window.safeDownloadPdf(pdfDefinition(doc,loaded.logo),doc.fileName||'Bilgi_Notu.pdf');
  }
  function para(text,options={}){
    return `<w:p><w:pPr>${options.heading?'<w:keepNext/>':''}<w:jc w:val="${options.center?'center':options.heading||String(text).includes('\n')?'left':'both'}"/><w:spacing w:before="0" w:after="120" w:line="276" w:lineRule="auto"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Palatino Linotype" w:hAnsi="Palatino Linotype" w:cs="Palatino Linotype"/><w:sz w:val="24"/>${options.bold?'<w:b/>':''}</w:rPr>${String(text??'').split('\n').map((line,i)=>(i?'<w:br/>':'')+`<w:t xml:space="preserve">${esc(line)}</w:t>`).join('')}</w:r></w:p>`;
  }
  function cell(content,span=1,fill='',width=3254){return `<w:tc><w:tcPr><w:tcW w:w="${span===2?9109:width}" w:type="dxa"/>${span===2?'<w:gridSpan w:val="2"/>':''}${fill?`<w:shd w:fill="${fill}"/>`:''}</w:tcPr>${content}</w:tc>`;}
  async function wordBytes(doc){
    if(typeof JSZip==='undefined')throw Error('Word rapor altyapısı yüklenemedi.');
    const response=await fetch('assets/info-note/template.docx');if(!response.ok)throw Error('Bilgi notu şablonu yüklenemedi.');
    const zip=await JSZip.loadAsync(await response.arrayBuffer()),xml=await zip.file('word/document.xml').async('string');
    const parsed=new DOMParser().parseFromString(xml,'application/xml'),table=parsed.getElementsByTagNameNS(W,'tbl')[0];
    if(!table)throw Error('Bilgi notu şablonunda tablo bulunamadı.');
    const serialize=node=>new XMLSerializer().serializeToString(node);
    const originalHeader=table.getElementsByTagNameNS(W,'tr')[0].cloneNode(true);
    let trPr=originalHeader.getElementsByTagNameNS(W,'trPr')[0];if(!trPr){trPr=parsed.createElementNS(W,'w:trPr');originalHeader.insertBefore(trPr,originalHeader.firstChild);}trPr.appendChild(parsed.createElementNS(W,'w:tblHeader'));
    const WP='http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
    for(const anchor of [...originalHeader.getElementsByTagNameNS(WP,'anchor')]){
      const inline=parsed.createElementNS(WP,'wp:inline');
      for(const name of ['extent','effectExtent','docPr','cNvGraphicFramePr','graphic']){const child=[...anchor.children].find(n=>n.localName===name);if(child)inline.appendChild(child.cloneNode(true));}
      anchor.parentNode.replaceChild(inline,anchor);
    }
    let rows=serialize(originalHeader);
    for(const [key,value] of metadata(doc))rows+=`<w:tr>${cell(para(key,{bold:true}))}${cell(para(value),1,'',5855)}</w:tr>`;
    rows+=`<w:tr>${cell(para('ÖZET',{bold:true,center:true}),2,'F2F2F2')}</w:tr><w:tr>${cell(summary(doc).map(x=>para(x)).join(''),2)}</w:tr>`;
    for(const [i,section] of sections(doc).entries()){
      rows+=`<w:tr>${cell(para(`${i+1}. ${section.title}`,{heading:true,bold:true}),2)}</w:tr>`;
      for(const b of section.blocks){
        const paragraphs=b.kind==='table'?b.rows.map(row=>rowText(b,row)):[b.text||''];
        for(const text of paragraphs)rows+=`<w:tr><w:trPr><w:cantSplit w:val="0"/></w:trPr>${cell(para(text),2)}</w:tr>`;
      }
    }
    const properties=serialize(table.getElementsByTagNameNS(W,'tblPr')[0]),grid=serialize(table.getElementsByTagNameNS(W,'tblGrid')[0]);
    const wrapper=new DOMParser().parseFromString(`<w:tbl xmlns:w="${W}">${properties}${grid}${rows}</w:tbl>`,'application/xml');
    table.parentNode.replaceChild(parsed.importNode(wrapper.documentElement,true),table);
    zip.file('word/document.xml',serialize(parsed));
    zip.file('docProps/core.xml',`<?xml version="1.0" encoding="UTF-8"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(doc.title)}</dc:title><dc:creator>${esc(doc.info?.preparedBy||'CAP Follow Up')}</dc:creator></cp:coreProperties>`);
    zip.file('word/footer1.xml',`<?xml version="1.0" encoding="UTF-8"?><w:ftr xmlns:w="${W}">${para('Sayfa ',{center:true}).replace('</w:p>','<w:fldSimple w:instr="PAGE"><w:r><w:t>1</w:t></w:r></w:fldSimple><w:r><w:t> / </w:t></w:r><w:fldSimple w:instr="NUMPAGES"><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p>')}</w:ftr>`);
    return zip.generateAsync({type:'uint8array',compression:'DEFLATE'});
  }
  async function word(doc,fileName){const bytes=await wordBytes(doc),url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'})),a=document.createElement('a');a.href=url;a.download=fileName;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function excelRows(doc){const rows=[['BİLGİ NOTU'],...metadata(doc),['ÖZET'],...summary(doc).map(x=>[x])];for(const [i,s] of sections(doc).entries()){rows.push([`${i+1}. ${s.title}`]);for(const b of s.blocks){if(b.kind==='table')rows.push(b.headers,...b.rows);else rows.push([b.text||'']);}}return rows;}
  // Excel has a 32,767-character cell limit. Keep the full source in ordered continuation rows.
  function prepareExcelWorkbook(workbook){
    let name='Uzun_Metinler',suffix=1;while(workbook.SheetNames.includes(name))name='Uzun_Metinler_'+(++suffix);
    const rows=[['Kaynak sayfa','Hücre','Parça','Toplam parça','Metin']];
    for(const sheetName of workbook.SheetNames){
      const sheet=workbook.Sheets[sheetName];
      for(const [address,cell] of Object.entries(sheet)){
        if(address.startsWith('!')||typeof cell?.v!=='string'||cell.v.length<=32000)continue;
        const chunks=[];let offset=0;
        while(offset<cell.v.length){let end=Math.min(offset+30000,cell.v.length);if(end<cell.v.length&&/[\uD800-\uDBFF]/.test(cell.v[end-1]))end--;chunks.push(cell.v.slice(offset,end));offset=end;}
        chunks.forEach((text,i)=>rows.push([sheetName,address,i+1,chunks.length,text]));
        cell.v=chunks[0]+`\n… [Tam metin: ${name} sayfası · ${sheetName}!${address} · ${chunks.length} parça]`;delete cell.w;
      }
    }
    if(rows.length>1){const sheet=XLSX.utils.aoa_to_sheet(rows);sheet['!cols']=[{wch:28},{wch:12},{wch:10},{wch:12},{wch:100}];XLSX.utils.book_append_sheet(workbook,sheet,name);}
    return workbook;
  }
  async function excel(workbook,doc,fileName){
    prepareExcelWorkbook(workbook);
    const loaded=await assets(),zip=await JSZip.loadAsync(XLSX.write(workbook,{type:'array',bookType:'xlsx'}));
    const N='http://schemas.openxmlformats.org/spreadsheetml/2006/main',R='http://schemas.openxmlformats.org/package/2006/relationships';
    const parse=text=>new DOMParser().parseFromString(text,'application/xml'),serialize=xml=>new XMLSerializer().serializeToString(xml);
    const styles=parse(await zip.file('xl/styles.xml').async('string'));
    function append(group,xml){const container=styles.getElementsByTagNameNS(N,group)[0],index=container.children.length,fragment=parse(`<root xmlns="${N}">${xml}</root>`);for(const node of [...fragment.documentElement.children])container.appendChild(styles.importNode(node,true));container.setAttribute('count',container.children.length);return index;}
    const regular=append('fonts','<font><sz val="12"/><name val="Palatino Linotype"/></font>'),bold=append('fonts','<font><b/><sz val="12"/><name val="Palatino Linotype"/></font>'),redFont=append('fonts','<font><b/><sz val="12"/><color rgb="FFDA291C"/><name val="Palatino Linotype"/></font>');
    const red=append('fills','<fill><patternFill patternType="solid"><fgColor rgb="FFDA291C"/><bgColor indexed="64"/></patternFill></fill>'),gray=append('fills','<fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F2"/><bgColor indexed="64"/></patternFill></fill>');
    const border=append('borders','<border>'+['left','right','top','bottom'].map(side=>`<${side} style="thin"><color rgb="FF000000"/></${side}>`).join('')+'<diagonal/></border>');
    const xf=(font,fill=0,center=false)=>append('cellXfs',`<xf numFmtId="0" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${center?'center':'left'}" vertical="center" wrapText="1"/></xf>`);
    const normalStyle=xf(regular),boldStyle=xf(bold),titleStyle=xf(redFont,0,true),logoStyle=xf(regular,red),summaryStyle=xf(bold,gray,true);
    const rows=[],merges=[];
    function add(cells,{merge=false,style=normalStyle,height=null}={}){
      const number=rows.length+1;
      const count=String(cells.join('\n')).split('\n').reduce((n,line)=>n+Math.max(1,Math.ceil(line.length/80)),0);
      rows.push(`<row r="${number}" ht="${height||Math.max(21,count*17+6)}" customHeight="1">${cells.map((value,i)=>`<c r="${i?'B':'A'}${number}" s="${Array.isArray(style)?style[i]:style}" t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`).join('')}</row>`);
      if(merge)merges.push(`<mergeCell ref="A${number}:B${number}"/>`);
    }
    const paragraphs=text=>{const source=String(text??'');if(!source){add(['',''],{merge:true});return;}for(let i=0;i<source.length;i+=600)add([source.slice(i,i+600),''],{merge:true});};
    add(['','BİLGİ NOTU'],{style:[logoStyle,titleStyle],height:59});
    for(const [key,value] of metadata(doc))add([key,value],{style:[boldStyle,normalStyle],height:key.startsWith('Arz')?36:24});
    add(['ÖZET',''],{merge:true,style:summaryStyle});for(const text of summary(doc))paragraphs(text);
    for(const [i,section] of sections(doc).entries()){add([`${i+1}. ${section.title}`,''],{merge:true,style:boldStyle});for(const b of section.blocks){if(b.kind==='table')for(const row of b.rows)paragraphs(rowText(b,row));else paragraphs(b.text||'');}}
    zip.file('xl/styles.xml',serialize(styles));
    zip.file('xl/worksheets/sheet1.xml',`<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="${N}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:B${rows.length}"/><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="21"/><cols><col min="1" max="1" width="31" customWidth="1"/><col min="2" max="2" width="59" customWidth="1"/></cols><sheetData>${rows.join('')}</sheetData><mergeCells count="${merges.length}">${merges.join('')}</mergeCells><printOptions horizontalCentered="1"/><pageMargins left=".8" right=".8" top=".5" bottom=".6" header=".2" footer=".2"/><pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;CSayfa &amp;P / &amp;N</oddFooter></headerFooter><drawing r:id="rIdInfoNoteDrawing"/></worksheet>`);
    zip.file('xl/worksheets/_rels/sheet1.xml.rels',`<Relationships xmlns="${R}"><Relationship Id="rIdInfoNoteDrawing" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/info-note.xml"/></Relationships>`);
    zip.file('xl/media/info-note-logo.png',loaded.logo.split(',')[1],{base64:true});
    zip.file('xl/drawings/info-note.xml','<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>152400</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>114300</xdr:rowOff></xdr:from><xdr:ext cx="1714500" cy="576300"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="1" name="Bakanlık logosu"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rIdLogo"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1714500" cy="576300"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>');
    zip.file('xl/drawings/_rels/info-note.xml.rels',`<Relationships xmlns="${R}"><Relationship Id="rIdLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/info-note-logo.png"/></Relationships>`);
    const types=parse(await zip.file('[Content_Types].xml').async('string')),T='http://schemas.openxmlformats.org/package/2006/content-types';
    if(![...types.documentElement.children].some(n=>n.getAttribute('Extension')==='png')){const n=types.createElementNS(T,'Default');n.setAttribute('Extension','png');n.setAttribute('ContentType','image/png');types.documentElement.appendChild(n);}
    const drawing=types.createElementNS(T,'Override');drawing.setAttribute('PartName','/xl/drawings/info-note.xml');drawing.setAttribute('ContentType','application/vnd.openxmlformats-officedocument.drawing+xml');types.documentElement.appendChild(drawing);zip.file('[Content_Types].xml',serialize(types));
    const data=await zip.generateAsync({type:'uint8array',compression:'DEFLATE'}),url=URL.createObjectURL(new Blob([data],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),a=document.createElement('a');a.href=url;a.download=fileName;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  function strategic(data){
        const blocks=[];
        const add=(title,rows)=>{blocks.push({kind:'heading',text:title});if(!rows?.length){blocks.push({kind:'paragraph',text:'Kayıt bulunamadı.'});return;}const headers=[...new Set(rows.flatMap(Object.keys))];blocks.push({kind:'table',headers,rows:rows.map(row=>headers.map(key=>row[key]??'—')),weights:headers.map(()=>1)});};
        add('Rapor kapsamı',[{Kapsam:data.scopeLabel,'Projeksiyon tarihi':data.targetLabel}]);
        add('Yönetim özeti',getStrategicKpiRows(data));add('Genel ve alan bazında durum',data.summaryRows);
        add('PQ kapanış projeksiyonu',data.pqRows);add('Tarihe kadar kapanması planlanan PQ’lar',data.targetPqRows);
        add('ICAO tarafından kapatılan PQ’lar',data.officialClosedRows);add('Planlanan CAP adımları',data.targetStepRows);
        add('Geciken CAP adımları',data.delayedRows);add('Tarih bilgisi eksik CAP adımları',data.dateRiskRows);
        add('CAP adımları',data.commonModel.standardized.actionItems.map(action=>buildActionExportRowFull(action.row)));
        const recipient=document.getElementById('reportCenterRecipient')?.value||'';
        return {title:'Filtre Bazlı Stratejik Değerlendirme',format:'info-note',info:{recipient,preparedBy:document.getElementById('reportCenterPreparedBy')?.value||'Sivil Havacılık Genel Müdürlüğü',date:formatLongTurkishDate(new Date()),salutation:recipient?`Sayın ${recipient},`:'Sayın Yetkili,',summary:data.note||`${data.scopeLabel} kapsamında CAP ilerlemesi ve ${data.targetLabel} tarihine ilişkin projeksiyonlar sunulmaktadır. Projeksiyonlar başarılı ICAO validasyonu varsayımına dayanır.`},blocks};
    }

  window.InfoNote={preview,metadata,summary,sections,pdfDefinition,pdf,wordBytes,word,excelRows,excel,strategic,prepareExcelWorkbook};
})();
