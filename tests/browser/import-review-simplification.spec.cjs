const {expect,test}=require('@playwright/test');

async function openReview(page,{householdOnly=false,cardPurchase=false}={}){
  const seed={...require('../fixtures/v50-visual-state.json'),...require('../helpers/package5-fixture.cjs').state()};
  seed.meta.selectedMonth='2026-08';seed.monthRecords={};
  seed.accountProfiles=[{id:'joint',name:'Gezamenlijk',identifier:'NL01JOINT',accountOwner:'gezamenlijk'},{id:'dion-account',name:'Dion',identifier:'NL01DION',accountOwner:'dion'},{id:'dara-account',name:'Dara',identifier:'NL01DARA',accountOwner:'dara'}];
  // Seed the actual book boundary before bootstrap. Removing persisted account profiles
  // afterwards correctly triggers the account-deletion guard on approval.
  if(householdOnly)seed.accountProfiles=seed.accountProfiles.filter(profile=>profile.accountOwner==='gezamenlijk');
  await page.clock.setFixedTime(new Date('2026-08-25T12:00:00Z'));
  await page.route('https://**',route=>route.abort());
  await page.addInitScript(value=>{if(!localStorage.getItem('finize-budget-planner-v1'))localStorage.setItem('finize-budget-planner-v1',JSON.stringify(value));},seed);
  await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await page.evaluate(({householdOnly,cardPurchase})=>{
    if(householdOnly){
      FinizeAccountView.book=()=> 'household';
      FinizeAccountView.transferOwners=()=> ['gezamenlijk','dion','dara'];
    }else state.accountProfiles=[
      {id:'joint',name:'Gezamenlijk',identifier:'NL01JOINT',accountOwner:'gezamenlijk'},
      {id:'dion-account',name:'Dion',identifier:'NL01DION',accountOwner:'dion'},
      {id:'dara-account',name:'Dara',identifier:'NL01DARA',accountOwner:'dara'}
    ];
    state.recurringFixedExpenses=[
      {id:'fixed-energy',begindatum:'2026-01-01',actief:true,naam:'Energie',financialFor:'gezamenlijk',rekening:'gezamenlijk',amountHistory:[{effectiveFrom:'2026-01-01',amount:100}],monthOverrides:{}}
    ];
    state.spaardoelen.gezamenlijk=[{id:'goal-buffer',naam:'Buffer',doelbedrag:1000,algespaard:0}];
    window.__reviewDraft={
      id:'review-layout',fileName:'review.csv',bank:'ING',format:'ing',status:'concept',accountProfileId:'joint',accountOwner:'gezamenlijk',
      rows:[
        {id:'review-row',certainty:'nakijken',recognitionState:'known',duplicate:false,reasons:[],bankOriginal:{valid:true,amount:-100,description:'Leverancier',rawDescription:'Leverancier',bankDate:'2026-08-05',accountIdentifier:'NL01JOINT',counterpartyAccount:'NL01OTHER',fingerprint:'review-row',lineNumber:1},processing:{processingDate:'2026-08-05',processedAmount:100,description:'Leverancier',budgetOwner:'gezamenlijk',category:'Overig',transactionType:'uitgave',include:true,note:'',fixedExpenseId:'',fixedAmountMode:'none',savingsGoalId:'',sourceAccountProfileId:'',destinationAccountProfileId:'',repaymentAllocations:[],budgetItemId:'',splits:[],advanceMode:'auto'}},
        {id:'unknown-row',certainty:'onbekend',recognitionState:'unknown',duplicate:false,reasons:['geen herkenningsregel'],bankOriginal:{valid:true,amount:-12,description:'Nieuwe winkel',rawDescription:'Nieuwe winkel',bankDate:'2026-08-06',accountIdentifier:'NL01JOINT',counterpartyAccount:'',fingerprint:'unknown-row',lineNumber:2},processing:{processingDate:'2026-08-06',processedAmount:12,description:'Nieuwe winkel',budgetOwner:'gezamenlijk',category:'Ongecategoriseerd',transactionType:'uitgave',include:true,note:'',fixedExpenseId:'',fixedAmountMode:'none',savingsGoalId:'',sourceAccountProfileId:'',destinationAccountProfileId:'',repaymentAllocations:[],budgetItemId:'',splits:[],advanceMode:'auto'}},
        {id:'approved-row',certainty:'goedgekeurd',recognitionState:'known',approvalSource:'manual',approvedAt:'2026-08-05T12:00:00.000Z',duplicate:false,reasons:[],bankOriginal:{valid:true,amount:-8,description:'Goedgekeurde winkel',rawDescription:'Goedgekeurde winkel',bankDate:'2026-08-07',accountIdentifier:'NL01JOINT',counterpartyAccount:'NL02OTHER',fingerprint:'approved-row',lineNumber:3},processing:{processingDate:'2026-08-07',processedAmount:8,description:'Goedgekeurde winkel',budgetOwner:'gezamenlijk',category:'Overig',transactionType:'uitgave',include:true,note:'',fixedExpenseId:'',fixedAmountMode:'none',savingsGoalId:'',sourceAccountProfileId:'',destinationAccountProfileId:'',repaymentAllocations:[],budgetItemId:'',splits:[],advanceMode:'auto'}}
      ],
      summary:{}
    };
    if(householdOnly){
      const r=window.__reviewDraft.rows[0];
      r.accountOwner='gezamenlijk';r.accountProfileId=window.__reviewDraft.accountProfileId;
    }
    if(cardPurchase){
      const r=window.__reviewDraft.rows[0];
      r.bankOriginal.description=r.bankOriginal.rawDescription='Testwinkel Kaartnr: **** Datum: 31-07-2026 Tijd: 15:15';
      const proposal=window.FinizeUpdate4Runtime.classifyOriginal(r.bankOriginal,state.accountProfiles[0]);
      r.processing.processingDate=proposal.processing.processingDate;
    }
    window.FinizeUpdate4Runtime.testRenderDraftModal(window,window.__reviewDraft);
    document.querySelector('.u4-section-review').open=true;
  },{householdOnly,cardPurchase});
  return page.locator('[data-u4-row="review-row"]');
}

