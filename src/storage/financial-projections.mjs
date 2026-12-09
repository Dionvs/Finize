import { csvFileDigest } from '../import/import-identity.mjs';
import { backupDigest } from './migration-backups.mjs';
import { profileCount } from './performance.mjs';
import { getTransactionAccountContext } from '../core/transaction-model.mjs';

export const FINANCIAL_CHANGE_CHANNEL = 'finize-financial-change';
const PROJECTION_VERSION = 1;
const CALCULATION_VERSION = 'v119.1';
const NS = 'financial-projection:';
const MAX_TRANSITIONS = 16;
const MAX_TRANSITION_RECORDS = 256;
const transitionId = revision => NS + 'revision:' + revision;
const primaryId = (scope, month, variant) => NS + 'primary:' + JSON.stringify([scope, month, variant]);
const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
const kinds = new Set(['dashboard', 'account-overview', 'account-month', 'transactions', 'actuals', 'liquidity', 'month-recap', 'savings-goal']);
const headFields = ['verified', 'partialHistory', 'storageVersion', 'schemaVersion', 'storageRevision', 'revision', 'sha256', 'operationId', 'migration'];

const read = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
const complete = transaction => {
  const done = new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onabort = transaction.onerror = () => reject(transaction.error || new Error('Projectietransactie afgebroken.'));
  });
  done.catch(() => {});
  return done;
};
const hash = value => backupDigest(JSON.stringify(value));
const equal = (left, right) => JSON.stringify(left) === JSON.stringify(right);

function keyFor(scope, key) {
  if (key.scope !== scope || !monthPattern.test(key.month) || !kinds.has(key.kind) ||
      typeof key.accountProfileId !== 'string' || typeof key.variant !== 'string') {
    throw new TypeError('Ongeldige scope of sleutel voor de financiële projectie.');
  }
  return NS + JSON.stringify([key.scope, key.accountProfileId, key.month, key.kind, key.variant]);
}

function basisFor(head, cloud) {
  if (!head?.verified || head.partialHistory || !head.sha256 || !head.operationId) return null;
  return {
    storageVersion: head.storageVersion,
    schemaVersion: head.schemaVersion,
    storageRevision: head.storageRevision,
    financialRevision: head.revision,
    sha256: head.sha256,
    operationId: head.operationId,
    migrationBinding: JSON.stringify(head.migration ?? null),
    cloudEpoch: cloud?.epoch ?? null
  };
}

async function currentBasis(tx) {
  const [head, cloud] = await Promise.all([
    read(tx.objectStore('financialHead').getFields('current', headFields)),
    read(tx.objectStore('financialOutbox').getFields('cloud-base', ['epoch']))
  ]);
  return basisFor(head, cloud);
}

// Available only on a verified complete book. Its source inventory was built by
// the canonical reader or writer and includes periods of the original bank day,
// reporting, fixed costs and refunds, even when they fall in different months.
function intersects(filter, row) {
  return (filter.collection === '*' || filter.collection === row.collection) &&
    (filter.recordId === undefined || filter.recordId === row.recordId) &&
    (!filter.months || (row.periods || []).some(month => filter.months.includes(month))) &&
    (!filter.accountProfileId || !row.accountProfileId || filter.accountProfileId === row.accountProfileId);
}

function revisionProof(basis) {
  return [basis.storageRevision, basis.financialRevision, basis.sha256, basis.operationId];
}

export function recordProjectionTransition(tx, before, after, changes, removed, scope,{manualExpense=false}={}) {
  if (changes.length + removed.length > MAX_TRANSITION_RECORDS) return;
  const parent = basisFor(before), child = basisFor(after);
  if (!parent || !child || parent.migrationBinding !== child.migrationBinding) return;
  const affected = new Map();
  for (const row of [...changes.flatMap(change => [change.before, change.record]), ...removed]) {
    if (!row) continue;
    const accountProfileId = row.value?.accountProfileId || '';
    const key = JSON.stringify([row.id, accountProfileId]);
    const existing = affected.get(key);
    const account=manualExpense&&row.collection==='transactions'?getTransactionAccountContext(row.value):null;
    const accounts=manualExpense&&row.collection==='transactions'
      ?[...new Set([...(existing?.accounts||[]),account])]:null;
    affected.set(key, {collection: row.collection, recordId: row.recordId, accountProfileId,
      periods: [...new Set([...(existing?.periods || []), ...(row.periods || [])])],...(accounts?{accounts}:{})});
  }
  const changeProofs=manualExpense?[
    ...changes.filter(change=>change.record.collection==='transactions').map(change=>({
      id:change.record.id,inserted:!change.before,sha256:csvFileDigest(JSON.stringify(change.record))
    })),
    ...removed.filter(row=>row.collection==='transactions').map(row=>({id:row.id,sha256:null}))
  ]:null;
  const proof = {from: revisionProof(parent), to: revisionProof(child), affected: [...affected.values()],
    ...(manualExpense?{manualExpense:true,changeProofs}:{})};
  const store = tx.objectStore('periodCache');
  const id = transitionId(child.storageRevision);
  store.put({id, scope, proof, sha256: csvFileDigest(JSON.stringify(proof)), lastUsed: Date.now()});
  if (child.storageRevision > MAX_TRANSITIONS) store.delete(transitionId(child.storageRevision - MAX_TRANSITIONS));
}

