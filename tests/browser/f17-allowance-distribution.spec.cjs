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
