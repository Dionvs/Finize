const {release}=require('../helpers/release-shell.cjs');
const {openAccount}=require('./helpers/v118-ux-fixture.cjs');
const {test,expect}=require('@playwright/test'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const visual=require('../fixtures/v50-visual-state.json'),{fixture}=require('../helpers/month-end-savings.cjs');
test.use({serviceWorkers:'allow'});

test('r40 naar huidige versie, offline herladen en terugrollen bewaren financiële state en importbron',async({page,context})=>{
  test.setTimeout(90000);
  await page.setViewportSize({width:390,height:844});
  let previous=true;const old=path.resolve('.cache/r41-previous-shell');
  test.skip(!fs.existsSync(path.join(old,'index.html')),'Vereist r40-shell in .cache/r41-previous-shell.');
  const server=http.createServer((req,res)=>{
    const name=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
    if(name.includes('..')){res.writeHead(400).end();return;}
    const file=path.resolve(previous?old:process.cwd(),name);
    if(!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Type',name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':name.endsWith('.png')?'image/png':name.endsWith('.json')?'application/json':'text/html');
    res.end(fs.readFileSync(file));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port+'/';
  try{
    await page.route('https://**',route=>route.abort());
    await page.clock.setFixedTime(new Date('2026-10-26T12:00:00Z'));
    await page.addInitScript(seed=>{if(!localStorage.getItem('finize-budget-planner-v1'))localStorage.setItem('finize-budget-planner-v1',JSON.stringify(seed));},{...visual,...fixture()});
    await page.goto(url);await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
    await page.evaluate(()=>navigator.serviceWorker.ready);
    await page.reload();await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
    const before=await page.evaluate(async()=>{await FinizeUpdate4Runtime.ImportStore.putImport({id:'r41-evidence',version:1,operationId:'synthetic',rows:[{id:'source',bankOriginal:{amount:-10,bankDate:'2026-10-03',description:'Synthetic evidence'}}]});return JSON.stringify(state);});
    expect(await page.evaluate(()=>caches.keys())).toContain('finize-v118-r40');
    previous=false;
    await page.evaluate(async()=>{const registration=await navigator.serviceWorker.getRegistration();await registration.update();});
    await expect.poll(()=>page.evaluate(()=>caches.keys())).toContain(`finize-v${release}`);
    for(const offline of [false,true]){
      await context.setOffline(offline);await page.reload();await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
      await page.evaluate(()=>window.__finizeLoadFinancialBook());
      await openAccount(page,'gezamenlijk');
      await expect(page.locator('#tab-gezamenlijk.active .ledger-list')).toBeVisible();
      await expect(page.locator('#bottomNav .active')).toHaveAttribute('data-tab','transactions');
      expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);
      await expect(page.locator('meta[name="finize-inline-release"]')).toHaveAttribute('content',release);
      expect(await page.evaluate(async()=>(await FinizeUpdate4Runtime.ImportStore.getImport('r41-evidence')).rows[0].bankOriginal.amount)).toBe(-10);
    }
    await context.setOffline(false);previous=true;
    await page.evaluate(async()=>{const registration=await navigator.serviceWorker.getRegistration();await registration.update();});
    await expect.poll(()=>page.evaluate(()=>caches.keys())).toContain('finize-v118-r40');
    await page.reload();await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
    expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);
    await expect(page.locator('meta[name="finize-inline-release"][content="118-r40"]')).toHaveCount(1);
  }finally{
    await context.setOffline(false);await context.close();await new Promise(resolve=>server.close(resolve));
  }
});