async function verifiedTransitions(cache,scope,old,basis){
  const delta=basis.storageRevision-old.storageRevision;
  if(delta<=0||delta>MAX_TRANSITIONS||old.migrationBinding!==basis.migrationBinding||
    old.storageVersion!==basis.storageVersion||old.schemaVersion!==basis.schemaVersion||old.cloudEpoch!==basis.cloudEpoch)return null;
  const rows=await Promise.all(Array.from({length:delta},(_,offset)=>
    read(cache.get(transitionId(old.storageRevision+offset+1)))));
  let cursor=revisionProof(old);
  for(const row of rows){
    if(!row||row.scope!==scope||csvFileDigest(JSON.stringify(row.proof))!==row.sha256||
      !equal(cursor,row.proof.from))return null;
    cursor=row.proof.to;
  }
  return equal(cursor,revisionProof(basis))?rows.map(row=>row.proof):null;
}

function dependenciesStillCurrent(transitions,dependencies){
  return !!transitions&&transitions.every(proof=>!dependencies.some(({filter})=>{
    const policy=filter.standaloneExpense;
    if(policy&&proof.manualExpense){
      const changes=proof.affected.filter(change=>change.collection==='transactions');
      if(!changes.length)return true;
      if(policy.physicalAccount)return changes.some(change=>
        !change.accounts?.length||change.accounts.some(owner=>!owner||owner===policy.physicalAccount));
      return changes.some(change=>!change.periods.length||change.periods.some(month=>
        policy.months.includes(month)||!policy.alwaysVisibleYears.includes(month.slice(0,4))));
    }
    return proof.affected.some(change=>intersects(filter,change));
  }));
}

async function verifiedStandaloneChanges(tx,transitions){
  if(!transitions?.length||transitions.some(proof=>!proof.manualExpense||proof.changeProofs?.length!==1))return null;
  const changes=new Map();
  for(const proof of transitions){
    const [{id,inserted,sha256}]=proof.changeProofs,previous=changes.get(id);
    // Reusing a removed ID can change the original source order.
    if(previous?.sha256===null&&sha256!==null)return null;
    const touched=proof.affected.filter(change=>change.collection==='transactions').flatMap(change=>change.periods);
    changes.set(id,{sha256,inserted:previous?.inserted??inserted,touched:[...(previous?.touched||[]),...touched]});
  }
  const store=tx.objectStore('financialRecords');
  const actual=await Promise.all([...changes].map(async([id,{sha256,inserted,touched}])=>{
    const record=await read(store.get(id));
    if(sha256===null)return record?null:{id,value:null,periods:[],touched,inserted};
    return record?.collection==='transactions'&&csvFileDigest(JSON.stringify(record))===sha256?
      {id,value:record.value,periods:record.periods,touched,inserted}:null;
  }));
  return actual.every(Boolean)?actual:null;
}

function selectionFor(filter, records) {
  if (typeof filter.collection !== 'string' ||
      (filter.months && (!Array.isArray(filter.months) || !filter.months.length || !filter.months.every(month => monthPattern.test(month)))) ||
      (filter.recordId !== undefined && typeof filter.recordId !== 'string') ||
      (filter.accountProfileId !== undefined && typeof filter.accountProfileId !== 'string')) {
    throw new TypeError('Ongeldige bronselectie voor de financiële projectie.');
  }
  const matches = [];
  for (const [id, encoded] of records) {
    const [collection, recordId] = JSON.parse(id);
    if (filter.collection !== '*' && filter.collection !== collection) continue;
    if (filter.recordId !== undefined && filter.recordId !== recordId) continue;
    if (filter.months || filter.accountProfileId) {
      const row = JSON.parse(encoded);
      if (!intersects(filter, {...row, accountProfileId: row.value?.accountProfileId})) continue;
    }
    matches.push([id, encoded]);
  }
  return matches.sort(([a], [b]) => a.localeCompare(b, 'en'));
}

