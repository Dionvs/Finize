const testOrigin=require('./helpers/test-origin.cjs');
const { test, expect } = require('@playwright/test');
const fs = require('node:fs'), path = require('node:path');
const visual = require('../fixtures/v50-visual-state.json');
const { state: fixture } = require('../helpers/package5-fixture.cjs');
const root = path.resolve(__dirname, '../..');
test.setTimeout(60000);
test.use({ actionTimeout: 8000 });

async function boot(page, width = 390, enabled = true, balance = false) {
  await page.setViewportSize({ width, height: 900 });
  await page.clock.setFixedTime(new Date('2026-10-23T12:00:00Z'));
  await page.route('https://www.gstatic.com/**', route => route.abort());
  await page.route('https://firestore.googleapis.com/**', route => route.abort());
  await page.route('https://api.enablebanking.com/**', route => { throw new Error('Production bank request forbidden in this test'); });
  // The production app loads bundled JS; only this isolated test imports pure source modules.
  await page.route(testOrigin+'/src/**', route => route.fulfill({
    contentType: 'text/javascript', body: fs.readFileSync(root + new URL(route.request().url()).pathname, 'utf8')
  }));
  const seed = { ...visual, ...fixture() };
  seed.meta.selectedMonth = '2026-10'; seed.monthRecords = {};
  seed.accountProfiles = [{ id: 'joint', accountOwner: 'gezamenlijk', name: 'ING synthetisch', identifier: 'NL20INGB0001234567', accountType: 'payment', status: 'active' }];
  seed.recognitionRules = [{ id: 'p5b-test', level: 'keyword', value: 'boodschappen', category: 'Kleding', budgetItemId: 'food', transactionType: 'uitgave' }];
  seed.balanceCheckpoints = [{ version: 1, id: 'opening', operationId: 'opening', householdId: 'legacy', accountProfileId: 'joint',
    amountCents: 100000, currency: 'EUR', asOfDate: '2026-10-20', boundary: 'end-of-bank-day', source: 'manual-observation',
    createdAt: '2026-10-20T20:00:00Z', actor: 'synthetic', note: '', revision: 1, supersedesId: null }];
  await page.addInitScript(value => { if (!localStorage.getItem('finize-budget-planner-v1')) localStorage.setItem('finize-budget-planner-v1', JSON.stringify(value)); }, seed);
  await page.goto('/'); await page.waitForFunction(() => window.__finizeBootstrap?.rendered);
  await page.evaluate(async enabled => {
    window.FinizeAuth = { user: { uid: 'synthetic', getIdToken: async () => 'synthetic-only' } };
    if (enabled === null) return; // Exercise the real bundled release configuration.
    const { installBankConnection } = await import('/src/ui/bank-connection.mjs');
    window.FinizeBank = installBankConnection(window, { enabled, baseUrl: 'http://127.0.0.1:4999/bank' });
  }, enabled);
  const householdId = await page.evaluate(() => CloudAdapter.importScope());
  const snapshot = { version: 1, runId: 'browser-run', householdId, accountProfileId: 'joint', fetchedAt: '2026-10-23T12:00:00Z',
    account: { iban: seed.accountProfiles[0].identifier, identificationHash: 'synthetic-hash' }, fromDate: '2026-10-21', toDate: '2026-10-23',
    complete: true, balances: balance ? [{ balance_type: 'ITBD', balance_amount: { amount: '990.00', currency: 'EUR' }, last_change_date_time: '2026-10-23T11:59:00Z' }] : [],
    transactions: [{ entry_reference: 'entry-browser', status: 'BOOK', booking_date: '2026-10-23', value_date: '2026-10-23',
      transaction_amount: { amount: '10.00', currency: 'EUR' }, credit_debit_indicator: 'DBIT', remittance_information: ['Boodschappen'] }] };
  await page.route('http://127.0.0.1:4999/bank/**', async route => {
    expect(route.request().headers().authorization).toBe('Bearer synthetic-only');
    const path = new URL(route.request().url()).pathname;
    const response = path.endsWith('/status') ? { connected: true, backendReady: true, accountProfileId: 'joint' } : path.endsWith('/disconnect') ? { connected: false } : snapshot;
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify(response) });
  });
  await page.evaluate(() => openBankAccountDetails('joint'));
  await expect(page.locator('[data-bank-sync]')).toBeVisible();
  return snapshot;
}

