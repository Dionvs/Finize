const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fixture, options } = require('./helpers/month-end-savings.cjs');
const { applyBalanceCheckpoint, prepareBalanceCheckpoint } = require('../src/core/balance-checkpoints.mjs');
const { markManualTransaction } = require('../src/core/transaction-model.mjs');
const { selectMonthEndSavings } = require('../src/core/daily-liquidity.mjs');
const { recapAvailable, recapMonths, selectMonthRecap } = require('../src/core/month-recap.mjs');

const now = new Date('2026-10-31T12:00:00Z');
const transaction = (id,date,transactionType,amount,scope={}) => markManualTransaction({
  id,date,transactionType,amount,accountProfileId:'joint',accountOwner:'gezamenlijk',
  accountContext:'gezamenlijk',financialFor:'gezamenlijk',budgetOwner:'gezamenlijk',category:'Boodschappen',
  ...scope
}, scope.accountOwner || 'gezamenlijk');
const select = (state, extra={}) => selectMonthRecap({...state,spaardoelen:{}},{
  ...options(state),month:'2026-10',now,primary:true,...extra
});

test('Nederlandse middernacht, schrikkeljaar, jaarwisseling en oudere maanden',()=>{
  for (const [month,before,after] of [
    ['2026-11','2026-11-29T23:00:59Z','2026-11-29T23:01:00Z'],
    ['2026-04','2026-04-29T22:00:00Z','2026-04-29T22:01:00Z'],
    ['2024-02','2024-02-28T23:00:59Z','2024-02-28T23:01:00Z'],
    ['2026-12','2026-12-30T23:00:59Z','2026-12-30T23:01:00Z']
  ]) {
    assert.equal(recapAvailable(month,new Date(before)),false);
    assert.equal(recapAvailable(month,new Date(after)),true);
  }
  assert.equal(recapAvailable('2026-12',new Date('2027-01-01T00:00:00Z')),true);
  assert.deepEqual(recapMonths('2027-01'),['2026-12','2026-11','2026-10']);
});

for (const [balance, space, shortage] of [[268500,68500,0],[200000,0,0],[199999,0,1]]) {
  test(`spaarruimte bij saldo ${balance} cent`,()=>{
    const state=fixture({asOf:'2026-10-31',balance});
    const result=select(state);
    assert.equal(result.savings.balance,balance);
    assert.equal(result.savings.required,200000);
    assert.equal(result.savings.space,space);
    assert.equal(result.savings.shortage,shortage);
    assert.equal(selectMonthEndSavings(state,options(state)).requiredOpeningCents,200000);
  });
}

test('lopende maand reserveert in de recap geen ongebruikt budget en blijft alleen-lezen',()=>{
  const state=fixture({balance:268500});
  state.budgetDefaultsHistory.gezamenlijk=[{effectiveFrom:'2026-10',rows:[{id:'food',post:'Boodschappen',bedrag:100}]},{effectiveFrom:'2026-11',rows:[]}];
  const previous=structuredClone(state);
  assert.equal(select(state).savings.space,68500);
  assert.equal(selectMonthEndSavings(state,options(state)).indicativeCents,58500);
  assert.deepEqual(state,previous);
});

test('reële transacties, fysieke rekening, drie vergelijkingsmaanden en historische budgetten',()=>{
  const state=fixture({asOf:'2026-10-31'});
  const budgets=([price,extra])=>[{id:'food',post:'Boodschappen',bedrag:price},{id:'leisure',post:'Vrije tijd',bedrag:extra}];
  state.budgetDefaultsHistory.gezamenlijk=[
    {effectiveFrom:'2026-10',rows:budgets([100,30])},{effectiveFrom:'2026-11',rows:budgets([500,200])}
  ];
  state.transactions=[
    transaction('salary','2026-10-03','inkomen',1200),
    transaction('food','2026-10-04','uitgave',125),
    transaction('leisure','2026-10-04','uitgave',30,{category:'Vrije tijd'}),
    transaction('not-regular','2026-10-05','interne-overboeking',500),
    transaction('save','2026-10-06','sparen',400),
    transaction('other','2026-10-05','uitgave',1500,{accountProfileId:'other'}),
    transaction('july','2026-07-10','inkomen',900),
    transaction('august','2026-08-10','inkomen',600),
    transaction('september','2026-09-10','uitgave',600)
  ];
  const recap=select(state);
  assert.deepEqual(recap.actual,{income:120000,expense:15500,pending:false});
  assert.equal(recap.comparisonCount,3);
  assert.equal(recap.averageIncome,50000);
  assert.equal(recap.averageExpense,20000);
  assert.deepEqual(recap.budgets,[{name:'Boodschappen',limit:10000,used:12500},{name:'Vrije tijd',limit:3000,used:3000}]);
  for(const count of [2,1,0]){
    state.transactions.pop();
    assert.equal(select(state).comparisonCount,count);
  }
  assert.equal(select(state).averageIncome,null);
});

