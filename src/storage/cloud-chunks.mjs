import { backupDigest, backupByteDigest, splitUtf8Bytes } from './migration-backups.mjs';

export const CLOUD_STATE_FORMAT = 'finize-json-chunks-v1';
export const CLOUD_CHUNK_BYTES = 240000;
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
const canonical = value => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
const fail = message => { throw new Error(`Cloudstate-integriteit: ${message}`); };

export async function encodeCloudState(state, generation, crypto = globalThis.crypto) {
  if (state?.meta?.schemaVersion !== 11 || !/^[a-zA-Z0-9_-]{1,160}$/.test(generation)) fail('schema/generation ongeldig');
  const bytes=encoder.encode(JSON.stringify(state)),parts=splitUtf8Bytes(bytes,CLOUD_CHUNK_BYTES);
  let cumulativeBytes=0;
  const [totalSha256,chunks]=await Promise.all([
    backupByteDigest(bytes,crypto),
    Promise.all(parts.map(async(part,sequence)=>{
      cumulativeBytes+=part.byteLength;
      const end=cumulativeBytes;
      return {generation,sequence,chunkCount:parts.length,byteLength:part.byteLength,cumulativeBytes:end,
        sha256:await backupByteDigest(part,crypto),payload:decoder.decode(part)};
    }))
  ]);
  return {descriptor:{stateFormat:CLOUD_STATE_FORMAT,schema:11,generation,chunkCount:chunks.length,
    totalByteLength:bytes.length,totalSha256,stateMeta:structuredClone(state.meta),complete:false},chunks};
}

export async function decodeCloudState(manifest, descriptor, chunks, crypto = globalThis.crypto) {
  const id = manifest.activeGeneration;
  if (manifest.stateFormat !== CLOUD_STATE_FORMAT || !descriptor?.complete || descriptor.generation !== id || descriptor.schema !== 11
    || descriptor.stateFormat !== CLOUD_STATE_FORMAT || !Number.isSafeInteger(manifest.chunkCount) || manifest.chunkCount < 1
    || manifest.chunkCount !== descriptor.chunkCount || chunks.length !== descriptor.chunkCount
    || manifest.totalSha256 !== descriptor.totalSha256 || manifest.totalByteLength !== descriptor.totalByteLength
    || canonical(manifest.stateMeta) !== canonical(descriptor.stateMeta)) fail('generation/manifest niet compleet of onjuist');
  let total = 0;
  for (let sequence = 0; sequence < chunks.length; sequence++) {
    const chunk = chunks[sequence];
    if (!chunk || chunk.generation !== id || chunk.sequence !== sequence || chunk.chunkCount !== chunks.length ||
      typeof chunk.payload !== 'string'||chunk.byteLength>CLOUD_CHUNK_BYTES)fail(`deel ${sequence} ontbreekt of is corrupt`);
    const bytes=encoder.encode(chunk.payload);
    if(bytes.length!==chunk.byteLength||chunk.sha256!==await backupByteDigest(bytes,crypto))
      fail(`deel ${sequence} ontbreekt of is corrupt`);
    total += chunk.byteLength;
    if (chunk.cumulativeBytes !== total) fail(`deel ${sequence} volgorde/lengte ongeldig`);
  }
  const payload = chunks.map(chunk => chunk.payload).join('');
  if (total !== manifest.totalByteLength || await backupDigest(payload, crypto) !== manifest.totalSha256) fail('totale checksum/lengte ongeldig');
  const state = JSON.parse(payload);
  if (state?.meta?.schemaVersion !== 11 || canonical(state.meta) !== canonical(manifest.stateMeta)) fail('state/schema/metadata ongeldig');
  return state;
}

