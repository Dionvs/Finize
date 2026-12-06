const {test,expect}=require('@playwright/test');
const fixture=require('../fixtures/v50-visual-state.json');
test.setTimeout(60000);
async function boot(page){
 await page.route('https://www.gstatic.com/firebasejs/**',r=>r.abort());
 await page.route('https://firestore.googleapis.com/**',r=>r.abort());
 await page.addInitScript(input=>{if(!localStorage.getItem('finize-budget-planner-v1'))localStorage.setItem('finize-budget-planner-v1',JSON.stringify(input));},fixture);
 await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
}
async function cloudFixture(page,{delay=true,orphan=true,initialDocs=null}={}){
 await page.evaluate(async({delay,orphan,initialDocs})=>{
  const cloud=CloudAdapter,u=FinizeUpdate4Runtime,copy=structuredClone,docs=new Map(initialDocs||[]),ref={path:'households/isolated/budgetState/current'};
  const metrics={hydrates:0,coreWrites:0,adoptions:0,acceptedCallbacks:0,backups:0,events:[]},echoes=[];
  const snap=(reference,value=docs.get(reference.path))=>({exists:()=>value!==undefined,data:()=>copy(value),metadata:{hasPendingWrites:false}});
  let listener;
  const f={doc:(_,path)=>({path}),getDoc:async r=>snap(r),setDoc:async(r,data)=>docs.set(r.path,copy(data)),updateDoc:async(r,data)=>docs.set(r.path,{...docs.get(r.path),...copy(data)}),serverTimestamp:()=> 'isolated-time',
   onSnapshot:(_,_options,callback)=>{listener=callback;return()=>listener=null;},
   runTransaction:async(_,work)=>{const writes=[];const result=await work({get:async r=>snap(r),set:(r,data)=>writes.push([r.path,copy(data)])});for(const[path,data]of writes){docs.set(path,data);if(path===ref.path){metrics.coreWrites++;metrics.events.push('current:'+data.syncVersion);if(listener){const echo={data:copy(data)};echoes.push(echo);echo.promise=listener(snap(ref,data));}}}return result;}
  };
  Object.assign(cloud,{modules:{firestore:f},db:{},docRef:ref,initialSyncComplete:true,cloudVersion:1,lastCloudSignature:[state.meta.revision||0,state.meta.updatedAt||'',state.meta.updatedBy||''].join('|'),pendingState:null,confirmedState:null,conflict:false});
  if(!initialDocs){docs.set(ref.path,{state:copy(state),syncVersion:1,commitId:'isolated-inline'});await cloud.saveNow(copy(state));} // Complete chunked current before testing.
  else{cloud.initialSyncComplete=false;cloud.cloudVersion=null;cloud.lastCloudSignature='';}
  const initial=await cloud.cloudStore().hydrate(docs.get(ref.path));await cloud.acceptRemote(initial,migrateBudgetState(initial.state),null);
  metrics.coreWrites=0;
  const store=cloud.cloudStore(),originalHydrate=store.hydrate.bind(store);
  const controlledStore={...store,hydrate:async data=>{metrics.hydrates++;const echo=echoes.find(e=>e.data.commitId===data.commitId);if(echo&&delay){metrics.events.push('hydrate-start:'+data.syncVersion);await new Promise(resolve=>echo.release=resolve);metrics.events.push('hydrate-release:'+data.syncVersion);}return originalHydrate(data);}};cloud.cloudStore=()=>controlledStore;
  const accept=cloud.acceptRemote.bind(cloud);cloud.acceptRemote=async(...args)=>{metrics.adoptions++;metrics.events.push('remote-adopt');return accept(...args);};
  const accepted=window.FinizeImportSync.onCloudAccepted;window.FinizeImportSync.onCloudAccepted=async()=>{metrics.acceptedCallbacks++;metrics.events.push('onCloudAccepted');return accepted();};
  const backup=DataAdapter.backup.bind(DataAdapter);DataAdapter.backup=async(...args)=>{metrics.backups++;return backup(...args);};
  if(orphan)await u.ImportStore.putSync({id:'orphan',importId:'orphan',version:1,baseVersion:0,operationId:'orphan-op'});
  cloud.attachSnapshot();
  window.__sync3={cloud,u,docs,ref,metrics,echoes,originalHydrate,initial:copy(state),emit:async data=>{const echo={data:copy(data)};echoes.push(echo);echo.promise=listener(snap(ref,data));return echo;},current:()=>docs.get(ref.path)};
 },{delay,orphan,initialDocs});
}
test('S6/S8 verified own echo before and after the writer resolves plus unpublishable queue never repeats identical commits',async({page})=>{
 await boot(page);await cloudFixture(page);
 page.on('console',message=>{if(message.type()==='error')console.log('FIXTURE_ERROR '+message.text());});
 const saved=await page.evaluate(async()=>{state.unknownSyncChoice='explicit-isolated-choice';state.meta.revision++;const x=__sync3;const ok=await x.cloud.saveNow(structuredClone(state));x.metrics.events.push('save-finished-active:'+x.cloud.activeCommitId);return {ok,status:x.cloud.status,events:x.metrics.events,echoes:x.echoes.length};});console.log('SYNC3_SAVE '+JSON.stringify(saved));expect(saved.ok).toBe(true);
 await page.evaluate(async()=>{
  const x=__sync3;
  await Promise.all(x.echoes.map(e=>e.promise));
  const duplicate=await x.emit(x.current());
  await duplicate.promise;
 });
 const result=await page.evaluate(async()=>{const x=__sync3;clearTimeout(x.cloud.saveTimer);return {...x.metrics,queue:await x.u.ImportStore.listSync(),activeCommitId:x.cloud.activeCommitId,current:x.current(),hashes:[...new Set(x.echoes.map(e=>e.data.totalSha256))]};});
 console.log('SYNC3_INTEGRATED '+JSON.stringify(result));
 expect(result.coreWrites).toBe(1);expect(result.hydrates).toBe(0);expect(result.adoptions).toBe(0);expect(result.acceptedCallbacks).toBe(0);expect(result.backups).toBe(0);expect(result.queue).toHaveLength(1);expect(result.hashes).toHaveLength(1);
});
module.exports={boot,cloudFixture};

