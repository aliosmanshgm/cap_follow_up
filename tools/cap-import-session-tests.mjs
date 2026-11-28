import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const app=fs.readFileSync(new URL('../js/app.js',import.meta.url),'utf8').replace(/\r\n/g,'\n');
const a=app.indexOf('    window.commitCapImport = async function() {'),b=app.indexOf("    document.getElementById('docxInput')",a);
assert.ok(a>=0&&b>a);
async function run(error){
 let writes=0;
 const controls={capImportFullCoverage:{checked:true},capImportArchive:{checked:true},capImportConfirm:{},capImportStatus:{}};
 const ctx={console,Set,Map,capImportBusy:false,capImportPlan:[{file:{name:'new.xlsx',size:3},areas:['LEG'],master:{},rows:[{pq:'1.001',step:'1',action:'New CAP'}],checksum:'hash'}],
  rawData:[{pq:'1.001',step:'1',action:'Historical CAP',sourceFile:'old.xlsx',note:'Keep'}],pqMasterData:{},loadedFiles:new Set(['old.xlsx']),systemSaveInFlight:false,systemSavePending:false,
  document:{getElementById:id=>controls[id],querySelectorAll:()=>[{value:'2026-11-28'}]},firebase:{auth:()=>({currentUser:{uid:'test'}})},
  requireAccessPermission:()=>true,hasAccessPermission:()=>true,
  ICADriveDocuments:{archiveCapSourceDocument:async()=>{if(error)throw error;return{id:'doc'};}},
  CapCurrentSource:{sourceDate:r=>r.sourceReportDate||''},
  showLoading(){},hideLoading(){},renderCapImportPlan(){},cleanupCapSourceBeforeReimport(){},recalculateGlobalStateFromFiles(){},
  flushPendingSystemSave:async()=>{writes++;return true;},renderFileList(){},refreshAllFilters(){},render(){},alert:message=>{throw Error(message);}
 };
 ctx.window=ctx;vm.createContext(ctx);vm.runInContext(app.slice(a,b),ctx);await ctx.commitCapImport();return{ctx,writes,status:controls.capImportStatus.textContent};
}
const interrupted=await run(Object.assign(new Error('Session changed'),{code:'DRIVE_SESSION_CHANGED'}));
assert.equal(interrupted.writes,0);assert.equal(interrupted.ctx.rawData.length,1);assert.equal(interrupted.ctx.rawData[0].note,'Keep');assert.equal(interrupted.ctx.capImportPlan.length,1);
console.log('PASS a session interruption aborts the CAP commit and preserves its preview for an explicit retry');
const outage=await run(new Error('Temporary Drive outage'));
assert.equal(outage.writes,1);assert.equal(outage.ctx.rawData[1].action,'New CAP');assert.equal(outage.ctx.rawData[1].sourceDocumentRegistryId,undefined);
assert.match(outage.status,/Firebase’e kaydedildi.*Drive’a arşivlenemedi/s);
console.log('PASS a temporary archive failure still permits the independent CAP import');
const archived=await run();assert.equal(archived.writes,1);assert.equal(archived.ctx.rawData[1].sourceDocumentRegistryId,'doc');
console.log('PASS a normal archived CAP source retains its document relationship');
console.log('CAP IMPORT SESSION TEST RESULT: 3 PASS / 0 FAIL');
