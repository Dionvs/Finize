const { expect, test } = require('@playwright/test');

function parseEuro(text) {
  return Number(String(text).replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.'));
}

test('desktop spaardoelen en data back-up renderen volledig', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && !message.text().includes('firestore.googleapis.com')) errors.push(message.text());
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await expect(page.locator('#tab-dashboard .p3-allowance-row')).toHaveCount(2);
  const allowances=await page.locator('#tab-dashboard .p3-allowance-row strong').allTextContents();
  const scenario=await page.evaluate(()=>FinizeUpdate3.scenarioResult());
  expect(allowances.map(parseEuro)).toEqual([scenario.dion.zakgeld,scenario.dara.zakgeld]);
  await page.locator('.v4-sidebar [data-tab="gezamenlijk"]').click();
  const income=page.locator('#tab-gezamenlijk .icon-kpi').filter({has:page.locator('.metric-label',{hasText:'Totaal gezamenlijk inkomen'})});
  const total=parseEuro(await income.locator('.metric-value').innerText());
  const sources=await income.locator('.personal-income-sources strong').allTextContents();
  expect(sources.length).toBeGreaterThan(0);
  expect(sources.map(parseEuro).reduce((a,b)=>a+b,0)).toBeCloseTo(total,2);

  await page.locator('.v4-sidebar [data-tab="dion"]').click();
  const dionBudget = page.locator('#tab-dion .card').filter({ hasText: 'Budgetgebruik deze maand' }).first();
  await expect(dionBudget).toBeVisible();
  await expect(dionBudget.locator('.progress-item').first()).toBeVisible();
  await dionBudget.getByRole('button', { name: 'Maandbudgetten van Dion wijzigen' }).click();
  const dionBudgetDialog = page.getByRole('dialog', { name: 'Variabele lasten aanpassen' });
  await expect(dionBudgetDialog.getByRole('heading', { name: 'Dion variabele lasten' })).toBeVisible();
  await expect(dionBudgetDialog.getByRole('spinbutton', { name: 'Maandbudget' }).first()).toBeVisible();
  const budgetScope = dionBudgetDialog.getByRole('combobox', { name: 'Geldigheid' });
  await expect(budgetScope).toHaveValue('from');
  await expect(budgetScope.locator('option')).toHaveCount(2);
  await expect(dionBudgetDialog.getByRole('button', { name: 'Opslaan' })).toBeVisible();
  await dionBudgetDialog.getByRole('button', { name: 'Sluiten' }).click();
  await page.getByRole('button', { name: 'Spaargeld van Dion voor deze maand aanpassen' }).click();
  const personalSavingDialog = page.getByRole('dialog', { name: 'Spaargeld van Dion aanpassen' });
  await expect(personalSavingDialog.getByText('Over deze maand',{exact:true})).toBeVisible();
  await expect(personalSavingDialog.getByRole('spinbutton', { name: 'Handmatig spaarbedrag voor deze maand' })).toBeVisible();
  await expect(personalSavingDialog.getByRole('button', { name: 'Gebruik Over deze maand' })).toBeVisible();
  await personalSavingDialog.getByRole('button', { name: 'Annuleren' }).click();
  await expect(page.locator('.overview-kpi-row [data-u3-planning-owner="dion"]')).toBeVisible();
  await expect(page.locator('#tab-dion .u5-joint-activity-row')).toHaveCount(1);
  await expect(page.locator('#tab-dion .u5-fixed-costs-overview')).toBeVisible();
  await expect(page.locator('#tab-dion .u5-joint-goals-preview')).toBeVisible();
  await expect(page.locator('#tab-dion .manage-stack')).not.toContainText('Eigen vaste lasten');
  await page.locator('.overview-kpi-row [data-u3-planning-owner="dion"]').click();
  const dionFixedDialog = page.getByRole('dialog');
  await expect(dionFixedDialog.getByRole('heading', { name: 'Dion vaste lasten' })).toBeVisible();
  const fixedIds=await dionFixedDialog.locator('[data-joint-fixed-id]').evaluateAll(rows=>rows.map(row=>row.dataset.jointFixedId));
  expect(fixedIds.length).toBeGreaterThan(0);
  expect(await page.evaluate(ids=>ids.map(id=>FinizePlanning.fixed(getSelectedMonth()).find(row=>row.id===id)?.financialFor),fixedIds)).toEqual(fixedIds.map(()=>'dion'));
  await dionFixedDialog.getByRole('button', { name: 'Sluiten' }).click();

  await page.locator('.v4-sidebar [data-tab="dara"]').click();
  const daraBudget = page.locator('#tab-dara .card').filter({ hasText: 'Budgetgebruik deze maand' }).first();
  await expect(daraBudget).toBeVisible();
  await expect(daraBudget.locator('.progress-item').first()).toBeVisible();
  await daraBudget.getByRole('button', { name: 'Maandbudgetten van Dara wijzigen' }).click();
  await expect(page.getByRole('dialog', { name: 'Variabele lasten aanpassen' }).getByRole('heading', { name: 'Dara variabele lasten' })).toBeVisible();
  await page.getByRole('dialog', { name: 'Variabele lasten aanpassen' }).getByRole('button', { name: 'Sluiten' }).click();
  await expect(page.locator('.overview-kpi-row [data-u3-planning-owner="dara"]')).toBeVisible();
  await expect(page.locator('#tab-dara .u5-fixed-costs-overview')).toBeVisible();
  await expect(page.locator('#tab-dara .u5-joint-goals-preview')).toBeVisible();

  await page.locator('.v4-sidebar [data-tab="gezamenlijk"]').click();
  await expect(page.locator('#tab-gezamenlijk .u5-joint-budget-card')).toBeVisible();
  await page.locator('#tab-gezamenlijk .u5-joint-budget-card').getByRole('button', { name: 'Gezamenlijke maandbudgetten wijzigen' }).click();
  await expect(page.getByRole('dialog', { name: 'Variabele lasten aanpassen' }).getByRole('heading', { name: 'Variabele lasten', exact: true })).toBeVisible();
  await page.getByRole('dialog', { name: 'Variabele lasten aanpassen' }).getByRole('button', { name: 'Sluiten' }).click();
  await expect(page.locator('#tab-gezamenlijk')).not.toContainText('Recente gezamenlijke uitgaven');
  await expect(page.locator('.overview-kpi-row [data-u3-planning-owner="gezamenlijk"]')).toBeVisible();
  await expect(page.locator('#tab-gezamenlijk .u5-fixed-costs-overview')).toBeVisible();
  const jointGoals=page.locator('#tab-gezamenlijk .u5-joint-goals-preview');
  await expect(jointGoals).toBeVisible();
  await expect(jointGoals.locator('.goal-table')).toBeVisible();
  await expect(jointGoals.getByRole('button',{name:'Spaargeld van deze maand aanpassen'})).toBeVisible();
  await expect(page.locator('#tab-gezamenlijk .overview-kpi-row')).toContainText('Over deze maand');
  await expect(page.locator('#tab-gezamenlijk .manage-stack')).not.toContainText('Sparen');
  await expect(page.locator('#tab-gezamenlijk .manage-stack')).not.toContainText('Beheer vaste lasten');

  await page.locator('.v4-sidebar [data-tab="spaardoelen"]').click();
  await expect(page.locator('#tab-spaardoelen .u5-goal-master')).toBeVisible();
  await expect(page.locator('#tab-spaardoelen .u5-goal-list-card').first()).toBeVisible();
  await expect(page.locator('#tab-spaardoelen .u5-goal-detail')).toBeVisible();

  await page.locator('.v4-sidebar [data-tab="data"]').click();
  await expect(page.locator('#tab-data .u5-data-sections')).toBeVisible();
  await expect(page.locator('#btnExport')).toBeVisible();
  await expect(page.locator('#btnRestoreBackup')).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});

