const { test, expect }=require('@playwright/test');

for(const width of [390,1280])test('Eigen administratie blijft behouden bij huishoudkoppeling op '+width,async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  await page.addInitScript(()=>{
    const user={uid:'synthetic-alex',email:'alex@example.invalid',emailVerified:true};
    const members=()=>localStorage.testJoined?[{uid:user.uid,role:'dion',displayName:'Alex',fromMonth:'2026-01'}]:[];
    window.__FINIZE_AUTH_ENABLED__=true;
    window.__FINIZE_AUTH_TEST_DRIVER__={
      initialize:callback=>callback(user),
      loadAssignment:()=>({kind:'account',displayName:'Alex',role:'dion',householdId:localStorage.testJoined?'synthetic-house':null,
        book:JSON.parse(sessionStorage.getItem('finize-view:'+user.uid)||'{}').book || 'personal'}),
      getHouseholdMembers:members,getProfile:()=>({displayName:'Alex'}),invitations:async()=>[],
      household:async action=>{if(action==='create')localStorage.testJoined='yes';return {};},
    };
  });
  await page.goto('/');
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered || window.__finizeInitError);
  expect(await page.evaluate(()=>window.__finizeInitError?.message)).toBeUndefined();
  expect(await page.evaluate(()=>state.meta.book)).toBe('personal');
  expect(await page.evaluate(()=>[state.transactions.length,state.spaardoelen.dion.length,state.personen.dion.salaris])).toEqual([0,0,0]);
  await expect(page.locator('#tabs [data-tab="gezamenlijk"]')).toBeHidden();
  await expect(page.locator('.p3-allowance')).toHaveCount(0);
  if(width>=768)await page.evaluate(()=>document.querySelector('#tabs [data-tab=dion]').click());
  const income=width<768?page.locator('[data-p3-action=income]'):
    page.locator('#tab-dion [data-open-income-overview=dion]:visible').first();
  if(width<768||await income.count()){
    await income.click();
    await page.locator('[data-edit-overview-income]').click();
  }else{
    await page.locator('#tab-dion [data-income-edit=dion]:visible').first().click();
  }
  await page.getByLabel('Standaardsalaris vanaf deze maand').fill('1000');
  await page.locator('#btnSaveIncomeEdit').click();
  await expect(page.locator('#incomeEditInput')).toBeHidden();
  await page.evaluate(()=>document.querySelector('#tabs [data-tab=settings]').click());
  if(width<768)await page.locator('[data-profile-open=household]').click();
  await page.getByRole('button',{name:'Huishouden aanmaken'}).click();
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered && window.state?.meta.book==='household');
  expect(await page.evaluate(()=>window.FinizeTransactions.forecast(state.meta.selectedMonth).owners.dion.salary)).toBe(0);
  await page.evaluate(()=>document.querySelector('#tabs [data-tab=settings]').click());
  if(width<768)await page.locator('[data-profile-open=household]').click();
  const mode=page.locator('[data-house-amount-mode]');
  await expect(mode).toHaveValue('automatic');
  await expect(page.locator('[data-house-amount]')).toBeHidden();
  await mode.selectOption(width<768?'fixed':'maximum');
  await page.locator('[data-house-amount]').fill('1500.25');
  await page.locator('[data-house-method]').selectOption('percent');
  await page.locator('[data-second]').fill('35');
  await expect(page.locator('[data-first]')).toHaveValue('65');
  await page.getByRole('button',{name:'Verdeling opslaan'}).click();
  await expect(page.locator('[data-house-status]')).toContainText('opgeslagen');
  expect(await page.evaluate(()=>state.planning.verdeling.history.at(-1))).toMatchObject({
    amountMode:width<768?'fixed':'maximum',amountCents:150025,method:'percent',firstPercent:65
  });
  if(width<768)await page.locator('#bottomNav [data-tab=dashboard]').click();
  await page.locator('#monthPickerButton').click();
  await page.locator('[data-month-value$="-03"]').click();
  const selected=await page.locator('#monthPickerButton').getAttribute('aria-label');
  await page.evaluate(()=>document.querySelector('#tabs [data-tab=dion]').click());
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered && window.state?.meta.book==='personal' && document.querySelector('#tab-dion.active'));
  await expect(page.locator('#monthPickerButton')).toHaveAttribute('aria-label',selected);
  expect(await page.evaluate(()=>window.FinizeTransactions.forecast(state.meta.selectedMonth).owners.dion.salary)).toBe(1000);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
});

