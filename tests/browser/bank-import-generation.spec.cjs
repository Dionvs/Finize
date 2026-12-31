const testOrigin=require('./helpers/test-origin.cjs');
const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path'),visual=require('../fixtures/v50-visual-state.json'),{state:fixture}=require('../helpers/package5-fixture.cjs');
test.setTimeout(60000);
async function boot(page){
 await page.route('https://**',route=>route.abort());
 await page.route(testOrigin+'/src/**',route=>route.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.resolve(__dirname,'../..')+new URL(route.request().url()).pathname,'utf8')}));
 const seed={...visual,...fixture()};seed.accountProfiles=[{id:'personal',accountOwner:'dion',identifier:'NL20INGB0001234567',name:'Persoonlijk',status:'active',accountType:'payment'},{id:'joint',accountOwner:'gezamenlijk',identifier:'NL91ABNA0417164300',name:'Gezamenlijk',status:'active',accountType:'payment'}];seed.monthRecords={};
 await page.addInitScript(value=>{if(!localStorage.getItem('finize-budget-planner-v1'))localStorage.setItem('finize-budget-planner-v1',JSON.stringify(value));},seed);
 await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
 await configure(page);
 await page.evaluate(async()=>{
  const personal=await FinizeBank.ingest(bankSnapshot('personal'),CloudAdapter.importScope());
  await FinizeUpdate4Runtime.commitImportCommand(window,personal,{type:'source-approve',rowId:personal.rows[0].id});
  const joint=await FinizeBank.ingest(bankSnapshot('joint'),CloudAdapter.importScope());
  await FinizeUpdate4Runtime.commitImportCommand(window,joint,{type:'source-approve',rowId:joint.rows[0].id});
  await FinizeUpdate4Runtime.commitImportCommand(window,joint,{type:'delete'});
  window.deletedId=joint.id;window.remoteBankImports.set(joint.id,await FinizeUpdate4Runtime.ImportStore.getImport(joint.id));
  if(!state.recognitionRules.some(rule=>rule.provenance?.importBatchId===joint.id))throw Error('Synthetic approval must retain its learned rule after deletion');
  window.originalBankState=JSON.stringify(state);window.originalRules=JSON.stringify(state.recognitionRules);window.originalDeletion=JSON.stringify(await FinizeUpdate4Runtime.ImportStore.getImport(joint.id));
 });
}
async function configure(page){await page.evaluate(async()=>{
 const {installBankConnection}=await import('/src/ui/bank-connection.mjs');
 window.remoteBankImports=new Map();
 CloudAdapter.isConnected=()=>true;CloudAdapter.initialSyncComplete=true;CloudAdapter.recordAutomatic=false;CloudAdapter.recordSession={loadImport:async id=>{if(remoteBankImports.has(id))return structuredClone(remoteBankImports.get(id));throw Object.assign(new Error('cloud-missing'),{code:'cloud-missing'});}};
 window.FinizeBank=installBankConnection(window,{enabled:true,baseUrl:'http://127.0.0.1:4999/bank'});
 window.bankSnapshot=id=>({version:1,runId:'synthetic-'+id,householdId:CloudAdapter.importScope(),accountProfileId:id,fetchedAt:'2026-10-26T12:00:00Z',account:{iban:state.accountProfiles.find(p=>p.id===id).identifier,identificationHash:'synthetic-'+id},fromDate:'2026-10-01',toDate:'2026-10-26',complete:true,balances:[],transactions:[{entry_reference:'same-reference',status:'BOOK',booking_date:'2026-10-23',transaction_amount:{amount:'10.00',currency:'EUR'},credit_debit_indicator:'DBIT',remittance_information:['Synthetische controle']}]});
});}
test('deleted second account needs explicit confirmation; cancellation preserves all financial state and first approval',async({page})=>{
 await boot(page);const result=await page.evaluate(async()=>{
  const errors=[];for(const options of [{},{confirmRestart:()=>false}])try{await FinizeBank.ingest(bankSnapshot('joint'),CloudAdapter.importScope(),'joint',options);}catch(e){errors.push(e.code);}
  return {errors,same:JSON.stringify(state)===originalBankState,tombstone:JSON.stringify(await FinizeUpdate4Runtime.ImportStore.getImport(deletedId))===originalDeletion,imports:(await FinizeUpdate4Runtime.ImportStore.listImports()).length};
 });expect(result).toEqual({errors:['bank-import-deleted','bank-import-restart-cancelled'],same:true,tombstone:true,imports:2});
});
test('confirmed generation survives repeat and reload without duplicate sources or loss of personal approval',async({page})=>{
 await boot(page);const before=await page.evaluate(()=>state.transactions.filter(t=>t.accountProfileId==='personal'));
 const first=await page.evaluate(async()=>{window.newBankBatch=await FinizeBank.ingest(bankSnapshot('joint'),CloudAdapter.importScope(),'joint',{confirmRestart:()=>true});return newBankBatch;});
 expect(first.id).not.toBe(first.providerRestartFrom.id);expect(first.rows[0].approvalSource).toBe('');expect(first.rows[0].processingStatus).toBe('nakijken');expect(await page.evaluate(()=>JSON.stringify(state.recognitionRules)===originalRules)).toBe(true);
 await page.evaluate(async()=>{const again=await FinizeBank.ingest(bankSnapshot('joint'),CloudAdapter.importScope());if(again.id!==newBankBatch.id)throw Error('unstable generation');});
 expect(await page.evaluate(()=>state.transactions.filter(t=>t.accountProfileId==='personal'))).toEqual(before);
 const rootId=first.providerRestartFrom.id;await page.reload();await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);await configure(page);
 const after=await page.evaluate(async rootId=>{remoteBankImports.set(rootId,await FinizeUpdate4Runtime.ImportStore.getImport(rootId));const batch=await FinizeBank.ingest(bankSnapshot('joint'),CloudAdapter.importScope());return {id:batch.id,rows:batch.rows.length,sources:state.transactions.filter(t=>t.recordRole==='bank-source').length,tombstone:await FinizeUpdate4Runtime.ImportStore.getImport(rootId),proof:state.importDeletionProofs.find(x=>x.id===rootId)};},rootId);
 expect(after.id).toBe(first.id);expect(after.rows).toBe(1);expect(after.sources).toBe(2);expect(after.tombstone.lifecycle).toBe('deleted');expect(after.proof.operationId).toBe(first.providerRestartFrom.operationId);
});
test('financial change while confirmation is open rejects stale consent without a new generation',async({page})=>{
 await boot(page);const result=await page.evaluate(async()=>{try{await FinizeBank.ingest(bankSnapshot('joint'),CloudAdapter.importScope(),'joint',{confirmRestart:async()=>{await commitChange(s=>{s.meta.syntheticConsentRace=true;},{render:false,throwOnError:true});return true;}});}catch(e){return {code:e.code,count:(await FinizeUpdate4Runtime.ImportStore.listImports()).length};}});expect(result).toEqual({code:'import-conflict',count:2});
});
test('explicit approval in the new generation survives another bank update without replaying old approvals',async({page})=>{
 await boot(page);const result=await page.evaluate(async()=>{
  const batch=await FinizeBank.ingest(bankSnapshot('joint'),CloudAdapter.importScope(),'joint',{confirmRestart:()=>true});
  await FinizeUpdate4Runtime.commitImportCommand(window,batch,{type:'source-approve',rowId:batch.rows[0].id});
  const before=JSON.stringify(state.transactions),again=await FinizeBank.ingest(bankSnapshot('joint'),CloudAdapter.importScope());
  return {same:JSON.stringify(state.transactions)===before,id:again.id,original:batch.id,approved:again.rows[0].approvalSource,transactions:state.transactions.filter(t=>t.recordRole!=='bank-source').length,tombstone:JSON.stringify(await FinizeUpdate4Runtime.ImportStore.getImport(deletedId))===originalDeletion};
 });expect(result.same).toBe(true);expect(result.id).toBe(result.original);expect(result.approved).toBe('manual');expect(result.transactions).toBe(2);expect(result.tombstone).toBe(true);
});
test('parallel confirmations create at most one stable generation',async({page})=>{
 await boot(page);const result=await page.evaluate(async()=>{const outcomes=await Promise.allSettled([1,2].map(()=>FinizeBank.ingest(bankSnapshot('joint'),CloudAdapter.importScope(),'joint',{confirmRestart:()=>true})));const active=(await FinizeUpdate4Runtime.ImportStore.listImports()).filter(b=>b.providerRestartFrom);return {success:outcomes.filter(x=>x.status==='fulfilled').length,active:active.length,ids:active.map(x=>x.id),sources:state.transactions.filter(t=>t.recordRole==='bank-source').length};});expect(result.success).toBeGreaterThan(0);expect(result.active).toBe(1);expect(result.sources).toBe(2);
});
test('commit-time pending parent operation aborts all financial and import writes',async({page})=>{
 await boot(page);const result=await page.evaluate(async()=>{
  const original=window.commitChange;window.commitChange=async(fn,options)=>{if(options?.importMutation?.batch.providerRestartFrom)await FinizeUpdate4Runtime.ImportStore.putJournal({id:'synthetic-late-conflict',importId:deletedId,status:'uncertain'});return original(fn,options);};
  let code;try{await FinizeBank.ingest(bankSnapshot('joint'),CloudAdapter.importScope(),'joint',{confirmRestart:()=>true});}catch(e){code=e.code;}
  return {code,same:JSON.stringify(state)===originalBankState,count:(await FinizeUpdate4Runtime.ImportStore.listImports()).length,tombstone:JSON.stringify(await FinizeUpdate4Runtime.ImportStore.getImport(deletedId))===originalDeletion};
 });expect(result.code).toBe('bank-import-restart-blocked');expect(result.same).toBe(true);expect(result.count).toBe(2);expect(result.tombstone).toBe(true);
});
test('offline tombstone fallback never authorizes a new import generation',async({page})=>{
 await boot(page);const result=await page.evaluate(async()=>{CloudAdapter.recordSession.loadImport=async()=>{throw Object.assign(new Error('cloud-offline'),{code:'cloud-offline'});};try{await FinizeBank.ingest(bankSnapshot('joint'),CloudAdapter.importScope(),'joint',{confirmRestart:()=>true});}catch(e){return {code:e.code,same:JSON.stringify(state)===originalBankState,count:(await FinizeUpdate4Runtime.ImportStore.listImports()).length};}});expect(result).toEqual({code:'cloud-offline',same:true,count:2});
});
test('native IndexedDB abort leaves no generation or financial effects; retry creates one',async({page})=>{
 await boot(page);const result=await page.evaluate(async()=>{
  const put=IDBObjectStore.prototype.put;let once=true;IDBObjectStore.prototype.put=function(record,...args){if(once&&this.name==='imports'&&record.providerRestartFrom){once=false;this.transaction.abort();throw new DOMException('Synthetic abort','QuotaExceededError');}return put.call(this,record,...args);};
  let failed=false;try{await FinizeBank.ingest(bankSnapshot('joint'),CloudAdapter.importScope(),'joint',{confirmRestart:()=>true});}catch{failed=true;}
  const untouched=JSON.stringify(state)===originalBankState,count=(await FinizeUpdate4Runtime.ImportStore.listImports()).length;IDBObjectStore.prototype.put=put;
  const batch=await FinizeBank.ingest(bankSnapshot('joint'),CloudAdapter.importScope(),'joint',{confirmRestart:()=>true});return {failed,untouched,count,rows:batch.rows.length,imports:(await FinizeUpdate4Runtime.ImportStore.listImports()).length};
 });expect(result).toEqual({failed:true,untouched:true,count:2,rows:1,imports:3});
});
test('atomic store rejects a restart batch from another household without financial writes',async({page})=>{
 await boot(page);const result=await page.evaluate(async()=>{const commit=window.commitChange;window.commitChange=(fn,options)=>{if(options?.importMutation?.batch.providerRestartFrom)options.importMutation.batch.householdId='synthetic-other-household';return commit(fn,options);};try{await FinizeBank.ingest(bankSnapshot('joint'),CloudAdapter.importScope(),'joint',{confirmRestart:()=>true});}catch(e){return {code:e.code,same:JSON.stringify(state)===originalBankState,count:(await FinizeUpdate4Runtime.ImportStore.listImports()).length};}});expect(result).toEqual({code:'household-scope',same:true,count:2});
});
for(const width of [320,390,430])test('manual bank update shows explicit new-bundle confirmation and review-only result '+width,async({page})=>{
 await page.setViewportSize({width,height:1000});await boot(page);let confirmations=0;
 page.on('dialog',async dialog=>{expect(dialog.message()).toContain('nieuwe importbundel');confirmations++;await dialog.accept();});
 await page.route('http://127.0.0.1:4999/bank/**',async route=>{const payload=route.request().url().endsWith('/sync')?await page.evaluate(()=>bankSnapshot('joint')):{connected:true};await route.fulfill({contentType:'application/json',body:JSON.stringify(payload)});});
 await page.evaluate(()=>{window.FinizeAuth={user:{getIdToken:async()=>'synthetic-only'}};openBankAccountDetails('joint');});
 await expect(page.locator('[data-bank-sync]')).toBeEnabled();await page.locator('[data-bank-sync]').click();await expect.poll(()=>page.evaluate(async()=>(await FinizeUpdate4Runtime.ImportStore.listImports()).length)).toBe(3);await expect(page.locator('[data-bank-sync]')).toBeEnabled();expect(confirmations).toBe(1);
 const result=await page.evaluate(async()=>({imports:(await FinizeUpdate4Runtime.ImportStore.listImports()).length,newSource:state.transactions.find(t=>t.accountProfileId==='joint'),overflow:document.documentElement.scrollWidth>innerWidth+1}));expect(result.imports).toBe(3);expect(result.newSource.processingStatus).toBe('nakijken');expect(result.overflow).toBe(false);
});

