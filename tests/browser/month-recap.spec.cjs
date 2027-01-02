const {test,expect}=require('@playwright/test');
const visual=require('../fixtures/v50-visual-state.json');
const {fixture}=require('../helpers/month-end-savings.cjs');
const {sumTransactionEffects}=require('../../src/core/transaction-engine.mjs');
const {markManualTransaction}=require('../../src/core/transaction-model.mjs');

const manual=(id,date,transactionType,amount,extra={})=>markManualTransaction({
  id,date,transactionType,amount,accountProfileId:'joint',accountOwner:'gezamenlijk',
  accountContext:'gezamenlijk',financialFor:'gezamenlijk',budgetOwner:'gezamenlijk',category:'Boodschappen',...extra
}, extra.accountOwner || 'gezamenlijk');
const goals=[
  {id:'buffer',naam:'Buffer',eigenaar:'gezamenlijk',doelbedrag:5200,algespaard:2000,vasteInleg:250,ratoVerdeling:true,doeldatum:'2027-10-01'},
  {id:'trip',naam:'Vakantie',eigenaar:'gezamenlijk',doelbedrag:4600,algespaard:1800,vasteInleg:235,ratoVerdeling:false,vastBedrag:true,doeldatum:'2027-12-01'},
  {id:'other',naam:'Overig',eigenaar:'gezamenlijk',doelbedrag:3000,algespaard:1300,vasteInleg:100,ratoVerdeling:false,vastBedrag:true,doeldatum:'2027-06-01'}
];
const prior=['2026-07','2026-08','2026-09'];
function seed(balance=284500) {
  const books=fixture({asOf:'2026-10-31',balance,first:1960});
  books.budgetDefaultsHistory.gezamenlijk=[{effectiveFrom:'2026-10',rows:[
    {id:'food',post:'Boodschappen',bedrag:500},{id:'ride',post:'Vervoer',bedrag:150},{id:'fun',post:'Vrije tijd',bedrag:200}
  ]},{effectiveFrom:'2026-11',rows:[]}];
  books.spaardoelen={gezamenlijk:structuredClone(goals),dion:[],dara:[]};
  books.transactions=[
    manual('actual-income','2026-10-08','inkomen',5460,{meetellenVoorVerdeling:false}),
    manual('actual-food','2026-10-09','uitgave',435),
    manual('actual-ride','2026-10-09','uitgave',175,{category:'Vervoer'}),
    manual('actual-fun','2026-10-09','uitgave',120,{category:'Vrije tijd'}),
    manual('actual-fixed','2026-10-09','vaste-last',4045),
    ...prior.flatMap((month,index)=>[
      manual('income-'+index,month+'-04','inkomen',5250),
      manual('expense-'+index,month+'-07','uitgave',4900)
    ])
  ];
  return {...visual,...books};
}
async function boot(page,{width=390,height=844,time='2026-10-31T12:00:00Z',balance,book=seed(balance)}={}) {
  await page.setViewportSize({width,height});
  await page.clock.setFixedTime(new Date(time));
  await page.route('https://**',route=>route.abort());
  await page.addInitScript(data=>localStorage.setItem('finize-budget-planner-v1',JSON.stringify(data)),book);
  await page.goto('/');
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await expect(page.getByRole('button',{name:book.meta.selectedMonth<time.slice(0,7)?/Eindsaldo|Planningssaldo/:'Huidig saldo'})).toBeVisible();
}
const recapLink = page=>page.getByRole('button',{name:'Bekijk maandrecap'});
const dialog = page=>page.getByRole('dialog',{name:/Maandrecap/});
const sceneTitles = ['Een terugblik op deze maand.','Deze maand ontvingen jullie','Deze maand uitgegeven','Budgetten','Daadwerkelijk beschikbaar om te sparen','Te verdelen over spaardoelen','Een blik vooruit · Buffer'];

test('trage maandweergave houdt de navigatie en negeert achterhaalde resultaten',async({page},info)=>{
  await boot(page,{time:'2026-10-14T12:00:00Z'});
  const key=JSON.stringify(['gezamenlijk','2026-10-14','month','']);
  await expect.poll(()=>page.evaluate(async key=>
    (await DataAdapter.store().projections.readPrimaryDashboard('2026-10',key)).status,key)).toBe('verified');
  await page.reload();
  await expect(page.locator('[data-p3-chart] svg')).toBeVisible();
  expect(await page.evaluate(()=>!!window.state)).toBe(false);
  await page.evaluate(()=>{
    const store=DataAdapter.store().projections,read=store.readProjection.bind(store);
    const gate=new Promise(resolve=>window.releaseTransactions=resolve);
    store.readProjection=async key=>{
      if(key.kind==='account-month')await gate;
      return read(key);
    };
  });
  const nav=page.locator('#bottomNav');
  await nav.locator('[data-tab=transactions]').click();
  await expect(page.locator('.view-loading .skeleton-rows')).toBeVisible();
  await expect(page.locator('.wrap.active .account-header')).toBeInViewport();
  await expect(page.locator('[data-p3-metrics]')).not.toBeVisible();
  await expect(nav.locator('[data-tab=transactions]')).toHaveAttribute('aria-current','page');
  await page.screenshot({path:info.outputPath('transacties-laden.png')});
  await nav.locator('[data-tab=dashboard]').click();
  await page.evaluate(()=>window.releaseTransactions());
  await expect(page.locator('.view-loading')).toHaveCount(0);
  await expect(page.locator('#tab-dashboard.active [data-p3-chart] svg')).toBeVisible();
  await expect(nav.locator('[data-tab=dashboard]')).toHaveAttribute('aria-current','page');
});

