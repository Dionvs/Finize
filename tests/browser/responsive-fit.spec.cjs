const { test, expect } = require('@playwright/test');
const { boot, navigate, openAccount, dashboardAction } = require('./helpers/v118-ux-fixture.cjs');

test.setTimeout(60000);

// Check children as well as page overflow: overflow:hidden used to hide broken cards.
async function expectContained(locator) {
  const failures = await locator.evaluateAll(nodes => nodes.flatMap(node => {
    const box = node.getBoundingClientRect();
    if (!box.width || !box.height) return [];
    return [...node.children].filter(child => {
      if (getComputedStyle(child).position === 'absolute') return false;
      const r = child.getBoundingClientRect();
      return r.width && (r.left < box.left - 1 || r.right > box.right + 1 || r.bottom > box.bottom + 1);
    }).map(child => `${node.className}: ${child.className}`);
  }));
  expect(failures).toEqual([]);
}

for (const width of [320,390,430,767,768,1024,1199,1200,1440]) {
  test(`layout fits ${width}px without changing financial state`, async ({ page }, info) => {
    await boot(page,width,false);
    const before = await page.evaluate(() => JSON.stringify(state));
    for (const owner of ['gezamenlijk','dion','dara']) {
      await openAccount(page,owner);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      if (width < 768) {
        await dashboardAction(page,owner,'income');
        await page.locator('[data-p3-details]').click();
        const grid=page.locator('#tab-dashboard .p3-chart-stats');
        expect(await grid.evaluate(e => getComputedStyle(e).gridTemplateColumns.split(' ').length)).toBeGreaterThanOrEqual(1);
        await expect(grid.locator(':scope > .p3-chart-stat')).toHaveCount(2);
        expect(await grid.evaluate(e=>e.getBoundingClientRect().right<=document.documentElement.clientWidth+1)).toBe(true);
        await expectContained(grid.locator(':scope > .p3-chart-stat'));
        const cards = await page.locator('#tab-dashboard .p3-chart-section,#tab-dashboard .p3-payments-section,#tab-dashboard .p3-goals:visible').evaluateAll(nodes => nodes.map(e => {
          const r=e.getBoundingClientRect(); return {top:r.top,bottom:r.bottom};
        }));
        expect(cards.length).toBeGreaterThanOrEqual(2);for(let i=1;i<cards.length;i++)expect(cards[i].top).toBeGreaterThanOrEqual(cards[i-1].bottom);
      } else if (width < 1200) {
        const cards = await page.locator(`#tab-${owner} .u5-joint-activity-row > .card`).evaluateAll(nodes => nodes.map(e => {
          const r=e.getBoundingClientRect(); return {top:r.top,bottom:r.bottom};
        }));
        expect(cards.length).toBeGreaterThanOrEqual(2);for(let i=1;i<cards.length;i++)expect(cards[i].top).toBeGreaterThanOrEqual(cards[i-1].bottom);
      }
    }
    await navigate(page,'spaardoelen');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    if (width >= 768 && width < 1200) {
      await expectContained(page.locator('.u5-goal-detail-hero'));
      const panels = await page.locator('.u5-goal-master > .card').evaluateAll(nodes => nodes.map(e => {
        const r=e.getBoundingClientRect(); return {top:r.top,bottom:r.bottom};
      }));
      expect(panels[1].top).toBeGreaterThanOrEqual(panels[0].bottom);
    }
    await page.screenshot({path:info.outputPath(`goals-${width}.png`)});
    await navigate(page,'dashboard');
    const filters = page.locator('.p3-toolbar');
    expect(await filters.evaluate(e => e.scrollWidth-e.clientWidth)).toBeLessThanOrEqual(1);
    await expectContained(filters);
    expect(await page.evaluate(() => JSON.stringify(state))).toBe(before);
  });
}

