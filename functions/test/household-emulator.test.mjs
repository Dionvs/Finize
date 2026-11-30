import {createChunkedCloudStore,cloudStateManifest} from '../../src/storage/cloud-chunks.mjs';
import {readBudgetSnapshot} from '../src/bank-profile.mjs';
import {buildCloudImportEnvelope} from '../../src/import/cloud-import-codec.mjs';
import {csvFileDigest} from '../../src/import/import-identity.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { householdAction } from '../src/household.mjs';
import { createEmulatorRecordTransport } from '../../src/storage/firestore-record-transport.mjs';
import {rehearseHouseholdBooks,restoreStagedHousehold,switchHouseholdRecovery} from '../scripts/rehearse-household-books.mjs';
import reference from '../../tests/fixtures/v113-financial-reference.json' with {type:'json'};
import fixtures from '../../tests/helpers/v117-p3-emulator.cjs';

test('Persoonlijke boeken, eenmalige uitnodigingen en twee leden in de Firestore-emulator', async t=>{
  const host=process.env.FIRESTORE_EMULATOR_HOST;
  assert.match(host || '',/^127\.0\.0\.1:\d+$/);
  const projectId=fixtures.projectId;
  const app=initializeApp({projectId},'household-test'),db=getFirestore(app);
  t.after(async()=>{await db.terminate();await deleteApp(app);});
  const people=['alex','bo','cam','dan','eve'].map(name=>({uid:name+'-'+crypto.randomUUID(),email:name+'@example.invalid',name,email_verified:true}));
  const auth={getUserByEmail:async email=>people.find(p=>p.email===email)};
  const action=(user,input,now)=>householdAction(db,auth,user,input,now);
  const [a,b,c,d,e]=people;
  const client=u=>createEmulatorRecordTransport({host,projectId,token:fixtures.token(u.email,u.uid)});
  const forbidden={code:'permission-denied'};
  await assert.rejects(action({...a,email_verified:false},{action:'create'}),{status:403});
  await action(a,{action:'profile'});
  await action(b,{action:'profile'});
  const privatePath='accounts/'+b.uid+'/budgetState/current';
  await client(b).commit([{path:privatePath,data:{syncVersion:1,commitId:'p',state:{salary:1000}}}]);
  const {householdId}=await action(a,{action:'create'});
  const joint='householdBooks/'+householdId+'/budgetState/current';
  await client(a).commit([{path:joint,data:{syncVersion:1,commitId:'j',state:{}}}]);
  await assert.rejects(()=>client(b).get(joint),forbidden);
  await assert.rejects(()=>client(b).commit([{path:'accounts/'+b.uid,data:{householdId}}]),forbidden);
  await action(a,{action:'invite',email:b.email});
  const inbox='accounts/'+b.uid+'/invitations/'+householdId;
  const {id}=(await client(b).get(inbox)).data;
  await assert.rejects(()=>client(c).get(inbox),forbidden);
  await assert.rejects(action(c,{action:'accept',id}),{status:403});
  const {token}=await action(a,{action:'invite'});
  const expired=await action(a,{action:'invite'},new Date('2020-01-01'));
  await assert.rejects(action(b,{action:'accept',token:expired.token}),{status:403});
  const race=await Promise.allSettled([action(b,{action:'accept',id}),action(c,{action:'accept',token})]);
  assert.equal(race.filter(result=>result.status==='fulfilled').length,1);
  const winner=race[0].status==='fulfilled'?b:c;
  assert.deepEqual((await client(winner).get(joint)).data.state,{});
  await assert.rejects(()=>client(a).get(privatePath),forbidden);
  assert.deepEqual((await client(b).get(privatePath)).data.state,{salary:1000});
  await assert.rejects(()=>client(d).get(joint),forbidden);
  await assert.rejects(action(d,{action:'accept',token}));
  await action(d,{action:'create'});
  const invite=await action(d,{action:'invite'});
  await action(e,{action:'profile'});
  await action(e,{action:'accept',token:invite.token});
  await assert.rejects(action(e,{action:'accept',token:invite.token}));
  await assert.rejects(()=>client(e).get(joint),forbidden);
  await assert.rejects(action(e,{action:'sharedMonth',month:'2026-11'}),{status:403});
  const profile=(await client(d).get('accounts/'+d.uid)).data;
  const member='households/'+profile.householdId+'/members/'+d.uid;
  const privateBook=structuredClone(reference.state);
  privateBook.meta.book='personal';
  await db.doc('accounts/'+d.uid+'/budgetState/current').set({state:privateBook});
  const ownMember=(await client(d).get(member)).data;
  await client(d).commit([{path:member,data:{...ownMember,sharePersonalTab:true,hiddenKpis:['income']}}]);
  const {view}=await action(e,{action:'sharedMonth',month:'2026-11'});
  assert(!Object.hasOwn(view,'income'));assert(!Object.hasOwn(view,'transactions'));assert(Object.hasOwn(view,'fixed'));
  await client(d).commit([{path:member,data:{...ownMember,sharePersonalTab:false,hiddenKpis:[]}}]);
  await assert.rejects(action(e,{action:'sharedMonth',month:'2026-11'}),{status:403});
});

