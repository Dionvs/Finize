const {test}=require('node:test'),assert=require('node:assert/strict');
const {setup}=require('./helpers/income-outlook-fixture.cjs'),{row,materialize}=require('./helpers/package5-fixture.cjs');
const {selectDailyLiquidity,buildLiquidityInput,projectDailyLiquidity}=require('../src/core/daily-liquidity.mjs');
const {bufferWarningHtml}=require('../src/ui/dashboard.mjs');
function scenario({balance=120000,expense=900,budget=0,uncertain=false}={}){
 const s=setup('2026-11-01');s.accountProfiles=s.accountProfiles.filter(p=>p.id==='joint');s.accountProfiles[0].liquidity.bufferCents=20000;s.balanceCheckpoints=s.balanceCheckpoints.filter(c=>c.accountProfileId==='joint');s.balanceCheckpoints[0].amountCents=balance;s.planning.spaarpotDezeMaand=0;s.monthlyIncomeOverrides={'2026-11':{dion:0,dara:0}};
 s.recurringFixedExpenses[0].bedrag=expense;s.recurringFixedExpenses[0].amountHistory=[{effectiveFrom:'2026-01-01',amount:expense}];s.recurringFixedExpenses[0].afschrijfdag=uncertain?undefined:2;
 s.budgetDefaultsHistory.gezamenlijk=[{effectiveFrom:'0000-01',rows:[{id:'food',post:'Kleding',bedrag:budget}]}];
 const o={accountProfileId:'joint',asOfDate:'2026-11-01',endDate:'2026-11-04',scope:{householdId:'legacy',accountProfiles:s.accountProfiles}};
 return {s,o};
}
for(const [name,params,kind]of [['geen tekort',{balance:130000},'none'],['alleen verplichtingen',{balance:100000},'hard'],['alleen budget',{balance:110000,budget:300},'soft'],['beide',{balance:100000,budget:300},'hard'],['exact buffer',{balance:110000},'none'],['onzekere verplichting',{uncertain:true},'uncertain']])test(name,()=>{const {s,o}=scenario(params),before=JSON.stringify(s),p=selectDailyLiquidity(s,o);assert.equal(p.bufferWarning.kind,kind);assert.equal(JSON.stringify(s),before);const html=bufferWarningHtml(p.bufferWarning,e=>e.id,()=>'<svg/>');assert.equal((html.match(/data-p3-buffer-warning=/g)||[]).length,kind==='none'?0:1);if(kind==='soft')assert.match(html,/Mogelijk/);if(params.uncertain){assert.equal(p.bufferWarning.uncertain,true);assert.doesNotMatch(html,/blijven volgens deze prognose boven/);}});
test('minima op verschillende dagen: budgeteffect vergelijkt dezelfde dag en telt tekorten niet op',()=>{const {s,o}=scenario({balance:100000,budget:300}),w=selectDailyLiquidity(s,o).bufferWarning;assert.equal(w.hard.date,'2026-11-02');assert.equal(w.inclusive.date,'2026-11-04');assert.equal(w.budgetEffectCents,w.hardBalanceAtInclusiveCents-w.inclusive.balanceCents);assert(w.inclusive.shortfallCents>w.hard.shortfallCents);});
test('dagprognose en spaarformule blijven gelijk aan bestaande paden',()=>{const {s,o}=scenario({budget:300}),input=buildLiquidityInput(s,o),baseline=projectDailyLiquidity(input),p=selectDailyLiquidity(s,o);assert.deepEqual(p.days,baseline.days);const withSaving=selectDailyLiquidity(s,{...o,monthEndSavingsMonth:'2026-11'});const {selectMonthEndSavings}=require('../src/core/daily-liquidity.mjs');assert.deepEqual(withSaving.monthEndSavings,selectMonthEndSavings(s,{...o,month:'2026-11'}));});
for(const amounts of [[-120],[-60,-60]])test('betaald plan vervalt volledig: '+amounts,()=>{const {s,o}=scenario({expense:150});materialize(s,amounts.map((a,i)=>{const r=row('paid'+i,'vaste-last',a,{fixedExpenseId:'fixed',fixedOccurrenceId:'fixed:2026-11-01',fixedOccurrenceMonth:'2026-11'});r.bankOriginal.bankDate='2026-11-01';r.processing.processingDate='2026-11-01';return r;}),'paid');const p=selectDailyLiquidity(s,o);assert.equal(p.events.find(e=>e.type==='fixed').status,'replaced');assert.equal(p.bufferWarning.hard.balanceCents,120000);assert.equal(p.reservations.filter(r=>r.type==='undated-obligation').length,0);});
test('budgetschattingen vóór saldo-observatie worden niet bij latere minima opgeteld',()=>{const {s,o}=scenario({budget:300}),input=buildLiquidityInput(s,o);input.observations=[{id:'next',asOfDate:'2026-11-03',amountCents:50000,boundary:'end-of-bank-day'}];const p=projectDailyLiquidity(input);assert.equal(p.days.find(d=>d.date==='2026-11-03').expectedBalanceCents,50000);});