for(const width of [320,390,430])test('lokale laadstatussen zonder lege pagina op '+width,async({page},info)=>{
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.emulateMedia({reducedMotion:width===320?'reduce':'no-preference'});
  await boot(page,{width,time:'2026-10-14T12:00:00Z'});
  const dashboard=page.locator('#tab-dashboard');
  const chart=dashboard.locator('[data-p3-chart]');
  await expect(chart.locator('svg')).toBeVisible();
  const data=()=>page.evaluate(()=>JSON.stringify([state.transactions,state.recurringFixedExpenses,state.spaardoelen]));
  const before=await data();
  await page.evaluate(()=>{
    const api=window.FinizeLiquidity;
    const pending=new Promise(resolve=>window.releaseSavings=resolve);
    window.FinizeLiquidity={...api,project:async options=>{await pending;return api.project(options)}};
  });
  await page.locator('#bottomNav [data-tab=spaardoelen]').click();
  const saving=page.locator('.savings-month');
  await expect(saving.locator('.skeleton-amount')).toBeVisible();
  await expect(page.locator('.savings-total h2')).toBeVisible();
  await expect(page.locator('#savingsPlan')).toBeVisible();
  await page.evaluate(()=>window.releaseSavings());
  await expect(saving.locator('.ui-skeleton')).toHaveCount(0);
  await page.evaluate(()=>{
    const store=DataAdapter.store().projections,read=store.readProjection.bind(store);
    const gate=new Promise(resolve=>window.releaseDashboard=resolve);
    store.readProjection=async key=>{
      if(key.kind==='dashboard')await gate;
      return read(key);
    };
  });
  await page.locator('#bottomNav [data-tab=dashboard]').click();
  await expect(chart.locator('.skeleton-chart')).toBeVisible();
  await expect(dashboard.locator('.p3-savings-main .skeleton-amount')).toBeVisible();
  await expect(dashboard.locator('[data-p3-payments] .skeleton-line')).toHaveCount(4);
  await expect(dashboard.locator('[data-p3-action=expenses]')).toContainText('4.775,00');
  await expect(dashboard.locator('[data-p3-budgets]')).toContainText('Boodschappen');
  await expect(page.locator('#bottomNav')).toBeInViewport();
  if(width===320)expect(await chart.locator('.skeleton-line').evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
  const height=(await chart.boundingBox()).height;
  await page.screenshot({path:info.outputPath('laden.png')});
  await page.evaluate(()=>window.releaseDashboard());
  await expect(chart.locator('svg')).toBeVisible();
  await expect(dashboard.locator('.ui-skeleton')).toHaveCount(0);
  await page.screenshot({path:info.outputPath('gereed.png')});
  expect(Math.abs((await chart.boundingBox()).height-height)).toBeLessThan(5);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  expect(await data()).toBe(before);
  expect(errors).toEqual([]);
});

test('mislukte prognose laat geen actieve skeletons achter',async({page})=>{
  await boot(page);
  await expect(page.locator('[data-p3-chart] svg')).toBeVisible();
  await page.locator('#bottomNav [data-tab=transactions]').click();
  await page.evaluate(()=>{
    DataAdapter.store().projections.readProjection=async()=>null;
    window.FinizeLiquidity={...FinizeLiquidity,project:async()=>{throw new Error('Testfout prognose')}};
  });
  await page.locator('#bottomNav [data-tab=dashboard]').click();
  await expect(page.locator('[data-p3-projection-error]')).toContainText('Testfout prognose');
  await expect(page.locator('#tab-dashboard .ui-skeleton')).toHaveCount(0);
  await expect(page.locator('[data-p3-action=expenses]')).toBeVisible();
});

test('refresh labels retained forecast amounts and preserves the selected period and payment rows',async({page})=>{
  await boot(page,{width:768,time:'2026-10-25T12:00:00Z'});
  const period=page.locator('[data-p3-period]');
  const filter=page.locator('[data-p3-filter]');
  await filter.selectOption('14');
  await expect(page.locator('[data-p3-chart] svg')).toBeVisible();
  await expect(period).toContainText('25 okt');
  const savings=page.locator('.p3-savings-main');
  const amount=await savings.textContent();
  const before=await period.textContent();
  await page.evaluate(()=>{
    const projections=DataAdapter.store().projections;
    const read=projections.readProjection.bind(projections);
    const pending=new Promise(resolve=>{window.finishP5Projection=resolve;});
    projections.readProjection=async key=>{
      if(key.kind==='dashboard')await pending;
      return read(key);
    };
    window.p5PaymentRow=document.querySelector('[data-p3-payments] > li');
    window.dispatchEvent(new Event('finize:members-changed'));
  });
  const status=page.locator('[data-p3-projection-error]');
  await expect(status).toContainText('getoonde bedragen kunnen nog afwijken');
  await expect(savings).toHaveText(amount);
  await expect(period).toHaveText(before);
  await expect(filter).toHaveValue('14');
  await page.evaluate(()=>window.finishP5Projection());
  await expect(status).toBeEmpty();
  await expect(filter).toHaveValue('14');
  expect(await page.evaluate(()=>window.p5PaymentRow===document.querySelector('[data-p3-payments] > li'))).toBe(true);
});

for(const [width,height] of [[320,568],[390,844],[768,1024],[1440,900]]) {
  test(`alle zeven scènes en gesloten terugkeer op ${width}px`,async({page},info)=>{
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.emulateMedia({reducedMotion:'reduce'});
    await boot(page,{width,height});
    const before=await page.evaluate(()=>JSON.stringify(state));
    await recapLink(page).click();
    const panel=dialog(page);
    const stage=panel.locator('.recap-stage');
    await expect.poll(()=>page.evaluate(async()=>{await document.fonts.ready;return [...document.fonts].some(font=>font.family==='Inter'&&font.status==='loaded');})).toBe(true);
    for(const [index,title] of sceneTitles.entries()){
      const scene=panel.locator('[data-scene="'+index+'"]');
      await expect(scene.getByRole('heading',{name:title,exact:true})).toBeVisible();
      expect(await scene.evaluate(el=>getComputedStyle(el.querySelector('.recap-card')).animationName)).toBe('none');
      expect(await stage.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
      if(width===390 || width===1440) await panel.screenshot({path:info.outputPath(`recap-${width}-${index+1}.png`)});
      else await page.waitForTimeout(190);
      if(width===390 && index===3) {
        await expect(scene).toContainText('€ 25,00 overschreden');
        await expect(scene).toContainText('€ 65,00 minder uitgegeven');
      }
      if(index===4) {
        await expect(scene.getByRole('heading',{name:'Deze maand netto gespaard'})).toBeVisible();
        await expect(scene).toContainText('Ingelegd');
        await expect(scene).toContainText('Opgenomen');
        await expect(scene).toContainText('€ 685,00');
        await expect(scene).toContainText('€ 2.160,00');
      }
      await page.waitForTimeout(190);
      if(width===390 || width===1440) await stage.click({position:{x:10,y:10}});
      else await stage.press('Enter');
    }
    await expect(panel).toBeHidden();
    await expect(recapLink(page)).toBeFocused();
    expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);
    expect(errors).toEqual([]);
  });
}

test('00:01, terug, overslaan, scrollen en snelle tikken',async({page})=>{
  await boot(page,{width:320,height:568,time:'2026-10-30T23:00:30Z'});
  await expect(recapLink(page)).toBeHidden();
  await page.clock.setFixedTime(new Date('2026-10-30T23:01:00Z'));
  await page.evaluate(()=>renderActiveTab());
  await recapLink(page).click();
  const panel=dialog(page),stage=panel.locator('.recap-stage');
  await expect(panel.locator('[data-scene="0"]')).toBeVisible();
  await stage.dblclick({position:{x:100,y:90}});
  await expect(panel.locator('[data-scene="1"]')).toBeVisible();
  await page.waitForTimeout(600);
  await panel.getByRole('button',{name:'Vorige scène'}).click();
  await expect(panel.locator('[data-scene="0"]')).toBeVisible();
  await page.waitForTimeout(600);
  await panel.getByRole('button',{name:'Overslaan'}).click();
  await expect(panel.locator('[data-scene="5"]')).toBeVisible();
  await stage.hover();
  await page.mouse.wheel(0,700);
  await expect.poll(()=>stage.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
  await expect(panel.locator('[data-scene="5"]')).toBeVisible();
  await stage.press('Escape');
  await expect(panel).toBeHidden();
});

test('heropenen verrekent uitgevoerde inleg, vaste doelen en saldo zonder dubbeltelling',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  const book=seed();
  book.savingsGoalLedger=book.spaardoelen.gezamenlijk.map(goal=>({
    id:'opening-'+goal.id,goalId:goal.id,month:'',source:'legacy-opening',
    transactionId:'',effectiveAmount:goal.algespaard,status:'uitgevoerd',active:true
  }));
  await boot(page,{book});
  const panel=dialog(page);
  const open=async()=>{
    await recapLink(page).click();
    await panel.getByRole('button',{name:'Overslaan'}).click();
    await expect(panel.locator('[data-scene="5"]')).toBeVisible();
  };
  await open();
  const buffer=panel.getByRole('article').filter({hasText:'Buffer'});
  const proposal=panel.getByRole('article').filter({hasText:'Te verdelen over spaardoelen'});
  await expect(buffer.locator('.recap-subamount')).toHaveText('€ 250,00');
  await expect(proposal).toContainText('€ 585,00');
  await expect(proposal).toContainText('€ 100,00 blijft onverdeeld.');
  await panel.getByRole('button',{name:'Sluiten'}).click();
  await page.evaluate(async tx=>{
    await commitChange(()=>{
      state.transactions.push(tx);
      state.balanceCheckpoints[0].amountCents-=25000;
      state.savingsGoalLedger.push(
        {id:'synthetic-deposit-ledger',goalId:'buffer',month:'2026-10',source:'manual-transaction',
          transactionId:tx.id,actualAmount:250,effectiveAmount:250,status:'uitgevoerd',active:true}
      );
    },{render:true,throwOnError:true});
  },manual('synthetic-deposit','2026-10-13','sparen',250,{savingsGoalId:'buffer'}));
  await open();
  expect(await page.evaluate(()=>state.spaardoelen.gezamenlijk.find(goal=>goal.id==='buffer').algespaard)).toBe(2250);
  await expect(buffer.locator('.recap-subamount')).toHaveText('€ 0,00');
  await expect(buffer).toContainText('Deze maand ingelegd · € 250,00');
  await expect(proposal).toContainText('€ 335,00');
  await expect(proposal).toContainText('€ 100,00 blijft onverdeeld.');
  await expect(panel.getByRole('article').filter({hasText:'Vakantie'})).toContainText('€ 235,00');
});

test('onvoldoende saldo voor vaste inleg en bereikt doel blijven feitelijk',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await boot(page,{balance:226000});
  await page.evaluate(()=>{
    const goal=state.spaardoelen.gezamenlijk[2];
    goal.algespaard=goal.doelbedrag;
    renderActiveTab();
  });
  await recapLink(page).click();
  const panel=dialog(page);
  await panel.getByRole('button',{name:'Overslaan'}).click();
  await expect(panel.locator('[data-scene="5"] .recap-amount')).toHaveText('€ 0,00');
  await page.waitForTimeout(190);
  await panel.locator('.recap-stage').press('Enter');
  await expect(panel.locator('[data-scene="6"]')).toContainText('Doel bereikt.');
});
test('prognosefilter houdt de recap bereikbaar bij ontbrekende of ongeldige einddatum',async({page})=>{
  await boot(page,{width:768});
  await page.locator('[data-p3-filter]').selectOption('custom');
  await expect(page.locator('[data-p3-outlook]')).toContainText('Kies een einddatum');
  await recapLink(page).click();
  await expect(dialog(page).getByRole('heading',{name:'Een terugblik op deze maand.'})).toBeVisible();
  await dialog(page).getByRole('button',{name:'Sluiten'}).click();
  await expect(page.locator('[data-p3-filter]')).toHaveValue('custom');
});

