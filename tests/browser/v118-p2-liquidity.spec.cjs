const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path');
const {markManualTransaction}=require('../../src/core/transaction-model.mjs');
const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'../fixtures/v50-visual-state.json'),'utf8'));
test.setTimeout(60000);test.use({actionTimeout:7000});
async function boot(page,width=390,owner=null,proposal=false){
 await page.setViewportSize({width,height:900});await page.clock.setFixedTime(new Date('2026-10-14T12:00:00Z'));
 await page.route('https://www.gstatic.com/**',route=>route.abort());await page.route('https://firestore.googleapis.com/**',route=>route.abort());
 const seed=structuredClone(fixture);
 if(owner)seed.monthlyBudgets=Object.fromEntries(['2026-07','2026-08','2026-09'].map(month=>[month,{[owner+'Variabel']:[{id:'early-budget',post:'Variabel',bedrag:500}]}]));
 if(proposal){
  seed.meta.selectedMonth='2026-10';seed.monthlyBudgets={};seed.budgetDefaultsHistory={gezamenlijk:[{effectiveFrom:'0000-01',rows:[{id:'early-budget',post:'Boodschappen',bedrag:500}]}],dion:[],dara:[]};
  seed.transactions=['2026-07','2026-08','2026-09'].flatMap((month,i)=>[
   markManualTransaction({id:'expense-'+month,date:month+'-02',transactionType:'uitgave',accountProfileId:'p2-joint',accountOwner:'gezamenlijk',budgetOwner:'gezamenlijk',category:'Boodschappen',amount:50+i*50},'gezamenlijk'),
   markManualTransaction({id:'salary-'+month,date:month+'-05',transactionType:'salaris',accountProfileId:'p2-joint',accountOwner:'gezamenlijk',budgetOwner:'dion',salaryPersonId:'dion',category:'Salaris',amount:2000},'gezamenlijk')
  ]);
 }
 await page.addInitScript(({seed,owner,proposal})=>{if(!localStorage.getItem('finize-budget-planner-v1'))localStorage.setItem('finize-budget-planner-v1',JSON.stringify({...seed,accountProfiles:[{id:'p2-joint',name:'Gezamenlijk betalen',accountOwner:owner||'gezamenlijk',accountType:'payment',identifier:'NL91ABNA0417164300',status:'active',...(proposal?{liquidity:{version:1,primaryForOwner:true,bufferCents:20000,salaryDays:{dion:5}}}:{})}]}));},{seed,owner,proposal});
 await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);await openSettings(page);await expect(page.locator('[data-liquidity-form]')).toBeVisible();
}
async function openSettings(page){
 await page.evaluate(()=>openBankAccountDetails('p2-joint'));
 if(page.viewportSize().width<768)await page.locator('[data-open-liquidity]').click();
}
async function extra(page){
 if(page.viewportSize().width<768)await page.locator('[data-liquidity-form] .u2-editor-details summary').click();
}
async function fill(page){await extra(page);await page.locator('[name="primaryForOwner"]').check();await expect(page.locator('[name="buffer"]')).toHaveValue('200');await page.locator('[name="buffer"]').fill('275.50');await page.locator('[data-income-person]').selectOption('dion');await page.locator('[data-income-day]').selectOption('25');await page.locator('[data-income-add]').click();await page.locator('[data-income-person]').last().selectOption('dara');await page.locator('[data-income-day]').last().selectOption('27');}
const submit=page=>page.locator('[data-liquidity-form] button[type="submit"]').click();
const saved=page=>expect.poll(()=>page.evaluate(()=>state.accountProfiles[0].liquidity?.bufferCents)).toBe(27550);
for(const width of [1440,390])for(const owner of ['gezamenlijk','dion'])test(`Budget vóór inkomen ${owner} ${width}px opslaan, melding en maandhistorie`,async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await boot(page,width,owner);
 const input=page.locator('[name="budgetBeforeIncome"]');await expect(input).toHaveValue('0');
 await extra(page);await page.locator('[name="primaryForOwner"]').check();
 await input.fill('-1');await submit(page);expect(await page.evaluate(()=>state.accountProfiles[0].liquidity)).toBeUndefined();
 await input.fill('500.01');await submit(page);await expect(page.locator('#budget-before-income-error')).toContainText('hoger dan het variabele maandbudget');
 expect(await page.evaluate(()=>state.accountProfiles[0].liquidity)).toBeUndefined();
 const bufferBox=await page.locator('[name="buffer"]').boundingBox(),budgetBox=await input.boundingBox();expect(budgetBox.y).toBeGreaterThan(bufferBox.y+bufferBox.height);expect(budgetBox.width).toBe(bufferBox.width);
 await input.fill('123.45');await expect(page.locator('#budget-before-income-error')).toBeHidden();await submit(page);
 await expect.poll(()=>page.evaluate(()=>state.accountProfiles[0].liquidity?.budgetBeforeIncomeHistory)).toEqual([{effectiveFrom:'2026-07',amountCents:12345}]);
 await page.reload();await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);await openSettings(page);await expect(input).toHaveValue('123.45');
 if(width<768)await page.locator('[data-liquidity-form] .overlay-header button').click();
 if(width<768)await page.locator('#bottomNav [data-tab=dashboard]').click();
 await page.locator('#monthPickerButton').click();await page.locator('[data-month-value="2026-08"]').click();await openSettings(page);await expect(input).toHaveValue('123.45');
 await input.fill('200');await submit(page);await expect.poll(()=>page.evaluate(()=>state.accountProfiles[0].liquidity?.budgetBeforeIncomeHistory)).toEqual([
  {effectiveFrom:'2026-07',amountCents:12345},{effectiveFrom:'2026-08',amountCents:20000}
 ]);
 if(width<768)await page.locator('#bottomNav [data-tab=dashboard]').click();
 await page.locator('#monthPickerButton').click();await page.locator('[data-month-value="2026-07"]').click();await openSettings(page);await expect(input).toHaveValue('123.45');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);
 fs.mkdirSync(path.join(__dirname,'../../.cache/budget-before-income'),{recursive:true});
 await page.locator('[name="buffer"]').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(__dirname,`../../.cache/budget-before-income/${owner}-${width}.png`)});
});
for(const width of [1440,390,320])test(`P2 ${width}px instellingen opslaan herladen en gedeelde pure uitkomst`,async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await boot(page,width);
 const before=await page.evaluate(()=>({forecast:FinizeTransactions.forecast('2026-10'),transactions:state.transactions,checkpoints:state.balanceCheckpoints||[]}));
 await fill(page);await submit(page);await saved(page);if(width<768)await expect(page.locator('[data-open-liquidity]')).toBeEnabled();
 else await expect(page.locator('[data-liquidity-form] button[type="submit"]')).toBeEnabled();
 const after=await page.evaluate(()=>({forecast:FinizeTransactions.forecast('2026-10'),transactions:state.transactions,checkpoints:state.balanceCheckpoints||[]}));expect(after).toEqual(before);
 await page.reload();await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);await openSettings(page);await expect(page.locator('[name="buffer"]')).toHaveValue('275.5');await expect(page.locator('[name="salary-dara"]')).toHaveValue('27');
 if(width<768)await page.locator('[data-liquidity-form] .overlay-header button').click();
 await page.locator('[data-balance-add]').click();await page.locator('[data-balance-amount]').fill('1000');await page.locator('[data-balance-date]').fill('2026-10-14');await page.locator('[data-balance-check]').click();await page.locator('[data-balance-confirm]').click();await expect(page.locator('[data-balance-value]')).toContainText('1.000,00');
 const result=await page.evaluate(async()=>{const before=JSON.stringify(state),options={accountProfileId:'p2-joint',asOfDate:'2026-10-14',imports:await FinizeUpdate4.importStore.listImports()},a=FinizeLiquidity.select(options),b=await FinizeLiquidity.project(options),{externalCurrentBalance,forecastNotice,...projection}=b;return {currentSource:externalCurrentBalance.source,currentBalance:externalCurrentBalance.balanceCents,forecastNotice,same:JSON.stringify(a)===JSON.stringify(projection),unchanged:before===JSON.stringify(state),opening:a.opening.balanceCents,buffer:a.bufferCents,horizon:a.horizon.endDate};});
 expect(result).toEqual({currentSource:'reconstruction',currentBalance:100000,forecastNotice:null,same:true,unchanged:true,opening:100000,buffer:27550,horizon:'2026-10-24'});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);
 fs.mkdirSync(path.join(__dirname,'../../.cache/v118-p2'),{recursive:true});await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:path.join(__dirname,`../../.cache/v118-p2/settings-${width}.png`),fullPage:true});
});
test('P2 IndexedDB abort bewaart eerdere instellingen en opnieuw proberen is atomair',async({page})=>{
 await boot(page);const before=await page.evaluate(()=>JSON.stringify(state.accountProfiles));await fill(page);
 await page.evaluate(()=>{const original=IDBObjectStore.prototype.put;window.__restore=()=>IDBObjectStore.prototype.put=original;IDBObjectStore.prototype.put=function(value,...args){if(this.name==='financialRecords'&&value.collection==='accountProfiles'){this.transaction.abort();throw new DOMException('P2 opslagtest','QuotaExceededError');}return original.call(this,value,...args);};});
 await submit(page);await expect(page.locator('[data-liquidity-error]')).not.toBeEmpty();expect(await page.evaluate(()=>JSON.stringify(state.accountProfiles))).toBe(before);expect(await page.evaluate(async()=>JSON.stringify((await DataAdapter.readDurableState()).accountProfiles))).toBe(before);
 await page.evaluate(()=>__restore());await submit(page);await saved(page);
});
test('P2 verloren ontvangstbevestiging herstelt instellingen zonder voortijdig zichtbaar maken',async({page})=>{
 await boot(page);await fill(page);await page.evaluate(()=>{const store=DataAdapter.store(),original=store.commit;store.commit=async function(...args){await new Promise(resolve=>window.__release=resolve);await original.apply(this,args);store.commit=original;throw new Error('Verloren bevestiging P2');};});
 await submit(page);await page.waitForFunction(()=>window.__release);expect(await page.evaluate(()=>state.accountProfiles[0].liquidity)).toBeUndefined();await expect(page.locator('[data-liquidity-form] button[type="submit"]')).toBeDisabled();await page.evaluate(()=>__release());await saved(page);
});
test('P2 cloudconflict bewaart instellingen en keuze overleeft herladen',async({page})=>{
 await boot(page);await fill(page);await submit(page);await saved(page);
 const result=await page.evaluate(async()=>{const remote=structuredClone(state);remote.accountProfiles[0].liquidity.bufferCents=30000;remote.meta.revision++;let code;try{await CloudAdapter.acceptRemote({syncVersion:1,state:remote},remote,'');}catch(e){code=e.code;}const journal=await FinizeUpdate4.importStore.getJournal('conflict-account-profiles');return {code,local:journal.localChoice.state.accountProfiles[0].liquidity.bufferCents,remote:journal.cloudChoice.state.accountProfiles[0].liquidity.bufferCents};});
 expect(result).toEqual({code:'finize/cloud-conflict',local:27550,remote:30000});await page.reload();await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);expect(await page.evaluate(()=>state.accountProfiles[0].liquidity.bufferCents)).toBe(27550);
});
test('P2 native validatie en verouderde invoer beschermen gehele instelling',async({page})=>{
 await boot(page);await fill(page);await page.locator('[name="buffer"]').fill('-1');await submit(page);expect(await page.evaluate(()=>state.accountProfiles[0].liquidity)).toBeUndefined();await page.locator('[name="buffer"]').fill('275.50');
 await page.evaluate(async()=>{const p=structuredClone(state.accountProfiles[0]);await FinizeAccountsSave({type:'update',id:p.id,expectedProfile:p,values:{...p,name:'Andere naam'},operationId:'other-change',createdAt:'2026-10-14T12:00:00Z'});});await submit(page);await expect(page.locator('[data-liquidity-error]')).toContainText('intussen gewijzigd');await expect(page.locator('[name="salary-dion"]')).toHaveValue('25');expect(await page.evaluate(()=>state.accountProfiles[0].liquidity)).toBeUndefined();
});

