const {test,expect}=require('@playwright/test');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {admin,projectId}=require('../helpers/v117-p3-emulator.cjs');

const sdkDir=process.env.FINIZE_R54_SDK;
const sdk='https://www.gstatic.com/firebasejs/11.10.0/';
const authPort=9198;
const authOrigin='http://127.0.0.1:'+authPort;
const firestorePort=8181;
const password='Finize-emulator-test-123';

test.skip(!sdkDir||!process.env.FINIZE_R55_AUTH,'Vereist de lokale Firebase Auth- en Firestore-emulators en de Firebase 11.10.0 browsermodules.');
test.setTimeout(120000);

async function auth(path,body){
  const response=await fetch(authOrigin+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);
  if(!response.ok)throw Error('Auth-emulator '+path+': '+await response.text());
  return response.json();
}

async function member(householdId,role){
  const email=role+'-'+householdId+'@example.invalid';
  const identity='/identitytoolkit.googleapis.com/v1/accounts:';
  const {localId:uid,idToken}=await auth(identity+'signUp?key=demo',{email,password,returnSecureToken:true});
  await auth(identity+'sendOobCode?key=demo',{idToken,requestType:'VERIFY_EMAIL'});
  const {oobCodes}=await auth('/emulator/v1/projects/'+projectId+'/oobCodes');
  const {oobCode}=oobCodes.find(item=>item.email===email&&item.requestType==='VERIFY_EMAIL');
  await auth(identity+'update?key=demo',{oobCode});
  const profile={uid,email,householdId,role,displayName:role,bankAccess:false};
  await admin.commit([{path:'accounts/'+uid,data:profile},{path:'households/'+householdId+'/members/'+uid,data:profile}]);
  return profile;
}

async function configure(context,profile){
  await context.route('https://**',async route=>{
    const url=route.request().url();
    if(!url.startsWith(sdk))return route.abort();
    const name=url.slice(sdk.length);
    const headers={'Access-Control-Allow-Origin':'*'};
    if(['firebase-app.js','firebase-auth.js','firebase-firestore.js'].includes(name)){
      const source=readFileSync(join(sdkDir,name),'utf8');
      if(name==='firebase-app.js')return route.fulfill({contentType:'text/javascript',headers,body:source});
      await route.fulfill({contentType:'text/javascript',headers,body:
        name==='firebase-auth.js'?
          `export * from './firebase-auth-real.js'; import * as sdk from './firebase-auth-real.js';
          const connected=new WeakSet(); export function getAuth(app){
            const auth=sdk.getAuth(app); if(!connected.has(auth)){sdk.connectAuthEmulator(auth,${JSON.stringify(authOrigin)},{disableWarnings:true});connected.add(auth);}
            return auth;
          }`:
          `export * from './firebase-firestore-real.js'; import * as sdk from './firebase-firestore-real.js';
          async function delayed(ref,read){
            if(window.r56DelayCloud&&ref.path.startsWith('accounts/')){
              window.r56AssignmentStarted=performance.now();
              await new Promise(resolve=>setTimeout(resolve,15000));
              const value=await read(ref);
              window.r56AssignmentFinished=performance.now();
              return value;
            }
            return read(ref);
          }
          export function getDoc(ref){return delayed(ref,sdk.getDoc);}
          export function getDocFromServer(ref){return delayed(ref,sdk.getDocFromServer);}
          export async function getDocs(ref){
            if(window.p5HoldMemberRead&&ref.path.endsWith('/members')){
              await new Promise(resolve=>{window.p5ReleaseMemberRead=resolve;});
              window.p5HoldMemberRead=false;
            }
            return sdk.getDocs(ref);
          }
          const connected=new WeakMap(); export function getFirestore(app){
            if(app.options.projectId!==${JSON.stringify(projectId)})throw Error('Alleen lokale demo-projecten');
            if(!connected.has(app)){const db=sdk.initializeFirestore(app,{experimentalForceLongPolling:true});
              sdk.connectFirestoreEmulator(db,'127.0.0.1',${firestorePort});connected.set(app,db);}
            return connected.get(app);
          }`});
      return;
    }
    const original={'firebase-auth-real.js':'firebase-auth.js','firebase-firestore-real.js':'firebase-firestore.js'}[name];
    if(!original)return route.abort();
    return route.fulfill({contentType:'text/javascript',headers,body:readFileSync(join(sdkDir,original),'utf8')});
  });
  // Only the SDK endpoints and project are replaced. Finize's auth driver and Firestore rules run normally.
  await context.route(sdk+'firebase-app.js',route=>route.fulfill({
    contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':'*'},
    body:`export * from './firebase-app-real.js'; import * as sdk from './firebase-app-real.js';
      export function initializeApp(options,...args){ return sdk.initializeApp({...options,projectId:${JSON.stringify(projectId)},apiKey:'demo',appId:'demo',authDomain:'127.0.0.1'},...args); }`
  }));
  await context.route(sdk+'firebase-app-real.js',route=>route.fulfill({contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:readFileSync(join(sdkDir,'firebase-app.js'))}));
  await context.addInitScript(({uid})=>{
    if(location.hostname!=='127.0.0.1')throw Error('Alleen loopback');
    window.__FINIZE_AUTH_ENABLED__=true;
    sessionStorage.setItem('finize-view:'+uid,JSON.stringify({book:'household',tab:location.search.includes('r56-dashboard')?'dashboard':'gezamenlijk'}));
  },profile);
}