test.describe('aanraakbediening',()=>{
  test.use({hasTouch:true});
  test('historische recap houdt de gezamenlijke, Dion- en Dara-rekening uit elkaar',async({page})=>{
    await page.emulateMedia({reducedMotion:'reduce'});
    await boot(page,{time:'2026-11-03T12:00:00Z'});
    await page.evaluate(({profile, rows})=>{
      state.accountProfiles.push(...['dion','dara'].map(owner=>({...structuredClone(profile),
        id:owner+'-pay',name:owner+' betalen',accountOwner:owner,identifier:'synthetic-'+owner,
        liquidity:{version:1,primaryForOwner:true,bufferCents:20000,salaryDays:{},allowanceDays:{[owner]:10}}
      })));
      state.transactions.push(...rows);
      renderActiveTab();
    },{profile:fixture().accountProfiles[0],rows:[
      manual('dion-income','2026-10-11','inkomen',321,{accountProfileId:'dion-pay',accountOwner:'dion',financialFor:'dion'}),
      manual('dara-allowance','2026-10-12','maandelijkse-bijdrage',125.75,{accountProfileId:'dara-pay',accountOwner:'dara',financialFor:'dara',budgetOwner:'dara',accountDelta:125.75}),
      manual('dara-income','2026-10-11','inkomen',654,{accountProfileId:'dara-pay',accountOwner:'dara',financialFor:'dara'})
    ]});
    const recap=async(name,amount)=>{
      await recapLink(page).tap();
      const panel=dialog(page);
      await expect(panel.locator('.recap-context')).toContainText(name);
      await expect(panel.locator('.recap-context')).toContainText('Oktober 2026');
      await expect(panel.locator('[data-scene="0"]')).toBeVisible();
      await panel.locator('.recap-stage').tap({position:{x:12,y:12}});
      await expect(panel.locator('[data-scene="1"] .recap-amount')).toHaveText(amount);
      await panel.getByRole('button',{name:'Sluiten'}).tap();
      await expect(panel).toBeHidden();
    };
    await recap('Gezamenlijke rekening','€ 5.460,00');
    await page.locator('[data-p3-context="persoonlijk"]').tap();
    await recap('Dion','€ 321,00');
    await page.evaluate(()=>document.querySelector('#tabs [data-tab="dara"]').click());
    await page.locator('#bottomNav [data-tab=dashboard]').tap();
    await recap('Dara','€ 779,75');
    await expect(page.locator('[data-p3-person]')).toHaveCount(0);
  });
});

test('mobiele saldokaart gebruikt de maandbedragen en opent de bijbehorende overzichten',async({page})=>{
  await boot(page);
  const action=name=>page.locator('[data-p3-action="'+name+'"]');
  const details=page.locator('[data-p3-details]');
  await expect(page.locator('[data-p3-day]')).toBeHidden();
  await details.click();
  await expect(page.locator('[data-p3-day]')).toBeVisible();
  await expect(page.locator('.p3-chart-legend')).toBeVisible();
  await expect(page.locator('.p3-chart-stats')).toBeVisible();
  await details.click();
  await expect(action('income')).toContainText('5.460,00');
  await action('income').click();
  await expect(page.locator('#incomeEditModal')).toContainText('5.460,00');
  await page.locator('[data-close-income-overview]').click();
  await action('distribution').click();
  await expect(page.locator('#incomeEditModal .p3-allowance-row')).toHaveCount(2);
  const distribution=page.getByRole('dialog').filter({hasText:'Zakgeldverdeling'});
  const heightFraction=()=>distribution.evaluate(dialog=>dialog.getBoundingClientRect().height/visualViewport.height);
  await expect.poll(heightFraction).toBeCloseTo(0.6,2);
  await distribution.getByRole('button',{name:'Venster vergroten'}).click();
  await expect.poll(heightFraction).toBeCloseTo(0.9,2);
  await distribution.getByRole('button',{name:'Venster verkleinen'}).click();
  await expect.poll(heightFraction).toBeCloseTo(0.6,2);
  await page.locator('#incomeEditModal [data-u3-close]').click();
  await expect(action('expenses')).toContainText('4.775,00');
  await action('expenses').click();
  const ledger=page.locator('#tab-gezamenlijk.active');
  await expect(page.locator('#bottomNav [data-tab=transactions]')).toHaveAttribute('aria-current','page');
  await expect(ledger.locator('[data-ledger-clear=kind]')).toContainText('Uitgaven');
  await expect(ledger.locator('.ledger-row')).toHaveCount(4);
  expect(await ledger.locator('.ledger-row').evaluateAll(rows=>rows.map(row=>row.dataset.ledgerId).sort()))
    .toEqual(['actual-fixed','actual-food','actual-fun','actual-ride']);
  expect(await page.evaluate(()=>getSelectedMonth())).toBe('2026-10');
  await ledger.locator('[data-ledger-clear=kind]').click();
  await expect(ledger.locator('.ledger-row')).toHaveCount(5);
  await expect(ledger.locator('[data-ledger-id=actual-income]')).toBeVisible();
});

test('persoonlijke uitgaven openen alleen de geselecteerde maand zonder oude zoekterm',async({page})=>{
  const book=seed();
  book.accountProfiles.push({...book.accountProfiles[0],id:'personal',accountOwner:'dion',identifier:'NL01PERSONAL'});
  const personal={accountProfileId:'personal',accountOwner:'dion',accountContext:'dion',financialFor:'dion',budgetOwner:'dion'};
  book.transactions.push(manual('mine','2026-10-10','uitgave',15,personal),
    manual('previous','2026-09-10','uitgave',42,personal),manual('salary','2026-10-10','inkomen',100,personal));
  await boot(page,{book,width:320});
  const data=()=>page.evaluate(()=>JSON.stringify([state.transactions,state.recurringFixedExpenses,state.spaardoelen]));
  const before=await data();
  await page.locator('#tab-dashboard [data-p3-context=persoonlijk]').click();
  await page.locator('#bottomNav [data-tab=transactions]').click();
  const ledger=page.locator('#tab-dion.active');
  await ledger.getByRole('searchbox').fill('geen-resultaten');
  await ledger.locator('[data-ledger-filter]').click();
  await page.locator('.ledger-filter-dialog [name=period]').selectOption('all');
  await page.locator('.ledger-filter-dialog [type=submit]').click();
  await page.locator('#bottomNav [data-tab=dashboard]').click();
  await page.locator('[data-p3-action=expenses]').click();
  await expect(ledger.getByRole('searchbox')).toHaveValue('');
  await expect(ledger.locator('[data-ledger-clear]')).toHaveText('Uitgaven');
  await expect(ledger.locator('.ledger-row')).toHaveCount(1);
  await expect(ledger.locator('.ledger-row')).toHaveAttribute('data-ledger-id','mine');
  await ledger.locator('[data-ledger-filter]').click();
  await expect(page.locator('.ledger-filter-dialog [name=kind]')).toHaveValue('expense');
  await expect(page.locator('.ledger-filter-dialog [name=period]')).toHaveValue('month');
  expect(await data()).toBe(before);
});

test('mobiele budgetregels tonen de maand, Figma-kleuren en uitsluitend bijbehorende transacties',async({page})=>{
  const book=seed();
  book.budgetDefaultsHistory.gezamenlijk[0].rows.push({id:'empty',post:'Cadeaus',bedrag:0},{id:'zero',post:'Kleding',bedrag:0});
  book.transactions.push(manual('gift','2026-10-11','uitgave',14,{category:'Cadeaus'}),
    manual('loose','2026-10-10','uitgave',15.16,{category:'Ongecategoriseerd'}));
  await boot(page,{book});
  const list=page.locator('[data-p3-budgets]');
  const row=label=>list.locator('[data-category="'+label+'"]');
  await expect(list.locator('button')).toHaveCount(6);
  expect(await list.evaluate(el=>el.scrollHeight>el.clientHeight)).toBe(true);
  for(const [name,percentage,token] of [['Boodschappen','87%','--success-text'],['Vervoer','116,7%','--warning-text']]){
    await expect(row(name).locator('.p3-percent')).toHaveText(percentage);
    const color=await page.evaluate(token=>getComputedStyle(document.documentElement).getPropertyValue(token).trim(),token);
    expect(await row(name).evaluate(el=>getComputedStyle(el).getPropertyValue('--budget-color').trim())).toBe(color);
  }
  for(const [label,amount] of [['Kleding','0,00'],['Cadeaus','14,00'],['Ongecategoriseerd','15,16']]){
    await expect(row(label).locator('strong')).toHaveText('€ '+amount);
    await expect(row(label).locator('.progress-track,.p3-percent')).toHaveCount(0);
  }
  for(const [label,amount] of [['Vervoer','175,00'],['Ongecategoriseerd','15,16']]){
    await row(label).click();
    const modal=page.locator('#transactionModal');
    await expect(modal.locator('h2')).toHaveText(label);
    await expect(modal.locator('.budget-transaction-row')).toHaveCount(1);
    await expect(modal).toContainText(amount);
    await modal.locator('[data-close-budget-transactions]').click();
  }
  await page.locator('[data-p3-action="edit-budgets"]').click();
  await expect(page.locator('#incomeEditModal [data-variable-edit]')).toHaveCount(5);
});

