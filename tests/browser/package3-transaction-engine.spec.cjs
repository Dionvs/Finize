const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path');
const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'../fixtures/v50-visual-state.json'),'utf8'));

for(const width of [390,1440])test(`V117 vaste last buiten budgetdetail en interne inleg voor spaardoel op ${width}px`,async({page})=>{
 await boot(page,width);
 await page.evaluate(()=>commitChange(()=>{
  state.budgetDefaultsHistory.gezamenlijk=[{effectiveFrom:'0000-01',rows:[{id:'capital-other',post:'Overig',bedrag:200}]}];state.monthlyBudgetOverrides={};state.monthlyBudgets={};
  state.spaardoelen.gezamenlijk.push({id:'capital-garden',naam:'Tuin test',doelbedrag:10000,algespaard:0});
  state.transactions.push({id:'gym',source:'manual',accountContext:'gezamenlijk',financialFor:'gezamenlijk',date:'2026-10-01',amount:62.83,kind:'vaste-last',transactionType:'vaste-last',category:'Overig',description:'Sportschool test',fixedExpenseId:'p3-hyp',fixedOccurrenceId:'p3-hyp:2026-10-01',fixedOccurrenceMonth:'2026-10'});
 },{render:true}));
 await page.evaluate(()=>document.querySelector('#tabs [data-tab="gezamenlijk"]').click());
 if(width<768){
  await page.locator('#bottomNav [data-tab=dashboard]').click();
  await page.locator('[data-p3-action=budget][data-category="Overig"]').click();
 }else await page.locator('#tab-gezamenlijk [data-open-budget-transactions="Overig"]').click();
 await expect(page.locator('#transactionModal')).not.toContainText('Sportschool test');
 await page.locator('[data-close-budget-transactions]').click();
 const baseline=await page.evaluate(()=>FinizeTransactions.forecast('2026-10'));
 await draft(page,'capital','gezamenlijk',[
  {date:'2026-10-11',amount:6100,label:'Inleg Dara',type:'interne-overboeking',processing:{sourceAccountProfileId:'dara',destinationAccountProfileId:'gezamenlijk'}},
  {date:'2026-10-11',amount:-6100,label:'Tuin sparen',type:'sparen',processing:{savingsGoalId:'capital-garden'}}
 ]);
 const incoming=page.locator('[data-u4-row="capital-0"]');
 await incoming.locator('[data-u4-field="contributionGoalId"]').selectOption('capital-garden');
 await expect(incoming.locator('[data-u4-field="contributionAmount"]')).toHaveValue('6100');await approve(page,'capital-0');
 const afterIncoming=await page.evaluate(()=>FinizeTransactions.forecast('2026-10'));
 expect(afterIncoming.household.income).toBe(baseline.household.income);expect(afterIncoming.owners.dion.allowance).toBe(baseline.owners.dion.allowance);expect(afterIncoming.owners.dara.allowance).toBe(baseline.owners.dara.allowance);
 await focusRow(page,'capital-1');const deposit=page.locator('[data-u4-row="capital-1"]');
 await deposit.locator('[data-u4-field="savingsContributionId"]').selectOption('tx-capital-0');
 await expect(deposit.locator('[data-u4-field="savingsContributionAmount"]')).toHaveValue('6100');await approve(page,'capital-1');
 await process(page);
 const verify=()=>page.evaluate(()=>({available:FinizeTransactions.forecast('2026-10').owners.gezamenlijk.available,goal:state.spaardoelen.gezamenlijk.find(g=>g.id==='capital-garden').algespaard,linked:FinizeTransactions.effects({month:'2026-10'}).find(p=>p.id==='tx-capital-1').effects.existingCapitalDeposit}));
 expect(await verify()).toEqual({available:baseline.owners.gezamenlijk.available,goal:6100,linked:6100});
 await page.reload();await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
 await page.evaluate(()=>window.__finizeLoadFinancialBook());
 expect(await verify()).toEqual({available:baseline.owners.gezamenlijk.available,goal:6100,linked:6100});
});
test.setTimeout(60_000);test.use({actionTimeout:5000});
async function boot(page,width){
 await page.setViewportSize({width,height:900});
 await page.route('https://www.gstatic.com/firebasejs/**',route=>route.abort());
 await page.route('https://firestore.googleapis.com/**',route=>route.abort());
 await page.addInitScript(input=>{if(!localStorage.getItem('finize-budget-planner-v1'))localStorage.setItem('finize-budget-planner-v1',JSON.stringify({...input,meta:{...input.meta,selectedMonth:'2026-10'},accountProfiles:['gezamenlijk','dion','dara'].map(owner=>({id:owner,name:owner,accountOwner:owner,identifier:'NL01'+owner.toUpperCase()}))}));},fixture);
 await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
 await page.evaluate(()=>commitChange(()=>{
  state.transactions=[];
  state.recurringFixedExpenses=[{id:'p3-hyp',naam:'Hypotheek test',bedrag:100,categorie:'Wonen',financialFor:'gezamenlijk',rekening:'gezamenlijk',actief:true,begindatum:'2026-01-01',frequentieAantal:1,frequentieEenheid:'maanden',amountHistory:[{effectiveFrom:'2026-01-01',amount:100}],monthOverrides:{}}];
  state.importSummaries=[];state.activeImportId='';
 },{render:true}));
}
async function draft(page,id,owner,lines){
 await page.evaluate(async({id,owner,lines})=>{
  const u=FinizeUpdate4Runtime;
  const rows=lines.map((line,index)=>({id:id+'-'+index,accountOwner:owner,source:'csv',certainty:line.unknown?'onbekend':'nakijken',recognitionState:line.unknown?'unknown':'known',duplicate:false,reasons:[],bankOriginal:{valid:true,bankDate:line.date||'2026-11-01',amount:line.amount,description:line.label,rawDescription:line.label,accountIdentifier:'NL01'+owner.toUpperCase(),counterpartyAccount:'',fingerprint:id+'-'+index,lineNumber:index+2},processing:{processingDate:line.date||'2026-11-01',processedAmount:Math.abs(line.amount),description:line.label,category:line.category||'Overig',budgetOwner:owner,transactionType:line.type||'uitgave',include:true,splits:[],advanceMode:'none',fixedAmountMode:'none',...line.processing}}));
  window.__p3Draft={id,fileName:id+'.csv',status:'concept',entryOwner:owner,accountOwner:owner,accountProfileId:owner,rows,summary:{}};
  u.updateDraftSummary(__p3Draft);
  await commitChange(()=>{state.activeImportId=id;state.importSummaries.push(u.compactSummary(__p3Draft));},{render:false});
  await u.ImportStore.putImport(__p3Draft);u.testRenderDraftModal(window,__p3Draft);
  document.querySelectorAll('.u4-section-unknown,.u4-section-review,.u4-section-approved').forEach(section=>section.open=true);
 },{id,owner,lines});
 await page.locator('[data-u4-view-month]').selectOption('');
 await focusRow(page,id+'-0');
}
async function focusRow(page,id){
 const row=page.locator(`[data-u4-row="${id}"]`);
 if(await row.evaluate(el=>el.classList.contains('u4-focus-row')))return;
 const back=page.locator('.u4-focus-row [data-u4-focus-back]');if(await back.isVisible())await back.click();
 await sections(page);
 await row.locator('[data-u4-focus-open]').click();
}
async function editPersonalSource(page,width,label){
 if(width>=1000){await page.locator('#tab-dion').locator('[data-open-budget-transactions="Overig"]').click();await page.locator('[data-open-budget-transaction-id]').filter({hasText:label}).first().click();}
 else await page.locator('#tab-dion [data-ledger-id]').filter({hasText:label}).first().click();
}
async function sections(page){await page.evaluate(()=>document.querySelectorAll('.u4-section-unknown,.u4-section-review,.u4-section-approved').forEach(section=>section.open=true));}
async function approve(page,id){await sections(page);await focusRow(page,id);await page.locator(`[data-u4-row="${id}"] [data-u4-approve]`).click();await expect.poll(()=>page.evaluate(id=>state.transactions.some(tx=>tx.importTransactionId===id&&['goedgekeurd','niet-meetellen'].includes(tx.processingStatus)),id)).toBe(true);
 if(page.viewportSize().width<768){
  await expect(page.locator('#u4ImportModalRoot')).toBeHidden();
  await page.evaluate(async()=>{
   const runtime=FinizeUpdate4Runtime;
   window.__p3Draft=await runtime.ImportStore.getImport(window.__p3Draft.id);
   runtime.testRenderDraftModal(window,window.__p3Draft);
  });
  await page.locator("[data-u4-view-month]").selectOption("");
  await expect(page.locator('#u4ImportModalRoot')).toBeVisible();
 }
}
async function process(page){const back=page.locator('.u4-focus-row [data-u4-focus-back]');if(await back.isVisible())await back.click();await page.locator('[data-u4-process]').click();await expect.poll(()=>page.evaluate(()=>__p3Draft.status)).toBe('verwerkt');await expect(page.getByRole('heading',{name:'Import verwerkt'})).toBeVisible();}
async function openMore(page,id){await focusRow(page,id);const more=page.locator(`[data-u4-row="${id}"] details`).first();await more.evaluate(node=>node.open=true);}
for(const width of [390,1440])test(`Pakket 3 transacties, splits, fixed actuals, salaris en reload op ${width}px`,async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});await boot(page,width);
 for(const tab of ['dashboard','gezamenlijk','dion','dara']){await page.evaluate(tab=>document.querySelector(`#tabs [data-tab="${tab}"]`).click(),tab);await expect(page.locator('#tab-'+tab)).not.toBeEmpty();}
 if(width<768)await page.locator('#tab-dara [data-ledger-add]').click();
 else{
  await page.locator('#tab-dara [data-open-personal-transaction]').first().click();
  await page.locator('#transactionModal').getByRole('button',{name:/Handmatig invoeren/}).click();
 }
  await page.locator('#personalTxAmount').fill('12.34');await page.locator('#personalTxDescription').fill('Manual pakket 3');await page.locator('#btnSavePersonalTransaction').click();
  await expect(page.locator('#transactionModal')).not.toHaveClass(/open/);
 expect(await page.evaluate(()=>FinizeTransactions.project(state.transactions.at(-1)))).toMatchObject({accountContext:'dara',financialFor:'dara',status:'goedgekeurd',active:true});
 await draft(page,'p3-fixed','gezamenlijk',[{amount:-150,label:'Hypotheekdeel',unknown:true},{amount:-20,label:'Extra afschrijving',processing:{transactionType:'vaste-last',category:'Vaste lasten',fixedExpenseId:'p3-hyp',fixedOccurrenceMonth:'2026-10',fixedOccurrenceId:'p3-hyp:2026-10-01'}},{amount:-9,label:'Niet meetellen',processing:{transactionType:'niet-meetellen',include:false}}]);
 const originals=await page.evaluate(()=>__p3Draft.rows.map(row=>structuredClone(row.bankOriginal)));
 const row=page.locator('[data-u4-row="p3-fixed-0"]');await openMore(page,'p3-fixed-0');await row.locator('[data-u4-add-split]').click();
 await openMore(page,'p3-fixed-0');await row.locator('[data-u4-split="0"] [data-u4-split-field="amount"]').fill('100');
 await row.locator('[data-u4-split="1"] [data-u4-split-field="amount"]').fill('40');await row.locator('[data-u4-approve]').click();
 await expect(page.locator('.u4-validation-dialog')).toContainText('te verdelen');await page.locator('[data-u4-validation-close]').click();expect(await page.evaluate(()=>state.transactions.filter(tx=>tx.recordRole!=='bank-source'&&tx.importBatchId==='p3-fixed').length)).toBe(0);
 await openMore(page,'p3-fixed-0');await row.locator('[data-u4-split="1"] [data-u4-split-field="amount"]').fill('50');
 await row.locator('[data-u4-split="0"] [data-u4-split-field="destination"]').selectOption('Vaste lasten');await openMore(page,'p3-fixed-0');
 await row.locator('[data-u4-split="0"] [data-u4-split-field="fixedOccurrenceMonth"]').fill('2026-10');await openMore(page,'p3-fixed-0');
 await row.locator('[data-u4-split="0"] [data-u4-split-field="fixedExpenseId"]').selectOption('p3-hyp');await openMore(page,'p3-fixed-0');
 await row.locator('[data-u4-split="0"] [data-u4-split-field="fixedOccurrenceId"]').selectOption('p3-hyp:2026-10-01');
 for(const id of ['p3-fixed-0','p3-fixed-1','p3-fixed-2'])await approve(page,id);await process(page);
 const fixed=()=>page.evaluate(()=>FinizeTransactions.fixedActual({id:'p3-hyp:2026-10-01',month:'2026-10',amount:100}));
 expect(await fixed()).toMatchObject({planned:100,actual:120,deviation:20,status:'Betaald'});
 expect(await page.evaluate(()=>({budget:FinizeTransactions.total('budgetImpact',{month:'2026-11'}),cash:FinizeTransactions.total('accountCashflow',{month:'2026-11',account:'gezamenlijk'}),income:FinizeUpdate3.actualIncome('2026-11')}))).toEqual({budget:50,cash:-170,income:0});
 await page.evaluate(()=>FinizeUpdate4Runtime.testRenderDraftModal(window,__p3Draft));await sections(page);await focusRow(page,'p3-fixed-0');await page.locator('[data-u4-row="p3-fixed-0"] [data-u4-reopen]').click();await expect.poll(()=>fixed().then(p=>p.actual)).toBe(120); // editing keeps the approved payment active
 await approve(page,'p3-fixed-0');await expect.poll(()=>fixed().then(p=>p.actual)).toBe(120);
 expect(await page.evaluate(()=>__p3Draft.rows.map(row=>row.bankOriginal))).toEqual(originals);
 await page.locator('[data-u4-close]').first().click();await expect(page.locator('#u4ImportModalRoot')).not.toHaveClass(/open/);
 await draft(page,'p3-income','dion',[{amount:2645,label:'Werkgever expliciet',date:'2026-10-25',type:'salaris'},{amount:100,label:'Losse vergoeding',date:'2026-10-12',type:'vergoeding'}]);
 await page.locator('[data-u4-row="p3-income-0"] [data-u4-field="salaryPersonId"]').selectOption('dion');
 for(const id of ['p3-income-0','p3-income-1'])await approve(page,id);await process(page);
 expect(await page.evaluate(()=>FinizeUpdate3.actualIncome('2026-10','dion'))).toBe(2745);
 await page.evaluate(()=>document.querySelector('#tabs [data-tab="gezamenlijk"]').click());
 await page.locator('[data-u4-close]').first().click();await expect(page.locator('#u4ImportModalRoot')).not.toHaveClass(/open/);
 if(width<768)await page.locator('#bottomNav [data-tab=dashboard]').click();
 const incomeCard=width===390?page.locator('#tab-dashboard [data-p3-action=income]'):page.locator('#tab-gezamenlijk .overview-kpi-row .icon-kpi').filter({hasText:'Totaal gezamenlijk inkomen'});await expect(incomeCard).toContainText('5.655,00'); // actual salary and extra income; purchase refund is not salary or income
 const before=await page.evaluate(()=>({tx:structuredClone(state.transactions),ledger:structuredClone(state.savingsGoalLedger),planning:structuredClone(state.planning),revision:state.meta.revision}));
 await page.setViewportSize({width:width===390?1440:390,height:900});await page.locator('#monthPickerButton').click();
 await page.locator('[data-month-value="2026-09"]').click();
 expect(await page.evaluate(()=>getSelectedMonth())).toBe('2026-09');
 expect(await page.evaluate(()=>FinizeUpdate3.actualIncome('2026-09'))).toBe(0);
 await page.reload();await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
 await page.evaluate(()=>window.__finizeLoadFinancialBook());
 expect(await fixed()).toMatchObject({actual:120,status:'Betaald'});
 expect(await page.evaluate(()=>({tx:state.transactions,ledger:state.savingsGoalLedger,planning:state.planning,revision:state.meta.revision}))).toEqual(before);
 expect(errors).toEqual([]);await page.screenshot({path:test.info().outputPath('package3-'+width+'.png'),fullPage:false});
});
for(const width of [390,1440])test(`Pakket 3 expliciete replacement en transferpaar op ${width}px`,async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});await boot(page,width);
 await page.evaluate(()=>commitChange(()=>state.transactions.push({id:'p3-manual',source:'manual',processingStatus:'goedgekeurd',accountContext:'dion',account:'dion',owner:'dion',financialFor:'dion',budgetOwner:'dion',kind:'uitgave',transactionType:'uitgave',date:'2026-10-12',amount:50,category:'Overig',description:'Manual duplicate',splits:[{id:'copy-1',amount:30,category:'Overig',budgetOwner:'dion',transactionType:'uitgave'},{id:'copy-2',amount:20,category:'Overig',budgetOwner:'dion',transactionType:'uitgave'}]}),{render:false}));
 await draft(page,'p3-replacement','dion',[{amount:-55,label:'Official bank source',date:'2026-10-13'}]);
 expect(await page.evaluate(()=>FinizeTransactions.total('budgetImpact',{month:'2026-10'}))).toBe(50);
 await openMore(page,'p3-replacement-0');const row=page.locator('[data-u4-row="p3-replacement-0"]');await row.locator('[data-u4-replacement-choice]').selectOption('p3-manual');await row.locator('[data-u4-confirm-replacement]').click();
 await expect.poll(()=>page.evaluate(()=>FinizeTransactions.total('budgetImpact',{month:'2026-10'}))).toBe(0);
 expect(await page.evaluate(()=>state.transactions.some(tx=>tx.id==='p3-manual'))).toBe(true);
 expect(await page.evaluate(()=>({status:__p3Draft.rows[0].certainty,amount:__p3Draft.rows[0].processing.processedAmount,description:__p3Draft.rows[0].processing.description}))).toEqual({status:'nakijken',amount:55,description:'Official bank source'});
 await row.locator('[data-u4-approve]').click();await expect(page.locator('.u4-validation-dialog')).toContainText('te verdelen');await page.locator('[data-u4-validation-close]').click();
 await openMore(page,'p3-replacement-0');await row.locator('[data-u4-split="1"] [data-u4-split-field="amount"]').fill('25');await approve(page,'p3-replacement-0');await process(page);
 expect(await page.evaluate(()=>FinizeTransactions.total('budgetImpact',{month:'2026-10'}))).toBe(55);
 await page.locator('[data-u4-close]').first().click();await expect(page.locator('#u4ImportModalRoot')).not.toHaveClass(/open/);
 await page.evaluate(()=>document.querySelector('#tabs [data-tab="dion"]').click());
 await editPersonalSource(page,width,'Official bank source');
 await expect(page.locator('#u4ImportModalRoot')).toHaveClass(/open/);await expect(page.locator('[data-u4-row="p3-replacement-0"]')).toBeVisible();
 await expect(page.locator('#transactionModal')).not.toHaveClass(/open/);expect(await page.evaluate(()=>FinizeTransactions.total('budgetImpact',{month:'2026-10'}))).toBe(55);
 await page.locator('[data-u4-close]').first().click();await expect(page.locator('#u4ImportModalRoot')).not.toHaveClass(/open/);
 await page.evaluate(async()=>{
  const make=(id,account,amount)=>({id,date:'2026-10-10',transactionDate:'2026-10-10',amount:Math.abs(amount),source:'csv',bankOriginal:{bankDate:'2026-10-10',amount,description:'Internal '+id},importBatchId:'p3-transfers',importTransactionId:id==='transfer-out'?'p3-transfers-0':'p3-transfers-1',accountContext:account,account:account,accountOwner:account,budgetOwner:account,financialFor:account,owner:account,kind:'interne-overboeking',transactionType:'interne-overboeking',processingStatus:'goedgekeurd',certainty:'goedgekeurd',approvalSource:'manual'});
  await commitChange(()=>{state.transactions.push(make('transfer-out','dion',-500),make('transfer-in','gezamenlijk',500));state.internalTransferPairs.push({id:'p3-pair',status:'voorgesteld',transactionIds:['transfer-out','transfer-in'],amount:500});},{render:false});

 });
 await draft(page,'p3-transfers','dion',[{amount:-500,date:'2026-10-10',label:'Internal out',type:'interne-overboeking'},{amount:500,date:'2026-10-10',label:'Internal in',type:'interne-overboeking'}]);
 await page.locator('.u4-focus-row [data-u4-focus-back]').click();
 expect(await page.evaluate(()=>FinizeTransactions.total('unconfirmedTransferCashflow',{month:'2026-10',account:'dion'}))).toBe(-500);
 await page.locator('[data-u4-confirm-pair="p3-pair"]').evaluate(node=>node.closest('details').open=true);await page.locator('[data-u4-confirm-pair="p3-pair"]').click();
 await expect.poll(()=>page.evaluate(()=>state.internalTransferPairs.find(pair=>pair.id==='p3-pair').status)).toBe('bevestigd');
 expect(await page.evaluate(()=>({dion:FinizeTransactions.total('accountCashflow',{month:'2026-10',account:'dion'}),joint:FinizeTransactions.total('accountCashflow',{month:'2026-10',account:'gezamenlijk'}),household:FinizeTransactions.total('externalHouseholdCashflow',{month:'2026-10'})}))).toEqual({dion:-555,joint:500,household:-55});expect(errors).toEqual([]);
});

