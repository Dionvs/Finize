const {test,expect}=require('@playwright/test');
const fs=require('fs');const visual=JSON.parse(fs.readFileSync(require('path').join(__dirname,'../fixtures/v50-visual-state.json')));
const fixture={...visual,...require('../helpers/month-end-savings.cjs').fixture({asOf:'2026-11-01',balance:479470})};fixture.planning.spaarpotDezeMaand=0;
fixture.recurringFixedExpenses=[{id:'central-bill',naam:'Synthetische vaste last',bedrag:2500,amountHistory:[{effectiveFrom:'2026-11-01',amount:2500}],financialFor:'gezamenlijk',rekening:'gezamenlijk',begindatum:'2026-11-01',einddatum:'2026-11-30',afschrijfdag:5,frequentieAantal:1,frequentieEenheid:'maanden',actief:true}];
const {normalizeProviderBalances}=require('../../src/import/enable-banking-adapter.mjs');
for(const width of [390,1440])test('P2 central ING balance and forecast '+width,async({page})=>{
 await page.setViewportSize({width,height:1000});await page.clock.setFixedTime(new Date('2026-11-01T21:00:00Z'));await page.route('https://**',r=>r.abort());await page.addInitScript(seed=>localStorage.setItem('finize-budget-planner-v1',JSON.stringify(seed)),fixture);await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
 const scope=await page.evaluate(()=>CloudAdapter.importScope());const observations=normalizeProviderBalances({householdId:scope,accountProfileId:'joint',account:{identificationHash:'synthetic'},fetchedAt:'2026-11-01T20:16:44Z',balances:[{balance_type:'XPCD',balance_amount:{amount:'2364.89',currency:'EUR'},last_change_date_time:'2026-11-01T20:16:43Z'}]},{householdId:scope,accountProfiles:fixture.accountProfiles});
 await page.evaluate(async obs=>{
  await commitChange(()=>{state.bankBalanceObservations=obs;},{throwOnError:true,render:false});
  renderActiveTab();
 },observations);
 await expect(page.locator('.p3-savings-card')).toContainText('2.364,89');await expect(page.locator('.p3-savings-card')).toContainText('XPCD');await expect(page.locator('.p3-savings-amount')).not.toHaveText('—');await expect(page.locator('.p3-chart-stat').first().locator('>span>strong')).not.toHaveText('—');await expect(page.locator('[data-p3-chart] svg')).toBeVisible();await expect(page.locator('[data-p3-buffer-warning]')).toBeVisible();await expect(page.locator('[data-p3-payments]')).not.toBeEmpty();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:'.cache/p2-central/dashboard-'+width+'.png',fullPage:true});
 const before=await page.evaluate(async()=>{const p=await FinizeLiquidity.project({accountProfileId:'joint',asOfDate:'2026-11-01',endDate:'2026-11-30'});return {opening:p.opening.balanceCents,end:p.days.at(-1).cashBalanceCents,occurrence:p.events.find(e=>e.type==='fixed').occurrenceId};});expect(before.opening).toBe(236489);expect(before.end).toBe(-13511);
 await page.evaluate(async occurrence=>{const u=FinizeUpdate4Runtime;const row={id:'included-payment',source:'csv',accountOwner:'gezamenlijk',bankOriginal:{valid:true,bankDate:'2026-11-01',currency:'EUR',amount:-120,description:'Synthetische betaling',accountIdentifier:'NL01JOINT'},processing:{processingDate:'2026-10-31',processedAmount:120,description:'Synthetische betaling',category:'Wonen',budgetOwner:'gezamenlijk',include:true,splits:[],transactionType:'vaste-last',fixedExpenseId:'central-bill',fixedOccurrenceId:occurrence,fixedOccurrenceMonth:'2026-11',fixedAmountMode:'none',advanceMode:'none'}};u.markExplicitlyApproved(row);const batch={id:'synthetic-processed',status:'concept',lifecycle:'active',accountProfileId:'joint',accountOwner:'gezamenlijk',rows:[row],summary:{}};u.updateDraftSummary(batch);
  await commitChange(()=>{
   state.importSummaries.push(u.compactSummary(batch));
   const plan=u.planImportEffects(batch,state);
   if(!plan.ok)throw new Error(JSON.stringify(plan.errors));
   u.applyImportPlan(state,plan);
  },{throwOnError:true,render:false});
  await FinizeUpdate4.importStore.putImport(batch);
  renderActiveTab();},before.occurrence);
 await expect(page.locator('.p3-savings-card')).toContainText('2.364,89');await expect(page.locator('[data-p3-payments]')).not.toContainText('Synthetische vaste last');
 const after=await page.evaluate(async()=>{const p=await FinizeLiquidity.project({accountProfileId:'joint',asOfDate:'2026-11-01',endDate:'2026-11-30'});return {opening:p.opening.balanceCents,end:p.days.at(-1).cashBalanceCents};});expect(after).toEqual({opening:236489,end:236489});
});