test('bankkoppelingstransactie opent vanuit overzicht zonder CSV-herstel en zonder mutatie',async({page})=>{
 await boot(page);await page.locator('[data-bank-sync]').click();await expect.poll(()=>page.evaluate(()=>state.transactions.some(tx=>tx.recordRole==='bank-source'))).toBe(true);await page.locator('[data-bank-close]').count().then(async count=>{if(count)await page.locator('[data-bank-close]').click();});
 await page.evaluate(()=>{document.querySelector('#incomeEditModal')?.classList.remove('open');document.querySelector('#u4ImportModalRoot')?.classList.remove('open');});await page.locator('[data-tab="gezamenlijk"]:visible').first().click();
 const before=await page.evaluate(()=>JSON.stringify(state));await page.locator('#tab-gezamenlijk .transaction-overview-row').filter({hasText:'Boodschappen'}).locator('button').click();await expect(page.locator('.u4-focus-head h2:visible')).toHaveText('Transactie aanpassen');await expect(page.getByText('Oorspronkelijke bron herstellen',{exact:true})).toHaveCount(0);await expect(page.locator('[data-u4-repair-file]')).toHaveCount(0);expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);
});

test('P5b explicit disabled override blocks bank requests', async ({ page }) => {
  await boot(page, 390, false);
  await expect(page.locator('[data-bank-sync]')).toBeDisabled();
  await expect(page.locator('[data-bank-status]')).toContainText('Nog niet geactiveerd');
  await page.evaluate(async()=>{await commitChange(s=>{
    s.accountProfiles[0].liquidity={version:1,primaryForOwner:true,bufferCents:0,salaryDays:{dion:25}};
    s.bankSyncStatus={joint:{fetchedAt:'2026-10-23T12:00:00Z',complete:true}};
  },{render:false});});
  await page.locator('[data-tab="dashboard"]:visible').first().click();
  await expect(page.locator('[data-bank-compact]')).toHaveCount(0);
});

