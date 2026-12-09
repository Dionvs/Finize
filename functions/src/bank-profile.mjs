import { CLOUD_STATE_FORMAT, cloudManifestIdentity, decodeCloudState } from '../shared/cloud-chunks.mjs';
import { digest } from './bank-registry.mjs';

const fail=(code,status=503)=>{throw Object.assign(new Error(code),{code,status});};
// The same native profile reader is used by HTTP authorization and the admin CLI.
export async function readBudgetSnapshot(current) {
  const first=await current.get(),pointer=first.data();
  if(!pointer)return null;
  let state=pointer.state;
  if(pointer.stateFormat==='finize-json-chunks-v1') {
    const generation=current.collection('generations').doc(pointer.activeGeneration),descriptor=(await generation.get()).data();
    if(!Number.isSafeInteger(descriptor?.chunkCount)||descriptor.chunkCount<1||descriptor.chunkCount>10000)fail('storage-unavailable');
    const chunks=await generation.collection('chunks').get();
    state=await decodeCloudState(pointer,descriptor,chunks.docs.map(doc=>doc.data()).sort((a,b)=>a.sequence-b.sequence));
  }else if(pointer.stateFormat)fail('storage-version-unsupported');
  if((await current.get()).updateTime?.toMillis()!==first.updateTime?.toMillis())fail('storage-changed',409);
  return state;
}

export async function readBankProfile(db,householdId,profileId,{bookUid,owner}={}) {
  const root=bookUid ? (owner==='gezamenlijk'?'householdBooks/'+householdId:'accounts/'+bookUid) : 'households/'+householdId;
  const state=await readBudgetSnapshot(db.doc(root+'/budgetState/current'));
  if(!state)fail('household-not-found',403);
  const matches=state?.accountProfiles?.filter(row=>row.id===profileId)||[];
  return matches.length===1?matches[0]:null;
}

export async function readClosingPlanBasis(db,readTime,config,scheduledSlot){
  if(scheduledSlot.slice(8,10)!=='01')return null;
  const {householdId,accountProfileId,accountOwner,uid,email}=config;
  const referenceMonth=new Date(Date.parse(scheduledSlot.slice(0,10)+'T12:00:00Z')-86400000).toISOString().slice(0,7);
  const capturedAt=readTime.toDate().toISOString();
  return db.runTransaction(async tx=>{
    const get=async path=>{
      const snapshot=await tx.get(db.doc(path));
      if(!snapshot.readTime||!readTime.isEqual(snapshot.readTime))fail('closing-plan-read-time-unavailable');
      return snapshot;
    };
    const link=(await get('accountLinks/'+email.toLowerCase())).data();
    if(link?.householdId!==householdId||config.actorRole&&link.role!==config.actorRole)return null;
    const modern=Boolean(link.bookUid),joint=accountOwner==='gezamenlijk';
    const account=modern?(await get('accounts/'+link.bookUid)).data():null;
    if(modern&&(link.bookUid!==uid||!account?.bankAccess||account.householdId!==householdId||account.role!==link.role))return null;
    const bookPath=modern?(joint?'householdBooks/'+householdId:'accounts/'+uid):'households/'+householdId;
    const scope=modern?(joint?'household:'+householdId:'account:'+uid):householdId;
    async function readManifest(path,book,owner){
      const snapshot=await get(path+'/budgetState/current'),manifest=snapshot.data();
      if(manifest?.stateFormat!==CLOUD_STATE_FORMAT||!cloudManifestIdentity(manifest)||
         !/^[a-f0-9]{64}$/.test(manifest.totalSha256)||manifest.stateMeta.schemaVersion!==11||
         !Number.isSafeInteger(manifest.revision)||manifest.revision!==Number(manifest.stateMeta.revision)||
         book&&(manifest.stateMeta.book!==book||manifest.stateMeta.bookOwner!==owner))return null;
      const {updatedAt,...portable}=manifest;
      return {...portable,updatedAt:snapshot.updateTime?.toDate().toISOString()??null};
    }
    const manifest=await readManifest(bookPath,modern?(joint?'household':'personal'):null,joint?householdId:uid);
    if(!manifest)return null;
    let members=[],household=null;
    if(modern){
      const home=(await get('households/'+householdId)).data();
      if(!Array.isArray(home?.members)||home.members.length<1||home.members.length>2||!home.members.includes(uid))return null;
      const roster=await Promise.all(home.members.map(async memberUid=>(await get('households/'+householdId+'/members/'+memberUid)).data()));
      if(roster.some((member,index)=>member?.uid!==home.members[index]||member.householdId!==householdId||
        !['dion','dara'].includes(member.role)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(member.fromMonth)))return null;
      members=roster.map(({role,fromMonth})=>({role,fromMonth})).sort((a,b)=>a.role.localeCompare(b.role));
      if(new Set(members.map(member=>member.role)).size!==members.length)return null;
      if(!joint){
        const shared=await readManifest('householdBooks/'+householdId,'household',householdId);
        if(!shared)return null;
        household={id:householdId,manifest:shared,role:link.role};
      }
    }
    return {version:1,scope,accountProfileId,referenceMonth,scheduledSlot,capturedAt,confirmedAt:capturedAt,
      canonicalSha256:manifest.totalSha256,generation:manifest.activeGeneration,revision:manifest.revision,manifest,
      members,membersSha256:digest(JSON.stringify(members)),requiresHouseholdBasis:!!household,household};
  },{readOnly:true,readTime});
}
