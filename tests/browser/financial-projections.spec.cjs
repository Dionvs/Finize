const { test, expect } = require('@playwright/test');

test('directed writes after an offline reopen preserve canonical bytes, receipts and layout order',async({page,context})=>{
  await page.goto('/src/storage/financial-projections.mjs');
  await page.evaluate(async()=>{
    const {createHouseholdStore}=await import('/src/storage/household-store.mjs');
    const store=createHouseholdStore('directed-expense');
    const transactions=Array.from({length:257},(_,index)=>({
      id:'tx-'+index,date:'2026-10-14',source:'manual',transactionType:'uitgave',amount:index+1
    }));
    const state={meta:{schemaVersion:11,revision:1},transactions,accountProfiles:[],monthlyBudgets:{}};
    await store.migrate(state,{sourceKey:'directed-expense'});
    await store.rememberWriteBasis(state,store.head.sha256);
  });
  await context.setOffline(true);
  const result=await page.evaluate(async()=>{
    const {createHouseholdStore}=await import('/src/storage/household-store.mjs');
    const {backupDigest}=await import('/src/storage/migration-backups.mjs');
    const writer=createHouseholdStore('directed-expense'),other=createHouseholdStore('directed-expense');
    let reusedBytes=0;
    window.__finizePerformance=name=>{if(name==='storage.manualWriteVerifiedMemory')reusedBytes++;};
    const basis=await writer.projections.getBasis(),applied=[];
    let expectedHash=basis.sha256;
    for(const [operationId,id,amount] of [['add','new',16.23],['edit','tx-7',19.03],['remove','tx-0',null]]){
      const result=await writer.commitTransactionFromBytes(id,(book,existing)=>({
        meta:{...book.meta,revision:book.meta.revision+1},
        value:amount===null?null:{...existing,id,date:'2026-10-14',source:'manual',transactionType:'uitgave',amount}
      }),{expectedHash,operationId,intentFingerprint:'intent-'+operationId});
      expectedHash=result.receipt.sha256;
      applied.push(result.receipt.id);
    }
    const stale=await other.commitTransactionFromBytes('tx-7',()=>{throw Error('Stale basis');},
      {expectedHash:basis.sha256,operationId:'stale'});
    const wasHydrated=writer.head!==null;
    const sameIntent=(await writer.readManualReceipt('add','intent-add')).id;
    let reused;
    try{await writer.readManualReceipt('add','different');}
    catch(error){reused=error.code;}
    const loaded=await other.load(),id='tx-8';
    await other.commitTransaction(loaded,{id,value:{...loaded.transactions.find(row=>row.id===id),amount:27.42},
      meta:{...loaded.meta,revision:loaded.meta.revision+1}},{expectedHash,operationId:'loaded-edit'});
    const durable=await other.readCloudSnapshot();
    return {wasHydrated,applied,stale,sameIntent,reused,reusedBytes,validHash:await backupDigest(JSON.stringify(durable.state))===durable.head.sha256,
      order:durable.state.transactions.map(row=>row.id),edited:durable.state.transactions.find(row=>row.id==='tx-7').amount,
      loadedEdit:durable.state.transactions.find(row=>row.id===id).amount,
      proof:durable.operations.map(row=>[row.operationId,row.receipt.sha256===row.sha256,Boolean(row.layout.transactions.ids.length)])};
  });
  expect(result).toEqual({wasHydrated:false,applied:['add','edit','remove'],stale:null,sameIntent:'add',
    reused:'storage-operation-reused',reusedBytes:3,validHash:true,
    order:[...Array.from({length:256},(_,index)=>'tx-'+(index+1)),'new'],edited:19.03,loadedEdit:27.42,
    proof:[['add',true,true],['edit',true,true],['remove',true,true],['loaded-edit',true,true]]});
});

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
  await page.locator('#tabs [data-tab="gezamenlijk"]').click();
  const joint=page.locator('#tab-gezamenlijk');
  const accountTotals=()=>joint.locator('.overview-kpi-row .metric-value').allTextContents();
  await expect(joint).toHaveClass(/active/);
  const previousAccountTotals=await accountTotals();
  await joint.getByRole('button',{name:'Alle transacties bekijken'}).click();
  await expect(page.getByRole('dialog',{name:'Alle transacties'})).toBeVisible();
  await page.getByRole('button',{name:'Sluiten',exact:true}).click();
  await expect.poll(()=>page.evaluate(async()=>{
    const store=DataAdapter.store();
    const [account,transactions]=await Promise.all([
      store.projections.readProjection({scope:store.scope,accountProfileId:'',month:'2026-10',kind:'account-month',
        variant:JSON.stringify(['gezamenlijk','2026-10-14',null])}),
      store.projections.readProjection({scope:store.scope,accountProfileId:'',month:'2026-10',kind:'transactions',
        variant:JSON.stringify(['gezamenlijk',0,null])})
    ]);
    return [account.status,transactions.status];
  })).toEqual(['verified','verified']);
  await page.locator('#tabs [data-tab="dashboard"]').click();
  const balance=page.locator('.p3-savings-balance button strong');
  await page.evaluate(async () => {
    const store=DataAdapter.store(), pending=await store.pendingCloud();
    if(pending)await store.acknowledgeCloud(pending.sha256);
  });
  const financialView=()=>page.locator(
    '.p3-savings-main, .p3-savings-balance button strong, [data-p3-chart-stats], [data-p3-payments], [data-p3-budgets], [data-p3-summary]'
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
  await page.locator('#tabs [data-tab="gezamenlijk"]').click();
  await expect(joint).toHaveClass(/active/);
  expect(await accountTotals()).toEqual(previousAccountTotals);
  await joint.getByRole('button',{name:'Alle transacties bekijken'}).click();
  await expect(page.getByRole('dialog',{name:'Alle transacties'})).toBeVisible();
  expect(await page.evaluate(()=>({head:DataAdapter.store().head,bookLoaded:!!window.state})))
    .toEqual({head:null,bookLoaded:false});
  await page.getByRole('button',{name:'Sluiten',exact:true}).click();
  await joint.locator('[data-open-joint-transaction]').click();
  await page.getByRole('button',{name:/Handmatig invoeren/}).click();
  await expect(page.getByRole('heading',{name:'Transactie toevoegen'})).toBeVisible();
  expect(await page.evaluate(()=>({head:DataAdapter.store().head,bookLoaded:!!window.state})))
    .toEqual({head:null,bookLoaded:false});
  await page.getByRole('button',{name:'Annuleren'}).click();
  await page.locator('#tabs [data-tab="spaardoelen"]').click();
  await expect(page.locator('#tab-spaardoelen')).toHaveClass(/active/);
  await expect(page.locator('#tab-spaardoelen')).toContainText('Totaal gespaard');
  const goal=seed.spaardoelen.gezamenlijk[0];
  await page.locator('[data-open-goal-editor="gezamenlijk:'+goal.id+'"]:visible').first().click();
  await expect(page.locator('#goalEditName')).toHaveValue(goal.naam);
  await expect(page.locator('#goalEditCalculation')).toContainText('Inleg deze maand');
  expect(await page.evaluate(()=>Boolean(window.state))).toBe(false);
  await page.locator('[data-close-goal-editor]').click();
  expect(await page.evaluate(()=>({head:DataAdapter.store().head,bookLoaded:!!window.state})))
    .toEqual({head:null,bookLoaded:false});
  await page.locator('#tabs [data-tab="dashboard"]').click();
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

test('a standalone expense recalculates the verified account view without loading the book',async({page,context})=>{
  const seed=structuredClone(require('../fixtures/v50-visual-state.json'));
  seed.meta.selectedMonth='2026-10';
  seed.accountProfiles=[{id:'projection-account',name:'Synthetische betaalrekening',
    accountOwner:'gezamenlijk',accountType:'payment',identifier:'NL91ABNA0417164300',status:'active',
    liquidity:{primaryForOwner:true,bufferCents:25000}}];
  await page.setViewportSize({width:1440,height:900});
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  await page.clock.setFixedTime(new Date('2026-10-14T12:00:00Z'));
  await page.addInitScript(seed=>{
    if(!localStorage.getItem('finize-budget-planner-v1'))
      localStorage.setItem('finize-budget-planner-v1',JSON.stringify(seed));
  },seed);
  await page.goto('/');
  const joint=page.locator('#tab-gezamenlijk');
  const tab=name=>page.locator('#tabs [data-tab="'+name+'"]').click();
  const prepared=()=>page.evaluate(async()=>{
    const store=DataAdapter.store(), key=JSON.stringify(['gezamenlijk','2026-10-14',null]);
    return (await store.projections.readProjection({
      scope:store.scope,accountProfileId:'',month:'2026-10',kind:'account-month',variant:key
    })).status;
  });
  const result=()=>joint.locator('.overview-kpi-row .metric-value, .u5-joint-budget-card .progress-list, .joint-transaction-card .card-total, .scroll-area tbody')
    .allTextContents();
  const money=(text)=>Number(text.trim().match(/-?[\d.]+,\d{2}/)?.[0].replaceAll('.','').replace(',','.'));
  await tab('gezamenlijk');
  await expect(joint).toHaveClass(/active/);
  const original=await result();
  await expect.poll(prepared).toBe('verified');
  await tab('dashboard');
  await expect.poll(()=>page.evaluate(async()=>{
    const key=JSON.stringify(['gezamenlijk','2026-10-14','month','']);
    return (await DataAdapter.store().projections.readPrimaryDashboard('2026-10',key)).status;
  })).toBe('verified');
  await page.reload();
  await tab('gezamenlijk');
  await expect(joint).toHaveClass(/active/);
  expect(await result()).toEqual(original);
  await context.setOffline(true);
  await joint.locator('[data-open-joint-transaction]').click();
  await page.getByRole('button',{name:/Handmatig invoeren/}).click();
  await page.locator('#jointTxDescription').fill('Gerichte uitgave');
  await page.locator('#jointTxAmount').fill('18.47');
  await page.locator('#btnSaveJointTransaction').click();
  const row=joint.locator('tr').filter({hasText:'Gerichte uitgave'});
  await expect(row).toContainText('18,47');
  const added=await result();
  expect(money(added[3])-money(original[3])).toBeCloseTo(18.47, 2);
  expect(money(original[2])-money(added[2])).toBeCloseTo(18.47, 2);
  expect(await page.evaluate(()=>Boolean(window.state))).toBe(false);
  await expect.poll(prepared).toBe('verified');
  await context.setOffline(false);
  // This account reopens from its own verified view while the dashboard still
  // needs work for the new financial revision.
  await page.reload();
  await expect(row).toContainText('18,47');
  expect(await result()).toEqual(added);
  expect(await page.evaluate(()=>Boolean(window.state))).toBe(false);
  await context.setOffline(true);
  await row.locator('td').first().click();
  await page.locator('#jointTxAmount').fill('20.93');
  await page.locator('#btnSaveJointTransaction').click();
  await expect(row).toContainText('20,93');
  const edited=await result();
  expect(money(edited[3])-money(original[3])).toBeCloseTo(20.93, 2);
  expect(await page.evaluate(()=>Boolean(window.state))).toBe(false);
  await row.locator('[data-remove-transaction]').click();
  await page.locator('.remove-confirm .danger-ghost').press('Space',{delay:3200});
  await expect(row).toHaveCount(0);
  expect(await result()).toEqual(original);
  expect(await page.evaluate(()=>Boolean(window.state))).toBe(false);
  await page.evaluate(()=>window.__finizeLoadFinancialBook());
  await tab('dashboard');
  await tab('gezamenlijk');
  expect(await result()).toEqual(original);
  await expect.poll(prepared).toBe('verified');
  await page.evaluate(()=>{
    window.__accountAdvanced=false;
    window.__finizePerformance=name=>{if(name==='projection.advanced.account-month')window.__accountAdvanced=true;};
  });
  await joint.locator('[data-open-joint-transaction]').click();
  await page.getByRole('button',{name:/Handmatig invoeren/}).click();
  await page.locator('#jointTxDescription').fill('Uitgave in geladen boek');
  await page.locator('#jointTxAmount').fill('16.43');
  await page.locator('#btnSaveJointTransaction').click();
  await expect(joint.locator('tr').filter({hasText:'Uitgave in geladen boek'})).toContainText('16,43');
  expect(money((await result())[3])-money(original[3])).toBeCloseTo(16.43,2);
  await expect.poll(()=>page.evaluate(()=>window.__accountAdvanced)).toBe(true);
  await expect.poll(prepared).toBe('verified');
});

test('a stale dashboard rebuilds from its verified financial periods after a standalone write',async({page})=>{
  const seed=structuredClone(require('../fixtures/v50-visual-state.json'));
  seed.meta.selectedMonth='2026-10';
  const account={id:'forecast-repair-account',name:'Synthetische betaalrekening',
    accountOwner:'gezamenlijk',accountType:'payment',identifier:'NL91ABNA0417164300',status:'active',
    liquidity:{primaryForOwner:true,bufferCents:25000}};
  seed.accountProfiles=[account];
  const {normalizeProviderBalances}=require('../../src/import/enable-banking-adapter.mjs');
  seed.bankBalanceObservations=normalizeProviderBalances({
    householdId:'legacy',accountProfileId:account.id,account:{identificationHash:'repair-synthetic'},
    fetchedAt:'2026-10-14T09:00:00Z',balances:[{balance_type:'XPCD',balance_amount:{amount:'1250.00',currency:'EUR'},
      last_change_date_time:'2026-10-14T08:59:00Z'}]
  },{householdId:'legacy',accountProfiles:[account]});
  await page.route('https://**',route=>route.abort());
  await page.clock.setFixedTime(new Date('2026-10-14T12:00:00Z'));
  await page.addInitScript(seed=>{
    if(!localStorage.getItem('finize-budget-planner-v1'))
      localStorage.setItem('finize-budget-planner-v1',JSON.stringify(seed));
    window.forecastRepairSpans=[];
    window.__finizePerformance=name=>window.forecastRepairSpans.push(name);
  },seed);
  await page.goto('/');
  const projection=(kind,repairLiquidity=false)=>page.evaluate(async({kind,id,repairLiquidity})=>{
    const store=DataAdapter.store(),key={scope:store.scope,accountProfileId:id,month:'2026-10',
      kind,variant:JSON.stringify(['gezamenlijk','2026-10-14','month',''])};
    return store.projections.readProjection(key,{repairLiquidity});
  },{kind,id:account.id,repairLiquidity});
  await expect.poll(async()=>(await projection('dashboard')).status).toBe('verified');
  await expect.poll(async()=>{
    const view=await projection('liquidity');
    if(view.status==='verified')return {status:view.status,diagnostics:[]};
    return {status:view.status,diagnostics:await page.evaluate(()=>window.forecastRepairSpans.filter(name=>name.startsWith('dashboard.workset')))};
  }).toEqual({status:'verified',diagnostics:[]});
  await page.reload();
  await expect(page.locator('#tab-dashboard [data-p3-period]')).not.toContainText('laden');
  const before=await projection('dashboard');
  expect(before.status).toBe('verified');
  expect(await page.evaluate(()=>Boolean(window.state))).toBe(false);
  await page.locator('#tabs [data-tab="gezamenlijk"]').click();
  await expect(page.locator('#tab-gezamenlijk')).toHaveClass(/active/);
  const amount=13.27;
  expect(await page.evaluate(amount=>FinizeManual.save({
    id:'forecast-repair-expense',transactionType:'uitgave',date:'2026-10-14',amount,
    category:'Overig',description:'Gerichte uitgave voor de prognose'
  },'gezamenlijk'),amount)).toBe(true);
  expect(await page.evaluate(()=>Boolean(window.state))).toBe(false);
  expect(await page.evaluate(()=>FinizeManual.save({
    id:'forecast-repair-expense',transactionType:'uitgave',date:'2026-10-14',amount:21.09,
    category:'Overig',description:'Gerichte uitgave voor de prognose'
  },'gezamenlijk'))).toBe(true);
  const scope=await projection('liquidity',true);
  expect(scope.status).toBe('rebuildable');
  expect(scope.changes).toHaveLength(1);
  expect(scope.changes[0].value.amount).toBe(21.09);
  await page.locator('#tabs [data-tab="dashboard"]').click();
  await expect.poll(()=>page.evaluate(()=>window.forecastRepairSpans.filter(name=>
    name.startsWith('dashboard.workset')||name.startsWith('startup.dashboardProjection'))))
    .toContain('dashboard.workset.rebuild');
  expect(await page.evaluate(()=>Boolean(window.state))).toBe(false);
  await expect.poll(async()=>(await projection('dashboard')).status).toBe('verified');
  const after=await projection('dashboard');
  expect(after.basis.sha256).not.toBe(before.basis.sha256);
  const loaded=await page.evaluate(async id=>{
    await window.__finizeLoadFinancialBook();
    return FinizeLiquidity.project({accountProfileId:id,asOfDate:'2026-10-14',incomeKpis:true,
      monthEndSavingsMonth:'2026-10',withFinancialBasis:true});
  },account.id);
  expect(after.result.kpis).toMatchObject(loaded);
});

test('personal dashboard warm reads require the household allowance basis', async ({page}) => {
  const visual=require('../fixtures/v50-visual-state.json');
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  await page.clock.setFixedTime(new Date('2026-10-14T12:00:00Z'));
  await page.addInitScript(()=>{
    const user={uid:'projection-person',email:'person@example.invalid',emailVerified:true};
    const profiles=[
      {uid:user.uid,role:'dion',displayName:'Alex',fromMonth:'2026-01'},
      {uid:'projection-partner',role:'dara',displayName:'Bo',fromMonth:'2026-01'}
    ];
    window.__FINIZE_AUTH_ENABLED__=true;
    window.__FINIZE_AUTH_TEST_DRIVER__={
      initialize:callback=>callback(user),
      loadAssignment:()=>({...profiles[0],kind:'account',book:'personal',householdId:'projection-house'}),
      getHouseholdMembers:()=>profiles,getProfile:()=>profiles[0],invitations:async()=>[]
    };
  });
  await page.goto('/');
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await page.evaluate(async visual=>{
    const {createHouseholdStore}=await import('/src/storage/household-store.mjs');
    const household=createHouseholdStore('household:projection-house');
    const canonicalJoint=migrateBudgetState(visual);
    Object.assign(canonicalJoint.meta,{book:'household',bookOwner:'projection-house'});
    await household.commit(canonicalJoint,{queueCloud:false});
    await commitChange(candidate=>{
      (candidate.accountProfiles??=[]).push({id:'projection-personal-account',name:'Fictieve betaalrekening',
        accountOwner:'dion',accountType:'payment',identifier:'NL91ABNA0417164300',status:'active',
        liquidity:{version:1,primaryForOwner:true,bufferCents:25000,salaryDays:{},allowanceDays:{}}});
      (candidate.balanceCheckpoints??=[]).push({version:1,id:'personal-opening',operationId:'personal-opening',
        householdId:'account:projection-person',accountProfileId:'projection-personal-account',amountCents:125347,currency:'EUR',
        asOfDate:'2026-10-12',boundary:'end-of-bank-day',source:'manual-observation',
        createdAt:'2026-10-12T20:00:00Z',actor:'projection-person',note:'',revision:1,supersedesId:null});
    },{render:false,throwOnError:true});
    const store=DataAdapter.store(),pending=await store.pendingCloud();
    if(pending)await store.acknowledgeCloud(pending.sha256);
  },visual);
  await page.reload();
  const projection=()=>page.evaluate(async()=>{
    const store=DataAdapter.store();
    const members=[['projection-partner','dara','2026-01','Bo'],['projection-person','dion','2026-01','Alex']];
    const variant=JSON.stringify(['dion','2026-10-14','month','',JSON.stringify(['projection-person','dion',members])]);
    const recorded=await store.projections.readPrimaryDashboard('2026-10',variant);
    return recorded.result?.householdBasis?.sha256??null;
  });
  await expect.poll(projection).not.toBeNull();
  const allowance=page.locator('.p3-allowance');
  const previous=await allowance.textContent();
  const previousCents=await page.evaluate(()=>Math.round(FinizeTransactions.forecast('2026-10').owners.dion.allowance*100));
  expect(previous).toMatch(/\d/);
  expect(previousCents).not.toBe(0);
  await page.reload();
  await expect(allowance).toHaveText(previous);
  expect(await page.evaluate(()=>!!window.state)).toBe(false);
  // Toon alleen het geverifieerde persoonlijke overzicht zolang de rest nog laadt.
  await page.setViewportSize({width:390,height:844});
  const select=key=>page.locator('.wrap.active [data-p3-context="'+key+'"]:visible').first().click();
  await select('gezamenlijk');
  await page.waitForFunction(()=>window.state?.meta.book==='household'&&!document.querySelector('.p3-context[aria-busy]'));
  await page.evaluate(()=>{
    const load=DataAdapter.load.bind(DataAdapter);
    DataAdapter.load=async()=>{
      DataAdapter.load=load;
      await new Promise(resolve=>{window.finishPersonalRead=resolve;});
      return load();
    };
  });
  await select('persoonlijk');
  await page.waitForFunction(()=>window.finishPersonalRead);
  await expect(allowance).toHaveText(previous);
  expect(await page.evaluate(()=>!!window.state)).toBe(false);
  const chart=await page.locator('[data-p3-chart]').elementHandle();
  await page.evaluate(()=>window.finishPersonalRead());
  await page.waitForFunction(()=>window.state?.meta.book==='personal'&&!document.querySelector('.p3-context[aria-busy]'));
  await expect(allowance).toHaveText(previous);
  expect(await chart.evaluate(node=>node.isConnected&&!node.querySelector('.ui-skeleton'))).toBe(true);
  await page.evaluate(async()=>{
    const {createHouseholdStore}=await import('/src/storage/household-store.mjs');
    const household=createHouseholdStore('household:projection-house'),next=await household.load();
    next.meta.revision++;
    (next.monthlySavingOverrides??={})['2026-10']={gezamenlijk:2400};
    await household.commit(next,{queueCloud:false});
  });
  await page.reload();
  await expect(allowance).not.toHaveText(previous);
  expect(await page.evaluate(()=>!!window.state)).toBe(true);
  expect(await page.evaluate(()=>Math.round(FinizeTransactions.forecast('2026-10').owners.dion.allowance*100))).not.toBe(previousCents);
});
