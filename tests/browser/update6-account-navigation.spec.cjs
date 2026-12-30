const {test,expect} = require('@playwright/test');

async function installAccount(page,{otherShared=false,hiddenKpis=[],role='dion'}={}){
  await page.addInitScript(({otherShared,hiddenKpis,role})=>{
    const otherRole=role==='dion'?'dara':'dion';
    const displayName=role==='dion'?'Dion':'Dara';
    const otherName=otherRole==='dion'?'Dion':'Dara';
    const profile={uid:`uid-${role}`,role,householdId:'dion-dara',displayName,sharePersonalTab:false,hiddenKpis:[]};
    const members=[profile,{uid:`uid-${otherRole}`,role:otherRole,householdId:'dion-dara',displayName:otherName,sharePersonalTab:otherShared,hiddenKpis}];
    window.__FINIZE_AUTH_ENABLED__=true;
    window.__FINIZE_AUTH_TEST_DRIVER__={
      initialize(callback){setTimeout(()=>callback({uid:`uid-${role}`,email:`${role}@example.test`,emailVerified:true}),0);},
      loadAssignment:async()=>({householdId:'dion-dara',role,displayName}),
      getProfile:()=>profile,
      getHouseholdMembers:()=>members,
      updateSharingPreferences:async preferences=>Object.assign(profile,preferences),
      setPersistence:async()=>{},signInEmail:async()=>{},registerEmail:async()=>{},signInGoogle:async()=>{},
      sendPasswordReset:async()=>{},sendVerification:async()=>{},reloadUser:async user=>user,signOut:async()=>{}
    };
  },{otherShared,hiddenKpis,role});
  await page.route('https://www.gstatic.com/firebasejs/**',route=>route.abort());
  await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await expect(page.locator('#authRoot')).toBeHidden();
  await expect(page.locator('#tab-dashboard')).toHaveClass(/active/);
}

