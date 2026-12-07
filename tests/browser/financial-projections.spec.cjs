const { test, expect } = require('@playwright/test');

test('a projection and a proven empty workset reopen with no canonical hydrate', async ({page}) => {
  await page.goto('/src/storage/financial-projections.mjs');
  const result = await page.evaluate(async () => {
    const {createHouseholdStore,openHouseholdDatabase} = await import('/src/storage/household-store.mjs');
    const scope = 'synthetic-projection';
    const store = createHouseholdStore(scope);
    const state = {
      meta: {schemaVersion: 11, revision: 1},
      transactions: [
        {id: 'december', date: '2026-12-03', amount: -20, accountProfileId:'synthetic-account'},
        {id: 'november', date: '2026-11-15', amount: -50, accountProfileId:'synthetic-account'},
        {id: 'other', date: '2026-12-03', amount: -75, accountProfileId:'other-account'}
      ]
    };
    await store.commit(state, {operationId: 'original', queueCloud: false});
    const basis = await store.projections.getBasis();
    const key = {scope, accountProfileId: 'synthetic-account', month: '2026-12', kind: 'actuals', variant: 'test'};
    const january = {...key, month: '2027-01'};
    const make = async key => store.projections.saveProjection({
      key, result: {outgoingCents: key.month === '2026-12' ? 2000 : 0},
      filters: [{collection: 'transactions', months: [key.month], accountProfileId:key.accountProfileId, workset: true}]
    }, basis);
    const saved = await make(key);
    const savedEmpty = await make(january);
    const cold = createHouseholdStore(scope);
    const coldResult = await cold.projections.readProjection(key);
    const december = await cold.projections.readWorkset(key);
    const empty = await cold.projections.readWorkset(january);
    const absent = await cold.projections.readWorkset({...key, month:'2027-02'});
    const canonicalInventoryUnloaded = cold.head === null;
    await store.commit({...state, meta: {...state.meta, revision: 2},
      transactions: state.transactions.slice(1)}, {operationId: 'remove', queueCloud: false});
    const after = await cold.projections.readProjection(key);
    const untouched = await cold.projections.readWorkset(january);
    const lateSave = await make(key);
    const db=await openHouseholdDatabase(scope);
    await new Promise((resolve,reject)=>{
      const tx=db.rawDatabase.transaction('periodCache','readwrite');
      tx.oncomplete=resolve;
      tx.onerror=tx.onabort=()=>reject(tx.error);
      tx.objectStore('periodCache').delete('financial-projection:revision:2');
    });
    const unknown=await cold.projections.readWorkset(january);
    const current=await store.projections.getBasis();
    await store.projections.saveProjection({key, result:{outgoingCents:0},
      filters:[{collection:'transactions',months:[key.month],workset:true}]},current);
    await new Promise((resolve,reject)=>{
      const tx=db.rawDatabase.transaction('periodCache','readwrite');
      tx.oncomplete=resolve;
      tx.onerror=tx.onabort=()=>reject(tx.error);
      const cache=tx.objectStore('periodCache');
      const id='financial-projection:'+JSON.stringify([scope,key.accountProfileId,key.month,key.kind,key.variant]);
      const request=cache.get(id);
      request.onsuccess=()=>cache.put({...request.result,sha256:'invalid'});
    });
    const corrupted=await cold.projections.readProjection(key);
    return {saved, savedEmpty, coldResult, ids: december.records?.map(row => row.recordId), empty,
      absent, canonicalInventoryUnloaded, after, untouched, lateSave, unknown, corrupted};
  });
  expect(result.saved).toBe('stored');
  expect(result.savedEmpty).toBe('stored');
  expect(result.coldResult).toMatchObject({status: 'verified', result: {outgoingCents: 2000}});
  expect(result.ids).toEqual(['december']);
  expect(result.empty).toMatchObject({status: 'verified', result: {outgoingCents: 0}, records: []});
  expect(result.absent.status).toBe('missing');
  expect(result.canonicalInventoryUnloaded).toBe(true);
  expect(result.after.status).toBe('stale');
  expect(result.untouched).toMatchObject({status: 'verified', records: []});
  expect(result.lateSave).toBe('retry');
  expect(result.unknown.status).toBe('stale');
  expect(result.corrupted.status).toBe('corrupt');
});
test('the dashboard opens from its verified durable results and loads the book on demand', async ({page}) => {
  const visual = require('../fixtures/v50-visual-state.json');
  const seed = structuredClone(visual);
  seed.meta.selectedMonth = '2026-10';
  seed.accountProfiles = [{id:'projection-account',name:'Synthetische betaalrekening',
    accountOwner:'gezamenlijk',accountType:'payment',identifier:'NL91ABNA0417164300',status:'active',
    liquidity:{primaryForOwner:true,bufferCents:25000}}];
  seed.balanceCheckpoints = [{version:1,id:'opening-projection',operationId:'opening-projection',
    householdId:'legacy',accountProfileId:'projection-account',amountCents:115750,currency:'EUR',
    asOfDate:'2026-10-12',boundary:'end-of-bank-day',source:'manual-observation',
    createdAt:'2026-10-12T20:00:00Z',actor:'synthetic',note:'',revision:1,supersedesId:null}];
  await page.route('https://www.gstatic.com/**',route=>route.abort());
  await page.route('https://firestore.googleapis.com/**',route=>route.abort());
  await page.clock.setFixedTime(new Date('2026-10-14T12:00:00Z'));
  await page.addInitScript(seed=>{
    if(!localStorage.getItem('finize-budget-planner-v1'))
      localStorage.setItem('finize-budget-planner-v1',JSON.stringify(seed));
  },seed);
  await page.goto('/');
  const key = JSON.stringify(['gezamenlijk','2026-10-14','month','']);
  const awaitProjection=month=>expect.poll(()=>page.evaluate(async ({month,key})=>
    (await DataAdapter.store().projections.readPrimaryDashboard(month,key)).status,{month,key}),
    {timeout:20_000}).toBe('verified');
  const selectMonth=async month=>{
    await page.locator('#monthPickerButton').click();
    await page.locator('[data-month-value="'+month+'"]').click();
    await expect(page.locator('#monthPickerButton')).toContainText(month==='2026-09'?'september':'oktober');
  };
  await awaitProjection('2026-10');
  await selectMonth('2026-09');
  await awaitProjection('2026-09');
  await selectMonth('2026-10');
  await awaitProjection('2026-10');
  const balance=page.locator('.p3-savings-balance button strong');
  await page.evaluate(async () => {
    const store=DataAdapter.store(), pending=await store.pendingCloud();
    if(pending)await store.acknowledgeCloud(pending.sha256);
  });
  const financialView=()=>page.locator(
    '.p3-savings-main, .p3-savings-balance button strong, [data-p3-chart-stats], [data-p3-payments], [data-p3-summary]'
  ).allTextContents();
  const previousResults=await financialView();
  const previous = await balance.textContent();
  expect(previous).not.toBe('');
  const overview=page.locator('[data-account-open="projection-account"]');
  await page.evaluate(()=>openBankAccountDetails());
  await expect(overview).toBeVisible();
  const previousOverview=await overview.textContent();
  await expect.poll(()=>page.evaluate(async()=>{
    const store=DataAdapter.store();
    return (await store.projections.readProjection({
      scope:store.scope,accountProfileId:'',month:'2026-10',kind:'account-overview',
      variant:JSON.stringify(['2026-10-14',null])
    })).status;
  })).toBe('verified');
  await page.locator('#tabs [data-tab="dashboard"]').click();
  await page.reload();
  await expect(balance).toHaveText(previous);
  expect(await financialView()).toEqual(previousResults);
  expect(await page.evaluate(()=>({head:DataAdapter.store().head,bookLoaded:!!window.state})))
    .toEqual({head:null,bookLoaded:false});
  await page.waitForTimeout(300);
  expect(await page.evaluate(()=>DataAdapter.store().head)).toBeNull();
  await page.evaluate(()=>openBankAccountDetails());
  await expect(overview).toHaveText(previousOverview);
  expect(await page.evaluate(()=>DataAdapter.store().head)).toBeNull();
  await page.locator('#tabs [data-tab="dashboard"]').click();
  await selectMonth('2026-09');
  await expect(page.locator('.p3-savings-balance button strong')).toBeVisible();
  expect(await page.evaluate(()=>DataAdapter.store().head)).toBeNull();
  await selectMonth('2026-10');
  await expect(balance).toHaveText(previous);
  await page.locator('.p3-savings-balance [data-p3-action="balance"]').click();
  await expect(page.locator('.bank-account-details')).toBeVisible();
  await expect(page.locator('[data-balance-value]')).toHaveText(previous);
  expect(await page.evaluate(()=>DataAdapter.store().head)).toBeNull();
  await page.locator('[data-balance-add]').click();
  await page.locator('[data-balance-amount]').fill('1200.01');
  await page.locator('[data-balance-check]').click();
  await expect(page.locator('[data-balance-confirm]')).toBeVisible();
  await expect(page.locator('[data-balance-amount]')).toHaveValue('1200.01');
  expect(await page.evaluate(()=>DataAdapter.store().head?.verified)).toBe(true);
});
