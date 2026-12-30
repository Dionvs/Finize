const {test,expect}=require('@playwright/test'),visual=require('../fixtures/v50-visual-state.json'),{fixture}=require('../helpers/forecast-current-basis.cjs');
test.setTimeout(60000);
async function boot(page,width,settings){await page.setViewportSize({width,height:1000});await page.clock.setFixedTime(new Date('2026-10-26T12:00:00Z'));await page.route('https://**',r=>r.abort());await page.addInitScript(seed=>{if(!localStorage.getItem('finize-budget-planner-v1'))localStorage.setItem('finize-budget-planner-v1',JSON.stringify(seed));},{...visual,...fixture(settings)});await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);await expect(page.locator('.p3-savings-card')).toBeVisible();const filter=page.locator('[data-p3-filter]');
 await page.locator('[data-p3-details]').click();
 await expect(filter).toBeHidden();
 await expect(filter).toHaveValue('month');
 await expect(page.locator('[data-p3-day]')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 // Prognoseperiodes zijn alleen op grotere schermen instelbaar.
 await page.setViewportSize({width:1024,height:1000});
 await expect(filter).toBeVisible();}
for(const width of [320,390,430])test('current cash, graph and minimum share the future basis after past unreviewed salary '+width,async({page},info)=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await boot(page,width);const before=await page.evaluate(()=>JSON.stringify(state));
 await expect(page.locator('.p3-savings-balance [data-p3-action="balance"] strong')).toContainText('2.000,00');await expect(page.locator('.p3-chart-stat').first().locator(':scope > span > strong')).toContainText('1.900,00');
 for(const filter of ['month','7','14','custom','salary']){
  await page.locator('[data-p3-filter]').selectOption(filter);if(filter==='custom'){await page.locator('[data-p3-custom]').fill('2026-10-30');await page.locator('[data-p3-custom]').dispatchEvent('change');}
  await expect(page.locator('[data-p3-day]')).toBeVisible();await page.locator('[data-p3-day]').selectOption('2026-10-26');await expect(page.locator('[data-p3-point-detail]')).toContainText('Berekend eindsaldo: € 2.000,00');await expect(page.locator('.p3-chart-stat').first().locator(':scope > span > strong')).toContainText('1.900,00');if(filter==='month'){await expect(page.locator('[data-p3-point-detail]')).toContainText('Actuele saldobasis');await expect(page.locator('[data-p3-point-detail]')).toContainText('alleen in deze grafiek');}else await expect(page.locator('[data-p3-point-detail]')).not.toContainText('Actuele saldobasis');
 }
 await page.locator('[data-p3-day]').selectOption('2026-11-04');await expect(page.locator('[data-p3-point-detail]')).toContainText('Berekend eindsaldo: € 1.900,00');await expect(page.locator('[data-p3-day] option').last()).toHaveAttribute('value','2026-11-05');
 expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);expect(errors).toEqual([]);await page.setViewportSize({width,height:1000});
 await expect(page.locator('[data-p3-filter]')).toHaveValue('month');
 await expect(page.locator('[data-p3-filter]')).toBeHidden();
 await expect(page.locator('.p3-savings-card')).toBeVisible();
 await page.screenshot({path:info.outputPath('current-basis-'+width+'.png')});
});
test('calendar budget keeps the same November day in KPI, graph and selected-day details',async({page})=>{
 await boot(page,390,{pastSalary:false,budget:true});await page.locator('[data-p3-filter]').selectOption('salary');await expect(page.locator('.p3-chart-stat').first().locator(':scope > span > strong')).toContainText('986,64');await page.locator('[data-p3-day]').selectOption('2026-11-04');await expect(page.locator('[data-p3-point-detail]')).toContainText('Berekend eindsaldo: € 986,64');
});