test('accountnavigatie toont eigen tab en Instellingen',async({page})=>{
  await installAccount(page);
  const sidebar=page.locator('.v4-sidebar .tab-btn:visible');
  await expect(sidebar).toHaveCount(5);
  await expect(page.locator('.v4-sidebar .tab-btn[data-tab="dion"]')).toContainText('Dion (jij)');
  await expect(page.locator('.v4-sidebar .tab-btn[data-tab="dara"]')).toBeHidden();
  await page.locator('.v4-sidebar .tab-btn[data-tab="settings"]').click();
  await expect(page.getByRole('heading',{name:'Instellingen'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Account'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Huishouden'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Delen'})).toBeVisible();
  await expect(page.getByText('dion@example.test')).toBeVisible();
});

test('mobiel houdt vier knoppen in de afgesproken volgorde',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await installAccount(page);
  const labels=await page.locator('.v4-bottom-nav .bottom-nav-btn:visible > span:last-child').allTextContents();
  expect(labels).toEqual(['Dashboard','Transacties','Spaardoelen','Profiel']);
});

for(const role of ['dion','dara']){
  test(`Persoonlijk opent direct de ingelogde rekening van ${role} op mobiel`,async({page})=>{
    await page.setViewportSize({width:390,height:844});
    await page.addInitScript(person=>localStorage.setItem('finize-dashboard-context',JSON.stringify({person})),role==='dion'?'dara':'dion');
    await installAccount(page,{role});
    await page.locator('#tab-dashboard [data-p3-context=persoonlijk]').click();
    await expect(page.locator('.wrap.active [data-p3-person]')).toHaveCount(0);
    await page.locator('#bottomNav [data-tab=transactions]').click();
    const ledger=page.locator('#tab-'+role+'.active');
    await expect(ledger.locator('.ledger-list')).toBeVisible();
    await expect(ledger.locator('[data-p3-person]')).toHaveCount(0);
    await ledger.locator('[data-p3-context=gezamenlijk]').click();
    await page.locator('#tab-gezamenlijk [data-p3-context=persoonlijk]').click();
    await expect(ledger.locator('.ledger-list')).toBeVisible();
  });

  test(`spaardoelen zijn voor ${role} visueel afgeschermd en dashboard toont alleen favorieten`,async({page})=>{
    await page.setViewportSize({width:390,height:844});
    await installAccount(page,{role});
    await page.evaluate(()=>{
      const goal=(id,naam,favoriet)=>({id,naam,favoriet,doelbedrag:1000,algespaard:100,doeldatum:'2027-12-31',vasteInleg:0,rendement:.01,rendementPeriode:'jaarlijks',subdoelen:[]});
      window.state.spaardoelen.gezamenlijk=[goal('goal-joint-favorite','Gezamenlijk favoriet',true)];
      window.state.spaardoelen.dion=[goal('goal-dion-favorite','Dion favoriet',true),goal('goal-dion-regular','Dion niet favoriet',false)];
      window.state.spaardoelen.dara=[goal('goal-dara-favorite','Dara favoriet',true),goal('goal-dara-regular','Dara niet favoriet',false)];
      window.renderActiveTab();
    });
    const dashboardPreview=page.locator('#tab-dashboard .p3-goals');
    await expect(dashboardPreview).toContainText('Gezamenlijk favoriet');
    await expect(dashboardPreview).not.toContainText('niet favoriet');

    await page.locator('.v4-bottom-nav [data-tab="spaardoelen"]').click();
    const expectedOwner=role==='dion'?'Dion':'Dara';
    const hiddenOwner=role==='dion'?'Dara':'Dion';
    const goals=page.locator('#tab-spaardoelen');
    await expect(goals.locator('.savings-goals h2')).toHaveText('Mijn spaardoelen');
    await expect(goals.locator('.savings-goals')).toHaveAttribute('data-goal-owner','gezamenlijk');
    await expect(goals).not.toContainText(hiddenOwner+' favoriet');
    await goals.locator('[data-p3-context="persoonlijk"]').click();
    await expect(goals.locator('.savings-goals')).toHaveAttribute('data-goal-owner',role);
    await expect(goals.locator('.savings-goals')).toContainText(expectedOwner+' favoriet');
    await expect(goals.locator('[data-p3-person]')).toHaveCount(0);
    await expect(page.locator('#tab-spaardoelen')).not.toContainText(`${hiddenOwner} favoriet`);
    expect(await page.evaluate(owner=>window.state.spaardoelen[owner].length,role==='dion'?'dara':'dion')).toBe(2);

    await page.setViewportSize({width:1280,height:900});
    await page.evaluate(()=>window.renderActiveTab());
    await expect(page.locator('#tab-spaardoelen [data-u5-goal-filter]')).toHaveText(['Alle','Gezamenlijk',expectedOwner]);
    await expect(page.locator('#tab-spaardoelen')).not.toContainText(`${hiddenOwner} favoriet`);
  });
}

test('dashboard en gezamenlijk blijven voor ieder account bewerkbaar op desktop',async({page})=>{
  await installAccount(page);
  await expect(page.locator('[data-p3-action="allowance"]')).toBeEnabled();
  await expect(page.locator('[data-p3-action="goals"]')).toBeEnabled();

  await page.locator('.v4-sidebar .tab-btn[data-tab="gezamenlijk"]').click();
  await expect(page.locator('#tab-gezamenlijk .u6-readonly-banner')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Gezamenlijke maandbudgetten wijzigen'})).toBeEnabled();
  await expect(page.locator('#tab-gezamenlijk .u5-joint-goals-preview [data-saving-edit]')).toBeEnabled();

  await page.locator('.v4-sidebar .tab-btn[data-tab="dion"]').click();
  await expect(page.locator('#tab-dion .u6-readonly-banner')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Maandbudgetten van Dion wijzigen'})).toBeEnabled();
});

test('persoonlijke inkomenskaart toont op mobiel en desktop dezelfde totale bronnen',async({page})=>{
  await installAccount(page);
  await page.evaluate(()=>commitChange(()=>{
    const month=window.state.meta.selectedMonth;
    window.state.transactions.push(
      {id:'income-refund-test',date:month+'-10',owner:'dion',kind:'terugbetaling',reviewStatus:'bevestigd',transactionType:'terugbetaling',amount:25,description:'Terugbetaling'},
      {id:'income-other-test',date:month+'-11',accountContext:'dion',owner:'dion',kind:'inkomen',reviewStatus:'bevestigd',transactionType:'vergoeding',amount:50,description:'Vergoeding'}
    );
  },{throwOnError:true}));
  await page.locator('.v4-sidebar .tab-btn[data-tab="dion"]').click();
  const desktopCard=page.locator('#tab-dion .overview-kpi-row [data-personal-kpi="income"]');
  await expect(desktopCard).toContainText('Totaal inkomen');
  await expect(desktopCard).toContainText('Zakgeld');
  await expect(desktopCard).not.toContainText('Terugbetalingen');
  await expect(desktopCard).toContainText('Vergoedingen');
  const desktopTotal=await desktopCard.locator('.metric-value').innerText();

  await page.setViewportSize({width:390,height:844});
  await page.locator('#bottomNav [data-tab=dashboard]').click();
  const mobileCard=page.locator('#tab-dashboard [data-p3-action=income]');
  await expect(mobileCard).toBeVisible();
  await expect(mobileCard.locator('strong')).toHaveText(desktopTotal);
  await mobileCard.click();
  await expect(page.locator('#incomeEditModal')).toContainText('Zakgeld');
  await expect(page.locator('#incomeEditModal')).toContainText('Vergoedingen');
});

test('gedeelde andere tab opent alleen-lezen en verbergt gekozen KPI',async({page})=>{
  await installAccount(page,{otherShared:true,hiddenKpis:['income']});
  await page.locator('.v4-sidebar .tab-btn[data-tab="settings"]').click();
  await page.getByRole('button',{name:'Open gedeeld overzicht van Dara'}).click();
  await expect(page.locator('#tab-dara .u6-readonly-banner')).toBeVisible();
  await expect(page.locator('#tab-dara [data-personal-kpi="income"]')).toHaveCount(0);
  await expect(page.locator('#tab-dara [data-personal-kpi]')).toHaveCount(3);
  await expect(page.locator('#tab-dara input:not([type="hidden"])')).toHaveCount(0);
  await expect(page.locator('#tab-dara button').first()).toBeDisabled();
});

test('mobiele gedeelde tab bewaart verborgen KPI’s en alleen-lezenbediening',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await installAccount(page,{otherShared:true,hiddenKpis:['income','saving']});
  await page.locator('.v4-bottom-nav [data-tab="settings"]').click();
  await page.getByRole('button',{name:'Huishouden',exact:true}).click();
  await page.getByRole('button',{name:'Open gedeeld overzicht van Dara'}).click();
  const root=page.locator('#tab-dara');
  await expect(root.locator('.ledger-list')).toBeVisible();
  await expect(root.locator('.u6-readonly-banner')).toBeVisible();
  await expect(root.locator('[data-personal-kpi="income"],[data-personal-kpi="saving"],[data-p3-action=income],.p3-savings-amount,.mt-income,.mt-remaining')).toHaveCount(0);
  await expect(root.locator('[data-ledger-add]')).toBeDisabled();
  await expect(root.locator('[data-ledger-import]')).toBeDisabled();
  // De maandknop navigeert alleen. Alle acties op de gedeelde rekening blijven geblokkeerd.
  await expect(root.locator('button:visible:enabled')).toHaveCount(1);
  await expect(root.locator('button:visible:enabled')).toHaveAttribute('id','monthPickerButton');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