test('Een uitnodigingslink blijft beschikbaar tijdens registratie en verificatie',async({page})=>{
  const token='a'.repeat(43);
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  await page.addInitScript(()=>{
    const person={uid:'invitee',displayName:'Bo',email:'bo@example.invalid',emailVerified:true};
    const members=()=>localStorage.accepted?[{uid:'host',role:'dion',displayName:'Alex',fromMonth:'2026-01'},{...person,role:'dara',fromMonth:'2026-01'}]:[];
    window.__FINIZE_AUTH_ENABLED__=true;
    window.__FINIZE_AUTH_TEST_DRIVER__={
      initialize:cb=>cb(localStorage.verified?person:null),setPersistence:async()=>{},sendVerification:async()=>{},
      registerEmail:async()=>({user:{...person,emailVerified:false}}),
      reloadUser:async()=>{localStorage.verified='yes';return person;},
      loadAssignment:()=>({kind:'account',role:localStorage.accepted?'dara':'dion',displayName:'Bo',
        householdId:localStorage.accepted?'invited-house':null,book:JSON.parse(sessionStorage.getItem('finize-view:invitee')||'{}').book || 'personal'}),
      getHouseholdMembers:members,getProfile:()=>person,invitations:async()=>[],
      household:async(action,values)=>{if(action!=='accept' || values.token!=='a'.repeat(43))throw Error('Onjuiste uitnodiging');localStorage.accepted='yes';}
    };
  });
  await page.goto('/#uitnodiging='+token);
  await page.getByRole('button',{name:'Nieuw account aanmaken'}).click();
  await page.getByLabel('E-mailadres').fill('bo@example.invalid');
  await page.getByLabel('Wachtwoord').fill('synthetisch-wachtwoord');
  await page.getByRole('button',{name:'Account aanmaken',exact:true}).click();
  await page.getByRole('button',{name:'Ik heb mijn e-mail bevestigd'}).click();
  await expect(page.locator('[data-house-link]')).toHaveValue(new RegExp(token+'$'));
  expect(await page.evaluate(()=>state.meta.bookOwner)).toBe('invitee');
  await page.getByRole('button',{name:'Aansluiten bij huishouden'}).click();
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered && window.state?.meta.book==='household');
  await expect(page.locator('#tabs [data-tab=gezamenlijk]')).toBeVisible();
  expect(new URL(page.url()).hash).toBe('');
  await page.locator('#tabs [data-tab=dara]').click();
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered && window.state?.meta.book==='personal');
  expect(await page.evaluate(()=>state.meta.bookOwner)).toBe('invitee');
  await expect(page.locator('#tabs [data-tab=dion]')).toContainText('Bo');
});

test('Twee accounts op hetzelfde apparaat houden hun eigen lokale administratie',async({page})=>{
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  await page.addInitScript(()=>{
    const name=sessionStorage.testAccount || 'Alex';
    const user={uid:name,email:name+'@example.invalid',emailVerified:true};
    window.__FINIZE_AUTH_ENABLED__=true;
    window.__FINIZE_AUTH_TEST_DRIVER__={initialize:cb=>cb(user),loadAssignment:()=>({kind:'account',displayName:name,book:'personal'}),
      getProfile:()=>({displayName:name}),getHouseholdMembers:()=>[],invitations:async()=>[]};
  });
  await page.goto('/');
  const open=name=>page.waitForFunction(n=>window.__finizeBootstrap?.rendered && state.meta.bookOwner===n,name);
  await open('Alex');
  await page.evaluate(()=>commitChange(s=>{s.monthlyIncomeOverrides[s.meta.selectedMonth]={dion:1234};}));
  await page.evaluate(()=>sessionStorage.testAccount='Bo');await page.reload();await open('Bo');
  expect(await page.evaluate(()=>window.FinizeTransactions.forecast(state.meta.selectedMonth).owners.dion.salary)).toBe(0);
  await page.evaluate(()=>sessionStorage.testAccount='Alex');await page.reload();await open('Alex');
  expect(await page.evaluate(()=>window.FinizeTransactions.forecast(state.meta.selectedMonth).owners.dion.salary)).toBe(1234);
});