test('December toont voor januari alleen de melding zonder geschatte budgetuitgaven',()=>{
  const {s,o}=scenario({balance:100000,budget:300});
  const w=selectDailyLiquidity(s,o).bufferWarning;
  const warning={...w,hard:{...w.hard,date:'2027-01-04'},inclusive:{...w.inclusive,date:'2027-01-05'},
    obligations:w.obligations.map(e=>({...e,date:'2027-01-04'}))};
  const render=(kind,month)=>bufferWarningHtml({...warning,kind},e=>e.id,()=>'',{month});
  const summary=render('hard','2026-12').split('</summary>')[0];
  assert.match(summary,/Vaste lasten · 4 januari 2027/);
  assert.match(summary,/100,00 onder buffer/);
  assert.doesNotMatch(summary,/budgetuitgaven/i);
  assert.equal(render('soft','2026-12'),'');
  assert.match(render('soft','2027-01'),/Mogelijk/);
});

test('Jaarwissel vergelijkt spaarruimte en tekort zonder budgetschattingen op de cent',()=>{
  const {fixture,options}=require('./helpers/month-end-savings.cjs');
  const project=(balance,buffer=20000)=>{
    const state=fixture({asOf:'2026-12-30',balance,buffer});
    return selectDailyLiquidity(state,{...options(state),incomeKpis:true,monthEndSavingsMonth:'2026-12'});
  };
  const render=p=>bufferWarningHtml(p.bufferWarning,e=>e.id,()=>'',p.monthEndSavings);
  for(const delta of [-1,0,1,5000]){
    const p=project(200000+delta);
    assert.equal(p.monthEndSavings.safeCents,Math.max(0,delta));
    assert.equal(p.bufferWarning.hard.shortfallCents,Math.max(0,-delta));
    assert.doesNotMatch(render(p),/data-p3-savings-conflict/);
  }
  const p=project(205000,30000);
  assert.equal(p.monthEndSavings.safeCents,0);
  assert.equal(p.bufferWarning.hard.shortfallCents,5000);
  assert.doesNotMatch(render(p),/data-p3-savings-conflict/);
  const mismatch={...p.monthEndSavings,bufferCents:20000,safeCents:5000};
  assert.match(render({...p,monthEndSavings:mismatch}),/data-p3-savings-conflict>[^<]*200,00[^<]*300,00/);
  const saving={...p.monthEndSavings,bufferCents:30000,safeCents:null,indicativeCents:1};
  assert.match(render({...p,monthEndSavings:saving}),/spreken elkaar tegen/);
  assert.doesNotMatch(render({...p,monthEndSavings:{...saving,nextMonth:'2027-02'}}),/data-p3-savings-conflict/);
});
