import { profileSync, profileStart, profileCount } from './performance.mjs';
import { backupDigest,backupByteDigest } from './migration-backups.mjs';
import { assertOriginalBankDataUnchanged } from '../core/transaction-model.mjs';
import { assertHistoricalSavingsRetained } from '../core/historical-savings.mjs';
import { getTransactionFinancialMonth } from '../core/transaction-engine.mjs';
import { manualExpenseDependencies } from '../core/transaction-processing.mjs';
import { assertProviderRestartState, assertProviderRestartParent, detachRestoredImport, verifyRestoredCache } from '../import/bank-import-generation.mjs';
import { createFinancialProjections, FINANCIAL_CHANGE_CHANNEL, recordProjectionTransition } from './financial-projections.mjs';
import { createPeriodCache } from './period-cache.mjs';
import { PAYLOAD_STORE, PAYLOAD_PROTECTION, REPRESENTATION_META, REPRESENTATION_BACKUP, REPRESENTATION_STAGE, migratePayloadRepresentation, payloadDatabase, preparationSignature } from './payload-parts.mjs';

export const HOUSEHOLD_DATABASE_VERSION = 4;
export const LOCAL_STORAGE_VERSION = 1;
const connections = new Map();
const clone = value => structuredClone(value);
const fail = (code,message) => Object.assign(new Error(message),{code,storageFailure:true});
const stores = ['imports','journal','syncQueue','financialRecords','financialHead','operationReceipts','financialOutbox','periodCache'];
const recordKey = (collection,id) => JSON.stringify([collection,id]);
const preparedRecords = Symbol('preparedRecords');
const writeCachePrefix='financial-write-bytes:';
const writeCacheId=index=>writeCachePrefix+String(index).padStart(8,'0');
const writeCacheHead=writeCachePrefix+'head';
const writeCacheBook=writeCachePrefix+'book';
const writeCacheRange=()=>IDBKeyRange.bound(writeCachePrefix,writeCachePrefix+'\uffff');
const writePageSize=128;
const writeCacheLimit=48*1024*1024;
const writeCacheFormat=4;
const writeCollections=['accountProfiles','budgetDefaultsHistory','monthlyBudgets','planning','savingsCoverageAllocations',
  'savingsGoalLedger','advanceLedger','advanceRepayments','manualTransactionReplacements','internalTransferPairs'];
const manualFormCollections=['accountProfiles','budgetDefaultsHistory','monthlyBudgets','planning','recurringFixedExpenses',
  'recurringIncomeSources','monthlyIncome','monthlyIncomeOverrides','personen','spaardoelen'];
const worksetHeadFields=['verified','partialHistory','storageVersion','schemaVersion','storageRevision','revision','sha256','operationId','migration'];

async function readWriteSettings(records,book,collections){
  return Object.fromEntries(await Promise.all(collections.map(async name=>{
    const layout=book.layout[name];
    if(!layout)return [name,undefined];
    const ids=layout.kind==='list'?layout.ids:[''];
    const selected=await Promise.all(ids.map(key=>requestResult(records.get(recordKey(name,key)))));
    if(selected.some(row=>!row))throw fail('storage-integrity','Een noodzakelijke bron voor de financiële schrijfwerkset ontbreekt.');
    return [name,layout.kind==='list'?selected.map(row=>row.value):selected[0].value];
  })));
}

function settingsMatchBook(settings,book){
  const values=new Map(book.fields);
  return Object.entries(settings).every(([name,value])=>JSON.stringify(value)===values.get(name));
}

function hasManualExpenseDependency(book,id){
  const dependencies=book.dependencies;
  return !dependencies||dependencies.requiresFullBook||!Array.isArray(dependencies.aliases)||dependencies.aliases.includes(id);
}

const writeEncoder=new TextEncoder(),writeDecoder=new TextDecoder();
const comma=writeEncoder.encode(',');

function joinWriteBytes(parts){
  const bytes=new Uint8Array(parts.reduce((size,part)=>size+part.byteLength,0));
  let offset=0;
  for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}
  return bytes;
}

function writePage(id,ids,values){
  const offsets=[],parts=[];
  let offset=0;
  for(const value of values){
    if(offset){parts.push(comma);offset++;}
    offsets.push(offset);
    parts.push(value);
    offset+=value.byteLength;
  }
  return {id,ids,offsets,bytes:joinWriteBytes(parts)};
}

function writePageRecord(page,index){
  const end=index+1<page.ids.length?page.offsets[index+1]-1:page.bytes.byteLength;
  return page.bytes.subarray(page.offsets[index],end);
}

function updateWritePage(previous,id,value,index,position){
  const ids=previous?.ids.slice()??[],values=ids.map((_,index)=>writePageRecord(previous,index));
  if(value){
    const target=index<0?ids.length:index;
    ids[target]=id;
    values[target]=writeEncoder.encode(JSON.stringify(value));
  }else{
    ids.splice(index,1);
    values.splice(index,1);
  }
  return writePage(writeCacheId(position),ids,values);
}

function transactionLayoutChange(ids,id,index,value){
  if(index>=0&&value)return null;
  return {id,length:ids.length,firstId:ids[0],
    previousId:(index<0?ids.at(-1):ids[index-1])??null,
    nextId:(index<0?null:ids[index+1])??null,remove:!value};
}

function canonicalWriteBytes(book,pages,meta){
  const parts=[writeEncoder.encode('{')];
  for(const [index,[key,value]] of book.fields.entries()){
    const field=(index?',':'')+JSON.stringify(key)+':';
    if(key!=='transactions'){
      parts.push(writeEncoder.encode(field+(key==='meta'?meta:value)));
      continue;
    }
    parts.push(writeEncoder.encode(field+'['));
    let first=true;
    for(const page of pages){
      if(!page.ids.length)continue;
      if(!first)parts.push(comma);
      parts.push(page.bytes);
      first=false;
    }
    parts.push(writeEncoder.encode(']'));
  }
  parts.push(writeEncoder.encode('}'));
  return joinWriteBytes(parts);
}

function buildWriteBasis(state,head,scope){
  const fields=Object.entries(state).filter(([,value])=>value!==undefined)
    .map(([key,value])=>[key,key==='meta'||key==='transactions'?null:JSON.stringify(value)]);
  const pages=[];
  for(let i=0;i<state.transactions.length;i+=writePageSize){
    const rows=state.transactions.slice(i,i+writePageSize);
    pages.push(writePage(writeCacheId(pages.length),rows.map(row=>row.id),rows.map(row=>writeEncoder.encode(JSON.stringify(row)))));
  }
  const meta=JSON.stringify(state.meta);
  const book={id:writeCacheBook,scope,fields,dependencies:manualExpenseDependencies(state.transactions),
    layout:{...head.layout,transactions:{kind:'list',ids:[]}}};
  const basis={id:writeCacheHead,format:writeCacheFormat,sha256:head.sha256,storageRevision:head.storageRevision,meta,
    pageSizes:pages.map(page=>page.ids.length)};
  return {basis,book,pages};
}

function storedWriteBytes(bytes){
  return bytes instanceof ArrayBuffer||bytes instanceof Uint8Array||bytes instanceof Blob;
}

function persistedWritePage(page){
  return {...page,bytes:page.bytes.buffer};
}

async function materializeWritePage(page){
  if(!page||page.bytes instanceof Uint8Array)return page;
  const bytes=page.bytes instanceof Blob?await page.bytes.arrayBuffer():page.bytes;
  return {...page,bytes:new Uint8Array(bytes)};
}

function transactionPeriods(row){
  const lines=[row,...(row.processing?.splits||row.splits||[]).map(split=>({...row,...split,processing:{...row.processing,...split}}))];
  return [...new Set([String(row.bankOriginal?.bankDate||row.date||'').slice(0,7),
    ...lines.flatMap(line=>[getTransactionFinancialMonth(line),getTransactionFinancialMonth(line,{dimension:'fixed'}),line.refundMonth||line.processing?.refundMonth])]
    .filter(month=>/^\d{4}-\d{2}$/.test(month)))];
}