for (const width of [320,390,1440]) test('P5b dashboard bankknop, peildatum en herhalen ' + width, async ({page},info) => {
  const snapshot=await boot(page,width);
  await page.evaluate(async()=>{await commitChange(s=>{s.accountProfiles[0].liquidity={version:1,primaryForOwner:true,bufferCents:0,salaryDays:{dion:25}};},{render:false});});
  await page.locator('[data-bank-sync]').click();
  await expect(page.locator('[data-balance-value]')).toContainText('990,00');
  const calls=[];page.on('request',r=>{if(r.url().endsWith('/bank/sync'))calls.push(JSON.parse(r.postData()));});
  await page.locator('[data-tab="dashboard"]:visible').first().click();
  const quick=page.locator('[data-bank-compact]'),card=page.locator('.p3-savings-balance');
  await expect(quick.locator('[data-bank-sync]')).toBeEnabled();
  expect(calls).toEqual([]);
  await expect(card).toContainText('990,00');
  await expect(card).toContainText('Reconstructie');
  expect(await page.evaluate(async()=>(await FinizeLiquidity.project({accountProfileId:'joint',startDate:'2026-10-01',asOfDate:'2026-10-23',endDate:'2026-10-25'})).asOfDate)).toBe('2026-10-23');
  await card.locator('[data-p3-action="balance"]').click();
  await expect(page.locator('[data-balance-value]')).toContainText('990,00');
  await page.locator('.balance-history summary').click();
  await expect(page.locator('.balance-history')).toContainText('20-10-2026');
  await page.locator('[data-tab="dashboard"]:visible').first().click();
  await page.locator('.p3-bank-detail > summary').click();
  let release;
  await page.route('http://127.0.0.1:4999/bank/sync',async route=>{
    await new Promise(resolve=>release=resolve);
    await route.fulfill({contentType:'application/json',body:JSON.stringify(snapshot)});
  });
  await quick.locator('[data-bank-sync]').click();
  await expect(quick.locator('[data-bank-sync]')).toBeDisabled();
  await expect(quick.locator('[data-bank-status]')).toContainText('ophalen');
  expect(calls.length).toBe(1);expect(calls[0].accountProfileId).toBe('joint');
  release();
  await expect(page.locator('[data-bank-compact] [data-bank-sync]')).toBeEnabled();
  expect(await page.evaluate(()=>state.transactions.filter(x=>x.recordRole==='bank-source').length)).toBe(1);
  expect(await page.evaluate(()=>FinizeTransactions.total('realExpense',{month:'2026-10'}))).toBe(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.screenshot({path:info.outputPath('dashboard-bank-bijwerken.png'),fullPage:true});
  await page.locator('.p3-bank-detail > summary').click();
  await page.locator('[data-bank-compact] [data-bank-review]').click();
  await expect(page.locator('[data-u4-row]')).toHaveCount(1);
  await expect(page.locator('[data-u4-row] .u4-status')).toHaveText('Nakijken');
});

test('P5b dashboard verlopen verbinding en ongekoppelde context halen niets op',async({page})=>{
  await boot(page);
  await page.evaluate(async()=>{await commitChange(s=>{s.accountProfiles[0].liquidity={version:1,primaryForOwner:true,bufferCents:0,salaryDays:{dion:25}};},{render:false});});
  await page.locator('[data-bank-sync]').click();
  await expect(page.locator('[data-balance-value]')).toContainText('990,00');
  await page.route('http://127.0.0.1:4999/bank/status',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({connected:false})}));
  const before=await page.evaluate(()=>JSON.stringify(state)),calls=[];
  page.on('request',r=>{if(r.url().endsWith('/bank/sync'))calls.push(r.url());});
  await page.locator('[data-tab="dashboard"]:visible').first().click();
  await expect(page.locator('[data-bank-compact] [data-bank-status]')).toContainText('Geen geldige bankverbinding');
  await expect(page.locator('[data-bank-compact] [data-bank-sync]')).toBeDisabled();
  await expect(page.locator('[data-bank-compact] [data-bank-review]')).toBeEnabled();
  await page.locator('[data-p3-context="persoonlijk"]').click();
  await expect(page.locator('[data-bank-compact]')).toHaveCount(0);
  expect(calls).toEqual([]);expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);
});

for (const host of ['auth.enablebanking.com', 'tilisy.enablebanking.com']) test('P5b activated release only checks status and starts authorization after an explicit click: ' + host, async ({ page }) => {
  const calls = [];
  await page.route('https://europe-west4-financien-7dd43.cloudfunctions.net/enableBanking/**', async route => {
    const endpoint = new URL(route.request().url()).pathname.replace('/enableBanking', '');
    calls.push(endpoint);
    expect(route.request().headers().authorization).toBe('Bearer synthetic-only');
    expect(JSON.parse(route.request().postData()).accountProfileId).toBe('joint');
    expect(['/status', '/auth/start']).toContain(endpoint);
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify(endpoint === '/status' ? { connected: false } : { url: 'https://' + host + '/ais/start?synthetic=1' }) });
  });
  await page.route('https://' + host + '/ais/start?synthetic=1', route => route.fulfill({ contentType: 'text/html', body: '<h1>Synthetische banktoestemming</h1>' }));
  await boot(page, 390, null);
  await expect(page.locator('[data-bank-status]')).toContainText('Geen geldige bankverbinding');
  await expect(page.locator('[data-bank-sync]')).toBeDisabled();
  expect(calls).toEqual(['/status']);
  await page.locator('[data-bank-authorize]').click();
  await expect(page.getByRole('heading', { name: 'Synthetische banktoestemming' })).toBeVisible();
  expect(calls).toEqual(['/status', '/auth/start']);
});

test('P5b disconnected account cannot fetch; existing review remains accessible', async ({ page }) => {
  await boot(page);
  await page.route('http://127.0.0.1:4999/bank/status', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ connected: false, reauthorize: true }) }));
  await page.evaluate(() => openBankAccountDetails('joint'));
  await expect(page.locator('[data-bank-status]')).toContainText('Geen geldige bankverbinding');
  await expect(page.locator('[data-bank-sync]')).toBeDisabled();
  await expect(page.locator('[data-bank-authorize]')).toBeEnabled();
  await page.locator('[data-bank-review]').click();
  await expect(page.locator('[data-bank-status]')).toContainText('Nog geen banktransacties opgehaald');
});