for(const format of ['inline','chunked'])test('S5 own '+format+' echo without delay is side-effect free',async({page})=>{
 await boot(page);await cloudFixture(page,{delay:false});
 const result=await page.evaluate(async format=>{const x=__sync3;let current=structuredClone(x.current());if(format==='inline'){const hydrated=await x.originalHydrate(current);current={state:hydrated.state,syncVersion:current.syncVersion,commitId:current.commitId};}const echo=await x.emit(current);await echo.promise;await x.u.flushImportSync(window);return {metrics:x.metrics,queue:(await x.u.ImportStore.listSync()).length};},format);
 expect(result.metrics.coreWrites).toBe(0);expect(result.metrics.adoptions).toBe(0);expect(result.metrics.acceptedCallbacks).toBe(0);expect(result.queue).toBe(1);
});
test('S7 a later other-device chunked commit is adopted normally',async({page})=>{
 await boot(page);await cloudFixture(page,{delay:false});
 const result=await page.evaluate(async()=>{const x=__sync3,next=structuredClone(state);next.unknownOtherDevice='retained';next.meta.revision++;next.meta.updatedBy='other-device';const id='other-device-generation',descriptor=await x.cloud.cloudStore().prepare(next,id),current={...descriptor,activeGeneration:id,commitId:id,syncVersion:x.current().syncVersion+1,revision:next.meta.revision};delete current.complete;delete current.generation;x.docs.set(x.ref.path,current);const echo=await x.emit(current);await echo.promise;await x.u.flushImportSync(window);return {metrics:x.metrics,value:state.unknownOtherDevice,version:x.cloud.cloudVersion,expected:current.syncVersion,diagnostics:FinizeImportSync.pendingDiagnostics};});
 expect(result.value).toBe('retained');expect(result.version).toBe(result.expected);expect(result.metrics.adoptions).toBe(1);expect(result.metrics.acceptedCallbacks).toBe(1);expect(result.metrics.coreWrites).toBe(0);expect(result.diagnostics).toEqual([{importId:'orphan',code:'import-details-missing'}]);
});
test('S9/S14 repeated echo/flush/no-op preserves versions, generations, originals and financial output',async({page})=>{
 await boot(page);await cloudFixture(page,{delay:false});
 const result=await page.evaluate(async()=>{const x=__sync3,before=structuredClone(x.current()),docsBefore=JSON.stringify([...x.docs]),financial=JSON.stringify(FinizeTransactions.forecast('2026-07')),queue=JSON.stringify(await x.u.ImportStore.listSync());
  for(let i=0;i<4;i++){const echo=await x.emit(x.current());await echo.promise;await x.u.flushImportSync(window);await x.cloud.saveNow(structuredClone(state));}
  return {before,after:x.current(),sameDocuments:docsBefore===JSON.stringify([...x.docs]),sameQueue:queue===JSON.stringify(await x.u.ImportStore.listSync()),sameFinancial:financial===JSON.stringify(FinizeTransactions.forecast('2026-07')),metrics:x.metrics};});
 expect(result.after).toEqual(result.before);expect(result.sameDocuments).toBe(true);expect(result.sameQueue).toBe(true);expect(result.sameFinancial).toBe(true);expect(result.metrics.coreWrites).toBe(0);expect(result.metrics.backups).toBe(0);
});
test('S10 real local core change creates exactly one new generation',async({page})=>{
 await boot(page);await cloudFixture(page,{delay:false,orphan:false});
 const result=await page.evaluate(async()=>{const x=__sync3,before=structuredClone(x.current()),input=structuredClone(state);input.unknownUserChoice='new value';input.meta.revision++;const financial=JSON.stringify(FinizeTransactions.forecast('2026-07'));const ok=await x.cloud.saveNow(input);await Promise.all(x.echoes.map(e=>e.promise));const hydrated=await x.originalHydrate(x.current());return {ok,before,after:x.current(),metrics:x.metrics,value:hydrated.state.unknownUserChoice,sameFinancial:financial===JSON.stringify(FinizeTransactions.forecast('2026-07'))};});
 expect(result.ok).toBe(true);expect(result.metrics.coreWrites).toBe(1);expect(result.after.activeGeneration).not.toBe(result.before.activeGeneration);expect(result.after.syncVersion).toBe(result.before.syncVersion+1);expect(result.value).toBe('new value');expect(result.sameFinancial).toBe(true);
});
test('S11 actual competing device still rejects stale CAS and preserves local rebase',async({page})=>{
 await boot(page);await cloudFixture(page,{delay:false,orphan:false});
 const result=await page.evaluate(async()=>{const x=__sync3,next=structuredClone(state);next.unknownOtherDevice='remote value';next.meta.revision++;const id='competing-generation',descriptor=await x.cloud.cloudStore().prepare(next,id),remote={...descriptor,activeGeneration:id,commitId:id,syncVersion:x.current().syncVersion+1,revision:next.meta.revision};delete remote.complete;delete remote.generation;x.docs.set(x.ref.path,remote);const local=structuredClone(state);local.unknownLocalChoice='local value';local.meta.revision++;const ok=await x.cloud.saveNow(local);return {ok,unchanged:JSON.stringify(x.current())===JSON.stringify(remote),coreWrites:x.metrics.coreWrites,local:x.cloud.pendingState?.unknownLocalChoice,other:x.cloud.pendingState?.unknownOtherDevice};});
 expect(result.ok).toBe(false);expect(result.unchanged).toBe(true);expect(result.coreWrites).toBe(0);expect(result.local).toBe('local value');expect(result.other).toBe('remote value');
});
test('S12 reload accepts existing chunked v11 without a new cloud generation',async({page})=>{
 await boot(page);await cloudFixture(page,{delay:false});const saved=await page.evaluate(()=>({docs:[...__sync3.docs],current:__sync3.current(),financial:FinizeTransactions.forecast('2026-07')}));
 await page.reload();await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);await cloudFixture(page,{delay:false,orphan:false,initialDocs:saved.docs});
 const result=await page.evaluate(async()=>{const x=__sync3;await x.u.flushImportSync(window);const echo=await x.emit(x.current());await echo.promise;await x.cloud.saveNow(structuredClone(state));return {current:x.current(),metrics:x.metrics,financial:FinizeTransactions.forecast('2026-07'),queue:await x.u.ImportStore.listSync()};});
 expect(result.current).toEqual(saved.current);expect(result.metrics.coreWrites).toBe(0);expect(result.financial).toEqual(saved.financial);expect(result.queue).toHaveLength(1);
});
test('S9/S13 already atomically published import receipt retries without another core generation',async({page})=>{
 await boot(page);await cloudFixture(page,{delay:false,orphan:false});
 const result=await page.evaluate(async()=>{const x=__sync3,u=x.u,cloud=x.cloud;cloud.importRef=id=>({path:'imports/'+id});cloud.importChunkRef=(id,chunk)=>({path:'imports/'+id+'/chunks/'+chunk});
  const record={id:'confirmed-import',version:1,baseVersion:0,operationId:'confirmed-operation',lifecycle:'active',status:'concept',rows:[],summary:{}};u.updateDraftSummary(record);await commitChange(()=>state.importSummaries.push(u.compactSummary(record)));clearTimeout(cloud.saveTimer);await u.ImportStore.putImport(record);await u.queueImportSync(record);await cloud.saveNow(structuredClone(state));await Promise.all(x.echoes.map(e=>e.promise));
  const current=structuredClone(x.current()),writes=x.metrics.coreWrites;await u.queueImportSync(await u.ImportStore.getImport(record.id));await u.flushImportSync(window);
  return {current,after:x.current(),writes,afterWrites:x.metrics.coreWrites,queue:await u.ImportStore.listSync(),retained:!!await u.ImportStore.getImport(record.id)};
 });expect(result.after).toEqual(result.current);expect(result.afterWrites).toBe(result.writes);expect(result.queue).toEqual([]);expect(result.retained).toBe(true);
});