test('persoonlijke spaardoelen met subdoelen klappen op desktop open',async({page})=>{
  await page.setViewportSize({width:1280,height:900});
  await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await page.evaluate(()=>{
    state.spaardoelen.dion=[{
      id:'desktop-subgoals',naam:'Koffie-uitrusting',doelbedrag:400,algespaard:150,doeldatum:'2027-12-31',
      vasteInleg:0,rendement:0,rendementPeriode:'jaarlijks',favoriet:true,eigenaar:'dion',ratoVerdeling:true,
      subdoelen:[
        {id:'machine',naam:'Espressomachine',doelbedrag:300,gespaard:150,link:'',voltooid:false},
        {id:'molen',naam:'Koffiemolen',doelbedrag:100,gespaard:0,link:'',voltooid:false}
      ]
    }];
    document.querySelector('.v4-sidebar [data-tab="dion"]').click();
  });
  const card=page.locator('#tab-dion .u5-joint-goals-preview');
  const toggle=card.getByRole('button',{name:'Koffie-uitrusting'});
  const panel=card.locator('.goal-table-subgoal-detail');
  await expect(toggle).toHaveAttribute('aria-expanded','false');
  await expect(panel).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded','true');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('Espressomachine');
  await expect(panel).toContainText('Koffiemolen');
  await toggle.press('Enter');
  await expect(panel).toBeHidden();
  await toggle.press('Space');
  await expect(panel).toBeVisible();
  await page.locator('.v4-sidebar [data-tab="spaardoelen"]').click();
  await page.locator('[data-open-goal-editor="dion:desktop-subgoals"]:visible').first().click();
  await page.locator('#incomeEditModal details summary',{hasText:'Subdoelen'}).click();
  const editor=page.locator('#incomeEditModal .goal-detail-editor');
  await expect(editor).toBeVisible();
  expect(await editor.evaluate(element=>element.getBoundingClientRect().width)).toBeGreaterThan(800);
  const rowOverflow=await editor.locator('.u2-subgoal-row').evaluateAll(rows=>rows.map(row=>row.scrollWidth-row.clientWidth));
  expect(Math.max(...rowOverflow)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test('subdoelen zijn rechtstreeks in de spaardoelentabel uitklapbaar en bewerkbaar',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await page.evaluate(async()=>{
    await commitChange(()=>{
    state.spaardoelen.dion=[{
      id:'table-subgoals',naam:'Koffie-uitrusting',doelbedrag:400,algespaard:150,doeldatum:'2027-12-31',
      vasteInleg:0,rendement:0,rendementPeriode:'jaarlijks',favoriet:true,eigenaar:'dion',ratoVerdeling:true,
      subdoelen:[
        {id:'table-machine',naam:'Espressomachine',doelbedrag:300,gespaard:150,link:'',voltooid:false},
        {id:'table-molen',naam:'Koffiemolen',doelbedrag:100,gespaard:0,link:'',voltooid:false}
      ]
    }];
    });
    document.querySelector('.v4-sidebar [data-tab="spaardoelen"]').click();
  });
  await page.getByRole('button',{name:'Tabelweergave'}).click();
  await expect(page.locator('#tab-spaardoelen .u5-goal-table-stack').getByRole('heading',{name:'Dion'})).toBeVisible();
  const toggle=page.locator('[data-table-subgoal-toggle][data-goal-id="table-subgoals"]');
  const panel=page.locator('#manage-subgoals-spaardoelen-dion-table-subgoals');
  await expect(toggle).toHaveAttribute('aria-expanded','false');
  await toggle.click();
  await expect(panel).toBeVisible();
  await expect(panel.locator('[data-goal-subgoal-edit]')).toHaveCount(2);
  await panel.locator('[data-subgoal-id="table-machine"][data-goal-subgoal-field="naam"]').fill('Nieuwe espressomachine');
  await panel.locator('[data-subgoal-id="table-machine"][data-goal-subgoal-field="naam"]').press('Tab');
  await expect(panel).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>state.spaardoelen.dion[0].subdoelen[0].naam)).toBe('Nieuwe espressomachine');
  await panel.locator('[data-subgoal-id="table-machine"][data-goal-subgoal-field="doelbedrag"]').fill('350');
  await panel.locator('[data-subgoal-id="table-machine"][data-goal-subgoal-field="doelbedrag"]').press('Tab');
  await expect.poll(()=>page.evaluate(()=>state.spaardoelen.dion[0].doelbedrag)).toBe(450);
  await panel.getByRole('button',{name:'+ Subdoel'}).click();
  await expect.poll(()=>page.evaluate(()=>state.spaardoelen.dion[0].subdoelen.length)).toBe(3);
  await expect(panel).toBeVisible();
  const overflow=await panel.locator('.goal-table-subgoal-editor').evaluate(element=>element.scrollWidth-element.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test('mobiel en desktop beheren vaste lasten via dezelfde canonieke editor',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  const legacyBefore=await page.evaluate(()=>{

    state.recurringFixedExpenses.push({
      id:'parity-joint',naam:'Pariteit gezamenlijke last',categorie:'Wonen',bedrag:80,rekening:'gezamenlijk',financialFor:'gezamenlijk',
      frequentieAantal:1,frequentieEenheid:'maanden',begindatum:'2026-01-01',einddatum:'',afschrijfdatum:'',actief:true,
      distributionMode:'income-ratio',amountHistory:[{id:'amount-parity-joint',effectiveFrom:'2026-01-01',amount:80}],monthOverrides:{},recognition:{}
    });
    state.recurringFixedExpenses.push({
      id:'parity-personal',naam:'Pariteit persoonlijk',categorie:'Overig',bedrag:25,rekening:'dion',financialFor:'dion',
      frequentieAantal:1,frequentieEenheid:'maanden',begindatum:'2026-01-01',einddatum:'',afschrijfdatum:'',actief:true,
      distributionMode:'equal',amountHistory:[{id:'amount-parity-personal',effectiveFrom:'2026-01-01',amount:25}],monthOverrides:{},recognition:{}
    });
    renderActiveTab();
    return JSON.stringify(state.planning.gezamenlijk.vasteLasten);
  });

  await page.locator('.v4-bottom-nav [data-tab="gezamenlijk"]').click();
  await expect(page.locator('#tab-gezamenlijk [data-open-owner-fixed]')).toHaveCount(0);
  const mobileFixed=page.locator('#tab-gezamenlijk [data-u3-planning-owner="gezamenlijk"]');
  await expect(mobileFixed).toBeVisible();
  await mobileFixed.click();
  const planning=page.getByRole('dialog');
  await expect(planning.getByRole('heading',{name:'Gezamenlijk vaste lasten'})).toBeVisible();
  await planning.locator('.u3-admin-row').filter({hasText:'Pariteit gezamenlijke last'}).click();await page.getByRole('dialog').locator('summary',{hasText:'Extra instellingen'}).click();
  const editor=page.getByRole('dialog');
  await expect(editor.locator('#u3RecDistributionField')).toBeVisible();
  await editor.locator('#u3RecDistribution').selectOption('equal');
  await editor.locator('#u3RecDebitDay').selectOption('5');
  await editor.locator('#u3RecSave').click();
  await expect.poll(()=>page.evaluate(()=>FinizePlanning.fixed(state.meta.selectedMonth).find(item=>item.id==='parity-joint')?.distributionMode)).toBe('equal');
  await expect.poll(()=>page.evaluate(()=>FinizePlanning.fixed(state.meta.selectedMonth).find(item=>item.id==='parity-joint')?.afschrijfdag)).toBe(5);
  expect(await page.evaluate(()=>JSON.stringify(state.planning.gezamenlijk.vasteLasten))).toBe(legacyBefore);
  expect(await page.evaluate(()=>FinizePlanning.fixed(getSelectedMonth()).find(x=>x.id==='parity-joint').distributionMode)).toBe('equal');
  await page.getByRole('dialog').getByRole('button',{name:'Sluiten'}).click();

  for(const width of [768,1024,1280]){
    await page.setViewportSize({width,height:900});
    await page.evaluate(()=>renderActiveTab());
    await expect(page.locator('#tab-gezamenlijk [data-u3-planning-owner="gezamenlijk"]').first()).toBeVisible();
  }
  await page.locator('#tab-gezamenlijk [data-u3-planning-owner="gezamenlijk"]').first().click();
  const desktopRow=page.getByRole('dialog').locator('.u3-admin-row').filter({hasText:'Pariteit gezamenlijke last'});
  await expect(desktopRow).toBeVisible();
  await desktopRow.click();await page.getByRole('dialog').locator('summary',{hasText:'Extra instellingen'}).click();
  await page.getByRole('dialog').locator('#u3RecDistribution').selectOption('income-ratio');
  await page.getByRole('dialog').locator('#u3RecSave').click();
  await expect.poll(()=>page.evaluate(()=>FinizePlanning.fixed(state.meta.selectedMonth).find(item=>item.id==='parity-joint')?.distributionMode)).toBe('income-ratio');
  await page.getByRole('dialog').getByRole('button',{name:'Sluiten'}).click();

  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>renderActiveTab());
  await page.locator('#tab-gezamenlijk [data-u3-planning-owner="gezamenlijk"]').click();
  expect(await page.evaluate(()=>FinizePlanning.fixed(getSelectedMonth()).find(x=>x.id==='parity-joint').distributionMode)).toBe('income-ratio');
  await page.getByRole('dialog').getByRole('button',{name:'Sluiten'}).click();

  await page.locator('.v4-bottom-nav [data-tab="dion"]').click();
  await page.locator('#tab-dion [data-u3-planning-owner="dion"]').click();
  await page.getByRole('dialog').locator('.u3-admin-row').filter({hasText:'Pariteit persoonlijk'}).click();await page.getByRole('dialog').locator('summary',{hasText:'Extra instellingen'}).click();
  await expect(page.getByRole('dialog').locator('#u3RecDistributionField')).toBeHidden();
  await expect(page.getByRole('dialog').locator('#u3RecDistribution')).toBeDisabled();
  await page.setViewportSize({width:360,height:800});
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test('de gedeelde mobiele editor bewaart 50/50 in de normale tijdlijn',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await page.evaluate(()=>{

    state.recurringFixedExpenses.push({
      id:'parity-after-sale',naam:'Last na verkoop',categorie:'Wonen',bedrag:120,rekening:'gezamenlijk',financialFor:'gezamenlijk',
      frequentieAantal:1,frequentieEenheid:'maanden',begindatum:'2026-01-01',einddatum:'',afschrijfdatum:'',actief:true,
      distributionMode:'income-ratio',amountHistory:[{id:'amount-parity-after-sale',effectiveFrom:'2026-01-01',amount:120}],monthOverrides:{},recognition:{}
    });
    renderActiveTab();
  });
  await page.locator('.v4-bottom-nav [data-tab="gezamenlijk"]').click();
  await page.locator('#tab-gezamenlijk [data-u3-planning-owner="gezamenlijk"]').click();
  await page.getByRole('dialog').locator('.u3-admin-row').filter({hasText:'Last na verkoop'}).click();await page.getByRole('dialog').locator('summary',{hasText:'Extra instellingen'}).click();
  const editor=page.getByRole('dialog');
  await expect(editor.locator('#u3RecDistribution')).toHaveValue('income-ratio');
  await expect(editor.locator('#u3RecDistribution').locator('option').first()).toHaveText('Naar rato · Dion minimaal 40%');
  await editor.locator('#u3RecDistribution').selectOption('equal');
  await editor.locator('#u3RecSave').click();
  await expect.poll(()=>page.evaluate(()=>FinizePlanning.fixed(state.meta.selectedMonth).find(item=>item.id==='parity-after-sale')?.distributionMode)).toBe('equal');
  await page.getByRole('dialog').locator('[data-joint-fixed-id="parity-after-sale"]').click();
  await page.getByRole('dialog').locator('summary',{hasText:'Extra instellingen'}).click();
  await expect(page.locator('#u3RecDistribution')).toHaveValue('equal');
});

test('mobiel voegt een canonieke vaste last met maanduitzondering toe en kan die stoppen',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await page.evaluate(()=>{renderActiveTab();});
  const month=await page.evaluate(()=>getSelectedMonth());
  const legacyBefore=await page.evaluate(()=>JSON.stringify(state.planning.gezamenlijk.vasteLasten));
  await page.locator('.v4-bottom-nav [data-tab="gezamenlijk"]').click();
  await page.locator('#tab-gezamenlijk [data-u3-planning-owner="gezamenlijk"]').click();
  await page.getByRole('dialog').locator('[data-u3-add-recurring="fixed"]').click();
  const editor=page.getByRole('dialog');
  await editor.locator('summary',{hasText:'Extra instellingen'}).click();
  await editor.locator('#u3RecName').fill('Mobiele canonieke last');
  await editor.locator('#u3RecAmount').fill('42.50');
  await editor.locator('#u3RecCategory').fill('Test');
  await editor.locator('#u3RecDebitDay').selectOption('12');
  await editor.locator('#u3RecDistribution').selectOption('equal');
  await editor.locator('#u3RecScope').selectOption('once');
  await editor.locator('#u3RecSave').click();
  await expect.poll(()=>page.evaluate(()=>state.recurringFixedExpenses.find(item=>item.naam==='Mobiele canonieke last')?.distributionMode)).toBe('equal');
  await expect.poll(()=>page.evaluate(selectedMonth=>state.recurringFixedExpenses.find(item=>item.naam==='Mobiele canonieke last')?.amountHistory.find(entry=>entry.effectiveFrom===selectedMonth)?.amount,month)).toBe(42.5);
  expect(await page.evaluate(()=>JSON.stringify(state.planning.gezamenlijk.vasteLasten))).toBe(legacyBefore);
  const row=page.getByRole('dialog').locator('.u3-admin-row').filter({hasText:'Mobiele canonieke last'});
  await row.click();await page.getByRole('dialog').locator('summary',{hasText:'Extra instellingen'}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Stoppen na deze maand'}).click();
  await expect.poll(()=>page.evaluate(()=>state.recurringFixedExpenses.find(item=>item.naam==='Mobiele canonieke last')?.validUntil)).toBeTruthy();
  const stoppedOccurrences=await page.evaluate(selectedMonth=>{
    const item=state.recurringFixedExpenses.find(row=>row.naam==='Mobiele canonieke last');
    const [year,number]=selectedMonth.split('-').map(Number);
    const previousDate=new Date(year,number-2,1);
    const nextDate=new Date(year,number,1);
    const key=date=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}`;
    return {
      previous:FinizeUpdate3.plannedOccurrences([item],key(previousDate)).length,
      current:FinizeUpdate3.plannedOccurrences([item],selectedMonth).length,
      next:FinizeUpdate3.plannedOccurrences([item],key(nextDate)).length
    };
  },month);
  expect(stoppedOccurrences.current).toBeGreaterThan(0);
  expect(stoppedOccurrences.next).toBe(0);
});

test('een vaste last kan naast stoppen vanaf de gekozen maand worden verwijderd',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await page.evaluate(()=>commitChange(()=>{

    state.recurringFixedExpenses.push({
      id:'remove-fixed-test',naam:'Te verwijderen last',categorie:'Test',bedrag:12.34,rekening:'gezamenlijk',financialFor:'gezamenlijk',
      frequentieAantal:1,frequentieEenheid:'maanden',begindatum:'2026-01-01',einddatum:'',actief:true,
      amountHistory:[{id:'amount-remove-fixed',effectiveFrom:'2026-01-01',amount:12.34}],monthOverrides:{},recognition:{}
    });
  },{render:false}));
  await page.locator('.v4-bottom-nav [data-tab="gezamenlijk"]').click();
  await page.locator('#tab-gezamenlijk [data-u3-planning-owner="gezamenlijk"]').click();
  await page.getByRole('dialog').locator('.u3-admin-row').filter({hasText:'Te verwijderen last'}).click();await page.getByRole('dialog').locator('summary',{hasText:'Extra instellingen'}).click();
  await expect(page.getByRole('dialog').getByRole('button',{name:'Stoppen na deze maand'})).toBeVisible();
  await page.getByRole('dialog').locator('#u3RecDelete').click();
  await page.locator('.remove-confirm .danger-ghost').press('Space',{delay:3200});
  await expect(page.getByRole('dialog').locator('.u3-admin-row').filter({hasText:'Te verwijderen last'})).toHaveCount(0);
  await expect(page.getByRole('dialog').locator('[data-u3-add-recurring="fixed"]')).toBeVisible();
  const result=await page.evaluate(async()=>{
    const durable=await DataAdapter.readDurableState();
    const month=durable.meta.selectedMonth;
    const [year,number]=month.split('-').map(Number);
    const previous=`${new Date(year,number-2,1).getFullYear()}-${String(new Date(year,number-2,1).getMonth()+1).padStart(2,'0')}`;
    const item=durable.recurringFixedExpenses.find(row=>row.id==='remove-fixed-test');
    return {
      preserved:!!item,
      active:item?.actief,
      current:FinizeUpdate3.plannedOccurrences([item],month).length,
      previous:FinizeUpdate3.plannedOccurrences([item],previous).length
    };
  });
  expect(result).toEqual({preserved:true,active:true,current:0,previous:1});
  await expect(page.getByRole('dialog').locator('.u3-admin-row').filter({hasText:'Te verwijderen last'})).toHaveCount(0);
});

test('vaste lasten laten hun verdeling aanpassen en bewaren de administratieve afschrijfdag',async({page})=>{
  await page.setViewportSize({width:1280,height:900});
  await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await page.evaluate(()=>{

    state.recurringFixedExpenses.push({
      id:'admin-fixed-date',naam:'Administratieve last',categorie:'Wonen',bedrag:73.45,rekening:'gezamenlijk',financialFor:'gezamenlijk',
      frequentieAantal:1,frequentieEenheid:'maanden',begindatum:'2026-01-01',einddatum:'',afschrijfdatum:'',actief:true,
      amountHistory:[{id:'amount-admin-fixed',effectiveFrom:'2026-01-01',amount:73.45}],monthOverrides:{},recognition:{text:'',counterparty:'',amountTolerance:5}
    });
    document.querySelector('.v4-sidebar [data-tab="gezamenlijk"]').click();
  });
  await page.locator('.overview-kpi-row [data-u3-planning-owner="gezamenlijk"]').click();
  const planning=page.getByRole('dialog');
  const row=planning.locator('.u3-admin-row').filter({hasText:'Administratieve last'});
  await expect(row).toBeVisible();
  const ratioResult=await page.evaluate(()=>({zakgeld:FinizeUpdate3.scenarioResult().dion.zakgeld,ratio:FinizeUpdate3.scenarioResult().effDion}));
  await row.click();await page.getByRole('dialog').locator('summary',{hasText:'Extra instellingen'}).click();
  const editor=page.getByRole('dialog');
  await expect(editor.locator('#u3RecDistribution')).toHaveValue('income-ratio');
  await editor.locator('#u3RecDistribution').selectOption('equal');
  await editor.locator('#u3RecDebitDay').selectOption('24');
  await editor.locator('#u3RecSave').click();
  await expect.poll(()=>page.evaluate(()=>FinizePlanning.fixed(state.meta.selectedMonth).find(item=>item.id==='admin-fixed-date')?.afschrijfdag)).toBe(24);
  await expect.poll(()=>page.evaluate(()=>FinizePlanning.fixed(state.meta.selectedMonth).find(item=>item.id==='admin-fixed-date')?.distributionMode)).toBe('equal');
  const equalZakgeld=await page.evaluate(()=>FinizeUpdate3.scenarioResult().dion.zakgeld);
  const expectedEqual=Math.round((ratioResult.zakgeld+73.45*(ratioResult.ratio-.5))*100)/100;
  expect(Math.abs(equalZakgeld-expectedEqual)).toBeLessThanOrEqual(.011);
  expect(await page.evaluate(()=>FinizePlanning.fixed(state.meta.selectedMonth).find(item=>item.id==='admin-fixed-date')?.bedrag)).toBe(73.45);
  const savedRow=page.getByRole('dialog').locator('.u3-admin-row').filter({hasText:'Administratieve last'});
  await expect(savedRow).toContainText('24');

  await page.setViewportSize({width:390,height:844});
  await savedRow.click();await page.getByRole('dialog').locator('summary',{hasText:'Extra instellingen'}).click();
  await expect(page.getByRole('dialog').locator('#u3RecDistribution')).toBeVisible();
  await expect(page.getByRole('dialog').locator('#u3RecDistribution')).toHaveValue('equal');
  await page.getByRole('dialog').getByRole('button',{name:'Annuleren',exact:true}).click();

  await page.getByRole('dialog').getByRole('button',{name:'Sluiten'}).click();
  await page.setViewportSize({width:1280,height:900});
  await page.evaluate(()=>{

    state.recurringFixedExpenses.push({id:'admin-mortgage',naam:'Hypotheek test',categorie:'Huis',bedrag:1000,rekening:'gezamenlijk',financialFor:'gezamenlijk',frequentieAantal:1,frequentieEenheid:'maanden',begindatum:'2026-01-01',einddatum:'',actief:true,amountHistory:[{id:'amount-admin-mortgage',effectiveFrom:'2026-01-01',amount:1000}],monthOverrides:{},recognition:{},legacyKind:'hypotheek'});
    renderActiveTab();
  });
  await page.locator('.overview-kpi-row [data-u3-planning-owner="gezamenlijk"]').click();
  await page.getByRole('dialog').locator('[data-joint-fixed-id="admin-mortgage"]').click();
  await page.getByRole('dialog').locator('summary',{hasText:'Extra instellingen'}).click();
  await expect(page.locator('#u3RecDistribution')).toHaveValue('income-ratio');
});

test('spaardoelkaarten wijzigen direct van volgorde zonder beheerpop-up',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await page.evaluate(()=>{
    state.spaardoelen.dion=[
      {id:'direct-a',naam:'Eerste doel',doelbedrag:100,algespaard:0,doeldatum:'2027-12-31',vasteInleg:0,rendement:0,rendementPeriode:'jaarlijks',favoriet:false,eigenaar:'dion',ratoVerdeling:true,subdoelen:[]},
      {id:'direct-b',naam:'Tweede doel',doelbedrag:200,algespaard:0,doeldatum:'2027-12-31',vasteInleg:0,rendement:0,rendementPeriode:'jaarlijks',favoriet:false,eigenaar:'dion',ratoVerdeling:true,subdoelen:[]}
    ];
    document.querySelector('.v4-bottom-nav [data-tab="spaardoelen"]').click();
  });
  const ownerSection=page.locator('.mobile-goal-section').filter({has:page.getByRole('heading',{name:'Dion',exact:true})});
  await expect(ownerSection.locator('[data-reorder-goal]')).toHaveCount(2);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(ownerSection.getByRole('button',{name:'Eerste doel omhoog'})).toBeDisabled();
  await expect(ownerSection.getByRole('button',{name:'Tweede doel omlaag'})).toBeDisabled();
  const arrowBoxes=await ownerSection.locator('.goal-direct-order-arrow').evaluateAll(buttons=>buttons.map(button=>({width:button.getBoundingClientRect().width,height:button.getBoundingClientRect().height})));
  // De huidige mobiele toegankelijkheidsregels vereisen een aanraakvlak van 44 px.
  arrowBoxes.forEach(box=>{expect(box.width).toBe(44);expect(box.height).toBe(44);});
  await ownerSection.getByRole('button',{name:'Tweede doel omhoog'}).click();
  await expect.poll(()=>page.evaluate(()=>state.spaardoelen.dion.map(goal=>goal.id).join(','))).toBe('direct-b,direct-a');
  await ownerSection.getByRole('button',{name:'Tweede doel omlaag'}).click();
  await expect.poll(()=>page.evaluate(()=>state.spaardoelen.dion.map(goal=>goal.id).join(','))).toBe('direct-a,direct-b');
  await ownerSection.getByRole('button',{name:'+ Spaardoel'}).click();
  await expect(page.getByRole('heading',{name:'Spaardoel bewerken'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Spaardoelen beheren'})).toHaveCount(0);
  await expect.poll(()=>page.evaluate(()=>state.spaardoelen.dion.length)).toBe(3);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.getByRole('button',{name:'Sluiten'}).click();

  await page.setViewportSize({width:768,height:900});
  await page.evaluate(()=>{state.spaardoelen.dion[0].naam='olympische spelen 2032 met een extra lange naam';renderActiveTab();});
  const desktopCard=page.locator('.u5-goal-list-card').filter({hasText:'olympische spelen 2032'});
  await expect(desktopCard).toBeVisible();
  const fit=await desktopCard.evaluate(card=>{
    const title=card.querySelector('.u5-goal-list-title strong').getBoundingClientRect();
    const percent=card.querySelector(':scope > b').getBoundingClientRect();
    const bounds=card.getBoundingClientRect();
    return {overflow:card.scrollWidth-card.clientWidth,titleRight:title.right,percentLeft:percent.left,percentRight:percent.right,boundsRight:bounds.right};
  });
  expect(fit.overflow).toBeLessThanOrEqual(1);
  expect(fit.titleRight).toBeLessThanOrEqual(fit.percentLeft);
  expect(fit.percentRight).toBeLessThanOrEqual(fit.boundsRight);
});

test('budgetten openen op desktop transacties en zijn op mobiel bewerkbaar', async ({ page }) => {
  await page.setViewportSize({ width:1280, height:900 });
  await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await page.locator('.v4-sidebar [data-tab="dion"]').click();
  const desktopBudget=page.locator('#tab-dion .budget-usage-button').first();
  const category=await desktopBudget.locator('strong').innerText();
  await desktopBudget.click();
  const transactionsModal=page.locator('#transactionModal.open .budget-transactions-modal');
  await expect(transactionsModal.getByRole('heading',{name:category})).toBeVisible();
  await expect(transactionsModal).toContainText(/transactie/);
  await transactionsModal.getByRole('button',{name:'Sluiten'}).click();

  await page.setViewportSize({ width:390, height:844 });
  await page.reload();
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await page.locator('.v4-bottom-nav [data-tab="gezamenlijk"]').click();
  const jointEdit=page.locator('#tab-gezamenlijk [data-open-owner-variable="gezamenlijk"]');
  await expect(jointEdit).toContainText('Wijzig');
  await expect(jointEdit).toBeVisible();
  await expect.poll(async()=> (await jointEdit.boundingBox())?.height??0).toBeGreaterThanOrEqual(44);
  await jointEdit.click();
  const jointDialog=page.getByRole('dialog',{name:'Variabele lasten aanpassen'});
  await expect(jointDialog.getByRole('heading',{name:'Variabele lasten',exact:true})).toBeVisible();
  await jointDialog.getByRole('button',{name:'Sluiten'}).click();

  await page.locator('.v4-bottom-nav [data-tab="dion"]').click();
  const personalEdit=page.locator('#tab-dion [data-open-owner-variable="dion"]');
  await expect(personalEdit).toContainText('Wijzig');
  await personalEdit.click();
  const personalDialog=page.getByRole('dialog',{name:'Variabele lasten aanpassen'});
  await expect(personalDialog.getByRole('heading',{name:'Dion variabele lasten'})).toBeVisible();
  await personalDialog.getByRole('button',{name:'Sluiten'}).click();
});

test('mobiele spaardoelbalken volgen de beschikbare kaartbreedte', async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 900 });
  await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await page.locator('.v4-bottom-nav [data-tab="gezamenlijk"]').click();
  await page.locator('#tab-gezamenlijk [data-open-income-overview="gezamenlijk"]').click();
  const income=page.getByRole('dialog');
  const total=parseEuro(await income.locator('.metric-value').innerText());
  const sources=await income.locator('.personal-income-sources strong').allTextContents();
  expect(sources.length).toBeGreaterThan(0);
  expect(sources.map(parseEuro).reduce((a,b)=>a+b,0)).toBeCloseTo(total,2);
  await income.getByRole('button',{name:'Sluiten',exact:true}).click();
  await page.locator('.v4-bottom-nav [data-tab="spaardoelen"]').click();
  const measurements=await page.locator('#tab-spaardoelen .mt-goal-copy').evaluateAll(items=>items.map(item=>{
    const amount=item.querySelector(':scope > span'),bar=item.querySelector('.progress-track'),inleg=item.querySelector('.mt-goal-month');
    return {amount:amount.getBoundingClientRect().width,bar:bar.getBoundingClientRect().width,inleg:inleg.getBoundingClientRect().width,overflow:item.scrollWidth-item.clientWidth};
  }));
  expect(measurements.length).toBeGreaterThan(0);
  measurements.forEach(item=>{
    expect(item.amount).toBeGreaterThan(100);
    expect(item.bar).toBeCloseTo(item.amount,0);
    expect(item.inleg).toBeCloseTo(item.amount,0);
    expect(item.overflow).toBeLessThanOrEqual(1);
  });
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});