async function bootDeletedPersonal(page,width){
 await page.setViewportSize({width,height:850});
 await page.route('https://**',route=>route.abort());
 await page.addInitScript(()=>{
  const user={uid:'synthetic-alex',email:'alex@example.invalid',emailVerified:true};
  window.__FINIZE_AUTH_ENABLED__=true;
  window.__FINIZE_AUTH_TEST_DRIVER__={
   initialize:callback=>callback(user),
   loadAssignment:()=>({kind:'account',displayName:'Alex',role:'dion',householdId:null,book:'personal'}),
   getHouseholdMembers:()=>[],getProfile:()=>({displayName:'Alex'}),invitations:async()=>[]
  };
 });
 await page.goto('/');
 await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
 await configure(page);
 await page.evaluate(async()=>{
  const runtime=FinizeUpdate4Runtime;
  await commitChange(s=>s.accountProfiles.push({id:'personal',name:'Test',identifier:'NL20INGB0001234567',accountType:'payment',accountOwner:'dion',status:'active'}),{render:false,throwOnError:true});
  const snapshot=bankSnapshot('personal');
  snapshot.transactions.push({...snapshot.transactions[0],entry_reference:'second',booking_date:'2026-10-24'});
  let batch=await FinizeBank.ingest(snapshot,CloudAdapter.importScope());
  await runtime.commitImportCommand(window,batch,{type:'source-approve',rowId:batch.rows[0].id});
  snapshot.runId="synthetic-repeat";
  batch=await FinizeBank.ingest(snapshot,CloudAdapter.importScope());
  await runtime.discardImportConcept(window,batch.id).then(()=>{throw Error('discard succeeded');},error=>{
   if(!error.message.includes('geblokkeerd'))throw error;
  });
  window.copyBeforeDelete=structuredClone(state);
  window.activeBeforeDelete=await runtime.ImportStore.getImport(batch.id);
  if(!await DataAdapter.backup(state,'synthetic'))throw Error('backup failed');
  await runtime.commitImportCommand(window,batch,{type:'delete'});
  remoteBankImports.set(batch.id,await runtime.ImportStore.getImport(batch.id));
  await commitChange(s=>{s.meta.laterChoice='keep';},{render:false,throwOnError:true});
  CloudAdapter.pendingState=null; // Simulate the confirmed deletion and later metadata write.
 });
}