test('een tweede fout tijdens importconflictherstel geeft de wachtrij vrij',async({page})=>{
  await boot(page);
  await cloudFixture(page,{delay:false,orphan:false});
  const result=await page.evaluate(async()=>{
    const cloud=CloudAdapter;
    const sync=window.FinizeImportSync;
    const firestore=cloud.modules.firestore;
    const originalRead=firestore.getDoc;
    let attempts=0,journals=0;
    window.FinizeImportSync={...sync,
      prepareCloudSnapshot:async snapshot=>{
        if(++attempts>1)return sync.prepareCloudSnapshot(snapshot);
        throw Object.assign(new Error('Versieconflict'),{importConflict:{local:{},remote:{}}});
      },
      preserveConflict:async()=>{journals++;},
    };
    firestore.getDoc=async()=>{throw new Error('Tijdelijke leesfout');};
    const first=await FinizeManual.save({id:'stability-before',date:'2026-07-10',description:'Voor conflict',amount:10,transactionType:'uitgave',category:'Overig'},'gezamenlijk');
    clearTimeout(cloud.saveTimer);
    const failed=await cloud.flushQueue();
    const afterFailure={locked:cloud.writeInFlight,pending:!!cloud.pendingState,durable:!!await DataAdapter.store().pendingCloud()};
    const second=await FinizeManual.save({id:'stability-after',date:'2026-07-11',description:'Na conflict',amount:11,transactionType:'uitgave',category:'Overig'},'gezamenlijk');
    clearTimeout(cloud.saveTimer);
    firestore.getDoc=originalRead;
    const deadline=performance.now()+8000;
    while((cloud.pendingState||cloud.writeInFlight)&&performance.now()<deadline)await new Promise(resolve=>setTimeout(resolve,25));
    const saved=await __sync3.originalHydrate(__sync3.current());
    return {first,second,failed,afterFailure,attempts,journals,pending:!!cloud.pendingState,
      ids:saved.state.transactions.filter(row=>row.id.startsWith('stability-')).map(row=>row.id).sort()};
  });
  expect(result).toEqual({first:true,second:true,failed:false,afterFailure:{locked:false,pending:true,durable:true},
    attempts:2,journals:1,pending:false,ids:['stability-after','stability-before']});
});