test('latere rekeningstand of een onbewezen reconstructie vult een historische maand niet',()=>{
  const state=fixture({asOf:'2026-10-31',balance:268500});
  const scope=options(state).scope;
  const command={operationId:'later',createdAt:'2026-11-30T12:00:00Z',accountProfileId:'joint',amountCents:999900,asOfDate:'2026-11-30',note:''};
  const context={scope,today:'2026-12-31'};
  const preview=prepareBalanceCheckpoint(state,command,context);
  applyBalanceCheckpoint(state,{...command,confirmed:true,previewSignature:preview.previewSignature},context);
  const later={now:new Date('2026-12-03T12:00:00Z')};
  assert.equal(select(state,later).savings.balance,268500);
  assert.equal(select(state,later).savings.space,null);
  assert.equal(select(state,later).savings.required,null);
  assert(select(state,later).messages.some(message=>message.includes('planbasis')));
  state.balanceCheckpoints=state.balanceCheckpoints.filter(row=>row.asOfDate!=='2026-10-31');
  assert.equal(select(state,later).savings.balance,null);
  assert.equal(select(fixture({asOf:'2026-10-26'}),later).savings.space,null);
});

test('december houdt alleen het benodigde beginsaldo voor januari aan',()=>{
  const state=fixture({asOf:'2026-12-31',balance:268500});
  const recap=select(state,{month:'2026-12',now:new Date('2026-12-31T12:00:00Z')});
  assert.equal(recap.savings.space,68500);
  assert.equal(recap.savings.required,200000);
});

test('ontbrekende geplande betaaldatum geeft geen schijnbare spaarruimte',()=>{
  const state=fixture({asOf:'2026-10-31'});
  delete state.recurringFixedExpenses[0].afschrijfdag;
  const recap=select(state);
  assert.equal(recap.savings.space,null);
  assert(recap.messages.some(value=>value.includes('kasdatum')));
});