for(const width of [390,1440])test(`Legacy CSV zonder importreferentie blijft intact op ${width}px`,async({page})=>{
 await boot(page,width);
 await page.evaluate(async ()=>{await commitChange(()=>state.transactions.push({id:'legacy-bank',source:'csv',approvalSource:'legacy-confirmed',processingStatus:'goedgekeurd',accountContext:'dion',account:'dion',owner:'dion',financialFor:'dion',budgetOwner:'dion',date:'2026-10-01',amount:25,kind:'uitgave',category:'Overig',description:'Legacy bank source',bankOriginal:{bankDate:'2026-10-01',amount:-25,description:'Legacy bank source'}}),{render:false});document.querySelector('#tabs [data-tab="dion"]').click();});
 const before=await page.evaluate(()=>JSON.stringify(state));let message='';page.on('dialog',async dialog=>{message=dialog.message();await dialog.accept();});
 await editPersonalSource(page,width,'Legacy bank source');
 await expect(page.locator('[data-u4-repair-file]')).toBeVisible();await expect(page.locator('#u4ImportModalRoot')).toContainText('bronkoppeling ontbreekt');expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);
 expect(await page.evaluate(()=>FinizeTransactions.total('budgetImpact',{month:'2026-10'}))).toBe(25);
 await expect(page.locator('#transactionModal')).not.toHaveClass(/open/);
});