test('P5b opening details only reads status; offline status keeps review available', async ({ page }) => {
  const requests = [];
  page.on('request', request => { if (request.url().startsWith('http://127.0.0.1:4999/bank/')) requests.push(new URL(request.url()).pathname); });
  await boot(page);
  await expect(page.locator('[data-bank-status]')).toContainText('Verbonden.');
  expect(requests).toEqual(['/bank/status']);
  await page.route('http://127.0.0.1:4999/bank/status', route => route.abort());
  await page.evaluate(() => openBankAccountDetails('joint'));
  await expect(page.locator('[data-bank-status]')).toContainText('Controleer je verbinding');
  await expect(page.locator('[data-bank-review]')).toBeEnabled();
  await expect(page.locator('[data-bank-sync]')).toBeDisabled();
  expect(await page.evaluate(() => state.transactions.length)).toBe(0);
});

test('P5b expired authorization during fetch requests renewed permission without writing transactions', async ({ page }) => {
  await boot(page);
  await page.route('http://127.0.0.1:4999/bank/sync', route => route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'reauthorization-required' }) }));
  await page.locator('[data-bank-sync]').click();
  await expect(page.locator('[data-bank-status]')).toContainText('Banktoegang is verlopen');
  await expect(page.locator('[data-bank-sync]')).toBeDisabled();
  await expect(page.locator('[data-bank-authorize]')).toBeEnabled();
  expect(await page.evaluate(() => state.transactions.length)).toBe(0);
});

test('P5b failed revocation stays explicitly unconfirmed and can be retried', async ({ page }) => {
  await boot(page);
  await page.route('http://127.0.0.1:4999/bank/disconnect', route => route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'provider-unavailable' }) }));
  await page.locator('[data-bank-disconnect]').click();
  await expect(page.locator('[data-bank-status]')).toContainText('nog niet bevestigd');
  await expect(page.locator('[data-bank-sync]')).toBeDisabled();
  await expect(page.locator('[data-bank-disconnect]')).toBeEnabled();
  await page.route('http://127.0.0.1:4999/bank/disconnect', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ connected: false }) }));
  await page.locator('[data-bank-disconnect]').click();
  await expect(page.locator('[data-bank-status]')).toContainText('Banktoegang ingetrokken');
});