test('favoriete spaardoelen openen eerst alleen-lezen details en daarna het gekozen doel',async({page})=>{
  const book=seed(),goals=book.spaardoelen.gezamenlijk;
  goals.forEach(goal=>goal.favoriet=true);
  goals[0].doeldatum='';
  goals[1].subdoelen=[{id:'hotel',naam:'Hotel',gespaard:1800,doelbedrag:4600}];
  goals.push({...goals[0],id:'vier',naam:'Extra favoriet'},{...goals[0],id:'vijf',naam:'Geen favoriet',favoriet:false});
  await boot(page,{book,width:320});
  const list=page.locator('.p3-goal-list'),trip=list.locator('[data-goal-id="trip"]');
  await expect(list.locator('button')).toHaveCount(4);
  await expect(list).not.toContainText('Geen favoriet');
  await expect(list.locator('[data-goal-id="buffer"] time')).toHaveCount(0);
  await expect(trip).toContainText('1 december 2027');
  await expect(trip).toContainText('Nodig per maand');
  const before=await page.evaluate(()=>JSON.stringify(state.spaardoelen));
  expect(await list.evaluate(el=>el.scrollHeight>el.clientHeight&&el.scrollWidth===el.clientWidth)).toBe(true);
  await list.getByRole('button',{name:/Extra favoriet/}).click();
  const panel=page.getByRole('dialog',{name:'Extra favoriet'});
  await expect(panel).toBeVisible();
  await panel.getByRole('button',{name:'Sluiten'}).click();
  await trip.click();
  const details=page.getByRole('dialog',{name:'Vakantie'});
  await expect(details.locator('input,textarea,select')).toHaveCount(0);
  await expect(details).toContainText('Hotel');
  await expect(details).toContainText('Nog te sparen');
  await details.getByRole('button',{name:'Bewerken'}).click();
  await expect(page.locator('#goalEditName')).toHaveValue('Vakantie');
  await page.locator('[data-close-goal-editor]').click();
  expect(await page.evaluate(()=>JSON.stringify(state.spaardoelen))).toBe(before);
});

for(const width of [320,390])test('mobiel inkomen telt alleen geboekte interne bijschrijvingen op bij de presentatie '+width,async({page})=>{
  const book=seed();
  book.transactions.push(
    manual('transfer-in','2026-10-10','interne-overboeking',300,{accountDelta:300}),
    manual('transfer-out','2026-10-11','interne-overboeking',125,{accountDelta:-125}),
    manual('transfer-other-month','2026-09-10','interne-overboeking',80,{accountDelta:80})
  );
  expect(sumTransactionEffects(book,'incomeImpact',{month:'2026-10',account:'gezamenlijk'})).toBe(5460);
  await boot(page,{book,width});
  const amount='€ 5.760,00';
  const button=page.locator('[data-p3-action=income]');
  await expect(button.locator('strong')).toHaveText(amount);
  await button.click();
  const details=page.locator('#incomeEditModal');
  await expect(details.locator('.metric-value')).toHaveText(amount);
  await expect(details.locator('.personal-income-sources > div').filter({hasText:'Interne bijschrijvingen'})).toContainText('300,00');
  await details.getByRole('button',{name:'Sluiten'}).click();
  await page.reload();
  await expect(button.locator('strong')).toHaveText(amount);
});

test('mobiel persoonlijk telt ontvangen zakgeld eenmaal',async({page})=>{
  const book=seed();
  book.accountProfiles.push({...book.accountProfiles[0],id:'personal',accountOwner:'dion',identifier:'NL01PERSONAL'});
  await boot(page,{book});
  await page.locator('#tab-dashboard [data-p3-context=persoonlijk]').click();
  const metrics=page.locator('[data-p3-metrics]');
  await expect(metrics.locator('button')).toHaveCount(2);
  await expect(metrics.locator('[data-p3-action=distribution]')).toHaveCount(0);
  await expect(metrics.locator('[data-p3-action=expenses]')).toBeVisible();
  const widths=await metrics.locator('button').evaluateAll(buttons=>buttons.map(button=>button.getBoundingClientRect().width));
  expect(Math.abs(widths[0]-widths[1])).toBeLessThan(1);
  const income=page.locator('[data-p3-action=income]');
  const total=await income.locator('strong').innerText();
  const sheet=page.locator('#incomeEditModal');
  const allowance=sheet.locator('[data-income-source="Zakgeld"]');
  const allowanceAmount=sheet.locator('.personal-income-sources > div').filter({has:page.locator('[data-income-source="Zakgeld"]')}).locator('strong');
  const receipt=manual('allowance-receipt','2026-10-10','maandelijkse-bijdrage',25,{
    accountProfileId:'personal',accountOwner:'dion',accountContext:'dion',
    financialFor:'dion',budgetOwner:'dion',accountDelta:25
  });
  const saved=await page.evaluate(row=>commitChange(target=>target.transactions.push(row)),receipt);
  expect(saved).toBe(true);
  await expect(income.locator('strong')).toHaveText(total);
  await income.click();
  const details=page.locator('#incomeEditModal .personal-income-sources');
  await expect(details.getByText('Interne bijschrijvingen')).toHaveCount(0);
  await expect(allowanceAmount).toHaveText('€ 25,00');
  await allowance.click();
  await expect(page.locator('[data-income-transaction-id="allowance-receipt"]')).toContainText('25,00');
  await page.locator('[data-close-income-source]').click();
  await sheet.getByRole('button',{name:'Sluiten'}).click();
  const extra=manual('transfer-personal','2026-10-12','interne-overboeking',15.21,{
    accountProfileId:'personal',accountOwner:'dion',accountContext:'dion',
    financialFor:'dion',budgetOwner:'dion',accountDelta:15.21
  });
  await page.evaluate(row=>commitChange(target=>target.transactions.push(row)),extra);
  await income.click();
  await expect(allowanceAmount).toHaveText('€ 25,00');
  await expect(details.locator('div').filter({hasText:'Interne bijschrijvingen'})).toContainText('15,21');
  await expect(sheet.locator('.metric-value')).toHaveText('€ 40,21');
});

test('mobiele transacties zoeken, filteren en sorteren uitgaven en inkomsten afzonderlijk',async({page})=>{
  const book=seed();
  book.transactions[1].description='Jumbo';
  book.transactions.push(manual('bonus','2026-10-10','inkomen',20));
  await boot(page,{book});
  await page.locator('#bottomNav [data-tab=transactions]').click();
  const ledger=page.locator('.wrap.active'),rows=ledger.locator('.ledger-row');
  const filter=ledger.locator('[data-ledger-filter]'),form=page.locator('.ledger-filter-dialog form');
  const submit=form.locator('[type=submit]');
  await expect(ledger.locator('.ledger-list h2')).toHaveText(['10 oktober 2026','9 oktober 2026','8 oktober 2026']);
  await expect(ledger.locator('[data-ledger-review]')).toHaveCount(0);
  await ledger.getByRole('searchbox').fill('jumbo');
  await expect(rows).toHaveCount(1);
  await rows.click();
  await expect(page.locator('#jointTxDescription')).toHaveValue('Jumbo');
  await page.getByRole('button',{name:'Annuleren'}).click();
  await ledger.getByRole('searchbox').fill('');
  for(const order of ['high','low']){
    await filter.click();
    await form.locator('[name=order]').selectOption(order);
    await submit.click();
    await expect(ledger.locator('.ledger-list h2')).toHaveCount(0);
    const ids=await rows.evaluateAll(nodes=>nodes.map(el=>el.dataset.ledgerId));
    expect(ids).toEqual(order==='high'?['actual-fixed','actual-food','actual-ride','actual-fun','actual-income','bonus']:
      ['actual-fun','actual-ride','actual-food','actual-fixed','bonus','actual-income']);
  }
  await filter.click();
  await form.locator('[name=period]').selectOption('range');
  await form.locator('[name=from]').fill('2026-07');
  await form.locator('[name=to]').fill('2026-08');
  await form.locator('[name=order]').selectOption('oldest');
  await form.locator('[name=kind]').selectOption('expense');
  await submit.click();
  await expect(ledger.locator('.ledger-list h2')).toHaveText(['7 juli 2026','7 augustus 2026']);
  await filter.click();
  await form.locator('[name=period]').selectOption('month');
  await form.locator('[name=budget]').selectOption('vervoer');
  await form.locator('[name=account]').selectOption('joint');
  await submit.click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('Vervoer');
  const chips=ledger.locator('.ledger-chips');
  await expect(chips.locator('button')).toHaveCount(4);
  const spacing=await chips.evaluate(group=>{
    const rects=[...group.children].map(button=>button.getBoundingClientRect());
    const rows=[...new Set(rects.map(rect=>rect.top))];
    return {
      height:rects[0].height,
      above:group.getBoundingClientRect().top-group.previousElementSibling.getBoundingClientRect().bottom,
      below:group.nextElementSibling.getBoundingClientRect().top-group.getBoundingClientRect().bottom,
      rowGap:rows[1]-rects[0].bottom
    };
  });
  expect(spacing).toEqual({height:36,above:8,below:8,rowGap:8});
  await chips.locator('[data-ledger-clear=budget]').click();
  await expect(rows).toHaveCount(4);
  await expect(chips.locator('button')).toHaveCount(3);
  await chips.locator('[data-ledger-clear=kind]').click();
  await expect(rows).toHaveCount(6);
  await chips.locator('[data-ledger-clear=order]').click();
  await chips.locator('[data-ledger-clear=account]').click();
  await expect(chips).toHaveCount(0);
  await expect(filter).toHaveAttribute('aria-pressed','false');
  await filter.click();
  await form.locator('[data-ledger-reset]').click();
  await expect(rows).toHaveCount(6);
  await ledger.locator('[data-ledger-add]').click();
  await expect(page.locator('#transactionModal')).toContainText('Transactie toevoegen');
  await page.getByRole('button',{name:'Annuleren'}).click();
  await ledger.locator('[data-ledger-import]').click();
  await expect(page.getByRole('button',{name:'Bank-CSV importeren'})).toBeVisible();
});

