const {openAccount}=require('./helpers/v118-ux-fixture.cjs');
const {test,expect}=require('@playwright/test');const visual=require('../fixtures/v50-visual-state.json');const {state}=require('../helpers/package5-fixture.cjs');
test('all transaction pages keep date order and return focus to an edited row',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  const seed=fixture();
  seed.transactions=Array.from({length:107},(_,index)=>({...seed.transactions[1],id:'page-row-'+index,
    description:'Paginaregel '+index,date:`2026-${index<60?'10':index<100?'09':'08'}-15`}));
  await page.route('https://**',route=>route.abort());
  await page.addInitScript(s=>localStorage.setItem('finize-budget-planner-v1',JSON.stringify(s)),seed);
  await page.goto('/');
  await page.locator('#tabs [data-tab="dion"]').click();
  const monthly=page.locator('#tab-dion.active');
  const controls=monthly.locator('[data-account-month-page]');
  await expect(monthly.locator('tbody tr[data-edit-personal-transaction]')).toHaveCount(50);
  await controls.getByRole('button',{name:'Volgende'}).click();
  await expect(controls.locator('[data-transaction-range]')).toHaveText('51–60 van 60');
  await expect(monthly.locator('tbody tr[data-edit-personal-transaction]')).toHaveCount(10);
  await expect(monthly.locator('tbody tr[data-edit-personal-transaction]').first()).toContainText('Paginaregel 50');
  await expect(monthly.locator('tbody tr[data-edit-personal-transaction]').first().locator('[data-remove-transaction]')).toBeVisible();
  await page.getByRole('button',{name:'Alle transacties bekijken'}).first().click();
  const list=page.getByRole('dialog',{name:'Alle transacties'});
  const range=list.locator('[data-transaction-range]');
  await expect(range).toHaveText('1–50 van 107');
  await expect(list.locator('.transaction-overview-row')).toHaveCount(50);
  await list.getByRole('button',{name:'Volgende'}).click();
  await expect(range).toHaveText('51–100 van 107');
  await list.getByRole('button',{name:'Volgende'}).click();
  await expect(range).toHaveText('101–107 van 107');
  await expect.poll(()=>page.evaluate(async()=>{
    const store=DataAdapter.store(),today=new Date().toLocaleDateString('sv-SE');
    const key={scope:store.scope,accountProfileId:'',month:today.slice(0,7),kind:'transactions',
      variant:JSON.stringify(['dion',100,null])};
    return (await store.projections.readProjection(key)).status;
  })).toBe('verified');
  await page.reload();
  await page.getByRole('button',{name:'Alle transacties bekijken'}).first().click();
  await list.getByRole('button',{name:'Volgende'}).click();
  await list.getByRole('button',{name:'Volgende'}).click();
  await expect(range).toHaveText('101–107 van 107');
  expect(await page.evaluate(()=>Boolean(window.state))).toBe(false);
  const row=list.getByRole('button',{name:/Paginaregel 105/});
  await row.click();
  await expect(page.getByRole('dialog').getByLabel('Omschrijving')).toHaveValue('Paginaregel 105');
  await page.getByRole('button',{name:'Annuleren'}).click();
  await expect(range).toHaveText('101–107 van 107');
  await expect(row).toBeFocused();
  expect(await page.evaluate(()=>Boolean(window.state))).toBe(false);
});
function fixture(){const s={...visual,...state()};s.meta.selectedMonth='2026-10';s.monthRecords={};s.accountProfiles=['gezamenlijk','dion','dara'].map(id=>({id,name:id,accountOwner:id,identifier:'NL01'+id.toUpperCase()}));s.transactions=['gezamenlijk','dion','dara'].map((owner,index)=>({id:'example-'+owner,source:'manual',accountContext:owner,accountOwner:owner,financialFor:owner,budgetOwner:owner,date:'2026-10-20',amount:10+index,accountDelta:-10-index,transactionType:'uitgave',category:'Overig',description:'Voorbeeld '+owner,note:'Test'}));return s;}
for(const width of [320,390,1440])for(const owner of ['gezamenlijk','dion','dara'])test(`transacties blijven zichtbaar en bewerkbaar ${owner} ${width}`,async({page},info)=>{
 await page.setViewportSize({width,height:900});await page.clock.setFixedTime(new Date('2026-10-26T12:00:00Z'));await page.route('https://**',r=>r.abort());await page.addInitScript(s=>localStorage.setItem('finize-budget-planner-v1',JSON.stringify(s)),fixture());await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);await openAccount(page,owner);
 const before=await page.evaluate(()=>JSON.stringify(state));const row=width<768?page.locator(`#tab-${owner} .ledger-row:visible`).filter({hasText:'Voorbeeld '+owner}):page.locator(`#tab-${owner} tr:visible`).filter({hasText:'Voorbeeld '+owner});await expect(row).toBeVisible();if(width<768)await expect(row.locator('.ledger-icon svg')).toBeVisible();expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);
 if(width===390&&owner==='dion')await page.locator('.wrap.active .ledger-list').screenshot({path:info.outputPath('transactielijst.png')});
 if(width<768)await row.click();else await row.locator('td').first().click();const dialog=page.getByRole('dialog');await expect(dialog.getByRole('heading',{name:'Transactie aanpassen'})).toBeVisible();await expect(dialog.getByLabel(width<768?'Naam':'Omschrijving',{exact:true})).toHaveValue('Voorbeeld '+owner);if(width<768)await expect(dialog.getByLabel('Extra omschrijving (optioneel)')).toHaveValue('Test');else await expect(dialog).toContainText('Betaald vanuit');await page.screenshot({path:info.outputPath(`editor-${owner}-${width}.png`)});await dialog.getByRole('button',{name:'Annuleren'}).click();expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);
});
test('handmatige transactie kan met bestaande verwerking worden opgeslagen',async({page})=>{
 await page.setViewportSize({width:390,height:900});await page.clock.setFixedTime(new Date('2026-10-26T12:00:00Z'));await page.route('https://**',r=>r.abort());await page.addInitScript(s=>localStorage.setItem('finize-budget-planner-v1',JSON.stringify(s)),fixture());await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);await openAccount(page,'dion');await page.locator('#tab-dion .ledger-row').filter({hasText:'Voorbeeld dion'}).click();
 await page.locator('#personalTxAmount').fill('15.50');await page.getByRole('button',{name:'Wijzigingen opslaan'}).click();await expect.poll(()=>page.evaluate(()=>state.transactions.find(x=>x.id==='example-dion')?.amount)).toBe(15.5);const tx=await page.evaluate(()=>state.transactions.find(x=>x.id==='example-dion'));expect(tx.accountContext).toBe('dion');expect(tx.financialFor).toBe('dion');expect(tx.transactionType).toBe('uitgave');
});
for(const source of ['csv','bank-api'])test(`banktransactie tikken opent de bronverwerking ${source}`,async({page})=>{
 await page.setViewportSize({width:390,height:900});await page.clock.setFixedTime(new Date('2026-10-26T12:00:00Z'));await page.route('https://**',r=>r.abort());const s=fixture();s.transactions=s.transactions.map(tx=>({...tx,source,importBatchId:'bank-test',importTransactionId:tx.id,bankOriginal:{provider:source==='bank-api'?'enablebanking':'csv',bankDate:tx.date,amount:-tx.amount,description:tx.description,accountIdentifier:'NL01'+tx.accountContext.toUpperCase()}}));s.importSummaries=[{id:'bank-test',lifecycle:'active'}];await page.addInitScript(s=>localStorage.setItem('finize-budget-planner-v1',JSON.stringify(s)),s);await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
 await page.evaluate(()=>{window.__openedBank=[];window.FinizeUpdate4={...window.FinizeUpdate4,openTransactionSource:async id=>{window.__openedBank.push(id);}};});await page.locator('#bottomNav [data-tab=transactions]').click();
 await page.locator('.wrap.active [data-p3-context=persoonlijk]').click();
 const account=page.locator('#tab-dion.active');
 const search=account.getByRole('searchbox');
 await search.fill('andere beschrijving');
 await account.locator('[data-ledger-filter]').click();
 await page.locator('.ledger-filter-dialog [name=order]').selectOption('oldest');
 await page.locator('.ledger-filter-dialog [type=submit]').click();
 await expect(account.locator('.ledger-row')).toHaveCount(0);
 await account.locator('[data-ledger-review]').click();
 await expect(account.getByRole('heading',{name:'Onverwerkte transacties'})).toBeFocused();
 await expect(page.locator('#bottomNav')).toBeHidden();
 await expect(account.locator('.ledger-row')).toHaveCount(1);
 await account.getByRole('button',{name:'Terug naar transacties'}).click();
 await expect(search).toHaveValue('andere beschrijving');
 await expect(account.locator('[data-ledger-clear=order]')).toContainText('Oudste eerst');
 await expect(account.locator('[data-ledger-review]')).toBeFocused();
 await account.locator('[data-ledger-review]').click();
 await account.locator('.ledger-row').click();await expect.poll(()=>page.evaluate(()=>window.__openedBank)).toEqual(['example-dion']);await expect(page.locator('#transactionModal')).not.toHaveClass(/open/);
});

