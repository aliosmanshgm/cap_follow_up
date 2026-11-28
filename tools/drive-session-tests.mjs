import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
const source=fs.readFileSync(new URL('../js/modules/drive-documents.js',import.meta.url),'utf8');
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return{promise,resolve};};
const tick=()=>new Promise(setImmediate);
const snapshot=raw=>({exists:()=>!!raw,val:()=>raw});
function harness(){
 const authListeners=[],listeners=[],reads=[],writes=[],clients=[],alerts=[];
 let writer=async()=>{};
 let fetcher=async url=>({ok:true,status:200,headers:new Headers({'content-type':'application/json'}),json:async()=>new URL(url).searchParams.get('q')?.includes('mimeType=')?{files:[{id:'type-folder'}]}:{files:[]}});
 const auth={currentUser:null,onAuthStateChanged(fn){authListeners.push(fn);fn(this.currentUser);return()=>{};}};
 const db={ref:path=>({on(event,callback,error){listeners.push({path,callback,error,active:true});},off(event,callback){for(const l of listeners)if(l.path===path&&l.callback===callback)l.active=false;},once(){const pending=deferred();reads.push({path,...pending});return pending.promise;},async set(value){writes.push({path,value});await writer(path,value);}})};
 const controls={};
 const ctx={console:{...console,warn(){}},Map,Set,Promise,Date,Headers,Blob,crypto:webcrypto,Uint8Array,db,firebase:{auth:()=>auth},
  document:{readyState:'complete',getElementById:id=>controls[id]||null,querySelector:()=>null},
  google:{accounts:{oauth2:{initTokenClient(config){const client={...config,requestAccessToken(){client.requested=true;}};clients.push(client);return client;},revoke(){}}}},
  fetch:(...args)=>fetcher(...args),showAppRuntimeToast(){},alert:msg=>alerts.push(msg),hasAccessPermission:()=>true};
 ctx.window=ctx;vm.createContext(ctx);vm.runInContext(source,ctx);
 const api=ctx.ICADriveDocuments;
 const login=uid=>{auth.currentUser=uid?{uid,email:uid+'@example.invalid'}:null;for(const fn of authListeners)fn(auth.currentUser);};
 const metadata=(label='A',settings={})=>({settings:{clientId:'client',rootFolderId:'root-'+label,...settings},records:{['doc-'+label]:{name:label,driveFileId:'file-'+label}}});
 const emit=(raw=metadata())=>listeners.filter(l=>l.active).forEach(l=>l.callback(snapshot(raw)));
 const connect=()=>Object.assign(api.state,{accessToken:'token-A',tokenExpiresAt:Date.now()+3600000,connected:true,accountLabel:'Account A'});
 return{api,login,emit,metadata,connect,ctx,controls,listeners,reads,writes,clients,alerts,setFetcher:fn=>{fetcher=fn;},setWriter:fn=>{writer=fn;}};
}
let passed=0,failed=0;
async function check(label,test){try{await test();passed++;console.log('PASS',label);}catch(e){failed++;console.error('FAIL',label,'—',e.message);}}
await check('signout clears the Drive connection, document cache and live subscription',async()=>{
 const h=harness();h.login('A');h.emit();h.connect();h.api.state.folderCache.set('type:cap-source','old-folder');h.login(null);
 assert.equal(h.api.tokenUsable(),false);assert.equal(h.api.state.accountLabel,'');assert.equal(h.api.allRecords().length,0);
 assert.equal(h.api.state.folderCache.size,0);assert.equal(h.listeners.filter(l=>l.active).length,0);
});
await check('switching accounts attaches a fresh subscription and ignores late old events',async()=>{
 const h=harness();h.login('A');h.emit();const old=h.listeners.at(-1);h.login('B');h.emit(h.metadata('B'));
 old.callback(snapshot(h.metadata('STALE')));assert.equal(h.api.allRecords()[0]?.name,'B');
 assert.equal(h.listeners.filter(l=>l.active).length,1);
});
await check('refreshing the same Firebase user retains the active Drive connection and listener',async()=>{
 const h=harness();h.login('A');h.emit();h.connect();h.login('A');
 assert.equal(h.api.tokenUsable(),true);assert.equal(h.listeners.length,1);
});
await check('concurrent document reads all wait for the shared Firebase request',async()=>{
 const h=harness();h.login('A');let secondDone=false;
 const first=h.api.loadHub(),second=h.api.loadHub().then(()=>{secondDone=true;});await tick();
 assert.equal(h.reads.length,1);assert.equal(secondDone,false);
 h.reads[0].resolve(snapshot(h.metadata()));await Promise.all([first,second]);assert.equal(h.api.allRecords()[0].name,'A');
});
await check('a delayed Firebase read from an old login cannot replace the new account cache',async()=>{
 const h=harness();h.login('A');const pending=h.api.loadHub();await tick();h.login('B');h.emit(h.metadata('B'));
 h.reads[0].resolve(snapshot(h.metadata('STALE')));await pending;assert.equal(h.api.allRecords()[0].name,'B');
});
await check('an OAuth response arriving after signout cannot restore the old token',async()=>{
 const h=harness();h.login('A');h.emit();const pending=h.api.connectDrive();await tick();const client=h.clients[0];assert.ok(client?.requested);
 h.login(null);client.callback({access_token:'late-token',expires_in:3600});await pending;
 assert.equal(h.api.state.accessToken,'');assert.equal(h.api.state.connected,false);
});
await check('disconnect cancels a pending OAuth grant instead of allowing it to reconnect',async()=>{
 const h=harness();h.login('A');h.emit();const pending=h.api.connectDrive();await tick();const client=h.clients[0];
 await h.api.disconnectDrive();client.callback({access_token:'late-token',expires_in:3600});await pending;
 assert.equal(h.api.state.accessToken,'');assert.equal(h.api.state.connected,false);
});
await check('concurrent connect clicks share one OAuth request and popup errors finish cleanly',async()=>{
 const h=harness();h.login('A');h.emit();const first=h.api.connectDrive(),second=h.api.connectDrive();await tick();
 assert.equal(h.clients.length,1);assert.equal(h.clients[0].requested,true);
 h.clients[0].error_callback({type:'popup_closed'});await Promise.all([first,second]);assert.equal(h.api.state.connected,false);
});
await check('changing the configured root invalidates cached document type folders',async()=>{
 const h=harness();h.login('A');h.emit();h.api.state.folderCache.set('type:cap-source','old-folder');h.emit(h.metadata('A',{rootFolderId:'new-root'}));
 assert.equal(h.api.state.folderCache.size,0);
});
await check('an upload completing after logout and login cannot register a file in the new session',async()=>{
 const h=harness();h.login('A');h.emit();h.connect();const uploading=deferred(),started=deferred();
 h.setFetcher(async url=>url.includes('/upload/')?(started.resolve(),uploading.promise):{ok:true,status:200,headers:new Headers({'content-type':'application/json'}),json:async()=>new URL(url).searchParams.get('q')?.includes('mimeType=')?{files:[{id:'folder-A'}]}:{files:[]}});
 const file={name:'CAP.docx',size:3,type:'application/octet-stream',arrayBuffer:async()=>new Uint8Array([1,2,3]).buffer};
 const pending=h.api.archiveCapSourceDocument(file).then(()=>null,e=>e);
 await started.promise;
 h.login(null);h.login('A');h.emit();
 uploading.resolve({ok:true,status:200,headers:new Headers({'content-type':'application/json'}),json:async()=>({id:'uploaded-old-session'})});
 const error=await pending;assert.ok(error,'stale upload must be rejected');assert.equal(h.writes.length,0);
});
await check('a late read cannot overwrite metadata already delivered by the live listener',async()=>{
 const h=harness();h.login('A');const pending=h.api.loadHub();await tick();h.emit(h.metadata('NEWER'));
 h.reads[0].resolve(snapshot(h.metadata('OLD')));await pending;assert.equal(h.api.allRecords()[0].name,'NEWER');
});
await check('the same user can resubscribe after a listener error without retaining duplicate listeners',async()=>{
 const h=harness();h.login('A');h.emit();h.listeners.at(-1).error(Error('test disconnected'));
 h.login('A');h.emit(h.metadata('RECOVERED'));assert.equal(h.listeners.filter(l=>l.active).length,1);assert.equal(h.api.allRecords()[0].name,'RECOVERED');
});
await check('an interrupted folder lookup does not create a folder under a newly signed-in account',async()=>{
 const h=harness();h.login('A');h.emit();h.connect();const lookup=deferred(),started=deferred();let folderWrites=0;
 h.setFetcher(async(url,options)=>{
  const q=new URL(url).searchParams.get('q')||'';
  if(q.includes('mimeType=')){started.resolve();return lookup.promise;}
  if(options?.method==='POST')folderWrites++;
  return {ok:true,status:200,headers:new Headers({'content-type':'application/json'}),json:async()=>({files:[]})};
 });
 const file={name:'CAP.docx',size:3,arrayBuffer:async()=>new Uint8Array([1,2,3]).buffer};
 const pending=h.api.archiveCapSourceDocument(file).then(()=>null,e=>e);await started.promise;
 h.login('B');h.emit(h.metadata('B'));h.connect();
 lookup.resolve({ok:true,status:200,headers:new Headers({'content-type':'application/json'}),json:async()=>({files:[]})});
 assert.ok(await pending);assert.equal(folderWrites,0);assert.equal(h.writes.length,0);
});
await check('a registry write acknowledged after an account switch cannot repopulate the new session cache',async()=>{
 const h=harness();h.login('A');h.emit();h.connect();const writing=deferred(),started=deferred();
 h.setFetcher(async url=>({ok:true,status:200,headers:new Headers({'content-type':'application/json'}),json:async()=>({files:[{id:'existing-drive-file'}]})}));
 h.setWriter(async()=>{started.resolve();await writing.promise;});
 const file={name:'CAP.docx',size:3,arrayBuffer:async()=>new Uint8Array([1,2,3]).buffer};
 const pending=h.api.archiveCapSourceDocument(file).then(()=>null,e=>e);await started.promise;
 h.login('B');h.emit(h.metadata('B'));writing.resolve();
 assert.ok(await pending);assert.deepEqual(Array.from(h.api.allRecords(),r=>r.name),['B']);
});
await check('a normal connection can create its root, archive a CAP and reuse the existing file',async()=>{
 const h=harness();h.login('A');h.emit(h.metadata('A',{rootFolderId:''}));let uploads=0;
 h.setFetcher(async(url,options)=>({ok:true,status:200,headers:new Headers({'content-type':'application/json'}),json:async()=>{
  if(url.includes('/about?'))return{user:{displayName:'Account A'}};
  if(url.includes('/upload/')){uploads++;return{id:'CAP-file'};}
  if(options?.method==='POST')return{id:JSON.parse(options.body).name==='USOAP CMA CAP Takip'?'root-created':'type-created'};
  return{files:[]};
 }}));
 const connecting=h.api.connectDrive();await tick();h.clients[0].callback({access_token:'token',expires_in:3600});await connecting;
 assert.equal(h.api.state.connected,true);assert.equal(h.api.state.settings.rootFolderId,'root-created');
 const file={name:'CAP.docx',size:3,arrayBuffer:async()=>new Uint8Array([1,2,3]).buffer};
 const first=await h.api.archiveCapSourceDocument(file),second=await h.api.archiveCapSourceDocument(file);
 assert.equal(first.driveFileId,'CAP-file');assert.equal(first.id,second.id);assert.equal(uploads,1);
});
await check('an already failed OAuth popup cannot overwrite a later connection attempt',async()=>{
 const h=harness();h.login('A');h.emit();const first=h.api.connectDrive();await tick();const old=h.clients[0];
 old.error_callback({type:'popup_closed'});await first;
 const second=h.api.connectDrive();await tick();old.callback({access_token:'STALE',expires_in:3600});assert.equal(h.api.state.accessToken,'');
 h.clients[1].callback({access_token:'FRESH',expires_in:3600});await second;assert.equal(h.api.state.accessToken,'FRESH');
});
console.log(`DRIVE SESSION TEST RESULT: ${passed} PASS / ${failed} FAIL`);
if(failed)process.exitCode=1;