test('definitief importconflict bewaart de bron en laat lokale verwerking toe',async({page})=>{
  await boot(page);
  await cloudFixture(page,{delay:false,orphan:false});
  const result=await page.evaluate(async()=>{
    const cloud=CloudAdapter;
    const sync=window.FinizeImportSync;
    const bankOriginal={bankDate:'2026-07-10',amount:-100,description:'Synthetische bron'};
    const local={id:'stability-conflict',version:2,rows:[{id:'bank-row',bankOriginal}]};
    const remote={...local,version:3};
    window.FinizeImportSync={...sync,prepareCloudSnapshot:async()=>{
      throw Object.assign(new Error('Versieconflict'),{importConflict:{local,remote}});
    }};
    const add=async id=>FinizeManual.save({
      id,date:'2026-07-10',description:id,amount:10,transactionType:'uitgave',category:'Overig'
    },'gezamenlijk');
    await add('stability-conflict-before');
    clearTimeout(cloud.saveTimer);
    const flushed=await cloud.flushQueue();
    const locallySaved=await add('stability-conflict-after');
    const importJournal=await FinizeUpdate4Runtime.ImportStore.getJournal('conflict-stability-conflict');
    const coreJournal=await FinizeUpdate4Runtime.ImportStore.getJournal('conflict-compact-state');
    return {flushed,locallySaved,locked:cloud.writeInFlight,conflict:cloud.conflict,
      writes:__sync3.metrics.coreWrites,original:importJournal.localChoice.rows[0].bankOriginal,
      oldChoice:coreJournal.localChoice.state.transactions.some(row=>row.id==='stability-conflict-before'),
      newChoice:state.transactions.some(row=>row.id==='stability-conflict-after')};
  });
  expect(result).toEqual({flushed:false,locallySaved:true,locked:false,conflict:true,writes:0,
    original:{bankDate:'2026-07-10',amount:-100,description:'Synthetische bron'},oldChoice:true,newChoice:true});
  await page.reload();
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  expect(await page.evaluate(async()=>{
    const journal=await FinizeUpdate4Runtime.ImportStore.getJournal('conflict-stability-conflict');
    return {journal:journal.status,count:state.transactions.filter(row=>row.id==='stability-conflict-after').length};
  })).toEqual({journal:'conflict',count:1});
});