for(const width of [390,430,1440])test('belastingteruggave administratief koppelen aan spaarinleg '+width+'px',async({page})=>{
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await boot(page,width);
 await page.evaluate(()=>commitChange(()=>{state.spaardoelen.gezamenlijk.push({id:'income-goal',naam:'Belasting sparen',doelbedrag:1000,algespaard:0});},{render:false}));
 await draft(page,'income-saving','gezamenlijk',[
  {date:'2026-10-15',amount:225,label:'Belastingteruggave test',type:'belastingteruggave'},
  {date:'2026-10-15',amount:-225,label:'Sparen uit belastingteruggave',type:'sparen',processing:{savingsGoalId:'income-goal'}}
 ]);
 await approve(page,'income-saving-0');await approve(page,'income-saving-1');
 const snapshot=()=>page.evaluate(()=>({forecast:FinizeTransactions.forecast('2026-10'),goal:state.spaardoelen.gezamenlijk.find(g=>g.id==='income-goal').algespaard,effects:FinizeTransactions.effects({month:'2026-10'}).map(p=>p.effects)}));
 const before=await snapshot();
 if(width<768)await focusRow(page,'income-saving-1');
 await sections(page);await page.locator('[data-u4-row="income-saving-1"] [data-u4-reopen]').click();
 const deposit=page.locator('[data-u4-row="income-saving-1"]');
 await deposit.locator('[data-u4-field="savingsContributionId"]').selectOption('tx-income-saving-0');
 await expect(deposit).toContainText('Administratieve koppeling');
 await expect(deposit.locator('[data-u4-field="savingsContributionAmount"]')).toHaveValue('225');
 fs.mkdirSync('.cache/upcoming-payments',{recursive:true});await page.screenshot({path:'.cache/upcoming-payments/income-link-'+width+'.png',fullPage:true});
 await approve(page,'income-saving-1');await process(page);
 expect(await snapshot()).toEqual(before);
 expect(await page.evaluate(()=>FinizeTransactions.effects({month:'2026-10'}).find(p=>p.id==='tx-income-saving-1').savingsContribution)).toEqual({sourceId:'tx-income-saving-0',amountCents:22500,kind:'income'});
 await page.reload();await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
 await page.evaluate(()=>window.__finizeLoadFinancialBook());
 expect(await snapshot()).toEqual(before);
 expect(await page.evaluate(()=>state.transactions.find(t=>t.id==='tx-income-saving-1').processing.savingsContributionId)).toBe('tx-income-saving-0');expect(errors).toEqual([]);
});


