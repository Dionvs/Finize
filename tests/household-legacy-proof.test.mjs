import assert from 'node:assert/strict';
import test from 'node:test';
import {householdAction} from '../functions/src/household.mjs';

test('Oud lokaal bewijs bevestigt alleen eigen en gezamenlijke importontvangsten',async()=>{
  const dion={uid:'dion',email:'dion@example.invalid',email_verified:true};
  const sourceHash='a'.repeat(64);
  const sameReceipt={version:3,operationId:'final-operation'};
  const docs=new Map(Object.entries({
    'accounts/dion':{role:'dion',householdId:'house',bankAccess:true},
    'accountLinks/dion@example.invalid':{role:'dion',householdId:'house',bookUid:dion.uid},
    'bookMigrations/house':{phase:'active',uids:{dion:dion.uid,dara:'dara'}},
    'households/house/budgetState/current':{totalSha256:sourceHash},
    'accounts/dion/imports/own':sameReceipt,
    'accounts/dara/imports/private-partner':sameReceipt,
    'householdBooks/house/imports/shared':sameReceipt,
    'householdBooks/house/imports/deleted':{lifecycle:'deleted'}
  }));
  const ref=(path='')=>({
    path,collection:name=>ref(path+name+'/'),doc:(id='new')=>ref(path+id+'/')
  });
  const db={
    collection:ref().collection,
    runTransaction:callback=>callback({get:async reference=>{
      const key=reference.path.slice(0,-1);
      return {data:()=>docs.get(key),exists:docs.has(key)};
    }})
  };
  const request={action:'legacyLocalProof',imports:[
    ...['own','private-partner','shared','deleted'].map(id=>({id,...sameReceipt})),
    {id:'shared',...sameReceipt,operationId:'older-operation'}
  ]};
  assert.deepEqual(await householdAction(db,{},dion,request),{financialHash:sourceHash,matchedImports:[0,2,3]});
  await assert.rejects(householdAction(db,{},dion,{...request,imports:[{id:'../own'}]}),{status:400});
  docs.set('accounts/dion',{role:'dion',householdId:'house',bankAccess:false});
  await assert.rejects(householdAction(db,{},dion,request),{status:403});
});
