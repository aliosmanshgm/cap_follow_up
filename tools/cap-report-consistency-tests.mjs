import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = file => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const rawData = [
  {pq:'1.002',step:'1',action:'A',sourceFile:'cap.xlsx',sourceReportDate:'2026-01-01',progress:'Pending'},
  {pq:'1.002',step:'1',action:'A',sourceFile:'cap.xlsx',sourceReportDate:'2026-02-01',progress:'Completed'},
  {pq:'2.001',step:'1',action:'B',sourceFile:'org.xlsx',sourceReportDate:'2026-01-15',progress:'Not Completed'},
];
const pqMasterData = {'1.002':{alan:'LEG'},'2.001':{alan:'ORG'}};
const visits = [{id:'target',visitName:'İç denetim',areas:['LEG','ORG'],scope:{pqs:[{pq:'1.002',area:'LEG'},{pq:'2.001',area:'ORG'}],steps:[{pq:'1.002',step:'1',action:'LEG-STEP'},{pq:'2.001',step:'1',action:'ORG-STEP'}]}}];
const saved = {profile:'validation',area:'LEG',visitId:'target',capAsOf:'2026-01-20'};
let writtenWorkbook, pdfModel, wordModel;
const ctx = {
  console,rawData,pqMasterData,pdfMake:{},document:{addEventListener(){},getElementById(){return null;}},
  localStorage:{getItem:()=>JSON.stringify(saved)},
  getSystemIntegritySourceSnapshot:()=>({rawData,pqMasterData,visits}),
  getAssessmentImpactModel:()=>({rows:[],latestEi:null,areaCurrent:[{area:'LEG',value:null}]}),
  getAllVisitFollowUpItems:()=>[{visitId:'target',area:'LEG',title:'FOLLOW-LEG'},{visitId:'target',area:'ORG',title:'FOLLOW-ORG'}],
  IcaoVisitReport:{pdfDefinition:model=>model,downloadWord:async model=>{wordModel=model;}},
  safeDownloadPdf:model=>{pdfModel=model;},
  XLSX:{utils:{book_new:()=>({}),aoa_to_sheet:rows=>({rows}),book_append_sheet:(wb,sheet,name)=>{wb[name]=sheet;}},writeFile:wb=>{writtenWorkbook=wb;}},
};
ctx.window=ctx;
vm.createContext(ctx);
ctx.getVisitScopeStoredPqs=v=>Array.isArray(v?.scope?.pqs)?v.scope.pqs:Object.values(v?.scope?.pqs||{});
ctx.getVisitScopeStoredSteps=v=>Array.isArray(v?.scope?.steps)?v.scope.steps:Object.values(v?.scope?.steps||{});
for(const f of ['js/services/cap-current-source.js','js/modules/visit-sync.js','js/modules/reporting-center.js'])vm.runInContext(read(f),ctx,{filename:f});
const selected=ctx.CapCurrentSource.current();
assert.equal(selected.rows.length,2);
assert.equal(selected.rows[0].sourceReportDate,'2026-02-01');
assert.equal(selected.rows.filter(ctx.CapCurrentSource.completed).length,1);
console.log('PASS date-aware source removes superseded copies and respects Not Completed');
const report=ctx.getReportingCenterModel();
assert.equal(report.cap.totalSteps,1);
assert.equal(report.cap.doneSteps,0);
assert.equal(report.cap.raw[0].sourceReportDate,'2026-01-01');
assert.equal(report.latestEi,null);
console.log('PASS reporting source date and area apply without converting missing EI to zero');
ctx.exportReportingCenterPDF();await ctx.exportReportingCenterWord();ctx.exportReportingCenterExcel();
assert.deepEqual(JSON.parse(JSON.stringify(pdfModel)),JSON.parse(JSON.stringify(wordModel)));
const body=JSON.stringify(pdfModel),excel=JSON.stringify(writtenWorkbook);
for(const value of ['LEG-STEP','FOLLOW-LEG']){assert.ok(body.includes(value));assert.ok(excel.includes(value));}
for(const value of ['ORG-STEP','FOLLOW-ORG']){assert.ok(!body.includes(value));assert.ok(!excel.includes(value));}
assert.equal(writtenWorkbook.Durum_Ozeti.rows.find(row=>row[0]==='Kayıtlı resmî EI')[1],'–');
console.log('PASS PDF Word and Excel carry the same target visit and area scope');
console.log('CAP REPORT CONSISTENCY TEST RESULT: 3 PASS / 0 FAIL');

