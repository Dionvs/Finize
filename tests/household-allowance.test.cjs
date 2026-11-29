const {test}=require('node:test');
const assert=require('node:assert/strict');
const {financialForecastForMonth}=require('../src/core/transaction-engine.mjs');
const {setAllowanceDivision}=require('../src/core/planning-timeline.mjs');

const state=()=>({meta:{book:'household'},planning:{verdeling:{minimumDion:0},spaarpotDezeMaand:0},
  incomeDefaultsHistory:{dion:[{effectiveFrom:'0000-01',salary:1000}],dara:[{effectiveFrom:'0000-01',salary:0}]},
  transactions:[],recurringFixedExpenses:[],budgetDefaultsHistory:{},monthlySavingOverrides:{}});
const members=[{role:'dion',fromMonth:'2026-09'},{role:'dara',fromMonth:'2026-11'}];
const amounts=(s,m)=>{const f=financialForecastForMonth(s,m,{members});return [f.owners.dion.allowance,f.owners.dara.allowance];};

test('Aansluitmaand, restcent, tekort en terugschakelen houden de verdeling historisch',()=>{
  const s=state();
  s.incomeDefaultsHistory.dara[0].salary=1000.01;
  setAllowanceDivision(s,'2026-10','percent',50);
  assert.deepEqual(amounts(s,'2026-08'),[0,0]);
  assert.deepEqual(amounts(s,'2026-10'),[2000.01,0]);
  assert.deepEqual(amounts(s,'2026-11'),[1000.01,1000]);
  setAllowanceDivision(s,'2026-12','percent',0);
  assert.deepEqual(amounts(s,'2026-12'),[0,2000.01]);
  setAllowanceDivision(s,'2027-01','standard');
  assert.deepEqual(amounts(s,'2027-01'),[1000,1000.01]);
  s.monthlySavingOverrides['2026-12']={gezamenlijk:2010};
  assert.deepEqual(amounts(s,'2026-12'),[0,-9.99]);
  setAllowanceDivision(s,'2026-11','percent',40);
  assert.deepEqual(amounts(s,'2027-01'),[1000,1000.01]);
  assert.equal(s.planning.verdeling.minimumDion,0);
  const legacy=state();
  legacy.meta={};
  legacy.incomeDefaultsHistory.dion[0].salary=1000;
  legacy.incomeDefaultsHistory.dara[0].salary=4000;
  legacy.monthlySavingOverrides['2027-01']={gezamenlijk:500};
  delete legacy.planning.verdeling.minimumDion;
  const old=financialForecastForMonth(legacy,'2027-01');
  assert.equal(old.ratioDion,.4);
  assert.equal(old.owners.dion.allowance,800);
});

test('Eigen salaris en zakgeld tellen ook na een geboekte ontvangst elk eenmaal mee',()=>{
  const s=state();s.meta.book='personal';
  const forecast=()=>financialForecastForMonth(s,'2026-11',{personalAllowance:200}).owners.dion;
  assert.equal(forecast().available,1200);
  const entry={source:'manual',accountContext:'dion',financialFor:'dion',budgetOwner:'dion',date:'2026-11-02',processingStatus:'goedgekeurd'};
  s.transactions.push({...entry,id:'pay',transactionType:'salaris',amount:1000,accountDelta:1000});
  s.transactions.push({...entry,id:'allowance',transactionType:'maandelijkse-bijdrage',amount:200,accountDelta:200});
  assert.equal(forecast().available,1200);
  s.transactions.push({...entry,id:'second-job',transactionType:'salaris',amount:80,accountDelta:80});
  assert.equal(forecast().available,1280);
  s.transactions[1].amount=190;s.transactions[1].accountDelta=190;
  assert.equal(forecast().available,1270);
});
