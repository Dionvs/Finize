const {test,expect}=require('@playwright/test');
const fs=require('fs'),path=require('path');
const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'../fixtures/v50-visual-state.json')));
test.setTimeout(60000);test.use({hasTouch:true});
async function boot(page,width=390,checkpoint=true){
 await page.setViewportSize({width,height:1000});await page.clock.setFixedTime(new Date('2026-10-14T12:00:00Z'));
 await page.route('https://www.gstatic.com/**',r=>r.abort());await page.route('https://firestore.googleapis.com/**',r=>r.abort());
 await page.addInitScript(seed=>{if(!localStorage.getItem('finize-budget-planner-v1'))localStorage.setItem('finize-budget-planner-v1',JSON.stringify({...seed,meta:{...seed.meta,selectedMonth:'2026-10'},accountProfiles:[{id:'p3-joint',name:'Gezamenlijk betalen',accountOwner:'gezamenlijk',accountType:'payment',identifier:'NL91ABNA0417164300',status:'active',liquidity:{version:1,primaryForOwner:true,bufferCents:20000,salaryDays:{dion:25,dara:27}}},{id:'p3-person',name:'Dion betalen',accountOwner:'dion',accountType:'payment',identifier:'NL02ABNA0123456789',status:'active',liquidity:{version:1,primaryForOwner:true,bufferCents:0,salaryDays:{}}}]}));},fixture);
 await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
 // Synthetic fixture only: give existing recurring plans explicit cash dates.
 await page.evaluate(()=>{state.recurringFixedExpenses.forEach((row,i)=>row.afschrijfdatum=`2026-01-${String(16+i%8).padStart(2,'0')}`);});
 if(checkpoint){await page.evaluate(()=>openBankAccountDetails('p3-joint'));await page.locator('[data-balance-add]').click();await page.locator('[data-balance-amount]').fill('3100');await page.locator('[data-balance-date]').fill('2026-10-14');await page.locator('[data-balance-check]').click();await page.locator('[data-balance-confirm]').click();await expect(page.locator('[data-balance-value]')).toContainText('3.100,00');}
 await page.evaluate(()=>{document.querySelector('#tabs [data-tab="dashboard"]').click();});await expect(page.locator('.p3-savings-card')).toBeVisible();await expect(page.locator('[data-p3-outlook]')).not.toContainText('laden');
 if(width<768){
  await page.locator('[data-p3-details]').click();
  await expect(page.locator('[data-p3-filter]')).toBeHidden();
  await expect(page.locator('[data-p3-filter]')).toHaveValue('month');
  await expect(page.locator('[data-p3-day]')).toBeVisible();
 }else await page.locator('[data-p3-filter]').selectOption('salary');
 await expect(page.locator('[data-p3-outlook]')).not.toContainText('laden');
}
for(const width of [1440,390,320])test(`P3 ${width}px echte P2 waarden, layout, screenshot en navigatie`,async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await boot(page,width);
 const result=await page.evaluate(async()=>{const p=await FinizeLiquidity.project({accountProfileId:'p3-joint',asOfDate:'2026-10-14',incomeKpis:true,monthEndSavingsMonth:'2026-10'});return {free:p.monthEndSavings.safeCents??p.monthEndSavings.indicativeCents,balance:p.opening.balanceCents,min:p.minimumBalanceCents,buffer:p.bufferCents,goal:p.monthEndSavings.plannedCents};});
 const eur=n=>n===null?'—':new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'}).format(n/100);
 const cards=page.locator('.p3-savings-card');await expect(cards).toHaveCount(1);
 await expect(cards.locator('.p3-savings-amount')).toContainText(eur(result.free));await expect(cards.locator('.p3-savings-balance')).toContainText(eur(result.balance));
 await expect(page.locator('#p3-info-free')).toContainText('Gepland sparen: '+eur(result.goal));await expect(page.locator('#p3-info-free')).toContainText('buffer: '+eur(result.buffer));
 await expect(page.locator('.p3-chart-stat').first().locator('>span>strong')).toContainText(eur(result.min));
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 const boxes=await page.locator('.p3-savings-card,.p3-chart-section').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {top:r.top,bottom:r.bottom};}));expect(boxes).toHaveLength(2);expect(boxes[1].top).toBeGreaterThanOrEqual(boxes[0].bottom);
 await expect(page.locator('.p3-year-chart,.p3-year-kpis')).toHaveCount(0);
 fs.mkdirSync('.cache/v118-p3-herstel',{recursive:true});await page.waitForTimeout(200);await expect(page.locator('.p3-savings-card')).toBeVisible();await expect(page.locator('[data-p3-chart] svg')).toBeVisible();await page.screenshot({path:`.cache/v118-p3-herstel/dashboard-${width}.png`,fullPage:true});
 await page.locator('.p3-savings-balance [data-p3-action="balance"]').click();if(width<768)await page.locator('[data-open-liquidity]').click();await expect(page.locator('[data-liquidity-form]')).toBeVisible();expect(await page.evaluate(()=>document.querySelector('.wrap.active')?.id.replace('tab-',''))).toBe('settings');expect(errors).toEqual([]);
});
test('P3 filters, eigen datum, salaris, grafiek toetsenbord/touch en state ongewijzigd',async({page})=>{
 await boot(page,1024);const before=await page.evaluate(()=>JSON.stringify(state));
 await page.locator('[data-p3-filter]').selectOption('7');await expect(page.locator('[data-p3-outlook]')).not.toContainText('laden');await expect(page.locator('[data-p3-day] option').last()).toHaveAttribute('value','2026-10-20');
 await page.locator('[data-p3-filter]').selectOption('14');await expect(page.locator('[data-p3-day] option').last()).toHaveAttribute('value','2026-10-27');await expect(page.locator('[data-p3-payments]')).toContainText('Salaris Dion');
 await page.locator('[data-p3-filter]').selectOption('month');await expect(page.locator('[data-p3-day] option').last()).toHaveAttribute('value','2026-10-31');
 await page.locator('[data-p3-filter]').selectOption('custom');await page.locator('[data-p3-custom]').fill('2026-10-30');await page.locator('[data-p3-custom]').dispatchEvent('change');await expect(page.locator('[data-p3-day] option').last()).toHaveAttribute('value','2026-10-30');
 const point=page.locator('svg g[data-p3-point]').first();await point.focus();await page.keyboard.press('Enter');await expect(page.locator('[data-p3-point-detail]')).toContainText('14 okt');await point.tap();await page.locator('[data-p3-day]').selectOption('2026-10-25');await expect(page.locator('[data-p3-point-detail]')).toContainText('Salaris Dion');
 expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);
});
test('P3 context onthouden, persoonlijke rekening en juiste bestaande instellingen',async({page})=>{
 await boot(page);await page.locator('[data-p3-context="persoonlijk"]').click();await expect(page.locator('.p3-savings-balance')).toContainText('Saldo onbekend');expect(await page.evaluate(async()=>(await FinizeLiquidity.project({accountProfileId:'p3-person',asOfDate:'2026-10-14',endDate:'2026-10-31'})).bufferCents)).toBe(0);await page.reload();await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);await expect(page.locator('[data-p3-context="persoonlijk"]')).toHaveAttribute('aria-pressed','true');await page.locator('[data-p3-action="settings"]:visible').first().click();await page.locator('[data-open-liquidity]').click();await expect(page.locator('[data-liquidity-form]')).toBeVisible();await expect(page.locator('[name="buffer"]')).toHaveValue('0');
});
test('P3 bekijk alles, jaarselectie en bestaande budget/zakgeld/doelenroutes',async({page})=>{
 await boot(page,1440);await expect(page.locator('[data-p3-payments]').locator('..').locator('.p3-head button')).toHaveCount(1);
 await expect(page.locator('[data-p3-year],[data-p3-year-panel]')).toHaveCount(0);
 for(const [action,tab] of [['allowance','gezamenlijk'],['goals','spaardoelen']]){await page.locator(`[data-p3-action="${action}"]`).click();expect(await page.evaluate(()=>document.querySelector('.wrap.active')?.id.replace('tab-',''))).toBe(tab);await page.evaluate(()=>{document.querySelector('#tabs [data-tab="dashboard"]').click();});}
});
test('P3 ontbrekend ijkpunt, salarisdatum en ambigue rekening blijven bruikbaar',async({page})=>{
 await boot(page,320,false);await expect(page.locator('.p3-savings-balance')).toContainText('Saldo onbekend');await page.locator('.p3-savings-balance [data-p3-action="balance"]:visible').first().click();await expect(page.locator('[data-balance-add]')).toBeVisible();await page.evaluate(()=>{state.accountProfiles[0].liquidity.primaryForOwner=false;document.querySelector('#tabs [data-tab="dashboard"]').click();});await expect(page.locator('[data-p3-outlook]')).toContainText('geen willekeurige rekening');await page.locator('[data-p3-action=distribution]').click();
 await expect(page.getByRole('dialog')).toContainText('Zakgeldverdeling');
 await page.getByRole('dialog').getByRole('button',{name:'Sluiten'}).click();await page.locator('[data-p3-action="accounts"]').click();await expect(page.locator('[data-bank-accounts]')).toBeVisible();
});
test('P3 overlap van projecties toont uitsluitend laatste horizon',async({page})=>{
 await boot(page,1024);await page.evaluate(()=>{const original=FinizeLiquidity.project;window.__pending=[];window.FinizeLiquidity={...FinizeLiquidity,project:options=>options.incomeKpis?original(options):new Promise(resolve=>__pending.push(async()=>resolve(await original(options))))};});
 await page.locator('[data-p3-filter]').selectOption('7');await page.waitForFunction(()=>__pending.length===1);await page.locator('[data-p3-filter]').selectOption('14');await page.waitForFunction(()=>__pending.length===2);await page.evaluate(()=>__pending[1]());await expect(page.locator('[data-p3-day] option').last()).toHaveAttribute('value','2026-10-27');await page.evaluate(()=>__pending[0]());await expect(page.locator('[data-p3-day] option').last()).toHaveAttribute('value','2026-10-27');
});
test('P3 budgetten zakgeld en jaarcijfers zijn exact bestaande maandprojecties',async({page})=>{
 await boot(page,1440);const values=await page.evaluate(()=>{const r=FinizeUpdate3.scenarioResult(),months=Array.from({length:12},(_,i)=>FinizeTransactions.forecast(`2026-${String(i+1).padStart(2,'0')}`));return {budget:r.variabelBudgetTotaal,used:r.variabelTotaal,dion:r.dion.zakgeld,dara:r.dara.zakgeld,spent:months.reduce((s,m)=>s+Object.values(m.owners).reduce((n,o)=>n+o.fixedBurden+o.variableBurden,0),0),income:months.reduce((s,m)=>s+m.household.income,0),saving:months.reduce((s,m)=>s+Object.values(m.owners).reduce((n,o)=>n+o.savingsDeposit,0),0)};});
 const eur=n=>new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'}).format(n);
 await expect(page.locator('.p3-allowance')).toContainText(eur(values.dion));await expect(page.locator('.p3-allowance')).toContainText(eur(values.dara));await expect(page.locator('.p3-year-kpis')).toHaveCount(0);
 await page.locator('[data-p3-action="allowance"]').click();await expect(page.locator('#tab-gezamenlijk')).toContainText(eur(values.budget));await expect(page.locator('#tab-gezamenlijk')).toContainText(eur(values.used));
 expect(await page.evaluate(()=>{const months=Array.from({length:12},(_,i)=>FinizeTransactions.forecast(`2026-${String(i+1).padStart(2,'0')}`));return {spent:months.reduce((s,m)=>s+Object.values(m.owners).reduce((n,o)=>n+o.fixedBurden+o.variableBurden,0),0),income:months.reduce((s,m)=>s+m.household.income,0),saving:months.reduce((s,m)=>s+Object.values(m.owners).reduce((n,o)=>n+o.savingsDeposit,0),0)};})).toEqual({spent:values.spent,income:values.income,saving:values.saving});
 await page.evaluate(()=>document.querySelector('#tabs [data-tab="dashboard"]').click());
 await page.locator('[data-p3-event]').first().click();await expect(page.locator('#incomeEditModal')).toContainText(/vaste lasten/i);
});
test('P3 negatieve prognose meldt onzekerheid; ontbrekende salarisdatum heeft instellingsactie',async({page})=>{
 await boot(page);
 await page.evaluate(async()=>{
  await commitChange(()=>{state.balanceCheckpoints[0].amountCents=10000;},{throwOnError:true,render:false});
  renderActiveTab();
 });
 await expect(page.locator('[data-p3-buffer-warning] summary')).toContainText('onder buffer');await page.locator('[data-p3-buffer-warning] summary').click();await expect(page.locator('.p3-buffer-detail')).toContainText('nog niet bevestigd');await expect(page.locator('.p3-chart-stat').first().locator('>span>strong')).toContainText('-');
 await page.evaluate(async()=>{
  await commitChange(()=>{state.accountProfiles[0].liquidity.salaryDays={};},{throwOnError:true,render:false});
  renderActiveTab();
 });
 await expect(page.getByRole('button',{name:'Salarisdatum instellen',exact:true})).toContainText('Salarisdatum instellen');await page.getByRole('button',{name:'Salarisdatum instellen',exact:true}).click();await page.locator('[data-open-liquidity]').click();
 await page.locator('[data-liquidity-form] .u2-editor-details summary').click();
 await expect(page.locator('[name="salary-dion"]')).toBeVisible();
});
test('P3 herstel aandelen gezamenlijk Dion Dara en ongewijzigde bedragen en state',async({page})=>{
 await boot(page);const before=await page.evaluate(()=>JSON.stringify(state));const expected=await page.evaluate(()=>{const r=FinizeUpdate3.scenarioResult(),total=r.dion.zakgeld+r.dara.zakgeld;return ['dion','dara'].map(person=>({name:person==='dion'?'Dion':'Dara',amount:new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'}).format(r[person].zakgeld),share:new Intl.NumberFormat('nl-NL',{maximumFractionDigits:1}).format(r[person].zakgeld/total*100)+'%'}));});
 for(const p of expected){const row=page.locator('.p3-allowance-row').filter({hasText:p.name});await expect(row).toContainText(p.amount);await expect(row).toContainText(p.share);}
 await page.locator('[data-p3-context="persoonlijk"]').click();await expect(page.locator('.p3-allowance-row')).toHaveCount(1);await expect(page.locator('.p3-allowance')).toContainText(expected[0].amount);await expect(page.locator('.p3-allowance')).toContainText(expected[0].share);
 await require('./helpers/v118-ux-fixture.cjs').dashboardAction(page,'dara','income');await expect(page.locator('.p3-allowance-row')).toHaveCount(1);await expect(page.locator('.p3-allowance')).toContainText(expected[1].amount);await expect(page.locator('.p3-allowance')).toContainText(expected[1].share);expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);
});
test('P3 herstel resize 1440 naar 1200 en terug behoudt dataset selectie focus en doelgrootte',async({page})=>{
 await boot(page,1440);
 await expect(page.locator('[data-p3-day] option').last()).toHaveAttribute('value','2026-10-25');
 // Resize with an unchanged horizon must never request a new projection.
 await page.locator('[data-p3-filter]').selectOption('month');
 await expect(page.locator('[data-p3-day] option')).toHaveCount(31);
 const financialRequests=[];
 page.on('request',request=>{if(request.url().includes('firestore.googleapis.com'))financialRequests.push(request.url());});
 await page.evaluate(()=>{
  const projections=DataAdapter.store().projections;
  const readProjection=projections.readProjection;
  projections.readProjection=(key,options)=>key.kind==='dashboard'
    ? Promise.resolve({status:'missing'}) : readProjection(key,options);
  const original=FinizeLiquidity.project;
  window.__p3Calls=0;window.FinizeLiquidity={...FinizeLiquidity,project:options=>{__p3Calls++;return original(options);}};
  window.__p3State=JSON.stringify(state);
 });
 await page.locator('[data-p3-day]').selectOption('2026-10-18');const point=page.locator('g[data-p3-point="2026-10-18"]');await point.focus();
 const metrics=[];for(const width of [1440,1200,1440,390,320,1440]){await page.setViewportSize({width,height:1000});await expect.poll(()=>page.evaluate(()=>{const svg=document.querySelector('[data-p3-chart] svg');return Math.abs(svg.viewBox.baseVal.width-svg.getBoundingClientRect().width);})).toBeLessThan(.5);await expect(page.locator('[data-p3-day]')).toHaveValue('2026-10-18');await expect(point).toBeFocused();
 const m=await page.evaluate(()=>{const svg=document.querySelector('[data-p3-chart] svg'),r=svg.getBoundingClientRect(),text=svg.querySelector('text'),hit=svg.querySelector('.p3-hit').getBoundingClientRect();return {viewport:innerWidth,chart:r.width,viewBox:svg.viewBox.baseVal.width,font:parseFloat(getComputedStyle(text).fontSize)*r.width/svg.viewBox.baseVal.width,hitWidth:hit.width,hitHeight:hit.height,pageHeight:document.documentElement.scrollHeight,overflow:document.documentElement.scrollWidth>innerWidth};});metrics.push(m);expect(m.font).toBeGreaterThanOrEqual(11.99);expect(m.hitWidth).toBeGreaterThanOrEqual(43.99);expect(m.hitHeight).toBeGreaterThanOrEqual(43.99);expect(m.overflow).toBe(false);if(width===1200){await page.screenshot({path:'.cache/v118-p3-herstel/dashboard-1200.png',fullPage:true});await point.focus();}}
 expect(await page.evaluate(()=>__p3Calls)).toBe(0);expect(financialRequests).toEqual([]);expect(await page.evaluate(()=>JSON.stringify(state)===__p3State)).toBe(true);// The adjacent point's transparent target overlaps the centre on this chart.
 const daySelect=page.locator('[data-p3-day]');
 await daySelect.selectOption('2026-10-19');
 await point.scrollIntoViewIfNeeded();
 const box=await point.locator('.p3-hit').boundingBox();
 const x=box.x+box.width/2,y=box.y+box.height/2;
 await page.mouse.move(x,y);
 await expect(page.locator('[data-p3-point-detail]')).toContainText('18 okt');
 await page.mouse.click(x,y);
 await expect(page.locator('[data-p3-point-detail]')).toContainText('18 okt');
 await daySelect.selectOption('2026-10-19');
 await point.scrollIntoViewIfNeeded();
 const tapBox=await point.locator('.p3-hit').boundingBox();
 await page.touchscreen.tap(tapBox.x+tapBox.width/2,tapBox.y+tapBox.height/2);
 await expect(page.locator('[data-p3-day]')).toHaveValue('2026-10-18');
 await point.focus();await page.keyboard.press('Space');await expect(page.locator('[data-p3-point-detail]')).toContainText('18 okt');
 // Observer and delegated listeners must be released on navigation/remount.
 await page.locator('[data-p3-action="goals"]').click();await page.setViewportSize({width:1200,height:1000});expect(await page.evaluate(()=>__p3Calls)).toBe(0);await page.evaluate(()=>document.querySelector('#tabs [data-tab="dashboard"]').click());await expect(page.locator('[data-p3-day]')).toBeVisible();expect(await page.evaluate(()=>__p3Calls)).toBe(2);
 fs.writeFileSync('.cache/v118-p3-herstel/resize-metrics.json',JSON.stringify(metrics,null,2));
});
test('Salarisperiode naar mobiele maand behoudt de gekozen dag en focus',async({page})=>{
 await boot(page,1440);
 await expect(page.locator('[data-p3-day] option').last()).toHaveAttribute('value','2026-10-25');
 const before=await page.evaluate(()=>JSON.stringify(state));
 const point=page.locator('g[data-p3-point="2026-10-18"]');
 await page.locator('[data-p3-day]').selectOption('2026-10-18');
 await point.focus();
 await page.setViewportSize({width:390,height:900});
 await expect(page.locator('[data-p3-day] option')).toHaveCount(31);
 await expect(page.locator('[data-p3-day]')).toHaveValue('2026-10-18');
 await expect(point).toBeFocused();
 await expect(point).toHaveAttribute('aria-pressed','true');
 for(const day of ['2026-10-19','2026-10-18']){
  const hit=page.locator(`[data-p3-point="${day}"] .p3-hit`);
  await hit.scrollIntoViewIfNeeded();
  const box=await hit.boundingBox();
  await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
  await expect(page.locator('[data-p3-day]')).toHaveValue(day);
 }
 expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);
});
for(const width of [390,320])test(`P3 herstel ${width}px markeringen minimum periode filters en mobiele 12px tekst`,async({page})=>{
 await boot(page,width);
 await expect(page.locator('[data-p3-period]')).toContainText('1 okt – 31 okt 2026');
 await expect(page.locator('[data-p3-day] option')).toHaveCount(31);
 await expect(page.locator('g[data-p3-point="2026-10-14"] .p3-neutral')).toHaveCount(1);await expect(page.locator('g[data-p3-point="2026-10-14"] .p3-expense')).toHaveCount(0);await expect(page.locator('.p3-min')).toHaveCount(1);await expect(page.locator('.p3-chart-minimum')).toContainText('24 okt');
 const m=await page.evaluate(()=>{const svg=document.querySelector('[data-p3-chart] svg'),r=svg.getBoundingClientRect(),hit=svg.querySelector('.p3-hit').getBoundingClientRect();return {width:innerWidth,chart:r.width,viewBox:svg.viewBox.baseVal.width,hit:hit.width,fontSizes:[...document.querySelectorAll('.p3-savings-date,.p3-goal>div>span,.p3-quality')].map(e=>parseFloat(getComputedStyle(e).fontSize)),overflow:document.documentElement.scrollWidth>innerWidth};});expect(Math.abs(m.chart-m.viewBox)).toBeLessThan(.5);expect(m.hit).toBeGreaterThanOrEqual(43.99);expect(Math.min(...m.fontSizes)).toBeGreaterThanOrEqual(12);expect(m.overflow).toBe(false);fs.writeFileSync(`.cache/v118-p3-herstel/mobile-metrics-${width}.json`,JSON.stringify(m,null,2));
 await page.setViewportSize({width:1024,height:1000});
 await page.locator('[data-p3-filter]').selectOption('salary');
 await expect(page.locator('[data-p3-period]')).toContainText('14 okt – 25 okt 2026');await expect(page.locator('[data-p3-period]')).toContainText('Tot volgend salaris · Einddatum inbegrepen');
 await expect(page.locator('.p3-min-label')).toContainText('24 okt');
 await expect(page.locator('.p3-chart-minimum')).toBeVisible();
 for(const [filter,end]of [['7','20 okt 2026'],['14','27 okt 2026'],['month','31 okt 2026']]){await page.locator('[data-p3-filter]').selectOption(filter);await expect(page.locator('[data-p3-period]')).toContainText(end);await expect(page.locator('[data-p3-period]')).toContainText('Einddatum inbegrepen');}await page.locator('[data-p3-filter]').selectOption('custom');await page.locator('[data-p3-custom]').fill('2026-10-30');await page.locator('[data-p3-custom]').dispatchEvent('change');await expect(page.locator('[data-p3-period]')).toContainText('30 okt 2026');
 await page.evaluate(()=>{state.accountProfiles[0].liquidity.salaryDays={};document.querySelector('#tabs [data-tab="dashboard"]').click();});await page.locator('[data-p3-filter]').selectOption('salary');await expect(page.locator('[data-p3-period]')).toContainText('onbekend');await page.evaluate(()=>localStorage.removeItem('finize-dashboard-context'));
});

test('grafiekfilter behoudt de zichtbare saldokaart terwijl de projectie wacht',async({page})=>{
  await boot(page,1024);
  await page.evaluate(()=>{
    const api=FinizeLiquidity;
    window.__balanceBefore=document.querySelector('.p3-savings-balance');
    window.FinizeLiquidity={...api,project:async options=>{
      if(!options.incomeKpis)await new Promise(resolve=>{window.__continueProjection=resolve;});
      return api.project(options);
    }};
  });
  await page.locator('[data-p3-filter]').selectOption('14');
  await page.waitForFunction(()=>window.__continueProjection);
  expect(await page.evaluate(()=>window.__balanceBefore===document.querySelector('.p3-savings-balance'))).toBe(true);
  await expect(page.locator('.p3-savings-balance')).toContainText('3.100');
  await page.evaluate(()=>window.__continueProjection());
  await expect(page.locator('[data-p3-day] option').last()).toHaveAttribute('value','2026-10-27');
});

test('opeenvolgende cloudstanden behouden dezelfde dashboardkaart tijdens vertraagde prognose',async({page},info)=>{
  await boot(page,390);
  await page.context().tracing.start({screenshots:true,snapshots:true});
  try{
    await page.evaluate(()=>{
      window.r54Card=document.querySelector('.p3-savings-card');
      window.r54Balance=document.querySelector('.p3-savings-balance');
      const original=FinizeLiquidity;
      window.r54Gates=[];
      window.FinizeLiquidity={...original,project:async options=>{
        if(!options.incomeKpis)await new Promise(resolve=>r54Gates.push(resolve));
        return original.project(options);
      }};
      window.r54Adopt=async syncVersion=>{
        const next=structuredClone(state);
        next.meta.revision++;
        next.meta.updatedAt='2026-10-14T12:00:00.000Z';
        next.meta.updatedBy='r54-cloud-fixture';
        next.r54Signal=syncVersion;
        return CloudAdapter.acceptRemote({state:next,syncVersion,commitId:'r54-'+syncVersion},next,null);
      };
    });
    for(const version of [9,10]){
      expect(await page.evaluate(version=>r54Adopt(version),version)).toBe(true);
      await page.waitForFunction(count=>r54Gates.length===count,version-8);
      expect(await page.evaluate(()=>({
        sameCard:r54Card===document.querySelector('.p3-savings-card'),
        sameBalance:r54Balance===document.querySelector('.p3-savings-balance')
      }))).toEqual({sameCard:true,sameBalance:true});
      await expect(page.locator('.p3-savings-balance')).toContainText('3.100');
    }
    await page.screenshot({path:info.outputPath('saldo-tijdens-cloudadoptie.png')});
    await page.evaluate(()=>r54Gates[1]());
    await expect(page.locator('[data-p3-chart] svg')).toBeVisible();
    await page.evaluate(()=>r54Gates[0]());
    expect(await page.evaluate(()=>state.r54Signal)).toBe(10);
    await expect(page.locator('.p3-savings-balance')).toContainText('3.100');
  }finally{await page.context().tracing.stop({path:info.outputPath('dashboard-cloud-trace.zip')});}
});
