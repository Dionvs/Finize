import {FieldValue} from 'firebase-admin/firestore';
import {isDeepStrictEqual} from 'node:util';
import {splitHouseholdBooks} from '../../scripts/split-household-books.mjs';
import {createChunkedCloudStore,cloudStateManifest} from '../../src/storage/cloud-chunks.mjs';
import {readBudgetSnapshot} from '../src/bank-profile.mjs';
import {applyApprovedAssignments,assignmentHash} from './household-migration-assignments.mjs';
import {assertProviderRestartParent} from '../../src/import/bank-import-generation.mjs';
import {readImportChunks} from '../../src/import/cloud-import-codec.mjs';

const fail=message=>{throw new Error(message);};
export const productionProject='financien-7dd43';
const isLocal=db=>/^demo-/.test(db.projectId)&&/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||'');
function checkEnvironment(db,approval) {
  if(isLocal(db))return;
  if(db.projectId!==productionProject||process.env.FIRESTORE_EMULATOR_HOST||
      approval?.project!==productionProject||!approval.backupReadTime||!Number.isFinite(Date.parse(approval.backupReadTime))||
      !Number.isSafeInteger(approval.assignments?.syncVersion)||approval.assignments.syncVersion<1)
    fail('Productie vereist de verzegelde back-up en toewijzingen voor dit project.');
}
function requireMarkerApproval(marker,approval) {
  if((marker?.assignmentHash||null)!==(approval?assignmentHash(approval):null))
    fail('De opdracht wijkt af van de voorbereide migratie.');
}
const adminSdk={doc:(db,path)=>db.doc(path), getDocFromServer:async ref=>{
  const snap=await ref.get();return {exists:()=>snap.exists,data:()=>snap.data()};
},setDoc:(ref,data)=>ref.set(data),updateDoc:(ref,data)=>ref.update(data)};