test('alle maanden scrollen door zonder dubbele dagkop, met vaste acties en navigatie',async({page})=>{
  const book=seed();
  for(let i=0;i<60;i++)book.transactions.push(manual('item-'+i,'2026-10-10','uitgave',1));
  await boot(page,{book,width:320});
  await page.locator('#bottomNav [data-tab=transactions]').click();
  await page.locator('[data-ledger-filter]').click();
  await page.locator('.ledger-filter-dialog [name=period]').selectOption('all');
  await page.locator('.ledger-filter-dialog [type=submit]').click();
  const header=page.locator('.wrap.active .ledger-tools');
  const top=(await header.boundingBox()).y;
  await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
  await expect(page.locator('.ledger-row')).toHaveCount(71);
  await expect(page.locator('.ledger-list h2').filter({hasText:'10 oktober 2026'})).toHaveCount(1);
  expect((await header.boundingBox()).y).toBe(top);
  await expect(page.locator('#bottomNav')).toBeInViewport();
  await page.locator('[data-ledger-filter]').click();
  await expect(page.locator('.ledger-filter-dialog [name=period]')).toHaveValue('all');
  await expect(page.locator('[data-ledger-overview]')).toHaveCount(0);
  await page.locator('.ledger-filter-dialog [data-u3-close]').click();
  await expect(page.locator('[data-ledger-period]')).toContainText('Alle maanden');
});

test('mobiel maanddoel stuurt alleen de planning en staat los van veilig te sparen',async({page})=>{
  const book=seed();
  book.balanceCheckpoints.push({...book.balanceCheckpoints[0],id:'initial',asOfDate:'2026-10-01',amountCents:216000});
  book.transactions[0].meetellenVoorVerdeling=true;
  const goals=book.spaardoelen.gezamenlijk;
  goals[0].ratoVerdeling=false;
  goals[0].vasteInleg=75;
  goals[2].vasteInleg=100;
  goals[1].subdoelen=[{id:'one',naam:'Vluchten',doelbedrag:2600,gespaard:1800},{id:'two',naam:'Hotel',doelbedrag:2000,gespaard:0}];
  await boot(page,{book});
  const snapshot=()=>page.evaluate(()=>JSON.stringify([state.transactions,state.savingsGoalLedger,state.spaardoelGeschiedenis,state.spaardoelen]));
  const before=await snapshot();
  await expect(page.locator('.p3-savings-amount')).toHaveText(/685,00/);
  await page.locator('#bottomNav [data-tab=spaardoelen]').click();
  const amount=page.locator('#savingsPlan');
  await expect(amount).toHaveValue('500.00');
  await expect(page.locator('.savings-month')).toContainText('685,00');
  await expect(page.locator('.savings-free')).toContainText('90,00');
  await expect(page.locator('.savings-free button,button.savings-free,[data-u2-process-owner]')).toHaveCount(0);
  await expect(page.locator('.savings-children')).toHaveCount(1);
  await page.locator('.savings-children summary').click();
  await expect(page.locator('.savings-children .u2-accordion-child')).toHaveCount(2);
  await page.locator('.savings-history summary').click();
  await expect(page.locator('.savings-history .u2-history-list')).toBeVisible();
  await amount.fill('620');
  await page.locator('.savings-actions [type=reset]').click();
  await expect(amount).toHaveValue('500.00');
  await amount.fill('620');
  await page.locator('.savings-actions [type=submit]').click();
  await expect(page.locator('.savings-free')).toContainText('210,00');
  await expect(page.locator('.savings-month')).toContainText('685,00');
  expect(await snapshot()).toBe(before);
  await page.locator('.savings-link').click();
  await expect(page.locator('.savings-allocation')).toContainText('620,00');
  await page.locator('.savings-allocation .ghost').click();
  await page.locator('#tab-spaardoelen [data-p3-context=persoonlijk]').click();
  await amount.fill('80');
  await page.locator('.savings-actions [type=submit]').click();
  await expect(amount).toHaveValue('80.00');
  const overrides=await page.evaluate(async()=>(await DataAdapter.readDurableState()).monthlySavingOverrides);
  expect(overrides['2026-10']).toMatchObject({gezamenlijk:620,dion:80});
  expect(overrides['2026-09']).toEqual(book.monthlySavingOverrides?.['2026-09']);
  await page.locator('#tab-spaardoelen [data-p3-context=gezamenlijk]').click();
  await expect(amount).toHaveValue('620.00');
});

test('mobiele verdeling sorteert het spaarsaldo en groepeert pas vanaf het vierde doel',async({page})=>{
  const book=seed(),goals=book.spaardoelen.gezamenlijk;
  goals[2].naam='Fiets';
  goals[2].vasteInleg=0;
  goals.push(...[100,2400].map((algespaard,i)=>({...goals[2],id:'extra'+i,naam:['Laptop','Verhuizing'][i],algespaard})));
  await boot(page,{book,width:320});
  await page.locator('#bottomNav [data-tab=spaardoelen]').click();
  await expect(page.locator('.savings-legend span')).toHaveText(['Verhuizing','Buffer','Vakantie','Overig']);
  await expect(page.locator('.savings-bar')).toHaveAccessibleName(/Overig €\s1.400,00/);
  await expect(page.locator('.savings-free')).toHaveText('€ 15,00 onverdeeld spaargeld');
  await expect(page.locator('.savings-goals .p3-favorite')).toHaveCount(5);
  await page.locator('.savings-goals .p3-favorite').last().click();
  await expect(page.locator('#goalEditName')).toHaveValue('Verhuizing');
});

test('het restant gaat naar een deelnemend doel zonder einddatum',async({page})=>{
  const book=seed();
  const goal=book.spaardoelen.gezamenlijk[2];
  Object.assign(goal,{naam:'Fiets',vasteInleg:0,vastBedrag:false,ratoVerdeling:true,doeldatum:''});
  await boot(page,{book,width:320});
  await page.locator('#bottomNav [data-tab=spaardoelen]').click();
  await expect(page.locator('#savingsPlan')).toHaveValue('500.00');
  await expect(page.locator('.savings-free')).toHaveCount(0);
  await page.locator('.savings-link').click();
  const amounts=page.locator('.savings-allocation dl');
  for(const [name,amount] of [['Buffer','250,00'],['Vakantie','235,00'],['Fiets','15,00']]){
    await expect(amounts.locator('div').filter({hasText:name}).locator('dd')).toHaveText('€ '+amount);
  }
  await expect(amounts.getByText('Onverdeeld')).toHaveCount(0);
});