test('bankregel openen toont één verwerking en behoudt oorspronkelijke gegevens',async({page},info)=>{
 await page.setViewportSize({width:390,height:844});const row=await openReview(page);
 const before=await page.evaluate(()=>JSON.stringify({state,original:window.__reviewDraft.rows[0].bankOriginal}));
 await expect(row.locator('.u4-row-grid')).toBeHidden();await expect(row.locator('[data-u4-select-approval]')).toBeVisible();await row.screenshot({path:info.outputPath('bankimport-compact.png')});
 await row.locator('[data-u4-focus-open]').click();await expect(page.locator('.u4-import-modal')).toHaveClass(/u4-focus-mode/);await expect(row.getByRole('heading',{name:'Transactie aanpassen'})).toBeVisible();
 await expect(row.locator('[data-u4-field="processingDate"]')).toBeHidden();
 await row.getByText('Geavanceerde opties',{exact:true}).click();
 await expect(row.locator('[data-u4-field="processingDate"]')).toBeVisible();await expect(row.locator('[data-u4-field="processedAmount"]')).toBeVisible();await expect(row.locator('[data-u4-approve]')).toBeVisible();
 await page.screenshot({path:info.outputPath('banktransactie-aanpassen.png')});
 await row.getByRole('button',{name:'Overboeking',exact:true}).click();await expect(page.locator('.u4-import-modal')).toHaveClass(/u4-focus-mode/);await expect(row.locator('[data-u4-field="savingsGoalId"]')).toBeVisible();
 await row.locator('[data-u4-focus-back]').click();await expect(page.locator('.u4-import-modal')).not.toHaveClass(/u4-focus-mode/);expect(await page.evaluate(()=>JSON.stringify({state,original:window.__reviewDraft.rows[0].bankOriginal}))).toBe(before);
});

test('bankregel verwerken vanuit de gerichte weergave vraagt de bestaande goedkeuring',async({page})=>{
 await page.setViewportSize({width:390,height:844});const row=await openReview(page);await row.locator('[data-u4-focus-open]').click();await row.locator('[data-u4-approve]').click();await expect.poll(()=>page.evaluate(()=>state.transactions.some(tx=>tx.importTransactionId==='review-row'&&tx.processingStatus==='goedgekeurd'))).toBe(true);
 await expect(page.locator('#u4ImportModalRoot')).toBeHidden();
 await expect(page.locator('[data-ledger-add]:visible')).toBeVisible();
});