test('november gebruikt alleen het bewezen slot voor de planning en behoudt geboekte eindsaldi apart',()=>{
  const {normalizeProviderBalances,applyProviderObservations}=require('../src/import/enable-banking-adapter.mjs');
  const {selectAccountBalance}=require('../src/core/balance-checkpoints.mjs');
  const state=fixture();
  state.balanceCheckpoints=[];
  const opts={...options(state),month:'2026-11',now:new Date('2026-12-06T15:00:00Z'),primary:true};
  const add=(type,amount,fetchedAt,referenceDate=null,scheduledSlot=null)=>{
    const scope=opts.scope;
    const balances=normalizeProviderBalances({householdId:scope.householdId,accountProfileId:'joint',
      account:{identificationHash:'november-fixture'},fetchedAt,scheduledSlot,balances:[{balance_type:type,
        balance_amount:{amount,currency:'EUR'},reference_date:referenceDate,last_change_date_time:fetchedAt}]},scope);
    applyProviderObservations(state,{channel:'bank-api',accountProfileId:'joint',balanceObservations:balances});
  };
  add('XPCD','2450.00','2026-11-30T23:01:07Z');
  add('XPCD','2380.00','2026-12-01T23:01:06Z');
  add('XPCD','2310.00','2026-12-02T23:01:05Z');
  add('XPCD','4750.00','2026-12-05T23:01:08Z');
  const missing=selectMonthRecap(state,opts);
  assert.equal(missing.balanceStatus,'unknown');
  assert.equal(missing.savings.space,null);
  assert.ok(missing.messages.some(message=>message.includes('Maandgrensstand ontbreekt')));
  add('XPCD','2450.00','2026-11-30T23:01:07Z',null,'2026-12-01T0001');
  const planning=selectMonthRecap(state,opts);
  assert.equal(planning.balanceStatus,'planning');
  assert.equal(planning.balanceObservation.providerType,'XPCD');
  assert.equal(planning.savings.balance,245000);
  assert.equal(planning.savings.space,null);
  add('CLBD','2450.00','2026-12-05T23:02:00Z','2026-11-30');
  add('CLBD','2475.50','2026-12-06T10:02:00Z','2026-11-30');
  assert.equal(selectMonthRecap(state,opts).savings.balance,245000);
  assert.equal(selectAccountBalance(state,{...opts,toDate:'2026-11-30',historicalClosing:true}).balanceCents,247550);
  assert.equal(state.bankBalanceObservations.length,7);
});
test('the frozen proven month-end inputs survive actuals and later planning changes',async()=>{
  const {assertHistoricalSavingsRetained,prepareHistoricalSavings,recordHistoricalSavings}=require('../src/core/historical-savings.mjs');
  const {normalizeProviderBalances,applyProviderObservations}=require('../src/import/enable-banking-adapter.mjs');
  const {backupDigest}=require('../src/storage/migration-backups.mjs');
  const state=fixture({asOf:'2026-10-31'});
  state.meta={...state.meta,revision:7};
  const frozenPlan=structuredClone(state);
  const scope=options(state).scope;
  const fetch='2026-10-31T23:01:07Z';
  applyProviderObservations(state,{channel:'bank-api',balanceObservations:normalizeProviderBalances({
    householdId:scope.householdId,accountProfileId:'joint',account:{identificationHash:'synthetic-closure'},
    fetchedAt:fetch,scheduledSlot:'2026-11-01T0001',balances:[{
      balance_type:'XPCD',balance_amount:{amount:'2500.00',currency:'EUR'},last_change_date_time:fetch
    }]
  },scope)});
  const source={scope:scope.householdId,referenceMonth:'2026-10',generation:'synthetic-original',
    capturedAt:'2026-10-31T22:59:51Z',confirmedAt:fetch,revision:7,
    canonicalSha256:await backupDigest(JSON.stringify(frozenPlan))};
  const inputs={month:'2026-10',accountProfileId:'joint',scope,planState:frozenPlan,source,options:options(state)};
  assert.equal(await prepareHistoricalSavings(state,{...inputs,planState:{...frozenPlan,transactions:[{id:'later'}]}}),null);
  const historical=await prepareHistoricalSavings(state,inputs);
  assert.deepEqual([historical.balanceCents,historical.requiredCents,historical.spaceCents],[250000,200000,50000]);
  assert.equal(recordHistoricalSavings(state,historical),true);
  assert.equal(recordHistoricalSavings(state,{...historical,balanceCents:300000,spaceCents:100000}),false);
  state.transactions.push(transaction('late','2026-10-07','uitgave',71));
  state.recurringFixedExpenses[0].bedrag=3300;
  const after=select(state,{now:new Date('2026-11-10T12:00:00Z')});
  assert.equal(after.actual.expense,7100);
  assert.deepEqual(after.savings,{balance:250000,required:200000,space:50000,shortage:0,reasons:[]});
  assert.deepEqual(after.historicalSavings,historical);
  const damaged=structuredClone(state.monthRecords);
  damaged['2026-10'].historicalSavings.joint.requiredCents=0;
  assert.throws(()=>assertHistoricalSavingsRetained(state.monthRecords,damaged),{code:'historical-savings-conflict'});
  assert.doesNotThrow(()=>assertHistoricalSavingsRetained(state.monthRecords,structuredClone(state.monthRecords)));
});

test('netto gespaard is werkelijke inleg minus opname, niet de beschikbare ruimte of interne overboeking',()=>{
  const state=fixture({asOf:'2026-10-31',balance:268500});
  state.transactions=[
    transaction('deposit','2026-10-03','naar-spaarrekening',640.87),
    transaction('withdraw','2026-10-05','van-spaarrekening',100.10),
    transaction('transfer','2026-10-05','interne-overboeking',640.87),
    transaction('other-account','2026-10-08','sparen',999,{accountProfileId:'other'}),
    transaction('prior-month','2026-09-10','sparen',999),
  ];
  state.savingsGoalLedger=[{id:'manual-correction',goalId:'goal',month:'2026-10',source:'manual-correction',effectiveAmount:250}];
  const result=select(state);
  assert.deepEqual(result.savingActivity,{deposited:64087,withdrawn:10010,net:54077});
  assert.equal(result.savings.space,68500);
  assert.deepEqual(select(state,{now:new Date('2026-11-03T12:00:00Z')}).savingActivity,result.savingActivity);
  assert.equal(select(fixture({asOf:'2026-10-31'})).savingActivity,null);
});