test('mobiele budgeteditor scheidt ingangsmaand, maanduitzondering en beëindiging',async({page})=>{
  const book=seed();
  book.budgetDefaultsHistory.gezamenlijk.pop();
  await boot(page,{book,width:320});
  const amount=month=>page.evaluate(m=>FinizePlanning.budgets(m,'gezamenlijk').find(row=>row.id==='food')?.bedrag,month);
  await page.locator('[data-p3-action=edit-budgets]').click();
  const food=page.locator('[data-variable-edit][data-budget-id=food]');
  const from=page.locator('[data-budget-from]');
  const save=page.locator('[data-variable-save]');
  await food.click();
  await expect(from).toHaveValue('2026-10');
  await from.fill('2026-11');
  await page.locator('[data-variable-field=bedrag]').fill('650');
  await save.click();
  await expect(food).toBeVisible();
  expect(await amount('2026-10')).toBe(500);
  expect(await amount('2026-11')).toBe(650);
  await page.locator('[data-variable-add]').click();
  await expect(page.locator('[data-budget-end]')).toHaveCount(0);
  await page.locator('[data-variable-field=post]').fill('Cadeaus');
  await from.fill('2027-01');
  await page.locator('[data-variable-scope]').check();
  await expect(from).toBeHidden();
  await save.click();
  await expect(page.locator('[data-variable-edit]').filter({hasText:'Cadeaus'})).toBeVisible();
  expect(await page.evaluate(()=>FinizePlanning.budgets('2027-01','gezamenlijk').length)).toBe(3);
  await food.click();
  await page.locator('[data-budget-end]').click();
  await page.locator('.remove-confirm input').fill('2026-12');
  const hold=page.locator('.remove-confirm .danger-ghost');
  await hold.press('Space',{delay:350});
  await expect(hold.locator('progress')).toHaveJSProperty('value',0);
  expect(await amount('2026-12')).toBe(650);
  await hold.press('Enter',{delay:3200});
  await expect(food).toBeVisible();
  expect(await amount('2026-11')).toBe(650);
  expect(await amount('2026-12')).toBeUndefined();
  await page.locator('.budget-editor .modal-actions [data-u3-close]').click();
  await page.reload();
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  expect(await amount('2026-11')).toBe(650);
  expect(await page.evaluate(()=>FinizePlanning.budgets('2026-12','gezamenlijk').map(row=>row.id))).toEqual(['ride','fun']);
});

test('mobiele handmatige transactie houdt rekening vast en bewaart naam, bedrag en notitie',async({page})=>{
  await boot(page,{width:320});
  await page.locator('#bottomNav [data-tab=transactions]').click();
  await page.locator('[data-ledger-add]:visible').click();
  const form=page.locator('#transactionModal');
  const summary=form.locator('.tx-summary');
  await expect(summary).toContainText('Gezamenlijk');
  await expect(form.locator('[data-u4-add-split]')).toHaveCount(0);
  await form.locator('#jointTxDescription').fill('Testwinkel voor een hele lange omschrijving');
  await form.locator('#jointTxAmount').fill('12.34');
  await form.locator('#jointTxNote').fill('Contant');
  await expect(summary).toContainText('12,34');
  await form.getByRole('button',{name:'Vaste last',exact:true}).click();
  await expect(form.locator('#jointTxFixed')).toBeVisible();
  await form.getByRole('button',{name:'Overboeking',exact:true}).click();
  await expect(form.locator('#jointTxGoal')).toBeVisible();
  await form.getByRole('button',{name:'Meer',exact:true}).click();
  await expect(form.locator('#jointTxRefundMonth')).toBeVisible();
  await form.getByRole('button',{name:'Uitgave',exact:true}).click();
  await form.locator('#jointTxCategory').selectOption({label:'Boodschappen'});
  await form.locator('#btnSaveJointTransaction').click();
  await expect(form).toBeHidden();
  const row=page.locator('[data-ledger-id]').filter({hasText:'Testwinkel'});
  await row.click();
  await expect(form.locator('#jointTxNote')).toHaveValue('Contant');
  await expect(form.locator('#jointTxAmount')).toHaveValue('12.34');
  await form.getByRole('button',{name:'Transactie verwijderen'}).click();
  await page.locator('.remove-confirm .danger-ghost').press('Enter',{delay:3200});
  await expect(row).toHaveCount(0);
});

test('mobiel spaardoel bewaart pas bij stap vier en Gekocht verlaagt alleen het doelbedrag',async({page})=>{
  await boot(page,{width:320});
  await page.locator('#bottomNav [data-tab=spaardoelen]').click();
  const add=page.locator('.savings-goals [data-add-goal]');
  const next=page.locator('[data-goal-next]');
  const save=page.locator('#goalEditSave');
  const snapshot=()=>page.evaluate(()=>JSON.stringify([state.spaardoelen,state.savingsGoalLedger,state.transactions,state.spaardoelGeschiedenis]));
  const before=await snapshot();
  await add.click();
  await page.locator('#goalEditName').fill('Reis');
  await next.click();
  await page.locator('[data-u2-add-child]').click();
  const product=page.locator('.goal-product');
  await product.locator('[data-u2-child-name]').fill('Hotel');
  await product.locator('[data-u2-child-target]').fill('500');
  await product.locator('.primary').click();
  await next.click();
  await next.click();
  expect(await snapshot()).toBe(before);
  page.once('dialog',d=>d.accept());
  await page.locator('[data-close-goal-editor]').click();
  await expect(page.locator('#incomeEditModal')).toBeHidden();
  expect(await snapshot()).toBe(before);
  await add.click();
  await page.locator('#goalEditName').fill('Reis');
  await next.click();
  await expect(page.getByLabel('Einddatum (optioneel)')).toHaveValue('');
  await expect(page.locator('[name=goalDateMode]')).toHaveCount(0);
  await page.locator('#goalEditDate').fill('2027-12-01');
  await page.locator('[data-u2-add-child]').click();
  await product.locator('[data-u2-child-name]').fill('Hotel');
  await product.locator('[data-u2-child-target]').fill('500');
  await product.getByLabel('Gekocht').check();
  await product.locator('.primary').click();
  await expect(page.locator('#goalEditTarget')).toHaveValue('0');
  await next.click();
  await page.locator('#goalEditMonthly').fill('40');
  await next.click();
  await page.getByLabel('Vorige stap',{exact:true}).click();
  await expect(page.locator('#goalEditMonthly')).toHaveValue('40');
  await next.click();
  await page.locator('#goalEditSaved').fill('155');
  await save.click();
  const row=page.locator('.savings-row').filter({hasText:'Reis'}).last();
  await row.locator('summary').click();
  await expect(row.locator('.savings-children')).toContainText('Gekocht');
  await expect(row.locator('.savings-children input')).toHaveCount(0);
  const proof=()=>page.evaluate(()=>{
    const goal=state.spaardoelen.gezamenlijk.find(item=>item.naam==='Reis');
    return [goal.algespaard,goal.doelbedrag,goal.doeldatum,goal.vasteInleg,goal.subdoelen.map(c=>[c.id,c.gespaard,c.voltooid]),state.savingsGoalLedger,state.transactions];
  });
  const first=await proof();
  expect(first.slice(0,4)).toEqual([155,0,'2027-12-01',40]);
  expect(first[4][0].slice(1)).toEqual([155,false]);
  await row.locator('.p3-favorite').click();
  await page.locator('.goal-child').getByLabel('Gekocht').uncheck();
  await expect(page.locator('#goalEditTarget')).toHaveValue('500');
  await page.getByRole('button',{name:'Einddatum wissen'}).click();
  await expect(page.locator('#goalEditDate')).toHaveValue('');
  await expect(page.getByRole('button',{name:'Einddatum wissen'})).toBeHidden();
  await expect(page.locator('#goalEditCalculation')).toContainText('Geen einddatum');
  const restored=[first[0],500,'',...first.slice(3)];
  await save.click();
  await expect(page.locator('#incomeEditModal')).toBeHidden();
  expect(await proof()).toEqual(restored);
  await page.reload();
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await page.evaluate(()=>window.__finizeLoadFinancialBook());
  expect(await proof()).toEqual(restored);
  expect(await page.evaluate(()=>state.spaardoelen.gezamenlijk.find(item=>item.naam==='Reis').subdoelen[0].gekocht)).toBe(false);
});

