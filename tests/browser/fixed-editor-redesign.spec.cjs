const {openAccount}=require('./helpers/v118-ux-fixture.cjs');
const {test,expect}=require('@playwright/test');const visual=require('../fixtures/v50-visual-state.json');const {state}=require('../helpers/package5-fixture.cjs');
function fixture(){const s={...visual,...state()};s.meta.selectedMonth='2026-10';s.monthRecords={};s.transactions=[];s.recurringFixedExpenses=[{id:'editor-test',naam:'Voorbeeld energie',categorie:'Energie',rekening:'gezamenlijk',financialFor:'gezamenlijk',bedrag:90,begindatum:'2026-01-01',afschrijfdag:25,actief:true,frequentieAantal:1,frequentieEenheid:'maanden',amountHistory:[{effectiveFrom:'2026-01-01',amount:90}],monthOverrides:{}}];return s;}
async function boot(page,width){page.on('pageerror',e=>console.log('PAGEERROR',e.message));await page.setViewportSize({width,height:900});await page.clock.setFixedTime(new Date('2026-10-26T12:00:00Z'));await page.route('https://**',r=>r.abort());await page.addInitScript(s=>localStorage.setItem('finize-budget-planner-v1',JSON.stringify(s)),fixture());await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);await openAccount(page,'gezamenlijk');await page.locator('#tab-gezamenlijk [data-u3-planning-owner="gezamenlijk"]:visible').first().click();await page.getByRole('button',{name:'Voorbeeld energie bewerken'}).click();}
for(const width of [320,390,1440])test(`aanpassen bewaren en annuleren ${width}`,async({page},info)=>{
 await boot(page,width);const dialog=page.getByRole('dialog');await expect(dialog.getByRole('heading',{name:width<768?'Vaste last bewerken':'Vaste last aanpassen'})).toBeVisible();await expect(dialog.locator('.fixed-editor-extra')).not.toHaveAttribute('open');await expect(page.locator('#u3RecCategory')).toHaveValue('Energie');await expect(page.locator('#u3RecFor')).toHaveValue('gezamenlijk');
 expect(await dialog.evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);await page.screenshot({path:info.outputPath(`vaste-last-editor-${width}.png`)});
 await page.locator('#u3RecName').fill('Niet opslaan');page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Annuleren'}).click();await expect(page.getByRole('button',{name:'Voorbeeld energie bewerken'})).toBeVisible();await page.getByRole('button',{name:'Voorbeeld energie bewerken'}).click();await expect(page.locator('#u3RecName')).toHaveValue('Voorbeeld energie');
 await page.locator('#u3RecFor').selectOption('dion');await page.locator('#u3RecAmount').fill('95');await page.locator('#u3RecScope').selectOption('once');await page.locator('#u3RecSave').click();
 await expect.poll(()=>page.evaluate(()=>FinizePlanning.fixed('2026-10').find(r=>r.id==='editor-test')?.rekening)).toBe('dion');const saved=await page.evaluate(()=>{const x=state.recurringFixedExpenses.find(r=>r.id==='editor-test');return {now:FinizePlanning.fixed('2026-10').find(r=>r.id==='editor-test'),future:FinizePlanning.fixed('2026-11').find(r=>r.id==='editor-test'),x};});expect(saved.now.rekening).toBe('dion');expect(saved.now.financialFor).toBe('dion');expect(saved.now.bedrag).toBe(95);expect(saved.future.rekening).toBe('gezamenlijk');expect(saved.future.bedrag).toBe(90);
});
test('extra instellingen en weekfrequentie blijven werken',async({page})=>{await boot(page,390);await page.locator('#u3RecPreset').selectOption('custom');await page.locator('#u3RecUnit').selectOption('weken');await expect(page.locator('#u3RecDebitDay')).toBeDisabled();await page.getByText('Extra instellingen').click();await expect(page.locator('#u3RecStart')).toBeVisible();await expect(page.locator('#u3RecDistribution')).toBeVisible();await page.locator('#u3RecFrequency').fill('2');await page.locator('#u3RecSave').click();await expect.poll(()=>page.evaluate(()=>FinizePlanning.fixed('2026-10').find(r=>r.id==='editor-test')?.frequentieEenheid)).toBe('weken');const config=await page.evaluate(()=>FinizePlanning.fixed('2026-10').find(r=>r.id==='editor-test'));expect(config.frequentieEenheid).toBe('weken');expect(config.frequentieAantal).toBe(2);});
test('stoppen geldt na deze maand en verwijderen bewaart eerdere planning',async({page})=>{await boot(page,390);await page.getByText('Extra instellingen').click();await page.getByRole('button',{name:'Stoppen na deze maand'}).click();await expect.poll(()=>page.evaluate(()=>state.recurringFixedExpenses.find(r=>r.id==='editor-test').validUntil)).toBe('2026-11');expect(await page.evaluate(()=>!!FinizePlanning.fixed('2026-10').find(r=>r.id==='editor-test'))).toBe(true);await page.getByRole('button',{name:'Voorbeeld energie bewerken'}).click();await page.getByRole('button',{name:'Vaste last verwijderen'}).click();
 const hold=page.locator('.remove-confirm .danger-ghost');
 await hold.press('Space',{delay:350});
 await expect(hold.locator('progress')).toHaveJSProperty('value',0);
 await expect(page.locator('.remove-confirm')).toBeVisible();
 await hold.press('Escape');
 await expect(page.locator('#u3RecDelete')).toBeFocused();
 await page.locator('#u3RecDelete').click();
 await hold.press('Enter',{delay:3200});
 await expect.poll(()=>page.evaluate(()=>state.recurringFixedExpenses.find(r=>r.id==='editor-test').validUntil)).toBe('2026-10');expect(await page.evaluate(()=>!!FinizePlanning.fixed('2026-09').find(r=>r.id==='editor-test'))).toBe(true);});