test('De terugblik gebruikt dezelfde rekeningbuffer als Veilig te sparen',()=>{
  for(const buffer of [0,12345,30000]){
    const state=fixture({balance:205000,buffer});
    const {savings}=select(state);
    const dashboard=selectMonthEndSavings(state,options(state));
    assert.equal(savings.required,180000+buffer);
    assert.equal(savings.required,dashboard.requiredOpeningCents);
    assert.equal(savings.space,dashboard.safeCents);
    assert.equal(savings.shortage,Math.max(0,buffer-25000));
  }
});

const {setup,receivedAllowance}=require('./helpers/income-outlook-fixture.cjs');
const personalScope={accountOwner:'dion',accountProfileId:'personal',financialFor:'dion',budgetOwner:'dion'};
const personalRecap=state=>select(state,{accountProfileId:'personal',now:new Date('2026-11-03T12:00:00Z')});

test('F15 echte zakgeldontvangst telt eenmaal, planning en andere rekeningen blijven buiten de recap',()=>{
  const state=setup('2026-10-31');
  assert.equal(personalRecap(state).actual,null);
  receivedAllowance(state);
  assert.equal(personalRecap(state).actual.income,30000);
  assert.equal(select(state,{accountProfileId:"personal"}).actual.income,30000);
  state.transactions.push(
    transaction('salary','2026-10-03','salaris',1400,personalScope),
    transaction('extra','2026-10-03','overige-inkomsten',25.41,personalScope),
    transaction('more','2026-10-15','maandelijkse-bijdrage',50,{...personalScope,accountDelta:50}),
    transaction('prior','2026-09-10','maandelijkse-bijdrage',80,{...personalScope,accountDelta:80}),
    transaction('out','2026-10-12','maandelijkse-bijdrage',44,{...personalScope,accountDelta:-44}),
    transaction('internal','2026-10-12','interne-overboeking',15,{...personalScope,accountDelta:15}),
    transaction('second','2026-10-12','maandelijkse-bijdrage',45,{...personalScope,accountDelta:45,accountProfileId:'other'}),
    transaction('excluded','2026-10-12','maandelijkse-bijdrage',55,{...personalScope,accountDelta:55,reviewStatus:'genegeerd'}),
    transaction('joint','2026-10-10','maandelijkse-bijdrage',400,{accountDelta:400})
  );
  const before=structuredClone(state);
  assert.equal(personalRecap(state).actual.income,177541);
  assert.equal(personalRecap(state).averageIncome,8000);
  assert.equal(select(state).actual.income,0);
  assert.deepEqual(state,before);
});

test('F15 een heropende bankontvangst telt niet als inkomen',()=>{
  const state=setup('2026-10-31');
  receivedAllowance(state);
  for(const tx of state.transactions)tx.processingStatus='nakijken';
  state.transactions.push(transaction('food','2026-10-14','uitgave',15,personalScope));
  assert.deepEqual(personalRecap(state).actual,{income:0,expense:1500,pending:true});
});

test('F16 geboekte spaarregels sluiten aan op de totalen en behouden historische namen',()=>{
  const state=fixture({asOf:'2026-10-31'});
  state.transactions=[
    transaction('out','2026-10-05','van-spaarrekening',4500,{savingsGoalId:'garden'}),
    transaction('in','2026-10-07','sparen',500,{savingsGoalId:'garden'}),
    transaction('trip','2026-10-08','naar-spaarrekening',1000,{processing:{savingsGoalId:'trip'}}),
    transaction('other','2026-10-02','sparen',99,{accountProfileId:'other'}),
    transaction('past','2026-09-30','sparen',900),
    transaction('pending','2026-10-03','sparen',300,{reviewStatus:'genegeerd'})
  ];
  state.savingsGoalLedger=[
    {transactionId:'in',source:'bank-match',goalId:'garden',month:'2026-10',actualAmount:500},
    {transactionId:'in',source:'planned',goalId:'garden',month:'2026-10',plannedAmount:500},
    {source:'manual-correction',goalId:'trip',month:'2026-10',effectiveAmount:250}
  ];
  state.spaardoelen={gezamenlijk:[{id:'garden',naam:'Nieuwe naam'},{id:'trip',naam:'Reis'}]};
  const before=structuredClone(state);
  const recap=selectMonthRecap(state,{...options(state),month:'2026-10',now:new Date('2026-11-03T12:00:00Z'),
    primary:true,historicalGoals:[{id:'garden',naam:'Huis & tuin'}]});
  assert.deepEqual(recap.savingActivity,{deposited:150000,withdrawn:450000,net:-300000});
  assert.deepEqual(recap.savingsByGoal,[
    {id:'garden',name:'Huis & tuin',deposited:50000,withdrawn:450000,net:-400000},
    {id:'trip',name:'Reis',deposited:100000,withdrawn:0,net:100000}
  ]);
  assert.deepEqual(state,before);
});

