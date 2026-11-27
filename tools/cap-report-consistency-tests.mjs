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
for(const f of ['js/services/cap-current-source.js','js/modules/reporting-center.js'])vm.runInContext(read(f),ctx,{filename:f});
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