for(const width of [390,1280])test('Persoonlijk bankherstel controleert bron, behoudt keuzes en weigert dubbel herstel '+width,async({page})=>{
 await bootDeletedPersonal(page,width);
 const info=await page.evaluate(async()=>{
  const runtime=FinizeUpdate4Runtime;
  const before=JSON.stringify(state);
  const wrong=structuredClone(copyBeforeDelete);
  wrong.meta.bookOwner='other';
  let rejected=false;
  try{await runtime.recoverPersonalBankImport(window,wrong,()=>true);}catch{rejected=true;}
  CloudAdapter.conflict=true;
  let conflictBlocked=false;
  try{await runtime.recoverPersonalBankImport(window,copyBeforeDelete,()=>true);}catch(error){conflictBlocked=error.message.includes('conflict');}
  if(!conflictBlocked)throw Error('unverified conflict accepted');
  const journal={id:'conflict-compact-state',operation:'conflict',status:'conflict',importId:'compact-state',
   conflicts:[{kind:'import-recovery-conflict'}],localChoice:{state:structuredClone(state)},
   cloudChoice:{state:structuredClone(state),recovery:true}};
  await runtime.ImportStore.putJournal(journal);
  let asked=false;
  await runtime.recoverPersonalBankImport(window,copyBeforeDelete,message=>{asked=message.includes('conflict sluiten');return false;});
  if(!asked)throw Error('missing separate conflict confirmation');
  await runtime.ImportStore.deleteJournal(journal.id);
  CloudAdapter.conflict=false;
  await runtime.recoverPersonalBankImport(window,copyBeforeDelete,()=>false);
  return {rejected,same:JSON.stringify(state)===before};
 });
 expect(info).toEqual({rejected:true,same:true});
 if(width<768){
  await page.locator('#bottomNav [data-tab=settings]').click();
  await page.locator('[data-profile-open=backup]').click();
 }else await page.evaluate(()=>document.querySelector('#tabs [data-tab=data]').click());
 await page.locator('.backup-history summary').click();
 const messages=[];
 page.on('dialog',async dialog=>{messages.push(dialog.message());await dialog.accept();});
 if(width===390)await page.getByRole('button',{name:'Bankherstel bekijken'}).first().click();
 else await page.locator('[data-bank-backup-file]').setInputFiles({name:'test.json',mimeType:'application/json',buffer:Buffer.from(await page.evaluate(()=>JSON.stringify(copyBeforeDelete)))});
 await expect.poll(()=>messages.length).toBeGreaterThan(0);
 expect(messages[0]).toContain('2 banktransacties');
 await expect.poll(()=>messages.length).toBe(2);
 expect(messages[1]).toContain('lokaal hersteld');
 const result=await page.evaluate(async()=>{
  const before=JSON.stringify(state);
  let blocked=false;
  try{await FinizeUpdate4Runtime.recoverPersonalBankImport(window,copyBeforeDelete,()=>true);}catch{blocked=true;}
  const unchanged=JSON.stringify(state)===before;
  const snapshot=bankSnapshot('personal');
  snapshot.transactions.push({...snapshot.transactions[0],entry_reference:'third',booking_date:'2026-10-25'});
  await FinizeBank.ingest(snapshot,CloudAdapter.importScope());
  return {blocked,unchanged,choice:state.meta.laterChoice,sources:state.transactions.filter(t=>t.recordRole==='bank-source').length,
    approved:state.transactions.filter(t=>t.recordRole==='bank-source'&&t.processingStatus==='goedgekeurd').length};
 });
 expect(result).toEqual({blocked:true,unchanged:true,choice:'keep',sources:3,approved:1});
});

