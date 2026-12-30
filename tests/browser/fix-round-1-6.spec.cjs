const {test,expect}=require('@playwright/test'),fs=require('node:fs'),path=require('node:path');
const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'../fixtures/v50-visual-state.json'),'utf8'));
fixture.meta.selectedMonth='2026-10';
async function boot(page,width){const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});page.on('dialog',d=>d.accept());await page.setViewportSize({width,height:1000});await page.clock.setFixedTime(new Date('2026-10-06T12:00:00Z'));await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await page.addInitScript(s=>{if(!localStorage.getItem('finize-budget-planner-v1'))localStorage.setItem('finize-budget-planner-v1',JSON.stringify(s));},fixture);await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);await page.evaluate(()=>commitChange(()=>{state.meta.selectedMonth='2026-10';state.monthRecords={};state.transactions=[];state.recurringFixedExpenses=[{id:'fix-mortgage',naam:'Hypotheek',categorie:'Wonen',bedrag:100,financialFor:'gezamenlijk',rekening:'gezamenlijk',begindatum:'2026-01-01',actief:true,frequentieAantal:1,frequentieEenheid:'maanden',amountHistory:[{effectiveFrom:'2026-01-01',amount:100}]}];state.importSummaries=[];state.activeImportId='';state.manualTransactionReplacements=[];state.internalTransferPairs=[];state.advanceLedger=[];state.advanceRepayments=[];state.savingsCoverageAllocations=[];state.accountProfiles=[{id:'fix-joint',accountOwner:'gezamenlijk',identifier:'NL91ABNA0417164300',name:'Gezamenlijk',accountType:'payment',status:'active'}];state.budgetDefaultsHistory=Object.fromEntries(['gezamenlijk','dion','dara'].map(owner=>[owner,[{effectiveFrom:'0000-01',rows:[{id:owner+'-clothing',post:'Kleding',bedrag:300}]}]]));state.spaardoelen=Object.fromEntries(['gezamenlijk','dion','dara'].map(owner=>[owner,[{id:'fix-goal-'+owner,naam:'Buffer '+owner,doelbedrag:4000,algespaard:2000,vasteInleg:25,favoriet:true,doeldatum:'2027-10-01'}]]));state.savingsGoalLedger=['gezamenlijk','dion','dara'].map(owner=>({id:'fix-opening-'+owner,goalId:'fix-goal-'+owner,source:'legacy-opening',effectiveAmount:2000,active:true}));}));await page.evaluate(()=>renderActiveTab());return errors;}
const {openAccount}=require('./helpers/v118-ux-fixture.cjs');
async function nav(page,owner){
  await page.evaluate(owner=>document.querySelector(`#tabs [data-tab="${owner}"]`).click(),owner);
}
async function mobileGoal(page,owner){
  await openAccount(page,owner);
  await page.locator('#bottomNav [data-tab="spaardoelen"]').click();
  const goal=page.locator(`.savings-goals[data-goal-owner="${owner}"] .p3-favorite[data-goal-id="fix-goal-${owner}"]`);
  await expect(goal).toBeVisible();
  await expect(goal).toContainText('Buffer '+owner);
  await expect(goal).toContainText('2.000,00');
  await expect(page.locator('.savings-goals:visible')).toHaveCount(1);
  expect(await goal.evaluate(e=>e.getBoundingClientRect().right<=innerWidth+1&&document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await goal.click();
  const dialog=page.getByRole('dialog',{name:'Spaardoel bewerken'});
  await expect(dialog.locator('#goalEditTarget')).toHaveValue(/^4000([.,]00?)?$/);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
}
async function assertTableFits(table,width){
 const wrap=table.locator('..');
 expect(await wrap.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);expect(await table.evaluate(el=>el.getBoundingClientRect().right<=el.parentElement.getBoundingClientRect().right+1)).toBe(true);
 expect(await table.page().evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
}
async function chooseFamily(card,family){
  const field=card.locator('[data-u4-family]');
  if(card.page().viewportSize().width>=768)return field.selectOption(family);
  const choices=card.locator('.tx-choices');
  const label={uitgave:'Uitgave',sparen:'Overboeking',terugbetaling:'Meer'}[family];
  await choices.getByRole('button',{name:label,exact:true}).click();
  if(family==='terugbetaling')await choices.getByRole('button',{name:'Terugbetaling',exact:true}).click();
  await expect(field).toHaveValue(family);
}
async function resumeApproved(page,id){
  if(page.viewportSize().width>=768)return;
  await expect(page.locator('#u4ImportModalRoot')).not.toHaveClass(/open/);
  await expect(page.locator('.active .ledger-list')).toBeVisible();
  await page.evaluate(id=>FinizeUpdate4.openImportDetails(id),id);
  await expect(page.locator('#u4ImportModalRoot')).toHaveClass(/open/);
}
async function openNextRow(page,id){const back=page.locator('.u4-focus-row [data-u4-focus-back]');if(await back.isVisible())await back.click();await page.locator(`[data-u4-row="${id}"] [data-u4-focus-open]`).click();}
async function capture(page){return page.evaluate(()=>({state:JSON.stringify(state),forecast:FinizeTransactions.forecast('2026-10'),effects:FinizeTransactions.effects()}));}
for(const width of [390,768,1280,1440])test(`joint month KPI and goal table fit ${width}`,async({page})=>{
 const errors=await boot(page,width),before=await capture(page);
 for(const owner of ['gezamenlijk','dion','dara']){
  if(width<768){await mobileGoal(page,owner);continue;}
  await nav(page,owner);
  const table=page.locator(`#tab-${owner} .u5-joint-goals-preview .goal-table:visible`);
  await expect(table).toBeVisible();await expect(table.locator('thead th')).toHaveCount(10);
  await expect(table.locator('tfoot')).toContainText('Totaal');
  await assertTableFits(table,width);
  await expect(page.locator(`#tab-${owner} .u5-joint-goals-preview :is([data-saving-edit],[data-personal-saving-edit]):visible`)).toBeVisible();
  await evidence(page,`fit-goals-${owner}-${width}`);
 }
 expect(await capture(page)).toEqual(before);expect(errors).toEqual([]);
});
async function evidence(page,name){if(process.env.FINIZE_FIX_EVIDENCE){fs.mkdirSync(process.env.FINIZE_FIX_EVIDENCE,{recursive:true});await page.screenshot({path:path.join(process.env.FINIZE_FIX_EVIDENCE,name+'.png'),fullPage:true});}}
async function batch(page,{count=3,amount=-100,date='2026-09-17',id='fix-editor',matchCount=0}={}){const ids=await page.evaluate(async args=>{const u=FinizeUpdate4Runtime,b=u.createImportDraft({id:args.id,text:'Datum;Omschrijving;Rekening;Bedrag\n'+Array.from({length:args.count},(_,i)=>`${args.date};${i<args.matchCount?'Matched merchant':'Fix row '+i};NL91ABNA0417164300;${args.amount}`).join('\n'),profiles:state.accountProfiles,today:'2026-10-06'});for(const r of b.rows)Object.assign(r.processing,{category:'Kleding',transactionType:'uitgave',budgetOwner:'gezamenlijk',advanceMode:'none'});await u.persistImportDraft(window,b,{syncCloud:false});window.__fixDraft=await u.beginImportEditor(window,b);u.testRenderDraftModal(window,__fixDraft);document.querySelectorAll('.u4-section').forEach(d=>d.open=true);window.__fixCommits=0;const commit=window.commitChange;window.commitChange=(...args)=>{window.__fixCommits++;return commit(...args);};return b.rows.map(r=>r.id);},{count,amount,date,id,matchCount});await page.locator('[data-u4-view-month]').selectOption(date.slice(0,7));await page.locator(`[data-u4-row="${ids[0]}"] [data-u4-focus-open]`).click();return ids;}
for(const width of [390,1440]){
 test(`F1/F2 personal KPI, account tables, edit accessibility and no financial writes ${width}`,async({page})=>{const errors=await boot(page,width),before=await capture(page);for(const owner of ['gezamenlijk','dion','dara']){
 if(width<768){await mobileGoal(page,owner);continue;}
 await nav(page,owner);const table=page.locator(`#tab-${owner} .u5-joint-goals-preview .goal-table`);await expect(table).toBeVisible();await expect(table.locator('thead th')).toHaveCount(10);await expect(table.locator('tfoot')).toContainText('Totaal');await assertTableFits(table,width);if(owner!=='gezamenlijk'){const card=page.locator(`#tab-${owner} ${width<768?'[data-personal-kpi-mobile="saving"]':'.overview-kpi-row [data-kpi-id="saving"]'}`);const expected=await page.evaluate(owner=>((n)=>`${n<0?'-':''}€ ${Math.abs(n).toLocaleString('nl-NL',{minimumFractionDigits:2,maximumFractionDigits:2})}`)((()=>{const r=document.querySelector('#tab-'+owner),parse=t=>Number(t.replace(/[^0-9,.-]/g,'').replaceAll('.','').replace(',','.'));const value=(key,mobile)=>{const node=r.querySelector('[data-personal-kpi='+key+'] .metric-value')||r.querySelector('[data-personal-kpi-mobile='+mobile+'] .mobile-kpi-value')||r.querySelector((key==='fixed'?'.joint-fixed-costs-card':'.joint-variable-card')+' .mobile-kpi-value')||r.querySelector(key==='income'?'.mt-income strong':key==='fixed'?'.fixed-payment-amounts > span:nth-child(2)':'.mt-kpi:has(.mt-budget-total) strong');if(!node)throw Error('Missing KPI '+key);return parse(node.textContent.split('/')[0]);};const income=value('income','income'),fixed=value('fixed','fixed'),used=value('variable','variable');return Math.round((income-fixed-used)*100)/100;})()),owner);if(await card.count())await expect(card).toContainText(expected);else await expect(page.locator(`#tab-${owner} .overview-kpi-row`)).toContainText(expected);await expect(page.locator(`#tab-${owner}`)).toContainText('Inkomen en teruggaven − vaste lasten − gebruikt budget');}await evidence(page,`fix-account-${owner}-${width}`);const edit=page.locator(`#tab-${owner} .u5-joint-goals-preview [${owner==='gezamenlijk'?'data-saving-edit':`data-personal-saving-edit="${owner}"`}]`);await expect(edit).toBeVisible();await edit.click();await expect(page.locator('#incomeEditModal')).toHaveClass(/open/);await page.locator('#incomeEditModal').getByRole('button',{name:'Annuleren',exact:true}).click();}await nav(page,'dashboard');await expect(page.locator(width<768?'#tab-dashboard .p3-goal-list .p3-favorite:visible':'#tab-dashboard .p3-goal-list .p3-goal:visible').first()).toBeVisible();expect(await capture(page)).toEqual(before);expect(errors).toEqual([]);});
 test(`F4/F5 type transitions, refund dropdown, automatic fixed month ${width}`,async({page})=>{const errors=await boot(page,width),ids=await batch(page);const card=page.locator(`[data-u4-row="${ids[0]}"]`),before=await page.evaluate(()=>JSON.stringify(__fixDraft.rows[0].bankOriginal));for(const family of ['sparen','uitgave','terugbetaling','sparen','terugbetaling','uitgave']){await chooseFamily(card,family);if(family==='sparen'){await expect(card.locator('[data-u4-field="savingsGoalId"]')).toBeVisible();await card.locator('[data-u4-field="savingsGoalId"]').selectOption('fix-goal-gezamenlijk');}else if(family==='terugbetaling'){await card.locator('[data-u4-field="refundMonth"]').fill('2026-09');await expect(card.locator('select[data-u4-field="refundCategory"]')).toBeVisible();await card.locator('[data-u4-field="refundCategory"]').selectOption('Kleding');}else await expect(card.locator('select[data-u4-field="category"]')).toBeVisible();}expect(await page.evaluate(()=>({goal:__fixDraft.rows[0].processing.savingsGoalId,refund:__fixDraft.rows[0].processing.refundMonth,commits:__fixCommits}))).toEqual({goal:'',refund:'',commits:0});await card.locator('[data-u4-field="category"]').selectOption('Vaste lasten');await card.locator('[data-u4-field="fixedExpenseId"]').selectOption('fix-mortgage');await expect(card.locator('[data-u4-field="fixedOccurrenceMonth"]')).toHaveValue('2026-09');await expect(card.locator('[data-u4-field="processingDate"]')).toHaveValue('2026-09-17');expect(await card.locator('[data-u4-field="fixedOccurrenceId"]').inputValue()).not.toBe('');await card.locator('[data-u4-field="fixedOccurrenceMonth"]').fill('2026-10');expect(await card.locator('[data-u4-field="fixedOccurrenceId"]').inputValue()).not.toBe('');expect(await page.evaluate(()=>JSON.stringify(__fixDraft.rows[0].bankOriginal))).toBe(before);expect(await page.evaluate(()=>__fixCommits)).toBe(0);await evidence(page,`fix-fixed-month-${width}`);expect(errors).toEqual([]);});
 test(`F6 local draft survives reload; group approval and next row stay usable ${width}`,async({page})=>{const errors=await boot(page,width),ids=await batch(page,{count:4,date:'2026-10-03',id:'fix-reload-'+width});await chooseFamily(page.locator(`[data-u4-row="${ids[0]}"]`),'sparen');await page.locator(`[data-u4-row="${ids[0]}"] [data-u4-field="savingsGoalId"]`).selectOption('fix-goal-gezamenlijk');await expect.poll(()=>page.evaluate(async()=>Boolean((await FinizeUpdate4Runtime.ImportStore.getJournal('editor-draft-'+__fixDraft.id))?.draft.rows[0].processing.savingsGoalId))).toBe(true);expect(await page.evaluate(()=>__fixCommits)).toBe(0);expect(await page.evaluate(()=>state.transactions.filter(t=>t.recordRole!=='bank-source').length)).toBe(0);await page.reload();await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);await page.evaluate(id=>FinizeUpdate4.openImportDetails(id),'fix-reload-'+width);await expect(page.locator(`[data-u4-row="${ids[0]}"] [data-u4-field="savingsGoalId"]`)).toHaveValue('fix-goal-gezamenlijk');for(const id of ids.slice(0,3))await page.locator(`[data-u4-select-approval="${id}"]`).check();await page.locator('[data-u4-approve-selection]').click();await expect.poll(()=>page.evaluate(()=>state.transactions.filter(t=>t.recordRole!=='bank-source'&&t.importBatchId.startsWith('fix-reload')).length)).toBe(3);await expect(page.locator('#u4ImportModalRoot')).toHaveClass(/open/);await openNextRow(page,ids[3]);await expect(page.locator(`[data-u4-row="${ids[3]}"] [data-u4-approve]`)).toBeVisible();await page.locator(`[data-u4-row="${ids[3]}"] [data-u4-approve]`).click();if(await page.locator('[data-u4-match-only]').isVisible())await page.locator('[data-u4-match-only]').click();await expect.poll(()=>page.evaluate(()=>state.transactions.filter(t=>t.recordRole!=='bank-source'&&t.importBatchId.startsWith('fix-reload')).length)).toBe(4);expect(await page.evaluate(()=>state.savingsGoalLedger.filter(l=>l.source!=='legacy-opening'&&l.active!==false).length)).toBe(1);expect(errors).toEqual([]);});
 test(`F6 approved edit retains actual across close and applies only explicit reapproval ${width}`,async({page})=>{const errors=await boot(page,width),ids=await batch(page,{count:1,date:'2026-10-03',id:'fix-approved-'+width});await page.locator(`[data-u4-row="${ids[0]}"] [data-u4-approve]`).click();await expect.poll(()=>page.evaluate(()=>FinizeTransactions.total('realExpense',{month:'2026-10'}))).toBe(100);await resumeApproved(page,'fix-approved-'+width);if(!await page.locator('.u4-section-approved').evaluate(node=>node.open))await page.locator('.u4-section-approved > summary').click();if(width<768)await page.locator(`[data-u4-row="${ids[0]}"] [data-u4-focus-open]`).click();
 await page.locator(`[data-u4-row="${ids[0]}"] [data-u4-reopen]`).click();
 if(width<768)await page.locator('.u4-focus-row details').filter({has:page.locator('[data-u4-field="processedAmount"]')}).locator('summary').first().click();
 await page.locator(`[data-u4-row="${ids[0]}"] [data-u4-field="processedAmount"]`).fill('150');await page.locator(`[data-u4-row="${ids[0]}"] [data-u4-field="processedAmount"]`).press('Tab');await expect.poll(()=>page.evaluate(async id=>(await FinizeUpdate4Runtime.ImportStore.getJournal('editor-draft-'+id))?.draft.rows[0].processing.processedAmount,'fix-approved-'+width)).toBe(150);expect(await page.evaluate(()=>FinizeTransactions.total('realExpense',{month:'2026-10'}))).toBe(100);await page.locator('#u4ImportModalRoot > .u4-import-modal > header [data-u4-close]').click();await expect(page.locator('#u4ImportModalRoot')).not.toHaveClass(/open/);expect(await page.evaluate(()=>FinizeTransactions.total('realExpense',{month:'2026-10'}))).toBe(100);await page.evaluate(id=>FinizeUpdate4.openImportDetails(id),'fix-approved-'+width);await page.locator(`[data-u4-row="${ids[0]}"] [data-u4-focus-open]`).click();await page.locator(`[data-u4-row="${ids[0]}"] [data-u4-approve]`).click();await expect.poll(()=>page.evaluate(()=>FinizeTransactions.total('realExpense',{month:'2026-10'}))).toBe(150);expect(errors).toEqual([]);});
}
test('F1/F2 viewport parity uses identical goals and month result',async({page})=>{await boot(page,1440);for(const owner of ['gezamenlijk','dion','dara']){await page.setViewportSize({width:1440,height:1000});await nav(page,owner);const before=await capture(page),rows=await page.locator(`#tab-${owner} .goal-table`).innerText();await page.setViewportSize({width:390,height:1000});await mobileGoal(page,owner);
 await page.setViewportSize({width:1440,height:1000});
 await nav(page,owner);
 await expect(page.locator(`#tab-${owner} .goal-table`)).toBeVisible();expect(await page.locator(`#tab-${owner} .goal-table`).innerText()).toBe(rows);expect(await capture(page)).toEqual(before);}});

for(const width of [390,1440])test(`F6 selected recognition matches are individually approved; next source remains usable ${width}`,async({page})=>{
 const errors=await boot(page,width),ids=await batch(page,{count:21,date:'2026-10-03',id:'fix-recognition-'+width,matchCount:20});
 await page.locator(`[data-u4-row="${ids[0]}"] [data-u4-field="category"]`).selectOption('Overig');
 expect(await page.evaluate(()=>__fixCommits)).toBe(0);
 await page.locator(`[data-u4-row="${ids[0]}"] [data-u4-approve]`).click();
 await expect(page.locator('[data-u4-match-id]')).toHaveCount(20);
 await expect(page.locator('[data-u4-match-apply]')).toHaveText('Geselecteerde transacties goedkeuren (20)');
 await page.locator('[data-u4-match-apply]').click();
 await expect.poll(()=>page.evaluate(()=>state.transactions.filter(t=>t.recordRole!=='bank-source'&&t.importBatchId.startsWith('fix-recognition')).length)).toBe(20);
 expect(await page.evaluate(()=>__fixDraft.rows.slice(0,20).every(r=>r.processingStatus==='goedgekeurd'&&r.processing.category==='Overig'))).toBe(true);
 await resumeApproved(page,'fix-recognition-'+width);
 await expect(page.locator('#u4ImportModalRoot')).toHaveClass(/open/);
 await openNextRow(page,ids[20]);await page.locator(`[data-u4-row="${ids[20]}"] [data-u4-approve]`).click();
 await expect.poll(()=>page.evaluate(()=>state.transactions.filter(t=>t.recordRole!=='bank-source'&&t.importBatchId.startsWith('fix-recognition')).length)).toBe(21);
 expect(await page.evaluate(()=>__fixCommits)).toBe(21);expect(errors).toEqual([]);
});

test('F6 slow own hydration cannot replace a newer completed approval or block the next source',async({page})=>{
 const errors=await boot(page,1440),ids=await batch(page,{count:2,date:'2026-10-03',id:'fix-slow-hydration'});
 await page.evaluate(async()=>{
  const u=FinizeUpdate4Runtime,record=await u.ImportStore.getImport(__fixDraft.id),envelope=u.buildCloudImportEnvelope(record),cloud=CloudAdapter;
  const gate=new Promise(resolve=>window.__releaseHydration=resolve);
  cloud.db={};cloud.docRef='core';cloud.importRef=id=>'imports/'+id;cloud.importChunkRef=(id,chunk)=>'imports/'+id+'/chunks/'+chunk;
  cloud.isConnected=()=>true;cloud.queueSave=()=>{};cloud.flushQueue=async()=>false;
  cloud.modules={firestore:{doc:(_,path)=>path,getDoc:async ref=>{if(ref==='imports/'+record.id){window.__hydrationStarted=true;await gate;return {exists:()=>true,data:()=>envelope.header};}const chunk=envelope.chunks.find(c=>ref.endsWith('/'+envelope.header.generation+'-'+String(c.index).padStart(4,'0'))),sourceIndex=Number(ref.split('-source-')[1]),data=Number.isInteger(sourceIndex)&&envelope.sourceChunks[sourceIndex]!==undefined?{generation:envelope.header.generation,index:sourceIndex,text:envelope.sourceChunks[sourceIndex]}:chunk;return {exists:()=>Boolean(data),data:()=>data};}}};
  window.__hydration=FinizeUpdate4.openImportDetails(record.id);
 });
 await page.waitForFunction(()=>window.__hydrationStarted);
 await page.evaluate(async id=>{await FinizeUpdate4Runtime.commitImportEditor(window,__fixDraft,{approveIds:[id]});__releaseHydration();await __hydration;},ids[0]);
 await openNextRow(page,ids[1]);await page.locator(`[data-u4-row="${ids[1]}"] [data-u4-approve]`).click();
 await expect.poll(()=>page.evaluate(()=>state.transactions.filter(t=>t.recordRole!=='bank-source'&&t.importBatchId==='fix-slow-hydration'&&t.processingStatus==='goedgekeurd').length)).toBe(2);
 expect(await page.evaluate(()=>FinizeTransactions.total('realExpense',{month:'2026-10'}))).toBe(200);expect(errors).toEqual([]);
});