async function open(page,{connect=true,profile}={}){
  await page.goto(connect?'/?cloud-test=1':'/');
  if(profile){
    await page.locator('[name=email]').fill(profile.email);
    await page.locator('[name=password]').fill(password);
    await page.locator('[data-auth-form] button[type=submit]').click();
  }
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  if(profile)expect(await page.evaluate(()=>({scope:DataAdapter.store().scope,path:CloudAdapter.docRef?.path}))).toMatchObject({scope:'household:'+profile.householdId});
}

async function household(browser){
  const householdId='r55-'+crypto.randomUUID();
  await admin.commit([{path:'households/'+householdId,data:{label:'r55 test'}}]);
  const profiles=await Promise.all([member(householdId,'dion'),member(householdId,'dara')]);
  const contexts=await Promise.all(profiles.map(()=>browser.newContext()));
  try{
    await Promise.all(contexts.map((context,i)=>configure(context,profiles[i])));
    const [page,other]=await Promise.all(contexts.map(context=>context.newPage()));
    await open(page,{profile:profiles[0]});
    await page.waitForFunction(()=>CloudAdapter.initialSyncComplete);
    expect(await save(page,'r55-base',10.11)).toBe(true);
    await synced(page);
    await open(other,{profile:profiles[1]});
    await other.waitForFunction(()=>CloudAdapter.initialSyncComplete);
    return {page,other,context:contexts[0],close:()=>Promise.all(contexts.map(context=>context.close()))};
  }catch(error){await Promise.all(contexts.map(context=>context.close()));throw error;}
}

const save=(page,id,amount)=>page.evaluate(({id,amount})=>FinizeManual.save({
  id,date:'2026-07-14',description:id,amount,transactionType:'uitgave',category:'Overig'
},'gezamenlijk'),{id,amount});
const switchNetwork=(page,online)=>page.evaluate(online=>CloudAdapter.modules.firestore[online?'enableNetwork':'disableNetwork'](CloudAdapter.db),online);
const synced=page=>expect.poll(()=>page.evaluate(async()=>window.__finizeBootstrap?.rendered?{
  status:CloudAdapter.status,locked:CloudAdapter.writeInFlight,pending:!!await DataAdapter.store().pendingCloud()
}:null),{timeout:30000}).toEqual({status:'Cloud opgeslagen',locked:false,pending:false});

test('a remote transaction leaves the local draft intact and refreshes the same tab after closing',async({browser})=>{
  const fixture=await household(browser);
  const {page,other}=fixture;
  try{
    await page.setViewportSize({width:1280,height:800});
    await page.locator('#monthPickerButton').click();
    await page.locator('[data-month-value="2026-07"]').click();
    const tab=page.locator('#tab-gezamenlijk');
    const original=tab.locator('[data-edit-joint-transaction="r55-base"]').first();
    const fixedCard=tab.locator('.dashboard-grid').nth(1);
    const fixedBefore=await fixedCard.elementHandle();
    await original.locator('td').first().click();
    const description=page.locator('#jointTxDescription');
    await description.fill('Lokale invoer in concept');

    expect(await save(other,'r55-base',21.34)).toBe(true);
    await synced(other);
    await expect.poll(()=>page.evaluate(()=>state.transactions.find(row=>row.id==='r55-base')?.amount)).toBe(21.34);
    await expect(description).toHaveValue('Lokale invoer in concept');
    await expect(page.locator('#transactionModal #financialViewStatus')).toContainText('kunnen nog afwijken');

    await page.locator('#btnSaveJointTransaction').click();
    await expect(page.locator('#transactionModal [data-p4-error]')).toContainText('intussen gewijzigd');
    await expect(description).toHaveValue('Lokale invoer in concept');
    page.once('dialog',dialog=>dialog.accept());
    await page.locator('#btnCancelJointTransaction').click();
    await expect(description).toBeHidden();
    await expect(original).toContainText('21,34');
    expect(await fixedCard.evaluate((element,before)=>element===before,fixedBefore)).toBe(true);
    await expect(tab).toHaveClass(/active/);
    await expect(page.locator('#monthPickerButton')).toContainText('juli');
    await expect(page.locator('#financialViewStatus')).toHaveCount(0);
  }finally{await fixture.close();}
});
async function snapshot(page,cloud=false){
  return page.evaluate(async cloud=>{
    const adapter=CloudAdapter,store=DataAdapter.store();
    const rows=value=>value.transactions.filter(row=>row.id.startsWith('r55-')).map(row=>[row.id,Math.round(row.amount*100)]).sort();
    if(cloud){
      const snap=await adapter.modules.firestore.getDocFromServer(adapter.docRef);
      const data=await adapter.cloudStore().hydrate(snap.data());
      return {rows:rows(data.state),version:data.syncVersion,commit:data.commitId,path:adapter.docRef.path,chunked:data.activeGeneration===data.commitId};
    }
    await window.__finizeLoadFinancialBook();
    const journal=await FinizeUpdate4Runtime.ImportStore.getJournal('conflict-compact-state');
    const pending=await store.pendingCloud();
    const receipt=pending&&await store.inspectOperation(pending.operationId);
    return {rows:rows(state),durable:rows(receipt?.state||await store.load()),pending:!!pending,receipt:!!receipt?.receipt,
      conflict:adapter.conflict,status:adapter.status,journal:journal?{kind:journal.conflicts[0].kind,local:rows(journal.localChoice.state),cloud:rows(journal.cloudChoice.state)}:null};
  },cloud);
}