for(const width of [430,1440])test('extra inkomen kiezen voor gezamenlijk zonder dubbel zakgeld of sparen '+width+'px',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await boot(page,width);
 await page.evaluate(()=>commitChange(()=>{state.spaardoelen.gezamenlijk.push({id:'held-income-goal',naam:'Belasting apart',doelbedrag:1000,algespaard:0});},{render:false}));
 const snapshot=()=>page.evaluate(()=>{const f=FinizeTransactions.forecast('2026-10');return {dion:f.owners.dion.allowance,dara:f.owners.dara.allowance,joint:f.owners.gezamenlijk.available,income:f.household.income,available:f.household.available,held:f.allowanceBasis.retainedJointIncome||0,goal:state.spaardoelen.gezamenlijk.find(g=>g.id==='held-income-goal').algespaard};});
 const base=await snapshot();
 await draft(page,'allowance-choice','gezamenlijk',[
  {date:'2026-10-15',amount:225,label:'Belastingteruggave apart',type:'belastingteruggave'},
  {date:'2026-10-15',amount:-225,label:'Sparen belasting',type:'sparen',processing:{savingsGoalId:'held-income-goal'}}
 ]);
 const originals=await page.evaluate(()=>JSON.stringify(__p3Draft.rows.map(r=>r.bankOriginal)));
 const source=page.locator('[data-u4-row="allowance-choice-0"]'),choice=source.locator('[data-u4-field="meetellenVoorVerdeling"]');
 await expect(choice).toBeChecked();await choice.uncheck();await approve(page,'allowance-choice-0');await expect.poll(()=>page.evaluate(()=>state.transactions.find(t=>t.id==='tx-allowance-choice-0')?.processing.meetellenVoorVerdeling)).toBe(false);
 let result=await snapshot();expect(result).toMatchObject({dion:base.dion,dara:base.dara,joint:base.joint+225,income:base.income+225,held:225,goal:0});
 await focusRow(page,'allowance-choice-1');await page.locator('[data-u4-row="allowance-choice-1"] [data-u4-field="savingsContributionId"]').selectOption('tx-allowance-choice-0');await approve(page,'allowance-choice-1');
 result=await snapshot();expect(result).toMatchObject({dion:base.dion,dara:base.dara,joint:base.joint,income:base.income+225,available:base.available,goal:225,held:225});
 await focusRow(page,'allowance-choice-0');await sections(page);await source.locator('[data-u4-reopen]').click();await expect(choice).not.toBeChecked();await choice.check();await approve(page,'allowance-choice-0');await expect.poll(()=>page.evaluate(()=>state.transactions.find(t=>t.id==='tx-allowance-choice-0').processing.meetellenVoorVerdeling)).toBe(true);
 const shared=await snapshot();expect(shared.dion+shared.dara).toBeCloseTo(base.dion+base.dara+225,2);expect(shared.income).toBe(result.income);expect(shared.available).toBe(result.available);expect(shared.goal).toBe(225);
 await focusRow(page,'allowance-choice-0');await sections(page);await source.locator('[data-u4-reopen]').click();await choice.uncheck();await approve(page,'allowance-choice-0');
 await expect.poll(snapshot).toEqual(result);expect(await page.evaluate(()=>JSON.stringify(__p3Draft.rows.map(r=>r.bankOriginal)))).toBe(originals);
 fs.mkdirSync('.cache/upcoming-payments',{recursive:true});await page.screenshot({path:'.cache/upcoming-payments/allowance-choice-'+width+'.png',fullPage:true});await process(page);
 await page.reload();await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);await page.evaluate(()=>window.__finizeLoadFinancialBook());expect(await snapshot()).toEqual(result);
 expect(await page.evaluate(()=>state.transactions.find(t=>t.id==='tx-allowance-choice-0').processing.meetellenVoorVerdeling)).toBe(false);
 await page.evaluate(()=>document.querySelector('#tabs [data-tab="dashboard"]').click());await expect(page.locator('[data-p3-retained-income]')).toContainText('blijft bij gezamenlijk');
 expect(errors).toEqual([]);
});