test('Alleen niet-gekochte subdoelen bepalen doelbedrag, maandinleg en ratoverdeling',async({page})=>{
  const book=seed();
  Object.assign(book.spaardoelen.gezamenlijk[1],{doelbedrag:2600,ratoVerdeling:true,vastBedrag:false,vasteInleg:0,rendement:0,
    subdoelen:[{id:'one',naam:'Vliegtickets',doelbedrag:600,gespaard:600},{id:'two',naam:'Hotel',doelbedrag:2000,gespaard:1200}]});
  await boot(page,{book});
  await page.locator('#bottomNav [data-tab=spaardoelen]').click();
  const open=page.locator('.savings-goals .p3-favorite[data-goal-id=trip]');
  const check=page.locator('.goal-child').first().getByLabel('Gekocht');
  const target=page.locator('#goalEditTarget');
  const calculate=()=>page.evaluate(()=>{
    const group=structuredClone(state.spaardoelen.gezamenlijk);
    const item=FinizeUpdate2.calculateGroup(group,500,new Date())[1];
    return {target:item.doel.doelbedrag,saved:item.doel.algespaard,remaining:item.nogTeGaan,monthly:item.benodigdPerMaand,extra:item.berekendeExtraInleg};
  });
  const original=await calculate();
  expect(original).toMatchObject({target:2600,saved:1800,remaining:800});
  await open.click();
  const oldCalculation=await page.locator('#goalEditCalculation').innerText();
  await check.check();
  await expect(target).toHaveValue('2000');
  await expect(page.locator('#goalEditSaved')).toHaveValue('1800');
  expect(await page.locator('#goalEditCalculation').innerText()).not.toBe(oldCalculation);
  await page.locator('#goalEditSave').click();
  await expect(open).toContainText('2.000,00');
  const adjusted=await calculate();
  expect(adjusted).toMatchObject({target:2000,saved:1800,remaining:200});
  expect(adjusted.monthly).toBeLessThan(original.monthly);
  expect(adjusted.extra).toBeLessThan(original.extra);
  await page.reload();
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await expect(open).toContainText('2.000,00');
  await open.click();
  await expect(check).toBeChecked();
  await check.uncheck();
  await expect(target).toHaveValue('2600');
  await page.locator('#goalEditSave').click();
  await expect(open).toContainText('2.600,00');
  expect(await calculate()).toEqual(original);
});

test('Handmatig spaardoel houdt ruimte vrij en groeit als subdoelen de grens passeren',async({page})=>{
  await boot(page,{width:320});
  await page.locator('#bottomNav [data-tab=spaardoelen]').click();
  await page.locator('.savings-goals [data-add-goal]').click();
  await page.locator('#goalEditName').fill('Inrichting');
  const next=page.locator('[data-goal-next]');
  await next.click();
  const target=page.locator('#goalEditTarget');
  const free=page.locator('[data-goal-free]');
  const add=async(name,value)=>{
    await page.locator('[data-u2-add-child]').click();
    await page.locator('[data-u2-child-name]').fill(name);
    await page.locator('[data-u2-child-target]').fill(String(value));
    await page.locator('.goal-product .primary').click();
  };
  await target.fill('10000');
  await add('Bank',1200);
  await expect(target).toBeEditable();
  await expect(target).toHaveValue('10000');
  await expect(free).toContainText('8.800,00');
  await add('Tafel',800);
  await expect(free).toContainText('8.000,00');
  await expect(target).toHaveValue('10000');
  await next.click();
  await next.click();
  await expect(page.locator('.goal-form dl')).toContainText('10.000,00');
  await page.locator('#goalEditSaved').fill('2500');
  await page.locator('#goalEditSave').click();
  const row=page.locator('.savings-goals .p3-favorite').filter({hasText:'Inrichting'});
  await expect(row).toContainText('10.000,00');
  await page.reload();
  await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await row.click();
  await expect(free).toContainText('8.000,00');
  const bought=page.locator('.goal-child').first().getByLabel('Gekocht');
  await bought.check();
  await expect(target).toHaveValue('8800');
  await expect(free).toContainText('8.000,00');
  await expect(page.locator('#goalEditSaved')).toHaveValue('2500');
  await bought.uncheck();
  await expect(target).toHaveValue('10000');
  await add('Keuken',8500);
  await expect(target).toHaveValue('10500');
  await page.locator('#goalEditSave').click();
  await expect(row).toContainText('10.500,00');
  await row.click();
  await expect(target).toHaveValue('10500');
  await page.locator('[data-edit-child]').last().click();
  await page.locator('[data-u2-child-target]').fill('2000');
  await page.locator('.goal-product .primary').click();
  await expect(target).toHaveValue('10000');
  await expect(free).toContainText('6.000,00');
  await target.fill('');
  await target.blur();
  await expect(target).toHaveValue('4000');
  await expect(free).toContainText('Automatisch');
  await page.locator('#goalEditSave').click();
  await expect(row).toContainText('4.000,00');
  await row.click();
  await expect(free).toContainText('Automatisch');
  await expect(page.locator('#goalEditSaved')).toHaveValue('2500');
});

test('gedeeltelijk ontvangen zakgeld blijft bij de geplande bron zonder dubbeltelling',async({page})=>{
  const book=seed();
  book.monthlyIncomeOverrides['2026-10']={dion:3500,dara:3000};
  book.accountProfiles.push({...book.accountProfiles[0],id:'personal',accountOwner:'dion',identifier:'NL01PERSONAL'});
  await boot(page,{book});
  await page.locator('#tab-dashboard [data-p3-context=persoonlijk]').click();
  const income=page.locator('[data-p3-action=income]');
  await income.click();
  const sheet=page.locator('#incomeEditModal');
  const allowance=sheet.locator('.personal-income-sources > div').filter({hasText:'Zakgeld'}).locator('strong');
  const planned=await allowance.innerText();
  expect(Number(planned.replace(/[^0-9,-]/g,'').replace(',','.'))).toBeGreaterThan(25);
  const total=await sheet.locator('.metric-value').innerText();
  await sheet.getByRole('button',{name:'Sluiten'}).click();
  const receipt=manual('part','2026-10-10','maandelijkse-bijdrage',25,{
    accountProfileId:'personal',accountOwner:'dion',accountContext:'dion',
    financialFor:'dion',budgetOwner:'dion',accountDelta:25
  });
  expect(await page.evaluate(row=>commitChange(target=>target.transactions.push(row)),receipt)).toBe(true);
  await income.click();
  await expect(sheet.locator('.metric-value')).toHaveText(total);
  await expect(allowance).toHaveText(planned);
  await expect(sheet.getByText('Interne bijschrijvingen')).toHaveCount(0);
});

for(const width of [360,390,430]) test('maandinleg en één scroll bij twintig doelen '+width,async({page})=>{
  const book=seed();
  const base=book.spaardoelen.gezamenlijk[0];
  book.spaardoelen.gezamenlijk=[
    {...base,doeldatum:'2027-09-01',doelbedrag:1200,algespaard:0,vasteInleg:40},
    {...base,id:'fixed',doeldatum:'',doelbedrag:2050,vasteInleg:75},
    {...base,id:'done',doelbedrag:2000},
    ...Array.from({length:17},(_,i)=>({...base,id:'free'+i,doeldatum:'',vasteInleg:0}))
  ];
  await boot(page,{book,width});
  const minimum=page.locator('.p3-chart-minimum');
  const details=page.locator('[data-p3-details]');
  await expect(minimum).toBeHidden();
  await details.click();
  await expect(minimum).toBeVisible();
  await expect(minimum.locator('small')).toContainText('Buffer');
  await details.click();
  await expect(minimum).toBeHidden();
  await page.locator('#bottomNav [data-tab=spaardoelen]').click();
  const list=page.locator('.savings-goals .p3-goal-list');
  await expect(list.locator('.savings-row')).toHaveCount(20);
  expect(await list.evaluate(el=>el.scrollHeight<=el.clientHeight+1)).toBe(true);
  const total=page.locator('.savings-required');
  await expect(total).toHaveText('Totaal inleg nodig voor doelen: € 150,00 / maand');
  await total.scrollIntoViewIfNeeded();
  await expect(total).toBeInViewport({ratio:1});
  expect((await total.boundingBox()).y+(await total.boundingBox()).height).toBeLessThanOrEqual((await page.locator('#bottomNav').boundingBox()).y);
});

