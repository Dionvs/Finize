import {resolveTransactionAccountContext} from '../core/transaction-model.mjs';
import {backupDigest} from '../storage/migration-backups.mjs';

const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const activeImport=entry=>entry?.draft||entry?.localChoice||entry?.batch;
const housekeeping=new Set(['revision','updatedAt','updatedBy','selectedMonth','lastModified']);

function metadataOnly(operation){
  return Array.isArray(operation.changes)&&Array.isArray(operation.removed)&&!operation.removed.length&&
    operation.changes.every(({record,before})=>record.collection==='meta'&&!!before&&
      [...new Set([...Object.keys(record.value),...Object.keys(before.value)])].every(key=>
        housekeeping.has(key)||same(record.value[key],before.value[key])));
}

export async function reviewLegacyChanges(pending,askCloud){
  if(!pending)return [];
  const {financial,imports,journal}=pending;
  if(!financial.length&&!imports.length&&!journal.length)return [];
  const receipts=[...imports,...journal.flatMap(entry=>{
    const batch=activeImport(entry);
    return batch&&!batch.state?[{...batch,importId:entry.importId||batch.id}]:[];
  })].flatMap(entry=>{
    const id=entry.importId||entry.id;
    return typeof id==='string'&&/^[\w-]{1,180}$/.test(id)?[{
      id,version:Number(entry.version)||0,operationId:entry.operationId||''
    }]:[];
  });
  const distinct=[...new Map(receipts.map(row=>[JSON.stringify(row),row])).values()].slice(0,40);
  let proof;
  try{proof=await askCloud(distinct);}catch{/* Cloud verification can be retried without delaying account access. */}
  const covered=(id,version,operationId)=>distinct.some((row,index)=>
    row.id===id&&row.version===(Number(version)||0)&&row.operationId===(operationId||'')&&proof?.matchedImports?.includes(index));
  const operations=financial.filter(row=>row.id!=='current');
  const current=financial.find(row=>row.id==='current');
  const financialAlreadyInCloud=current?.sha256 && current.sha256===proof?.financialHash;
  const verified=new Set(operations.filter(row=>row.sha256&&row.sha256===proof?.financialHash||metadataOnly(row)).map(row=>row.id));
  const remaining=(financialAlreadyInCloud?[]:financial).filter(row=>row.id==='current'?!verified.has(row.operationId)&&!operations.some(op=>op.id===row.operationId):!verified.has(row.id))
    .map(row=>({kind:'Financiële wijziging',row}));
  for(const row of imports){
    if(!covered(row.importId||row.id,row.version,row.operationId))remaining.push({kind:'Importwachtrij',row});
  }
  for(const row of journal){
    const batch=activeImport(row);
    const chosen=batch?.state||row.local;
    if(chosen&&same(row.localImports,row.remoteImports)&&(same(chosen,row.cloudChoice?.state||row.remote)||proof?.financialHash&&await backupDigest(JSON.stringify(chosen))===proof.financialHash))continue;
    if(row.status==='draft'&&row.base&&row.draft&&same(row.base,row.draft)&&covered(row.importId,batch.version,batch.operationId))continue;
    // A confirmed batch does not prove that an uncommitted editor or conflict choice is identical.
    if(batch&&!chosen&&row.status!=='draft'&&!batch.rows?.length&&covered(row.importId||batch.id,batch.version,batch.operationId))continue;
    remaining.push({kind:row.status==='draft'?'Importconcept':'Synchronisatieconflict',row});
  }
  return remaining;
}

function visibleDetails(row,role){
  const chosen=activeImport(row), records=[];
  const localState=chosen?.state||row.local;
  const cloudState=row.cloudChoice?.state||row.remote;
  const accountProfiles=localState?.accountProfiles||[];
  const scope=value=>resolveTransactionAccountContext(value,{accountProfiles});
  const maySee=value=>[role,'gezamenlijk'].includes(scope(value).value);
  for(const change of row.changes||[]){
    if(['transactions','accountProfiles','balanceCheckpoints'].includes(change.record?.collection)&&maySee(change.record.value))
      records.push(change.record.value);
  }
  for(const record of row.removed||[]){
    if(record.collection==='transactions'&&maySee(record.value))records.push({...record.value,description:'Verwijdering · '+(record.value.description||'Transactie')});
  }
  if(localState && cloudState){
    const before=new Map((cloudState.transactions||[]).map(value=>[value.id,value]));
    for(const value of localState.transactions||[]){
      if(maySee(value)&&!same(value,before.get(value.id)))records.push(value);
    }
  }
  if(maySee(chosen)){
    const base=new Map((row.base?.rows||[]).map(value=>[value.id,value]));
    for(const value of chosen.rows||[]){
      const owner=scope(value);
      if((owner.reason==='missing-account-context'||owner.value===scope(chosen).value)&&!same(value,base.get(value.id)))records.push({
        date:value.processing?.processingDate||value.bankOriginal?.bankDate,
        description:value.processing?.description||value.bankOriginal?.description,
        amount:value.processing?.processedAmount??value.bankOriginal?.amount
      });
    }
  }
  return [...new Set(records.map(value=>[
    value.date||value.transactionDate||value.asOfDate,value.description||value.name||value.naam||value.note,
    Number.isFinite(value.amount)?new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'}).format(value.amount):Number.isFinite(value.amountCents)?(value.amountCents/100).toLocaleString('nl-NL',{style:'currency',currency:'EUR'}):''
  ].filter(Boolean).join(' · ')).filter(Boolean))];
}

export async function showLegacyReview(items,session){
  if(!items.length)return;
  const key='finize-reviewed-legacy:'+session.user.uid+':'+session.assignment.householdId;
  const signature=await backupDigest(JSON.stringify(items));
  if(localStorage.getItem(key)===signature||document.getElementById('finizeLegacyReview'))return;
  const add=(parent,tag,text)=>{
    const node=document.createElement(tag);node.textContent=text;parent.append(node);return node;
  };
  const panel=document.createElement('section');
  panel.id='finizeLegacyReview';panel.className='card';
  panel.setAttribute('aria-label','Oude lokale wijzigingen');
  const details=add(panel,'details','');
  add(details,'summary','Oude lokale wijzigingen bekijken');
  add(details,'p','Je cloudadministratie is actief. Deze gegevens blijven op dit apparaat en worden niet automatisch overgenomen.');
  const list=add(details,'ul','');
  for(const {kind,row} of items){
    const date=String(row.createdAt||row.queuedAt||'').slice(0,10);
    const li=add(list,'li',[kind,date].filter(Boolean).join(' · '));
    const records=visibleDetails(row,session.assignment.role);
    if(records.length){
      const values=add(li,'ul','');
      for(const value of records)add(values,'li',value);
    }else add(li,'p','Geen afzonderlijke gegevens voor jouw boek vastgesteld. Het oorspronkelijke bewijs blijft lokaal bewaard.');
  }
  const keep=add(details,'button','Cloudstand behouden');
  keep.type='button';keep.className='ghost';
  keep.onclick=()=>{
    localStorage.setItem(key,signature);
    panel.remove();
  };
  document.querySelector('.v4-main')?.prepend(panel);
}
