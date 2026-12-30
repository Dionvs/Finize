const {test,expect}=require('@playwright/test'),visual=require('../fixtures/v50-visual-state.json'),{fixture}=require('../helpers/month-end-savings.cjs');
test.setTimeout(60000);
async function boot(page,width,settings){await page.setViewportSize({width,height:1100});await page.clock.setFixedTime(new Date('2026-10-26T12:00:00Z'));await page.route('https://**',r=>r.abort());await page.addInitScript(seed=>{if(!localStorage.getItem('finize-budget-planner-v1'))localStorage.setItem('finize-budget-planner-v1',JSON.stringify(seed));},{...visual,...fixture(settings)});await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);await expect(page.locator('.p3-savings-card')).toBeVisible();}
for(const width of [320,390,430,1440])test('month-end savings replaces first KPI without changing plans or graph '+width,async({page},info)=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await boot(page,width);const before=await page.evaluate(()=>JSON.stringify(state)),card=page.locator('.p3-savings-card').first();await expect(page.locator('.p3-savings-card')).toHaveCount(1);await expect(card).toContainText('Veilig te sparen');await expect(card.locator('.p3-savings-date')).toContainText('31 oktober');await expect(card.locator('.p3-savings-amount')).toHaveText('€ 750,00');await expect(page.locator('#p3-info-free')).toContainText('Gepland sparen: € 500,00');await expect(page.locator('#p3-info-free')).toContainText('Extra ruimte: € 250,00');await expect(page.locator('[data-p3-outlook]')).not.toContainText('Vrij na verplichtingen');
 if(width<768){
  await page.locator('[data-p3-details]').click();
  const alignment=await card.evaluate(el=>{
   const title=el.querySelector('.p3-savings-copy h2');
   const date=el.querySelector('.p3-savings-date');
   const left=node=>{
    const range=document.createRange();
    range.selectNodeContents(node);
    return range.getBoundingClientRect().left;
   };
   return {offset:left(date.firstChild)-left(title.lastChild),color:getComputedStyle(date).color,
    secondary:getComputedStyle(date).getPropertyValue('--text-secondary').trim()};
  });
  expect(Math.abs(alignment.offset)).toBeLessThan(1);
  expect(alignment.color).toBe(await page.evaluate(color=>{
   const probe=document.createElement('span');
   probe.style.color=color;
   document.body.append(probe);
   const resolved=getComputedStyle(probe).color;
   probe.remove();
   return resolved;
  },alignment.secondary));
  await expect(page.locator('[data-p3-filter]')).toBeHidden();
  await expect(page.locator('[data-p3-filter]')).toHaveValue('month');
 }
 await expect(card).not.toContainText('Nog uit te voeren');await expect(card).not.toContainText('Al uitgevoerd');await expect(card.locator('.p3-savings-date')).toBeVisible();await expect(card.locator('[data-p3-info="free"]')).toBeVisible();
 if(width<768)await page.setViewportSize({width:1024,height:1100});
 for(const filter of ['7','14','custom','salary','month']){await page.locator('[data-p3-filter]').selectOption(filter);if(filter==='custom'){await page.locator('[data-p3-custom]').fill('2026-10-30');await page.locator('[data-p3-custom]').dispatchEvent('change');}await expect(card.locator('.p3-savings-amount')).toHaveText('€ 750,00');}
 if(width<768)await page.setViewportSize({width,height:1100});
 await card.locator('[data-p3-info="free"]').click();await expect(page.locator('#p3-info-free')).toContainText('geen geld dat vandaag vrij besteedbaar is');await expect(page.locator('#p3-info-free')).toContainText('Nodig vanaf volgende maand: € 2.000,00');await page.locator('[data-p3-close-info="free"]').click();await expect(page.locator('#p3-info-free')).not.toBeVisible();expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);expect(errors).toEqual([]);await page.screenshot({path:info.outputPath('month-end-'+width+'.png')});
});
test('future shortage and incomplete data are explicit instead of showing old spending capacity',async({page})=>{
 // November-only shortage: -1800 + 2000 + 1000 - 4000 = -2800;
 // required 3000 exceeds the 2750 opening. No December guard is needed.
 await boot(page,390,{late:4000});await expect(page.locator('.p3-savings-card').first()).toContainText('€ 0,00');await expect(page.locator('#p3-info-free')).toContainText('Extra ruimte: € 0,00');await expect(page.locator('[data-p3-savings-shortfall]')).toHaveCount(0);await expect(page.locator('.p3-chart-stat').first().locator('>span>strong')).toContainText('950,00');
 await page.evaluate(async()=>{
   await commitChange(()=>{state.recurringFixedExpenses[0].afschrijfdag='';},{throwOnError:true,render:false});
   renderActiveTab();
 });await expect(page.locator('.p3-savings-card').first().locator('.p3-savings-amount')).toHaveText('—');await expect(page.locator('[data-p3-outlook]')).toContainText('Spaarbedrag nog niet te berekenen');
 await expect(page.locator('[data-p3-savings-extra]')).toHaveCount(0);await expect(page.locator('#p3-info-free')).toContainText('Gepland sparen: € 500,00');
});
test('only informative plan changes: 750/600/150; plan above capacity: 300/500/0',async({page})=>{
 await boot(page,390);await page.evaluate(async()=>{
   await commitChange(()=>{state.monthlySavingOverrides={'2026-10':{gezamenlijk:600}};},{throwOnError:true,render:false});
   renderActiveTab();
 });
 const card=page.locator('.p3-savings-card').first();await expect(card.locator('.p3-savings-amount')).toHaveText('€ 750,00');await expect(page.locator('#p3-info-free')).toContainText('Gepland sparen: € 600,00');await expect(page.locator('#p3-info-free')).toContainText('Extra ruimte: € 150,00');
 await page.evaluate(async()=>{
   await commitChange(()=>{state.monthlySavingOverrides={};state.balanceCheckpoints[0].amountCents=230000;},{throwOnError:true,render:false});
   renderActiveTab();
 });await expect(card.locator('.p3-savings-amount')).toHaveText('€ 300,00');await expect(page.locator('#p3-info-free')).toContainText('Gepland sparen: € 500,00');await expect(page.locator('#p3-info-free')).toContainText('Extra ruimte: € 0,00');
});
for(const width of [320,390,430,1440])test('coverage is advisory while unavailable payment dates still block the amount '+width,async({page},info)=>{
 await boot(page,width);await page.evaluate(async()=>{
   await commitChange(()=>{state.balanceCheckpoints[0].asOfDate='2026-10-20';},{throwOnError:true,render:false});
   renderActiveTab();
 });const card=page.locator('.p3-savings-card').first();
 await expect(card.locator('.p3-savings-amount')).toHaveText('€ 750,00');await expect(page.locator('#p3-info-free')).toContainText('Extra ruimte: € 250,00');await expect(page.locator('[data-p3-outlook]')).not.toContainText('Spaarbedrag nog niet te berekenen');
 await card.locator('[data-p3-info="free"]').click();await expect(page.locator('#p3-info-free')).toContainText('Werk zelf je bank bij op de laatste dag van de maand');await expect(page.locator('#p3-info-free')).toContainText('Niet bevestigd');await page.locator('[data-p3-close-info="free"]').click();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await page.screenshot({path:info.outputPath('coverage-advisory-'+width+'.png')});
 await page.evaluate(async()=>{
   await commitChange(()=>{state.recurringFixedExpenses[0].afschrijfdag='';},{throwOnError:true,render:false});
   renderActiveTab();
 });await expect(card.locator('.p3-savings-amount')).toHaveText('—');await expect(card.locator('[data-p3-savings-extra]')).toHaveCount(0);await expect(page.locator('#p3-info-free')).toContainText('Gepland sparen: € 500,00');
});

for(const [buffer,amount] of [[30000,'0,00'],[0,'250,00']]){
 test('Mobiel gebruikt de rekeningbuffer van '+buffer+' cent voor het spaarbedrag',async({page})=>{
  await boot(page,320,{balance:205000,buffer});
  await expect(page.locator('.p3-savings-amount')).toHaveText('€ '+amount);
  await expect(page.locator('[data-p3-savings-conflict]')).toHaveCount(0);
  const warning=page.locator('[data-p3-buffer-warning="hard"]');
  if(buffer){
   await expect(warning.locator('summary')).toContainText('50,00 onder buffer');
   expect(await warning.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  }else await expect(warning).toHaveCount(0);
  await page.locator('[data-p3-info="free"]').click();
  await expect(page.locator('#p3-info-free')).toContainText('Inclusief ingestelde buffer: € '+(buffer?'300,00':'0,00'));
 });
}