for(const variant of ['unchanged','independent','conflict'])test('moderne Firebase SDK na heropening: '+variant,async({browser})=>{
  const f=await household(browser);
  try{
    const original=await snapshot(f.other,true);
    expect(original).toMatchObject({version:1,chunked:true,path:/^householdBooks\//,rows:[['r55-base',1011]]});
    await switchNetwork(f.page,false);
    const conflict=variant==='conflict';
    expect(await save(f.page,conflict?'r55-base':'r55-local',12.34)).toBe(true);
    if(variant!=='unchanged')expect(await save(f.page,'r55-second',56.78)).toBe(true);
    await f.page.waitForFunction(()=>CloudAdapter.writeInFlight);
    expect(await snapshot(f.page)).toMatchObject({pending:true,receipt:true});
    await f.page.close();
    if(variant!=='unchanged'){
      expect(await save(f.other,conflict?'r55-base':'r55-other',90.12)).toBe(true);
      await synced(f.other);
    }
    for(let i=0;i<2;i++){
      const offline=await f.context.newPage();
      await open(offline,{connect:false});
      expect(await snapshot(offline)).toMatchObject({pending:true,receipt:true});
      await offline.close();
    }
    const reopened=await f.context.newPage();
    await open(reopened);
    if(conflict){
      await reopened.waitForFunction(()=>CloudAdapter.conflict);
      const journal={kind:'financial-recovery-conflict',local:[['r55-base',1234],['r55-second',5678]],cloud:[['r55-base',9012]]};
      await expect.poll(()=>snapshot(reopened)).toMatchObject({rows:journal.local,durable:journal.local,pending:true,
        status:'Synchronisatieconflict — lokale stand voorlopig',receipt:true,journal});
      expect(await save(reopened,'r55-after',87.65)).toBe(true);
      expect(await snapshot(f.other,true)).toMatchObject({rows:journal.cloud,version:2});
      await reopened.close();
      const again=await f.context.newPage();
      await open(again);
      await expect.poll(()=>snapshot(again)).toMatchObject({rows:[['r55-after',8765],...journal.local],pending:true,conflict:true,journal});
      const resolve=again.locator('[data-u4-resolve="compact-state"][data-choice="cloud"]');
      await again.evaluate(()=>FinizeUpdate4.openConflicts());
      await expect(resolve).toBeVisible();
      await switchNetwork(again,false);
      const dialog=again.waitForEvent('dialog');
      const failedClick=resolve.click();
      const message=await dialog;
      expect(message.message()).toMatch(/offline|connect|server|cloud/i);
      await message.dismiss();
      await failedClick;
      expect(await snapshot(again)).toMatchObject({pending:true,conflict:true,journal});
      await switchNetwork(again,true);
      await resolve.click();
      await synced(again);
      const chosen=[['r55-after',8765],['r55-base',9012]];
      expect(await snapshot(again)).toMatchObject({rows:chosen,durable:chosen,conflict:false,pending:false,journal});
      expect(await snapshot(f.other,true)).toMatchObject({rows:chosen,version:3});
      return;
    }
    await synced(reopened);
    const rows=[['r55-base',1011],['r55-local',1234],...(variant==='independent'?[['r55-other',9012],['r55-second',5678]]:[])];
    expect(await snapshot(reopened)).toMatchObject({rows,durable:rows,pending:false,conflict:false,journal:null});
    const result=await snapshot(f.other,true);
    expect(result).toMatchObject({rows,version:variant==='independent'?3:2,chunked:true});
    await reopened.reload();
    await synced(reopened);
    expect(await snapshot(reopened,true)).toEqual(result);
  }finally{await f.close();}
});


test('onbekende basis beschermt bestaande lokale stand van vóór r55',async({browser})=>{
  const f=await household(browser);
  try{
    const original=await snapshot(f.other,true);
    await switchNetwork(f.page,false);
    expect(await save(f.page,'r55-legacy',22.08)).toBe(true);
    await f.page.waitForFunction(()=>CloudAdapter.writeInFlight);
    await f.page.evaluate(async()=>{
      const store=await FinizeUpdate4Runtime.ImportStore.open();
      const tx=store.transaction('financialOutbox','readwrite');
      tx.objectStore('financialOutbox').delete('generation-base');
      await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=reject;});
    });
    await f.page.close();
    const next=await f.context.newPage();
    await open(next);
    await expect.poll(()=>snapshot(next)).toMatchObject({rows:[['r55-base',1011],['r55-legacy',2208]],pending:true,receipt:true,
      conflict:true,status:'Cloudbasis niet bevestigd — lokale stand voorlopig',journal:{kind:'unverified-cloud-base'}});
    expect(await snapshot(f.other,true)).toEqual(original);
  }finally{await f.close();}
});

test('serverbevestiging zonder lokale ontvangst wordt veilig herkend',async({browser})=>{
  const f=await household(browser);
  try{
    await f.page.evaluate(()=>{DataAdapter.confirmCloudSnapshot=()=>new Promise(()=>{});});
    expect(await save(f.page,'r55-echo',76.54)).toBe(true);
    const rows=[['r55-base',1011],['r55-echo',7654]];
    await expect.poll(()=>snapshot(f.other,true),{timeout:30000}).toMatchObject({rows,version:2});
    const confirmed=await snapshot(f.other,true);
    expect(await snapshot(f.page)).toMatchObject({rows,pending:true,receipt:true});
    await f.page.close();
    const next=await f.context.newPage();
    await open(next);
    await synced(next);
    expect(await snapshot(next,true)).toEqual(confirmed);
    expect(await snapshot(next)).toMatchObject({rows,pending:false,conflict:false,journal:null});
  }finally{await f.close();}
});