for(const unique of [false,true])test('Gemigreerd bestaand account opent met '+(unique?'een unieke lokale wijziging':'een bevestigde oude wachtrij'),async({page})=>{
  const errors=[];
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());});
  const householdId='migration-old-local';
  const uid='historical-account';
  const path='householdBooks/'+householdId+'/budgetState/current';
  await page.setViewportSize({width:390,height:900});
  await page.clock.setFixedTime(new Date('2026-10-14T12:00:00Z'));
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  await page.goto('/?finize-auth=off');
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);

  const seed=require('../fixtures/v50-visual-state.json');
  const source=await page.evaluate(seed=>{
    const legacy=migrateBudgetState(seed);
    legacy.meta.revision=5810;
    legacy.meta.selectedMonth='2026-10';
    legacy.accountProfiles=[{id:'p3-joint',name:'Samen betalen',identifier:'NL91ABNA0417164300',accountOwner:'gezamenlijk',accountType:'payment',
      status:'active',liquidity:{version:1,primaryForOwner:true,bufferCents:20000,salaryDays:{dion:25,dara:27}}}];
    legacy.spaardoelen.gezamenlijk=[{id:'favorite-joint',naam:'Samen op reis',doelbedrag:150,algespaard:25,eigenaar:'gezamenlijk',subdoelen:[],favoriet:true}];
    return legacy;
  },seed);
  const {encodeCloudState,cloudStateManifest}=require('../../src/storage/cloud-chunks.mjs');
  const {splitHouseholdBooks}=require('../../scripts/split-household-books.mjs');
  const {gezamenlijk:joint}=splitHouseholdBooks(source,{householdId,uids:{dion:uid,dara:'other-account'},throughMonth:'2026-10'}).books;
  joint.balanceCheckpoints=[{id:'opening',version:1,operationId:'opening',householdId:'household:'+householdId,accountProfileId:'p3-joint',
    asOfDate:'2026-10-14',amountCents:310000,currency:'EUR',boundary:'end-of-bank-day',source:'manual-observation',
    revision:1,createdAt:'2026-10-14T12:00:00Z',note:'',actor:null}];
  const {descriptor,chunks}=await encodeCloudState(joint,'migrated-test');
  const complete={...descriptor,complete:true};
  const generation=path+'/generations/migrated-test';
  const documents={
    [path]:cloudStateManifest(complete,{syncVersion:1569,commitId:'migrated-test',updatedAt:'2026-10-14T12:00:00Z',updatedBy:'migration'}),
    [generation]:complete,
    ...Object.fromEntries(chunks.map(chunk=>[generation+'/chunks/'+chunk.sequence,chunk]))
  };
  const legacyQueue=async write=>page.evaluate(async ({householdId,write,unique})=>{
    const {openHouseholdDatabase}=await import('/src/storage/household-store.mjs');
    const db=await openHouseholdDatabase(householdId);
    if(write)await new Promise((resolve,reject)=>{
        const tx=db.transaction(['syncQueue','financialOutbox'],'readwrite');
        tx.objectStore('syncQueue').put({id:'kept',importId:'previous-import',version:3,operationId:'synced-import'});
        if(unique)tx.objectStore('financialOutbox').put({id:'local-edit',status:'pending',removed:[],changes:[
          {record:{collection:'transactions',value:{id:'own',description:'Eigen lokale boeking',amount:42,accountContext:'dion'}}},
          {record:{collection:'transactions',value:{id:'other',description:'Privéboek van de partner',amount:16,accountContext:'dara'}}}
        ]});
        tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
      });
    const tx=db.transaction(['syncQueue','financialOutbox'],'readonly');
    return Promise.all(['syncQueue','financialOutbox'].map(name=>new Promise((resolve,reject)=>{
        const req=tx.objectStore(name).getAll();req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    })));
  },{householdId,write,unique});
  await legacyQueue(true);
  const before=await legacyQueue(false);
  await page.route('https://www.gstatic.com/**/firebase-app.js',route=>route.fulfill({
    contentType:'application/javascript',body:'const app={options:{projectId:"demo-finize-personal-household"}};export const getApps=()=>[app];export const initializeApp=()=>app;'
  }));
  await page.route('https://www.gstatic.com/**/firebase-firestore.js',route=>route.fulfill({
    contentType:'application/javascript',body:`
      const docs=${JSON.stringify(documents)};
      const snapshot=ref=>({exists:()=>Object.hasOwn(docs,ref.path),data:()=>docs[ref.path],metadata:{fromCache:false}});
      export const getFirestore=()=>({});
      export const doc=(_,...parts)=>({path:parts.join('/')});
      export const getDocFromServer=async ref=>snapshot(ref);
      export const getDoc=getDocFromServer;
      export const onSnapshot=(ref,options,next)=>{const listener=typeof options==="function"?options:next;queueMicrotask(()=>listener(snapshot(ref)));return ()=>{};};
      export const setDoc=()=>{window.unexpectedCloudWrite=true;throw new Error('Onverwachte cloudschrijfactie');};
    `
  }));
  await page.addInitScript(({uid,householdId})=>{
    const user={uid,email:'synthetic@example.invalid',emailVerified:true};
    window.__FINIZE_AUTH_ENABLED__=true;
    window.__FINIZE_AUTH_TEST_DRIVER__={
      initialize:cb=>cb(user),loadAssignment:()=>({kind:'account',householdId,role:'dion',displayName:'Test',book:'household',bankAccess:true}),
      getProfile:()=>({displayName:'Test'}),getHouseholdMembers:()=>[],
      household:async(action,{imports})=>{
        if(action!=='legacyLocalProof')throw new Error('Onverwachte huishoudactie');
        window.proofRequested=true;
        return {matchedImports:imports.flatMap((row,index)=>row.id==='previous-import'&&row.operationId==='synced-import'&&row.version===3?[index]:[])};
      }
    };
  },{uid,householdId});
  await page.goto('/?cloud-test=1');
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered || window.__finizeInitError);
  expect(await page.evaluate(()=>window.__finizeInitError?.message),errors.join('\n')).toBeUndefined();
  expect(await page.evaluate(()=>[state.meta.book,state.meta.revision,state.accountProfiles[0].id])).toEqual(['household',5810,'p3-joint']);
  await expect(page.locator('.v4-bottom-nav [data-tab="dara"]')).toBeHidden();
  await expect(page.locator('.p3-savings-balance')).toContainText('3.100,00');
  await expect(page.locator('[data-p3-chart] svg')).toBeVisible();
  await expect(page.locator('[data-p3-payments]')).not.toBeEmpty();
  await expect(page.locator('.p3-goals')).toContainText('Samen op reis');
  await expect(page.locator('#saveStatus')).toContainText('Cloud opgeslagen');
  await page.waitForFunction(()=>window.proofRequested);
  const review=page.locator('#finizeLegacyReview');
  if(unique){
    await review.getByText('Oude lokale wijzigingen bekijken').click();
    await expect(review).toContainText('Eigen lokale boeking');
    await expect(review).not.toContainText('Privéboek van de partner');
    await expect(review).not.toContainText('Importwachtrij');
    await review.getByRole('button',{name:'Cloudstand behouden'}).click();
    await page.reload();
    await page.waitForFunction(()=>window.proofRequested);
  }
  await expect(review).toHaveCount(0);
  expect(await legacyQueue(false)).toEqual(before);
  expect(await page.evaluate(()=>window.unexpectedCloudWrite)).toBeUndefined();
});