test('F16 splitsingen, verwijderde doelen en ongekoppelde bewegingen blijven afzonderlijk zichtbaar',()=>{
  const state=fixture({asOf:'2026-10-31'});
  state.transactions=[
    transaction('split','2026-10-04','sparen',12.15,{splits:[
      {id:'a',transactionType:'sparen',savingsGoalId:'gone',amount:10.05},
      {id:'b',transactionType:'sparen',savingsGoalId:'gone',amount:2.10}]}),
    transaction('free','2026-10-07','van-spaarrekening',9.87),
    transaction('back','2026-10-08','sparen',9.87)
  ];
  const result=select(state);
  assert.deepEqual(result.savingsByGoal,[
    {id:'gone',name:'Voormalig spaardoel',deposited:1215,withdrawn:0,net:1215},
    {id:null,name:'Niet gekoppeld',deposited:987,withdrawn:987,net:0}
  ]);
  for(const key of ['deposited','withdrawn','net'])
    assert.equal(result.savingsByGoal.reduce((sum,row)=>sum+row[key],0),result.savingActivity[key]);
});

test('F15 alleen geboekte persoonlijke terugbetaling, geen geplande teruggave of opname',()=>{
  const state=setup('2026-10-31');
  state.monthlyRefundOverrides={'2026-10':{dion:250}};
  state.transactions=[
    transaction('refund','2026-10-04','terugbetaling',35.32,personalScope),
    transaction('withdraw','2026-10-04','van-spaarrekening',130,personalScope),
    transaction('joint-refund','2026-10-04','terugbetaling',72)
  ];
  assert.equal(personalRecap(state).actual.income,3532);
  assert.equal(select(state).actual.income,0);
});

test('1 januari om 00:01 houdt decemberafsluiting, latere bankstand en geplande inleg gescheiden',()=>{
  const {normalizeProviderBalances,applyProviderObservations}=require('../src/import/enable-banking-adapter.mjs');
  const state=fixture({asOf:'2026-12-31'});
  const opts={...options(state),month:'2026-12',now:new Date('2027-01-03T11:00:00Z'),primary:true};
  state.balanceCheckpoints=[];
  state.transactions=[transaction('deposit','2026-12-17','sparen',75),transaction('later','2027-01-01','sparen',90)];
  state.monthlySavingOverrides={'2026-12':{gezamenlijk:263.22}};
  for(const [slot,fetch,ref,amount] of [
    ['2027-01-01T0001','2026-12-31T23:01:07Z','2026-12-31','716.19'],
    ['2027-01-02T0001','2027-01-01T23:01:09Z','2027-01-01','615.90']
  ]){
    const observations=normalizeProviderBalances({householdId:opts.scope.householdId,accountProfileId:'joint',
      account:{identificationHash:'year-end'},fetchedAt:fetch,scheduledSlot:slot,balances:[{
        balance_type:'CLBD',balance_amount:{amount,currency:'EUR'},reference_date:ref,last_change_date_time:fetch
      }]},opts.scope);
    applyProviderObservations(state,{channel:'bank-api',accountProfileId:'joint',balanceObservations:observations});
  }
  const recap=selectMonthRecap(state,opts);
  assert.equal(recap.savings.balance,71619);
  assert.equal(recap.balanceStatus,'confirmed');
  assert.equal(recap.savings.space,null);
  assert.equal(recap.savingsEstimate.required,200000);
  assert.equal(recap.savingsEstimate.shortage,128381);
  assert.equal(recap.savingsEstimate.space,0);
  assert.equal(recap.savingActivity.deposited,7500);
  assert.equal(recap.savingsByGoal[0].name,'Niet gekoppeld');
});

