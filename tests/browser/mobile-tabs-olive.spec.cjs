const {test,expect}=require('@playwright/test');
const visual=require('../fixtures/v50-visual-state.json');
const {fixture}=require('../helpers/personal-month-summary-fixture.cjs');

async function boot(page,width=390,owner='dion',options){
  await page.setViewportSize({width,height:900});
  await page.clock.setFixedTime(new Date('2026-10-26T12:00:00Z'));
  await page.route('https://**',route=>route.abort());
  await page.addInitScript(seed=>localStorage.setItem('finize-budget-planner-v1',JSON.stringify(seed)),{...visual,...fixture(owner,options)});
  await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
}
async function tab(page,name){await page.evaluate(name=>document.querySelector(`#tabs [data-tab="${name}"]`).click(),name);}

for(const width of [320,390,430])for(const owner of ['dion','dara'])test(`mobiele tabs ${owner} ${width}: bedragen, details en navigatie`,async({page},info)=>{
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await boot(page,width,owner);const before=await page.evaluate(()=>JSON.stringify(state));
  for(const name of ['gezamenlijk',owner,'spaardoelen']){
    await tab(page,name);
    const root=page.locator('#tab-'+name);
    await expect(root.locator(name==='spaardoelen'?'.savings-total':'.ledger-list')).toBeVisible();
    await expect(root.locator('.mt-surface')).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    if(name===owner){
      await expect(root.locator('.ledger-row')).toHaveCount(3);
      await expect(root.locator('.ledger-row').filter({hasText:'personal-expense'})).toContainText('195,00');
      await expect(root.locator('[data-ledger-filter]')).toHaveAttribute('aria-pressed','false');
    }
    if(name==='spaardoelen'){
      await expect(root.locator('#savingsPlan')).toHaveValue('42.50');
      await expect(root.locator('.savings-goals')).toContainText('Synthetische buffer');
      await expect(root.locator('.savings-plan')).toContainText('Inleg deze maand');
      await expect(root.locator('[data-add-goal]')).toHaveCount(1);
      await root.locator('.savings-history summary').click();
      await expect(root.locator('.savings-history')).toHaveAttribute('open','');
      await root.locator('.savings-history summary').click();
    }
    await page.screenshot({path:info.outputPath(`${name}-${width}.png`),fullPage:true});
  }
  expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);expect(errors).toEqual([]);
});

test('bestaande acties openen zonder financiële state te wijzigen',async({page})=>{
  await boot(page);await tab(page,'dion');
  const before=await page.evaluate(()=>JSON.stringify(state));
  await page.locator('.wrap.active [data-ledger-add]').click();
  await expect(page.locator('#transactionModal')).toHaveClass(/open/);
  await page.keyboard.press('Escape');
  await tab(page,'spaardoelen');
  await page.locator('.savings-goals [data-goal-id]').first().click();
  await expect(page.locator('#goalEditFavorite')).toBeVisible();
  await page.locator('[data-close-goal-editor]').click();
  await page.locator('.savings-link').click();
  await expect(page.locator('.savings-allocation')).toBeVisible();
  await expect(page.locator('[data-u2-confirm]')).toHaveCount(0);
  await page.locator('.savings-allocation .ghost').click();
  expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);
});

test('tekort en lege doelen blijven leesbaar',async({page})=>{
  await boot(page,320,'dion',{expense:800,refund:0,withdrawal:0});await tab(page,'dion');
  await expect(page.locator('.wrap.active .ledger-row')).toContainText('800,00');
  await page.evaluate(async()=>{
    await commitChange(()=>{state.spaardoelen={gezamenlijk:[],dion:[],dara:[]};},{throwOnError:true,render:false});
    renderActiveTab();
  });
  await tab(page,'spaardoelen');await expect(page.locator('.savings-total')).toContainText('0,00');
  await expect(page.locator('.savings-goals')).toContainText('Nog geen spaardoelen');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('maandwissel gebruikt de bestaande maandbediening in alle nieuwe tabs',async({page})=>{
  await boot(page);
  const before=await page.evaluate(()=>JSON.stringify({transactions:state.transactions,fixed:state.recurringFixedExpenses,goals:state.spaardoelen}));
  for(const name of ['gezamenlijk','dion','spaardoelen']){
    await tab(page,name);
    for(const month of ['2026-11','2026-10']){
      await page.locator('#monthPickerButton').click();await page.locator(`[data-month-value="${month}"]`).click();
      await expect(page.locator('#tab-'+name+'.active').locator(name==='spaardoelen'?'.savings-total':'.ledger-list')).toBeVisible();
      await expect.poll(()=>page.evaluate(()=>getSelectedMonth())).toBe(month);
    }
  }
  expect(await page.evaluate(()=>JSON.stringify({transactions:state.transactions,fixed:state.recurringFixedExpenses,goals:state.spaardoelen}))).toBe(before);
});

for(const width of [768,1440])test(`desktop behoudt bestaande weergave ${width}`,async({page})=>{
  await boot(page,width);for(const name of ['gezamenlijk','dion','dara','spaardoelen']){
    await tab(page,name);await expect(page.locator('#tab-'+name+' .mt-surface')).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  }
});
