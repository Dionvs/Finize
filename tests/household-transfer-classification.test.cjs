const test=require('node:test');
const assert=require('node:assert/strict');
const {state,row,materialize,copy}=require('./helpers/package5-fixture.cjs');
const runtime=require('../src/import/update4-runtime.cjs');
const engine=require('../src/core/transaction-engine.mjs');

for(const from of ['gezamenlijk','dion','dara'])for(const to of ['gezamenlijk','dion','dara']){
  if(from===to)continue;
  test(`gezinsoverschrijving ${from} → ${to}, twee afzonderlijke boeken en één bankbeweging per boek`,()=>{
    for(const [owner,counterparty,amount] of [[from,to,-640.87],[to,from,640.87]]){
      const s=state(), id='profile-'+owner;
      s.accountProfiles=[{id,accountOwner:owner,accountType:'payment',identifier:'NL01JOINT'}];
      const baseline=engine.financialForecastForMonth(s,'2026-10');
      const r=row('transfer','interne-overboeking',amount,{
        budgetOwner:owner,category:'Interne overboeking',transferCounterpartyOwner:counterparty
      });
      r.accountOwner=owner;r.accountProfileId=id;
      const original=copy(r.bankOriginal);
      assert.equal(runtime.rowProcessingValidation(r,s).ok,true);
      materialize(s,[r],'batch',{accountProfileId:id,accountOwner:owner});
      const actual=engine.selectTransactionProjections(s,{month:'2026-10'});
      assert.equal(actual.length,1);
      assert.deepEqual(actual[0].transaction.bankOriginal,original);
      assert.equal(actual[0].transaction.processing.transferCounterpartyOwner,counterparty);
      assert.equal(actual[0].effects.accountCashflow,amount);
      for(const field of ['incomeImpact','realExpense','budgetImpact','externalHouseholdCashflow','savingsDeposit','savingsWithdrawal'])
        assert.equal(actual[0].effects[field],0,field);
      assert.equal(s.accountProfiles.length,1);
      assert.equal(s.advanceLedger.length,0);
      assert.equal(s.internalTransferPairs.length,0);
      assert.deepEqual(engine.financialForecastForMonth(s,'2026-10').owners,baseline.owners);
    }
  });
}
test('lege, gelijke of onbekende gezinsrekening wordt niet goedgekeurd',()=>{
  const s=state();
  for(const counterparty of ['', 'gezamenlijk','unknown']){
    const r=row('invalid','interne-overboeking',-640.87,{transferCounterpartyOwner:counterparty});
    assert.equal(runtime.rowProcessingValidation(r,s).ok,false);
  }
  const r=row('switch','interne-overboeking',-640.87,{transferCounterpartyOwner:'dara'});
  runtime.applyTransactionFamily(r,'uitgave');
  assert.equal(r.processing.transferCounterpartyOwner,undefined);
});

test('ING saldo bevat de al geboekte overboeking; classificatie trekt niet nogmaals af',()=>{
  const {selectCurrentAccountBalance}=require('../src/core/current-account-balance.mjs');
  const {normalizeProviderBalances}=require('../src/import/enable-banking-adapter.mjs');
  const s=state(),scope={householdId:'synthetic',accountProfiles:s.accountProfiles};
  s.bankBalanceObservations=normalizeProviderBalances({
    householdId:'synthetic',accountProfileId:'joint',account:{identificationHash:'test'},
    fetchedAt:'2026-10-03T20:16:44Z',balances:[{
      balance_type:'XPCD',balance_amount:{amount:'2364.89',currency:'EUR'},
      last_change_date_time:'2026-10-03T20:16:43Z'
    }]
  },scope);
  const options={accountProfileId:'joint',scope,toDate:'2026-10-03'};
  const before=selectCurrentAccountBalance(s,options);
  assert.equal(before.balanceCents,236489);
  materialize(s,[row('transfer','interne-overboeking',-640.87,{transferCounterpartyOwner:'dara'})]);
  const after=selectCurrentAccountBalance(s,options);
  assert.equal(after.balanceCents,before.balanceCents);
  assert.equal(after.source,'external');
});