test('P5b outstanding revocation stays visible after reopening the account', async ({ page }) => {
  await boot(page);
  await page.route('http://127.0.0.1:4999/bank/status', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ connected: false, reauthorize: true, revocationPending: true }) }));
  await page.evaluate(() => openBankAccountDetails('joint'));
  await expect(page.locator('[data-bank-status]')).toContainText('Eerdere banktoegang is nog niet volledig ingetrokken');
  await expect(page.locator('[data-bank-disconnect]')).toBeEnabled();
  await expect(page.locator('[data-bank-sync]')).toBeDisabled();
});
for (const width of [390, 1440]) test('P5b ' + width + ' direct cash, existing review, explicit approval, repeat and durable reload', async ({ page }, info) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await boot(page, width);
  await expect(page.locator('[data-bank-status]')).toContainText('Verbonden.');
  await page.locator('[data-bank-connection]').screenshot({ path: info.outputPath('bankverbinding.png') });
  await page.locator('[data-bank-sync]').click();
  await expect(page.locator('[data-balance-value]')).toContainText('990,00');
  expect(await page.evaluate(() => FinizeTransactions.total('realExpense', { month: '2026-10' }))).toBe(0);
  expect(await page.evaluate(() => state.transactions.filter(row => row.recordRole === 'bank-source').length)).toBe(1);
  await page.locator('[data-bank-review]').click();
  const row = page.locator('[data-u4-row]').first(); await expect(row).toBeVisible();
  await row.locator('[data-u4-focus-open]').click();
  await expect(row.locator('.u4-status')).toHaveText('Nakijken');
  await expect(row.locator('[data-u4-field=category]')).toHaveValue('Kleding');
  await page.screenshot({ path: info.outputPath('nakijken.png') });
  await row.locator('[data-u4-approve]').click();
  await expect.poll(() => page.evaluate(() => FinizeTransactions.total('realExpense', { month: '2026-10' }))).toBe(10);
  await page.locator('[data-u4-close]').click();
  await page.evaluate(() => openBankAccountDetails('joint'));
  await page.locator('[data-bank-sync]').click();
  await expect(page.locator('[data-balance-value]')).toContainText('990,00');
  expect(await page.evaluate(() => state.transactions.filter(row => row.recordRole !== 'bank-source').length)).toBe(1);
  await page.reload(); await page.waitForFunction(() => window.__finizeBootstrap?.rendered);
  await page.evaluate(() => openBankAccountDetails('joint'));
  await expect(page.locator('[data-balance-value]')).toContainText('990,00');
  expect(await page.evaluate(() => FinizeTransactions.total('realExpense', { month: '2026-10' }))).toBe(10);
  await page.screenshot({ path: info.outputPath('saldo.png') });
  expect(await page.locator('[data-bank-connection]').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect(errors).toEqual([]);
});
for (const phase of ['request','response','staging','storage']) test('audit bank failure distinguishes '+phase+' without exposing raw details', async ({page}) => {
 const snapshot=await boot(page);
 if(phase==='request')await page.route('http://127.0.0.1:4999/bank/sync',route=>route.abort());
 if(phase==='response')await page.route('http://127.0.0.1:4999/bank/sync',route=>route.fulfill({contentType:'application/json',body:'invalid'}));
 if(phase==='storage')await page.evaluate(()=>{FinizeUpdate4Runtime.persistImportDraft=async()=>{throw new Error('private-bank-payload-do-not-display');};});
 if(phase==='staging'){
  await page.locator('[data-bank-sync]').click();await expect(page.locator('[data-balance-value]')).toContainText('990,00');
  snapshot.transactions[0].remittance_information=['Changed provider description'];
 }
 const before=await page.evaluate(()=>JSON.stringify(state.transactions));
 await page.locator('[data-bank-sync]').click();
 await expect.poll(()=>page.evaluate(()=>FinizeBank.lastFailure?.phase)).toBe(phase);
 expect(await page.locator('[data-bank-status]').textContent()).not.toContain('private-bank-payload');
 expect(await page.evaluate(()=>JSON.stringify(state.transactions))).toBe(before);
 if(phase==='staging')expect(await page.evaluate(()=>FinizeBank.lastFailure.code)).toBe('provider-identity-conflict');
});
test('audit a concurrent import revision after staging stops without overwriting the newer choice',async({page})=>{
 await boot(page);await page.locator('[data-bank-sync]').click();await expect(page.locator('[data-balance-value]')).toContainText('990,00');
 await page.locator('[data-bank-review]').click();await page.locator('[data-u4-row]').first().locator('[data-u4-focus-open]').click();await page.locator('[data-u4-row]').first().locator('[data-u4-approve]').click();
 await expect(page.locator('[data-u4-group-result]')).toContainText('1 van 1');await page.locator('[data-u4-close]').click();await page.evaluate(()=>openBankAccountDetails('joint'));
 const before=await page.evaluate(()=>JSON.stringify(state.transactions));
 await page.evaluate(()=>{const runtime=FinizeUpdate4Runtime,save=runtime.persistImportDraft;runtime.persistImportDraft=async(root,batch)=>{const current=await runtime.ImportStore.getImport(batch.id);current.version++;current.operationId='concurrent-test';current.rows[0].processing.note='newer local choice';await runtime.ImportStore.putImport(current);return save(root,batch);};});
 await page.locator('[data-bank-sync]').click();await expect.poll(()=>page.evaluate(()=>FinizeBank.lastFailure?.code)).toBe('import-conflict');
 expect(await page.evaluate(()=>JSON.stringify(state.transactions))).toBe(before);
 expect(await page.evaluate(async()=>{const batch=(await FinizeUpdate4Runtime.ImportStore.listImports()).find(row=>row.channel==='bank-api');return batch.rows[0].processing.note;})).toBe('newer local choice');
 expect(await page.evaluate(async()=>{const batch=(await FinizeUpdate4Runtime.ImportStore.listImports()).find(row=>row.channel==='bank-api');return batch.rows[0].approvalSource;})).toBe('manual');
});