const testIban='NL91ABNA0417164300';
async function seedImport(page,source){
  await page.evaluate(identifier=>FinizeAccountsSave({type:'create',id:'r55-import-account',values:{
    name:'Testrekening',identifier,accountOwner:'gezamenlijk',accountType:'payment'
  },operationId:crypto.randomUUID(),createdAt:'2026-07-14T12:00:00Z'}),testIban);
  await synced(page);
  if(source==='CSV'){
    await page.evaluate(()=>openBankImportForOwner('gezamenlijk'));
    await page.locator('[data-u4-file]').setInputFiles({name:'r55.csv',mimeType:'text/csv',
      buffer:Buffer.from('Datum;Omschrijving;Rekening;Tegenrekening;Bedrag\n2026-07-14;R55 winkel;'+testIban+';NL20INGB0001234567;-19.27')});
  }else{
    await page.evaluate(async identifier=>{
      const profile=state.accountProfiles.find(row=>row.identifier===identifier);
      if(!profile)throw Error('Testrekening ontbreekt');
      await FinizeBank.ingest({
        version:1,runId:'synthetic-r55',householdId:CloudAdapter.importScope(),accountProfileId:profile.id,
        fetchedAt:'2026-07-14T12:00:00Z',fromDate:'2026-07-01',toDate:'2026-07-14',complete:true,balances:[],
        account:{iban:identifier,identificationHash:'synthetic-r55'},
        transactions:[{entry_reference:'synthetic-r55-entry',status:'BOOK',booking_date:'2026-07-14',
          transaction_amount:{amount:'19.27',currency:'EUR'},credit_debit_indicator:'DBIT',remittance_information:['R55 winkel']}]
      },CloudAdapter.importScope());
    },testIban);
  }
  await expect.poll(()=>page.evaluate(()=>state.importSummaries.length)).toBe(1);
  await synced(page);
  return page.evaluate(async()=>{
    const batch=await FinizeUpdate4Runtime.ImportStore.getImport(state.importSummaries[0].id);
    return {id:batch.id,rowId:batch.rows[0].id,original:batch.rows[0].bankOriginal};
  });
}
async function setImportChoice(page,fixture,category){
  return page.evaluate(async({fixture,category})=>{
    const runtime=FinizeUpdate4Runtime;
    const batch=await runtime.ImportStore.getImport(fixture.id);
    if(!batch)throw Error('Gesynchroniseerde import ontbreekt');
    const rows=batch.rows.map(row=>row.id===fixture.rowId?{...row,processing:{...row.processing,category}}:row);
    return runtime.commitImportCommand(window,batch,{type:'source-choices',rows});
  },{fixture,category});
}

for(const source of ['CSV','bank-API'])test(source+'-importconflict houdt oorspronkelijke bankgegevens en beide keuzes',async({browser})=>{
  const f=await household(browser);
  try{
    const fixture=await seedImport(f.page,source);
    expect(fixture.original.amount).toBe(-19.27);
    await f.other.waitForFunction(id=>state.importSummaries.some(row=>row.id===id),fixture.id);
    // Hydrate the same batch via the normal import editor before disconnecting.
    await f.other.evaluate(id=>FinizeUpdate4.openImportDetails(id),fixture.id);
    await expect.poll(()=>f.other.evaluate(async id=>!!await FinizeUpdate4Runtime.ImportStore.getImport(id),fixture.id)).toBe(true);
    await switchNetwork(f.page,false);
    await setImportChoice(f.page,fixture,'Kleding');
    await f.page.waitForFunction(()=>CloudAdapter.writeInFlight);
    await f.page.close();
    await setImportChoice(f.other,fixture,'Boodschappen');
    await synced(f.other);
    const cloud=await snapshot(f.other,true);
    const remoteBatch=await f.other.evaluate(id=>FinizeUpdate4.fetchImportFromCloud(window,id),fixture.id);
    expect(remoteBatch.rows[0]).toMatchObject({bankOriginal:fixture.original,processing:{category:'Boodschappen'}});
    const next=await f.context.newPage();
    await open(next);
    await expect.poll(()=>snapshot(next)).toMatchObject({pending:true,receipt:true,conflict:true,
      journal:{kind:'import-recovery-conflict'},status:'Synchronisatieconflict — lokale stand voorlopig'});
    const evidence=await next.evaluate(async id=>{
      const store=FinizeUpdate4Runtime.ImportStore;
      const batch=await store.getImport(id);
      const journal=await store.getJournal('conflict-'+id);
      return {local:batch.rows[0].bankOriginal,category:batch.rows[0].processing.category,queued:(await store.listSync()).find(row=>row.importId===id),
        journal:journal?.localChoice?.rows[0].bankOriginal,
        durable:(await DataAdapter.store().load()).transactions.find(row=>row.importBatchId===id&&row.bankOriginal)?.bankOriginal};
    },fixture.id);
    expect(evidence.local).toEqual(fixture.original);
    expect(evidence.category).toBe('Kleding');
    expect(evidence.journal).toEqual(fixture.original);
    expect(evidence.durable).toEqual(fixture.original);
    expect(evidence.queued.operationId).toBeTruthy();
    expect(await snapshot(f.other,true)).toEqual(cloud);
    const rejected=await next.evaluate(async id=>{
      try{await FinizeUpdate4.resolveConflict(id,'local');}
      catch(error){return error.message;}
      return '';
    },fixture.id);
    expect(rejected).toContain('Download beide versies');
    expect(await snapshot(next)).toMatchObject({pending:true,conflict:true});
    await next.evaluate(async id=>{
      await FinizeUpdate4.resolveConflict(id,'cloud');
      await FinizeUpdate4.resolveConflict('compact-state','cloud');
    },fixture.id);
    await synced(next);
    const result=await next.evaluate(async id=>{
      const store=FinizeUpdate4Runtime.ImportStore;
      return {queue:await store.listSync(),batch:(await store.getImport(id)).rows[0],
        original:(await store.getJournal('conflict-'+id)).localChoice.rows[0]};
    },fixture.id);
    expect(result.queue).toEqual([]);
    expect(result.batch).toMatchObject({bankOriginal:fixture.original,processing:{category:'Boodschappen'}});
    expect(result.original).toMatchObject({bankOriginal:fixture.original,processing:{category:'Kleding'}});
  }finally{await f.close();}
});
test('een oudere SDK-snapshot start de duurzame outbox niet op een verouderde revisie',async({browser})=>{
  const f=await household(browser);
  try{
    const old=await f.other.evaluate(async()=>{
      const a=CloudAdapter;
      return {path:a.docRef.path,data:(await a.modules.firestore.getDocFromServer(a.docRef)).data()};
    });
    expect(await save(f.page,'r55-later-base',32.10)).toBe(true);
    await synced(f.page);
    await switchNetwork(f.page,false);
    expect(await save(f.page,'r55-stale-test',54.32)).toBe(true);
    await f.page.waitForFunction(()=>CloudAdapter.writeInFlight);
    await f.page.close();
    const next=await f.context.newPage();
    await open(next,{connect:false});
    const unchanged=await next.evaluate(async old=>{
      const a=CloudAdapter,{app,firestore}=await a.loadModules();
      a.app=app.getApps()[0];
      a.db=firestore.getFirestore(a.app);
      a.docRef=firestore.doc(a.db,old.path);
      let deliverCurrent;
      a.modules={app,firestore:{...firestore,onSnapshot:(ref,options,callback,onError)=>{
        window.deliverOlder=callback({exists:()=>true,data:()=>old.data,metadata:{fromCache:false,hasPendingWrites:false}});
        const permitted=new Promise(resolve=>{deliverCurrent=resolve;});
        const detach=firestore.onSnapshot(ref,options,async snap=>{await permitted;return callback(snap);},onError);
        window.deliverCurrent=deliverCurrent;
        return detach;
      }}};
      a.attachSnapshot();
      await window.deliverOlder;
      return {initialized:a.initialSyncComplete,pending:!!await DataAdapter.store().pendingCloud(),conflict:a.conflict};
    },old);
    expect(unchanged).toEqual({initialized:false,pending:true,conflict:false});
    await next.evaluate(()=>window.deliverCurrent());
    await synced(next);
    expect(await snapshot(f.other,true)).toMatchObject({version:3,rows:[['r55-base',1011],['r55-later-base',3210],['r55-stale-test',5432]]});
  }finally{await f.close();}
});


