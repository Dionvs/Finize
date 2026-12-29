const {openAccount,dashboardAction}=require('./helpers/v118-ux-fixture.cjs');
const {test,expect} = require('@playwright/test');

async function installAccount(page,role){
  await page.addInitScript(role=>{
    const otherRole=role==='dion'?'dara':'dion';
    const displayName=role==='dion'?'Dion':'Dara';
    const otherName=otherRole==='dion'?'Dion':'Dara';
    const profile={uid:`uid-${role}`,role,householdId:'dion-dara',displayName,sharePersonalTab:false,hiddenKpis:[]};
    window.__FINIZE_AUTH_ENABLED__=true;
    window.__FINIZE_AUTH_TEST_DRIVER__={
      initialize(callback){setTimeout(()=>callback({uid:`uid-${role}`,email:`${role}@example.test`,emailVerified:true}),0);},
      loadAssignment:async()=>({householdId:'dion-dara',role,displayName}),
      getProfile:()=>profile,
      getHouseholdMembers:()=>[profile,{uid:`uid-${otherRole}`,role:otherRole,householdId:'dion-dara',displayName:otherName,sharePersonalTab:false,hiddenKpis:[]}],
      updateSharingPreferences:async preferences=>Object.assign(profile,preferences),
      setPersistence:async()=>{},signInEmail:async()=>{},registerEmail:async()=>{},signInGoogle:async()=>{},
      sendPasswordReset:async()=>{},sendVerification:async()=>{},reloadUser:async user=>user,signOut:async()=>{}
    };
  },role);
  await page.route('https://www.gstatic.com/firebasejs/**',route=>route.abort());
  await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  await expect(page.locator('#authRoot')).toBeHidden();
}

async function openGoals(page,width){
  await page.setViewportSize({width,height:900});
  await page.evaluate(()=>window.renderActiveTab());
  const selector=width<768?'.v4-bottom-nav [data-tab="spaardoelen"]':'.v4-sidebar [data-tab="spaardoelen"]';
  await page.locator(selector).click();
}

for(const role of ['dion','dara']){
  test(`spaardoel toevoegen blijft op ieder formaat bij ${role}`,async({page})=>{
    await installAccount(page,role);
    const other=role==='dion'?'dara':'dion';
    for(const width of [390,768,1024,1280]){
      await openGoals(page,width);
      if(width<768){
        await page.locator('#tab-spaardoelen [data-p3-context=persoonlijk]').click();
        await page.locator(`.savings-goals[data-goal-owner="${role}"] [data-add-goal="${role}"]`).click();
      }else{
        await page.locator(`[data-u5-goal-filter="${role}"]`).click();
        await page.locator(`.u5-goal-list [data-add-goal="${role}"]`).click();
      }
      await expect(page.locator('#incomeEditModal')).toHaveClass(/open/);
      await expect(page.locator('#u2GoalOwner')).toHaveValue(role);
      await expect(page.locator('#u2GoalOwner option')).toHaveText(['Gezamenlijk',role==='dion'?'Dion':'Dara']);
      if(width<768){
        const before=await page.evaluate(owner=>state.spaardoelen[owner].length,role);
        await page.locator('#goalEditName').fill('Reistest '+width);
        await page.locator('[data-goal-next]').click();
        await page.locator('#goalEditTarget').fill('300');
        await page.locator('[data-goal-next]').click();
        await page.locator('[data-goal-next]').click();
        await page.locator('#goalEditSave').click();
        await expect.poll(()=>page.evaluate(owner=>state.spaardoelen[owner].length,role)).toBe(before+1);
      }
      const created=await page.evaluate(({role,other})=>{
        const goal=state.spaardoelen[role].at(-1);
        return {
          goal:structuredClone(goal),
          otherCount:state.spaardoelen[other].length
        };
      },{role,other});
      expect(created.goal).toMatchObject({eigenaar:role,ratoVerdeling:true,vastBedrag:false,subdoelen:[]});
      expect(created.goal.id).toBeTruthy();
      if(width>=768)await page.locator('[data-close-goal-editor]').click();
      await expect(page.locator('#goalEditName')).toBeHidden();
      await page.evaluate(({role,id})=>{
        state.spaardoelen[role]=state.spaardoelen[role].filter(goal=>goal.id!==id);
        renderActiveTab();
      },{role,id:created.goal.id});
    }
  });
}

test('spaargeschiedenis blijft bereikbaar en handmatig verwerken staat alleen op tablet en desktop',async({page})=>{
  await installAccount(page,'dion');
  for(const width of [390,768,1024,1280]){
    await openGoals(page,width);
    if(width<768)await expect(page.locator('[data-u2-process-owner]')).toHaveCount(0);
    else await expect(page.locator('[data-u2-process-owner="gezamenlijk"]')).toBeVisible();
    await expect(page.getByText('Spaargeschiedenis',{exact:true})).toBeVisible();
  }
});

