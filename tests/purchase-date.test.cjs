const {test}=require('node:test');
const assert=require('node:assert/strict');
const u=require('../src/import/update4-runtime.cjs');
const {stageProviderSnapshot}=require('../src/import/enable-banking-adapter.mjs');
const {ensureImportBankSources,selectAdministrativeBankTransactions,selectBankTransactions}=require('../src/core/bank-sources.mjs');
const {budgetActual,sumTransactionEffects}=require('../src/core/transaction-engine.mjs');
const {selectMonthRecap}=require('../src/core/month-recap.mjs');
const {fixture,options}=require('./helpers/month-end-savings.cjs');
const {state,materialize}=require('./helpers/package5-fixture.cjs');

const text='Testwinkel Kaartnr: **** Datum: 31-12-2026 Tijd: 15:15 Transactie: TEST Google Pay Valutadatum: 01-01-2027 saldo per 31-12-2026';
function stage(s){
  const profile=s.accountProfiles[0];
  Object.assign(profile,{identifier:'NL20INGB0001234567',status:'active'});
  const snapshot={version:1,runId:'test',householdId:'synthetic',accountProfileId:profile.id,
    account:{iban:profile.identifier,identificationHash:'synthetic'},fromDate:'2027-01-01',toDate:'2027-01-02',
    fetchedAt:'2027-01-02T00:01:00Z',balances:[],transactions:[{entry_reference:'synthetic-id',status:'BOOK',
      booking_date:'2027-01-01',value_date:'2027-01-01',transaction_amount:{amount:'23.40',currency:'EUR'},
      credit_debit_indicator:'DBIT',remittance_information:[text]}]};
  return previous=>stageProviderSnapshot(snapshot,s,previous,[],u.classifyOriginal);
}

test('F22 bankimport blijft in januari tot goedkeuring, ook na herimport',()=>{
  const s=state(),load=stage(s),batch=load(null),row=batch.rows[0];
  const original=structuredClone(row.bankOriginal);
  const list=month=>selectAdministrativeBankTransactions(s,{account:'gezamenlijk',month});
  assert.equal(row.processing.processingDate,'2026-12-31');
  s.importSummaries.push(u.compactSummary(batch));
  ensureImportBankSources(s,batch);
  assert.equal(list('2027-01')[0].processingStatus,'nakijken');
  assert.equal(list('2026-12').length,0);
  assert.equal(budgetActual(s,'2026-12','gezamenlijk','Kleding'),0);
  Object.assign(row.processing,{category:'Kleding',budgetItemId:'food'});
  u.markExplicitlyApproved(row);
  const plan=u.planImportEffects(batch,s);
  assert.ok(plan.ok,JSON.stringify(plan.errors));
  u.applyImportPlan(s,plan);
  const refreshed=load(batch);
  assert.equal(refreshed.rows.length,1);
  assert.deepEqual(refreshed.rows[0].bankOriginal,original);
  assert.equal(refreshed.rows[0].processing.processingDate,'2026-12-31');
  assert.equal(list('2027-01').length,0);
  assert.deepEqual(list('2026-12').map(r=>r.date),['2026-12-31']);
  assert.deepEqual(selectBankTransactions(s,{month:'2027-01'}).map(r=>r.bankAmount),[-23.4]);
  assert.equal(selectBankTransactions(s,{month:'2026-12'}).length,0);
  assert.equal(budgetActual(s,'2026-12','gezamenlijk','Kleding'),23.4);
  assert.equal(budgetActual(s,'2027-01','gezamenlijk','Kleding'),0);
  assert.equal(budgetActual(s,'2026-12','dion','Kleding'),0);
  const book=fixture({asOf:'2026-12-31'});
  Object.assign(book,{transactions:s.transactions,importSummaries:s.importSummaries,budgetDefaultsHistory:s.budgetDefaultsHistory});
  const recap=selectMonthRecap(book,{...options(book),month:'2026-12',now:new Date('2027-01-02T10:00Z'),primary:true});
  assert.equal(recap.actual.expense,2340);
  assert.equal(recap.budgets[0].used,2340);
});

