import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const app=fs.readFileSync(new URL('../js/app.js',import.meta.url),'utf8').replace(/\r\n/g,'\n');
function fn(name,async=false){const a=app.indexOf('    '+(async?'async ':'')+'function '+name+'(');assert.ok(a>=0,name);return app.slice(a,app.indexOf('\n    }',a)+6);}
let allow=true,save=true,archived=0,parses=0,afterArchive=()=>{},savedPayload;
const status={textContent:''};
const base={pq:'1.001',area:'LEG',step:'1',action:'CAP action',office:'LEG',estDate:'2026-12-01',progress:'Pending',note:'Manual note',sourceFile:'cap.xlsx',sourceReportDate:'2026-11-01'};
const ctx={console,Map,Set,rawData:[{...base,sourceFileSha256:'good'}],pqMasterData:{},capImportBusy:false,capArchiveTarget:null,systemSaveInFlight:false,systemSavePending:false,
 document:{getElementById:()=>status},firebase:{auth:()=>({currentUser:{uid:'test'}})},requireAccessPermission:()=>allow,hasAccessPermission:()=>allow,
 showLoading(){},hideLoading(){},renderFileList(){},updateSystemConnectionBadge(){},saveToLocalStorage(){},
 ICADriveDocuments:{checksumFile:async f=>f.hash,archiveCapSourceDocument:async()=>{archived++;afterArchive();return{id:'registry-id'};}},
 readCapSourceFile:async f=>{parses++;return{rows:f.rows};},
 CapCurrentSource:{sourceDate:r=>r.sourceReportDate||'',areaOf:r=>r.area},
 flushPendingSystemSave:async()=>{savedPayload=structuredClone(ctx.rawData);return save;}
};
ctx.window=ctx;vm.createContext(ctx);
for(const name of ['capArchiveRows','capArchiveSignature'])vm.runInContext(fn(name),ctx);
vm.runInContext(fn('repairCapSourceArchive',true),ctx);
async function repair(file={name:'cap.xlsx',hash:'good',size:42,rows:[base]}){
 ctx.capArchiveTarget={name:'cap.xlsx',date:'2026-11-01'};
 await ctx.repairCapSourceArchive({target:{value:'',files:[file]}});
 assert.equal(ctx.capImportBusy,false);
}
let passed=0;async function check(label,test){await test();passed++;console.log('PASS',label);}
await check('wrong name and wrong checksum are rejected before any archive writes',async()=>{
 await repair({name:'wrong.xlsx',hash:'good'});assert.match(status.textContent,/özgün dosyayı seçin/);
 await repair({name:'cap.xlsx',hash:'wrong'});assert.match(status.textContent,/eşleşmiyor/);assert.equal(archived,0);
});
await check('archive repair links an existing source without importing or changing CAP data',async()=>{
 await repair();assert.equal(ctx.rawData.length,1);assert.equal(ctx.rawData[0].action,base.action);assert.equal(ctx.rawData[0].note,base.note);
 assert.equal(ctx.rawData[0].sourceDocumentRegistryId,'registry-id');assert.equal(savedPayload[0].sourceFileSize,42);assert.equal(parses,0);
});
await check('legacy sources require matching parsed CAP content before they can be linked',async()=>{
 ctx.rawData=[{...base}];const count=archived;
 await repair({name:'cap.xlsx',hash:'good',rows:[{...base,action:'Other action'}]});assert.equal(archived,count);assert.match(status.textContent,/CAP adımları/);
 await repair();assert.equal(ctx.rawData[0].sourceFileSha256,'good');assert.equal(ctx.rawData[0].note,base.note);assert.equal(parses,2);
});
await check('failed Firebase save rolls back only archive fields and allows retry',async()=>{
 ctx.rawData=[{...base}];save=false;
 ctx.flushPendingSystemSave=async()=>{ctx.rawData[0].note='Edited during save';return save;};
 await repair();assert.equal(ctx.rawData[0].sourceDocumentRegistryId,undefined);assert.equal(ctx.rawData[0].sourceFileSha256,undefined);
 assert.equal(ctx.rawData[0].note,'Edited during save');assert.match(status.textContent,/CAP bağlantısı Firebase’e kaydedilemedi/);
 save=true;await repair();assert.equal(ctx.rawData.length,1);assert.equal(ctx.rawData[0].sourceDocumentRegistryId,'registry-id');
});
await check('a removed or edited source and lost permissions cannot receive stale archive links',async()=>{
 ctx.rawData=[{...base}];afterArchive=()=>{ctx.rawData[0].action='Newer action';};await repair();assert.equal(ctx.rawData[0].sourceDocumentRegistryId,undefined);assert.match(status.textContent,/işlem sırasında değişti/);
 ctx.rawData=[{...base}];afterArchive=()=>{ctx.rawData=[];};await repair();assert.equal(ctx.rawData.length,0);
 ctx.rawData=[{...base}];afterArchive=()=>{allow=false;};await repair();assert.equal(ctx.rawData[0].sourceDocumentRegistryId,undefined);assert.match(status.textContent,/yetkisi değişti/);
});
console.log(`CAP ARCHIVE TEST RESULT: ${passed} PASS / 0 FAIL`);