test('spaardoelen blijven op alle afgesproken breedtes binnen beeld',async({page})=>{
  await installAccount(page,'dion');
  for(const width of [360,390,768,1024,1280]){
    await openGoals(page,width);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    if(width>=768){
      const bounds=await page.locator('.u5-goal-processing').evaluate(element=>{const rect=element.getBoundingClientRect();return {left:rect.left,right:rect.right,viewport:document.documentElement.clientWidth};});
      expect(bounds.left).toBeGreaterThanOrEqual(0);
      expect(bounds.right).toBeLessThanOrEqual(bounds.viewport+1);
    }
  }
});

test('de gedeelde doelbewerker bewaart eigenaar, verdeling en subdoelen over viewports',async({page})=>{
  await installAccount(page,'dion');
  await page.evaluate(()=>{
    state.spaardoelen.gezamenlijk=[{id:'parity-goal',naam:'Oud doel',doelbedrag:500,algespaard:25,doeldatum:'2028-12-31',vasteInleg:10,vastBedrag:false,rendement:.0125,rendementPeriode:'jaarlijks',favoriet:false,eigenaar:'gezamenlijk',ratoVerdeling:true,subdoelen:[]}];
    renderActiveTab();
  });
  await openGoals(page,390);
  await page.locator('.savings-goals .p3-favorite[data-goal-id="parity-goal"]').first().click();
  await page.locator('#goalEditName').fill('Nieuwe laptop');
  await page.locator('#goalEditMonthly').fill('35');
  await page.locator('.goal-form details summary').click();
  await page.locator('#goalEditReturn').fill('2.5');
  await page.locator('#goalEditFavorite').check();
  await page.locator('#u2GoalOwner').selectOption('dion');
  await page.locator('#u2GoalRatio').uncheck();
  await page.locator('[data-u2-add-child]').click();
  await page.locator('[data-u2-child-name]').fill('Laptop en accessoires');
  await page.locator('[data-u2-child-target]').fill('1200');
  await page.locator('[data-u2-child-link]').fill('https://example.test/laptop');
  await page.locator('.goal-product .primary').click();
  const revisionBefore=await page.evaluate(()=>state.meta.revision);
  await page.locator('#goalEditSave').click();
  await expect(page.locator('#incomeEditModal')).not.toHaveClass(/open/);
  const saved=await page.evaluate(()=>state.spaardoelen.dion.find(goal=>goal.id==='parity-goal'));
  expect(saved).toMatchObject({naam:'Nieuwe laptop',doelbedrag:1200,vasteInleg:35,rendement:.025,favoriet:true,eigenaar:'dion',ratoVerdeling:false,vastBedrag:true});
  expect(saved.subdoelen).toHaveLength(1);
  expect(saved.subdoelen[0]).toMatchObject({naam:'Laptop en accessoires',doelbedrag:1200,link:'https://example.test/laptop'});
  expect(await page.evaluate(()=>state.spaardoelen.gezamenlijk.some(goal=>goal.id==='parity-goal'))).toBe(false);
  expect(await page.evaluate(()=>state.meta.revision)).toBe(revisionBefore+1);

  await openGoals(page,1280);
  await page.locator('[data-u5-goal-filter="dion"]').click();
  await expect(page.locator('.u5-goal-list-card').filter({hasText:'Nieuwe laptop'})).toBeVisible();
});

test('inkomen gebruikt op mobiel en desktop dezelfde historie zonder legacy-write',async({page})=>{
  await installAccount(page,'dion');
  await page.setViewportSize({width:390,height:900});
  await openAccount(page,'dion');
  const legacyBefore=await page.evaluate(()=>JSON.stringify(state.personen.dion.vasteTeruggaven));
  await (await dashboardAction(page,'dion','income')).click();
  await page.getByRole('button',{name:'Inkomen van Dion aanpassen'}).click();
  await page.locator('#incomeEditInput').fill('2345.67');
  await page.locator('#incomeRefundInput').fill('89.10');
  await page.locator('#btnSaveIncomeEdit').click();
  await expect(page.locator('#incomeEditModal')).not.toHaveClass(/open/);
  const mobileState=await page.evaluate(()=>({
    history:structuredClone(state.incomeDefaultsHistory.dion),
    legacy:JSON.stringify(state.personen.dion.vasteTeruggaven)
  }));
  expect(mobileState.legacy).toBe(legacyBefore);
  expect(mobileState.history.at(-1)).toMatchObject({salary:2345.67,refund:89.1});

  await page.setViewportSize({width:1280,height:900});
  await openAccount(page,'dion');
  await page.locator('#tab-dion details.manage-section').filter({hasText:'Inkomen en vaste teruggaven'}).locator('summary').click();
  await page.locator('#tab-dion [data-income-edit="dion"]').click();
  await expect(page.locator('#incomeEditInput')).toHaveValue('2345.67');
  await expect(page.locator('#incomeRefundInput')).toHaveValue('89.1');
  expect(await page.evaluate(()=>state.incomeDefaultsHistory.dion)).toEqual(mobileState.history);
  expect(await page.evaluate(()=>JSON.stringify(state.personen.dion.vasteTeruggaven))).toBe(legacyBefore);
});