async function switchFixture(page,context){
  await page.setViewportSize({width:390,height:844});
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  await page.addInitScript(()=>{
    const user={uid:'switch-user',email:'switch@example.invalid',emailVerified:true};
    window.__FINIZE_AUTH_ENABLED__=true;
    window.__FINIZE_AUTH_TEST_DRIVER__={
      initialize:callback=>callback(user),
      loadAssignment:()=>({kind:'account',displayName:'Alex',role:'dion',householdId:'switch-house',
        book:JSON.parse(sessionStorage.getItem('finize-view:'+user.uid)||'{}').book||'personal'}),
      getHouseholdMembers:()=>[{uid:user.uid,role:'dion',displayName:'Alex',fromMonth:'2026-01'}],
      getProfile:()=>({displayName:'Alex'}),invitations:async()=>[]
    };
  });
  await page.goto('/');
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await page.evaluate(async()=>{
    window.originalDocument=true;
    await commitChange(s=>{s.monthlyIncomeOverrides['2026-10']={dion:1234};});
  });
  await page.locator('#monthPickerButton').click();
  if(!await page.locator('[data-month-value="2026-10"]').count())await page.locator('[data-month-year="2026"]').click();
  await page.locator('[data-month-value="2026-10"]').click();
  await context.setOffline(true);
  const choice=name=>page.locator('.wrap.active [data-p3-context="'+name+'"]:visible').first();
  return choice;
}

test('Achtergrondverbinding en late cloudlezing blokkeren wisselen niet en blijven in de eigen rekening',async({page,context})=>{
  const choice=await switchFixture(page,context);
  await page.evaluate(async()=>{
    history.replaceState(null,'','/?cloud-test=1');
    CloudAdapter.isConfigured=()=>true;
    CloudAdapter.loadModules=()=>new Promise(resolve=>{window.finishModules=resolve;});
    window.connecting=CloudAdapter.connect();
    CloudAdapter.docRef={path:'synthetic/personal'};
    CloudAdapter.modules={firestore:{onSnapshot(ref,options,receive){
      window.receive=receive;
      return ()=>{window.detached=true;};
    }}};
    CloudAdapter.cloudStore=()=>({hydrate:()=>new Promise((resolve,reject)=>{window.failRead=reject;})});
    CloudAdapter.attachSnapshot();
    window.reading=window.receive({exists:()=>true,data:()=>({})});
  });
  await page.waitForFunction(()=>window.failRead&&window.finishModules);
  await choice('gezamenlijk').click();
  await page.waitForFunction(()=>window.state?.meta.bookOwner==='switch-house');
  await expect(page.locator('.wrap.active .p3-context[aria-busy]')).toHaveCount(0);
  expect(await page.evaluate(async()=>{
    const status=CloudAdapter.status;
    window.finishModules({});
    window.failRead(new Error('Late fout van persoonlijke rekening'));
    await window.reading;
    return [await window.connecting,window.detached,CloudAdapter.status===status,
      CloudAdapter.docRef,CloudAdapter.receivingSnapshots,state.monthlyIncomeOverrides['2026-10']?.dion];
  })).toEqual([false,true,true,null,0,undefined]);
  await expect(page.locator('#financialViewStatus')).toHaveCount(0);
});