test('P2 opens an empty month without any financial write, even on a connected idle book',async({page})=>{
 await boot(page);await cloudFixture(page,{delay:false,orphan:false});
 const read=()=>page.evaluate(async()=>({
  head:(await DataAdapter.store().load()).meta,
  visible:getSelectedMonth(),writes:__sync3.metrics.coreWrites,
  operations:(await DataAdapter.store().readCloudSnapshot()).operations,
  defaults:[state.monthlyIncome,state.monthlyBudgets,state.monthlyTeruggaven]
 }));
 const before=await read();
 const other=before.visible.endsWith('-01')?before.visible.slice(0,4)+'-02':before.visible.slice(0,4)+'-01';
 await page.locator('#monthPickerButton').click();
 await page.locator('[data-month-value="'+other+'"]').click();
 await page.evaluate(()=>CloudAdapter.flushQueue());
 expect(await read()).toEqual({...before,visible:other});
 await page.reload();await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
 expect(await page.evaluate(()=>getSelectedMonth())).toBe(other);
});

test('P2 bundles ordered durable operations into one publication and skips a verified head reload',async({page})=>{
 await boot(page);await cloudFixture(page,{delay:false,orphan:false});
 const result=await page.evaluate(async()=>{
  const counters={};
  window.__finizePerformance=(name,ms,details)=>counters[name]=(counters[name]||0)+(details?.count||1);
  const ids=Array.from({length:5},(_,i)=>'p2-burst-'+i);
  const commits=await Promise.all(ids.map((id,i)=>commitChange(target=>{
    target.p2SafeBurst={...target.p2SafeBurst,[id]:i};
  },{operationId:id,render:false})));
  const workset=await DataAdapter.readDurableState();
  const before=await DataAdapter.store().readCloudSnapshot();
  // Drop the transient wakeup to prove the durable outbox drives the drain.
  clearTimeout(CloudAdapter.saveTimer);
  CloudAdapter.pendingState=null;
  const flushed=await CloudAdapter.flushQueue();
  const after=await DataAdapter.store().readCloudSnapshot();
  const receipts=await Promise.all(ids.map(id=>DataAdapter.store().inspectOperation(id)));
  await CloudAdapter.flushQueue();
  return {commits,workset:workset.p2SafeBurst,flushed,writes:__sync3.metrics.coreWrites,counters,
    operations:before.operations.map(row=>row.receipt.id),after:after.operations.length,
    retained:receipts.map(row=>row.receipt?.id)};
 });
 const ids=Array.from({length:5},(_,i)=>'p2-burst-'+i);
 expect(result).toMatchObject({
  commits:ids.map(()=>true),workset:Object.fromEntries(ids.map((id,i)=>[id,i])),
  flushed:true,writes:1,operations:ids,after:0,retained:ids
 });
 expect(result.counters['storage.workset.hit']).toBe(1);
 expect(result.counters['cloud.drain.idle']).toBe(1);
});