async function restoredConflict(page,width){
 await bootDeletedPersonal(page,width);
 await page.evaluate(async()=>{
  const c=CloudAdapter,r=FinizeUpdate4Runtime;
  const deleted=structuredClone(state);
  const proof=deleted.importDeletionProofs.at(-1);
  window.oldProof=proof;
  const operation=await r.ImportStore.getImport(proof.id);
  await r.ImportStore.confirmCloudReceipt({id:proof.id,version:proof.version,operationId:proof.operationId,baseVersion:operation.baseVersion},operation);
  await DataAdapter.save(copyBeforeDelete,{queueCloud:false,throwOnError:true});
  DataAdapter.adoptDurableState(copyBeforeDelete);
  await FinizeImportSync.preserveConflict({id:'compact-state',state:deleted},
   {id:'compact-state',state:deleted,recovery:true,documentData:{commitId:'before-restore',syncVersion:3}},
   [{kind:'import-recovery-conflict'}]);
  clearTimeout(c.saveTimer);
  const ref={path:'synthetic/book'};
  window.mockHead={commitId:'after-restore',syncVersion:7,state:structuredClone(state)};
  const firestore={
   doc:(_, ...parts)=>parts.at(-1),
   getDocFromServer:async key=>{
    const value=key===ref?mockHead:remoteBankImports.get(key);
    return {exists:()=>!!value,data:()=>structuredClone(value)};
   }
  };
  Object.assign(c,{db:{},recordSession:null,docRef:ref,modules:{firestore},conflict:true,pendingState:null,
   cloudStore:()=>({hydrate:async data=>data}),importRef:id=>id,flushQueue:async()=>false});
  FinizeUpdate4.openConflicts();
 });
}
for(const width of [390,1280])test('Eerder herstelde import opnieuw koppelen zonder dubbelingen '+width,async({page})=>{
 await restoredConflict(page,width);
 const dialogs=[];
 page.on('dialog',async dialog=>{dialogs.push(dialog.message());await dialog.accept();});
 await page.getByRole('button',{name:'Herstelde bankimport koppelen'}).click();
 await expect.poll(()=>dialogs.length).toBeGreaterThan(0);
 expect(dialogs[0]).toContain('bankimport opnieuw koppelen');
 await expect.poll(()=>dialogs.length).toBe(2);
 expect(dialogs[1]).toContain('lokaal bewaard');
 const result=await page.evaluate(async()=>{
  const r=FinizeUpdate4Runtime,store=r.ImportStore;
  const batch=await store.getImport(state.importSummaries[0].id);
  const durable=await DataAdapter.readDurableState();
  const next=await import('/src/import/enable-banking-adapter.mjs');
  const repeated=next.stageProviderSnapshot(bankSnapshot('personal'),state,batch,[],r.classifyOriginal);
  return {count:durable.transactions.length,original:copyBeforeDelete.transactions.length,
   approval:batch.rows[0].processingStatus,again:repeated.rows.length,
   proof:batch.providerRestartFrom.operationId===oldProof.operationId,
   resolved:(await store.getJournal('conflict-compact-state')).status,
   queued:(await store.listSync()).some(item=>item.importId===batch.id)};
 });
 expect(result).toEqual({count:result.original,original:3,approval:'goedgekeurd',again:2,proof:true,resolved:'resolved',queued:true});
});