for(const width of [430,1440])test('handmatige extra inkomsten hebben dezelfde zakgeldkeuze '+width+'px',async({page})=>{
 await boot(page,width);const base=await page.evaluate(()=>FinizeTransactions.forecast('2026-10'));
 await page.evaluate(()=>FinizeManual.open('gezamenlijk'));
 await require('./helpers/v118-ux-fixture.cjs').chooseManualType(page,'jointTx','belastingteruggave');await expect(page.locator('#jointTxDistribution')).toBeChecked();await page.locator('#jointTxDistribution').uncheck();
 await page.locator('#jointTxAmount').fill('225');await page.locator('#jointTxDate').fill('2026-10-15');await page.locator('#jointTxDescription').fill('Handmatige teruggave apart');await page.locator('#btnSaveJointTransaction').click();await expect(page.locator('#transactionModal')).not.toHaveClass(/open/);
 const current=await page.evaluate(()=>FinizeTransactions.forecast('2026-10'));expect(current.owners.dion.allowance).toBe(base.owners.dion.allowance);expect(current.owners.dara.allowance).toBe(base.owners.dara.allowance);expect(current.owners.gezamenlijk.available).toBe(base.owners.gezamenlijk.available+225);
 const id=await page.evaluate(()=>state.transactions.find(t=>t.description==='Handmatige teruggave apart').id);await page.evaluate(id=>FinizeManual.open('gezamenlijk',id),id);await expect(page.locator('#jointTxDistribution')).not.toBeChecked();await page.locator('#jointTxDistribution').check();await page.locator('#btnSaveJointTransaction').click();await expect(page.locator('#transactionModal')).not.toHaveClass(/open/);
 const shared=await page.evaluate(()=>FinizeTransactions.forecast('2026-10'));expect(shared.owners.dion.allowance+shared.owners.dara.allowance).toBeCloseTo(base.owners.dion.allowance+base.owners.dara.allowance+225,2);
});