export function openHouseholdDatabase(scope='legacy') {
  if(connections.has(scope))return connections.get(scope);
  const opening=new Promise((resolve,reject)=>{
    if(!globalThis.indexedDB){reject(fail('storage-unavailable','IndexedDB is niet beschikbaar.'));return;}
    const request=indexedDB.open(scope==='legacy'?'finize-imports-v1':`finize-imports-v1-${scope}`,HOUSEHOLD_DATABASE_VERSION);
    request.onupgradeneeded=()=>{
      const db=request.result;
      for(const name of stores)if(!db.objectStoreNames.contains(name))db.createObjectStore(name,{keyPath:'id'});
      for(const name of [PAYLOAD_STORE,PAYLOAD_PROTECTION,REPRESENTATION_META,REPRESENTATION_BACKUP,REPRESENTATION_STAGE])if(!db.objectStoreNames.contains(name))db.createObjectStore(name,{keyPath:'id'});
      const records=request.transaction.objectStore('financialRecords');
      if(!records.indexNames.contains('periods'))records.createIndex('periods','periods',{multiEntry:true});
      if(!records.indexNames.contains('collection'))records.createIndex('collection','collection');
      const imports=request.transaction.objectStore('imports');
      if(!imports.indexNames.contains('status'))imports.createIndex('status','status');
      const periods=request.transaction.objectStore('periodCache');
      if(!periods.indexNames.contains('offline'))periods.createIndex('offline','offline');
    };
    request.onerror=()=>reject(request.error||fail('storage-unavailable','Huishoudopslag openen mislukt.'));
    let blocked=false;
    request.onblocked=()=>{blocked=true;reject(fail('storage-blocked','Sluit de andere Finize-tabbladen om de lokale opslag veilig te openen.'));};
    request.onsuccess=async()=>{
      const db=request.result;
      if(blocked){db.close();return;}
      db.onversionchange=()=>{db.close();connections.delete(scope);};
      try{await migratePayloadRepresentation(db,stores,scope,{decodeState:decodeHouseholdState});resolve(payloadDatabase(db,stores));}
      catch(error){db.close();reject(error);}
    };
  }).catch(error=>{connections.delete(scope);throw error;});
  connections.set(scope,opening);return opening;
}

// This is a lossless storage codec for schema-v11, not another financial engine.
export function encodeHouseholdState(state,{basis=null}={}) {
  const finish=profileStart('commit.encodeHouseholdState');
  const records=[],layout={},reused=new Set(),entries=new Map();
  function add(collection,recordId,value,periods){
    const id=JSON.stringify([collection,recordId]),previous=basis?.get(id);
    const signature=basis?preparationSignature(value):null;
    profileCount('commit.recordsCompared');
    if(previous&&signature!==null&&previous.signature===signature){
      records.push({id,collection,recordId,value,periods:previous.periods});
      entries.set(id,previous);reused.add(id);profileCount('commit.recordsReused');return;
    }
    const record={id,collection,recordId,value:clone(value),periods:periods()};
    records.push(record);if(basis)entries.set(id,{signature,periods:record.periods});profileCount('commit.recordsEncoded');
  }
  for(const [collection,value]of Object.entries(state)){
    const ids=Array.isArray(value)?value.map(row=>row?.id):[];
    const list=Array.isArray(value)&&ids.every(id=>typeof id==='string'&&id)&&new Set(ids).size===ids.length;
    if(list){
      layout[collection]={kind:'list',ids};
      for(const row of value){
        add(collection,row.id,row,()=>collection==='transactions'?transactionPeriods(row):
          collection==='savingsGoalLedger'&&/^\d{4}-\d{2}$/.test(row.month)?[row.month]:[]);
      }
    }else{
      layout[collection]={kind:'value'};
      add(collection,'',value,()=>[]);
    }
  }
  finish();return {layout,records,reused,entries};
}

export function decodeHouseholdState(head,records,{ownedRecords=false}={}) {
  if(head?.storageVersion!==LOCAL_STORAGE_VERSION||head.schemaVersion!==11)throw fail('storage-version','Onbekende lokale opslagversie.');
  const values=new Map(records.map(record=>[record.id,record.value])),state={};
  for(const [collection,layout]of Object.entries(head.layout)){
    const read=id=>{
      const key=JSON.stringify([collection,id]);
      if(!values.has(key))throw fail('storage-integrity','Een vereist financieel record ontbreekt: '+collection);
      const value=values.get(key);
      return ownedRecords?value:clone(value);
    };
    state[collection]=layout.kind==='list'?layout.ids.map(read):read('');
  }
  return state;
}

function requestResult(request){return new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});}
function completed(transaction){return new Promise((resolve,reject)=>{transaction.oncomplete=()=>resolve();transaction.onerror=transaction.onabort=()=>reject(transaction.error||fail('storage-aborted','De lokale opslagtransactie is afgebroken.'));});}
async function financialSnapshot(transaction){
  const head=await requestResult(transaction.objectStore('financialHead').get('current'));
  if(!head)return {head:null,records:[]};
  const records=transaction.objectStore('financialRecords');
  if(!head.partialHistory)return {head,records:await requestResult(records.getAll())};
  const keys=Object.entries(head.layout).flatMap(([collection,layout])=>(layout.kind==='list'?layout.ids:['']).map(id=>JSON.stringify([collection,id])));
  const selected=await Promise.all(keys.map(id=>requestResult(records.get(id))));
  if(selected.some(row=>!row))throw fail('storage-integrity','Een vereiste lokale periodeafhankelijkheid ontbreekt.');
  return {head,records:selected};
}