test('compacte regels blijven selecteerbaar voor groepsgoedkeuring',async({page})=>{
 const row=await openReview(page);await row.locator('[data-u4-select-approval]').check();await expect(row.locator('[data-u4-select-approval]')).toBeChecked();await expect(page.locator('[data-u4-approve-selection]')).toBeVisible();await expect(row.locator('.u4-row-grid')).toBeHidden();
});

for(const width of [320,390])test(`mobiele importacties zijn bereikbaar zonder hoge vaste actiebalk ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:740});
  await openReview(page);
  const before=await page.evaluate(()=>JSON.stringify(state));
  const footer=page.locator('#u4-import-actions'),shortcut=page.getByRole('link',{name:'Naar acties ↓',exact:true});
  expect(await footer.evaluate(e=>getComputedStyle(e).position)).toBe('static');
  await expect(shortcut).toBeInViewport();
  await shortcut.click();
  await expect(footer.getByRole('button',{name:'Concept opslaan',exact:true})).toBeInViewport();
  await expect(footer.getByRole('button',{name:'Goedgekeurde verwerken',exact:true})).toBeInViewport();
  await expect(footer).toBeFocused();
  expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);
});

test('importcontrole splitst onbekend, nakijken en alleen handmatig goedgekeurd',async({page})=>{
  await openReview(page);
  await expect(page.locator('.u4-section-unknown > summary')).toContainText('Onbekend');
  await expect(page.locator('.u4-section-review > summary')).toContainText('Nakijken');
  await expect(page.locator('.u4-section-approved > summary')).toContainText('Goedgekeurd');
  await expect(page.locator('.u4-section-unknown [data-u4-row="unknown-row"]')).toHaveCount(1);
  await expect(page.locator('.u4-section-review [data-u4-row="review-row"]')).toHaveCount(1);
  await page.locator('.u4-section-approved > summary').click();
  await expect(page.locator('.u4-section-approved [data-u4-row="approved-row"]')).toHaveCount(1);
});

test('gedeeltelijke verwerking houdt onbekende regels open en activeert expliciete goedkeuring',async({page})=>{
  await openReview(page);
  expect(await page.evaluate(()=>state.transactions.filter(tx=>tx.recordRole!=='bank-source'&&tx.importBatchId==='review-test').length)).toBe(0);
  await page.locator('[data-u4-row="review-row"] [data-u4-focus-open]').click();
  await page.locator('[data-u4-row="review-row"] [data-u4-approve]').click();
  await expect(page.locator('.u4-section-approved [data-u4-row="review-row"]')).toHaveCount(1);
  await expect.poll(()=>page.evaluate(()=>state.transactions.some(tx=>tx.importTransactionId==='review-row'&&tx.processingStatus==='goedgekeurd'))).toBe(true);
  expect(await page.evaluate(()=>({certainty:window.__reviewDraft.rows[0].certainty,source:window.__reviewDraft.rows[0].approvalSource}))).toEqual({certainty:'goedgekeurd',source:'manual'});
});

test('CSV-controle toont vier hoofdvelden en alleen relevante vervolgkeuzes',async({page})=>{
  const row=await openReview(page);
  await row.locator('[data-u4-focus-open]').click();
  await expect(row.locator('.u4-row-grid > label')).toHaveCount(4);
  await expect(row.locator('.u4-row-grid')).toContainText('Betaaldatum');
  await expect(row.locator('.u4-row-grid')).toContainText('Bedrag');
  await expect(row.locator('.u4-row-grid')).toContainText('Budgeteigenaar');
  await expect(row.locator('.u4-row-grid')).toContainText('Transactie');
  await expect(page.locator('.u4-profile-section')).not.toHaveAttribute('open','');
  await expect(page.locator('.u4-bulk-section')).not.toHaveAttribute('open','');

  await row.locator('[data-u4-family]').selectOption('inkomen');
  await expect(row.locator('[data-u4-field="transactionType"]')).toBeVisible();
  await expect(row.locator('.u4-dependent-grid')).toContainText('Soort inkomen');
  expect(await page.evaluate(()=>window.__reviewDraft.rows[0].processing.transactionType)).toBe('overige-inkomsten');

  await row.locator('[data-u4-family]').selectOption('sparen');
  await expect(row.locator('[data-u4-field="savingsGoalId"]')).toBeVisible();
  await row.locator('[data-u4-field="savingsGoalId"]').selectOption('goal-buffer');
  expect(await page.evaluate(()=>window.__reviewDraft.rows[0].processing.savingsGoalId)).toBe('goal-buffer');

  await row.locator('[data-u4-family]').selectOption('uitgave');
  await row.locator('[data-u4-field="category"]').selectOption('Vaste lasten');
  await expect(row.locator('[data-u4-field="fixedExpenseId"]')).toBeVisible();
  await row.locator('[data-u4-field="fixedExpenseId"]').selectOption('fixed-energy');
  expect(await page.evaluate(()=>({type:window.__reviewDraft.rows[0].processing.transactionType,fixed:window.__reviewDraft.rows[0].processing.fixedExpenseId}))).toEqual({type:'vaste-last',fixed:'fixed-energy'});

  await row.locator('[data-u4-family]').selectOption('zakgeld');
  await expect(row.locator('[data-u4-field="budgetOwner"] option')).toHaveText(['Kies de persoon','Dion','Dara']);
  await row.locator('[data-u4-field="budgetOwner"]').selectOption('dion');
  expect(await page.evaluate(()=>window.__reviewDraft.rows[0].processing.transactionType)).toBe('maandelijkse-bijdrage');

  await row.locator('[data-u4-family]').selectOption('extra-bijdrage');
  expect(await page.evaluate(()=>window.__reviewDraft.rows[0].processing.transactionType)).toBe('extra-bijdrage');

  await row.locator('[data-u4-family]').selectOption('overboeking');
  await expect(row.locator('[data-u4-field="sourceAccountProfileId"]')).toBeVisible();
  await expect(row.locator('[data-u4-field="destinationAccountProfileId"]')).toBeVisible();

  await row.locator('[data-u4-family]').selectOption('terugbetaling');
  await expect(row.locator('.u4-dependent-grid')).toContainText('Soort terugbetaling');

  await row.locator('[data-u4-family]').selectOption('niet-meetellen');
  expect(await page.evaluate(()=>({type:window.__reviewDraft.rows[0].processing.transactionType,include:window.__reviewDraft.rows[0].processing.include}))).toEqual({type:'niet-meetellen',include:false});
});

test('de vier hoofdvelden blijven op telefoon leesbaar',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const row=await openReview(page);
  await row.locator('[data-u4-focus-open]').click();
  const columns=await row.locator('.u4-row-grid').evaluate(element=>getComputedStyle(element).gridTemplateColumns.split(' ').length);
  expect(columns).toBe(1);
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
  expect(overflow).toBe(false);
});

for(const width of [390,1440])test(`gezinsoverschrijving op ${width}px zonder privé-bankprofiel`,async({page},info)=>{
  await page.setViewportSize({width,height:844});
  const row=await openReview(page,{householdOnly:true});
  // Confirm the fixture genuinely started without private bank profiles.
  expect(await page.evaluate(()=>state.accountProfiles.map(p=>p.accountOwner))).toEqual(['gezamenlijk']);
  await row.locator('[data-u4-focus-open]').click();
  if(width<768){
    await row.getByRole('button',{name:'Overboeking',exact:true}).click();
    await row.locator('.tx-choices select').selectOption('overboeking');
  }else await row.locator('[data-u4-family]').selectOption('overboeking');
  const target=row.locator('[data-u4-field="transferCounterpartyOwner"]');
  await expect(target.locator('option')).toHaveText(['Kies gezinsrekening','Dion','Dara']);
  await expect(row.locator('[data-u4-field="destinationAccountProfileId"]')).toHaveCount(0);
  await target.selectOption('dara');
  await expect(target).toHaveValue('dara');
  await row.screenshot({path:info.outputPath('gezinsoverschrijving.png')});
  await row.locator('[data-u4-approve]').click();
  await expect.poll(()=>page.evaluate(()=>state.transactions.some(tx=>tx.importTransactionId==='review-row'&&tx.processing?.transferCounterpartyOwner==='dara'))).toBe(true);
});

for(const width of [390,1280])test(`splitsen behoudt Meer, scrollpositie en bedragen bij ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:700});
  const row=await openReview(page);
  await row.locator('[data-u4-focus-open]').click();
  const more=row.locator('details');
  await more.locator('summary').click();
  const add=row.locator('[data-u4-add-split]');
  const scroller=page.locator('.u4-import-modal');
  await add.click();
  await expect(row.locator('[data-u4-split]')).toHaveCount(2);
  await expect(more).toHaveAttribute('open','');
  await add.scrollIntoViewIfNeeded();
  const before=await scroller.evaluate(el=>el.scrollTop);
  expect(before).toBeGreaterThan(50);
  await add.click();
  await expect(row.locator('[data-u4-split]')).toHaveCount(3);
  await expect(more).toHaveAttribute('open','');
  await expect.poll(()=>scroller.evaluate(el=>el.scrollTop)).toBeGreaterThanOrEqual(before-8);
  const amount=row.locator('[data-u4-split-field="amount"]').first();
  await amount.fill('20');
  await amount.blur();
  await expect(amount).toHaveValue('20');
  await expect(more).toHaveAttribute('open','');
  const remove=row.locator('[data-u4-remove-split]').last();
  await remove.click();
  await page.locator('.remove-confirm .danger-ghost').press('Space',{delay:3200});
  await expect(row.locator('[data-u4-split]')).toHaveCount(2);
  await expect(more).toHaveAttribute('open','');
  expect(await page.evaluate(()=>window.__reviewDraft.rows[0].processing.splits.length)).toBe(2);
});