test('r56 warm mobiel werkt tijdens 15 seconden vertraagde cloudcontext',async({browser})=>{
  const baseline=process.env.FINIZE_R56_BASELINE;
  const f=await household(browser);
  try{
    await f.page.evaluate(async()=>{
      await FinizeAccountsSave({type:'create',id:'r56-balance',values:{name:'Testrekening',identifier:'NL91ABNA0417164300',accountOwner:'gezamenlijk',accountType:'payment'},operationId:'r56-create-test-account',createdAt:'2026-07-14T12:00:00Z'});
      await FinizeAccountsSave({type:'liquidity-settings',id:'r56-balance',expectedProfile:structuredClone(state.accountProfiles.find(p=>p.id==='r56-balance')),
        values:{primaryForOwner:true,bufferCents:10000,salaryDays:{dion:25,dara:27}},operationId:'r56-primary-test-account',createdAt:'2026-07-14T12:01:00Z'});
      const {normalizeProviderBalances}=await import('/src/import/enable-banking-adapter.mjs');
      const fetchedAt=new Date().toISOString();
      const scope={householdId:CloudAdapter.importScope(),accountProfiles:state.accountProfiles};
      const source=normalizeProviderBalances({householdId:scope.householdId,accountProfileId:'r56-balance',account:{identificationHash:'r56-fixture'},fetchedAt,
        balances:[{balance_type:'XPCD',balance_amount:{amount:'2450.00',currency:'EUR'},last_change_date_time:fetchedAt}]},scope);
      if(!await commitChange(s=>{s.bankBalanceObservations=source;}))throw Error('Saldofixture is niet opgeslagen');
    });
    await synced(f.page);
    await f.page.close();
    if(baseline)await f.context.route(url=>url.origin==='http://127.0.0.1:'+new URL(require('./helpers/test-origin.cjs')).port&&url.pathname==='/',route=>route.fulfill({contentType:'text/html',path:baseline}));
    const page=await f.context.newPage();
    await page.setViewportSize({width:390,height:844});
    await page.addInitScript(()=>{
      window.r56DelayCloud=true;
      window.r56LongTasks=[];
      new PerformanceObserver(list=>window.r56LongTasks.push(...list.getEntries().map(row=>Math.round(row.duration)))).observe({type:'longtask',buffered:true});
      const paint=new MutationObserver(()=>{
        if(document.body?.dataset.activeTab&&document.querySelector('[data-p3-outlook]')){
          window.r56FirstInterface=performance.now();paint.disconnect();
        }
      });
      paint.observe(document,{subtree:true,attributes:true,childList:true});
    });
    await page.goto('/?cloud-test=1&r56-dashboard=1');
    await page.waitForFunction(()=>window.__finizeBootstrap?.rendered,null,{timeout:35000});
    const usable=await page.evaluate(()=>Math.round(performance.now()));
    await expect(page.locator('.p3-savings-balance button strong')).toContainText('2.450');
    const balanceAt=await page.evaluate(()=>Math.round(performance.now()));
    const opening=await page.evaluate(async()=>{
      const {setBudgetForMonth,setRecurringFromMonth}=await import('/src/core/planning-timeline.mjs');
      const month=getSelectedMonth();
      const budget=commitChange(target=>setBudgetForMonth(target,'gezamenlijk',month,[{id:'r56-budget',post:'Boodschappen',categorie:'Boodschappen',bedrag:123.45}]));
      const fixed=commitChange(target=>{
        const item={id:'r56-fixed',amountHistory:[],monthOverrides:{},recognition:{}};
        setRecurringFromMonth(item,month,{naam:'R56 vaste last',bedrag:54.21,categorie:'Overig',financialFor:'gezamenlijk',rekening:'gezamenlijk',
          afschrijfdag:7,begindatum:month+'-01',frequentieAantal:1,frequentieEenheid:'maanden',actief:true},{isNew:true});
        const entries=target.recurringFixedExpenses;
        (Array.isArray(entries)?entries:entries.voor).push(item);
      });
      const store=DataAdapter.store(),save=DataAdapter.save.bind(DataAdapter);
      DataAdapter.save=async(...args)=>{await new Promise(resolve=>setTimeout(resolve,35));return save(...args);};
      const a=await Promise.all([31.17,42.28,53.39].map((amount,index)=>FinizeManual.save({
        id:'r55-r56-'+index,date:'2026-07-14',description:'R56 '+index,amount,transactionType:'uitgave',category:'Overig'
      },'gezamenlijk')));
      DataAdapter.save=save;
      const planning=await Promise.all([budget,fixed]);
      const current=await store.load();
      return {outcomes:a,planning,selectedMonth:month,stored:current.transactions.filter(tx=>tx.id.startsWith('r55-r56-')).map(tx=>[tx.id,Math.round(tx.amount*100)]).sort(),
        confirmationAt:Math.round(performance.now()),cloudReady:CloudAdapter.initialSyncComplete};
    });
    if(!baseline){
      expect(usable).toBeLessThan(15000);
      expect(balanceAt).toBeLessThan(15000);
      expect(opening).toMatchObject({outcomes:[true,true,true],planning:[true,true],stored:[['r55-r56-0',3117],['r55-r56-1',4228],['r55-r56-2',5339]],cloudReady:false});
      await synced(page);
      expect((await snapshot(page,true)).rows).toEqual([['r55-base',1011],...opening.stored]);
      const durable=await page.evaluate(async month=>{
        const {resolveVariableBudgetsForMonth,resolveFixedExpensesForMonth}=await import('/src/core/planning-timeline.mjs');
        const book=await DataAdapter.store().load();
        return [resolveVariableBudgetsForMonth(book,month,'gezamenlijk').find(row=>row.id==='r56-budget')?.bedrag,
          resolveFixedExpensesForMonth(book,month,'gezamenlijk').find(row=>row.id==='r56-fixed')?.bedrag];
      },opening.selectedMonth);
      expect(durable).toEqual([123.45,54.21]);
    }
    const measurement=await page.evaluate(()=>({interfaceAt:Math.round(window.r56FirstInterface),assignmentFinished:Math.round(window.r56AssignmentFinished),
      cloudAt:CloudAdapter.initialSyncComplete?Math.round(performance.now()):null,longTasks:window.r56LongTasks}));
    console.log('R56_TIMING '+JSON.stringify({baseline:!!baseline,usable,balanceAt,opening,...measurement}));
    if(!baseline){
      await page.evaluate(()=>{
        window.r56BalanceButton=document.querySelector('.p3-savings-balance button');
        window.r56Dashboard=document.querySelector('[data-p3-outlook]');
        scrollTo(0,200);
        FinizeManual.open('gezamenlijk');
      });
      const description=page.locator('#jointTxDescription');
      await description.fill('Nog niet opgeslagen tekst');
      const view=await page.evaluate(()=>({selectedMonth:getSelectedMonth(),scroll:scrollY,tab:document.body.dataset.activeTab}));
      await f.other.waitForFunction(()=>state.accountProfiles.some(row=>row.id==='r56-balance'));
      expect(await f.other.evaluate(async()=>{
        const {normalizeProviderBalances}=await import('/src/import/enable-banking-adapter.mjs');
        const fetchedAt=new Date().toISOString();
        const scope={householdId:CloudAdapter.importScope(),accountProfiles:state.accountProfiles};
        const source=normalizeProviderBalances({householdId:scope.householdId,accountProfileId:'r56-balance',account:{identificationHash:'r56-fixture'},fetchedAt,
          balances:[{balance_type:'XPCD',balance_amount:{amount:'2500.00',currency:'EUR'},last_change_date_time:fetchedAt}]},scope);
        return commitChange(s=>{s.bankBalanceObservations.push(...source);s.meta.selectedMonth='2026-11';});
      })).toBe(true);
      await synced(f.other);
      const balance=page.locator('.p3-savings-balance button strong');
      await expect(page.locator('#transactionModal #financialViewStatus')).toContainText('kunnen nog afwijken');
      await expect(balance).toContainText('2.450');
      await expect(description).toHaveValue('Nog niet opgeslagen tekst');
      page.once('dialog',dialog=>dialog.accept());
      await page.locator('#btnCancelJointTransaction').click();
      await expect(description).toBeHidden();
      await expect(balance).toContainText('2.500');
      await expect(page.locator('#financialViewStatus')).toHaveCount(0);
      expect(await page.evaluate(()=>({selectedMonth:getSelectedMonth(),scroll:scrollY,tab:document.body.dataset.activeTab,
        sameCard:window.r56BalanceButton===document.querySelector('.p3-savings-balance button'),
        sameDashboard:window.r56Dashboard===document.querySelector('[data-p3-outlook]')}))).toEqual({...view,sameCard:true,sameDashboard:true});
    }
  }finally{await f.close();}
});


