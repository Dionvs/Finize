const { expect, test } = require('@playwright/test');

test('bootstrap rendert de actieve tab exact één keer', async ({ page }) => {
  await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await page.waitForFunction(() => window.__finizeBootstrap?.rendered === true);
  const bootstrap = await page.evaluate(() => ({ ...window.__finizeBootstrap }));
  expect(bootstrap).toMatchObject({
    coreReady: true,
    update4Ready: true,
    update5Ready: true,
    rendered: true,
    initialRenderCount: 1
  });
});

for(const width of [320,390,1280])test('Koude start houdt privégegevens en oude navigatie verborgen op '+width,async({page},info)=>{
  await page.setViewportSize({width,height:844});
  await page.route('https://**',route=>route.abort());
  await page.addInitScript(()=>{
    window.__FINIZE_AUTH_ENABLED__=true;
    window.__FINIZE_AUTH_TEST_DRIVER__={
      initialize(callback){
        window.finishAuth=()=>callback({uid:'startup-test',emailVerified:true});
      },
      loadAssignment:()=>({kind:'account',book:'personal',role:'dion',displayName:'Alex',householdId:null})
    };
  });
  await page.goto('/');
  const startup=page.locator('#startupView');
  await expect(startup).toBeVisible();
  await expect(page.locator('#authRoot')).toBeHidden();
  await expect(page.locator('#bottomNav')).toBeHidden();
  await expect(page.locator('.v4-sidebar')).toBeHidden();
  await page.evaluate(()=>{
    const load=DataAdapter.load.bind(DataAdapter);
    DataAdapter.load=async()=>{
      await new Promise(resolve=>{window.finishRead=resolve;});
      return load();
    };
    window.finishAuth();
  });
  await page.waitForFunction(()=>window.finishRead);
  await expect(startup.locator('.skeleton-chart')).toBeVisible();
  await expect(page.locator('.v4-sidebar')).toBeHidden();
  await expect(page.locator('.v4-main-topbar')).toBeHidden();
  if(width<768){
    await expect(page.locator('#bottomNav')).toBeVisible();
    await expect(page.locator('#bottomNav')).toHaveAttribute('inert','');
    await expect(page.locator('#bottomNav svg')).toHaveCount(4);
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await page.screenshot({path:info.outputPath('startup.png')});
  await page.evaluate(()=>window.finishRead());
  await expect(page.locator('#tab-dashboard')).toBeVisible();
  await expect(startup).toHaveCount(0);
  await expect(page.locator('#bottomNav')).not.toHaveAttribute('inert','');
  expect(await page.evaluate(()=>window.__finizeBootstrap.initialRenderCount)).toBe(1);
});

test('Opslagfout bij opstarten toont herstel zonder gegevens of skeleton',async({page})=>{
  await page.route('https://**',route=>route.abort());
  await page.addInitScript(()=>{
    window.__FINIZE_AUTH_ENABLED__=true;
    window.__FINIZE_AUTH_TEST_DRIVER__={
      initialize(callback){window.finishAuth=()=>callback({uid:'storage-test',emailVerified:true});},
      loadAssignment:()=>({kind:'account',book:'personal',role:'dion',displayName:'Test'})
    };
  });
  await page.goto('/');
  await page.evaluate(()=>{
    DataAdapter.load=async()=>{throw new Error('Gesimuleerde opslagfout');};
    window.finishAuth();
  });
  await expect(page.locator('#finizeStorageError')).toContainText('Gesimuleerde opslagfout');
  await expect(page.getByRole('button',{name:'Opnieuw openen'})).toBeVisible();
  await expect(page.locator('#startupView,.wrap.active')).toHaveCount(0);
  await expect(page.locator('.v4-sidebar')).toBeHidden();
});