test('indicatie december houdt januariboekingen, planning en afgesloten spaarruimte gescheiden',()=>{
  const {normalizeProviderBalances,applyProviderObservations}=require('../src/import/enable-banking-adapter.mjs');
  const state=fixture({asOf:'2026-12-31',first:1960});
  const opts={...options(state),month:'2026-12',now:new Date('2027-01-03T11:00:00Z'),primary:true};
  state.balanceCheckpoints=[];
  state.transactions=[transaction('new','2027-01-02','uitgave',1100)];
  state.monthlySavingOverrides={'2026-12':{gezamenlijk:263.22}};
  const observations=normalizeProviderBalances({householdId:'legacy',accountProfileId:'joint',
    account:{identificationHash:'december'},fetchedAt:'2026-12-31T23:01:07Z',scheduledSlot:'2027-01-01T0001',
    balances:[{balance_type:'XPCD',balance_amount:{amount:'2534.33',currency:'EUR'}}]},opts.scope);
  applyProviderObservations(state,{channel:'bank-api',accountProfileId:'joint',balanceObservations:observations});
  const before=structuredClone(state);
  const recap=selectMonthRecap(state,opts);
  assert.equal(recap.savings.space,null);
  assert.equal(recap.historicalSavings,null);
  assert.equal(recap.savingsEstimate.required,216000);
  assert.equal(recap.savingsEstimate.space,37433);
  assert.equal(recap.balanceStatus,'planning');
  assert.deepEqual(state,before);
  delete state.recurringFixedExpenses[0].afschrijfdag;
  assert.equal(selectMonthRecap(state,opts).savingsEstimate,null);
  state.bankBalanceObservations=[];
  assert.equal(selectMonthRecap(state,opts).savingsEstimate,null);
});

test('F21 afsluitdoelen, latere inleg, doelgrens en niet gekoppelde bedragen',()=>{
  const {normalizeProviderBalances,applyProviderObservations}=require('../src/import/enable-banking-adapter.mjs');
  const state=fixture({asOf:'2026-12-31',first:1960});
  const opts={...options(state),month:'2026-12',now:new Date('2027-01-03T11:00:00Z'),primary:true,
    goalTarget:g=>g.doelbedrag,goalSaved:g=>g.algespaard,
    allocate:goals=>goals.map(goal=>({werkelijkeInleg:goal.vasteInleg})),distribute:()=>assert.fail('onverwacht tekort')};
  state.transactions=[transaction('deposit','2026-12-24','sparen',40,{savingsGoalId:'a'}),
    transaction('other','2026-12-25','sparen',100,{accountProfileId:'other',savingsGoalId:'a'}),
    transaction('unknown','2026-12-25','sparen',40)];
  const goal={id:'a',naam:'Reis',vasteInleg:120,algespaard:995,doelbedrag:1000};
  state.spaardoelen={gezamenlijk:[goal,{...goal,id:'new',createdAt:'2027-01-01'}],dion:[{...goal,id:'mine'}]};
  state.savingsGoalLedger=[{goalId:'a',month:'2027-01',effectiveAmount:20,source:'manual-transaction'},
    {goalId:'a',month:'2026-12',source:'planned',effectiveAmount:200}];
  state.balanceCheckpoints=[];
  assert.equal(selectMonthRecap(state,opts).remainingPlan,null);
  applyProviderObservations(state,{channel:'bank-api',balanceObservations:normalizeProviderBalances({
    householdId:'legacy',accountProfileId:'joint',account:{identificationHash:'december'},
    fetchedAt:'2026-12-31T23:01:07Z',scheduledSlot:'2027-01-01T0001',
    balances:[{balance_type:'XPCD',balance_amount:{amount:'2534.33',currency:'EUR'}}]},opts.scope)});
  const before=structuredClone(state);
  const estimated=selectMonthRecap(state,opts).remainingPlan;
  assert.equal(estimated.reconstructed,true);
  assert.deepEqual(estimated.rows.map(r=>[r.id,r.paid,r.next]),[['a',4000,2500]]);
  assert.equal(estimated.unassigned,34933);
  const closed=selectMonthRecap(state,{...opts,closingGoals:[{...goal,algespaard:700,vasteInleg:100}]}).remainingPlan;
  assert.equal(closed.reconstructed,false);
  assert.equal(closed.proposed,6000);
  assert.equal(selectMonthRecap(state,{...opts,primary:false}).remainingPlan,null);
  assert.deepEqual(state,before);
});
