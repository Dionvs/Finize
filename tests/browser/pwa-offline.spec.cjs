const { expect, test } = require('@playwright/test');

test.use({ serviceWorkers: 'allow' });

test('PWA start offline en geeft geen HTML terug voor ontbrekende assets', async ({ page, context }) => {
  await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await page.evaluate(() => navigator.serviceWorker?.ready);
  await page.reload();

  await context.setOffline(true);
  await page.reload();
  await expect(page).toHaveTitle('Finize');
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await expect(page.locator('#tab-dashboard.active')).toBeVisible();
  await expect(page.getByRole('heading',{name:'Dashboard',exact:true})).toBeVisible();
  await expect(page.locator('#saveStatus')).toContainText('Offline');

  const missingAsset = await page.evaluate(() =>
    fetch('./niet-bestaand-script.js')
      .then(async response => ({
        fulfilled: true,
        contentType: response.headers.get('content-type') || '',
        textStart: (await response.text()).slice(0, 20)
      }))
      .catch(() => ({ fulfilled: false }))
  );
  if (missingAsset.fulfilled) {
    expect(missingAsset.contentType).not.toContain('text/html');
    expect(missingAsset.textStart.toLowerCase()).not.toContain('<!doctype html');
  }
});
