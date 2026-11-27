#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../js/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
function sourceOf(name) {
    const start = source.indexOf('    function ' + name + '(');
    assert.ok(start >= 0, name);
    const end = source.indexOf('\n    }', start);
    assert.ok(end > start, name);
    return source.slice(start, end + 6);
}

let activeTab = 'visit-scope';
let showState = false;
let visitListener;
let writes = 0;
const renders = [];
const records = {
    internal: {id:'stale-embedded-id',visitName:'SHGM',visitType:'internal',areas:['LEG']},
    second: {visitName:'CAP ziyareti',visitType:'cap_followup',areas:['ORG']},
    icao: {visitName:'ICVM',visitType:'icao_official',areas:['LEG']},
    deleted: {visitName:'Silinen',visitType:'internal',isDeleted:true,areas:['LEG']}
};
const doc = {
    getElementById(id) {
        if (id === 'icaoStateResultsPanel') return {hidden:!showState};
        return null;
    },
    querySelector() { return {id:'tab-'+activeTab}; }
};
const ctx = vm.createContext({
    console, document:doc, icaoVisits:structuredClone(records), visitWorkflowId:'',
    visitArrayValue:value=>Array.isArray(value)?value:Object.values(value||{}),
    getVisitScopeStoredPqs:()=>[], getVisitUnits:()=>[],
    stopVisitFirebaseListener(){}, showAppRuntimeToast(){},
    firebase:{auth:()=>({currentUser:{uid:'test'}})},
    db:{ref:()=>({on(event,listener){visitListener=listener;}, update(){writes++;}})}
});
ctx.window = ctx;
ctx.switchTab = tab => {activeTab=tab; ctx.renderActiveVisitScreen(tab); return true;};
for (const fn of [
    'renderVisitModule','renderVisitScopeModule','renderVisitWorkspaceModule','renderVisitFollowUpModule',
    'renderVisitConsultationModule','renderVisitReportsModule','renderVisitManagementDashboard',
    'renderVisitAnalysisModule','renderVisitAuditTrail','renderIcaoClosedList','renderIcaoOfficialVisitModule'
]) ctx[fn] = () => renders.push(fn);
for (const name of [
    'getVisitType','isIcaoOfficialVisit','getVisitRecords','findVisitRecord','getSelectedVisitWorkflowRecord',
    'inSelectedVisitWorkflow','chooseVisitWorkflow','renderActiveVisitScreen','startVisitFirebaseListener',
    'getInternalWorkflowVisitRecords','getVisitReportSelectedVisits','visitScopeRevision'
]) {
    const singleLine = ['getVisitType','isIcaoOfficialVisit'].includes(name);
    const code = singleLine ? source.split('\n').find(line=>line.startsWith('    function '+name+'(')) : sourceOf(name);
    vm.runInContext(code,ctx,{filename:name});
}

let passed = 0;
function check(name, fn) { fn(); passed++; console.log('PASS',name); }
function takeRenders() { return renders.splice(0); }
function reportIds() { return Array.from(ctx.getVisitReportSelectedVisits(), visit=>visit.id); }

check('visits use the Firebase key and reject deleted or missing selections',()=>{
    assert.equal(ctx.chooseVisitWorkflow('internal','visit-scope'),true);
    assert.equal(ctx.getSelectedVisitWorkflowRecord().id,'internal');
    assert.equal(ctx.chooseVisitWorkflow('deleted'),false);
    assert.equal(ctx.chooseVisitWorkflow('toString'),false);
    assert.equal(ctx.getSelectedVisitWorkflowRecord().id,'internal');
    assert.deepEqual(takeRenders(),['renderVisitScopeModule']);
    assert.equal(writes,0);
});
check('the same visit context scopes internal reports across tabs',()=>{
    ctx.switchTab('visit-reports');
    assert.deepEqual(reportIds(),['internal']);
    assert.deepEqual(takeRenders(),['renderVisitReportsModule']);
    ctx.chooseVisitWorkflow('icao');
    assert.deepEqual(reportIds(),[]);
    ctx.chooseVisitWorkflow('');
    assert.deepEqual(reportIds(),['second','internal']);
    takeRenders();
});
check('live updates render only the open visit stage and clear a deleted selection',()=>{
    ctx.chooseVisitWorkflow('internal','visit-scope');
    takeRenders();
    ctx.startVisitFirebaseListener();
    const latest=structuredClone(records);
    latest.second.objective='Güncellendi';
    visitListener({val:()=>latest});
    assert.equal(ctx.getSelectedVisitWorkflowRecord().id,'internal');
    assert.deepEqual(takeRenders(),['renderVisitScopeModule']);
    latest.internal.isDeleted=true;
    visitListener({val:()=>latest});
    assert.equal(ctx.getSelectedVisitWorkflowRecord(),null);
    assert.deepEqual(takeRenders(),['renderVisitScopeModule']);
});
check('published state results and per-visit ICAO outcomes refresh independently',()=>{
    ctx.chooseVisitWorkflow('icao','icao-visit-validation');
    assert.deepEqual(takeRenders(),['renderIcaoOfficialVisitModule']);
    showState=true;
    visitListener({val:()=>structuredClone(records)});
    assert.deepEqual(takeRenders(),['renderIcaoClosedList']);
    assert.equal(ctx.getSelectedVisitWorkflowRecord().id,'icao');
    activeTab='dashboard';
    visitListener({val:()=>structuredClone(records)});
    assert.deepEqual(takeRenders(),[]);
});
check('equivalent scope revisions survive empty fields and database property ordering',()=>{
    const revisionA=ctx.visitScopeRevision({scope:{updatedAt:'x'},preparation:{general:{agenda:'Meeting',notes:'',questions:'Q'}}});
    const revisionB=ctx.visitScopeRevision({scope:{updatedAt:'x'},preparation:{general:{questions:'Q',agenda:'Meeting'}}});
    assert.equal(revisionA,revisionB);
    assert.notEqual(revisionA,ctx.visitScopeRevision({scope:{updatedAt:'x'},preparation:{general:{agenda:'New',questions:'Q'}}}));
});
console.log('VISIT WORKFLOW TEST RESULT: '+passed+' PASS / 0 FAIL');