test('Oude bron blijft herstelbaar, voorbereide boeken blijven privé, activering is herhaalbaar',async t=>{
  const host=process.env.FIRESTORE_EMULATOR_HOST;assert.match(host || '',/^127\.0\.0\.1:\d+$/);
  const app=initializeApp({projectId:fixtures.projectId},'migration-test'),db=getFirestore(app);
  t.after(async()=>{await db.terminate();await deleteApp(app);});
  const id='old-'+crypto.randomUUID(),home=db.collection('households').doc(id);
  const state=structuredClone(reference.state);
  const users=['dion','dara'].map(role=>({uid:role+id,email:role+id+'@example.invalid',role,displayName:role,householdId:id,sharePersonalTab:false,hiddenKpis:[]}));
  for(const user of users){
    await db.collection('accountLinks').doc(user.email).set({householdId:id,role:user.role,displayName:user.role});
    await home.collection('members').doc(user.uid).set(user);
  }
  await home.set({label:'proef'});
  const shape=JSON.parse(process.env.FINIZE_ASSIGNMENT_SHAPE||'{"proofs":["gezamenlijk"],"fixed":["dion"],"rules":[["I",["dion","dara","gezamenlijk"]],["H",["gezamenlijk"]]]}');
  const proofOwners=shape.proofs.map((role,index)=>['deleted-'+index,role]);
  const recognitionFromFixed=shape.fixed.map((role,index)=>['fixed-recognition-'+index,role]);
  const selectedRuleDestinations=shape.rules.map(([type,roles],index)=>[type+'|explicit-'+index,roles]);
  state.importDeletionProofs=proofOwners.map(([id])=>({id,lifecycle:'deleted',version:2,operationId:'old-delete'}));
  for(const proof of state.importDeletionProofs)await home.collection('imports').doc(proof.id).set(proof);
  state.bankImportRules=selectedRuleDestinations.filter(([key])=>key.startsWith('I|')).map(([key])=>({match:key.slice(2),category:'Overig'}));
  state.recognitionRules=[...recognitionFromFixed.map(([id])=>id),
    ...selectedRuleDestinations.filter(([key])=>key.startsWith('H|')).map(([key])=>key.slice(2))].map(id=>({id,text:id}));
  const approval={project:'financien-7dd43',backupReadTime:new Date(Date.now()+60000).toISOString(),assignments:{
    syncVersion:1,revision:state.meta.revision,proofOwners,recognitionFromFixed,selectedRuleDestinations,
    choices:{orphanSavings:'archive',unknownDeletions:'archive-if-unreferenced'}
  }};
  const source=home.collection('budgetState').doc('current');
  await source.set({syncVersion:1,commitId:'old',state});
  const csv='Datum;Omschrijving;Bedrag\n2026-10-03;Controle;-1,00';
  for(const row of state.importSummaries){
    const ref=home.collection('imports').doc(row.id);
    const {header,chunks}=buildCloudImportEnvelope({...row,rows:[{id:'csv-row'}],operationId:'source',originalCsv:csv,fileDigest:csvFileDigest(csv)});
    for(const chunk of chunks)await ref.collection('chunks').doc('source-0000').set(chunk);
    await ref.collection('chunks').doc('source-source-0').set({generation:'source',index:0,text:'beschadigd'});
    await ref.set(header);
  }
  const member=createEmulatorRecordTransport({host,token:fixtures.token(users[0].email,users[0].uid)});
  const run=(stageOnly,activateOnly=false)=>rehearseHouseholdBooks(db,id,{throughMonth:'2026-12',stageOnly,activateOnly,approval});
  const recordControl=home.collection('financialStorage').doc('current');
  await recordControl.set({epoch:'untouched'});
  await assert.rejects(rehearseHouseholdBooks(db,id,{throughMonth:'2026-12',preflightOnly:true,approval}),/recordopslag/);
  await assert.rejects(run(true),/recordopslag/);
  assert.deepEqual((await member.get(source.path)).data.state,state);
  assert.equal((await db.doc('bookMigrations/'+id).get()).exists,false);
  await recordControl.delete();
  await assert.rejects(run(true),/CSV-controlecode/);
  assert.deepEqual((await member.get(source.path)).data.state,state);
  for(const row of state.importSummaries)await home.collection('imports').doc(row.id).collection('chunks').doc('source-source-0').update({text:csv});
  assert.equal((await rehearseHouseholdBooks(db,id,{throughMonth:'2026-12',preflightOnly:true,approval})).phase,'verified');
  assert.equal((await run(true)).phase,'preparing');
  await assert.rejects(()=>member.get(source.path),{code:'permission-denied'});
  await assert.rejects(()=>member.get('accounts/'+users[0].uid+'/budgetState/current'),{code:'permission-denied'});
  await assert.rejects(restoreStagedHousehold(db,id),/opdracht wijkt af/);
  await restoreStagedHousehold(db,id,{approval});
  assert.deepEqual((await member.get(source.path)).data.state,state);
  await assert.rejects(run(false,true),/Bereid/);
  await run(true);const complete=await run(false,true);
  assert.equal(complete.phase,'active');assert.deepEqual((await run(false,true)).checked,complete.checked);
  for(const [role,root] of [['gezamenlijk','householdBooks/'+id],...users.map(u=>[u.role,'accounts/'+u.uid])]){
    const book=await readBudgetSnapshot(db.doc(root+'/budgetState/current'));
    const expectedProofs=proofOwners.filter(([,owner])=>owner===role).map(([key])=>key);
    assert.deepEqual(book.importDeletionProofs.map(r=>r.id),expectedProofs);
    for(const key of expectedProofs)assert.equal((await db.doc(root+'/imports/'+key).get()).data().accountOwner,role);
    assert.deepEqual(book.bankImportRules.map(row=>row.match),
      selectedRuleDestinations.filter(([key,owners])=>key.startsWith('I|')&&owners.includes(role)).map(([key])=>key.slice(2)));
    assert.deepEqual(book.recognitionRules.map(row=>row.text),[
      ...recognitionFromFixed.filter(([,owner])=>owner===role).map(([key])=>key),
      ...selectedRuleDestinations.filter(([key,owners])=>key.startsWith('H|')&&owners.includes(role)).map(([key])=>key.slice(2))
    ]);
  }
  assert.deepEqual((await source.get()).data().state,state);
  assert.equal((await member.get('householdBooks/'+id+'/budgetState/current')).data.syncVersion,1);
  assert.equal((await member.get('accounts/'+users[0].uid+'/budgetState/current')).data.syncVersion,1);
  await assert.rejects(()=>member.get('accounts/'+users[1].uid+'/budgetState/current'),{code:'permission-denied'});
  await assert.rejects(()=>member.get(source.path),{code:'permission-denied'});
  const personalPath='accounts/'+users[0].uid+'/budgetState/current';
  const personalRef=db.doc(personalPath);
  const saved=await personalRef.get();
  const accountRef=db.collection('accounts').doc(users[0].uid);
  await accountRef.update({displayName:'Nieuwe naam na activering'});
  const savedProfile=(await accountRef.get()).data();
  const approved={id:'post-activation',source:'manual',accountContext:'dion',financialFor:'dion',
    date:'2026-11-07',amount:1.23,transactionType:'uitgave',processingStatus:'goedgekeurd'};
  const revised=await readBudgetSnapshot(personalRef);
  revised.transactions.push(approved);
  revised.meta.revision++;
  const cloud=createChunkedCloudStore({
    doc:(db,key)=>db.doc(key),
    getDocFromServer:async ref=>{const snap=await ref.get();return {exists:()=>snap.exists,data:()=>snap.data()};},
    setDoc:(ref,data)=>ref.set(data),updateDoc:(ref,data)=>ref.update(data)
  },db,personalRef);
  const descriptor=await cloud.prepare(revised,'after-activation');
  await personalRef.set(cloudStateManifest(descriptor,{syncVersion:2,commitId:'after-activation',updatedAt:'2026-11-07',updatedBy:users[0].uid}));
  assert.equal(await switchHouseholdRecovery(db,id,{approval}),'rolled-back');
  assert.deepEqual((await member.get(source.path)).data.state,state);
  await assert.rejects(()=>member.get(personalPath),{code:'permission-denied'});
  await assert.rejects(()=>member.commit([{path:source.path,data:{syncVersion:2,commitId:'paused',state}}]),{code:'permission-denied'});
  assert.deepEqual((await readBudgetSnapshot(personalRef)).transactions.at(-1),approved);
  assert.equal(await switchHouseholdRecovery(db,id,{resume:true,approval}),'active');
  assert.equal((await member.get(personalPath)).data.syncVersion,2);
  assert.deepEqual(await readBudgetSnapshot(personalRef),revised);
  assert.notEqual(saved.data().activeGeneration,(await personalRef.get()).data().activeGeneration);
  assert.deepEqual((await accountRef.get()).data(),savedProfile);
  assert.equal((await db.collection('accountLinks').doc(users[0].email).get()).data().bookUid,users[0].uid);
});