test('Tijdens niet los te koppelen opslag blijven gegevens afgeschermd en volgt de laatste keuze automatisch',async({page,context})=>{
  const choice=await switchFixture(page,context);
  await page.evaluate(()=>{
    CloudAdapter.writeInFlight=true;
    document.querySelector('.wrap.active').insertAdjacentHTML('beforeend','<span>Privé-testbedrag 1234</span>');
  });
  await choice('gezamenlijk').click();
  await expect(choice('gezamenlijk')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.wrap.active > .view-loading')).toBeVisible();
  await expect(page.getByText('Privé-testbedrag 1234')).toHaveCount(0);
  await page.waitForTimeout(3300);
  expect(await page.evaluate(()=>[state.meta.bookOwner,CloudAdapter.writeInFlight])).toEqual(['switch-user',true]);
  await expect(page.locator('#financialViewStatus')).toHaveCount(0);
  await page.evaluate(()=>{CloudAdapter.writeInFlight=false;});
  await page.waitForFunction(()=>window.state?.meta.bookOwner==='switch-house');
  await expect(page.locator('.wrap.active .p3-context[aria-busy]')).toHaveCount(0);
  await page.evaluate(()=>{CloudAdapter.applyingRemote=true;});
  await choice('persoonlijk').click();
  await choice('gezamenlijk').click();
  await expect(page.locator('.wrap.active > .view-loading')).toHaveCount(0);
  expect(await page.evaluate(()=>state.meta.bookOwner)).toBe('switch-house');
  await page.evaluate(()=>{CloudAdapter.applyingRemote=false;CloudAdapter.conflict=true;});
  await choice('persoonlijk').click();
  await expect(page.locator('#financialViewStatus')).toContainText('conflict');
  expect(await page.evaluate(()=>state.meta.bookOwner)).toBe('switch-house');
});

test('Mobiele rekeningwissel behoudt document, maand en tab en scheidt lokale gegevens',async({page,context})=>{
  const choice=await switchFixture(page,context);
  const check=async(personal,tab)=>{
    await expect(page.locator('.wrap.active .p3-context[aria-busy=true]')).toHaveCount(0);
    await expect(choice(personal?'persoonlijk':'gezamenlijk')).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('#bottomNav .active')).toHaveAttribute('data-tab',tab);
    expect(await page.evaluate(()=>[window.originalDocument,state.meta.bookOwner,FinizeAuth.assignment.book,
      state.monthlyIncomeOverrides['2026-10']?.dion,getSelectedMonth(),CloudAdapter.importScope(),FinizeUpdate4.importStore.scope])).toEqual(
      [true,personal?'switch-user':'switch-house',personal?'personal':'household',personal?1234:undefined,'2026-10',
        personal?'account:switch-user':'household:switch-house',personal?'account:switch-user':'household:switch-house']);
  };
  for(const tab of ['dashboard','transactions','spaardoelen']){
    if(tab!=='dashboard')await page.locator('#bottomNav [data-tab="'+tab+'"]').click();
    await page.evaluate(()=>{
      document.querySelector('.wrap.active').insertAdjacentHTML('beforeend','<span>Privé-testbedrag 1234</span>');
    });
    await choice('gezamenlijk').click();
    await check(false,tab);
    if(tab==='transactions'){
      await expect.poll(()=>page.evaluate(async()=>{
        const store=DataAdapter.store(),today=new Date();
        const date=[today.getFullYear(),String(today.getMonth()+1).padStart(2,'0'),String(today.getDate()).padStart(2,'0')].join('-');
        const audience=JSON.stringify(['switch-user','dion',[['switch-user','dion','2026-01','Alex']]]);
        const variant=JSON.stringify(['gezamenlijk',date,audience]);
        return (await store.projections.readProjection({scope:store.scope,accountProfileId:'',month:'2026-10',kind:'account-month',variant})).status;
      })).toBe('verified');
    }
    await expect(page.getByText('Privé-testbedrag 1234')).toHaveCount(0);
    await choice('persoonlijk').click();
    await check(true,tab);
  }
  const delayRead=()=>page.evaluate(()=>{
    delete window.finishRead;
    const load=DataAdapter.load.bind(DataAdapter);
    DataAdapter.load=async()=>{
      DataAdapter.load=load;
      await new Promise(resolve=>{window.finishRead=resolve;});
      return load();
    };
  });
  const month=page.locator('#monthPickerButton');
  const before=await month.boundingBox();
  await delayRead();
  await choice('gezamenlijk').click();
  await page.waitForFunction(()=>window.finishRead);
  await page.evaluate(()=>window.dispatchEvent(new Event('finize:bank-sync-status')));
  await expect(page.locator('.wrap.active .account-bank .ui-skeleton')).toBeVisible();
  await expect(page.locator('.wrap.active .account-bank')).not.toContainText('Geen bankgegevens beschikbaar');
  expect(await month.boundingBox()).toEqual(before);
  const pill=page.locator('.wrap.active .account-indicator');
  await expect(pill).toBeVisible();
  expect(await pill.evaluate(el=>el.getAnimations().some(animation=>animation.effect.getTiming().duration===300))).toBe(true);
  await expect(page.locator('.wrap.active > .view-loading')).toBeVisible();
  expect(await page.evaluate(()=>window.state)).toBeUndefined();
  await page.evaluate(()=>{
    for(let i=1;i<20;i++){
      const target=i%2?'persoonlijk':'gezamenlijk';
      document.querySelector('.wrap.active [data-p3-context="'+target+'"]').click();
    }
    window.finishRead();
  });
  await expect(page.locator('.view-loading')).toHaveCount(0);
  await check(true,'spaardoelen');
  expect(await page.evaluate(()=>CloudAdapter.pendingState?.meta.bookOwner)).toBe('switch-user');
  await page.evaluate(()=>{
    const load=DataAdapter.load.bind(DataAdapter);
    DataAdapter.load=async()=>{
      DataAdapter.load=load;
      throw new Error('Gesimuleerde leesfout');
    };
  });
  await choice('gezamenlijk').click();
  await expect(page.locator('#financialViewStatus')).toContainText('Rekening niet geladen');
  await check(true,'spaardoelen');
  await page.evaluate(()=>{
    CloudAdapter.docRef={path:'synthetic/personal'};
    CloudAdapter.modules={firestore:{onSnapshot(ref,options,receive,fail){
      window.lateSnapshot=receive;
      window.lateError=fail;
      return ()=>{window.detached=true;};
    }}};
    CloudAdapter.attachSnapshot();
  });
  await choice('gezamenlijk').click();
  await check(false,'spaardoelen');
  expect(await page.evaluate(async()=>{
    const status=CloudAdapter.status;
    await window.lateSnapshot({exists:()=>false});
    window.lateError(new Error('Verlate verbindingsfout'));
    return [window.detached,CloudAdapter.initialSyncComplete,CloudAdapter.status===status];
  })).toEqual([true,false,true]);
  await check(false,'spaardoelen');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('#bottomNav [data-tab=transactions]').click();
  await choice('persoonlijk').click();
  await check(true,'transactions');
  await delayRead();
  await choice('gezamenlijk').click();
  await page.waitForFunction(()=>window.finishRead);
  await expect(page.locator('#tab-gezamenlijk.active .ledger-search')).toBeVisible();
  expect(await page.evaluate(()=>window.state)).toBeUndefined();
  expect(await pill.evaluate(el=>el.getAnimations().length)).toBe(0);
  await page.evaluate(()=>window.finishRead());
  await check(false,'transactions');
});