export function cloudStateManifest(descriptor, { syncVersion, commitId, updatedAt, updatedBy }) {
  const { complete, generation, ...metadata } = descriptor;
  if (!complete) fail('incomplete generation kan niet worden geactiveerd');
  return { ...metadata, activeGeneration: generation, app: 'finize', revision: Number(descriptor.stateMeta.revision) || 0, baseVersion: syncVersion - 1, syncVersion, commitId, updatedAt, updatedBy };
}

// Identity of a complete generation pointer. Timestamp metadata can change
// independently of the payload, including while Firestore resolves a write.
export function cloudManifestIdentity(manifest){
  if(manifest?.stateFormat!==CLOUD_STATE_FORMAT||!manifest.activeGeneration||!manifest.commitId
    ||!manifest.totalSha256||!manifest.stateMeta)return '';
  return canonical([
    manifest.stateFormat,manifest.schema,manifest.activeGeneration,manifest.commitId,
    manifest.syncVersion,manifest.baseVersion,manifest.revision,manifest.updatedBy,
    manifest.chunkCount,manifest.totalByteLength,manifest.totalSha256,manifest.stateMeta
  ]);
}

// Firebase SDK is injected; mocks exercise the same orchestration as production.
export function createChunkedCloudStore(firestore, db, currentRef) {
  const currentPath = typeof currentRef === 'string' ? currentRef : currentRef.path;
  const generationRef = id => firestore.doc(db, `${currentPath}/generations/${id}`);
  const chunkRef = (id, sequence) => firestore.doc(db, `${currentPath}/generations/${id}/chunks/${sequence}`);
  const read = ref => (firestore.getDocFromServer || firestore.getDoc)(ref);
  async function readChunks(id,count){
    const chunks=[];
    for(let start=0;start<count;start+=8){
      const batch=await Promise.all(Array.from({length:Math.min(8,count-start)},(_,offset)=>
        read(chunkRef(id,start+offset))));
      chunks.push(...batch.map(snapshot=>snapshot.exists()?snapshot.data():null));
    }
    return chunks;
  }
  async function hydrate(documentData) {
    if (!documentData?.stateFormat) return documentData;
    if (documentData.stateFormat !== CLOUD_STATE_FORMAT) fail('onbekend opslagformaat');
    const descriptorSnapshot = await read(generationRef(documentData.activeGeneration));
    if (!descriptorSnapshot.exists()) fail('generation ontbreekt');
    const descriptor = descriptorSnapshot.data();
    if (!Number.isSafeInteger(descriptor.chunkCount) || descriptor.chunkCount < 1 || descriptor.chunkCount > 10000) fail('deelcount ongeldig');
    const chunks=await readChunks(documentData.activeGeneration,descriptor.chunkCount);
    return { ...documentData, state: await decodeCloudState(documentData, descriptor, chunks) };
  }
  async function prepare(state, generation) {
    const encoded = await encodeCloudState(state, generation);
    await firestore.setDoc(generationRef(generation), encoded.descriptor);
    for (const chunk of encoded.chunks) await firestore.setDoc(chunkRef(generation, chunk.sequence), chunk);
    // Verify every server-stored byte before sealing. No current write occurs here.
    const complete = { ...encoded.descriptor, complete: true };
    const manifest = cloudStateManifest(complete, { syncVersion: 0, commitId: generation, updatedAt: '', updatedBy: '' });
    const [persisted,storedDescriptor]=await Promise.all([
      readChunks(generation,encoded.chunks.length),read(generationRef(generation))
    ]);
    if(!storedDescriptor.exists()||canonical(storedDescriptor.data())!==canonical(encoded.descriptor))fail('generationdescriptor gewijzigd');
    await decodeCloudState(manifest,complete,persisted);
    await firestore.updateDoc(generationRef(generation),{complete:true});
    const sealed=await read(generationRef(generation));
    if(!sealed.exists()||canonical(sealed.data())!==canonical(complete))fail('generationdescriptor gewijzigd');
    return sealed.data();
  }
  return Object.freeze({ hydrate, prepare, generationRef });
}
