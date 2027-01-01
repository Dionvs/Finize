const {test}=require('node:test');
const assert=require('node:assert/strict');
const {financialForecastForMonth}=require('../src/core/transaction-engine.mjs');
const {setAllowanceDivision,setMonthlyAllowance}=require('../src/core/planning-timeline.mjs');

function household(first,second,equal,other){
  const fixed=(bedrag,index)=>({
    id:'fixed-'+index,naam:'Post '+index,financialFor:'gezamenlijk',begindatum:'2026-01-01',
    bedrag,distributionMode:index<equal.length?'equal':'income-ratio'
  });
  const state={
    meta:{book:'household'},planning:{verdeling:{minimumDion:.4}},
    transactions:[],recurringFixedExpenses:[...equal,other].map(fixed),
    incomeDefaultsHistory:{
      dion:[{effectiveFrom:'2026-01',salary:first}],
      dara:[{effectiveFrom:'2026-01',salary:second}]
    }
  };
  setAllowanceDivision(state,'2027-01','standard');
  return state;
}
function amounts(state,month='2027-01'){
  const forecast=financialForecastForMonth(state,month);
  const values=[forecast.owners.dion.allowance,forecast.owners.dara.allowance];
  assert.equal(Math.round(values[0]*100)+Math.round(values[1]*100),Math.round(forecast.distributable*100));
  return values;
}

test('F17 · referentiemaand, oude standaard, vrije percentages en maandwisseling',()=>{
  const state=household(2750.91,3490.64,[1924.91],1052.78);
  state.planning.gezamenlijk={variabel:[{bedrag:1250}]};
  state.planning.spaarpotDezeMaand=513.86;
  state.monthRecords={'2026-12':{status:'afgesloten'}};
  assert.throws(()=>setAllowanceDivision(state,'2026-12','standard'),/open ingangsmaand/);
  assert.deepEqual(amounts(state,'2026-12'),[547.04,952.96]);
  assert.deepEqual(amounts(state),[621.47,878.53]);
  const result=financialForecastForMonth(state,'2027-01').allowanceBasis.calculation;
  assert.deepEqual(result.equal,[962.46,962.45]);
  assert.deepEqual(result.remaining,[1788.45,2528.19]);
  assert.deepEqual(result.reserves,[1166.98,1649.66]);
  setAllowanceDivision(state,'2027-02','percent',45);
  setAllowanceDivision(state,'2027-03','standard');
  assert.deepEqual(amounts(state,'2027-02'),[675,825]);
  assert.deepEqual(amounts(state,'2027-03'),[621.47,878.53]);
  state.monthlyIncomeOverrides={'2027-04':{dion:3490.65}};
  assert.deepEqual(amounts(state,'2027-04'),[1119.87,1119.87]);
});

test('F17 · gelijke delen, geen minimum, individuele tekorten en restcenten',()=>{
  for(const [first,second,equal,other,expected] of [
    [500,500,[20.01,29.99],100,[425,425]],
    [100,900,[],100,[90,810]],
    [0,900,[],100,[0,800]],
    [500,3000,[1500],1000,[-250,1250]],
    [500,500,[1000],10,[-5,-5]],
    [100,200,[600],80,[-240,-140]],
    [100,300,[],500,[-25,-75]],
    [1,1,[],1.99,[.01,0]]
  ])assert.deepEqual(amounts(household(first,second,equal,other)),expected);
});

test('F17 · alleen meetellend inkomen wijzigt de geplande verdeling',()=>{
  const state=household(1000,2000,[1000],400);
  const entry={date:'2027-01-02',accountContext:'gezamenlijk',financialFor:'gezamenlijk',
    processingStatus:'goedgekeurd',source:'manual',amount:100};
  state.transactions.push({...entry,id:'extra',transactionType:'inkomen',meetellenVoorVerdeling:false});
  assert.deepEqual(amounts(state),[400,1200]);
  state.transactions.push({...entry,id:'income',transactionType:'inkomen'},
    {...entry,id:'cost',transactionType:'uitgave',amount:800});
  assert.deepEqual(amounts(state),[425,1275]);
});

test('Zakgeldplafond vult de spaarpot één keer aan en volgt de gekozen verdeelsleutel',()=>{
  const state=household(1000,2000,[400],300);
  state.planning.spaarpotDezeMaand=500;
  const plan=()=>financialForecastForMonth(state,'2027-01').allowanceBasis.owners.gezamenlijk;
  assert.equal(plan().savingsReserve,500);
  setAllowanceDivision(state,'2027-01','percent',45,'maximum',1500);
  assert.deepEqual(amounts(state),[675,825]);
  assert.equal(plan().savingsReserve,800);
  assert.equal(plan().allowance.extraSaving,300);
  assert.equal(plan().totalReserve,1500);
  state.monthlyIncomeOverrides={'2027-01':{dion:400}};
  assert.deepEqual(amounts(state),[540,660]);
  assert.equal(plan().savingsReserve,500);
  setAllowanceDivision(state,'2027-01','standard',undefined,'maximum',0);
  assert.deepEqual(amounts(state),[0,0]);
  assert.equal(plan().savingsReserve,1700);
  assert.throws(()=>setAllowanceDivision(state,'2027-01','standard',undefined,'fixed',-1));
  assert.throws(()=>setAllowanceDivision(state,'2027-01','standard',undefined,'maximum',12.345));
});

test('Vast zakgeld houdt sparen aan, toont tekort en laat één maand aanpassen',()=>{
  const state=household(1000,1000,[],300);
  state.planning.spaarpotDezeMaand=500;
  setAllowanceDivision(state,'2027-01','standard',undefined,'fixed',1500);
  const plan=month=>financialForecastForMonth(state,month).allowanceBasis.owners.gezamenlijk;
  assert.deepEqual(amounts(state),[750,750]);
  assert.equal(plan('2027-01').allowance.deficit,300);
  assert.equal(plan('2027-01').savingsReserve,500);
  setMonthlyAllowance(state,'2027-02',1300,400);
  assert.deepEqual(amounts(state,'2027-02'),[650,650]);
  assert.equal(plan('2027-02').allowance.deficit,0);
  assert.equal(plan('2027-02').savingsReserve,400);
  assert.deepEqual(amounts(state,'2027-03'),[750,750]);
  assert.equal(plan('2027-03').savingsReserve,500);
  setAllowanceDivision(state,'2027-04','standard');
  assert.deepEqual(amounts(state,'2027-04'),[600,600]);
});