test('Een herstelde import blijft intact als de cloud verandert na de vergelijking',async({page})=>{
 await restoredConflict(page,390);
 const before=await page.evaluate(()=>JSON.stringify(state));
 const dialogs=[];
 page.on('dialog',async dialog=>{dialogs.push(dialog.message());await dialog.accept();});
 await page.evaluate(()=>{
  const backup=DataAdapter.backup.bind(DataAdapter);
  DataAdapter.backup=async(...args)=>{
   const saved=await backup(...args);
   mockHead.commitId='newer-head';
   return saved;
  };
 });
 await page.getByRole('button',{name:'Herstelde bankimport koppelen'}).click();
 await expect.poll(()=>dialogs.length).toBe(2);
 expect(dialogs[1]).toContain('gewijzigd');
 expect(await page.evaluate(async()=>[JSON.stringify(await DataAdapter.readDurableState()),
  (await FinizeUpdate4Runtime.ImportStore.getJournal('conflict-compact-state')).status])).toEqual([before,'conflict']);
});

for(const width of [320,390,1280])test('Conflict vanuit header vergelijkt actuele cloud en gekozen kopie '+width,async({page},info)=>{
 await restoredConflict(page,width);
 await page.locator('[data-u4-close]').first().click();
 await page.evaluate(async()=>{
  mockHead.state.transactions.push({id:'extra',amount:3,date:'2026-10-25',accountOwner:'dion',description:'Nieuwe testtransactie'});
  await DataAdapter.backup({...state,meta:{...state.meta,bookOwner:'foreign'}},'verkeerde eigenaar');
  renderActiveTab();
 });
 const header=page.locator(width<768?'.wrap.active [data-open-conflicts]':'#saveStatus.sync-warning');
 await expect(header).toBeVisible();
 await expect(header).toContainText('Synchronisatieconflict');
 await expect(header.locator('svg')).toHaveCount(1);
 await page.screenshot({path:info.outputPath('header.png')});
 await header.click();
 const panel=page.locator('[data-conflict-comparison]');
 await expect(panel).toContainText('1 erbij');
 await expect(panel).toContainText('1 niet verifieerbaar');
 const select=panel.locator('[data-backup-choice]');
 await select.selectOption('0');
 await expect(panel.locator('[data-selected-backup]')).toContainText('Gekozen back-up');
 await expect(panel.locator('[data-selected-backup]')).toContainText('Transacties: 2');
 expect(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
 await page.screenshot({path:info.outputPath('comparison.png')});
 const dialogs=[];
 page.on('dialog',async dialog=>{dialogs.push(dialog.message());await dialog.accept();});
 if(width===390)await panel.getByRole('button',{name:'Deze back-up gebruiken'}).click();
 else await panel.getByRole('button',{name:'Cloudstand gebruiken'}).click();
 await expect.poll(()=>dialogs.length).toBe(2);
 expect(dialogs[1]).toContain('lokaal bewaard');
 await expect(header).toHaveCount(0);
 expect(await page.evaluate(()=>state.transactions.some(row=>row.id==='extra'))).toBe(width!==390);
});

for(const scenario of ['herstel','andere bron','latere wijziging','andere cloudversie','wachtrij','beide actief','andere cloudinhoud']){
 test('Bankversies 120 en 121 · '+scenario,async({page})=>{
  await restoredConflict(page,390);
  await page.locator('[data-u4-close]').first().click();
  const before=await page.evaluate(async scenario=>{
    const store=FinizeUpdate4Runtime.ImportStore;
    const previous=structuredClone(activeBeforeDelete);
    previous.version=120;
    const chosen=structuredClone(copyBeforeDelete);
    chosen.importSummaries[0].version=120;
    const journal=await store.getJournal('conflict-compact-state');
    const deleted=journal.cloudChoice.state;
    const proof=deleted.importDeletionProofs.at(-1);
    proof.version=121;
    const server=['beide actief','andere cloudinhoud'].includes(scenario)
      ?FinizeUpdate4.buildCloudImportEnvelope(previous).header:structuredClone(proof);
    if(scenario==='andere cloudinhoud')server.rowsSha256='changed';
    if(scenario==='andere cloudversie')server.version=122;
    remoteBankImports.set(previous.id,server);
    if(scenario==='andere bron')previous.rows[0].bankOriginal.amount+=5;
    await store.deleteImport(previous.id);
    await store.putImport(previous);
    if(scenario==='wachtrij')await store.putSync({id:previous.id,importId:previous.id,version:120,operationId:previous.operationId});
    await DataAdapter.save(chosen,{queueCloud:false,throwOnError:true});
    DataAdapter.adoptDurableState(chosen);
    mockHead.state=structuredClone(state);
    await FinizeImportSync.preserveConflict(journal.localChoice,journal.cloudChoice,journal.conflicts);
    if(scenario==='latere wijziging'){
      const backup=DataAdapter.backup.bind(DataAdapter);
      DataAdapter.backup=async(...args)=>{
        const saved=await backup(...args);
        await store.putImport({...previous,version:121,operationId:'changed'});
        return saved;
      };
    }
    FinizeUpdate4.openConflicts();
    return JSON.stringify(await DataAdapter.readDurableState());
  },scenario);
  const panel=page.locator('[data-conflict-comparison]');
  await expect(panel).toContainText('lokale import actief v120');
  await expect(panel).toContainText('verwijderbewijs v121');
  const dialogs=[];
  page.on('dialog',async dialog=>{dialogs.push(dialog.message());await dialog.accept();});
  await panel.getByRole('button',{name:'Herstelde bankimport koppelen'}).click();
  await expect.poll(()=>dialogs.length).toBe(2);
  const result=await page.evaluate(async()=>{
    const store=FinizeUpdate4Runtime.ImportStore;
    const parent=await store.getImport(oldProof.id);
    return {durable:JSON.stringify(await DataAdapter.readDurableState()),count:state.transactions.length,
      status:(await store.getJournal('conflict-compact-state')).status,parent:parent.lifecycle,
      queued:(await store.listSync()).map(row=>row.importId===oldProof.id)};
  });
  if(['herstel','beide actief'].includes(scenario)){
    expect(dialogs[1]).toContain('lokaal bewaard');
    expect(result).toMatchObject({count:3,status:'resolved',parent:scenario==='herstel'?'deleted':'active',
      queued:scenario==='herstel'?[false]:[]});
  }else{
    expect(dialogs[1]).toContain('verwijderbewijs v121');
    expect(dialogs[1]).toContain({'andere bron':'originele bankgegevens','latere wijziging':'gewijzigd',
      'andere cloudversie':'cloudimport verwijderd v122','wachtrij':'openstaande wijziging','andere cloudinhoud':'inhoud van de actieve cloudimport'}[scenario]);
    expect(result).toMatchObject({durable:before,status:'conflict',parent:'active',queued:scenario==='wachtrij'?[true]:[]});
  }
 });
}

for(const scenario of ['gelijk','extra regel','ander bedrag','gewijzigde server','open wijziging']){
 test('Actieve import v119 met administratie v120 en oud conflict v121 · '+scenario,async({page})=>{
  await restoredConflict(page,390);
  await page.locator('[data-u4-close]').first().click();
  const before=await page.evaluate(async scenario=>{
    const store=FinizeUpdate4Runtime.ImportStore;
    const previous=structuredClone(activeBeforeDelete);
    previous.version=119;
    previous.operationId='base-119';
    if(scenario==='extra regel')previous.rows.pop();
    if(scenario==='ander bedrag')previous.rows[0].bankOriginal.amount+=5;
    const chosen=structuredClone(copyBeforeDelete);
    chosen.importSummaries[0].version=120;
    const journal=await store.getJournal('conflict-compact-state');
    journal.cloudChoice.state.importDeletionProofs.at(-1).version=121;
    remoteBankImports.set(previous.id,FinizeUpdate4.buildCloudImportEnvelope(previous).header);
    await store.deleteImport(previous.id);
    await store.putImport(previous);
    await DataAdapter.save(chosen,{queueCloud:false,throwOnError:true});
    DataAdapter.adoptDurableState(chosen);
    mockHead.state=structuredClone(state);
    await FinizeImportSync.preserveConflict(journal.localChoice,journal.cloudChoice,journal.conflicts);
    if(scenario==='open wijziging'){
      const backup=DataAdapter.backup.bind(DataAdapter);
      DataAdapter.backup=async(...args)=>{
        const saved=await backup(...args);
        await store.putSync({id:previous.id,importId:previous.id,version:119,operationId:'queued'});
        return saved;
      };
    }
    FinizeUpdate4.openConflicts();
    return JSON.stringify(state.transactions);
  },scenario);
  const panel=page.locator('[data-conflict-comparison]');
  await expect(panel).toContainText('Administratie actief v120 · lokale import actief v119 · cloudimport actief v119 · verwijderbewijs v121');
  const dialogs=[];
  page.on('dialog',async dialog=>{dialogs.push(dialog.message());await dialog.accept();});
  await panel.getByRole('button',{name:'Herstelde bankimport koppelen'}).click();
  await expect.poll(()=>dialogs.length).toBe(2);
  expect(dialogs[0]).toContain('De actieve bankimport controleren');
  expect(await page.evaluate(()=>JSON.stringify(state.transactions))).toBe(before);
  if(['ander bedrag','open wijziging'].includes(scenario)){
    expect(dialogs[1]).toContain(scenario==='ander bedrag'?'originele bankgegevens':'openstaande wijziging');
    expect(await page.evaluate(async()=>[
      (await FinizeUpdate4Runtime.ImportStore.getImport(oldProof.id)).version,
      (await FinizeUpdate4Runtime.ImportStore.getJournal('conflict-compact-state')).status])).toEqual([119,'conflict']);
    return;
  }
  expect(dialogs[1]).toContain('lokaal bewaard');
  const result=await page.evaluate(async scenario=>{
    const c=CloudAdapter,store=FinizeUpdate4Runtime.ImportStore;
    const batch=await store.getImport(oldProof.id);
    c.importChunkRef=(_,key)=>key;
    c.modules.firestore.setDoc=async()=>{};
    c.modules.firestore.runTransaction=async()=>{};
    const staged=await FinizeImportSync.prepareCloudSnapshot(state);
    const header=remoteBankImports.get(oldProof.id);
    if(scenario==='gewijzigde server')header.operationId='competing';
    const tx={get:async()=>({exists:()=>true,data:()=>header}),set:(id,data)=>remoteBankImports.set(id,data)};
    try{await staged.readAndValidate(tx);}catch(e){return e.code;}
    staged.publish(tx);
    await staged.acknowledge();
    const adapter=await import('/src/import/enable-banking-adapter.mjs');
    const next=adapter.stageProviderSnapshot(bankSnapshot('personal'),state,batch,[],FinizeUpdate4Runtime.classifyOriginal);
    return [batch.version,batch.baseVersion,batch.rows.length,remoteBankImports.get(oldProof.id).version,
      state.importSummaries[0].operationId===batch.operationId,(state.importDeletionProofs||[]).some(p=>p.id===batch.id),
      (await store.listSync()).length,next.rows.length,next.id===batch.id];
  },scenario);
  expect(result).toEqual(scenario==='gewijzigde server'?'import-conflict':[120,119,2,120,true,false,0,2,true]);
 });
}
