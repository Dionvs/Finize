const {test,expect}=require('@playwright/test');
const visual=require('../fixtures/v50-visual-state.json');
const {state:fixture}=require('../helpers/package5-fixture.cjs');

async function boot(page,width){
  await page.setViewportSize({width,height:900});
  await page.clock.setFixedTime(new Date('2026-10-25T12:00:00Z'));
  await page.route('https://**',route=>route.abort());
  const seed={...visual,...fixture()};
  seed.meta.selectedMonth='2026-10';seed.monthRecords={};
  await page.addInitScript(value=>{if(!localStorage.getItem('finize-budget-planner-v1'))localStorage.setItem('finize-budget-planner-v1',JSON.stringify(value));},seed);
  await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
}
for(const width of [390,1440])test('salary receipt with bonus can be split and persisted '+width,async({page},info)=>{
  await boot(page,width);
  await page.evaluate(()=>openBankImportForOwner('gezamenlijk'));
  const csv='Datum;Omschrijving;Rekening;Tegenrekening;Bedrag\n2026-10-19;Salaris werkgever;NL01JOINT;NL99EMPLOYER;4820.30';
  await page.locator('[data-u4-file]').setInputFiles({name:'salary-bonus.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
  const row=page.locator('[data-u4-row]').first();await expect(row).toBeVisible();
  await row.locator('[data-u4-focus-open]').click();
  if(width<768)await row.getByRole('button',{name:'Inkomen',exact:true}).click();
  else await row.locator('[data-u4-family]').selectOption('inkomen');
  await row.locator('[data-u4-field="transactionType"]').selectOption('salaris');
  await row.locator('[data-u4-add-split]').click();
  const first=row.locator('[data-u4-split="0"]'),second=row.locator('[data-u4-split="1"]');
  await first.locator('[data-u4-split-field="salaryPersonId"]').selectOption('dara');
  await first.locator('[data-u4-split-field="amount"]').fill('3250');
  await second.locator('[data-u4-split-field="transactionType"]').selectOption('overige-inkomsten');
  await expect(second.locator('[data-u4-split-field="amount"]')).toHaveValue('1570.3');
  await second.locator('[data-u4-split-field="meetellenVoorVerdeling"]').uncheck();
  await expect(second.locator('[data-u4-split-field="meetellenVoorVerdeling"]')).not.toBeChecked();
  await expect(row.locator('[data-u4-field="transactionType"]')).toHaveCount(0);
  await row.locator('.u4-split-list').screenshot({path:info.outputPath('income-split.png')});
  expect(await row.locator('.u4-split-list').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await row.locator('[data-u4-approve]').click();
  await expect.poll(()=>page.evaluate(()=>FinizeTransactions.income('2026-10').amount)).toBe(4820.30);
  const proof=await page.evaluate(()=>({salary:FinizeTransactions.forecast('2026-10').owners.dara.salary,rows:state.transactions.filter(t=>t.recordRole!=='bank-source').map(t=>[t.transactionType,t.amount,t.processing.meetellenVoorVerdeling])}));
  expect(proof).toEqual({salary:3250,rows:[['salaris',3250,true],['overige-inkomsten',1570.30,false]]});
  if(width<768){
    await expect(page.locator('#u4ImportModalRoot')).toBeHidden();
    await expect(page.locator('[data-ledger-add]:visible')).toBeVisible();
  }else await page.locator('.u4-modal-head [data-u4-close]').click();
  await page.reload();await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
  if(width<768){
    await expect(page.locator('[data-ledger-id]').filter({hasText:'Salaris Werkgever'})).toBeVisible();
    await page.evaluate(()=>window.__finizeLoadFinancialBook());
  }
  expect(await page.evaluate(()=>FinizeTransactions.forecast('2026-10').owners.dara.salary)).toBe(3250);
});
test('manual salary confirmation cancels cleanly and then saves the monthly receipt',async({page})=>{
  await boot(page,390);await page.evaluate(()=>FinizeManual.open('gezamenlijk'));
  await page.locator('#jointTxAmount').fill('3250');
  await page.locator('#transactionModal').getByRole('button',{name:'Inkomen',exact:true}).click();
  await page.locator('#transactionModal .tx-choices select').selectOption('salaris');
  await page.locator('#jointTxSalaryPerson').selectOption('dara');
  page.once('dialog',async dialog=>{expect(dialog.message()).toContain('zakgeld én de liquiditeitsprognose');await dialog.dismiss();});
  await page.locator('#btnSaveJointTransaction').click();
  await expect(page.locator('#transactionModal')).toHaveClass(/open/);
  expect(await page.evaluate(()=>FinizeTransactions.income('2026-10').amount)).toBe(0);
  page.once('dialog',async dialog=>{expect(dialog.message()).toContain('Salarisverwachting vervangen?');await dialog.accept();});
  await page.locator('#btnSaveJointTransaction').click();
  await expect(page.locator('#transactionModal')).not.toHaveClass(/open/);
  expect(await page.evaluate(()=>FinizeTransactions.forecast('2026-10').owners.dara.salary)).toBe(3250);
});
