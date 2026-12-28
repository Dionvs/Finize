const {test,expect}=require('@playwright/test');
const {boot,navigate}=require('./helpers/v118-ux-fixture.cjs');

for(const width of [195,320,390,430])test(`header en enkele navigatierij blijven bruikbaar op ${width}px`,async({page},info)=>{
 await boot(page,width,false,test.info().project.use.baseURL+'/');
 await page.evaluate(()=>{
  CloudAdapter.statusText=()=> 'Offline — wijzigingen lokaal bewaard; synchronisatie volgt zodra de verbinding terug is';
 });
 await navigate(page,'dion');
 const header=page.locator('#tab-dion .account-header');
 await expect(header.locator('.account-bank')).toContainText('Geen bankgegevens beschikbaar');
 await expect(header.locator('[data-p3-context="persoonlijk"]')).toHaveAttribute('aria-pressed','true');
 await expect(header.locator('[data-p3-person]')).toHaveCount(0);
 const boxes=await header.evaluate(h=>['.account-month','.p3-context','.account-bank'].map(selector=>h.querySelector(selector).getBoundingClientRect().toJSON()));
 expect(boxes[1].top).toBeGreaterThanOrEqual(boxes[0].bottom);
 expect(boxes[2].top).toBeGreaterThanOrEqual(boxes[1].bottom);
 for(const box of boxes){expect(box.left).toBeGreaterThanOrEqual(0);expect(box.right).toBeLessThanOrEqual(width);}
 expect(await header.evaluate(e=>e.scrollWidth-e.clientWidth)).toBeLessThanOrEqual(1);
 const navigation=page.locator('#bottomNav');
 const metrics=await navigation.locator('button:visible').evaluateAll(es=>es.map(e=>{const r=e.getBoundingClientRect(),label=e.querySelector('span:last-child');return {top:r.top,left:r.left,right:r.right,width:r.width,height:r.height,overflow:label.scrollWidth-label.clientWidth};}));
 expect(metrics).toHaveLength(4);
 for(let i=0;i<metrics.length;i++){
  expect(metrics[i].width).toBeGreaterThanOrEqual(44);expect(metrics[i].height).toBeGreaterThanOrEqual(44);
  expect(Math.abs(metrics[i].top-metrics[0].top)).toBeLessThanOrEqual(1);
  expect(metrics[i].overflow).toBeLessThanOrEqual(1);
  if(i)expect(metrics[i].left).toBeGreaterThanOrEqual(metrics[i-1].right);
 }
 await page.screenshot({path:info.outputPath(`header-nav-${width}.png`)});
 const before=await page.evaluate(()=>JSON.stringify(state));
 for(const button of await navigation.locator('button:visible').all()){
  const tab=await button.getAttribute('data-tab');await button.click();
  await expect(button).toHaveAttribute('aria-current','page');
  await expect(page.locator('#tab-'+(tab==='transactions'?'dion':tab))).toBeVisible();
  if(tab==='settings')await expect(page.locator('#tab-settings [data-profile-status]')).toContainText('synchronisatie volgt');
 }
 expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);
 // Focus must reveal a button outside the horizontal viewport as well.
 const first=navigation.locator('button:visible').first();await first.focus();await expect(first).toBeInViewport();
 const last=navigation.locator('button:visible').last();await last.focus();await expect(last).toBeInViewport();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
});

for(const width of [320,390])test(`compacte header en maandpil op ${width}px`,async({page},info)=>{
 await boot(page,width,false,test.info().project.use.baseURL+'/');await navigate(page,'gezamenlijk');
 await page.locator('#monthPickerButton').click();
 await page.locator('[data-month-value="2026-09"]').click();
 const header=page.locator('#tab-gezamenlijk .account-header');
 const month=header.locator('.account-month');
 expect((await month.boundingBox()).height).toBe(44);
 expect((await month.boundingBox()).width).toBe(width-24);
 await header.locator('[data-month-step="1"]').click();
 await expect(header.locator('#monthPickerButton')).toHaveAccessibleName('oktober 2026');
 await header.locator('[data-month-step="-1"]').click();
 await expect(header.locator('#monthPickerButton')).toHaveAccessibleName('september 2026');
 await header.screenshot({path:info.outputPath(`compact-header-${width}.png`)});
 await page.locator('#bottomNav [data-tab="transactions"]').click();
 const card=page.locator('#tab-gezamenlijk .ledger-list');
 await expect(card).toBeInViewport();
 const top=(await header.boundingBox());
 expect(top.y).toBe(0);
 expect((await card.boundingBox()).y).toBeGreaterThanOrEqual(top.height-1);
 await header.locator('[data-ledger-filter]').click();
 await expect(page.getByRole('button',{name:'Rekeningoverzicht'})).toHaveCount(0);
 await page.locator('.ledger-filter-dialog [data-u3-close]').click();
 await expect(card).toBeInViewport();
});