test('P2 overlapping server notifications hydrate and adopt a new pointer once',async({page})=>{
 await boot(page);await cloudFixture(page,{orphan:false});
 const result=await page.evaluate(async()=>{
  const x=__sync3,next=structuredClone(state);
  next.unknownOtherDevice='shared receive';
  next.meta.revision++;
  next.meta.updatedBy='other-device';
  const id='external-shared-receive',descriptor=await x.cloud.cloudStore().prepare(next,id);
  const manifest={...descriptor,activeGeneration:id,commitId:id,syncVersion:x.current().syncVersion+1,revision:next.meta.revision};
  delete manifest.complete;delete manifest.generation;
  x.docs.set(x.ref.path,manifest);
  const first=await x.emit(manifest);
  const duplicate=await x.emit(manifest);
  if(!first.release)throw new Error('Hydratatie moest nog lopen.');
  await duplicate.promise;
  first.release();
  await first.promise;
  const late=await x.emit(manifest);
  await late.promise;
  return {hydrates:x.metrics.hydrates,adoptions:x.metrics.adoptions,value:state.unknownOtherDevice};
 });
 expect(result).toEqual({hydrates:1,adoptions:1,value:'shared receive'});
});

test('P2 stale second tab cannot overwrite the first durable receipt',async({page,context})=>{
 await boot(page);
 const second=await context.newPage();await boot(second);
 const initial=await page.evaluate(async()=>(await DataAdapter.store().readCloudSnapshot()).operations.map(row=>row.receipt.id));
 const save=(tab,name)=>tab.evaluate(operationId=>commitChange(target=>{
  target.tabProof={...target.tabProof,[operationId]:true};
 },{operationId}),name);
 expect(await save(page,'p2-first-tab')).toBe(true);
 expect(await save(second,'p2-second-tab')).toBe(false);
 await second.reload();await second.waitForFunction(()=>window.__finizeBootstrap?.rendered);
 expect(await save(second,'p2-second-tab')).toBe(true);
 expect(await second.evaluate(async()=>{
  const upload=await DataAdapter.store().readCloudSnapshot();
  return {stand:upload.state.tabProof,operaties:upload.operations.map(row=>row.receipt.id)};
 })).toMatchObject({stand:{'p2-first-tab':true,'p2-second-tab':true},operaties:[...initial,'p2-first-tab','p2-second-tab']});
});