test('P5b timestamp balance does not double count and missing pages remain visible', async ({ page }) => {
  const snapshot = await boot(page, 390, true, true);
  snapshot.complete = false; snapshot.issue = 'transactions-incomplete';
  await page.locator('[data-bank-sync]').click();
  await expect(page.locator('[data-balance-value]')).toContainText('990,00');
  await expect(page.locator('[data-bank-status]')).toContainText('onvolledig');
  expect(await page.evaluate(() => state.balanceCheckpoints.length)).toBe(1);
  expect(await page.evaluate(() => state.bankBalanceObservations[0].facts.boundary)).toBe('timestamp');
  const graph=await page.evaluate(()=>FinizeLiquidity.project({accountProfileId:'joint',startDate:'2026-10-01',asOfDate:'2026-10-23',endDate:'2026-10-25'}));
  expect(graph.currentBalance.balanceCents).toBe(99000);
  expect(graph.days.find(row=>row.date==='2026-10-23').cashBalanceCents).toBe(99000);
});
test('P5b existing approved CSV remains intact when API overlap is explicitly linked', async ({ page }) => {
  await boot(page);
  const original = await page.evaluate(async () => {
    const u = FinizeUpdate4Runtime;
    const csv = u.createImportDraft({ id: 'p5b-original-csv',
      text: 'Datum;Omschrijving;Rekening;Bedrag\n2026-10-23;Boodschappen;NL20INGB0001234567;-10.00',
      profiles: state.accountProfiles, rules: state.recognitionRules, entryOwner: 'gezamenlijk', today: '2026-10-23' });
    await u.persistImportDraft(window, csv, { syncCloud: false });
    const editor = await u.beginImportEditor(window, csv);
    await u.commitImportEditor(window, editor, { approveIds: [editor.rows[0].id] });
    openBankAccountDetails('joint');
    return state.transactions.filter(row => row.recordRole !== 'bank-source');
  });
  await page.locator('[data-bank-sync]').click();
  await expect(page.locator('[data-balance-value]')).toContainText('990,00');
  expect(await page.evaluate(() => state.transactions.filter(row => row.recordRole !== 'bank-source'))).toEqual(original);
  await page.locator('[data-bank-review]').click();
  await page.locator('[data-u4-row]').first().locator('[data-u4-focus-open]').click();
  await expect(page.locator('[data-u4-identity="same"]')).toBeVisible();
  await page.locator('[data-u4-identity="same"]').click();
  await expect.poll(() => page.evaluate(async () => {
    const batch = (await FinizeUpdate4.importStore.listImports()).find(row => row.channel === 'bank-api');
    return batch.rows[0].identityDecision;
  })).toBe('same');
  expect(await page.evaluate(() => state.transactions.filter(row => row.recordRole === 'bank-source').length)).toBe(1);
  expect(await page.evaluate(() => state.transactions.find(row => row.recordRole === 'bank-source').importReferences.length)).toBe(2);
  expect(await page.evaluate(() => FinizeTransactions.total('realExpense', { month: '2026-10' }))).toBe(10);
  expect(await page.evaluate(() => state.transactions.filter(row => row.recordRole !== 'bank-source'))).toEqual(original);
});
test('rekeningdetails scheiden de laatste automatische poging van de laatste volledige update',async({page})=>{
  await boot(page);
  await page.route('http://127.0.0.1:4999/bank/status',route=>route.fulfill({json:{
    connected:true,backendReady:true,accountProfileId:'joint',
    lastSuccessfulSync:{fetchedAt:'2026-10-20T08:00:00Z'},
    lastAutomaticAttempt:{at:'2026-10-23T09:00:00Z',issue:'rate-limited'}
  }}));
  await page.evaluate(()=>openBankAccountDetails('joint'));
  const status=page.locator('[data-bank-status]:visible');
  await expect(status).toContainText('Laatste volledige synchronisatie');
  await expect(status).toContainText('Laatste automatische poging');
  await expect(status).toContainText('De bank beperkt tijdelijk het ophalen.');
  await expect(status).toContainText('Bankgegevens zijn ouder dan 36 uur.');
  await expect(page.locator('[data-bank-sync]:visible')).toBeEnabled();
});