for (const iphone of [false,true]) test(`text sizes and info controls retain their original appearance (${iphone?'iPhone':'standard'})`, async ({browser}) => {
  const fs = require('node:fs');
  const fullCss=fs.readFileSync('app.css','utf8').replace(/\r\n/g,'\n');
  const css=fullCss.replace(/\/\* Finize bron: responsive-fit\.css \*\/[\s\S]*?(?=\/\* Finize bron: mobile-tabs\.css \*\/)/,'');
  expect(css).not.toBe(fullCss);
  const html=fs.readFileSync('index.html','utf8').replace(/\r\n/g,'\n');
  const baselineHtml=html.replace(fullCss.trim(),css.trim());expect(baselineHtml).not.toBe(html);
  const context = await browser.newContext(iphone ? {userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Version/18.5 Mobile/15E148 Safari/604.1'} : {});
  try {
    const baseline = await context.newPage(), current = await context.newPage();
    await baseline.route('**/',route=>route.fulfill({contentType:'text/html',body:baselineHtml}));
    const read = page => page.evaluate(() => {
      const selector = '.wrap.active :is(.ledger-list strong,[data-ledger-add],[data-ledger-import],.savings-goals strong,.savings-row strong,.p3-savings-amount,.p3-chart-stat strong,.p3-info-button,.p3-toolbar select)';
      return [...document.querySelectorAll(selector)].filter(e=>e.getBoundingClientRect().width).map(e=>{
        const style=getComputedStyle(e),r=e.getBoundingClientRect();
        return {text:e.textContent,font:style.fontSize,...(e.matches('.p3-info-button')?{width:r.width,height:r.height,hit:getComputedStyle(e,'::after').inset}:{})};
      });
    });
    await boot(baseline,390,false);await boot(current,390,false);
    for(const tab of ['dashboard','gezamenlijk','dion','spaardoelen']){
      await navigate(baseline,tab);await navigate(current,tab);
      const original=await read(baseline);
      expect(original.length).toBeGreaterThan(0);
      expect(await read(current)).toEqual(original);
    }
  } finally {await context.close();}
});

test('mobile goal editor has one scroll owner and keeps save and close reachable', async ({page}) => {
  await boot(page,390,false);await navigate(page,'spaardoelen');
  const before=await page.evaluate(()=>JSON.stringify(state));
  await page.locator('.savings-row .p3-favorite:visible').first().click();
  const dialog=page.getByRole('dialog',{name:'Spaardoel bewerken'});
  expect(await page.evaluate(()=>getComputedStyle(document.documentElement).overflowY)).toBe('hidden');
  for (const outer of [page.locator('#incomeEditModal'), dialog]) {
    expect(await outer.evaluate(e=>e.scrollHeight<=e.clientHeight+1)).toBe(true);
  }
  const content=dialog.locator('.overlay-content');
  const positions=()=>dialog.locator('.overlay-header,.overlay-actions').evaluateAll(nodes=>nodes.map(e=>e.getBoundingClientRect().top));
  const top=await positions();
  expect(top).toHaveLength(2);
  expect(await content.evaluate(e=>{e.scrollTop=e.scrollHeight;return e.scrollTop})).toBeGreaterThan(0);
  expect(await positions()).toEqual(top);
  await expect(dialog.getByRole('button',{name:'Sluiten',exact:true})).toBeInViewport();
  await expect(dialog.getByRole('button',{name:'Opslaan',exact:true})).toBeInViewport();
  await dialog.getByRole('button',{name:'Sluiten',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);
  expect(await page.evaluate(()=>getComputedStyle(document.documentElement).overflowY)).not.toBe('hidden');
});

test('mobile sheets retain input on resize and guard all dismissals', async ({page}) => {
  await boot(page,390,false);
  const trigger=await dashboardAction(page,'dion','income');
  await trigger.click();
  await page.locator('[data-edit-overview-income]').click();
  const dialog=page.getByRole('dialog');
  const field=dialog.locator('#incomeEditInput');
  await field.fill('123.45');
  const handle=dialog.locator('.sheet-handle');
  const ratio=()=>dialog.evaluate(e=>e.getBoundingClientRect().height/innerHeight);
  expect(await ratio()).toBeCloseTo(.6,2);
  const {x,y}=await handle.boundingBox();
  await page.mouse.move(x+50,y+20);
  await page.mouse.down();
  await page.mouse.move(x+50,y-70,{steps:5});
  await page.mouse.up();
  expect(await ratio()).toBeCloseTo(.9,2);
  await handle.press('Enter');
  expect(await ratio()).toBeCloseTo(.6,2);
  for (const close of [()=>page.mouse.click(10,10),()=>page.keyboard.press('Escape'),
    ()=>dialog.getByRole('button',{name:'Sluiten',exact:true}).click()]) {
    const prompt=page.waitForEvent('dialog').then(d=>d.dismiss());
    await Promise.all([prompt,close()]);
    await expect(field).toHaveValue('123.45');
  }
  page.once('dialog',d=>d.accept());
  await dialog.getByRole('button',{name:'Annuleren'}).click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('Warme terugkeer behoudt de positie en onopgeslagen doelinvoer',async({page})=>{
  await boot(page,390,false);
  await page.locator('#bottomNav [data-tab="spaardoelen"]').click();
  const goal=page.locator('.savings-goals .p3-favorite[data-goal-id]:visible').first();
  await goal.click();
  const dialog=page.getByRole('dialog',{name:'Spaardoel bewerken'});
  await dialog.locator('#goalEditTarget').fill('1234.56');
  const before=await page.evaluate(()=>[scrollY,JSON.stringify(state)]);
  await page.evaluate(()=>{
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
    window.dispatchEvent(new Event('focus'));
  });
  await expect(dialog.locator('#goalEditTarget')).toHaveValue('1234.56');
  expect(await page.evaluate(()=>[scrollY,JSON.stringify(state)])).toEqual(before);
  page.once('dialog',prompt=>prompt.accept());
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});
