const {openAccount}=require('./helpers/v118-ux-fixture.cjs');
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
 await page.evaluate(()=>{document.querySelector('#incomeEditModal')?.classList.remove('open');document.querySelector('#u4ImportModalRoot')?.classList.remove('open');});await openAccount(page,'gezamenlijk');
 const before=await page.evaluate(()=>JSON.stringify(state));await page.locator('#tab-gezamenlijk [data-ledger-id]').filter({hasText:'Boodschappen'}).click();await expect(page.locator('.u4-focus-head h2:visible')).toHaveText('Transactie aanpassen');await expect(page.getByText('Oorspronkelijke bron herstellen',{exact:true})).toHaveCount(0);await expect(page.locator('[data-u4-repair-file]')).toHaveCount(0);expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);
});

for(const width of [320,390])test('de mobiele vernieuwknop toont het laden en vangt een mislukte bankaanvraag op '+width,async({page})=>{
  await boot(page,width,true,true);
  await page.evaluate(async()=>{await commitChange(s=>{
    s.accountProfiles[0].liquidity={version:1,primaryForOwner:true,bufferCents:0,salaryDays:{dion:25}};
  },{render:false});});
  await page.locator('[data-bank-sync]').click();
  await expect(page.locator('[data-balance-value]')).toContainText('990,00');
  await page.locator('#bottomNav [data-tab=dashboard]').click();
  const header=page.locator('#tab-dashboard .account-bank');
  const refresh=header.locator('[data-bank-sync]');
  await expect(refresh).toBeEnabled();
  const balance=page.locator('#tab-dashboard [data-p3-action=balance] strong');
  const previous=await balance.textContent();
  let resolveSync;
  const waitForFailure=new Promise(resolve=>{resolveSync=resolve;});
  let requests=0;
  await page.route('http://127.0.0.1:4999/bank/sync',async route=>{
    requests++;
    await waitForFailure;
    await route.fulfill({status:503,json:{code:'bank-unavailable'}});
  });
  await refresh.click();
  await expect(refresh).toBeDisabled();
  await expect(refresh).toHaveAttribute('aria-busy','true');
  await expect(refresh.locator('svg')).toHaveCSS('animation-name','u4-cloud-spin');
  expect(await refresh.evaluate(button=>getComputedStyle(button,'::after').content)).toBe('none');
  await expect(page.locator('#tab-dashboard [data-p3-balance-sync]')).toBeHidden();
  await expect(balance).toHaveText(previous);
  resolveSync();
  await expect(header.locator('summary')).toContainText('Bankgegevens bijwerken mislukt');
  await expect(refresh).toBeEnabled();
  await expect(refresh).toHaveAttribute('aria-busy','false');
  expect(requests).toBe(1);
  await expect(header.locator('summary')).toContainText('Laatste update');
  await page.evaluate(()=>{
    window.FinizeAuth.assignment={bankAccess:true};
    delete state.bankSyncStatus.joint;
    window.dispatchEvent(new Event('finize:bank-sync-status'));
  });
  await expect(header).toContainText('Saldo opgehaald op');
  await expect(header).not.toContainText('Geen bankgegevens beschikbaar');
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

test('a background update keeps an unfocused forecast-settings draft on the selected account',async({page})=>{
  await boot(page,390,false);
  const globalMonth=await page.evaluate(()=>getSelectedMonth());
  await expect(page.locator('#monthPickerButton')).toBeHidden();
  const picker=page.locator('[data-liquidity-month] .settings-month-picker');
  await picker.locator('summary').click();
  await picker.locator('[data-month-value="2026-09"]').click();
  await expect(picker.locator('summary')).toContainText('september 2026');
  await page.locator('[data-open-liquidity]').click();
  await expect(page.locator('[data-liquidity-form]')).toContainText('september 2026');
  expect(await page.evaluate(()=>getSelectedMonth())).toBe(globalMonth);
  const buffer=page.locator('[data-liquidity-form] [name="buffer"]');
  await buffer.fill('321.09');
  await page.locator('[data-liquidity-form] [type="submit"]').focus();
  await page.evaluate(()=>window.dispatchEvent(new Event('finize:members-changed')));
  await expect(page.locator('#tab-settings #financialViewStatus')).toBeVisible();
  await expect(buffer).toHaveValue('321.09');
  await expect(page.locator('[data-liquidity-form]')).toContainText('ING synthetisch');
  page.once('dialog',d=>d.accept());
  await page.locator('[data-liquidity-form] .overlay-header button').click();
  await page.locator('[data-accounts-back]').click();
  await expect(page.locator('[data-account-open="joint"]')).toBeVisible();
  await expect(page.locator('#financialViewStatus')).toHaveCount(0);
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
  await expect(page.locator('.p3-bank-detail')).toHaveAttribute('open','');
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
  if(width<768)await expect(page.locator('#u4ImportModalRoot')).toBeHidden();
  else await page.locator('[data-u4-close]').click();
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
 await expect(page.locator('#u4ImportModalRoot')).toBeHidden();
 await expect.poll(()=>page.evaluate(()=>state.transactions.filter(t=>t.recordRole!=='bank-source'&&t.processingStatus==='goedgekeurd').length)).toBe(1);
 await page.evaluate(()=>openBankAccountDetails('joint'));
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

test('P3 meetproef verwerkt zeven snapshots per rekening en toont het saldo vóór opslag',async({page})=>{
  const baseline=process.env.FINIZE_P3_BASELINE==='1';
  const {installPerformanceMeter}=require('../helpers/indexeddb-performance-meter.cjs');
  await installPerformanceMeter(page);
  await page.addInitScript(()=>{
    window.p3Measures={longTasks:[],fullSerializations:0};
    new PerformanceObserver(list=>p3Measures.longTasks.push(...list.getEntries().map(row=>({at:row.startTime,ms:row.duration}))))
      .observe({type:'longtask',buffered:true});
    const stringify=JSON.stringify;
    JSON.stringify=function(value,...args){
      if(window.p3Started && !p3Measures.finished && value?.meta && Array.isArray(value.transactions))p3Measures.fullSerializations++;
      return stringify.call(JSON,value,...args);
    };
  });
  const bankUrl='https://europe-west4-financien-7dd43.cloudfunctions.net/enableBanking';
  await page.route(bankUrl+'/**',route=>{
    expect(new URL(route.request().url()).pathname).toBe('/enableBanking/status');
    return route.fulfill({json:{connected:true,backendReady:true,accountProfileId:'joint'}});
  });
  const snapshot=await boot(page,390,null,true);
  const profiles=await page.evaluate(async()=>{
    const personal={...state.accountProfiles[0],id:'personal',accountOwner:'dion',name:'Persoonlijk synthetisch',identifier:'NL91ABNA0417164300'};
    await commitChange(s=>{
      s.accountProfiles[0].liquidity={version:1,primaryForOwner:true,bufferCents:0,salaryDays:{dion:25}};
      s.accountProfiles.push(personal);
    },{render:false,throwOnError:true});
    document.querySelector('#incomeEditModal')?.classList.remove('open');
    return state.accountProfiles.map(p=>({id:p.id,identifier:p.identifier}));
  });
  await page.locator('[data-tab="dashboard"]:visible').first().click();
  await expect(page.locator('.p3-savings-amount')).toBeVisible();
  const snapshots=new Map(profiles.map(profile=>[profile.id,Array.from({length:7},(_,i)=>{
    const date='2026-10-'+(17+i);
    const original={...snapshot.transactions[0],entry_reference:'weekly-'+i,booking_date:date,value_date:date};
    return {slot:date+'T0001',balanceOnly:false,snapshot:{...snapshot,accountProfileId:profile.id,
      account:{iban:profile.identifier,identificationHash:'weekly-'+profile.id},fromDate:'2026-10-10',toDate:date,runId:profile.id+'-run-'+i,
      fetchedAt:date+'T10:00:00Z',
      balances:[{balance_type:'ITBD',balance_amount:{amount:(1200+i)+'.00',currency:'EUR'},last_change_date_time:date+'T09:59:00Z'}],
      transactions:i===0?[original]:[original,{...original,entry_reference:'weekly-'+(i-1),booking_date:'2026-10-'+(16+i),value_date:'2026-10-'+(16+i)}]}};
  })]));
  const acknowledged=new Set(),requests=[],release=[];
  let paused=true, ackRequests=0;
  await page.route(bankUrl+'/auto/next',async route=>{
    const {mode,accountProfileId}=route.request().postDataJSON();
    requests.push(mode||'legacy');
    const items=snapshots.get(accountProfileId).filter(x=>!acknowledged.has(x.snapshot.runId));
    if(mode==='latest'){
      const newest=snapshots.get(accountProfileId).at(-1).snapshot;
      return route.fulfill({json:{balance:{...newest,transactions:[]}}});
    }
    if(paused)await new Promise(resolve=>release.push(resolve));
    await route.fulfill({json:mode==='batch'?{snapshots:items}:items[0]||{snapshot:null}});
  });
  await page.route(bankUrl+'/auto/ack',async route=>{
    const body=route.request().postDataJSON();
    ackRequests++;
    for(const reply of body.receipts||[body]){
      const item=snapshots.get(body.accountProfileId).find(x=>x.slot===reply.slot);
      expect(reply.runId).toBe(item.snapshot.runId);
      acknowledged.add(reply.runId);
    }
    await route.fulfill({json:{acknowledged:true}});
  });
  await page.evaluate(async()=>{
    FinizeAuth.assignment={bankAccess:true,householdId:CloudAdapter.importScope()};
    CloudAdapter.isConnected=()=>true;
    CloudAdapter.initialSyncComplete=true;
    CloudAdapter.db={};
    const cloudImports=new Map();
    CloudAdapter.modules={firestore:{
      doc:(_, ...path)=>path,
      getDoc:async path=>{
        const offset=path.indexOf('imports');
        const record=cloudImports.get(path[offset+1]);
        const data=path[offset+2]==='chunks'?record?.chunks[Number(path[offset+3].slice(-4))]:record?.header;
        return {exists:()=>!!data,data:()=>structuredClone(data)};
      }
    }};
    const runtime=FinizeUpdate4Runtime;
    window.p3Counts={commits:0,flushes:0,importReads:0};
    const save=runtime.persistImportDraft, read=runtime.ImportStore.listImports.bind(runtime.ImportStore);
    runtime.persistImportDraft=(...args)=>{p3Counts.commits++;return save(...args);};
    runtime.ImportStore.listImports=(...args)=>{p3Counts.importReads++;return read(...args);};
    runtime.flushImportSync=async root=>{
      p3Counts.flushes++;
      for(const row of await runtime.ImportStore.listSync()){
        const record=await runtime.ImportStore.getImport(row.importId);
        cloudImports.set(row.importId,runtime.buildCloudImportEnvelope(record));
        await runtime.ImportStore.deleteSync(row.id);
      }
      return true;
    };
    window.p3DashboardNode=document.querySelector('[data-p3-outlook-content]');
    idbPerformanceMeter.start('bank');
    window.p3Started=performance.now();
    const observer=new MutationObserver(()=>{
      if(!p3Measures.visible && document.querySelector('[data-p3-action="balance"] strong')?.textContent.includes('1.206,00')){
        p3Measures.visible=Math.round(performance.now()-p3Started);
        observer.disconnect();
      }
    });
    observer.observe(p3DashboardNode,{childList:true,subtree:true,characterData:true});
    window.p3CatchUp=FinizeBank.catchUpBook();
  });
  await expect.poll(()=>release.length).toBe(baseline?1:2);
  if(!baseline){
    await expect(page.locator('[data-p3-action="balance"] strong')).toContainText('1.206,00');
    expect(await page.evaluate(()=>p3Counts.commits)).toBe(0);
    expect(await page.evaluate(()=>state.bankCoverage?.length||0)).toBe(0);
    expect(requests.slice(0,2)).toEqual(['latest','latest']);
  }
  paused=false;
  for(const resolve of release)resolve();
  const result=await page.evaluate(async()=>{
    await p3CatchUp;
    const elapsed=Math.round(performance.now()-p3Started);
    idbPerformanceMeter.stop();
    p3Measures.finished=true;
    await new Promise(resolve=>setTimeout(resolve,0));
    const tasks=p3Measures.longTasks.filter(row=>row.at>=p3Started && row.at<=p3Started+elapsed);
    const meter=idbPerformanceMeter.report('bank');
    const durable=await DataAdapter.readDurableState();
    const sources=durable.transactions.filter(r=>r.recordRole==='bank-source');
    const reads=Object.values(meter.stores).reduce((sum,store)=>sum+(store.methods.get||0)+(store.methods.getAll||0),0);
    return {elapsed,visibleTime:p3Measures.visible,reads,counts:p3Counts,fullSerializations:p3Measures.fullSerializations,
      longTasks:tasks.length,longestTask:Math.max(0,...tasks.map(row=>row.ms)),
      fullReconstructions:meter.spans['storage.assembleState']?.calls||0,
      validations:meter.spans['commit.financialValidation']?.calls||0,recordComparisons:meter.spans['commit.recordsCompared']?.count||0,
      projections:meter.spans['financial.projectionCalls']?.calls||0,graphs:meter.spans['dashboard.graph']?.calls||0,
      tabRenders:meter.spans['ui.activeTabRender']?.calls||0,failure:FinizeBank.lastFailure,
      unchangedDashboard:p3DashboardNode===document.querySelector('[data-p3-outlook-content]'),
      cover:durable.bankCoverage?.length,sources:sources.length,observations:durable.bankBalanceObservations?.length,
      review:sources.every(r=>r.processingStatus==='nakijken')};
  });
  console.log('P3_PAIRED '+JSON.stringify({baseline,requests,ackRequests,acknowledgements:acknowledged.size,...result}));
  expect(result).toMatchObject({cover:14,sources:14,observations:14,review:true,failure:null});
  if(!baseline)expect(result.unchangedDashboard).toBe(true);
  expect(result.counts.commits).toBe(baseline?14:2);
  expect(acknowledged.size).toBe(14);
});

test('Handmatige refresh blijft bruikbaar tijdens wachttijd na mislukte automatische poging',async({page})=>{
 await boot(page);
 await page.route('http://127.0.0.1:4999/bank/auto/next',route=>route.fulfill({
  status:503,contentType:'application/json',body:JSON.stringify({error:'provider-unavailable'})
 }));
 await page.evaluate(async()=>{
  CloudAdapter.initialSyncComplete=true;
  CloudAdapter.isConnected=()=>true;
  FinizeAuth.assignment={bankAccess:true,householdId:CloudAdapter.importScope()};
  await FinizeBank.catchUpBook();
 });
 const sync=page.locator('[data-bank-sync]:visible');
 await expect(sync).toBeEnabled();
 await expect(page.locator('[data-bank-status]:visible')).toContainText('tijdelijk niet bereikbaar');
 await expect(page.locator('[data-bank-status]:visible')).not.toContainText('Automatisch opgehaald');
 const request=page.waitForRequest('http://127.0.0.1:4999/bank/sync');
 await sync.click();
 await request;
 await expect(sync).toBeEnabled();
});