test('automatische bankwachtrij wacht bij verbinden op de eerste bevestigde cloudstand',async({page})=>{
  await boot(page);
  const scopes=[];
  await page.route('http://127.0.0.1:4999/bank/auto/next',route=>{
    scopes.push(route.request().postDataJSON().accountProfileId);
    return route.fulfill({json:{snapshot:null}});
  });
  const result=await page.evaluate(async()=>{
    FinizeAuth.assignment={bankAccess:true};
    CloudAdapter.isConnected=()=>true;
    CloudAdapter.initialSyncComplete=false;
    const early=await FinizeBank.catchUpBook();
    window.dispatchEvent(new CustomEvent('finize:cloud-connected'));
    const record=structuredClone(state);
    const accepted=await CloudAdapter.acceptRemote({version:1,state:record},record,'');
    return {early,accepted};
  });
  expect(result).toEqual({early:undefined,accepted:true});
  await expect.poll(()=>scopes).toEqual(['joint']);
});
test('r56 lokale categorisatie loopt door terwijl een automatische bankbundel binnenkomt',async({page})=>{
  const snapshot=await boot(page,390,true,true);
  let deliver, requestCount=0, acknowledgements=0;
  await page.route('http://127.0.0.1:4999/bank/auto/next',async route=>{
    if(++requestCount!==1)return route.fulfill({json:{snapshot:null}});
    await new Promise(resolve=>{deliver=resolve;});
    return route.fulfill({json:{snapshot,slot:'2026-10-23T0001'}});
  });
  await page.route('http://127.0.0.1:4999/bank/auto/ack',route=>{
    acknowledgements++;
    expect(route.request().postDataJSON()).toMatchObject({accountProfileId:'joint',runId:snapshot.runId});
    return route.fulfill({json:{acknowledged:true}});
  });
  await page.evaluate(async()=>{
    FinizeAuth.assignment={bankAccess:true,householdId:CloudAdapter.importScope()};
    CloudAdapter.isConnected=()=>true;
    CloudAdapter.initialSyncComplete=true;
    CloudAdapter.db={};
    CloudAdapter.modules={firestore:{doc:()=>({}),getDoc:async()=>({exists:()=>false})}};
    FinizeUpdate4Runtime.flushImportSync=async root=>{
      for(const row of await root.FinizeUpdate4Runtime.ImportStore.listSync())await root.FinizeUpdate4Runtime.ImportStore.deleteSync(row.id);
      return true;
    };
    await FinizeManual.save({id:'r56-own',date:'2026-10-22',description:'R56 lokaal',amount:12.34,transactionType:'uitgave',category:'Overig'},'gezamenlijk');
    window.r56BankStarted=performance.now();
    window.r56BankWork=FinizeBank.catchUpBook();
  });
  await expect.poll(()=>typeof deliver).toBe('function');
  const during=await page.evaluate(async()=>{
    const result=await FinizeManual.save({id:'r56-own',date:'2026-10-22',description:'R56 lokaal',amount:12.34,transactionType:'uitgave',category:'Kleding'},'gezamenlijk');
    const stored=await DataAdapter.readDurableState();
    return {result,category:stored.transactions.find(row=>row.id==='r56-own')?.category,status:FinizeBank.syncStatus('joint')};
  });
  expect(during).toEqual({result:true,category:'Kleding',status:'refreshing'});
  expect(acknowledgements).toBe(0);
  deliver();
  const metrics=await page.evaluate(async()=>{
    await window.r56BankWork;
    const durable=await DataAdapter.readDurableState();
    return {duration:Math.round(performance.now()-window.r56BankStarted),
      manual:durable.transactions.find(row=>row.id==='r56-own')?.category,
      bank:durable.transactions.filter(row=>row.recordRole==='bank-source').map(row=>Math.round(row.bankOriginal.amount*100)),
      observations:durable.bankBalanceObservations?.length??0};
  });
  expect(metrics).toMatchObject({manual:'Kleding',bank:[-1000],observations:1});
  expect(acknowledgements).toBe(1);
  console.log('R56_BANK_TIMING '+JSON.stringify(metrics));
});
