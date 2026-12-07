const { test, expect } = require('@playwright/test');

test('a projection and a proven empty workset reopen with no canonical hydrate', async ({page}) => {
  await page.goto('/src/storage/financial-projections.mjs');
  const result = await page.evaluate(async () => {
    const {createHouseholdStore} = await import('/src/storage/household-store.mjs');
    const scope = 'synthetic-projection';
    const store = createHouseholdStore(scope);
    const state = {
      meta: {schemaVersion: 11, revision: 1},
      transactions: [
        {id: 'december', date: '2026-12-03', amount: -20},
        {id: 'november', date: '2026-11-15', amount: -50}
      ]
    };
    await store.commit(state, {operationId: 'original', queueCloud: false});
    const basis = await store.projections.getBasis();
    const key = {scope, accountProfileId: 'synthetic-account', month: '2026-12', kind: 'actuals', variant: 'test'};
    const january = {...key, month: '2027-01'};
    const make = async key => store.projections.saveProjection({
      key, result: {outgoingCents: key.month === '2026-12' ? 2000 : 0},
      filters: [{collection: 'transactions', months: [key.month], workset: true}]
    }, basis);
    const saved = await make(key);
    const savedEmpty = await make(january);
    const cold = createHouseholdStore(scope);
    const coldResult = await cold.projections.readProjection(key);
    const december = await cold.projections.readWorkset(key);
    const empty = await cold.projections.readWorkset(january);
    const absent = await cold.projections.readWorkset({...key, month:'2027-02'});
    const canonicalInventoryUnloaded = cold.head === null;
    await store.commit({...state, meta: {...state.meta, revision: 2},
      transactions: state.transactions.slice(1)}, {operationId: 'remove', queueCloud: false});
    const after = await cold.projections.readProjection(key);
    const untouched = await cold.projections.readWorkset(january);
    const lateSave = await make(key);
    return {saved, savedEmpty, coldResult, ids: december.records?.map(row => row.recordId), empty,
      absent, canonicalInventoryUnloaded, after, untouched, lateSave};
  });
  expect(result.saved).toBe('stored');
  expect(result.savedEmpty).toBe('stored');
  expect(result.coldResult).toMatchObject({status: 'verified', result: {outgoingCents: 2000}});
  expect(result.ids).toEqual(['december']);
  expect(result.empty).toMatchObject({status: 'verified', result: {outgoingCents: 0}, records: []});
  expect(result.absent.status).toBe('missing');
  expect(result.canonicalInventoryUnloaded).toBe(true);
  expect(result.after.status).toBe('stale');
  expect(result.untouched).toMatchObject({status: 'verified', records: []});
  expect(result.lateSave).toBe('retry');
});