test('jaarlijkse post toevoegen met rekening voor dezelfde persoon',async({page})=>{await boot(page,390);await page.getByRole('button',{name:'Terug naar vaste lasten'}).click();await page.getByRole('dialog').getByRole('button',{name:'Vaste last toevoegen'}).click();await page.locator('#u3RecName').fill('Voorbeeld jaarlijkse post');await page.locator('#u3RecAmount').fill('120');await page.locator('#u3RecPreset').selectOption('yearly');await page.locator('#u3RecFor').selectOption('dara');await page.getByRole('dialog').getByRole('button',{name:'Opslaan'}).click();await expect.poll(()=>page.evaluate(()=>state.recurringFixedExpenses.some(x=>x.naam==='Voorbeeld jaarlijkse post'))).toBe(true);const item=await page.evaluate(()=>state.recurringFixedExpenses.find(x=>x.naam==='Voorbeeld jaarlijkse post'));expect(item.financialFor).toBe('dara');expect(item.rekening).toBe('dara');expect(item.frequentieEenheid).toBe('jaren');});
test('afwijkende bestaande afschrijfrekening blijft zichtbaar vóór opslaan',async({page})=>{await boot(page,390);await page.getByRole('button',{name:'Terug naar vaste lasten'}).click();await page.evaluate(()=>{state.recurringFixedExpenses[0].rekening='dion';});await page.getByRole('button',{name:'Voorbeeld energie bewerken'}).click();await expect(page.getByText(/Huidige afschrijfrekening: Dion/)).toBeVisible();await expect(page.locator('#u3RecFor')).toHaveValue('gezamenlijk');});
test('desktopvensters passen op 1024px en mobiele velden blijven onder elkaar',async({page},info)=>{await boot(page,1024);const dialog=page.getByRole('dialog');const name=await page.locator('#u3RecName').boundingBox(),category=await page.locator('#u3RecCategory').boundingBox();expect(Math.abs(name.y-category.y)).toBeLessThan(2);expect(category.x).toBeGreaterThan(name.x+name.width);expect(await dialog.evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);await page.getByRole('button',{name:'Terug naar vaste lasten'}).click();expect(await page.getByRole('dialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);await page.getByRole('button',{name:'Voorbeeld energie bewerken'}).click();await page.setViewportSize({width:390,height:900});const mobileName=await page.locator('#u3RecName').boundingBox(),mobileCategory=await page.locator('#u3RecCategory').boundingBox();expect(mobileCategory.y).toBeGreaterThan(mobileName.y+mobileName.height);});


async function newIncome(page){
  await boot(page,390);
  await page.locator('[data-u3-close]').click();
  await page.locator('#bottomNav [data-tab=dashboard]').click();
  await page.locator('[data-p3-action=income]').click();
  await page.locator('[data-manage-income-sources]').click();
  await page.locator('[data-u3-add-recurring=income]').click();
}

test('mobiele inkomsten behouden eigen intervallen, datums en de drie rekeningvelden',async({page})=>{
  await newIncome(page);
  await expect(page.locator('#u3RecPreset')).toHaveValue('monthly');
  await expect(page.locator('#u3RecFor')).toBeHidden();
  await expect(page.locator('#u3RecEnd')).toBeHidden();
  await page.locator('#u3RecName').fill('Reiskosten');
  await page.locator('#u3RecAmount').fill('87.50');
  await page.locator('#u3RecOwner').selectOption('dion');
  await page.locator('#u3RecAccount').selectOption('gezamenlijk');
  await page.locator('#u3RecPreset').selectOption('custom');
  await page.locator('#u3RecFrequency').fill('2');
  await page.locator('#u3RecUnit').selectOption('maanden');
  await page.locator('#u3RecStart').fill('2026-10-25');
  await page.locator('#u3RecHasEnd').check();
  await page.locator('#u3RecEnd').fill('2027-01-31');
  await page.locator('.fixed-editor-extra summary').click();
  await page.locator('#u3RecCategory').selectOption('vergoeding/teruggave');
  await page.locator('#u3RecSave').click();
  const row=page.locator('.u3-admin-row').filter({hasText:'Reiskosten'});
  await row.getByRole('button',{name:'Bewerken'}).click();
  await expect(page.locator('#u3RecPreset')).toHaveValue('custom');
  await expect(page.locator('#u3RecFrequency')).toHaveValue('2');
  await expect(page.locator('#u3RecEnd')).toHaveValue('2027-01-31');
  await expect(page.locator('#u3RecOwner')).toHaveValue('dion');
  await expect(page.locator('#u3RecAccount')).toHaveValue('gezamenlijk');
  await expect(page.locator('#u3RecFor')).toHaveValue('gezamenlijk');
  await expect(page.locator('#u3RecCategory')).toHaveValue('vergoeding/teruggave');
  await page.locator('#u3RecHasEnd').uncheck();
  await page.locator('#u3RecPreset').selectOption('quarterly');
  await page.locator('#u3RecSave').click();
  await row.getByRole('button',{name:'Bewerken'}).click();
  await expect(page.locator('#u3RecPreset')).toHaveValue('quarterly');
  await expect(page.locator('#u3RecHasEnd')).not.toBeChecked();
  await expect(page.locator('#u3RecEnd')).toBeHidden();
});

for(const kind of ['income','fixed'])test(`alleen deze maand begrenst nieuwe mobiele post ${kind} ook na herladen`,async({page})=>{
  if(kind==='income')await newIncome(page);
  else{
    await boot(page,390);
    await page.locator('.recurring-head [data-u3-back-planning]').click();
    await page.locator('[data-u3-add-recurring=fixed]').click();
  }
  const name='Maandpost '+kind;
  const collection=kind==='income'?'recurringIncomeSources':'recurringFixedExpenses';
  const original=await page.evaluate(key=>JSON.stringify(state[key]),collection);
  await page.locator('#u3RecName').fill(name);
  await page.locator('#u3RecAmount').fill('87.50');
  await page.locator('#u3RecScope').selectOption('once');
  await page.locator('#u3RecStart').fill('2026-11-05');
  await page.locator('#u3RecSave').click();
  await expect(page.locator('#u3RecStart')).toBeVisible();
  expect(await page.evaluate(key=>JSON.stringify(state[key]),collection)).toBe(original);
  await page.locator('#u3RecStart').fill('2026-10-05');
  await page.locator('#u3RecSave').click();
  await expect(page.locator('#u3RecSave')).toHaveCount(0);
  const read=()=>page.evaluate(({name,collection})=>{
    const item=state[collection].find(row=>row.naam===name);
    return item&&['2026-09','2026-10','2026-11'].map(month=>FinizeUpdate3.plannedOccurrences([item],month).length);
  },{name,collection});
  expect(await read()).toEqual([0,1,0]);
  const edit=kind==='income'
    ?page.locator('.u3-admin-row').filter({hasText:name}).getByRole('button',{name:'Bewerken'})
    :page.getByRole('button',{name:name+' bewerken'});
  await edit.click();
  await expect(page.locator('#u3RecScope')).toHaveValue('once');
  await page.locator('#u3RecAmount').fill('105');
  await page.locator('#u3RecSave').click();
  await expect(page.locator('#u3RecSave')).toHaveCount(0);
  expect(await read()).toEqual([0,1,0]);
  expect(await page.evaluate(({name,collection})=>JSON.stringify(state[collection].filter(row=>row.naam!==name)),{name,collection})).toBe(original);
  await page.reload();
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  expect(await read()).toEqual([0,1,0]);
});
