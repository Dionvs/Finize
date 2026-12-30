const {openAccount}=require('./helpers/v118-ux-fixture.cjs');
const {test,expect}=require('@playwright/test'),visual=require('../fixtures/v50-visual-state.json'),{fixture}=require('../helpers/personal-month-summary-fixture.cjs');
test.setTimeout(60000);
async function boot(page,width=390,owner='dion',settings){await page.setViewportSize({width,height:1000});await page.clock.setFixedTime(new Date('2026-10-26T12:00:00Z'));await page.route('https://**',r=>r.abort());await page.addInitScript(seed=>{if(!localStorage.getItem('finize-budget-planner-v1'))localStorage.setItem('finize-budget-planner-v1',JSON.stringify(seed));},{...visual,...fixture(owner,settings)});await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);await openAccount(page,owner);
 if(width<768){
  const before=await capture(page);
  await page.locator('#bottomNav [data-tab="spaardoelen"]').click();
  const goal=page.locator(`.savings-goals[data-goal-owner="${owner}"] [data-goal-id="personal-goal"]`).first();
  await expect(goal).toContainText('Synthetische buffer');
  await expect(goal).toContainText(settings?.withdrawal===0?'1.000,00':'700,00');
  expect(await capture(page)).toEqual(before);
  // Only the wide account overview offers the explicit one-time copy.
  await page.setViewportSize({width:1024,height:1000});
  await openAccount(page,owner);
 }
}
const card=(page,width,owner)=>page.locator(`#tab-${owner} .overview-kpi-row [data-personal-kpi="saving"]`);
const edit=(page,owner)=>page.locator(`#tab-${owner} .u5-joint-goals-preview [data-personal-saving-edit="${owner}"]`);
const capture=page=>page.evaluate(()=>JSON.stringify({transactions:state.transactions,ledger:state.savingsGoalLedger,months:state.monthRecords,profiles:state.accountProfiles,distribution:state.planning.verdeling,incomes:state.incomeDefaultsHistory}));
for(const [width,owner]of [[320,'dion'],[390,'dion'],[430,'dara'],[1440,'dara']])test('personal month formula and explicit savings copy preserve source state '+owner+' '+width,async({page},info)=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await boot(page,width,owner);const before=await capture(page),allBefore=await page.evaluate(()=>JSON.stringify(state));
 await expect(card(page,width,owner)).toContainText('395,00');await expect(card(page,width,owner)).toContainText('Inkomen en teruggaven');await expect(edit(page,owner)).toContainText('42,50');
 await edit(page,owner).click();await expect(page.locator('.income-sheet-readonly')).toContainText('395,00');await expect(page.locator('#personalSavingInput')).toHaveValue('42.5');await expect(page.locator('#incomeEditModal')).toContainText('eenmalig');await page.locator('#btnCancelPersonalSaving').click();expect(await page.evaluate(()=>JSON.stringify(state))).toBe(allBefore);
 await edit(page,owner).click();await page.locator('#btnUseAutomaticSaving').click();await expect(edit(page,owner)).toContainText('395,00');await expect(card(page,width,owner)).toContainText('395,00');expect(await capture(page)).toBe(before);
 await page.reload();await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);await page.locator(`[data-tab="${owner}"]:visible`).first().click();await expect(edit(page,owner)).toContainText('395,00');
 await edit(page,owner).click();await page.locator('#personalSavingInput').fill('12.34');await page.locator('#btnSavePersonalSaving').click();await expect(edit(page,owner)).toContainText('12,34');await expect(card(page,width,owner)).toContainText('395,00');expect(await capture(page)).toBe(before);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);expect(errors).toEqual([]);await page.screenshot({path:info.outputPath('personal-month-'+width+'.png')});
});
test('negative remaining stays visible while explicit copy and manual zero save zero',async({page})=>{
 await boot(page,390,'dion',{expense:800,refund:0,withdrawal:0});await expect(card(page,390,'dion')).toContainText('250,00');await edit(page,'dion').click();await expect(page.locator('.income-sheet-readonly')).toContainText('-€ 250,00');await page.locator('#btnUseAutomaticSaving').click();await expect.poll(()=>page.evaluate(()=>state.monthlySavingOverrides['2026-10'].dion)).toBe(0);await edit(page,'dion').click();await page.locator('#personalSavingInput').fill('0');await page.locator('#btnSavePersonalSaving').click();expect(await page.evaluate(()=>Object.hasOwn(state.monthlySavingOverrides['2026-10'],'dion'))).toBe(true);
});
test('later financial change updates remaining without automatically changing the copied savings amount',async({page})=>{
 await boot(page);await edit(page,'dion').click();await page.locator('#btnUseAutomaticSaving').click();await expect(edit(page,'dion')).toContainText('395,00');await expect(page.locator('#incomeEditModal')).not.toHaveClass(/open/);await page.evaluate(async()=>{await commitChange(s=>{s.monthlyRefundOverrides=s.monthlyRefundOverrides||{};s.monthlyRefundOverrides['2026-10']={dion:10};},{render:true,throwOnError:true});renderActiveTab();});expect(await page.evaluate(()=>state.monthlySavingOverrides['2026-10'].dion)).toBe(395);await expect(card(page,390,'dion')).not.toContainText('395,00');
});
test('failed durable savings copy keeps the modal, prior override and source records',async({page})=>{
 await boot(page);const before=await capture(page);await edit(page,'dion').click();await page.evaluate(()=>{const put=IDBObjectStore.prototype.put;window.__restorePut=()=>{IDBObjectStore.prototype.put=put;};IDBObjectStore.prototype.put=function(record,...args){if(this.name==='financialHead'){this.transaction.abort();throw new DOMException('Synthetic savings quota','QuotaExceededError');}return put.call(this,record,...args);};});
 await page.locator('#btnUseAutomaticSaving').click();await expect(page.locator('#saveStatus')).toContainText('mislukt');await expect(page.locator('#incomeEditModal')).toHaveClass(/open/);expect(await page.evaluate(()=>state.monthlySavingOverrides['2026-10'].dion)).toBe(42.5);expect(await capture(page)).toBe(before);await page.evaluate(()=>__restorePut());await page.locator('#btnCancelPersonalSaving').click();
 await page.reload();await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
 await page.evaluate(()=>window.__finizeLoadFinancialBook());
 expect(await page.evaluate(()=>state.monthlySavingOverrides['2026-10'].dion)).toBe(42.5);
});
test('asynchronous confirmation keeps the prior amount until durable save completes',async({page})=>{
 await boot(page);await edit(page,'dion').click();await page.evaluate(()=>{const save=DataAdapter.save.bind(DataAdapter);DataAdapter.save=async(...args)=>{window.__saveWaiting=true;await new Promise(resolve=>{window.__releaseSaving=resolve;});return save(...args);};});await page.locator('#btnUseAutomaticSaving').click();await expect.poll(()=>page.evaluate(()=>!!window.__saveWaiting)).toBe(true);expect(await page.evaluate(()=>state.monthlySavingOverrides['2026-10'].dion)).toBe(42.5);await expect(page.locator('#incomeEditModal')).toHaveClass(/open/);await page.evaluate(()=>__releaseSaving());await expect(page.locator('#incomeEditModal')).not.toHaveClass(/open/);await expect(edit(page,'dion')).toContainText('395,00');
});
