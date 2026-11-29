import {FieldValue} from 'firebase-admin/firestore';
import {isDeepStrictEqual} from 'node:util';
import {splitHouseholdBooks} from '../../scripts/split-household-books.mjs';
import {createChunkedCloudStore,cloudStateManifest} from '../../src/storage/cloud-chunks.mjs';
import {readBudgetSnapshot} from '../src/bank-profile.mjs';
import {readImportChunks} from '../../src/import/cloud-import-codec.mjs';

const fail=message=>{throw new Error(message);};
const requireLocal=db=>{
  if(!/^demo-/.test(db.projectId) || !/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ''))fail('Deze repetitie vereist een lokale Firebase-emulator.');
};
const adminSdk={doc:(db,path)=>db.doc(path), getDocFromServer:async ref=>{
  const snap=await ref.get();return {exists:()=>snap.exists,data:()=>snap.data()};
},setDoc:(ref,data)=>ref.set(data),updateDoc:(ref,data)=>ref.update(data)};

// Keep original generations and CSV parts intact. The migration document freezes old
// clients. Accounts become members and gain access to staged books in one commit.
export async function rehearseHouseholdBooks(db,householdId,{throughMonth,stageOnly=false,preflightOnly=false}){
  requireLocal(db);
  const home=db.collection('households').doc(householdId),marker=db.collection('bookMigrations').doc(householdId);
  const pointer=home.collection('budgetState').doc('current');
  const members=(await home.collection('members').get()).docs.map(doc=>doc.data());
  if(members.length!==2 || !['dion','dara'].every(role=>members.some(m=>m.role===role && m.householdId===householdId && m.uid && m.email)))fail('Beide bestaande leden en rollen zijn vereist.');
  const uids=Object.fromEntries(members.map(m=>[m.role,m.uid]));
  const roots={gezamenlijk:db.collection('householdBooks').doc(householdId),dion:db.collection('accounts').doc(uids.dion),dara:db.collection('accounts').doc(uids.dara)};
  const previous=(await marker.get()).data();
  if(previous?.phase==='active')return previous;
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
  const {books,batches,checked,archiveOnly}=splitHouseholdBooks(source,{uids,householdId,imports:[...imports.values()].map(entry=>entry.header),throughMonth});
  if(preflightOnly)return {phase:'verified',checked,archiveOnly};
  const phase=await db.runTransaction(async tx=>{
    const existing=(await tx.get(marker)).data();
    if(existing?.phase==='active')return existing.phase;
    if(existing && (existing.phase!=='preparing' || !isDeepStrictEqual(existing.uids,uids) || existing.throughMonth!==throughMonth))
      fail('De eerdere repetitie heeft een andere bron.');
    if(!(await tx.get(pointer)).updateTime?.isEqual(sourceVersion.updateTime))fail('Bronversie is na controle gewijzigd.');
    const latestImports=(await tx.get(home.collection('imports'))).docs;
    if(latestImports.length!==originals.length || latestImports.some((doc,index)=>doc.id!==originals[index].id || !doc.updateTime.isEqual(originals[index].updateTime)))
      fail('Een import is na controle gewijzigd.');
    requireSnapshotSource(await tx.get(recordControl));
    if(existing)return existing.phase;
    for(const ref of Object.values(roots)){
      if((await tx.get(ref)).exists || (await tx.get(ref.collection('budgetState').doc('current'))).exists)fail('Een doeladministratie is al in gebruik.');
    }
    for(const member of members){
      const link=(await tx.get(db.collection('accountLinks').doc(member.email.toLowerCase()))).data();
      if(link?.householdId!==householdId || link.role!==member.role)fail('De bestaande koppeling wijkt af.');
    }
    tx.create(marker,{phase:'preparing',uids,throughMonth});
    return 'preparing';
  });
  if(phase==='active')return {phase,...(await marker.get()).data()};
  for(const [role,book] of Object.entries(books)){
    const ref=roots[role].collection('budgetState').doc('current');
    const store=createChunkedCloudStore(adminSdk,db,ref);
    const generation='household-split-v1';
    if(!(await ref.get()).exists){
      const descriptor=await store.prepare(book,generation);
      await ref.create(cloudStateManifest(descriptor,{syncVersion:1,commitId:generation,updatedAt:source.meta.updatedAt || '',updatedBy:'migration'}));
    }
    if(!isDeepStrictEqual(await readBudgetSnapshot(ref),book))fail('Controle van de opgeslagen administratie is mislukt.');
    for(const header of batches[role]){
      const {header:sourceHeader,chunks}=imports.get(header.id);
      const target=roots[role].collection('imports').doc(header.id);
      for(const chunk of chunks){
        const child=target.collection('chunks').doc(chunk.id);
        await child.set(chunk.data());
        if(!isDeepStrictEqual((await child.get()).data(),chunk.data()))fail('Controle van een importdeel is mislukt.');
      }
      const migrated={...sourceHeader,householdId:role==='gezamenlijk'?'household:'+householdId:'account:'+uids[role]};
      await target.set(migrated);
      if(!isDeepStrictEqual((await target.get()).data(),migrated))fail('Controle van een import is mislukt.');
      if(migrated.lifecycle!=='deleted' && migrated.chunkCount!==undefined){
        await readImportChunks(migrated,header.id,async key=>(await target.collection('chunks').doc(key).get()).data());
      }
    }
  }
  if(stageOnly)return {phase:'preparing',checked,archiveOnly};
  await db.runTransaction(async tx=>{
    const state=(await tx.get(marker)).data();
    if(state.phase==='active')return;
    if(state.phase!=='preparing')fail('De migratie is intussen gewijzigd.');
    const latest=await Promise.all(members.map(m=>tx.get(home.collection('members').doc(m.uid))));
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
export async function restoreStagedHousehold(db,id){
  requireLocal(db);
  const ref=db.collection('bookMigrations').doc(id);
  const marker=await db.runTransaction(async tx=>{
    const value=(await tx.get(ref)).data();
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
export async function switchHouseholdRecovery(db,householdId,{resume=false}={}){
  requireLocal(db);
  const home=db.collection('households').doc(householdId);
  const marker=db.collection('bookMigrations').doc(householdId);
  return db.runTransaction(async tx=>{
    const migration=(await tx.get(marker)).data();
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