test('r56 actieve moderne clients bewaren een overlappende wijziging na netwerkherstel',async({browser})=>{
  const f=await household(browser);
  try{
    await switchNetwork(f.page,false);
    expect(await save(f.page,'r55-base',12.34)).toBe(true);
    await f.page.waitForFunction(()=>CloudAdapter.writeInFlight);
    expect(await save(f.other,'r55-base',56.78)).toBe(true);
    await synced(f.other);
    await switchNetwork(f.page,true);
    await expect.poll(()=>snapshot(f.page),{timeout:30000}).toMatchObject({
      rows:[['r55-base',1234]],pending:true,receipt:true,conflict:true,
      journal:{kind:'financial-recovery-conflict',local:[['r55-base',1234]],cloud:[['r55-base',5678]]}
    });
    expect(await save(f.page,'r55-independent-next',21.09)).toBe(true);
    expect(await snapshot(f.page)).toMatchObject({durable:[['r55-base',1234],['r55-independent-next',2109]],pending:true});
    expect(await snapshot(f.other,true)).toMatchObject({rows:[['r55-base',5678]],version:2});
  }finally{await f.close();}
});

test('P3 SDK heropent een gebundelde bankimport en bevestigt pas na cloudpublicatie',async({browser})=>{
  const f=await household(browser);
  try{
    const profile={id:'p3-bank-restart',identifier:'NL91ABNA0417164300'};
    const setup=page=>page.evaluate(()=>{
      Object.defineProperty(FinizeAuth,'assignment',{configurable:true,value:{...FinizeAuth.assignment,bankAccess:true}});
    });
    const providerHousehold=await f.page.evaluate(async profile=>{
      await FinizeAccountsSave({type:'create',id:profile.id,
        values:{name:'P3 heropenen',identifier:profile.identifier,accountOwner:'gezamenlijk',accountType:'payment'},
        operationId:'p3-bank-fixture-account',createdAt:'2026-11-30T12:00:00Z'});
      return FinizeAuth.assignment.householdId;
    },profile);
    await synced(f.page);
    const before=(await snapshot(f.other,true)).version;
    const queue=[1,2].map(day=>{
      const date='2026-12-0'+day;
      const fetchedAt=new Date(Date.parse(date+'T00:01:07+01:00')).toISOString();
      return {slot:date+'T0001',balanceOnly:false,snapshot:{version:1,runId:'p3-fictief-'+day,householdId:providerHousehold,
        accountProfileId:profile.id,account:{iban:profile.identifier,identificationHash:'p3-fictieve-rekening'},
        fetchedAt,fromDate:'2026-11-20',toDate:date,complete:true,
        balances:[{balance_type:'XPCD',balance_amount:{amount:(1200+day)+'.00',currency:'EUR'}}],
        transactions:[{entry_reference:'dezelfde-bankbron',status:'BOOK',booking_date:'2026-11-30',
          transaction_amount:{amount:'12.34',currency:'EUR'},credit_debit_indicator:'DBIT',remittance_information:['Fictieve P3-bron']}]}
      };
    });
    const received=[];
    const bankUrl='https://europe-west4-financien-7dd43.cloudfunctions.net/enableBanking';
    await f.context.route(bankUrl+'/**',async route=>{
      const {pathname}=new URL(route.request().url()), body=route.request().postDataJSON();
      const items=body.accountProfileId===profile.id ? queue.filter(row=>!received.includes(row.snapshot.runId)) : [];
      if(pathname.endsWith('/auto/next')){
        const latest=items.at(-1)?.snapshot;
        return route.fulfill({json:body.mode==='latest'?{balance:latest?{...latest,transactions:[]}:null}:{snapshots:items}});
      }
      if(pathname.endsWith('/auto/ack')){
        const proofs=await f.other.evaluate(async()=>{
          const remote=await CloudAdapter.modules.firestore.getDocFromServer(CloudAdapter.docRef);
          const hydrated=await CloudAdapter.cloudStore().hydrate(remote.data());
          return hydrated.state.bankCoverage.map(row=>row.id);
        });
        expect(body.receipts.map(row=>'provider-coverage-'+row.runId).every(id=>proofs.includes(id))).toBe(true);
        received.push(...body.receipts.map(row=>row.runId));
        return route.fulfill({json:{acknowledged:true}});
      }
      return route.fulfill({json:{connected:true,backendReady:true}});
    });
    await setup(f.page);
    await f.page.evaluate(()=>{
      const runtime=FinizeUpdate4Runtime, persist=runtime.persistImportDraft;
      runtime.persistImportDraft=async(...args)=>{
        await CloudAdapter.modules.firestore.disableNetwork(CloudAdapter.db);
        return persist(...args);
      };
      window.p3Saving=FinizeBank.catchUpBook();
    });
    await expect.poll(()=>f.page.evaluate(()=>({coverage:state.bankCoverage?.length||0,failure:FinizeBank.lastFailure})),{timeout:15000})
      .toEqual({coverage:2,failure:null});
    const durable=await f.page.evaluate(async()=>{
      const store=DataAdapter.store(), pending=await store.pendingCloud();
      const {receipt,state}=await store.inspectOperation(pending.operationId);
      return {revision:state.meta.revision,operationId:receipt.id,coverage:state.bankCoverage.length,
        own:state.transactions.filter(row=>row.recordRole==='bank-source').length};
    });
    expect(durable).toMatchObject({coverage:2,own:1});
    expect(received).toHaveLength(0);
    expect((await snapshot(f.other,true)).version).toBe(before);
    await f.page.close();
    const restarted=await f.context.newPage();
    await open(restarted);
    await restarted.waitForFunction(()=>CloudAdapter.initialSyncComplete);
    await setup(restarted);
    await restarted.evaluate(()=>FinizeBank.catchUpBook());
    await expect.poll(()=>received.length,{timeout:15000}).toBe(2);
    await synced(restarted);
    const final=await restarted.evaluate(async id=>{
      const {receipt,state}=await DataAdapter.store().inspectOperation(id);
      const importQueue=await FinizeUpdate4Runtime.ImportStore.listSync();
      return {revision:state.meta.revision,operationId:receipt.id,coverage:state.bankCoverage.length,
        own:state.transactions.filter(row=>row.recordRole==='bank-source').length,importQueue:importQueue.length};
    },durable.operationId);
    expect(final).toEqual({...durable,importQueue:0});
    expect((await snapshot(f.other,true)).version).toBe(before+1);
  }finally{await f.close();}
});
test('P4.1 warm dashboard compares the confirmed cloud manifest without loading financial records',async({browser})=>{
  const f=await household(browser);
  try{
    await f.page.clock.setFixedTime(new Date('2026-07-14T12:00:00Z'));
    const saved=await f.page.evaluate(async()=>{
      const common={id:'projection-sdk-account',createdAt:new Date().toISOString()};
      const profile=await FinizeAccountsSave({...common,type:'create',operationId:'projection-profile-create',
        values:{name:'Synthetische betaalrekening',bank:'Fixture',accountOwner:'gezamenlijk',
          accountType:'payment',identifier:'NL91ABNA0417164300'}});
      return FinizeAccountsSave({...common,type:'liquidity-settings',operationId:'projection-profile-liquidity',
        expectedProfile:profile,values:{primaryForOwner:true,bufferCents:25000,salaryDays:{},allowanceDays:{}}});
    });
    expect(saved.liquidity.bufferCents).toBe(25000);
    await synced(f.page);
    const url='/?cloud-test=1&r56-dashboard=1';
    await f.page.goto(url);
    await f.page.waitForFunction(()=>window.__finizeBootstrap?.rendered&&CloudAdapter.initialSyncComplete);
    const result=async()=>f.page.evaluate(async()=>{
      const store=DataAdapter.store();
      const members=FinizeAuth.householdMembers.map(member=>[member.uid,member.role,member.fromMonth,member.displayName])
        .sort(([a],[b])=>String(a).localeCompare(String(b)));
      const audience=JSON.stringify([FinizeAuth.user.uid,FinizeAuth.assignment.role,members]);
      const key=JSON.stringify(['gezamenlijk','2026-07-14','month','',audience]);
      const value=await store.projections.readPrimaryDashboard(getSelectedMonth(),key);
      if(value.status!=='verified')return value.status;
      return await store.readManualForm(null,value.basis.sha256)?'verified':'workset pending';
    });
    await expect.poll(result,{timeout:20_000}).toBe('verified');
    const before=await snapshot(f.other,true);
    await f.page.addInitScript(()=>{
      window.cloudWarmProjectionDiagnostics=[];
      window.p5HoldMemberRead=true;
      window.__finizePerformance=name=>{
        if(name.startsWith('startup.dashboardProjection')||name.startsWith('cloud.')||name.startsWith('storage.manualWrite'))
          window.cloudWarmProjectionDiagnostics.push(name);
      };
    });
    await f.page.reload();
    await f.page.waitForFunction(()=>window.p5ReleaseMemberRead&&window.__finizeBootstrap?.rendered);
    expect(await f.page.evaluate(()=>({members:FinizeAuth.householdMembers.length,loaded:!!window.state})))
      .toEqual({members:2,loaded:false});
    await f.page.evaluate(()=>window.p5ReleaseMemberRead());
    await f.page.waitForFunction(()=>window.__finizeBootstrap?.rendered&&CloudAdapter.initialSyncComplete);
    const diagnostics=await f.page.evaluate(()=>window.cloudWarmProjectionDiagnostics);
    expect(await f.page.evaluate(()=>({loaded:!!window.state,head:DataAdapter.store().head,version:CloudAdapter.cloudVersion})),
      diagnostics.join(', '))
      .toEqual({loaded:false,head:null,version:before.version});
    await f.page.locator('#tabs [data-tab="gezamenlijk"]').click();
    await expect(f.page.locator('#tab-gezamenlijk')).toHaveClass(/active/);
    expect(await f.page.evaluate(()=>Boolean(window.state))).toBe(false);
    expect(await save(f.page,'r55-p4-direct-publication',16.43)).toBe(true);
    expect(await f.page.evaluate(()=>Boolean(window.state)),
      (await f.page.evaluate(()=>window.cloudWarmProjectionDiagnostics)).join(', ')).toBe(false);
    await synced(f.page);
    expect((await snapshot(f.other,true)).rows).toContainEqual(['r55-p4-direct-publication',1643]);
    expect(await f.page.evaluate(()=>Boolean(window.state)),
      (await f.page.evaluate(()=>window.cloudWarmProjectionDiagnostics)).join(', ')).toBe(false);
    expect(await save(f.other,'r55-p4-another-device',7.05)).toBe(true);
    await synced(f.other);
    await expect.poll(()=>f.page.evaluate(()=>window.state?.transactions.some(tx=>tx.id==='r55-p4-another-device')))
      .toBe(true);
  }finally{await f.close();}
});