test('F22 alleen een eenduidig tijdstip bij een kaartuitgave rond de maandwisseling',()=>{
  const s=state();
  const date=(description,amount=-10,bankDate='2027-01-01')=>u.classifyOriginal({description,amount,bankDate},s.accountProfiles[0]).processing.processingDate;
  for(const description of ['Google Pay Valutadatum: 31-12-2026 saldo per 31-12-2026','Datum: 31-12-2026 Tijd: 15:15',
    text+' Datum: 30-12-2026',text.replace('15:15','25:15'),text.replace('31-12','32-12'),text.replace('31-12','01-12')]){
    assert.equal(date(description),'2027-01-01');
  }
  assert.equal(date(text,10),'2027-01-01');
  assert.equal(date(text,-10,'2026-12-30'),'2026-12-30');
  assert.equal(date(text.replace('31-12','30-12'),-10,'2026-12-31'),'2026-12-31');
  assert.equal(date('Apple Pay Datum: 29-02-2024 Tijd: 23:59',-10,'2024-03-02'),'2024-02-29');
});

test('F22 gesplitste aankoop volgt één datum en een handmatige keuze blijft leidend',()=>{
  for(const manual of [true,false]){
    const s=state(),row=stage(s)(null).rows[0];
    row.processing.category='Kleding';
    row.processing.splits=[10,13.4].map((amount,i)=>({id:String(i),amount,transactionType:'uitgave',category:'Kleding',budgetOwner:'gezamenlijk'}));
    if(manual)row.processing.processingDate='2027-01-01';
    u.markExplicitlyApproved(row);
    materialize(s,[row]);
    assert.equal(sumTransactionEffects(s,'realExpense',{month:'2026-12'}),manual?0:23.4);
    assert.equal(sumTransactionEffects(s,'realExpense',{month:'2027-01'}),manual?23.4:0);
  }
});

test('F22 maandkeuze wijzigt de resterende reservering, houdt de bankstand gelijk',()=>{
  const {buildLiquidityInput}=require('../src/core/daily-liquidity.mjs');
  function project(date){
    const s=fixture({asOf:'2027-01-02'});
    s.budgetDefaultsHistory.gezamenlijk=state().budgetDefaultsHistory.gezamenlijk;
    const r=stage(s)(null).rows[0];
    r.processing.category='Kleding';
    if(date)r.processing.processingDate=date;
    u.markExplicitlyApproved(r);
    materialize(s,[r]);
    const input=buildLiquidityInput(s,{...options(s),endDate:'2027-02-04'});
    const pot=input.reservations.find(r=>r.type==='budget'&&r.month==='2027-01');
    return {balance:input.opening.balanceCents,reserved:pot.amountCents};
  }
  const dec=project(),jan=project('2027-01-01');
  assert.ok(Number.isInteger(dec.balance));
  assert.equal(dec.balance,jan.balance);
  assert.equal(dec.reserved-jan.reserved,2340);
});

test('F22 heropenen zet een persoonlijke aankoop terug in de bankmaand',()=>{
  const {reopenTransactionSource}=require('../src/core/transaction-processing.mjs');
  const s=state();
  Object.assign(s.meta,{book:'personal',bookOwner:'test-user',personalRole:'dion'});
  s.accountProfiles=[{id:'p',accountOwner:'dion'}];
  s.budgetDefaultsHistory.dion=structuredClone(s.budgetDefaultsHistory.gezamenlijk);
  const r=stage(s)(null).rows[0];
  r.processing.category='Kleding';
  u.markExplicitlyApproved(r);
  const batch=materialize(s,[r],'personal',{accountOwner:'dion',accountProfileId:'p'});
  assert.equal(budgetActual(s,'2026-12','dion','Kleding'),23.4);
  assert.equal(budgetActual(s,'2026-12','gezamenlijk','Kleding'),0);
  reopenTransactionSource(s,batch.id,r.id);
  const rows=selectAdministrativeBankTransactions(s,{account:'dion',month:'2027-01'});
  assert.equal(rows[0].processingStatus,'nakijken');
  assert.equal(rows[0].date,'2027-01-01');
  assert.equal(budgetActual(s,'2026-12','dion','Kleding'),0);
});