for(const [balance,expected] of [[190000,'400,00'],[229999,'0,01'],[230000,'0,00'],[230001,'0,01']]){
 test('Decemberrecap vergelijkt het saldo met de benodigde € 2.300 bij '+balance+' cent',async({page},info)=>{
  const book={...visual,...fixture({asOf:'2026-12-31',balance,first:2100})};
  await page.emulateMedia({reducedMotion:'reduce'});
  await boot(page,{book,width:balance===190000?390:320,time:'2026-12-31T12:00:00Z'});
  await recapLink(page).click();
  const stage=dialog(page).locator('.recap-stage');
  for(let i=0;i<4;i++){
   await expect(stage.locator('[data-scene="'+i+'"]')).toBeVisible();
   await page.waitForTimeout(200);
   await stage.press('Enter');
  }
  const scene=stage.locator('[data-scene="4"]');
  await expect(scene).toContainText('Nodig voor januari');
  await expect(scene).toContainText('2.300,00');
  const short=balance<230000;
  const result=scene.locator(short?'.recap-shortage':'.recap-dark');
  await expect(result.locator('.recap-amount')).toHaveText('€ '+expected);
  await expect(scene.locator('.recap-shortage')).toHaveCount(short?1:0);
  if(short){
   await expect(scene.locator('h2').first()).toHaveText('Tekort voor januari');
   await expect(scene).not.toContainText('Daadwerkelijk beschikbaar om te sparen');
   await expect(scene).not.toContainText('Totaal mogelijk deze maand');
   await expect(scene).toContainText('Deze maand netto gespaard');
   expect(await stage.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
   if(balance===190000)await dialog(page).screenshot({path:info.outputPath('tekort.png')});
  }
 });
}

for(const width of [320,390,1440]){
  test('F16 per spaardoel toont echte inleg en opnames op '+width+'px',async({page},info)=>{
    const book=seed();
    book.spaardoelen.gezamenlijk[0].naam='Huis & tuin';
    book.transactions.push(
      manual('garden-out','2026-10-04','van-spaarrekening',4500,{savingsGoalId:'buffer'}),
      manual('garden-in','2026-10-07','sparen',500,{savingsGoalId:'buffer'}),
      manual('trip-in','2026-10-10','naar-spaarrekening',1000,{savingsGoalId:'trip'}),
      manual('unlinked-out','2026-10-14','van-spaarrekening',50),
      manual('unlinked-in','2026-10-16','sparen',50)
    );
    await page.emulateMedia({reducedMotion:'reduce'});
    await boot(page,{book,width,height:width===320?568:844});
    const before=await page.evaluate(()=>JSON.stringify(state));
    await recapLink(page).click();
    const stage=dialog(page).locator('.recap-stage');
    for(let i=0;i<4;i++){
      await expect(stage.locator('[data-scene="'+i+'"]')).toBeVisible();
      await page.waitForTimeout(200);
      await stage.press('Enter');
    }
    const scene=stage.locator('[data-scene="4"]');
    const section=scene.locator('.recap-movements');
    await expect(section.getByRole('heading',{name:'Per spaardoel'})).toBeVisible();
    const rows=section.locator('.recap-movement');
    await expect(rows).toHaveCount(3);
    const garden=rows.filter({hasText:'Huis & tuin'});
    await expect(garden.locator('strong')).toHaveText('− € 4.000,00');
    await expect(garden.locator('.recap-note')).toHaveText('€ 500,00 ingelegd · € 4.500,00 opgenomen');
    await expect(rows.filter({hasText:'Vakantie'}).locator('strong')).toHaveText('+ € 1.000,00');
    await expect(rows.last()).toContainText('Niet gekoppeld');
    await expect(rows.last().locator('strong')).toHaveText('€ 0,00');
    await expect(scene.locator('.recap-card').filter({hasText:'Deze maand netto gespaard'})).toContainText('3.000,00');
    await section.scrollIntoViewIfNeeded();
    expect(await stage.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
    await dialog(page).screenshot({path:info.outputPath('sparen-'+width+'.png')});
    await dialog(page).getByRole('button',{name:'Sluiten'}).click();
    expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);
  });
}

for(const width of [390,1280])test('afgesloten maand toont geboekte inleg zonder doelinstellingen '+width,async({page})=>{
  const book=seed();
  book.transactions.push(manual('deposit','2026-10-28','sparen',75));
  book.spaardoelen.gezamenlijk=[];
  await page.emulateMedia({reducedMotion:'reduce'});
  await boot(page,{book,width,time:'2026-11-01T10:00:00Z'});
  await expect(page.locator('.p3-savings-copy h2')).toHaveText('Historische spaarruimte');
  await expect(page.locator('.p3-savings-amount')).toHaveText('—');
  await expect(page.locator('[data-p3-outlook-content]')).not.toContainText('maandultimo is al verstreken');
  await recapLink(page).click();
  const panel=dialog(page);
  await expect(panel.locator('[data-scene="0"]')).toBeVisible();
  await panel.getByRole('button',{name:'Overslaan'}).click();
  await expect(panel.locator('[data-scene="5"] .recap-amount')).toHaveText('€ 75,00');
  await expect(panel.locator('[data-scene="5"]')).toContainText('Niet gekoppeld');
});

for(const width of [390,1280])test('gereconstrueerde decemberafsluiting op dashboard en in recap '+width,async({page})=>{
  const {normalizeProviderBalances}=require('../../src/import/enable-banking-adapter.mjs');
  const book={...visual,...fixture({asOf:'2026-12-31',first:1960})};
  book.balanceCheckpoints=[];
  book.bankBalanceObservations=normalizeProviderBalances({
    householdId:'legacy',accountProfileId:'joint',account:{identificationHash:'december'},
    fetchedAt:'2026-12-31T23:01:07Z',scheduledSlot:'2027-01-01T0001',
    balances:[{balance_type:'XPCD',balance_amount:{amount:'2534.33',currency:'EUR'}}]
  },{householdId:'legacy',accountProfiles:book.accountProfiles});
  await page.emulateMedia({reducedMotion:'reduce'});
  await boot(page,{book,width,time:'2027-01-01T18:00:00Z'});
  await expect(page.locator('.p3-savings-amount')).toHaveText('€ 374,33');
  await expect(page.locator('.p3-savings-date')).toContainText('Indicatie');
  await expect(page.locator('[data-p3-action="balance"]')).toContainText('Planningssaldo');
  const before=await page.evaluate(()=>JSON.stringify(state));
  await recapLink(page).click();
  const stage=dialog(page).locator('.recap-stage');
  for(let i=0;i<4;i++){
    await expect(stage.locator('[data-scene="'+i+'"]')).toBeVisible();
    await page.waitForTimeout(200);
    await stage.press('Enter');
  }
  await expect(stage).toContainText('Historische spaarruimte · indicatie');
  await expect(stage).toContainText('Nodig voor januari · indicatie');
  await expect(stage).toContainText('2.160,00');
  await expect(stage).toContainText('374,33');
  expect(await stage.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);
});

for(const width of [320,390,430,768,1280])test('F21 restinleg december per doel blijft binnen de spaarruimte '+width,async({page})=>{
  const {normalizeProviderBalances}=require('../../src/import/enable-banking-adapter.mjs');
  const book={...visual,...fixture({asOf:'2026-12-31',first:2112.41})};
  book.balanceCheckpoints=[];
  book.transactions=[manual('fixed-paid','2026-12-12','sparen',75,{savingsGoalId:'buffer'}),
    manual('withdrawal','2026-12-14','van-spaarrekening',40,{savingsGoalId:'buffer'}),
    manual('new-month','2027-01-02','sparen',50,{savingsGoalId:'buffer'})];
  book.spaardoelen={gezamenlijk:[
    {...goals[0],vasteInleg:125,ratoVerdeling:false},
    {...goals[1],vasteInleg:0,doeldatum:'',ratoVerdeling:true},
    {...goals[2],algespaard:3000}
  ],dion:[],dara:[]};
  if(width===430){
    book.spaardoelen.gezamenlijk[0].vasteInleg=325;
    book.spaardoelen.gezamenlijk[1].vasteInleg=250;
  }
  if(width===768){
    book.spaardoelen.gezamenlijk[0].vasteInleg=0;
    book.spaardoelen.gezamenlijk[0].ratoVerdeling=true;
    book.spaardoelen.gezamenlijk[0].doelbedrag=1325;
    book.spaardoelen.gezamenlijk[0].algespaard=200;
    book.spaardoelen.gezamenlijk[0].doeldatum='2027-11-01';
  }
  book.bankBalanceObservations=normalizeProviderBalances({
    householdId:'legacy',accountProfileId:'joint',account:{identificationHash:'december'},
    fetchedAt:'2026-12-31T23:01:07Z',scheduledSlot:'2027-01-01T0001',
    balances:[{balance_type:'XPCD',balance_amount:{amount:'2534.33',currency:'EUR'}}]
  },{householdId:'legacy',accountProfiles:book.accountProfiles});
  await page.emulateMedia({reducedMotion:'reduce'});
  await boot(page,{book,width,time:'2027-01-02T10:00:00Z'});
  await expect(page.locator('.p3-savings-amount')).toHaveText('€ 221,92');
  const before=await page.evaluate(()=>JSON.stringify(state));
  await recapLink(page).click();
  const panel=dialog(page);
  await panel.getByRole('button',{name:'Naar verdeling'}).click();
  const scene=panel.locator('[data-scene="6"]');
  await expect(scene.locator('.recap-amount')).toHaveText('€ 221,92');
  await expect(scene).toContainText('Indicatie');
  const amounts=name=>scene.locator('article').filter({hasText:name}).locator('.recap-line strong');
  const [buffer,trip]=width===430?['110,96','110,96']:width===768?['25,00','196,92']:['50,00','171,92'];
  await expect(amounts('Buffer')).toHaveText(['€ 75,00','€ '+buffer]);
  await expect(amounts('Vakantie')).toHaveText(['€ 0,00','€ '+trip]);
  if(width===430)await expect(scene).toContainText('naar rato');
  await expect(amounts('Overig')).toHaveText(['€ 0,00','€ 0,00']);
  expect(await scene.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);
});
