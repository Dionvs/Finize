const {openAccount}=require('./helpers/v118-ux-fixture.cjs');
const {test,expect}=require('@playwright/test'),visual=require('../fixtures/v50-visual-state.json'),{state}=require('../helpers/package5-fixture.cjs');
function fixture(){
 const s={...visual,...state()};s.meta.selectedMonth='2026-10';s.monthRecords={};s.recurringFixedExpenses=[];s.transactions=[];
 for(const [owner,index]of ['gezamenlijk','dion','dara'].map((o,i)=>[o,i])){
  for(const category of ['Wonen','Entertainment'])s.recurringFixedExpenses.push({id:owner+'-'+category,naam:'Synthetisch '+category,categorie:category,bedrag:100,amountHistory:[{effectiveFrom:'2026-01-01',amount:100}],financialFor:owner,rekening:owner,begindatum:'2026-01-03',actief:true,frequentieAantal:1,frequentieEenheid:'maanden'});
  for(const [part,amount]of [25+index*5,25].entries())s.transactions.push({id:owner+'-paid-'+part,source:'manual',accountOwner:owner,financialFor:owner,date:part?'2026-10-03':'2026-09-30',amount,accountDelta:-amount,transactionType:'vaste-last',category:'Wonen',fixedExpenseId:owner+'-Wonen',fixedOccurrenceId:owner+'-Wonen:2026-10-03',fixedOccurrenceMonth:'2026-10'});
 }
 s.transactions.push({...s.transactions[0],id:'pending-fixed',source:'csv',processingStatus:'nakijken',reviewStatus:'te-controleren',approvalSource:'',amount:999});return s;
}
async function boot(page,width){await page.setViewportSize({width,height:1100});await page.clock.setFixedTime(new Date('2026-10-26T12:00:00Z'));await page.route('https://**',r=>r.abort());await page.addInitScript(s=>{if(!localStorage.getItem('finize-budget-planner-v1'))localStorage.setItem('finize-budget-planner-v1',JSON.stringify(s));},fixture());await page.goto('/');await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);}
for(const width of [320,390,430,1440])test('fixed paid/planned stays visual and owner scoped '+width,async({page},info)=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await boot(page,width);const before=await page.evaluate(()=>JSON.stringify(state));
 if(width<768){
  for(const [owner,paid] of [['gezamenlijk',50],['dion',55],['dara',60]]){
   await openAccount(page,owner);
   await expect(page.locator(`#tab-${owner}.active .ledger-list`)).toBeVisible();
   const totals=await page.evaluate(owner=>{
    const rows=FinizeUpdate3.fixedActuals('2026-10').filter(row=>row.id.startsWith(owner+'-'));
    return [rows.length,rows.reduce((sum,row)=>sum+row.actual,0),rows.reduce((sum,row)=>sum+row.planned,0)];
   },owner);
   expect(totals).toEqual([2,paid,200]);
   expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);
  }
  await page.setViewportSize({width:1024,height:1000});
 }
 for(const [owner,paid]of [['gezamenlijk',50],['dion',55],['dara',60]]){
  await page.locator(`[data-tab="${owner}"]:visible`).first().click();const tab=page.locator('#tab-'+owner),row=tab.locator('[data-fixed-payment-total="'+owner+'"]:visible');await expect(row).toHaveCount(1);await expect(row).toContainText(paid+',00');await expect(row).toContainText('200,00');await expect(row.getByRole('progressbar')).toHaveAttribute('aria-valuenow',String(Math.round(paid/2)));await expect(row.locator('.fixed-payment-percent')).toHaveText(Math.round(paid/2)+'%');await expect(tab.locator('.progress-item .fixed-payment-track:visible')).toHaveCount(0);
  await expect(row.locator('.fixed-payment-label')).toHaveText('Betaald / gepland');
  expect(await row.evaluate(node=>{const card=node.closest('.mobile-kpi-card,.icon-kpi,.mt-kpi'),label=card.querySelector('.mobile-kpi-label,.metric-label,h3').getBoundingClientRect(),amount=node.getBoundingClientRect(),track=node.querySelector('[role="progressbar"]').getBoundingClientRect();return label.bottom<=amount.top+1&&track.bottom<=card.getBoundingClientRect().bottom+1;})).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);await page.screenshot({path:info.outputPath(owner+'-'+width+'.png')});
 }
 await page.reload();await page.waitForFunction(()=>window.__finizeBootstrap?.rendered);
 await page.evaluate(()=>window.__finizeLoadFinancialBook());
 expect(await page.evaluate(()=>JSON.stringify(state))).toBe(before);expect(errors).toEqual([]);
});
test('overpayment caps the bar but retains actual amount; zero plan is not NaN',async({page})=>{
 await boot(page,390);
 await page.evaluate(()=>commitChange(()=>{
  state.transactions[0].amount=125;
  state.transactions[0].accountDelta=-125;
  state.recurringFixedExpenses.find(r=>r.id==='gezamenlijk-Entertainment').amountHistory[0].amount=0;
 },{throwOnError:true}));
 await openAccount(page,'gezamenlijk');
 await page.setViewportSize({width:1024,height:1000});
 await openAccount(page,'gezamenlijk');
 const row=page.locator('#tab-gezamenlijk [data-fixed-payment-total="gezamenlijk"]:visible');
 await expect(row).toContainText('150,00');
 await expect(row.locator('.fixed-payment-percent')).toHaveText('150%');
 await expect(row.getByRole('progressbar')).toHaveAttribute('aria-valuenow','100');
 await page.evaluate(async()=>{
  await commitChange(()=>{
   state.recurringFixedExpenses.find(r=>r.id==='gezamenlijk-Wonen').amountHistory[0].amount=0;
  },{throwOnError:true});
  renderActiveTab();
 });
 await expect(row.locator('.fixed-payment-percent')).toHaveText('—');
});