// Keep original generations and CSV parts intact. The migration document freezes old
// clients. Accounts become members and gain access to staged books in one commit.
export async function rehearseHouseholdBooks(db,householdId,{throughMonth,stageOnly=false,preflightOnly=false,activateOnly=false,approval}={}){
  checkEnvironment(db,approval);
  const home=db.collection('households').doc(householdId),marker=db.collection('bookMigrations').doc(householdId);
  const pointer=home.collection('budgetState').doc('current');
  const memberDocs=(await home.collection('members').get()).docs;
  const members=memberDocs.map(doc=>doc.data());
  if(members.length!==2 || !['dion','dara'].every(role=>members.some(m=>m.role===role && m.householdId===householdId && m.uid && m.email)))fail('Beide bestaande leden en rollen zijn vereist.');
  const uids=Object.fromEntries(members.map(m=>[m.role,m.uid]));
  const roots={gezamenlijk:db.collection('householdBooks').doc(householdId),dion:db.collection('accounts').doc(uids.dion),dara:db.collection('accounts').doc(uids.dara)};
  const previous=(await marker.get()).data();
  if(previous)requireMarkerApproval(previous,approval);
  if(previous?.phase==='active')return previous;
  if(activateOnly&&previous?.phase!=='preparing')fail('Bereid het huishouden voor voordat je activeert.');
  if(previous && previous.phase!=='preparing')fail('De bestaande repetitie moet eerst worden hersteld of hervat.');
  const recordControl=home.collection('financialStorage').doc('current');
  const requireSnapshotSource=control=>{
    if(control.exists)fail('Deze bron gebruikt recordopslag. Omzetting van dit opslagformaat is niet vrijgegeven.');
  };
  requireSnapshotSource(await recordControl.get());
  const sourceVersion=await pointer.get();
  const source=await readBudgetSnapshot(pointer);
  if(!source || !(await pointer.get()).updateTime?.isEqual(sourceVersion.updateTime))fail('De volledige bronadministratie is niet stabiel.');
  const originals=(await home.collection('imports').get()).docs;
  if(approval&&(sourceVersion.data()?.syncVersion!==approval.assignments.syncVersion||
      [sourceVersion,...originals,...memberDocs].some(doc=>!doc.updateTime||doc.updateTime.toMillis()>Date.parse(approval.backupReadTime))))
    fail('Brongegevens zijn sinds de beveiligde back-up gewijzigd.');
  const imports=new Map();
  for(const original of originals){
    const header={...original.data(),id:original.id};
    const chunks=(await original.ref.collection('chunks').get()).docs;
    const byId=new Map(chunks.map(row=>[row.id,row.data()]));
    if(header.lifecycle!=='deleted'){
      if(header.chunkCount!==undefined)await readImportChunks(header,original.id,key=>byId.get(key));
      else if(!Array.isArray(header.rows) || chunks.length)fail('De oorspronkelijke import is onvolledig.');
    }
    imports.set(original.id,{header,chunks});
  }
  const sourceHeaders=[...imports.values()].map(entry=>entry.header);
  const planned=approval?applyApprovedAssignments(source,sourceHeaders,approval.assignments):{input:source,headers:sourceHeaders};
  const {books,batches,checked,archiveOnly}=splitHouseholdBooks(planned.input,{uids,householdId,imports:planned.headers,throughMonth});
  for(const [role,headers] of Object.entries(batches)){
    for(const header of headers){
      if(!header.providerRestartFrom)continue;
      const parent=header.providerRestartFrom;
      assertProviderRestartParent(parent,headers.find(row=>row.id===parent.id));
      assertProviderRestartParent(parent,books[role].importDeletionProofs.find(row=>row.id===parent.id));
    }
  }
  async function checkSource(tx){
    if(!(await tx.get(pointer)).updateTime?.isEqual(sourceVersion.updateTime))fail('Bronversie is na controle gewijzigd.');
    const latestImports=(await tx.get(home.collection('imports'))).docs;
    if(latestImports.length!==originals.length||latestImports.some((doc,index)=>doc.id!==originals[index].id||!doc.updateTime.isEqual(originals[index].updateTime)))
      fail('Een import is na controle gewijzigd.');
    requireSnapshotSource(await tx.get(recordControl));
  }
  if(preflightOnly)return {phase:'verified',checked,archiveOnly};
  const phase=await db.runTransaction(async tx=>{
    const existing=(await tx.get(marker)).data();
    if(existing)requireMarkerApproval(existing,approval);
    if(existing?.phase==='active')return existing.phase;
    if(existing && (existing.phase!=='preparing' || !isDeepStrictEqual(existing.uids,uids) || existing.throughMonth!==throughMonth))
      fail('De eerdere repetitie heeft een andere bron.');
    await checkSource(tx);
    if(existing)return existing.phase;
    for(const ref of Object.values(roots)){
      if((await tx.get(ref)).exists || (await tx.get(ref.collection('budgetState').doc('current'))).exists)fail('Een doeladministratie is al in gebruik.');
    }
    for(const member of members){
      const link=(await tx.get(db.collection('accountLinks').doc(member.email.toLowerCase()))).data();
      if(link?.householdId!==householdId || link.role!==member.role)fail('De bestaande koppeling wijkt af.');
    }
    tx.create(marker,{phase:'preparing',uids,throughMonth,...(approval?{
      assignmentHash:assignmentHash(approval),
      activationNotBefore:isLocal(db)?0:Date.now()+180000
    }:{})});
    return 'preparing';
  });
  if(phase==='active')return {phase,...(await marker.get()).data()};
  for(const [role,book] of Object.entries(books)){
    const ref=roots[role].collection('budgetState').doc('current');
    const store=createChunkedCloudStore(adminSdk,db,ref);
    const generation='household-split-v1';
    if(!(await ref.get()).exists){
      if(activateOnly)fail('De voorbereide administratie ontbreekt.');
      const descriptor=await store.prepare(book,generation);
      await ref.create(cloudStateManifest(descriptor,{syncVersion:1,commitId:generation,updatedAt:source.meta.updatedAt || '',updatedBy:'migration'}));
    }
    if(!isDeepStrictEqual(await readBudgetSnapshot(ref),book))fail('Controle van de opgeslagen administratie is mislukt.');
    for(const header of batches[role]){
      const {chunks}=imports.get(header.id);
      const target=roots[role].collection('imports').doc(header.id);
      for(const chunk of chunks){
        const child=target.collection('chunks').doc(chunk.id);
        if(!activateOnly)await child.set(chunk.data());
        if(!isDeepStrictEqual((await child.get()).data(),chunk.data()))fail('Controle van een importdeel is mislukt.');
      }
      const migrated={...header,householdId:role==='gezamenlijk'?'household:'+householdId:'account:'+uids[role]};
      if(!activateOnly)await target.set(migrated);
      if(!isDeepStrictEqual((await target.get()).data(),migrated))fail('Controle van een import is mislukt.');
      if(migrated.lifecycle!=='deleted' && migrated.chunkCount!==undefined){
        await readImportChunks(migrated,header.id,async key=>(await target.collection('chunks').doc(key).get()).data());
      }
    }
  }
  if(stageOnly)return {phase:'preparing',checked,archiveOnly,activationNotBefore:(await marker.get()).data()?.activationNotBefore};
  await db.runTransaction(async tx=>{
    const state=(await tx.get(marker)).data();
    requireMarkerApproval(state,approval);
    if(state.phase==='active')return;
    if(state.phase!=='preparing')fail('De migratie is intussen gewijzigd.');
    if(state.activationNotBefore>Date.now())fail('De bankfunctie heeft nog tijd nodig om lopende verzoeken af te ronden.');
    await checkSource(tx);
    const latest=await Promise.all(memberDocs.map(member=>tx.get(member.ref)));
    const links=await Promise.all(members.map(member=>tx.get(db.collection('accountLinks').doc(member.email.toLowerCase()))));
    if(latest.some((doc,index)=>!doc.updateTime?.isEqual(memberDocs[index].updateTime))||
      links.some((link,index)=>link.data()?.householdId!==householdId||link.data()?.role!==members[index].role||link.data()?.bookUid))
      fail('Leden of accountkoppelingen zijn gewijzigd.');
    for(const snap of latest){
      const m=snap.data();
      if(!m || uids[m.role]!==m.uid)fail('De oorspronkelijke leden zijn gewijzigd.');
      tx.create(roots[m.role],{householdId,role:m.role,displayName:m.displayName,bankAccess:true});
      tx.update(snap.ref,{fromMonth:'0000-01'});
      tx.update(db.collection('accountLinks').doc(m.email.toLowerCase()),{bookUid:m.uid});
    }
    tx.set(home,{members:[uids.dion,uids.dara],fromMonth:'0000-01'},{merge:true});
    tx.update(marker,{phase:'active',checked,archiveOnly});
  });
  return {phase:'active',checked,archiveOnly};
}