// Exercise the actual shared scope resolver and all three package exporters.
const controls={reportCenterRoot:{},reportCenterDate:{value:'2026-11-28'},reportCenterArea:{value:'LEG'},reportCenterVisit:{value:'target'},reportCenterCapDate:{value:'2026-01-20'},reportCenterVisitSource:{value:'current'}};
for(const key of ['Draft','Projection','Integrity','Documents'])controls['reportCenterInclude'+key]={checked:false};
ctx.document.getElementById=id=>controls[id]||null;ctx.document.querySelectorAll=()=>[];
ctx.makeActionKey=(pq,step)=>pq+'::'+step;
ctx.buildVisitCurrentSourceCandidates=()=>[{pq:'1.002',area:'LEG',question:'CURRENT_QUESTION',statusLabel:'Current',actionItems:[...ctx.CapCurrentSource.current().rows.filter(r=>r.pq==='1.002'),{pq:'1.002',step:'3',action:'NEW_CURRENT_STEP'}]}];
visits[0].scope.updatedAt='2026-01-05T10:00:00Z';
visits[0].scope.pqs={one:{pq:'1.002',area:'LEG'},pinned:{pq:'1.009',area:'LEG',question:'PINNED_QUESTION',catalogPqRef:{instanceId:'v1'}}};
visits[0].scope.steps={one:{pq:'1.002',area:'LEG',step:'1',action:'SAVED_ACTION'},removed:{pq:'1.002',area:'LEG',step:'2',action:'REMOVED_ACTION'}};
const original=JSON.stringify(visits[0]);
ctx.refreshReportingCenter();
const current=ctx.getReportingCenterModel();
assert.equal(current.visitScope.mode,'current');
assert.deepEqual(Array.from(current.targetSteps,s=>s.action),['A','REMOVED_ACTION','NEW_CURRENT_STEP']);
assert.equal(current.targetPqs.find(p=>p.pq==='1.009').reportSource,'Kaydedilmiş PQ sürümü');
assert.equal(current.cap.raw[0].progress,'Pending'); // Portfolio still follows its independent as-of date.
assert.equal(current.targetSteps[0].sourceReportDate,'2026-02-01');
assert.equal(current.targetSteps[1].reportSource,'Kayıtlı değer · güncel eşleşme yok');
ctx.exportReportingCenterPDF();await ctx.exportReportingCenterWord();ctx.exportReportingCenterExcel();
assert.deepEqual(JSON.parse(JSON.stringify(pdfModel)),JSON.parse(JSON.stringify(wordModel)));
for(const artifact of [JSON.stringify(pdfModel),JSON.stringify(writtenWorkbook)]){
    for(const value of ['Güncel kaynakla karşılaştırma','NEW_CURRENT_STEP','REMOVED_ACTION','Kaydedilmiş PQ sürümü','2026-02-01'])assert.ok(artifact.includes(value),value);
}
controls.reportCenterVisitSource.value='saved';ctx.refreshReportingCenter();
assert.equal(ctx.getReportingCenterModel().targetSteps[0].action,'SAVED_ACTION');
assert.equal(ctx.getReportingCenterModel().targetSteps.length,2);
assert.equal(JSON.stringify(visits[0]),original);
controls.reportCenterVisit.value='';ctx.refreshReportingCenter();assert.equal(controls.reportCenterVisitSource.disabled,true);
console.log('PASS current/saved package scope preserves the visit, handles Firebase maps, pinned PQs and removed/new CAP steps with the same export provenance');
console.log('CAP REPORT SCOPE TEST RESULT: 1 PASS / 0 FAIL');
