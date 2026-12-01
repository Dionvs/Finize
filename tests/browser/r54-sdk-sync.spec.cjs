const {test,expect}=require('@playwright/test');
const fs=require('node:fs');
const path=require('node:path');
const {fixture,admin,token,projectId}=require('../helpers/v117-p3-emulator.cjs');
const visual=require('../fixtures/v50-visual-state.json');

const sdkDirectory=process.env.FINIZE_R54_SDK;
const sdkBase='https://www.gstatic.com/firebasejs/11.10.0/';
test.skip(!sdkDirectory,'Vereist de vastgelegde Firebase 11.10.0 browsermodules en een lokale demo-emulator.');
test.setTimeout(120000);

async function boot(page){
  page.on('console',message=>{if(['warning','error'].includes(message.type()))console.log('SDK '+message.text());});
  await page.context().route('https://**',async route=>{
    const url=route.request().url();
    const name=url.slice(sdkBase.length);
    if(url.startsWith(sdkBase)&&['firebase-app.js','firebase-firestore.js'].includes(name)){
      return route.fulfill({contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:fs.readFileSync(path.join(sdkDirectory,name))});
    }
    return route.abort();
  });
  await page.addInitScript(seed=>{
    if(!localStorage.getItem('finize-budget-planner-v1'))localStorage.setItem('finize-budget-planner-v1',JSON.stringify(seed));
  },visual);
  await page.goto('/');
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
}
async function connect(page,{householdId,email},subscribe=true){
  await page.evaluate(async({householdId,authToken,projectId,sdkBase,subscribe})=>{
    if(location.hostname!=='127.0.0.1'||projectId!=='demo-finize-v117')throw Error('Alleen de lokale testomgeving is toegestaan.');
    const app=await import(sdkBase+'firebase-app.js'),firestore=await import(sdkBase+'firebase-firestore.js');
    const db=firestore.initializeFirestore(app.initializeApp({projectId,apiKey:'demo',appId:'demo'}),{experimentalForceLongPolling:true});
    firestore.connectFirestoreEmulator(db,'127.0.0.1',8181,{mockUserToken:authToken});
    const docRef=firestore.doc(db,'households',householdId,'budgetState','current');
    Object.assign(CloudAdapter,{db,docRef,modules:{firestore}});
    window.sdkFixture={firestore,db,docRef,
      async remote(){const snap=await firestore.getDocFromServer(docRef);return CloudAdapter.cloudStore().hydrate(snap.data());},
      save:(id,amount)=>FinizeManual.save({id,date:'2026-07-14',description:id,amount,transactionType:'uitgave',category:'Overig'},'gezamenlijk')
    };
    if(subscribe){
      const initial=await sdkFixture.remote();
      if(!await CloudAdapter.acceptRemote(initial,migrateBudgetState(initial.state),null))throw Error('Synthetische basis kon niet worden bevestigd.');
      CloudAdapter.attachSnapshot();
    }
  },{householdId,authToken:token(email),projectId,sdkBase,subscribe});
  if(subscribe)await page.waitForFunction(()=>CloudAdapter.initialSyncComplete);
}
test('werkelijke Firebase SDK herstelt een afgebroken generatie en synchroniseert twee browserclients',async({browser,page})=>{
  const f=await fixture();
  await boot(page);
  const initial=await page.evaluate(()=>structuredClone(state));
  await admin.commit([{path:'households/'+f.householdId+'/budgetState/current',data:{state:initial,syncVersion:1,commitId:'r54-initial'}}]);
  const second=await browser.newContext({serviceWorkers:'block'}),other=await second.newPage();
  try{
    await boot(other);
    await connect(page,f);
    await connect(other,f);
    const local=await page.evaluate(async()=>{
      const {firestore,db}=sdkFixture;
      let first=true;
      CloudAdapter.modules={firestore:{...firestore,setDoc:async(...args)=>{
        if(first){first=false;await firestore.disableNetwork(db);window.r54NetworkInterrupted=true;}
        return firestore.setDoc(...args);
      }}};
      return sdkFixture.save('r54-sdk-a',17.23);
    });
    expect(local).toBe(true);
    await expect.poll(()=>page.evaluate(()=>({
      interrupted:!!window.r54NetworkInterrupted,writes:CloudAdapter.writeInFlight,
      status:CloudAdapter.status,conflict:CloudAdapter.conflict,pending:!!CloudAdapter.pendingState
    })),{timeout:15000}).toMatchObject({interrupted:true,writes:true});
    expect(await page.evaluate(()=>sdkFixture.save('r54-sdk-b',28.34))).toBe(true);
    expect(await other.evaluate(()=>sdkFixture.save('r54-sdk-c',39.45))).toBe(true);
    await other.waitForFunction(()=>CloudAdapter.status==='Cloud opgeslagen'&&!CloudAdapter.writeInFlight);
    await page.evaluate(()=>sdkFixture.firestore.enableNetwork(sdkFixture.db));
    const balances=async target=>target.evaluate(async()=>{
      const current=await sdkFixture.remote();
      return current.state.transactions.filter(t=>/^r54-sdk-/.test(t.id)).map(t=>[t.id,Math.round(t.amount*100)]).sort();
    });
    await expect.poll(()=>balances(other),{timeout:30000}).toEqual([['r54-sdk-a',1723],['r54-sdk-b',2834],['r54-sdk-c',3945]]);
    await page.waitForFunction(()=>!CloudAdapter.writeInFlight&&!CloudAdapter.pendingState);
    const replay=await page.evaluate(async()=>{
      const before=await sdkFixture.remote();
      await CloudAdapter.saveNow(structuredClone(state));
      const after=await sdkFixture.remote();
      return {same:before.commitId===after.commitId,version:after.syncVersion,outbox:!!await DataAdapter.store().pendingCloud()};
    });
    expect(replay.same).toBe(true);
    expect(replay.outbox).toBe(false);
    await page.evaluate(()=>sdkFixture.firestore.disableNetwork(sdkFixture.db));
    expect(await page.evaluate(()=>sdkFixture.save('r54-sdk-a',41.11))).toBe(true);
    await page.waitForFunction(()=>CloudAdapter.writeInFlight);
    expect(await other.evaluate(()=>sdkFixture.save('r54-sdk-a',42.22))).toBe(true);
    await expect.poll(()=>balances(other),{timeout:20000}).toEqual([['r54-sdk-a',4222],['r54-sdk-b',2834],['r54-sdk-c',3945]]);
    await page.evaluate(()=>sdkFixture.firestore.enableNetwork(sdkFixture.db));
    await expect.poll(()=>balances(other),{timeout:30000}).toEqual([['r54-sdk-a',4111],['r54-sdk-b',2834],['r54-sdk-c',3945]]);
    await page.waitForFunction(()=>!CloudAdapter.writeInFlight&&!CloudAdapter.pendingState);
    const stale=await page.evaluate(initial=>CloudAdapter.acceptRemote(
      {state:initial,syncVersion:1,commitId:'r54-initial'},initial,null
    ),initial);
    expect(stale).toBe(false);
    expect(await balances(other)).toEqual([['r54-sdk-a',4111],['r54-sdk-b',2834],['r54-sdk-c',3945]]);

  }finally{await second.close();}
});

test('werkelijke Firebase SDK laat bij sluiten een duurzame lokale pending wijziging achter',async({page})=>{
  const f=await fixture();
  await boot(page);
  const initial=await page.evaluate(()=>structuredClone(state));
  await admin.commit([{path:'households/'+f.householdId+'/budgetState/current',data:{state:initial,syncVersion:1,commitId:'r54-restart'}}]);
  await connect(page,f);
  const saved=await page.evaluate(async()=>{
    await sdkFixture.firestore.disableNetwork(sdkFixture.db);
    return sdkFixture.save('r54-restart-local',12.34);
  });
  expect(saved).toBe(true);
  await page.waitForFunction(()=>CloudAdapter.writeInFlight);
  const context=page.context();
  await page.close();
  const next=await context.newPage();
  await next.goto('/');
  await next.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  expect(await next.evaluate(async()=>({
    count:state.transactions.filter(t=>t.id==='r54-restart-local').length,
    pending:!!await DataAdapter.store().pendingCloud()
  }))).toEqual({count:1,pending:true});
});