test('mobiele bankregel behoudt het origineel bij wijzigen, splitsen en uitsluiten',async({page})=>{
  await page.setViewportSize({width:320,height:740});
  const row=await openReview(page);
  const original=()=>page.evaluate(()=>window.__reviewDraft.rows[0].bankOriginal);
  const before=await original();
  await row.locator('[data-u4-focus-open]').click();
  await row.getByRole('button',{name:'Meer',exact:true}).click();
  await row.getByRole('button',{name:'Terugbetaling',exact:true}).click();
  await expect(row.locator('.u4-dependent-grid')).toContainText('Soort terugbetaling');
  await row.getByRole('button',{name:'Uitgave',exact:true}).click();
  await row.locator('[data-u4-add-split]').click();
  const first=row.locator('[data-u4-split="0"]');
  await first.getByRole('button',{name:'Vaste last',exact:true}).click();
  await expect(first.locator('[data-u4-split-field=fixedExpenseId]')).toBeVisible();
  await first.getByRole('button',{name:'Budget',exact:true}).click();
  await first.locator('[data-u4-split-field=destination]').selectOption('Overig');
  await expect(row.locator('.u4-allocation')).toContainText('Volledig verdeeld');
  expect(await row.locator('.u4-allocation .progress-track').evaluate(el=>el.clientWidth)).toBeGreaterThan(180);
  await row.getByText('Geavanceerde opties',{exact:true}).click();
  await row.locator('[data-u4-field=processingDate]').fill('2026-08-03');
  await row.locator('[data-u4-field=include]').selectOption('false');
  await expect(row.locator('[data-u4-family]')).toHaveValue('niet-meetellen');
  expect(await original()).toEqual(before);
});

for(const width of [390,1280]){
  test('F22 toont afwijkende budgetmaand bij controle op '+width+'px',async({page})=>{
    await page.setViewportSize({width,height:844});
    const row=await openReview(page,{cardPurchase:true});
    await row.locator('[data-u4-focus-open]').click();
    await expect(row.locator('[data-u4-budget-month]')).toBeVisible();
    await expect(row.locator('[data-u4-budget-month]')).toHaveText('Budget voor juli 2026 · 31-07-2026');
    await expect(row.locator('.u4-compact-date')).toContainText('05-08-2026');
    await row.locator('[data-u4-approve]').click();
    await expect.poll(()=>page.evaluate(()=>state.transactions.find(tx=>tx.importTransactionId==='review-row'&&tx.approvedProcessing)?.approvedProcessing.processingDate)).toBe('2026-07-31');
  });
}
