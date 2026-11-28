import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {visitStagesFixture} from './fixtures/visit-stages-data.mjs';
const ctx={console,document:{addEventListener(){},getElementById(){return null;}}};ctx.window=ctx;vm.createContext(ctx);
for(const file of ['js/services/cap-current-source.js','js/services/visit-outcomes.js','js/modules/dashboard-overview.js','js/modules/ei-goals.js'])vm.runInContext(fs.readFileSync(new URL('../'+file,import.meta.url),'utf8'),ctx);
let passed=0;function check(label,test){test();passed++;console.log('PASS',label);}
check('goals retain CMAA baseline, official reference and draft visit results as distinct values',()=>{
 const m=ctx.EiGoals.build(visitStagesFixture());
 assert.ok(Math.abs(m.baseline.metrics.Overall.ei-100/3)<.01);assert.equal(m.model.current.metrics.Overall.ei,50);
 assert.deepEqual(Array.from(m.stages,s=>s.type),['OSVA','ICVM']);assert.equal(m.stages[1].phase,'draft');
 assert.ok(Math.abs(m.stages[1].metrics.Overall.ei-200/3)<.01);assert.equal(m.stages[0].cells.LEG.inScope,false);
});
check('completed CAPs remain candidates and never change the registered official EI',()=>{
 const input=visitStagesFixture();input.capRows=input.capRows.map(r=>({...r,progress:'Completed'}));const m=ctx.EiGoals.build(input),r=m.rows[0];
 assert.equal(r.current.ei,50);assert.equal(r.projection.candidateCount,2);assert.ok(Math.abs(r.projection.candidateEI-500/6)<.01);
 assert.equal(r.goals[0].kind,'candidate');assert.equal(r.goals.at(-1).label,'CAP kapsamı yetersiz');
});
check('target dates use the last open CAP step of a PQ and each PQ contributes once',()=>{
 const input=visitStagesFixture();for(const r of input.capRows)if(r.pq==='1.003'){r.estDate=r.step==='2'?'2028-12-01':'2027-01-01';r.progress='In progress';}
 const r=ctx.EiGoals.build(input).rows[0];assert.equal(r.ready.length,1);assert.equal(r.scheduled.length,1);assert.equal(r.scheduled[0].date.getFullYear(),2028);
 assert.equal(r.goals[1].kind,'planned');assert.equal(r.goals[1].label,new Date('2028-12-01T12:00:00').toLocaleDateString('tr-TR'));
});
check('missing PQ identities or denominator yield an explicit missing-source result',()=>{
 const input=visitStagesFixture();input.states=input.states.map(s=>({...s,pqStates:{}}));const row=ctx.EiGoals.build(input).rows[0];
 assert.equal(row.projection.theoreticalEI,null);assert.equal(row.goals.at(-1).label,'Hesaplanamıyor');
 assert.match(row.goals.at(-1).note,/NS durumları eksik/);
});
check('a missing CMAA source never substitutes the later OSVA baseline',()=>{
 const input=visitStagesFixture();input.events=input.events.filter(e=>e.type!=='CMAA');input.visits=input.visits.filter(v=>v.id!=='cmaa_visit');
 const m=ctx.EiGoals.build(input);assert.equal(m.baseline.metrics.Overall.ei,null);assert.equal(m.model.current.metrics.Overall.ei,50);
});
check('custom reports use the same weighted official EI and count only eligible NS CAP projections',()=>{
 const input=visitStagesFixture(),rows=[{Kapsam:'TÜRKİYE GENELİ'},{Kapsam:'LEG'}];
 ctx.EiGoals.decorateStrategic(rows,['LEG','ORG'],new Date('2027-01-01T00:00:00'),input.capRows,input);
 assert.equal(rows[0]['Resmî EI'],'%50,00');assert.equal(rows[0]['CMAA EI'],'%33,33');
 assert.equal(rows[0]['Resmî Kapalı PQ'],1);assert.equal(rows[0]['Seçili Tarih EI'],'%83,33');assert.equal(rows[0]['Tüm CAP Potansiyel EI'],'%83,33');assert.equal(rows[1]['Resmî EI'],'%25,00');
});
console.log(`EI GOALS TEST RESULT: ${passed} PASS / 0 FAIL`);
