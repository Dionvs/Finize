const {test}=require('node:test'),assert=require('node:assert/strict');
const {splitHouseholdBooks}=require('../scripts/split-household-books.mjs');
const ref=require('./fixtures/v113-financial-reference.json');
const {financialForecastForMonth}=require('../src/core/transaction-engine.mjs');

test('Bestaande referentiemaanden, rollen, rekening-ID en originele import blijven herleidbaar',()=>{
  const source=structuredClone(ref.state);
  const goal={id:'p-goal',naam:'Privédoel',algespaard:25};
  source.spaardoelen.dara=[goal];source.savingsGoalLedger.push({id:'p-opening',goalId:goal.id,effectiveAmount:25,active:true,source:'legacy-opening'});
  const original=structuredClone(source);
  const options={uids:{dion:'first',dara:'second'},householdId:'historisch',imports:source.importSummaries,throughMonth:'2026-12'};
  const result=splitHouseholdBooks(source,options),{books,batches}=result;
  assert.deepEqual(result,splitHouseholdBooks(source,options));
  assert.deepEqual(source,original);assert.deepEqual(result.checked,['2026-08','2026-09','2026-10','2026-11','2026-12']);
  assert.deepEqual(books.gezamenlijk.monthRecords,{});
  assert.deepEqual(batches.gezamenlijk,source.importSummaries);assert.deepEqual(books.gezamenlijk.transactions,source.transactions);
  assert.deepEqual(books.dara.spaardoelen.dara,[goal]);assert(!JSON.stringify(books.gezamenlijk).includes('Privédoel'));
  assert.deepEqual(books.dara.savingsGoalLedger.map(r=>r.id),['p-opening']);
  const joint=financialForecastForMonth(books.gezamenlijk,'2026-10');
  assert.equal(joint.owners.dion.allowance,ref.forecast.owners.dion.allowance);
  assert.equal(joint.owners.dara.allowance,ref.forecast.owners.dara.allowance);
  const ambiguous=structuredClone(source);delete ambiguous.accountProfiles[0].accountOwner;
  assert.throws(()=>splitHouseholdBooks(ambiguous,options),/accountProfiles/);
  assert.throws(()=>splitHouseholdBooks(source,{...options,imports:[]}),/ontbrekende import/);
});


test('Alleen saldo-evidence uit afsluitingen en de bevoegde kant van een koppeling gaan mee',()=>{
  const source=structuredClone(ref.state);
  source.monthRecords['2026-09']={status:'afgesloten',activeClosureId:'historic',
    closureHistory:[{id:'historic',financialSnapshot:{comment:'verouderde snapshot'},
      accountControl:{dion:{actualBalance:1.23,administrativeEnd:1.23}}}]};
  source.monthRecords['2026-10']={status:'open',reopenedAt:'2026-11-01',closureHistory:[]};
  source.transactions.push({id:'local-side',source:'manual',accountContext:'dion',financialFor:'dion',
    date:'2026-10-02',transactionType:'interne-overboeking',amount:10,accountDelta:10,processingStatus:'goedgekeurd'});
  const own='local-side',shared=source.transactions[0].id;
  source.internalTransferPairs.push({id:'historic-pair',status:'voorgesteld',transactionIds:[own,shared]});
  const {books}=splitHouseholdBooks(source,{uids:{dion:'first',dara:'second'},householdId:'historisch',
    imports:source.importSummaries,throughMonth:'2026-12'});
  assert.deepEqual(books.dion.accountSettings.dion.historicalBalances,[{month:'2026-09',actualBalance:1.23,administrativeEnd:1.23}]);
  assert.deepEqual(books.gezamenlijk.monthRecords,{});
  assert.deepEqual(books.dion.internalTransferPairs.at(-1).transactionIds,[own]);
  assert.deepEqual(books.gezamenlijk.internalTransferPairs.at(-1).transactionIds,[shared]);
  assert(!JSON.stringify(books.gezamenlijk).includes('verouderde snapshot'));
});


test('Eerder gezamenlijk gelaten privéontvangsten bewaren het maandtotaal zonder bankbron te delen',()=>{
  const source=structuredClone(ref.state);
  const privateReceipt={id:'retained',description:'persoonlijke details',source:'manual',date:'2026-10-03',
    accountContext:'dion',financialFor:'dion',transactionType:'vergoeding',amount:39.86,processingStatus:'goedgekeurd',
    meetellenVoorVerdeling:false};
  const allowanceReceipt={...privateReceipt,id:'already-received',transactionType:'maandelijkse-bijdrage',amount:50,accountDelta:50};
  source.transactions.push(privateReceipt,allowanceReceipt);
  const {books}=splitHouseholdBooks(source,{uids:{dion:'first',dara:'second'},householdId:'historisch',
    imports:source.importSummaries,throughMonth:'2026-12'});
  const previous=financialForecastForMonth(source,'2026-10');
  const joint=financialForecastForMonth(books.gezamenlijk,'2026-10');
  const personal=financialForecastForMonth(books.dion,'2026-10',{personalAllowance:joint.owners.dion.allowance});
  assert.equal(joint.owners.gezamenlijk.available,previous.owners.gezamenlijk.available);
  assert.equal(personal.owners.dion.available,previous.owners.dion.available);
  assert.equal(books.gezamenlijk.planning.verdeling.legacyRetainedIncomeByMonth['2026-10'],39.86);
  assert(!JSON.stringify(books.gezamenlijk).includes(privateReceipt.description));
  assert(books.dion.transactions.some(row=>row.id===privateReceipt.id && row.amount===39.86));
  assert.equal(financialForecastForMonth(books.gezamenlijk,'2027-01').allowanceBasis.retainedJointIncome,undefined);
});