for(const fail of [false,true])test('Wissel tijdens vertraagd lokaal bewaren met '+(fail?'schrijffout':'bevestiging'),async({page,context})=>{
  const choice=await switchFixture(page,context);
  await page.evaluate(fail=>{
    const save=DataAdapter.save.bind(DataAdapter);
    DataAdapter.save=async(...args)=>{
      DataAdapter.save=save;
      await new Promise(resolve=>{window.finishSave=resolve;});
      if(fail)throw new Error('Gesimuleerde opslagfout');
      return save(...args);
    };
    window.saving=commitChange(s=>{s.monthlyIncomeOverrides['2026-10']={dion:4567};});
  },fail);
  await page.waitForFunction(()=>window.finishSave);
  await choice('gezamenlijk').click();
  await expect(page.locator('.wrap.active > .view-loading')).toBeVisible();
  expect(await page.evaluate(()=>[state.meta.bookOwner,state.monthlyIncomeOverrides['2026-10'].dion])).toEqual(['switch-user',1234]);
  expect(await page.evaluate(()=>{window.finishSave();return window.saving;})).toBe(!fail);
  if(fail){
    await expect(page.locator('#financialViewStatus')).toContainText('niet veilig');
    await expect(choice('persoonlijk')).toHaveAttribute('aria-pressed','true');
    expect(await page.evaluate(()=>state.monthlyIncomeOverrides['2026-10'].dion)).toBe(1234);
    return;
  }
  await page.waitForFunction(()=>window.state?.meta.bookOwner==='switch-house');
  await expect(page.locator('.wrap.active .p3-context[aria-busy]')).toHaveCount(0);
  expect(await page.evaluate(()=>state.monthlyIncomeOverrides['2026-10']?.dion)).toBeUndefined();
  await choice('persoonlijk').click();
  await page.waitForFunction(()=>window.state?.meta.bookOwner==='switch-user');
  await expect(page.locator('.wrap.active .p3-context[aria-busy]')).toHaveCount(0);
  expect(await page.evaluate(()=>[state.monthlyIncomeOverrides['2026-10'].dion,CloudAdapter.pendingState?.meta.bookOwner])).toEqual([4567,'switch-user']);
});

test('Transacties vanuit lokale maandweergave wisselt na cloudverbinding naar Persoonlijk',async({page,context})=>{
  const choice=await switchFixture(page,context);
  await page.locator('#bottomNav [data-tab=transactions]').click();
  await choice('gezamenlijk').click();
  await page.waitForFunction(()=>window.state?.meta.bookOwner==='switch-house');
  await expect(page.locator('#tab-gezamenlijk.active .ledger-search')).toBeVisible();
  await context.setOffline(false);
  await page.reload();
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await expect(page.locator('#tab-gezamenlijk.active .ledger-search')).toBeVisible();
  expect(await page.evaluate(()=>!!window.state)).toBe(false);
  await page.evaluate(()=>window.dispatchEvent(new Event('finize:cloud-connected')));
  expect(await page.evaluate(()=>FinizeImportSync.busy())).toBe(false);
  const immediate=await choice('persoonlijk').evaluate(button=>{
    const load=DataAdapter.load.bind(DataAdapter);
    DataAdapter.load=async()=>{
      DataAdapter.load=load;
      await new Promise(resolve=>{window.finishPersonalRead=resolve;});
      return load();
    };
    const root=button.closest('.wrap');
    const search=root.querySelector('.ledger-search');
    const list=root.querySelector('.ledger-list');
    button.click();
    return {
      selected:button.getAttribute('aria-pressed'),
      sliding:root.querySelector('.account-indicator').getAnimations().some(animation=>animation.effect.getTiming().duration===300),
      oldContent:search.isConnected||list.isConnected,
      skeleton:!!root.querySelector(':scope > .view-loading .ui-skeleton'),
      bank:!!root.querySelector('.account-bank .ui-skeleton')
    };
  });
  expect(immediate).toEqual({selected:'true',sliding:true,oldContent:false,skeleton:true,bank:true});
  await page.waitForFunction(()=>window.finishPersonalRead);
  await expect(page.locator('#tab-gezamenlijk .ledger-search')).toHaveCount(0);
  await page.evaluate(()=>window.finishPersonalRead());
  await expect(page.locator('#tab-dion.active .ledger-search')).toBeVisible();
  await expect(page.locator('.wrap.active .p3-context[aria-busy]')).toHaveCount(0);
  await expect(page.locator('#financialViewStatus')).toHaveCount(0);
  expect(await page.evaluate(()=>[state.meta.bookOwner,FinizeUpdate4.importStore.scope,getSelectedMonth(),state.monthlyIncomeOverrides['2026-10']?.dion])).toEqual(['switch-user','account:switch-user','2026-10',1234]);
});