export function createFinancialProjections({scope, openDatabase, verifiedInventory}) {
  const stores = ['financialHead', 'financialOutbox', 'periodCache'];
  let verifiedImports=null;

  async function getBasis() {
    const db = await openDatabase(), tx = db.transaction(stores, 'readonly'), done = complete(tx);
    const [basis] = await Promise.all([currentBasis(tx), done]);
    return basis;
  }

  async function readSourceImports() {
    const db = await openDatabase(), tx = db.transaction([...stores, 'imports'], 'readonly'), done = complete(tx);
    const [basis, source] = await Promise.all([currentBasis(tx),
      read(tx.objectStore('imports').readWithFingerprint(verifiedImports)), done]);
    verifiedImports=source;
    return {basis, importBasis: source.fingerprint, imports: source.records};
  }

  function saveProjection({importBasis=null,...project},expectedBasis){
    return saveProjections([project],expectedBasis,importBasis);
  }

  async function saveProjections(projects,expectedBasis,importBasis=null){
    if(!projects.length)return 'stored';
    // Capture the verified inventory before starting any asynchronous digest.
    const {head,records}=verifiedInventory();
    if(!expectedBasis||!equal(basisFor(head,{epoch:expectedBasis.cloudEpoch}),expectedBasis))return 'retry';
    const rows=await Promise.all(projects.map(async({key,result,filters,quality='verified'})=>{
      const id=keyFor(scope,key);
      if(!Array.isArray(filters)||!filters.length||!['verified','provisional','incomplete'].includes(quality))
        throw new TypeError('Projectie vereist expliciete bronselecties en een geldigheidsstatus.');
      const dependencies=await Promise.all(filters.map(async filter=>{
        if(!filter.workset&&filter.collection==='*'&&!filter.months&&!filter.accountProfileId&&filter.recordId===undefined)
          return {filter,count:records.size,completenessProof:expectedBasis.sha256};
        const selection=selectionFor(filter,records);
        return {filter,count:selection.length,completenessProof:await hash(selection),
          ...(filter.workset?{records:await Promise.all(selection.map(async([id,encoded])=>
            ({id,sha256:await backupDigest(encoded)})))}:{})};
      }));
      const proof={key,basis:expectedBasis,projectionVersion:PROJECTION_VERSION,
        calculationVersion:CALCULATION_VERSION,quality,dependencies,importBasis,result};
      return {id,scope,proof,sha256:await hash(proof),lastUsed:Date.now()};
    }));
    const db=await openDatabase();
    const tx=db.transaction(importBasis?[...stores,'imports']:stores,'readwrite',{durability:'strict'}),done=complete(tx);
    const [liveBasis,liveImportBasis]=await Promise.all([currentBasis(tx),
      importBasis&&read(tx.objectStore('imports').fingerprint())]);
    if(!equal(liveBasis,expectedBasis)||liveImportBasis!==importBasis){
      await done;
      return 'retry';
    }
    const cache=tx.objectStore('periodCache');
    for(const row of rows){
      const {key}=row.proof;
      if(['account-month','transactions','liquidity'].includes(key.kind))tx.rawObjectStore('periodCache').put(row);
      else cache.put(row);
      if(key.kind==='dashboard')cache.put({
        id:primaryId(scope,key.month,key.variant),key,scope,lastUsed:row.lastUsed
      });
    }
    await done;
    profileCount('projection.saved',rows.length);
    return 'stored';
  }

  async function advanceProjection(key,result,fromHash,toHash){
    if(!['account-month','dashboard','liquidity'].includes(key.kind))throw new TypeError('Een financiële leesprojectie is vereist.');
    const id=keyFor(scope,key),db=await openDatabase();
    const tx=db.transaction([...stores,'imports','financialRecords'],'readwrite'),done=complete(tx);
    const cache=tx.objectStore('periodCache');
    const [basis,row,count]=await Promise.all([currentBasis(tx),read(cache.get(id)),read(tx.objectStore('financialRecords').count())]);
    const proof=row?.proof;
    const [dependency]=proof?.dependencies??[];
    if(basis?.sha256!==toHash||!proof||row.scope!==scope||!equal(proof.key,key)||
      proof.quality!=='verified'||proof.projectionVersion!==PROJECTION_VERSION||
      proof.dependencies.length!==1||dependency?.filter.collection!=='*'||dependency.filter.workset||
      proof.calculationVersion!==CALCULATION_VERSION||csvFileDigest(JSON.stringify(proof))!==row.sha256){
      await done;
      return 'retry';
    }
    const [transition,importBasis]=await Promise.all([read(cache.get(transitionId(basis.storageRevision))),
      proof.importBasis?read(tx.objectStore('imports').fingerprint()):null]);
    const change=transition?.proof;
    if(transition?.scope!==scope||!change?.manualExpense||importBasis!==proof.importBasis||
      csvFileDigest(JSON.stringify(change))!==transition.sha256||!equal(change.to,revisionProof(basis))||
      change.from[0]!==basis.storageRevision-1){
      await done;
      return 'retry';
    }
    if(key.kind==='account-month'){
      const [storageRevision,financialRevision,sha256,operationId]=change.from;
      const before={...basis,storageRevision,financialRevision,sha256,operationId};
      if(sha256!==fromHash||(!equal(proof.basis,before)&&!dependenciesStillCurrent(
        await verifiedTransitions(cache,scope,proof.basis,before),proof.dependencies))){
        await done;
        return 'retry';
      }
    }else if(proof.basis.sha256!==fromHash||!(await verifiedTransitions(cache,scope,proof.basis,basis))?.every(
      entry=>entry.manualExpense&&entry.changeProofs?.length===1)){
      await done;
      return 'retry';
    }
    const updated=typeof result==='function'?result(proof.result):result;
    if(!updated){
      await done;
      return 'retry';
    }
    const next={...proof,basis,result:updated,dependencies:[{...dependency,count,completenessProof:toHash}]};
    tx.rawObjectStore('periodCache').put({id,scope,proof:next,sha256:csvFileDigest(JSON.stringify(next)),lastUsed:Date.now()});
    await done;
    profileCount('projection.advanced.'+key.kind);
    return 'stored';
  }

  async function readProjection(key,{includeWorkset=false,primary=false,repairLiquidity=false}={}) {
    const db = await openDatabase();
    const tx = db.transaction([...stores, 'imports', ...(includeWorkset||repairLiquidity?['financialRecords']:[])], 'readonly'), done = complete(tx);
    const cache = tx.objectStore('periodCache');
    const readKey = async () => {
      if (!primary) return key;
      const slot = await read(cache.get(primaryId(scope, key.month, key.variant)));
      return slot?.scope === scope && slot.key?.scope === scope && slot.key?.kind === 'dashboard' &&
        slot.key.month === key.month && slot.key.variant === key.variant ? slot.key : null;
    };
    const [basis, requested] = await Promise.all([currentBasis(tx), readKey()]);
    const row = requested && await read(cache.get(keyFor(scope, requested)));
    const proof = row?.proof;
    if (!basis || !proof || row.scope !== scope || !equal(proof.key, requested) ||
        proof.projectionVersion !== PROJECTION_VERSION || proof.calculationVersion !== CALCULATION_VERSION) {
      await done;
      return {status: 'missing'};
    }
    const verified=repairLiquidity&&proof.key.kind==='liquidity'
      ? hash(proof).then(sha=>sha===row.sha256):csvFileDigest(JSON.stringify(proof))===row.sha256;
    if(typeof verified!=='boolean')verified.catch(()=>{});
    const finish=async result=>{
      await done;
      return await verified?result:{status:'corrupt'};
    };
    if(verified===false)return finish({status:'corrupt'});
    if (proof.importBasis && await read(tx.objectStore('imports').fingerprint()) !== proof.importBasis)
      return finish({status:'stale',key:proof.key,lastResult:proof.result});
    if(!equal(proof.basis,basis)){
      const transitions=await verifiedTransitions(cache,scope,proof.basis,basis);
      if(!dependenciesStillCurrent(transitions,proof.dependencies)){
        const changes=repairLiquidity&&key.kind==='liquidity'&&proof.quality==='verified'?
          await verifiedStandaloneChanges(tx,transitions):null;
        return finish(changes?{status:'rebuildable',key:proof.key,basis,fromHash:proof.basis.sha256,result:proof.result,changes,
          importBasis:proof.importBasis}:{status:'stale',key:proof.key,lastResult:proof.result});
      }
    }
    const dependencies = includeWorkset && proof.dependencies.filter(dependency => dependency.filter.workset);
    const found = dependencies && await Promise.all(dependencies.map(dependency => Promise.all(
      dependency.records.map(record => read(tx.objectStore('financialRecords').get(record.id)))
    )));
    await done;
    if(!await verified)return {status:'corrupt'};
    if (includeWorkset) {
      if (!dependencies.length) return {status: 'missing'};
      for (const [index, records] of found.entries()) {
        const dependency = dependencies[index];
        const selected = records.map(record => record && [record.id, JSON.stringify(record)]);
        if (selected.some(record => !record) || selected.length !== dependency.count ||
            await hash(selected) !== dependency.completenessProof ||
            (await Promise.all(selected.map(([, encoded]) => backupDigest(encoded))))
              .some((digest, ordinal) => digest !== dependency.records[ordinal].sha256)) return {status: 'corrupt'};
        profileCount('projection.worksetRecords', selected.length);
      }
    }
    profileCount('projection.readHit');
    return {status: proof.quality, key: proof.key, basis, result: proof.result, ...(includeWorkset ? {records: found.flat()} : {})};
  }

  return {getBasis, readSourceImports, saveProjection, saveProjections, readProjection, advanceProjection,
    readPrimaryDashboard: (month, variant) => readProjection({month, variant}, {primary: true}), readWorkset: key => readProjection(key, {includeWorkset: true})};
}
