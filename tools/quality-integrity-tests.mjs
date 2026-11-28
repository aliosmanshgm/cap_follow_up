#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

let callback, writes=0, passed=0;
const ref={on(event,fn){callback=fn;},off(){},update(){writes++;}};
const ctx=vm.createContext({
    document:{addEventListener(){},getElementById(){return null;}},
    firebase:{auth:()=>({currentUser:{uid:'test'}}),database:()=>({ref:()=>ref})},
    console, isIcaoPqLibraryLoaded:()=>true
});
ctx.window=ctx;
for(const file of ['js/services/cap-current-source.js','js/modules/system-integrity.js','js/modules/action-center.js']){
    vm.runInContext(fs.readFileSync(new URL('../'+file,import.meta.url),'utf8'),ctx,{filename:file});
}
const capRow=(pq,when,action)=>({pq,area:'LEG',step:'1',action,sourceReportDate:when});
const raw=[
    capRow('1.010','2026-03-01','Legacy row'),
    capRow('1.029','2026-03-01','Earlier date'),
    capRow('1.029','2026-04-01','First active step'),
    capRow('1.029','2026-04-01','Second active step')
];
const master={'1.029':{alan:'LEG'}};
const current=ctx.CapCurrentSource.select(raw,master);
const official=(id,name)=>({id,visitName:name,visitType:'icao_official',status:'completed',areas:['LEG'],scope:{pqs:{'0':{pq:'1.029'}}}});
let visits=[official('a','CMAA'),official('b','ICVM'),official('c','ICVM')];
let candidate={key:'cap29',pq:'1.029',area:'LEG',effectiveStatus:'ready',link:{status:'unmatched'},internalReviewStatus:'ready',evidenceComplete:true,targetVisitId:'b'};
ctx.getVisitRecords=()=>visits;
ctx.getValidationCandidateRows=()=>[candidate];
ctx.getSystemIntegritySourceSnapshot=()=>({rawData:raw,currentCapRows:current.rows,pqMasterData:master,visits});
const issues=()=>ctx.buildSystemIntegrityModel().issues;
const tasks=()=>ctx.getActionCenterTasks();
const action=(sourceType,sourceId)=>tasks().find(t=>t.sourceType===sourceType&&t.sourceId===sourceId);
function check(label,test){test();passed++;console.log('PASS',label);}
check('repeated steps are detected before selection collapses them, restricted to the current area source',()=>{
    assert.deepEqual(Array.from(current.rows,r=>r.action),['Second active step']);
    assert.deepEqual(Array.from(current.duplicateSteps,x=>x.count),[2]);
    assert.equal(ctx.CapCurrentSource.select(raw,master,'2026-03-01').duplicateSteps.length,0);
});
check('CAP integrity uses exactly the same diagnostic and excludes historical CAP rows',()=>{
    const expected=ctx.capPqLinkDiagnostic('1.029',master['1.029'],current.rows[0]).issue;
    assert.deepEqual(Array.from(issues().filter(i=>i.domain==='cap'),i=>i.id),[expected.id]);
    assert.equal(expected.severity,'critical');
    assert.equal(ctx.capPqLinkDiagnostic('1.029',{}, {pq:'1.029',pqLink:{status:'linked'}}).issue.code,'cap-ref-incomplete');
    assert.equal(ctx.capPqLinkDiagnostic('1.029',{}, {pq:'1.029',pqLink:{status:'ambiguous'}}).issue.code,'cap-ambiguous');
});
check('map-shaped scope data matches real PQs and empty concepts cannot mask a missing assignment',()=>{
    assert.equal(issues().some(i=>i.code==='assignment-scope-missing'),false);
    candidate={...candidate,pq:'1.031'};
    assert.equal(issues().some(i=>i.code==='assignment-scope-missing'),true);
    candidate={...candidate,pq:'1.029'};
});
check('result diagnostics remain distinct for same-name visits while each visit has just one automatic task',()=>{
    const relevant=issues().filter(i=>i.code==='official-completed-no-result');
    assert.equal(new Set(relevant.map(i=>i.id)).size,3);
    assert.equal(tasks().filter(t=>t.sourceType==='visit'&&t.sourceId.startsWith('result::')).length,3);
    assert.equal(tasks().filter(t=>['official-completed-no-result','ready-link'].includes(t.meta?.code)).length,0);
});
check('old overrides appear on the surviving task and an ambiguous legacy name never copies notes to two visits',()=>{
    const model=issues();
    const target=model.find(i=>i.action?.visitId==='a'&&i.code==='official-completed-no-result');
    const capLink=model.find(i=>i.code==='cap-unmatched');
    assert.equal(model.some(i=>i.code==='ready-link'),false);
    const safe=v=>v.replace(/[^A-Za-z0-9_-]+/g,'_');
    ctx.startActionCenterListener();
    callback({val:()=>({overrides:{
        [safe('auto::integrity::'+target.action.legacyIssueId)]:{notes:'Historical note'},
        [safe('auto::integrity::visit::official-completed-no-result::ICVM')]:{notes:'Ambiguous note'},
        [safe('auto::integrity::'+capLink.action.relatedIssueIds[0])]:{owner:'Link owner'},
        [safe('auto::visit::result::a')]:{owner:'Primary owner'}
    }})});
    assert.ok(action('visit','result::a').relatedTaskKeys.includes('auto::integrity::'+safe(target.action.legacyIssueId)));
    assert.ok(!action('visit','result::b').relatedTaskKeys.includes('auto::integrity::'+safe('visit::official-completed-no-result::ICVM')));
    assert.ok(action('integrity',capLink.id).relatedTaskKeys.includes('auto::integrity::'+safe(capLink.action.relatedIssueIds[0])));
    assert.equal(action('visit','result::a').notes,'Historical note');
    assert.equal(action('visit','result::a').owner,'Primary owner');
    assert.equal(action('visit','result::b').notes,'');
    assert.equal(action('visit','result::c').notes,'');
    assert.equal(action('integrity',capLink.id).owner,'Link owner');
    assert.equal(writes,0);
});
check('a completed result disappears from both diagnostics and tasks when a result is recorded',()=>{
    visits=visits.map(v=>v.id==='a'?{...v,icaoValidation:{records:{x:{pq:'1.029',finalResult:'satisfactory'}}}}:v);
    assert.ok(!issues().some(i=>i.code==='official-completed-no-result'&&i.action.visitId==='a'));
    assert.ok(!action('visit','result::a'));
});
console.log('QUALITY INTEGRITY TEST RESULT: '+passed+' PASS / 0 FAIL');