test('Mobiele rekeningwissel laat veilige navigatie en zoeken toe vóór de volledige lezing',async({page,context})=>{
  const choice=await switchFixture(page,context);
  await page.locator('#bottomNav [data-tab=transactions]').click();
  await choice('gezamenlijk').click();
  await page.waitForFunction(()=>window.state?.meta.bookOwner==='switch-house');
  await choice('persoonlijk').click();
  await page.waitForFunction(()=>window.state?.meta.bookOwner==='switch-user');
  await page.locator('#bottomNav [data-tab=dashboard]').click();
  await page.evaluate(()=>{
    const load=DataAdapter.load.bind(DataAdapter);
    DataAdapter.load=async()=>{
      DataAdapter.load=load;
      await new Promise(resolve=>{window.finishRead=resolve;});
      return load();
    };
  });
  await choice('gezamenlijk').click();
  await page.waitForFunction(()=>window.finishRead);
  const nav=page.locator('#bottomNav');
  await nav.locator('[data-tab=spaardoelen]').click();
  await nav.locator('[data-tab=transactions]').click();
  const search=page.locator('#tab-gezamenlijk.active .ledger-search input');
  await expect(search).toBeVisible();
  expect(await page.evaluate(()=>!!window.state)).toBe(false);
  await search.click();
  await page.keyboard.type('Test');
  await expect(search).toHaveValue('Test');
  await page.locator('.wrap.active [data-ledger-add]').click();
  await expect(page.locator('.modal-backdrop.open')).toHaveCount(0);
  await search.focus();
  await search.evaluate(input=>input.setSelectionRange(2,2));
  await page.evaluate(()=>window.finishRead());
  await expect(page.locator('.wrap.active .p3-context[aria-busy]')).toHaveCount(0);
  await expect(search).toHaveValue('Test');
  await expect(search).toBeFocused();
  expect(await search.evaluate(input=>input.selectionStart)).toBe(2);
  await expect(nav.locator('.active')).toHaveAttribute('data-tab','transactions');
  expect(await page.evaluate(()=>[state.meta.bookOwner,getSelectedMonth()])).toEqual(['switch-house','2026-10']);
});

test('Zakgeld gebruikt alleen de geverifieerde actuele huishoudstand bij de rekeningwissel',async({page,context})=>{
  const choice=await switchFixture(page,context);
  await context.setOffline(false);
  await page.evaluate(async()=>{window.otherStore=(await import('/src/storage/household-store.mjs')).createHouseholdStore('household:switch-house');});
  await context.setOffline(true);
  await page.locator('#bottomNav [data-tab=transactions]').click();
  for(const changed of [null,'memory','storage']){
    await choice('gezamenlijk').click();
    await page.waitForFunction(()=>window.state?.meta.bookOwner==='switch-house');
    await page.evaluate(async changed=>{
      if(changed==='storage'){
        const other=window.otherStore;
        const latest=await other.load();
        latest.meta.revision++;
        await other.commit(latest,{queueCloud:false});
      }
      window.reads=0;
      window.__finizePerformance=name=>{if(name==='storage.fullHydrate')window.reads++;};
      if(changed==='memory')DataAdapter.verifiedBase.state.meta.revision++;
    },changed);
    await choice('persoonlijk').click();
    await page.waitForFunction(()=>window.state?.meta.bookOwner==='switch-user'&&!document.querySelector('.wrap.active .p3-context[aria-busy]'));
    expect(await page.evaluate(()=>window.reads)).toBe(changed?2:1);
    expect(await page.evaluate(()=>[state.monthlyIncomeOverrides['2026-10'].dion,FinizeUpdate4.importStore.scope])).toEqual([1234,'account:switch-user']);
  }
});

test('Een vertraagde maandweergave overschrijft een latere profielkeuze niet',async({page,context})=>{
  const choice=await switchFixture(page,context);
  await page.locator('#bottomNav [data-tab=transactions]').click();
  await choice('gezamenlijk').click();
  await page.waitForFunction(()=>window.state?.meta.bookOwner==='switch-house');
  await page.evaluate(()=>{
    const projections=DataAdapter.store().projections;
    const read=projections.readProjection.bind(projections);
    window.delayPreview=()=>{
      projections.readProjection=async(...args)=>{
        projections.readProjection=read;
        const result=await read(...args);
        window.previewStatus=result.status;
        await new Promise(resolve=>{window.completePreview=resolve;});
        return result;
      };
    };
  });
  await choice('persoonlijk').click();
  await page.waitForFunction(()=>window.state?.meta.bookOwner==='switch-user');
  await page.evaluate(()=>{
    window.delayPreview();
    const load=DataAdapter.load.bind(DataAdapter);
    DataAdapter.load=async()=>{
      DataAdapter.load=load;
      await new Promise(resolve=>{window.completeBook=resolve;});
      return load();
    };
  });
  await choice('gezamenlijk').click();
  await page.waitForFunction(()=>window.completePreview&&window.completeBook);
  expect(await page.evaluate(()=>window.previewStatus)).toBe('verified');
  await page.locator('#bottomNav [data-tab=settings]').click();
  await page.evaluate(()=>window.completePreview());
  await expect(page.locator('#bottomNav .active')).toHaveAttribute('data-tab','settings');
  await expect(page.locator('.wrap.active .ledger-list')).toHaveCount(0);
  await page.evaluate(()=>window.completeBook());
  await expect(page.locator('#tab-settings.active')).toBeVisible();
  expect(await page.evaluate(()=>state.meta.bookOwner)).toBe('switch-house');
});

test('Koude start na Transacties opent direct Dashboard voor dezelfde rekening en maand',async({page,context})=>{
  await switchFixture(page,context);
  await page.locator('#bottomNav [data-tab=transactions]').click();
  await expect(page.locator('.active .ledger-search input')).toBeVisible();
  await context.setOffline(false);
  await page.addInitScript(()=>{
    window.openedTabs=[];
    new MutationObserver(()=>{
      const tab=document.body?.dataset.activeTab;
      if(tab && window.openedTabs.at(-1)!==tab)window.openedTabs.push(tab);
    }).observe(document,{subtree:true,attributes:true,attributeFilter:['data-active-tab']});
  });
  await page.goto('/?launch=home');
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await expect(page.locator('#bottomNav .active')).toHaveAttribute('data-tab','dashboard');
  await expect(page.locator('.wrap.active [data-p3-context=persoonlijk]')).toHaveAttribute('aria-pressed','true');
  expect(await page.evaluate(()=>[window.openedTabs,getSelectedMonth(),scrollY,window.__finizeBootstrap.initialRenderCount])).toEqual([['dashboard'],'2026-10',0,1]);
});