for(const width of [390,1440])test(`volledige lijst opent in één klik en sluit terug naar de transacties ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});await page.route('https://**',r=>r.abort());
 await page.addInitScript(s=>localStorage.setItem('finize-budget-planner-v1',JSON.stringify(s)),fixture());
 await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
 await openAccount(page,'dion');
 if(width<768){
   const row=page.locator('#tab-dion .ledger-row').filter({hasText:'Voorbeeld dion'});
   await row.click();
   await page.getByRole('button',{name:'Annuleren'}).click();
   await expect(row).toBeVisible();
   await expect(page.locator('#bottomNav [data-tab=transactions]')).toHaveAttribute('aria-current','page');
   return;
 }
 const button=page.getByRole('button',{name:'Alle transacties bekijken'}).first();
 await button.click();
 const list=page.getByRole('dialog',{name:'Alle transacties'});
 await expect(list).toContainText('Voorbeeld dion');
 const row=list.getByRole('button',{name:/Voorbeeld dion/});
 await row.click();
 await page.getByRole('button',{name:'Annuleren'}).click();
 await expect(list).toBeVisible();
 await expect(row).toBeFocused();
 await list.getByRole('button',{name:'Sluiten'}).click();
 await expect(button).toBeFocused();
});

test('nakijken toont oudere open regels over de jaargrens en laat de gewone maand intact',async({page})=>{
  const seed=fixture();
  seed.meta.selectedMonth='2027-01';
  const [joint,personal]=seed.transactions;
  function bank(tx,id,date,approved=false){
    return {...tx,id,date,description:id,source:'bank-api',importBatchId:'bank-test',importTransactionId:id,
      processingStatus:approved?'goedgekeurd':'nakijken',approvalSource:approved?'manual':'',
      bankOriginal:{provider:'enablebanking',bankDate:date,amount:-tx.amount,description:id,accountIdentifier:'NL01'+tx.accountContext.toUpperCase()}};
  }
  seed.transactions=[bank(joint,'november','2026-11-12'),bank(joint,'januari','2027-01-02',true),
    bank(personal,'persoonlijk','2026-12-30'),bank(joint,'december','2026-12-29'),bank(joint,'verwerkt','2026-12-31',true)];
  seed.importSummaries=[{id:'bank-test',lifecycle:'active'}];
  await page.setViewportSize({width:390,height:844});
  await page.clock.setFixedTime(new Date('2027-01-02T12:00Z'));
  await page.route('https://**',route=>route.abort());
  await page.addInitScript(s=>localStorage.setItem('finize-budget-planner-v1',JSON.stringify(s)),seed);
  await page.goto('/');
  await page.locator('#bottomNav [data-tab=transactions]').click();
  const ledger=page.locator('.wrap.active'),rows=ledger.locator('[data-ledger-id]');
  const ids=()=>rows.evaluateAll(items=>items.map(item=>item.dataset.ledgerId));
  await expect.poll(ids).toEqual(['januari']);
  await ledger.locator('[data-ledger-review]').click();
  await expect.poll(ids).toEqual(['december','november']);
  await ledger.locator('[data-ledger-review-back]').click();
  await expect.poll(ids).toEqual(['januari']);
});
