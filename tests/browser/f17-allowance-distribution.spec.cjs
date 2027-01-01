const {test,expect}=require('@playwright/test');
const {boot,navigate}=require('./helpers/v118-ux-fixture.cjs');

for(const width of [390,1280])test('F17 · uitleg alleen via info op '+width,async({page})=>{
  await boot(page,width,false);
  await page.evaluate(()=>commitChange(target=>{
    target.planning.verdeling.history=[{effectiveFrom:'2026-10',method:'standard',calculationVersion:2}];
  },{throwOnError:true}));
  await navigate(page,'dashboard');
  const mobile=width<768;
  if(mobile)await page.locator('[data-p3-action="distribution"]').click();
  const scope=page.locator(mobile?'#incomeEditModal':'.p3-allowance');
  const info=scope.getByRole('button',{name:'Uitleg over de zakgeldberekening',exact:true});
  const steps=scope.locator('.allowance-steps');
  await expect(scope.locator('.p3-allowance-row')).toHaveCount(2);
  await expect(steps).toBeHidden();
  await info.click();
  await expect(steps).toBeVisible();
  await expect(steps).toContainText('Lasten 50/50');
  await expect(steps).toContainText('Verdeelsleutel');
  await steps.locator('summary').click();
  await expect(steps.getByText(/Geplande spaarinleg/)).toBeVisible();
  expect(await steps.evaluate(element=>element.scrollWidth<=element.clientWidth)).toBe(true);
  if(mobile)await info.click();
  else await scope.locator('[data-p3-close-info="allowance"]').click();
  await expect(steps).toBeHidden();
});

test('Tekortmelding bewerkt uitsluitend zakgeld en sparen van de gekozen maand',async({page})=>{
  await boot(page,390,false);
  await page.evaluate(()=>commitChange(target=>{
    target.planning.verdeling.history=[{effectiveFrom:'2026-10',method:'standard',calculationVersion:2,
      amountMode:'fixed',amountCents:1000000}];
  },{throwOnError:true}));
  await navigate(page,'dashboard');
  const notice=page.locator('[data-p3-summary] .u2-warning');
  await expect(notice).toContainText('Tekort van');
  await notice.getByText('Deze maand aanpassen').click();
  const form=page.locator('#incomeEditModal form');
  await form.locator('[name=allowance]').fill('100');
  await form.locator('[name=saving]').fill('75');
  await expect(form.locator('output')).toContainText('Extra naar gezamenlijke spaardoelen');
  await form.getByRole('button',{name:'Alleen deze maand opslaan'}).click();
  await expect(form).toBeHidden();
  await expect(notice).toContainText('Zakgeld aangepast');
  await page.reload();
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await page.evaluate(()=>window.__finizeLoadFinancialBook());
  const plans=await page.evaluate(()=>['2026-10','2026-11'].map(month=>
    window.FinizeTransactions.forecast(month).allowanceBasis.owners.gezamenlijk.allowance));
  expect(plans[0]).toMatchObject({total:100,baseSaving:75,adjusted:true});
  expect(plans[1]).toMatchObject({total:10000,adjusted:false});
});

test('Zakgeldmaximum verdeelt het overschot over gezamenlijke doelen met ruimte',async({page})=>{
  await boot(page,390,false);
  await page.evaluate(()=>commitChange(target=>{
    target.planning.verdeling.history=[{effectiveFrom:'2026-10',method:'standard',calculationVersion:2,
      amountMode:'maximum',amountCents:10000}];
    target.monthlySavingOverrides['2026-10']={gezamenlijk:50};
  },{throwOnError:true}));
  await navigate(page,'spaardoelen');
  const input=page.locator('#savingsPlan');
  await expect(input).toHaveValue('50.00');
  await expect(page.locator('.savings-total')).toContainText('Extra uit zakgeld');
  await page.locator('[data-allocation]').click();
  const amounts=await page.locator('.savings-allocation dd').allTextContents();
  const cents=amounts.map(text=>Number(text.replace(/[^0-9]/g,'')));
  expect(cents[0]).toBeGreaterThan(5000);
  expect(cents[1]+cents[2]).toBe(cents[0]);
  expect(cents[3]).toBe(0);
  expect(cents).toHaveLength(4);
  await page.getByRole('button',{name:'Terug',exact:true}).click();
  await page.setViewportSize({width:1280,height:900});
  await page.evaluate(()=>commitChange(target=>{
    for(const goal of target.spaardoelen.gezamenlijk)goal.ratoVerdeling=false;
  },{throwOnError:true}));
  await navigate(page,'spaardoelen');
  const group=page.locator('.u5-goal-processing-actions');
  await expect(group).toContainText('onverdeeld spaargeld');
});