test('Warme terugkeer bewaart de actieve rekening, maand en zoekopdracht zonder herstart',async({page,context})=>{
  await switchFixture(page,context);
  await page.locator('#bottomNav [data-tab=transactions]').click();
  const search=page.locator('.active .ledger-search input');
  await search.fill('Testbetaling');
  await page.evaluate(()=>{
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
    window.dispatchEvent(new Event('focus'));
  });
  await expect(search).toHaveValue('Testbetaling');
  await expect(page.locator('#bottomNav .active')).toHaveAttribute('data-tab','transactions');
  expect(await page.evaluate(()=>[window.originalDocument,getSelectedMonth(),FinizeAuth.assignment.book,window.__finizeBootstrap.initialRenderCount])).toEqual([true,'2026-10','personal',1]);
});

test('Een door Android vrijgegeven pagina start na herladen op Dashboard',async({page,context})=>{
  await switchFixture(page,context);
  await page.locator('#bottomNav [data-tab=spaardoelen]').click();
  await expect(page.locator('#tab-spaardoelen.active')).toBeVisible();
  await context.setOffline(false);
  await page.addInitScript(()=>Object.defineProperty(document,'wasDiscarded',{value:true}));
  await page.reload();
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await expect(page.locator('#bottomNav .active')).toHaveAttribute('data-tab','dashboard');
  expect(await page.evaluate(()=>[getSelectedMonth(),FinizeAuth.assignment.book])).toEqual(['2026-10','personal']);
});

for(const {household,fail,scheduled} of [
  {household:false,fail:false},{household:false,fail:true},
  {household:true,fail:false},{household:true,fail:true},
  {household:false,fail:false,scheduled:true}
])
test('Wissel tijdens cloudpublicatie vanuit '+(household?'Gezamenlijk':'Persoonlijk')+(scheduled?' vóór de verzendtimer':fail?' met netwerkfout':' met bevestiging'),async({page,context})=>{
  const choice=await switchFixture(page,context);
  const original=household?'switch-house':'switch-user';
  const other=household?'switch-user':'switch-house';
  const opened=async owner=>{
    await page.waitForFunction(id=>window.state?.meta.bookOwner===id,owner);
    await expect(page.locator('.wrap.active .p3-context[aria-busy]')).toHaveCount(0);
  };
  if(household){
    await choice('gezamenlijk').click();
    await opened(original);
  }
  await page.evaluate(async({fail,scheduled})=>{
    await commitChange(s=>{s.monthlyIncomeOverrides['2026-10']={dion:4567};});
    const cloud=CloudAdapter;
    window.sourceStore=DataAdapter.store();
    window.writes=[];
    const ref={path:'test/'+state.meta.bookOwner};
    const firestore={
      serverTimestamp:()=>0,
      runTransaction:async(db,run)=>run({
        get:async key=>({exists:()=>key!==ref,data:()=>({complete:true,totalSha256:'test'})}),
        set:key=>window.writes.push(key.path)
      })
    };
    Object.assign(cloud,{db:{},docRef:ref,modules:{firestore},cloudVersion:0,initialSyncComplete:true});
    cloud.cloudStore=()=>({
      generationRef:()=>({}),
      prepare:async(snapshot,id)=>{
        await new Promise(resolve=>{window.resumeUpload=resolve;});
        if(fail)throw new Error('Test netwerkfout');
        return {complete:true,generation:id,totalSha256:'test',stateMeta:snapshot.meta};
      }
    });
    if(scheduled){
      const flush=cloud.flushQueue.bind(cloud);
      cloud.flushQueue=()=>window.upload=flush();
      cloud.queueSave(state);
    }else window.upload=cloud.flushQueue();
  },{fail,scheduled});
  if(!scheduled)await page.waitForFunction(()=>window.resumeUpload);
  await choice(household?'persoonlijk':'gezamenlijk').click();
  await opened(other);
  expect(await page.evaluate(()=>typeof window.resumeUpload)).toBe("function");
  expect(await page.evaluate(()=>state.monthlyIncomeOverrides['2026-10']?.dion)).not.toBe(4567);
  await page.evaluate(()=>commitChange(s=>{s.monthlyIncomeOverrides['2026-10']={dion:7654};}));
  if(household){
    await choice('gezamenlijk').click();
    await opened(original);
    await page.evaluate(()=>commitChange(s=>{s.monthlyIncomeOverrides['2026-10']={dion:8888};}));
  }
  await page.evaluate(async()=>{window.resumeUpload();await window.upload;});
  expect(await page.evaluate(()=>window.writes)).toEqual(fail?[]:['test/'+original]);
  expect(await page.evaluate(async()=>!!await window.sourceStore.pendingCloud())).toBe(fail||household);
  expect(await page.evaluate(()=>[state.meta.bookOwner,state.monthlyIncomeOverrides['2026-10'].dion,CloudAdapter.conflict]))
    .toEqual(household?[original,8888,false]:[other,7654,false]);
});
