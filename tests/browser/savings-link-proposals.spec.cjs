const {test,expect}=require('@playwright/test'),visual=require('../fixtures/v50-visual-state.json'),{state:fixture}=require('../helpers/package5-fixture.cjs');
test.setTimeout(60000);
async function boot(page,width=390,count=1,income=false){const s=fixture();s.meta.selectedMonth='2026-10';s.monthRecords={};s.accountProfiles[0].identifier='NL91ABNA0417164300';s.accountProfiles[0].accountType='payment';s.accountProfiles[0].status='active';s.transactions=Array.from({length:count},(_,i)=>({id:'receipt-'+i,source:'manual',accountOwner:'gezamenlijk',financialFor:'gezamenlijk',accountProfileId:'joint',date:'2026-10-03',description:'Synthetische ontvangst '+i,amount:6100,accountDelta:6100,transactionType:income?'belastingteruggave':'interne-overboeking',processing:income?{}:{contributionGoalId:'goal',contributionAmount:6100}}));await page.setViewportSize({width,height:1000});await page.clock.setFixedTime(new Date('2026-10-26T12:00:00Z'));await page.route('https://**',r=>r.abort());await page.addInitScript(seed=>{if(!localStorage.getItem('finize-budget-planner-v1'))localStorage.setItem('finize-budget-planner-v1',JSON.stringify(seed));},{...visual,...s});await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);await page.evaluate(async()=>{const u=FinizeUpdate4Runtime,b=u.createImportDraft({id:'synthetic-saving-proposal',text:'Datum;Omschrijving;Rekening;Bedrag\n2026-10-04;Synthetische spaarstorting;NL91ABNA0417164300;-6100',profiles:state.accountProfiles,today:'2026-10-26'});Object.assign(b.rows[0].processing,{transactionType:'sparen',category:'Sparen',budgetOwner:'gezamenlijk',savingsGoalId:'goal',advanceMode:'none'});await u.persistImportDraft(window,b,{syncCloud:false});window.__savingDraft=await u.beginImportEditor(window,b);u.testRenderDraftModal(window,__savingDraft);document.querySelectorAll('.u4-section').forEach(d=>d.open=true);});await page.locator('[data-u4-focus-open]').first().click();}
for(const width of [390,1440])test('saving proposal remains a draft until explicit approval and survives reload '+width,async({page})=>{
 await boot(page,width);const before=await page.evaluate(()=>JSON.stringify(state));await expect(page.locator('[data-u4-link-saving]')).toHaveCount(1);await page.locator('[data-u4-dismiss-saving]').click();await expect(page.locator('[data-u4-link-saving]')).toHaveCount(0);expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);await page.reload();await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);await page.evaluate(()=>FinizeUpdate4.openImportDetails('synthetic-saving-proposal'));await page.locator('[data-u4-focus-open]').first().click();await expect(page.locator('[data-u4-link-saving]')).toHaveCount(1);await page.locator('[data-u4-link-saving]').click();await expect(page.locator('[data-u4-field="savingsContributionId"]')).toHaveValue('receipt-0');await expect(page.locator('[data-u4-save-status]')).toContainText('Koppeling lokaal bewaard');expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);await page.reload();await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);await page.evaluate(()=>FinizeUpdate4.openImportDetails('synthetic-saving-proposal'));await page.locator('[data-u4-focus-open]').first().click();await expect(page.locator('[data-u4-field="savingsContributionId"]')).toHaveValue('receipt-0');expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);await page.locator('[data-u4-approve]').click();
 if(width<768){
  await expect(page.locator('#u4ImportModalRoot')).toBeHidden();
  await expect(page.locator('[data-ledger-add]:visible')).toBeVisible();
 }
 await expect.poll(()=>page.evaluate(()=>FinizeTransactions.effects().filter(p=>p.effects.existingCapitalDeposit===6100).length)).toBe(1);const checked=await page.evaluate(()=>({income:FinizeTransactions.forecast('2026-10').household.income,deposit:FinizeTransactions.effects().find(p=>p.effects.existingCapitalDeposit===6100).effects.savingsDeposit,bankOriginal:JSON.stringify(state.transactions.find(t=>t.transactionType==='sparen').bankOriginal)}));await page.reload();await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
 if(width<768){
  await expect(page.getByRole('button',{name:/Synthetische Spaarstorting Sparen/i})).toHaveCount(1);
  await page.evaluate(()=>window.__finizeLoadFinancialBook());
 }
 expect(await page.evaluate(()=>FinizeTransactions.effects().filter(p=>p.effects.existingCapitalDeposit===6100).length)).toBe(1);expect(checked.deposit).toBe(6100);expect(checked.income).toBe(5000);
});
test('equal incoming amounts require a choice; income links keep their administrative meaning',async({page})=>{
 await boot(page,390,2,true);await expect(page.locator('[data-u4-link-saving]')).toHaveCount(2);expect(await page.evaluate(()=>__savingDraft.rows[0].processing.savingsContributionId||'')).toBe('');await page.locator('[data-u4-link-saving="receipt-1"]').click();await page.locator('[data-u4-approve]').click();await expect.poll(()=>page.evaluate(()=>FinizeTransactions.effects().filter(p=>p.savingsContribution?.kind==='income').length)).toBe(1);expect(await page.evaluate(()=>FinizeTransactions.effects().some(p=>p.effects.existingCapitalDeposit>0))).toBe(false);
});

test('savings editor uses the verified row month in partial history and still rejects missing proof',async({page})=>{
 await boot(page);
 const result=await page.evaluate(()=>{
   const before=JSON.stringify(state),u=FinizeUpdate4Runtime;
   state.__finizePartialHistory=true;state.verifiedPeriods=['2026-10'];state.__finizePeriodContext={periods:[{month:'2026-10'}]};
   try{
     u.testRenderDraftModal(window,__savingDraft);
     const links=document.querySelectorAll('[data-u4-link-saving]').length;
     state.verifiedPeriods=[];
     let missingCode='';try{u.testRenderDraftModal(window,__savingDraft);}catch(error){missingCode=error.code;}
     return {links,missingCode,approved:__savingDraft.rows[0].approvalSource};
   }finally{delete state.__finizePartialHistory;delete state.verifiedPeriods;delete state.__finizePeriodContext;if(JSON.stringify(state)!==before)throw Error('Financial state changed while rendering');}
 });
 expect(result).toEqual({links:1,missingCode:'period-incomplete',approved:''});
});