test('mobiel Profiel opent de bestaande instellingen en bewaart deelvoorkeuren',async({page})=>{
  await page.setViewportSize({width:320,height:780});
  await installAccount(page,'dion');
  const profile=page.locator('#tab-settings');
  const open=name=>profile.getByRole('button',{name,exact:true}).click();
  const back=()=>page.getByRole('button',{name:'Terug naar Profiel',exact:true}).click();
  await page.locator('#bottomNav [data-tab=settings]').click();
  await expect(profile.getByRole('navigation',{name:'Profiel'}).locator('button')).toHaveText([
    'Account','Huishouden','Bankrekeningen','Deelinstellingen','Cloudverbinding','Synchronisatie','Data & back-up'
  ]);
  await expect(page.locator('#monthPickerButton')).toBeHidden();
  const sizes=await profile.locator('.profile-link > svg').evaluateAll(nodes=>nodes.map(node=>{
    const {width,height}=node.getBoundingClientRect();
    return [width,height,node.viewBox.baseVal.width,node.viewBox.baseVal.height];
  }));
  expect(sizes).toEqual(Array.from({length:7},()=>[[20,20,24,24],[16,16,24,24]]).flat());
  await open('Account');
  await expect(profile.locator('[data-profile-section=account]')).toContainText('dion@example.test');
  await back();
  await open('Huishouden');
  await expect(profile.locator('[data-house-panel]')).toBeVisible();
  const month=await page.evaluate(()=>getSelectedMonth());
  const housePicker=profile.locator('[data-house-panel] .settings-month-picker');
  await housePicker.locator('summary').click();
  await housePicker.locator('[data-month-year]').filter({hasText:String(Number(month.slice(0,4))-1)}).click();
  await housePicker.locator('[data-month-value]').first().click();
  await expect(housePicker.locator('summary')).toContainText('januari '+(Number(month.slice(0,4))-1));
  expect(await page.evaluate(()=>getSelectedMonth())).toBe(month);
  await back();
  await open('Deelinstellingen');
  await profile.locator('[data-u6-share-master]').check();
  await profile.locator('[data-u6-share-kpi=income]').uncheck();
  await open('Deelvoorkeuren opslaan');
  await expect(profile.locator('[data-u6-sharing-feedback]')).toContainText('opgeslagen');
  expect(await page.evaluate(()=>FinizeAuth.profile.hiddenKpis)).toEqual(['income']);
  await back();
  await open('Bankrekeningen');
  await expect(profile.locator('[data-account-add]')).toBeVisible();
  await profile.locator('[data-accounts-settings]').click();
  await page.setViewportSize({width:320,height:420});
  await profile.locator('[data-profile-open=cloud]').evaluate(el=>el.scrollIntoView({block:'center'}));
  const top=await page.evaluate(()=>scrollY);
  expect(top).toBeGreaterThan(0);
  await open('Cloudverbinding');
  await expect.poll(()=>page.evaluate(()=>scrollY)).toBe(0);
  await expect(page.locator('#firebaseConfigInput')).toBeVisible();
  await back();
  await expect.poll(()=>page.evaluate(()=>scrollY)).toBe(top);
  await open('Synchronisatie');
  await expect.poll(()=>page.evaluate(()=>scrollY)).toBe(0);
  await expect(page.locator('#btnReloadCloud')).toBeFocused();
  await back();
  await open('Data & back-up');
  await expect(page.locator('#btnExport')).toBeVisible();
  await expect(page.locator('#monthPickerButton')).toBeHidden();
  const offline=page.locator('#tab-data .settings-month-picker');
  await offline.locator('summary').click();
  await offline.locator('[data-month-value]').last().click();
  await expect(page.locator('#offlinePeriodMonth')).toHaveValue(month.slice(0,4)+'-12');
  expect(await page.evaluate(()=>getSelectedMonth())).toBe(month);
  await back();
  await expect(profile.locator('.profile-menu')).toBeVisible();
  await expect(profile.locator('[data-u6-signout]')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.setViewportSize({width:768,height:780});
  await page.evaluate(()=>renderActiveTab());
  await expect(profile.locator('.profile-menu')).toHaveCount(0);
  await expect(profile.locator('[data-profile-section=account]')).toBeVisible();
});
