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
  assert.deepEqual(books.gezamenlijk.monthRecords,source.monthRecords);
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