export function createHouseholdStore(scope='legacy',{verifySource=async()=>{}}={}) {
  let cachedHead=null,cachedRecords=new Map(),encodingBasis=new Map();
  let verifiedWriteBytes=null;
  const pendingWriteBases=new WeakMap();
  // Metadata only: exact content signatures and period references of the last
  // verified durable base. No second financial state or cross-household cache.
  function adoptBasis(head,records){
    cachedHead=clone(head);cachedRecords=new Map(records.map(record=>[record.id,JSON.stringify(record)]));
    encodingBasis=new Map(records.map(record=>[record.id,{signature:preparationSignature(record.value),periods:record.periods}]));
  }
  async function retainedInventory(){
    const names=['imports','journal','syncQueue'],db=await openHouseholdDatabase(scope),tx=db.transaction(names,'readonly'),done=completed(tx);
    const values=await Promise.all([...names.map(name=>requestResult(tx.objectStore(name).getAll())),done]);
    return Object.fromEntries(await Promise.all(names.map(async(name,index)=>[name,{count:values[index].length,sha256:await backupDigest(JSON.stringify(values[index]))}])));
  }
  async function load({allowUnverified=false}={}){
    const finishFetch=profileStart('storage.fetchSnapshot.wall');
    const db=await openHouseholdDatabase(scope),tx=db.transaction(['financialHead','financialRecords'],'readonly'),done=completed(tx);
    profileCount('storage.fullHydrate');
    const [{head,records}]=await Promise.all([financialSnapshot(tx),done]);
    finishFetch();
    if(!head)return null;
    if(!allowUnverified&&!head.verified)throw fail('storage-migration','De opslagmigratie moet eerst worden gecontroleerd.');
    // The payload decoder already materialized independent values for this read.
    // adoptBasis retains signatures and period keys, never the state values.
    const state=profileSync('storage.assembleState',()=>decodeHouseholdState(head,records,{ownedRecords:true}));
    const finishVerify=profileStart('storage.verifyCanonical.wall');
    let writeBasis=null,canonical=null;
    if(head.verified&&!head.partialHistory&&head.layout.transactions?.kind==='list'){
      try{
        writeBasis=buildWriteBasis(state,head,scope);
        canonical=canonicalWriteBytes(writeBasis.book,writeBasis.pages,writeBasis.basis.meta);
      }catch{
        profileCount('storage.manualWritePreparationIncompatible');
      }
    }
    const reusable=canonical&&canonical.byteLength<=writeCacheLimit;
    const [verifiedHash,bookHash]=await Promise.all([
      canonical?backupByteDigest(canonical):backupDigest(JSON.stringify(state)),
      reusable?backupDigest(JSON.stringify(writeBasis.book)):null
    ]);
    let sha256=verifiedHash;
    if(canonical&&sha256!==head.sha256){
      writeBasis=null;
      sha256=await backupDigest(JSON.stringify(state));
    }
    finishVerify();
    if(sha256!==head.sha256)throw fail('storage-integrity','De teruggelezen financiële opslag wijkt af. De oude opslag blijft behouden.');
    profileSync('storage.adoptBasis',()=>adoptBasis(head,records));
    if(reusable&&writeBasis){
      writeBasis.basis.bookHash=bookHash;
      verifiedWriteBytes=writeBasis;
    }else verifiedWriteBytes=null;
    return state;
  }

  async function rememberWriteBasis(state,sha256){
    const head=cachedHead;
    if(!head?.verified||head.partialHistory||head.sha256!==sha256||head.layout.transactions?.kind!=='list'){
      profileCount('storage.manualWritePreparationHead');return;
    }
    let pending=pendingWriteBases.get(head);
    if(!pending){
      pending=prepareWriteBasis(state,head).finally(()=>pendingWriteBases.delete(head));
      pendingWriteBases.set(head,pending);
    }
    await pending;
  }

  async function prepareWriteBasis(state,head){
    const {sha256,storageRevision}=head;
    const db=await openHouseholdDatabase(scope);
    const raw=db.rawDatabase,check=raw.transaction('periodCache','readonly');
    const previous=await requestResult(check.objectStore('periodCache').get(writeCacheHead));
    if(previous?.format===writeCacheFormat&&previous.sha256===sha256&&previous.storageRevision===storageRevision)return;
    const memory=verifiedWriteBytes?.basis.sha256===sha256&&verifiedWriteBytes.basis.storageRevision===storageRevision
      ?verifiedWriteBytes:null;
    const {basis,book,pages}=memory??buildWriteBasis(state,head,scope);
    if(!memory){
      const canonical=canonicalWriteBytes(book,pages,basis.meta);
      if(canonical.byteLength>writeCacheLimit||await backupByteDigest(canonical)!==sha256){
        profileCount('storage.manualWritePreparationHash');return;
      }
      basis.bookHash=await backupDigest(JSON.stringify(book));
    }
    const tx=db.transaction(['financialHead','periodCache'],'readwrite'),done=completed(tx);
    done.catch(()=>{});
    const live=await requestResult(tx.objectStore('financialHead').getFields('current',['sha256','storageRevision','verified']));
    if(live?.verified&&live.sha256===sha256&&live.storageRevision===storageRevision){
      const cache=tx.rawObjectStore('periodCache');
      cache.delete(writeCacheRange());
      cache.put(book);
      cache.put(basis);
      for(const row of pages)cache.put(persistedWritePage(row));
    }
    await done;
    if(live?.verified&&live.sha256===sha256&&live.storageRevision===storageRevision&&cachedHead===head)
      verifiedWriteBytes={basis,book,pages};
  }
  async function commit(state,{expectedHash=cachedHead?.sha256??null,operationId=crypto.randomUUID(),importMutation=null,migration=null,queueCloud=true,cloudAcceptance=null,periodAcceptance=null,resolutionAcceptance=null,generationBase=null,generationResolution=null,payloadPreparation=null,[preparedRecords]:prepared=null}={}){
    const durableBasis=prepared?.head??cachedHead;
    await verifySource(migration||durableBasis?.migration);
    if(cloudAcceptance&&(importMutation||queueCloud))throw fail('storage-contract','Een cloudontvangst accepteert geen parallelle lokale importbewerking.');
    if(periodAcceptance&&(!state.__finizePartialHistory||queueCloud||importMutation||cloudAcceptance))throw fail('storage-contract','Periodeontvangst gebruikt één gecontroleerde lokale commit zonder financiële heruitvoering.');
    if(resolutionAcceptance&&(!state.__finizePartialHistory||!queueCloud||periodAcceptance||cloudAcceptance||importMutation))throw fail('storage-contract','Conflictoplossing vereist één atomaire periodecommit met outbox.');
    if(payloadPreparation?.binding){
      const binding=payloadPreparation.binding;
      if(binding.scope!==scope)throw fail('household-scope','De commitvoorbereiding hoort bij een ander huishouden.');
      if(binding.sha256!==durableBasis?.sha256||binding.storageRevision!==durableBasis?.storageRevision||binding.migration!==JSON.stringify(durableBasis?.migration??null))payloadPreparation=null; // full codec fallback
    }
    const canReuse=expectedHash===(durableBasis?.sha256??null);
    const encoded=prepared||encodeHouseholdState(state,{basis:canReuse?encodingBasis:new Map()});
    const canonical=profileSync('commit.canonicalSerialization',()=>prepared?.canonical?.()??JSON.stringify(state));
    const finishHash=profileStart('commit.canonicalHash');
    const finishNextHash=profileStart('commit.nextCanonicalHash');
    const nextHash=(typeof canonical==='string'?backupDigest(canonical):backupByteDigest(canonical)).finally(finishNextHash);
    const [sha256,baseVerified]=await Promise.all([
      nextHash,prepared?.verifyBytes??true
    ]);
    finishHash();
    if(!baseVerified)return null;
    const next={id:'current',storageVersion:LOCAL_STORAGE_VERSION,schemaVersion:11,storageRevision:(durableBasis?.storageRevision||0)+1,revision:Number(state.meta?.revision)||0,layout:encoded.layout,sha256,verified:!migration,migration:migration||durableBasis?.migration||null,operationId};
    if(state.__finizePartialHistory)next.partialHistory=true;
    const finishDiff=profileStart('commit.recordDiff');
    const desired=prepared?null:new Set(encoded.records.map(record=>record.id));
    const changes=prepared?.changes??encoded.records.filter(record=>!encoded.reused.has(record.id)&&cachedRecords.get(record.id)!==JSON.stringify(record)).map(record=>({record,before:cachedRecords.has(record.id)?JSON.parse(cachedRecords.get(record.id)):null}));
    for(const {record,before} of changes){
      if(record.collection==='monthRecords'&&before&&!durableBasis?.partialHistory&&!next.partialHistory)
        assertHistoricalSavingsRetained(before.value,record.value);
    }
    const removed=prepared?.removed??[...cachedRecords].filter(([id])=>!desired.has(id)).map(([,value])=>JSON.parse(value));
    profileCount('commit.recordsChanged',changes.length);
    const previousCount=prepared?.head?Object.values(encoded.layout).reduce((count,entry)=>
      count+(entry.kind==='list'?entry.ids.length:1),0)-changes.filter(change=>!change.before).length+removed.length:cachedRecords.size;
    profileCount('commit.recordsUnchanged',previousCount-changes.filter(change=>change.before).length-removed.length);
    if(!durableBasis?.partialHistory&&!next.partialHistory){
      const removedMonthRecords=removed.find(record=>record.collection==='monthRecords');
      if(removedMonthRecords)assertHistoricalSavingsRetained(removedMonthRecords.value,null);
    }
    finishDiff();
    const db=await openHouseholdDatabase(scope);
    const receipt={id:operationId,outcome:'committed',storageRevision:next.storageRevision,revision:next.revision,sha256,
      importId:importMutation?.batch?.id||'',importVersion:importMutation?.batch?.version??null,committedAt:new Date().toISOString(),
      ...(prepared?.intentFingerprint?{intentFingerprint:prepared.intentFingerprint}:{})};
    let confirmedReceipt=receipt,confirmedHead=next;
    const finishNative=profileStart('commit.native.wall');
    await new Promise((resolve,reject)=>{
      let failure;
      const selectedStores=prepared?.manualExpense?
        ['financialHead','financialRecords','operationReceipts','financialOutbox','periodCache']:stores;
      const tx=db.transaction(selectedStores,'readwrite',{durability:'strict',finizePreparation:payloadPreparation});
      const abort=error=>{failure=failure||error;try{tx.abort();}catch{/* An already aborted transaction still reports the original failure. */}};
      tx.oncomplete=()=>resolve();tx.onerror=tx.onabort=()=>reject(failure||tx.error||fail('storage-aborted','De lokale financiële commit is afgebroken.'));
      const heads=tx.objectStore('financialHead');
      // The exact full layout is needed only for a provider restart, not for
      // optimistic local writes. Read the CAS fields in this same transaction.
      const needsFullHead=!!importMutation?.batch?.providerRestartFrom;
      const get=needsFullHead?heads.get('current'):heads.getFields('current',[
        'partialHistory','verified','sha256','storageRevision','migration','operationId','payloadStateHash'
      ]);
      if(!needsFullHead)profileCount('storage.commit.headProof');
      const operation=tx.objectStore('operationReceipts').get(operationId);
      operation.onsuccess=()=>{
        if(get.result?.partialHistory&&!state.__finizePartialHistory){abort(fail('storage-contract','Een periodeadministratie kan niet via het oude volledige-statecontract worden overschreven.'));return;}
        if(get.result&&!get.result.verified){abort(fail('storage-migration','Een ongecontroleerde migratiestand accepteert geen financiële wijzigingen.'));return;}
        const existing=operation.result;
        if(existing){
          if(existing.sha256!==sha256||prepared?.intentFingerprint&&existing.intentFingerprint!==prepared.intentFingerprint){
            abort(fail('storage-operation-reused','Dit operatie-ID is al gebruikt voor een andere financiële wijziging.'));return;
          }
          if(get.result?.sha256!==sha256){abort(fail('storage-operation-committed','Deze operatie is al bevestigd; lees eerst de nieuwere duurzame stand.'));return;}
          const head=heads.get('current');
          head.onsuccess=()=>{confirmedReceipt=existing;confirmedHead=head.result;};
          return;
        }
        if(!canReuse||(get.result?.sha256??null)!==expectedHash){abort(fail('storage-conflict','De duurzame financiële stand is intussen gewijzigd. Herlaad de actuele stand; je invoer blijft behouden.'));return;}
        if((get.result?.storageRevision??null)!==(durableBasis?.storageRevision??null)||JSON.stringify(get.result?.migration??null)!==JSON.stringify(durableBasis?.migration??null)){abort(fail('storage-conflict','De revisie of migratiebasis van de commitvoorbereiding is gewijzigd.'));return;}
        let importBatch=importMutation?.batch, importQueue=importMutation?.queue;
        const publish=(layoutReference=null)=>{
          try{
            const records=tx.objectStore('financialRecords');
            if(!state.__finizePartialHistory)for(const record of removed)records.delete(record.id);
            for(const change of changes)records.put(change.record);
            // Import journals share the prepared payload. A period acceptance
            // also seeds its newly verified graph before the first import edit.
            // Ordinary writes need only changed records and the canonical SHA.
            if(payloadPreparation||periodAcceptance)next.payloadStateHash=tx.seedStatePayload(state);
            tx.objectStore('operationReceipts').put(receipt);
            if(state.__finizePartialHistory&&!get.result?.partialHistory){
              const previous=heads.get('current');
              previous.onsuccess=()=>tx.objectStore('journal').put({id:'pre-period-head-'+next.storageRevision,
                operation:'preserved-full-history-head',head:clone(previous.result),scope});
            }
            if(layoutReference)heads.putWithLayout({...next,layout:null},layoutReference);
            else heads.put(next);
            recordProjectionTransition(tx,durableBasis,next,changes,removed,scope,{manualExpense:Boolean(prepared?.manualExpense)});
            if(prepared?.cache){
              const {basis,page}=prepared.cache,cache=tx.rawObjectStore('periodCache');
              cache.put({...basis,sha256,storageRevision:next.storageRevision});
              cache.put(persistedWritePage(page));
            }
            if(generationBase)tx.objectStore('financialOutbox').put(generationBase);
            if(generationResolution){
              const journal=tx.objectStore('journal'),read=journal.get(generationResolution.id);
              read.onsuccess=()=>{
                const current=read.result;
                if(current?.status!=='conflict'||current.createdAt!==generationResolution.createdAt
                  ||(generationResolution.reviewed
                    ? JSON.stringify(current)!==generationResolution.reviewed
                    : current.cloudChoice?.documentData?.commitId!==generationBase.commitId)){
                  abort(fail('storage-conflict','Het synchronisatieconflict is gewijzigd. Beoordeel eerst de actuele stand.'));
                  return;
                }
                journal.put({...current,status:'resolved',resolvedAt:receipt.committedAt});
              };
            }
            if(periodAcceptance)tx.objectStore('financialOutbox').put({...clone(periodAcceptance),id:'cloud-base',localSha256:sha256});
            if(resolutionAcceptance){
              const journal=tx.objectStore('journal'),read=journal.get(resolutionAcceptance.id),outbox=tx.objectStore('financialOutbox'),all=outbox.getAll();
              read.onsuccess=()=>{if(!read.result||read.result.status!=='conflict'||read.result.localHash!==expectedHash){abort(fail('storage-conflict','De beoordeelde conflictstand is gewijzigd.'));return;}journal.put({...read.result,resolution:{...clone(resolutionAcceptance.resolution),outcome:'pending'}});};
              all.onsuccess=()=>{for(const row of all.result)if(row.conflictId===resolutionAcceptance.id)outbox.put({...row,status:'pending'});};
              outbox.put({...clone(resolutionAcceptance.base),id:'cloud-base'});
            }
            if(queueCloud){
              const outbox=tx.objectStore('financialOutbox');
              const finishOutbox=profileStart('commit.outboxPreparation');
              const pending={id:operationId,operationId,status:'pending',storageRevision:next.storageRevision,revision:next.revision,
                sha256,previousHash:expectedHash,layout:layoutReference?null:encoded.layout,changes,removed,queuedAt:receipt.committedAt,
                ...(resolutionAcceptance?{conflictId:resolutionAcceptance.id}:{})};
              if(layoutReference)outbox.putWithLayout(pending,layoutReference);
              else outbox.put(pending);
              outbox.put({id:'current',operationId,status:'pending',storageRevision:next.storageRevision,sha256});finishOutbox();
            }
            if(importMutation){
              tx.objectStore('imports').put(clone(importBatch));
              tx.objectStore('syncQueue').put(clone(importQueue));
              tx.objectStore('journal').put({...clone(importMutation.journal),status:'completed',candidate:undefined,previousBatch:undefined,baseSignature:undefined,durableBaseSignature:undefined});
            }
            if(cloudAcceptance){
              for(const batch of cloudAcceptance.imports)tx.objectStore('imports').put(clone(batch));
              tx.objectStore('financialOutbox').put({...clone(cloudAcceptance.base),id:'cloud-base',localSha256:sha256});
            }
          }catch(error){abort(error);}
        };
        if(cloudAcceptance){
          const imports=tx.objectStore('imports').getAll(),queue=tx.objectStore('syncQueue').getAll();
          queue.onsuccess=()=>{
            try{
              if(JSON.stringify(imports.result)!==cloudAcceptance.expectedImportsSignature||queue.result.length)throw fail('import-conflict','Lokale importkeuzes wijzigden tijdens cloudontvangst.');
              for(const old of imports.result){const incoming=cloudAcceptance.imports.find(row=>row.id===old.id);if(!incoming){if(cloudAcceptance.partial===true)continue;throw fail('import-conflict','Een lokale import ontbreekt in de externe stand.');}assertOriginalBankDataUnchanged(old.rows,incoming.rows);}
              publish();
            }catch(error){abort(error);}
          };return;
        }
        if(prepared){
          const records=tx.objectStore('financialRecords');
          const probes=[...changes.map(change=>[change.record.id,change.before]),...removed.map(record=>[record.id,record])];
          const requests=probes.map(([id])=>records.get(id));
          requests.at(-1).onsuccess=()=>{
            if(requests.some((read,index)=>JSON.stringify(read.result??null)!==JSON.stringify(probes[index][1]))){
              abort(fail('storage-integrity','Een financieel record in de schrijfwerkset wijkt af van de geverifieerde basis.'));
              return;
            }
            tx.updateTransactionLayout(prepared.layoutChange).then(publish,abort);
          };
          return;
        }
        if(!importMutation){publish();return;}
        const imports=tx.objectStore('imports'),read=imports.get(importMutation.batch.id);
        read.onsuccess=()=>{
          try{
            const old=read.result,expected=importMutation.previousBatch;
            if((Number(old?.version)||0)!==(Number(expected?.version)||0)||String(old?.operationId||'')!==String(expected?.operationId||''))throw fail('import-conflict','De importrevisie is intussen gewijzigd.');
            if(old?.lifecycle==='deleted'&&importMutation.batch.lifecycle!=='deleted')throw fail('import-conflict','De import is al verwijderd.');
            assertOriginalBankDataUnchanged(old?.rows,importMutation.batch.rows);
            // An acknowledgment can advance the cloud base while an edit is prepared.
            // The revision/operation comparison above still protects user edits.
            if(Number(old?.baseVersion)>Number(importBatch.baseVersion || 0)){
              importBatch={...importBatch,baseVersion:old.baseVersion,confirmedBatch:old.confirmedBatch};
              importQueue={...importQueue,baseVersion:old.baseVersion};
            }
            if(generationResolution?.reviewed&&expected){
              const queue=tx.objectStore('syncQueue').getAll();
              const journals=tx.objectStore('journal').getAll();
              journals.onsuccess=()=>{
                try{
                  if(JSON.stringify(old)!==JSON.stringify(expected)||old.householdId!==scope||
                    old.lifecycle!=='active'||importBatch.version!==old.version+1||
                    queue.result.some(row=>(row.importId||row.id)===old.id)||
                    journals.result.some(row=>row.importId===old.id&&['pending','uncertain','conflict'].includes(row.status)))
                    throw fail('storage-conflict','De actieve import heeft een openstaande wijziging. Vergelijk opnieuw.');
                  publish();
                }catch(error){abort(error);}
              };
              return;
            }
            if(importMutation.batch.providerRestartFrom&&!old){
              if(importMutation.batch.householdId!==scope)throw fail('household-scope','De nieuwe bankimport hoort bij een ander huishouden.');
              const proof=importMutation.batch.providerRestartFrom;
              const parent=imports.get(proof.id),financial=tx.objectStore('financialRecords').getAll(),journals=tx.objectStore('journal').getAll(),queue=tx.objectStore('syncQueue').getAll();
              queue.onsuccess=()=>{try{
                if(get.result?.partialHistory)throw fail('bank-import-restart-blocked','Volledige historie is vereist voor een nieuwe importbundel.');
                let previous=decodeHouseholdState(get.result,financial.result);
                if(generationResolution?.reviewed&&importMutation.relink){
                  if(scope!=='account:'+previous.meta?.bookOwner||previous.meta.book!=='personal'||queue.result.some(row=>row.importId===importBatch.id))
                    throw fail('storage-conflict','De persoonlijke import is gewijzigd.');
                  const deletion=importMutation.relink;
                  assertProviderRestartParent(proof,deletion);
                  if(importMutation.reviewedCache){
                    if(JSON.stringify(parent.result)!==importMutation.reviewedCache||
                      queue.result.some(row=>(row.importId||row.id)===proof.id))
                      throw fail('storage-conflict','De lokale bankimport is gewijzigd. Vergelijk opnieuw.');
                    verifyRestoredCache(previous,parent.result,deletion,scope);
                    imports.put(clone(deletion));
                  }else if(parent.result)assertProviderRestartParent(proof,parent.result);
                  else imports.put(clone(deletion));
                  previous=detachRestoredImport(previous,deletion);
                  assertProviderRestartState(state,proof);
                }else assertProviderRestartParent(proof,parent.result);
                assertProviderRestartState(previous,proof,{journals:journals.result.filter(row=>row.id!==operationId&&
                  !(generationResolution?.reviewed&&row.id===generationResolution.id)),queue:queue.result});
                publish();
              }catch(error){abort(error);}};
              return;
            }
            publish();
          }catch(error){abort(error);}
        };
      };
    });
    finishNative();
    if(prepared?.cache?.bytes&&confirmedHead.sha256===sha256){
      verifiedWriteBytes={...prepared.cache.bytes,
        basis:{...prepared.cache.basis,sha256,storageRevision:next.storageRevision}};
    }
    const finishCache=profileStart('commit.basisPreparation');
    if(!prepared?.head||cachedHead?.sha256===durableBasis.sha256){
      cachedHead=confirmedHead;
      for(const record of removed){
        cachedRecords.delete(record.id);
        if(prepared)encodingBasis.delete(record.id);
      }
      for(const {record}of changes){
        cachedRecords.set(record.id,JSON.stringify(record));
        if(prepared)encodingBasis.set(record.id,{signature:preparationSignature(record.value),periods:record.periods});
      }
      if(!prepared)encodingBasis=encoded.entries;
    }
    finishCache();
    if(globalThis.window&&globalThis.BroadcastChannel&&confirmedHead.storageRevision!==durableBasis?.storageRevision){
      try{
        const channel=new BroadcastChannel(FINANCIAL_CHANGE_CHANNEL);
        channel.postMessage({scope});
        channel.close();
      }catch{/* The financial commit is already durable. */}
    }
    return confirmedReceipt;
  }

  async function commitTransaction(previous,{id,value,meta},{expectedHash,operationId,intentFingerprint}){
    const head=cachedHead;
    const list=head?.layout?.transactions;
    if(!head?.verified||head.partialHistory||head.sha256!==expectedHash||
       list?.kind!=='list'||head.layout.meta?.kind!=='value')return null;
    const index=list.ids.indexOf(id);
    const before=JSON.parse(cachedRecords.get(recordKey('transactions',id))||'null');
    const oldMeta=JSON.parse(cachedRecords.get(recordKey('meta',''))||'null');
    if(!oldMeta||JSON.stringify(oldMeta.value)!==JSON.stringify(previous.meta)||
       list.ids.length!==previous.transactions.length||
       (index>=0)!==Boolean(before)||before&&JSON.stringify(before.value)!==JSON.stringify(previous.transactions[index])||
       value&&value.id!==id||!value&&!before)return null;
    const transactions=previous.transactions.slice();
    const changes=[{before:oldMeta,record:{...oldMeta,value:meta}}];
    if(value){
      changes.push({before,record:{id:recordKey('transactions',id),collection:'transactions',recordId:id,value,periods:transactionPeriods(value)}});
      if(index===-1)transactions.push(value);
      else transactions[index]=value;
    }else transactions.splice(index,1);
    const candidate={...previous,meta,transactions};
    const layout=index>=0&&value?head.layout:{...head.layout,transactions:{kind:'list',ids:transactions.map(row=>row.id)}};
    const layoutChange=transactionLayoutChange(list.ids,id,index,value);
    const cache=await advanceWriteCache(head,index,id,value,meta,before);
    const receipt=await commit(candidate,{expectedHash,operationId,
      [preparedRecords]:{layout,layoutChange,changes,removed:value?[]:[before],cache,manualExpense:true,intentFingerprint,
        canonical:cache?.bytes?()=>canonicalWriteBytes(cache.bytes.book,cache.bytes.pages,cache.basis.meta):null}});
    return {candidate,receipt,index};
  }

  async function advanceWriteCache(head,index,id,value,meta,before){
    const memory=verifiedWriteBytes?.basis.sha256===head.sha256?verifiedWriteBytes:null;
    const db=memory?null:(await openHouseholdDatabase(scope)).rawDatabase;
    const cache=db?.transaction('periodCache','readonly').objectStore('periodCache');
    const basis=memory?.basis??await requestResult(cache.get(writeCacheHead));
    if(basis?.format!==writeCacheFormat||basis.sha256!==head.sha256||basis.storageRevision!==head.storageRevision)return null;
    const pageSizes=basis.pageSizes.slice();
    let position=0,localIndex=index;
    if(index>=0){
      while(position<pageSizes.length&&localIndex>=pageSizes[position]){
        localIndex-=pageSizes[position];
        position++;
      }
    }else position=pageSizes.at(-1)<writePageSize?pageSizes.length-1:pageSizes.length;
    const row=memory?memory.pages[position]:position<pageSizes.length?await requestResult(cache.get(writeCacheId(position))):null;
    if(row&&(!storedWriteBytes(row.bytes)||row.ids.length!==pageSizes[position]))return null;
    if(index>=0&&row?.ids[localIndex]!==id||!row&&position<pageSizes.length)return null;
    const previous=await materializeWritePage(row);
    if(before&&writeDecoder.decode(writePageRecord(previous,localIndex))!==JSON.stringify(before.value))return null;
    const page=updateWritePage(previous,id,value,localIndex,position);
    pageSizes[position]=page.ids.length;
    const pages=memory?.pages.slice();
    if(pages){
      pages[position]=page;
      profileCount('storage.manualWriteVerifiedMemory');
    }
    return {basis:{...basis,pageSizes,meta:JSON.stringify(meta)},page,bytes:pages?{book:memory.book,pages}:null};
  }

  async function commitTransactionFromBytes(id,prepare,{expectedHash,operationId,intentFingerprint}){
    const finish=profileStart('storage.manualWriteWorkset.wall');
    const db=await openHouseholdDatabase(scope);
    const memory=verifiedWriteBytes?.basis.sha256===expectedHash?verifiedWriteBytes:null;
    const stores=memory?['financialHead','financialRecords']:['financialHead','financialRecords','periodCache'];
    const tx=db.transaction(stores,'readonly'),done=completed(tx);
    done.catch(()=>{});
    const records=tx.objectStore('financialRecords');
    const finishInputs=profileStart('storage.manualWriteInputs.wall');
    const [head,rows,target,meta]=await Promise.all([
      requestResult(tx.objectStore('financialHead').getFields('current',worksetHeadFields)),
      memory?null:requestResult(tx.rawObjectStore('periodCache').getAll(writeCacheRange())),
      requestResult(records.get(recordKey('transactions',id))),
      requestResult(records.get(recordKey('meta','')))
    ]).finally(finishInputs);
    const book=memory?.book??rows?.find(row=>row.id===writeCacheBook);
    const basis=memory?.basis??rows?.find(row=>row.id===writeCacheHead);
    const storedPages=memory?.pages??rows.filter(row=>row!==book&&row!==basis);
    const fallback=!head?.verified||head.partialHistory||head.sha256!==expectedHash?'head':
      !basis?'basisMissing':basis.format!==writeCacheFormat?'basisFormat':basis.sha256!==expectedHash?'basisHash':
      basis.storageRevision!==head.storageRevision?'basisRevision':
      book?.scope!==scope||!meta||basis.meta!==JSON.stringify(meta.value)?'metadata':
      hasManualExpenseDependency(book,id)?'dependencies':
      storedPages.some(row=>!storedWriteBytes(row.bytes))?'pages':null;
    if(fallback){
      profileCount('storage.manualWriteFallback.'+fallback);
      await done;
      finish();
      return null;
    }
    // Read settings and link-bearing collections independently of the byte cache.
    // Each selected layout entry is addressed by its existing canonical key.
    const finishPages=profileStart('storage.manualWritePages.wall');
    const pagesRead=(memory?Promise.resolve(memory.pages.slice()):
      Promise.all(storedPages.map(materializeWritePage))).finally(finishPages);
    if(memory)profileCount('storage.manualWriteVerifiedMemory');
    const finishSettings=profileStart('storage.manualWriteSettings.wall');
    const settings=await readWriteSettings(records,book,writeCollections).finally(finishSettings);
    const finishRead=profileStart('storage.manualWriteReadCompletion.wall');
    await done;
    finishRead();
    const pages=await pagesRead;
    if(!settingsMatchBook(settings,book)){
      finish();
      return null;
    }
    const pageIndex=pages.findIndex(row=>row.ids.includes(id));
    const recordIndex=pageIndex<0?-1:pages[pageIndex].ids.indexOf(id);
    if((recordIndex>=0)!==Boolean(target)||target&&writeDecoder.decode(writePageRecord(pages[pageIndex],recordIndex))!==JSON.stringify(target.value)){
      finish();
      return null;
    }
    const next=prepare({...settings,meta:meta.value},target?.value??null);
    if(!next){finish();return null;}
    // In-memory pages were verified against this exact durable revision.
    // Reopened books prove the persisted copy again before any mutation.
    let verifyBytes=true;
    if(!memory){
      const previous=profileSync('commit.previousCanonicalSerialization',()=>canonicalWriteBytes(book,pages,basis.meta));
      const finishPreviousHash=profileStart('commit.previousCanonicalHash');
      const previousHash=profileSync('commit.previousCanonicalHashLaunch',()=>backupByteDigest(previous)).finally(finishPreviousHash);
      verifyBytes=Promise.all([backupDigest(JSON.stringify(book)),previousHash]).then(([bookHash,sha])=>
        bookHash===basis.bookHash&&sha===expectedHash);
    }
    finish();
    if(next.unchanged)return await verifyBytes?next:null;
    const ids=pages.flatMap(page=>page.ids);
    const index=recordIndex<0?-1:ids.indexOf(id);
    const changes=[{before:meta,record:{...meta,value:next.meta}}],removed=[];
    let pagePosition=pageIndex;
    if(pagePosition<0)pagePosition=pages.at(-1)?.ids.length<writePageSize?pages.length-1:pages.length;
    if(next.value){
      changes.push({before:target??null,record:{id:recordKey('transactions',id),collection:'transactions',recordId:id,
        value:next.value,periods:transactionPeriods(next.value)}});
    }else removed.push(target);
    const page=updateWritePage(pages[pagePosition],id,next.value,recordIndex,pagePosition);
    pages[pagePosition]=page;
    const nextMeta=JSON.stringify(next.meta);
    const layoutChange=transactionLayoutChange(ids,id,index,next.value);
    if(!next.value)ids.splice(index,1);
    else if(index<0)ids.push(id);
    const layout={...book.layout,transactions:{kind:'list',ids}};
    const receipt=await commit({meta:next.meta},{expectedHash,operationId,[preparedRecords]:{
      head,layout,layoutChange,changes,removed,manualExpense:true,intentFingerprint,verifyBytes,
      canonical:()=>canonicalWriteBytes(book,pages,nextMeta),
      cache:{basis:{...basis,pageSizes:pages.map(row=>row.ids.length),meta:nextMeta},page,bytes:{book,pages}}
    }});
    if(!receipt)return null;
    // The verified canonical bytes also bind the legacy income definitions
    // used to decide whether the current view can be recomputed in isolation.
    for(const [name,value] of book.fields)
      if(name==='monthlyTeruggaven'||name==='recurringIncomeSources')settings[name]=JSON.parse(value);
    return {receipt,value:next.value,index,existing:target?.value,settings:{...settings,meta:meta.value}};
  }

  function readDirectedPublication(expectedHash){
    const memory=verifiedWriteBytes;
    if(!memory||memory.basis.sha256!==expectedHash)return null;
    return JSON.parse(writeDecoder.decode(canonicalWriteBytes(memory.book,memory.pages,memory.basis.meta)));
  }

  function requiresFullBookForManualExpense(id,expectedHash){
    const memory=verifiedWriteBytes;
    if(!memory||memory.basis.sha256!==expectedHash||memory.basis.storageRevision!==cachedHead?.storageRevision)return null;
    return hasManualExpenseDependency(memory.book,id);
  }

  async function readManualForm(id,expectedHash){
    const db=await openHouseholdDatabase(scope);
    const tx=db.transaction(['financialHead','financialRecords','periodCache'],'readonly'),done=completed(tx);
    done.catch(()=>{});
    const cache=tx.rawObjectStore('periodCache'),records=tx.objectStore('financialRecords');
    const [head,book,basis,target,meta]=await Promise.all([
      requestResult(tx.objectStore('financialHead').getFields('current',worksetHeadFields)),
      requestResult(cache.get(writeCacheBook)),requestResult(cache.get(writeCacheHead)),
      id?requestResult(records.get(recordKey('transactions',id))):null,
      requestResult(records.get(recordKey('meta','')))
    ]);
    if(!head?.verified||head.partialHistory||head.sha256!==expectedHash||basis?.format!==writeCacheFormat||
       basis.sha256!==expectedHash||basis.storageRevision!==head.storageRevision||book?.scope!==scope||
       !meta||basis.meta!==JSON.stringify(meta.value)){
      await done;
      return null;
    }
    const settings=await readWriteSettings(records,book,manualFormCollections);
    await done;
    if(!settingsMatchBook(settings,book)||await backupDigest(JSON.stringify(book))!==basis.bookHash)return null;
    return {settings:{...settings,meta:meta.value},existing:target?.value??null,sha256:head.sha256};
  }
  async function verifyAndActivate({verifySource}={}){
    const state=await load({allowUnverified:true});
    if(!state)return null;
    await verifySource?.(cachedHead.migration);
    if(cachedHead.verified)return state;
    if(cachedHead.migration?.retainedStores&&JSON.stringify(await retainedInventory())!==JSON.stringify(cachedHead.migration.retainedStores))throw fail('storage-migration-conflict','De bestaande import- of herstelopslag wijzigde tijdens migratie; beide kopieën blijven behouden.');
    const hash=cachedHead.sha256,db=await openHouseholdDatabase(scope);
    await new Promise((resolve,reject)=>{
      const tx=db.transaction('financialHead','readwrite',{durability:'strict'}),store=tx.objectStore('financialHead'),read=store.get('current');
      let failure;
      read.onsuccess=()=>{if(read.result?.sha256!==hash){failure=fail('storage-conflict','De migratiestand wijzigde tijdens controle.');tx.abort();return;}store.put({...read.result,verified:true,migration:{...read.result.migration,phase:'active'},verifiedAt:new Date().toISOString()});};
      tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(failure||tx.error);
    });
    cachedHead.verified=true;cachedHead.migration.phase='active';return state;
  }
  async function migrate(state,metadata,options={}){
    const present=await load({allowUnverified:true});
    if(present)return verifyAndActivate(options);
    const migration={...metadata,retainedStores:await retainedInventory(),scope,phase:'prepared'};
    await commit(state,{expectedHash:null,migration,queueCloud:Boolean(metadata?.sourceSha256),operationId:'migration-'+crypto.randomUUID()});
    return verifyAndActivate(options);
  }
  async function acknowledgeCloud(hash,generationBase=null){
    const db=await openHouseholdDatabase(scope);
    const tx=db.transaction('financialOutbox','readwrite',{durability:'strict'});
    const store=tx.objectStore('financialOutbox'),done=completed(tx);
    if(generationBase){
      const previous=store.get(generationBase.id);
      previous.onsuccess=()=>{
        if(!previous.result||previous.result.path!==generationBase.path||previous.result.project!==generationBase.project||previous.result.version<=generationBase.version)store.put(generationBase);
      };
    }
    if(hash){
      const read=store.getAllMatching({status:'pending'},['id','sha256','storageRevision']);
      read.onsuccess=()=>{
        const rows=read.result;
        const confirmed=rows.filter(row=>row.id!=='current'&&row.sha256===hash)
          .reduce((revision,row)=>Math.max(revision,row.storageRevision),0);
        for(const row of rows)if(row.storageRevision<=confirmed)store.delete(row.id);
      };
    }
    await done;
  }
  async function readGenerationBase({metadataOnly=false}={}){
    const db=await openHouseholdDatabase(scope);
    const tx=db.transaction('financialOutbox','readonly'),done=completed(tx);
    const outbox=tx.objectStore('financialOutbox');
    const baseRequest=metadataOnly?outbox.getFields('generation-base',[
      'id','path','project','version','commitId','sha256','identity','revision','signature'
    ]):outbox.get('generation-base');
    const [base]=await Promise.all([requestResult(baseRequest),done]);
    return base||null;
  }
  async function needsProjectionRecovery({online=false}={}){
    const db=await openHouseholdDatabase(scope);
    const tx=db.transaction(['journal','syncQueue'],'readonly'),done=completed(tx);
    const [journal,queued]=await Promise.all([
      requestResult(tx.objectStore('journal').getAllMatching({status:['pending','uncertain','conflict']},['id'])),
      online&&requestResult(tx.objectStore('syncQueue').count()),done
    ]);
    return journal.length>0||Number(queued)>0;
  }
  async function hasPendingCloudReceipt(hash){
    const db=await openHouseholdDatabase(scope);
    const tx=db.transaction(['financialOutbox','operationReceipts'],'readonly'),done=completed(tx);
    const rows=await requestResult(tx.objectStore('financialOutbox').getAllMatching({status:'pending'},['id','operationId','status','sha256','storageRevision']));
    const row=rows.find(item=>item.operationId===item.id&&item.status==='pending'&&item.sha256===hash);
    const receipt=row&&await requestResult(tx.objectStore('operationReceipts').get(row.id));
    await done;
    return !!receipt&&receipt.sha256===hash&&receipt.storageRevision===row.storageRevision;
  }
  async function matchesVerifiedHead(hash){
    const db=await openHouseholdDatabase(scope);
    const tx=db.transaction('financialHead','readonly'),done=completed(tx);
    const [head]=await Promise.all([
      requestResult(tx.objectStore('financialHead').getFields('current',['verified','sha256'])),done
    ]);
    return head?.verified===true&&head.sha256===hash;
  }
  async function pendingCloud(){
    const db=await openHouseholdDatabase(scope);
    const tx=db.transaction(['financialOutbox','operationReceipts','financialHead'],'readonly'),done=completed(tx);
    done.catch(()=>{});
    const outbox=tx.objectStore('financialOutbox');
    const [pointer,head]=await Promise.all([
      requestResult(outbox.get('current')),
      requestResult(tx.objectStore('financialHead').getFields('current',['verified','sha256','storageRevision']))
    ]);
    if(pointer?.status!=='pending'){await done;return null;}
    const [operation,receipt]=await Promise.all([
      requestResult(outbox.getFields(pointer.operationId,['operationId','status','sha256','storageRevision'])),
      requestResult(tx.objectStore('operationReceipts').get(pointer.operationId))
    ]);
    await done;
    // r56 could leave an acknowledged pointer behind after deleting the operation.
    if(!operation)return null;
    if(operation.status==='conflict')return null;
    if(!receipt||!head?.verified||operation.status!=='pending'||operation.operationId!==pointer.operationId
      ||operation.sha256!==pointer.sha256||receipt.sha256!==pointer.sha256
      ||operation.storageRevision!==pointer.storageRevision||receipt.storageRevision!==pointer.storageRevision)
      throw fail('storage-integrity','De synchronisatiewijzer mist een betrouwbaar financieel operatiebewijs.');
    return { ...pointer, headHash:head.sha256, headRevision:head.storageRevision };
  }

  async function readLegacyPending(){
    if(indexedDB.databases && !(await indexedDB.databases()).some(entry=>entry.name===`finize-imports-v1-${scope}`))return null;
    const db=await openHouseholdDatabase(scope);
    const tx=db.transaction(['financialOutbox','syncQueue','journal'],'readonly'),done=completed(tx);
    const pending=['pending','uncertain','conflict'];
    const [financial,imports,journal]=await Promise.all([
      requestResult(tx.objectStore('financialOutbox').getAllMatching({status:pending})),
      requestResult(tx.objectStore('syncQueue').getAll()),
      requestResult(tx.objectStore('journal').getAllMatching({status:[...pending,'draft']})),done
    ]);
    return {financial,imports,journal};
  }
  async function inspectOperation(id){
    const db=await openHouseholdDatabase(scope),tx=db.transaction(['financialHead','financialRecords','operationReceipts'],'readonly'),done=completed(tx);
    const [{head,records},receipt]=await Promise.all([financialSnapshot(tx),requestResult(tx.objectStore('operationReceipts').get(id)),done]);
    const state=head?decodeHouseholdState(head,records):null;
    if(head&&await backupDigest(JSON.stringify(state))!==head.sha256)throw fail('storage-integrity','Het operatiebewijs heeft geen betrouwbare financiële stand.');
    adoptBasis(head,records);
    return {state,receipt:receipt||null};
  }
  async function readManualReceipt(id,intentFingerprint){
    const db=await openHouseholdDatabase(scope),tx=db.transaction('operationReceipts','readonly'),done=completed(tx);
    const [receipt]=await Promise.all([requestResult(tx.objectStore('operationReceipts').get(id)),done]);
    if(receipt&&receipt.intentFingerprint!==intentFingerprint)
      throw fail('storage-operation-reused','Dit operatie-ID is al gebruikt voor een andere financiële wijziging.');
    return receipt||null;
  }
  async function readCloudSnapshot(){
    const db=await openHouseholdDatabase(scope),tx=db.transaction(stores,'readonly'),done=completed(tx);
    const financial=financialSnapshot(tx),pending=requestResult(tx.objectStore('financialOutbox').getAll()),queued=requestResult(tx.objectStore('syncQueue').getAll());
    const importsRead=(async()=>{const {head}=await financial;if(!head?.partialHistory)return requestResult(tx.objectStore('imports').getAll());const queue=await queued;return (await Promise.all([...new Set(queue.map(row=>row.importId||row.id))].map(id=>requestResult(tx.objectStore('imports').get(id))))).filter(Boolean);})();
    const receiptsRead=(async()=>{const rows=await pending;return (await Promise.all(rows.filter(row=>row.id!=='current'&&['pending','conflict'].includes(row.status)).map(row=>requestResult(tx.objectStore('operationReceipts').get(row.id))))).filter(Boolean);})();
    const journalsRead=(async()=>{const {head}=await financial;if(!head?.partialHistory)return requestResult(tx.objectStore('journal').getAll());const rows=await pending;return (await Promise.all([...new Set(rows.map(row=>row.conflictId).filter(Boolean))].map(id=>requestResult(tx.objectStore('journal').get(id))))).filter(Boolean);})();
    const [{head,records},imports,outbox,receipts,journals,importQueue]=await Promise.all([financial,importsRead,pending,receiptsRead,journalsRead,queued,done]);
    if(!head?.verified)throw fail('storage-migration','Synchronisatie vereist geverifieerde lokale opslag.');
    const state=decodeHouseholdState(head,records);
    if(await backupDigest(JSON.stringify(state))!==head.sha256)throw fail('storage-integrity','De lokale synchronisatiebasis heeft een afwijkende hash.');
    const operations=outbox.filter(row=>['pending','conflict'].includes(row.status)&&row.id!=='current').sort((a,b)=>a.storageRevision-b.storageRevision);
    const pointer=outbox.find(row=>row.id==='current');if(pointer&&!operations.some(row=>row.id===pointer.operationId))throw fail('storage-integrity','De synchronisatiewijzer mist een duurzaam operatiebewijs.');
    for(const row of operations){row.receipt=receipts.find(receipt=>receipt.id===row.id);if(!row.receipt||row.receipt.sha256!==row.sha256)throw fail('storage-integrity','Een lokaal operatiebewijs ontbreekt.');}
    return {state,imports,operations,head,importQueue,conflicts:journals.filter(row=>row.operation==='record-cloud-conflict'&&row.status==='conflict'),cloudBase:outbox.find(row=>row.id==='cloud-base')||null};
  }
  async function acknowledgeRecordCloud(ids,base,confirmedImports=[],resolution=null){
    const db=await openHouseholdDatabase(scope),tx=db.transaction(['financialOutbox','syncQueue','journal'],'readwrite',{durability:'strict'}),store=tx.objectStore('financialOutbox'),done=completed(tx),all=store.getAll();
    all.onsuccess=()=>{const selected=new Set(ids);for(const row of all.result)if(selected.has(row.id)&&row.id!=='current')store.delete(row.id);const pointer=all.result.find(row=>row.id==='current');if(pointer&&selected.has(pointer.operationId))store.delete('current');store.put({...clone(base),id:'cloud-base'});};
    for(const batch of confirmedImports){const queue=tx.objectStore('syncQueue'),read=queue.get(batch.id);read.onsuccess=()=>{const row=read.result;if(row&&row.operationId===batch.operationId&&Number(row.version)===Number(batch.version))queue.delete(batch.id);};}
    for(const resolved of resolution?(Array.isArray(resolution)?resolution:[resolution]):[]){const journal=tx.objectStore('journal'),read=journal.get(resolved.id);read.onsuccess=()=>{if(read.result)journal.put({...read.result,status:'resolved',resolution:clone(resolved)});};}
    await done;
  }
  async function preserveRecordConflict(conflict){
    const db=await openHouseholdDatabase(scope),tx=db.transaction(['journal','financialOutbox'],'readwrite',{durability:'strict'}),done=completed(tx),outbox=tx.objectStore('financialOutbox');
    tx.objectStore('journal').put({...clone(conflict),id:conflict.id,operation:'record-cloud-conflict',status:'conflict',scope});
    const all=outbox.getAll();all.onsuccess=()=>{for(const row of all.result)if(conflict.operationIds.includes(row.id))outbox.put({...row,status:'conflict',conflictId:conflict.id});};await done;
  }
  async function markRecordResolution(id,resolution){
    const db=await openHouseholdDatabase(scope),tx=db.transaction('journal','readwrite',{durability:'strict'}),done=completed(tx),journal=tx.objectStore('journal'),read=journal.get(id);
    read.onsuccess=()=>{if(!read.result||read.result.status!=='conflict'){tx.abort();return;}journal.put({...read.result,resolution:{...clone(resolution),outcome:'pending'}});};await done;
  }
  const cache=createPeriodCache({scope,openDatabase:()=>openHouseholdDatabase(scope)});
  const projections=createFinancialProjections({scope,openDatabase:()=>openHouseholdDatabase(scope),
    verifiedInventory:()=>({head:cachedHead,records:cachedRecords})});
  return {scope,cache,projections,load,commit,commitTransaction,commitTransactionFromBytes,rememberWriteBasis,readDirectedPublication,requiresFullBookForManualExpense,readManualForm,migrate,verifyAndActivate,acknowledgeCloud,readGenerationBase,needsProjectionRecovery,hasPendingCloudReceipt,matchesVerifiedHead,pendingCloud,readLegacyPending,inspectOperation,readManualReceipt,readCloudSnapshot,acknowledgeRecordCloud,preserveRecordConflict,markRecordResolution,get head(){return cachedHead&&clone(cachedHead);}};
}
