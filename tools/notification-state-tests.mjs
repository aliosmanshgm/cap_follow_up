import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

let now=Date.parse('2026-11-28T10:00:00Z'),listener,authListener,browserCount=0,writes=0;
class Clock extends Date {constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
let task={key:'auto::visit::result_a',relatedTaskKeys:['auto::integrity::legacy_a'],isAuto:true,overlay:{},status:'new',priority:'high',owner:'Owner',unit:'LEG',targetDate:'2026-11-25',timing:{code:'overdue',days:3},title:'Visit result'};
const safe=v=>v.replace(/[^A-Za-z0-9_-]+/g,'_');
const oldKey=safe('action::auto::integrity::legacy_a'),key=safe('action::'+task.key);
const legacy='new|high|2026-11-25|overdue|2|high|Owner|LEG';
let data={settings:{browserEnabled:true},states:{[oldKey]:{readFingerprint:legacy,snoozeFingerprint:legacy,snoozeUntil:'2026-11-30T10:00:00Z'}}};
const user={uid:'test'};
function update(path,fields){
    writes++;
    for(const [field,value] of Object.entries(fields)){
        const parts=(path.replace('icao_notification_center/users/test/','')+'/'+field).split('/');
        let node=data;for(const part of parts.slice(0,-1))node=node[part]??={};
        if(value===null)delete node[parts.at(-1)];else node[parts.at(-1)]=value;
    }
    listener?.({val:()=>data});return Promise.resolve();
}
class BrowserNotification {static permission='granted';constructor(){browserCount++;}}
const ctx={console,Date:Clock,Notification:BrowserNotification,document:{visibilityState:'visible',addEventListener(event,fn){if(event==='DOMContentLoaded')fn();},getElementById(id){return id==='tab-notifications'?{}:null;},querySelectorAll:()=>[]},setTimeout:fn=>fn(),setInterval(){},alert:message=>{throw Error(message);},getActionCenterTasks:()=>[task],firebase:{auth:()=>({currentUser:user,onAuthStateChanged(fn){authListener=fn;fn(user);}}),database:()=>({ref:path=>({on(event,fn){listener=fn;fn({val:()=>data});},off(){listener=null;},update:fields=>update(path,fields)})})}};
ctx.window=ctx;vm.createContext(ctx);
vm.runInContext(fs.readFileSync(new URL('../js/modules/notification-center.js',import.meta.url),'utf8'),ctx);
const row=()=>ctx.getNotificationCenterRows()[0];
let passed=0;
async function check(label,fn){await fn();passed++;console.log('PASS',label);}
await check('legacy alias read and snooze survive a day change without migration writes',()=>{
    assert.equal(row().uiState.read,true);assert.equal(row().uiState.snoozed,true);
    now+=86400000;task={...task,priority:'critical',timing:{code:'overdue',days:30}};
    assert.equal(row().uiState.snoozed,true);assert.equal(writes,0);assert.equal(browserCount,0);
});
await check('canonical edits preserve inherited state and snooze expires at its actual deadline',async()=>{
    await ctx.markNotificationRead(row().key);
    assert.equal(data.states[key].aliasesResolved,true);assert.equal(row().uiState.snoozed,true);
    now=Date.parse('2026-11-30T10:00:00Z');assert.equal(row().uiState.snoozed,false);assert.equal(row().uiState.read,true);
});
await check('restore clears an inherited dismissal permanently, including Firebase null deletion',async()=>{
    delete data.states[key];data.states[oldKey].dismissedFingerprint=legacy;listener({val:()=>data});
    assert.equal(row().uiState.dismissed,true);await ctx.restoreNotification(row().key);
    assert.equal(row().uiState.dismissed,false);assert.equal(row().uiState.snoozed,false);
    listener({val:()=>data});assert.equal(row().uiState.dismissed,false);
});
await check('real task edits revive a notification, automatic urgency alone does not',async()=>{
    await ctx.snoozeNotification(row().key,2);
    task={...task,timing:{code:'overdue',days:31},priority:'high'};assert.equal(row().uiState.snoozed,true);
    for(const field of ['targetDate','owner','unit','status']){
        const prior=task[field];task[field]='changed';assert.equal(row().uiState.snoozed,false,field);task[field]=prior;
    }
    task.overlay={priority:'critical'};assert.equal(row().uiState.snoozed,false);task.overlay={};
    task={...task,isAuto:false};await ctx.markNotificationRead(row().key);task.priority='critical';assert.equal(row().uiState.read,false);
});
await check('browser delivery also recognizes a legacy alias across timing changes',()=>{
    task={...task,isAuto:true,priority:'high'};
    data.states={[oldKey]:{lastBrowserFingerprint:legacy}};listener({val:()=>data});
    assert.equal(browserCount,0);
    task.owner='new owner';listener({val:()=>data});assert.equal(browserCount,1);
    task.timing.days++;listener({val:()=>data});assert.equal(browserCount,1);
});
await check('signing out clears per-user notification state',()=>{
    authListener(null);assert.equal(row().uiState.read,false);assert.equal(row().uiState.snoozed,false);
});
console.log(`NOTIFICATION STATE TEST RESULT: ${passed} PASS / 0 FAIL`);
let calls=0;
const table={innerHTML:''},pageStatus={textContent:''};
const controls={notificationTableBody:table,notificationPageStatus:pageStatus};
ctx.document.getElementById=id=>controls[id]||(id==='tab-notifications'?{}:null);
ctx.getActionCenterTasks=()=>{calls++;return Array.from({length:2500},(_,i)=>({...task,key:'task-'+i,title:'Task '+i}));};
ctx.renderNotificationCenter();assert.equal(calls,1);assert.equal((table.innerHTML.match(/class="notification-row /g)||[]).length,100);
assert.match(pageStatus.textContent,/1 \/ 25/);
ctx.changeNotificationPage(1);assert.match(pageStatus.textContent,/2 \/ 25/);
assert.equal(ctx.getNotificationCenterRows().length,2500);
console.log('PASS one task calculation per render, bounded DOM rows and complete export model');
console.log('NOTIFICATION PERFORMANCE TEST RESULT: 1 PASS / 0 FAIL');
