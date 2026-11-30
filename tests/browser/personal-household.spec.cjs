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
  await page.evaluate(()=>document.querySelector('#tabs [data-tab=dion]').click());
  const income=page.locator('#tab-dion [data-open-income-overview=dion]:visible').first();
  if(await income.count()){
    await income.click();
    await page.locator('[data-edit-overview-income]').click();
  }else{
    await page.locator('#tab-dion [data-income-edit=dion]:visible').first().click();
  }
  await page.getByLabel('Standaardsalaris vanaf deze maand').fill('1000');
  await page.locator('#btnSaveIncomeEdit').click();
  await expect(page.locator('#incomeEditInput')).toBeHidden();
  await page.evaluate(()=>document.querySelector('#tabs [data-tab=settings]').click());
  await page.getByRole('button',{name:'Huishouden aanmaken'}).click();
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered && state.meta.book==='household');
  expect(await page.evaluate(()=>window.FinizeTransactions.forecast(state.meta.selectedMonth).owners.dion.salary)).toBe(0);
  await page.evaluate(()=>document.querySelector('#tabs [data-tab=settings]').click());
  await page.locator('[data-house-method]').selectOption('percent');
  await page.locator('[data-second]').fill('35');
  await expect(page.locator('[data-first]')).toHaveValue('65');
  await page.getByRole('button',{name:'Verdeling opslaan'}).click();
  await expect(page.locator('[data-house-status]')).toContainText('opgeslagen');
  await page.evaluate(()=>document.querySelector('#tabs [data-tab=dion]').click());
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered && state.meta.book==='personal');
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
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered && state.meta.book==='household');
  await expect(page.locator('#tabs [data-tab=gezamenlijk]')).toBeVisible();
  expect(new URL(page.url()).hash).toBe('');
  await page.locator('#tabs [data-tab=dara]').click();
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered && state.meta.book==='personal');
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


test('Oude importwachtrij blokkeert de overstap zonder lokaal bewijs te wijzigen',async({page})=>{
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  await page.goto('/terms.html');
  const scope='migration-old-local';
  const readQueue=()=>page.evaluate(async scope=>{
    const {openHouseholdDatabase}=await import('/src/storage/household-store.mjs');
    const db=await openHouseholdDatabase(scope);
    return new Promise((resolve,reject)=>{
      const get=db.transaction('syncQueue','readonly').objectStore('syncQueue').get('kept');
      get.onsuccess=()=>resolve(get.result);get.onerror=()=>reject(get.error);
    });
  },scope);
  await page.evaluate(async scope=>{
    const {openHouseholdDatabase}=await import('/src/storage/household-store.mjs');
    const db=await openHouseholdDatabase(scope);
    await new Promise((resolve,reject)=>{
      const tx=db.transaction('syncQueue','readwrite');
      tx.objectStore('syncQueue').put({id:'kept',importId:'pending-import',version:3});
      tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
    });
  },scope);
  const before=await readQueue();
  await page.addInitScript(householdId=>{
    const user={uid:'historical-account',email:'synthetic@example.invalid',emailVerified:true};
    window.__FINIZE_AUTH_ENABLED__=true;
    window.__FINIZE_AUTH_TEST_DRIVER__={
      initialize:cb=>cb(user),loadAssignment:()=>({kind:'account',householdId,role:'dion',displayName:'Test',book:'personal',bankAccess:true}),
      getProfile:()=>({displayName:'Test'}),getHouseholdMembers:()=>[]
    };
  },scope);
  await page.goto('/');
  await expect(page.locator('#finizeStorageError')).toContainText('lokale wijzigingen');
  expect(await readQueue()).toEqual(before);
});
