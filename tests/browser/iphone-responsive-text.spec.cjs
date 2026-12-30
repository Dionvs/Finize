const {openAccount,dashboardAction,boot}=require('./helpers/v118-ux-fixture.cjs');
const { expect, test } = require('@playwright/test');

const iphoneUserAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const iphoneWidths = [320, 375, 390, 393, 402, 414, 428, 430];
test.setTimeout(60_000);

async function identifyAsIphone(page) {
  await page.addInitScript(userAgent => {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => userAgent });
  }, iphoneUserAgent);
}

async function keepTestLocal(page) {
  await page.route('https://www.gstatic.com/firebasejs/**', route => route.abort());
  await page.route('https://firestore.googleapis.com/**', route => route.abort());
}

for (const width of iphoneWidths) {
  test(`iPhone-tekst blijft leesbaar en binnen beeld op ${width}px`, async ({ page }) => {
    await identifyAsIphone(page);
    await keepTestLocal(page);
    await page.setViewportSize({ width, height: 900 });
    await boot(page,width);

    await expect(page.locator('html')).toHaveClass(/finize-ios-phone/);
    // The current account cards use the responsive mobile grid.
    await dashboardAction(page,'dion','income');
    await page.locator('[data-p3-details]').click();
    const grid=page.locator('#tab-dashboard .p3-chart-stats');
    await expect(grid).toHaveCSS('display','grid');
    await expect(grid.locator(':scope > .p3-chart-stat')).toHaveCount(2);
    const boxes=await grid.locator(':scope > .p3-chart-stat').evaluateAll(cards=>cards.map(card=>card.getBoundingClientRect().toJSON()));
    expect(boxes[0].right<=boxes[1].left+1||boxes[0].bottom<=boxes[1].top+1).toBe(true);
    for(const box of boxes){expect(box.width).toBeGreaterThan(100);expect(box.x).toBeGreaterThanOrEqual(0);expect(box.right).toBeLessThanOrEqual(width);}

    for (const tab of ['dashboard', 'gezamenlijk', 'dion', 'dara', 'spaardoelen', 'data']) {
      if (tab === 'data') {
        await page.locator('#bottomNav [data-tab="settings"]').click();
        await page.getByRole('button',{name:'Data & back-up',exact:true}).click();
      } else if (['gezamenlijk','dion','dara'].includes(tab)) await openAccount(page,tab);
      else await page.locator(`.v4-bottom-nav [data-tab="${tab}"]`).click();
      const horizontalOverflow = await page.evaluate(() =>
        document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(horizontalOverflow, `${tab} heeft horizontale overflow op ${width}px`).toBeLessThanOrEqual(1);
    }

    await dashboardAction(page,'dion','income');
    await page.locator('[data-p3-details]').click();
    const labelSize = await page.locator('#tab-dashboard .p3-savings-balance [data-p3-action=balance] > span:first-child').first().evaluate(element =>
      parseFloat(getComputedStyle(element).fontSize)
    );
    const valueSize = await page.locator('#tab-dashboard .p3-savings-balance [data-p3-action=balance] strong').first().evaluate(element =>
      parseFloat(getComputedStyle(element).fontSize)
    );
    expect(labelSize).toBeGreaterThanOrEqual(12);
    expect(valueSize).toBeGreaterThanOrEqual(width < 375 ? 17 : 18);
  });
}

test('iPhone-invoervelden voorkomen Safari-inzoom, Android deelt mobiele kolommen en desktop behoudt zijbalk', async ({ browser }) => {
  const iphoneContext = await browser.newContext({
    userAgent: iphoneUserAgent,
    viewport: { width: 390, height: 900 }
  });
  const iphonePage = await iphoneContext.newPage();
  await keepTestLocal(iphonePage);
  await boot(iphonePage,390);
  await dashboardAction(iphonePage,'dion','income');
  await iphonePage.locator('[data-p3-details]').click();
  const iphoneColumns=await iphonePage.locator('#tab-dashboard .p3-chart-stats').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length);
  await iphonePage.locator('#tab-dashboard [data-p3-action=edit-budgets]').click();
  await iphonePage.locator('[data-variable-edit]').first().click();
  const iphoneInputSize = await iphonePage.locator('[data-variable-field="bedrag"]:visible').first().evaluate(element =>
    parseFloat(getComputedStyle(element).fontSize)
  );
  expect(iphoneInputSize).toBeGreaterThanOrEqual(16);
  await iphoneContext.close();

  const androidContext = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Linux; Android 15; SM-S928B) AppleWebKit/537.36 Chrome/138.0 Mobile Safari/537.36',
    viewport: { width: 390, height: 900 }
  });
  const androidPage = await androidContext.newPage();
  await keepTestLocal(androidPage);
  await boot(androidPage,390);
  await expect(androidPage.locator('html')).not.toHaveClass(/finize-ios-phone/);
  await dashboardAction(androidPage,'dion','income');
  await androidPage.locator('[data-p3-details]').click();
  const androidColumns = await androidPage.locator('#tab-dashboard .p3-chart-stats').evaluate(element =>
    getComputedStyle(element).gridTemplateColumns.split(' ').filter(Boolean).length
  );
  expect(androidColumns).toBe(iphoneColumns);
  await androidContext.close();

  const desktopContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const desktopPage = await desktopContext.newPage();
  await keepTestLocal(desktopPage);
  await desktopPage.goto('/');await desktopPage.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await expect(desktopPage.locator('html')).not.toHaveClass(/finize-ios-phone/);
  await expect(desktopPage.locator('.v4-sidebar')).toBeVisible();
  await desktopContext.close();
});