// Source remains intact. Only a rehearsal that never activated may be rolled back.
export async function restoreStagedHousehold(db,id,{approval}={}){
  checkEnvironment(db,approval);
  const ref=db.collection('bookMigrations').doc(id);
  const marker=await db.runTransaction(async tx=>{
    const value=(await tx.get(ref)).data();
    requireMarkerApproval(value,approval);
    if(!['preparing','restoring'].includes(value?.phase))fail('Alleen een ongeactiveerde proef kan worden hersteld.');
    tx.update(ref,{phase:'restoring'});
    return value;
  });
  const targets=[db.collection('householdBooks').doc(id),...Object.values(marker.uids).map(uid=>db.collection('accounts').doc(uid))];
  for(const target of targets){
    if((await target.get()).exists)fail('Een doeladministratie is in gebruik.');
  }
  for(const target of targets){
    await db.recursiveDelete(target.collection('budgetState'));
    await db.recursiveDelete(target.collection('imports'));
  }
  await ref.delete();
}


// Emergency read-only recovery. The split books and every committed change remain
// in place. Resuming switches access back to those same books without copying them.
export async function switchHouseholdRecovery(db,householdId,{resume=false,approval}={}){
  checkEnvironment(db,approval);
  const home=db.collection('households').doc(householdId);
  const marker=db.collection('bookMigrations').doc(householdId);
  return db.runTransaction(async tx=>{
    const migration=(await tx.get(marker)).data();
    requireMarkerApproval(migration,approval);
    const next=resume?'active':'rolled-back';
    if(migration?.phase===next)return next;
    if(migration?.phase!==(resume?'rolled-back':'active'))fail('Deze repetitie kan hier niet worden omgeschakeld.');
    const members=await Promise.all(Object.entries(migration.uids).map(async ([role,uid])=>{
      const member=(await tx.get(home.collection('members').doc(uid))).data();
      if(member?.role!==role || member.householdId!==householdId)fail('De oorspronkelijke leden zijn gewijzigd.');
      const profile=db.collection('accounts').doc(uid);
      const link=db.collection('accountLinks').doc(member.email.toLowerCase());
      const [profileData,linkData]=await Promise.all([tx.get(profile),tx.get(link)]);
      if(profileData.exists===resume || linkData.data()?.householdId!==householdId || linkData.data()?.role!==role)
        fail('De profiel- of bankkoppeling is intussen gewijzigd.');
      const account=resume?migration.profiles?.[uid]:profileData.data();
      if(account?.householdId!==householdId || account?.role!==role)fail('Het originele accountprofiel ontbreekt.');
      return {member,profile,link,account};
    }));
    for(const {member,profile,link,account} of members){
      if(resume)tx.create(profile,account);
      else tx.delete(profile);
      tx.update(link,{bookUid:resume?member.uid:FieldValue.delete()});
    }
    const profiles=resume?FieldValue.delete():Object.fromEntries(members.map(({member,account})=>[member.uid,account]));
    tx.update(marker,{phase:next,profiles});
    return next;
  });
}