for(const width of [390,1440])test(`F02 slim voorstel invullen, weigeren en opslaan op ${width}px`,async({page})=>{
 const errors=[];page.on('pageerror',error=>errors.push(error.message));await boot(page,width,null,true);
 const proposal=page.locator('[data-budget-proposal]');await expect(proposal).toContainText('€ 100,00');
 await page.evaluate(()=>document.querySelector('#tabs [data-tab=dashboard]').click());
 const notice=page.locator('[data-p3-budget-proposal]');await expect(notice).toBeVisible();await expect(notice).toContainText('€ 100,00');
 fs.mkdirSync(path.join(__dirname,'../../.cache/f02'),{recursive:true});await notice.screenshot({path:path.join(__dirname,`../../.cache/f02/notice-${width}.png`)});
 await notice.getByRole('button',{name:'Niet nu'}).click();await expect(notice).toBeHidden();
 await openSettings(page);await expect(proposal).toContainText('€ 100,00');
 await proposal.screenshot({path:path.join(__dirname,`../../.cache/f02/settings-${width}.png`)});
 const initial=await page.evaluate(()=>JSON.stringify(state.accountProfiles));
 if(width<768){
   await proposal.getByRole('button',{name:'Aanpassen'}).click();
   await page.locator('[data-budget-use]').click();
 }else await proposal.getByRole('button',{name:'Gebruik voorstel'}).click();
 const input=page.locator('[name="budgetBeforeIncome"]');await expect(input).toHaveValue('100');
 expect(await page.evaluate(()=>JSON.stringify(state.accountProfiles))).toBe(initial);
 await input.fill('110');await submit(page);
 await expect.poll(()=>page.evaluate(()=>state.accountProfiles[0].liquidity.budgetBeforeIncomeHistory)).toEqual([{effectiveFrom:'2026-10',amountCents:11000}]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(errors).toEqual([]);
});

test('Mobiel voorstel afwijzen, aanpassen, annuleren en opslaan op 320px',async({page})=>{
 await boot(page,320,null,true);
 const initial=await page.evaluate(()=>JSON.stringify(state.accountProfiles));
 const form=page.locator('[data-liquidity-form]');
 const adjust=form.locator('[data-budget-adjust]');
 const value=form.locator('[name=budgetBeforeIncome]');
 const sheet=page.locator('dialog.form-sheet');
 await expect(form.locator('[data-income-day]').first()).toBeHidden();
 await expect(value).toHaveValue('0');
 await adjust.click();
 await sheet.locator('[data-budget-reject]').click();
 await expect(sheet).toHaveCount(0);
 await expect(value).toHaveValue('0');
 await expect(form.locator('[data-budget-proposal-status]')).toContainText('verborgen');
 await adjust.click();
 await sheet.locator('[name=proposal]').fill('-1');
 await sheet.locator('[data-budget-use]').click();
 await expect(sheet).toBeVisible();
 await sheet.locator('[name=proposal]').fill('90.25');
 await sheet.locator('[data-budget-use]').click();
 await expect(value).toHaveValue('90.25');
 expect(await page.evaluate(()=>JSON.stringify(state.accountProfiles))).toBe(initial);
 page.once('dialog',d=>d.accept());
 await form.getByRole('button',{name:'Annuleren'}).click();
 await expect(form).toHaveCount(0);
 await page.locator('[data-open-liquidity]').click();
 await expect(value).toHaveValue('0');
 await adjust.click();
 await sheet.locator('[name=proposal]').fill('90.25');
 await sheet.locator('[data-budget-use]').click();
 await submit(page);
 await expect(form).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>state.accountProfiles[0].liquidity.budgetBeforeIncomeHistory)).toEqual([{effectiveFrom:'2026-10',amountCents:9025}]);
});
