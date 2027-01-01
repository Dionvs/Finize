import test from 'node:test';
import assert from 'node:assert/strict';
import { automaticBankSlot, BANK_SCHEDULE, runAutomaticBankSync } from '../functions/src/bank-auto-sync.mjs';
import { clock, multiFixture } from './helpers/bank-multi-fixture.mjs';
import { metadataKey } from '../functions/src/bank-registry.mjs';
import { bankMetadataExpiry } from '../functions/src/bank-retention.mjs';
import { createBankService, createProviderClient } from '../functions/src/enable-banking.mjs';
import { generateKeyPairSync } from 'node:crypto';
import { applyProviderObservations, stageProviderSnapshot } from '../src/import/enable-banking-adapter.mjs';
import { selectAccountBalance } from '../src/core/balance-checkpoints.mjs';
import { readClosingPlanBasis } from '../functions/src/bank-profile.mjs';
import { cloudStateManifest, encodeCloudState } from '../src/storage/cloud-chunks.mjs';
import { importedPlanBasis, prepareHistoricalSavings, assertHistoricalSavingsRetained, recordHistoricalPlanBasis } from '../src/core/historical-savings.mjs';

const slot = '2026-10-25T0001';
const date = '2026-10-25';
const job = {id:slot,date};
const nextJob = {id:'2026-10-26T0001',date:'2026-10-26'};
const key = 'auto-snapshot-' + slot;
const closing = (asOf,amount='125.01') => ({
  balance_type:'CLBD', reference_date:asOf, balance_amount:{currency:'EUR',amount}
});
const deny = code => Object.assign(new Error(code),{code,status:code==='rate-limit'?429:409});
async function connected({balance=true,startAt=clock}={}) {
  const f=multiFixture(startAt);
  const provider=f.dependencies.provider;
  f.dependencies.provider=async(...args)=> {
    const response=await provider(...args);
    return args[1].endsWith('/balances')&&balance?{balances:[closing('2026-10-24')]}:response;
  };
  await f.adopt(true);
  await f.connect('gezamenlijk');
  f.calls.length=0;
  return f;
}
const call = (service,id='profile-dion',value=job) => service.syncAutomatically(value.id,value.date,id);

test('daily 00:01 in Amsterdam covers winter, summer, leap February and year transitions',()=>{
  assert.equal(BANK_SCHEDULE,'1 0 * * *');
  for(const [sent,expected] of [
    ['2027-01-31T23:01:00Z','2027-02-01T0001'],
    ['2024-02-29T23:01:00Z','2024-03-01T0001'],
    ['2025-02-28T23:01:00Z','2025-03-01T0001'],
    ['2026-12-31T23:01:00Z','2027-01-01T0001'],
    ['2026-03-29T22:01:00Z','2026-03-30T0001'],
    ['2026-10-25T23:01:00Z','2026-10-26T0001'],
    ['2026-04-30T22:01:00Z','2026-05-01T0001']
  ]) assert.equal(automaticBankSlot(sent,Date.parse(sent)+1000)?.id,expected);
  for(const sent of ['2026-02-27T22:55:00Z','2026-12-31T22:55:00Z','2026-04-30T21:55:00Z'])
    assert.equal(automaticBankSlot(sent,Date.parse(sent)),null);
  const old='2026-12-31T23:01:00Z';
  assert.equal(automaticBankSlot(old,Date.parse(old)+11*60000),null);
});

test('daily overlap imports transactions into their booking month when the bank delivers them late',async()=>{
  const startAt=Date.parse('2026-10-31T23:01:00Z');
  const f=await connected({startAt}), provider=f.dependencies.provider;
  const validUntil='2026-11-05T00:00:00Z';
  f.records.get('connection').validUntil=validUntil;
  f.sessions.get('session-dion').validUntil=validUntil;
  const booking=(id,day)=>({entry_reference:id,status:'BOOK',booking_date:day,
    transaction_amount:{amount:'10.00',currency:'EUR'},credit_debit_indicator:'DBIT'});
  const first=booking('october-first','2026-10-31'), late=booking('october-late','2026-10-31');
  const november=booking('november-first','2026-11-01');
  let published=[first,november];
  f.dependencies.provider=(method,path,...rest)=>{
    if(!path.includes('/transactions?'))return provider(method,path,...rest);
    const query=new URLSearchParams(path.split('?')[1]);
    assert(query.get('date_from')<='2026-10-31');
    assert(query.get('date_to')>='2026-11-01');
    return Promise.resolve({transactions:published});
  };
  const service=f.service(), profile=f.profiles.get('profile-dion');
  const state={accountProfiles:[profile],transactions:[]};
  const classify=original=>({processing:{processingDate:original.bankDate}});
  const collect=async(day,previous=null)=>{
    const plan=automaticBankSlot(new Date(f.dependencies.now()).toISOString(),f.dependencies.now());
    assert.equal(plan.date,day);
    assert.deepEqual(await call(service,profile.id,plan),{state:'complete'});
    const {snapshot,slot}=await service.automaticSnapshot('dion',profile.id);
    const draft=stageProviderSnapshot(snapshot,state,previous,[],classify);
    await service.automaticSnapshot('dion',profile.id,{slot,runId:snapshot.runId});
    return draft;
  };
  const firstDraft=await collect('2026-11-01');
  f.advance(86400000);
  published=[first,november,late];
  const next=await collect('2026-11-02',firstDraft);
  assert.equal(firstDraft.rows.length,2);
  assert.deepEqual(next.rows.map(row=>[row.bankOriginal.bookingDate,row.processing.processingDate,row.processingStatus]),[
    ['2026-10-31','2026-10-31','nakijken'],
    ['2026-11-01','2026-11-01','nakijken'],
    ['2026-10-31','2026-10-31','nakijken']
  ]);
});

test('server retrieves and stores two allowed accounts without a Firebase user token or PSU headers',async()=>{
  const f=await connected();
  let checked=0;
  const provider=f.dependencies.provider;
  f.dependencies.verifyToken=()=>{throw new Error('No user token in a scheduler run');};
  f.dependencies.provider=(method,path,body,headers)=>{
    if(path.includes('/accounts/')) {
      assert.deepEqual(headers,{});
      checked++;
    }
    return provider(method,path,body,headers);
  };
  const service=f.service();
  assert.deepEqual(await runAutomaticBankSync(service,job),{eligible:2,complete:2,partial:0,skipped:0,failed:0});
  assert.equal(checked,4);
  assert(f.records.get(key).pending);
  assert(f.records.get(metadataKey('profile-gezamenlijk',key,'profile-dion')).pending);
  assert(!JSON.stringify(f.records.get(key)).includes('session-dion'));
  assert.deepEqual(await runAutomaticBankSync(service,job),{eligible:2,complete:0,partial:0,skipped:2,failed:0});
  assert.equal(checked,4);
});

test('manual and scheduler requests share the same account lease',async()=>{
  const f=await connected();
  let release, reached;
  const started=new Promise(resolve=>{reached=resolve;});
  const pause=new Promise(resolve=>{release=resolve;});
  f.onTransactions(async path=>{if(path.includes('account-dion')){reached();await pause;}});
  const service=f.service(), working=call(service);
  await started;
  try {
    await assert.rejects(f.sync('dion'),{code:'synchronization-busy'});
    assert.deepEqual(await call(service,'profile-gezamenlijk'),{state:'complete'});
  } finally {release();}
  assert.deepEqual(await working,{state:'complete'});
  assert.equal(f.calls.filter(row=>row.path.includes('account-dion/transactions')).length,1);
});

test('read and acknowledge recheck ownership and booking evidence remains queued until matching receipt',async()=>{
  const f=await connected(), service=f.service();
  await call(service);
  await assert.rejects(service.automaticSnapshot('dara','profile-dion'),{code:'forbidden-user'});
  const {snapshot,slot:receipt}=await service.automaticSnapshot('dion','profile-dion');
  assert.equal(receipt,slot);
  assert.equal(snapshot.accountProfileId,'profile-dion');
  assert.equal(bankMetadataExpiry(key,f.records.get(key),clock),f.records.get(key).expiresAt);
  await assert.rejects(service.automaticSnapshot('dion','profile-dion',{slot,runId:'a'.repeat(36)}),{code:'connection-changed'});
  assert(f.records.get(key).pending);
  await service.automaticSnapshot('dion','profile-dion',{slot,runId:snapshot.runId});
  assert.equal(f.records.get(key).payload,undefined);
  assert.deepEqual(await service.automaticSnapshot('dion','profile-dion'),{snapshot:null});
  await service.automaticSnapshot('dion','profile-dion',{slot,runId:snapshot.runId});
});

test('one expired consent and one healthy consent get independent results',async()=>{
  const f=await connected();
  f.sessions.delete('session-dion');
  const service=f.service();
  assert.deepEqual(await runAutomaticBankSync(service,job),{eligible:2,complete:1,partial:0,skipped:0,failed:1});
  assert.equal(f.records.get('sync-status').lastAutomaticAttempt.issue,'reauthorization-required');
  assert.equal(f.records.get(key),undefined);
  assert.equal((await service.status('dion','profile-dion')).reauthorize,true);
});

test('rate limit blocks further calls across both sync modes, other successful evidence is kept',async()=>{
  const f=await connected(), provider=f.dependencies.provider;
  f.records.set('sync-status',{lastSuccessfulSync:{fetchedAt:'2026-10-24T00:01:00Z'}});
  f.dependencies.provider=(...args)=>{
    if(args[1].includes('account-dion/transactions'))
      throw Object.assign(deny('rate-limit'),{retryAt:clock+86400000});
    return provider(...args);
  };
  const service=f.service();
  await assert.rejects(call(service),{status:429});
  assert.equal(f.records.get('sync-status').retryAt,clock+86400000);
  assert.equal(f.records.get('sync-status').lastSuccessfulSync.fetchedAt,'2026-10-24T00:01:00Z');
  await assert.rejects(f.sync('dion'),{status:429});
  assert.equal(f.calls.filter(row=>row.path.includes('account-dion/balances')).length,0);
  f.advance(13 * 3600000);
  assert.equal((await call(service,'profile-dion',nextJob)).state,'skipped');
  assert.deepEqual(await call(service,'profile-gezamenlijk'),{state:'complete'});
});

test('rate limit without Retry-After blocks repeats for six hours',async()=>{
  const f=await connected(), provider=f.dependencies.provider;
  f.dependencies.provider=(...args)=>{
    if(args[1].includes('account-dion/transactions'))
      throw deny('rate-limit');
    return provider(...args);
  };
  await assert.rejects(call(f.service()),{status:429});
  assert.equal(f.records.get('sync-status').retryAt,clock+6*3600000);
  f.advance(6*3600000-1);
  await assert.rejects(f.sync('dion'),{status:429});
  f.advance(1);
  f.dependencies.provider=provider;
  assert.equal((await f.sync('dion')).complete,true);
});
test('provider Retry-After seconds survive an empty response body',async()=>{
  const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const provider=createProviderClient({applicationId:'fake',privateKey:()=>privateKey,now:()=>clock,fetchImpl:async()=>
    new Response(null,{status:429,headers:{'Retry-After':'600'}})});
  await assert.rejects(provider('GET','/accounts/a/balances'),error=>error.status===429&&error.retryAt===clock+600000);
});

test('bounded incomplete pagination retains staged evidence and does not replace last success',async()=>{
  const f=await connected(), provider=f.dependencies.provider;
  f.records.set('sync-status',{lastSuccessfulSync:{fetchedAt:'2026-10-24T00:01:00Z'}});
  f.dependencies.provider=(...args)=>args[1].includes('transactions?')?Promise.resolve({transactions:[],continuation_key:'repeat'}):provider(...args);
  const service=f.service();
  assert.deepEqual(await call(service),{state:'partial'});
  const {snapshot}=await service.automaticSnapshot('dion','profile-dion');
  assert.equal(snapshot.complete,false);
  assert.equal(snapshot.issue,'transactions-incomplete');
  assert.equal(f.records.get('sync-status').lastSuccessfulSync.fetchedAt,'2026-10-24T00:01:00Z');
});

test('missing balances stay missing and a late authorization change never delivers a snapshot',async()=>{
  const f=await connected({balance:false});
  assert.deepEqual(await call(f.service()),{state:'partial'});
  assert.deepEqual((await f.service().automaticSnapshot('dion','profile-dion')).snapshot.balances,[]);
  assert.equal(f.records.get('sync-status').lastSuccessfulSync,null);
  const other=await connected();
  other.onTransactions(()=>other.assignments.delete('dion@example.invalid'));
  await assert.rejects(call(other.service()),{code:'forbidden-household'});
  assert.equal(other.records.has(key),false);
});

test('failed staging has no success receipt and never erases a prior snapshot',async()=>{
  const f=await connected(), service=f.service();
  await call(service);
  const before=structuredClone(f.records.get(key));
  const provider=f.dependencies.provider;
  f.dependencies.provider=(...args)=>args[1].includes('transactions?')?
    Promise.resolve({transactions:[{description:'f'.repeat(650*1024)}]}):provider(...args);
  f.advance(13 * 3600000);
  await assert.rejects(call(createBankService(f.dependencies),'profile-dion',nextJob),
    {code:'automatic-snapshot-too-large'});
  assert.deepEqual(f.records.get(key),before);
  assert.equal(f.records.get('sync-status').lastAutomaticAttempt.issue,'automatic-sync-failed');
});

test('late retrieval of a dated closing proves month-end and a replay does not add an observation',()=>{
  const profile={id:'pay',identifier:'NL20INGB0001234567',status:'active',accountOwner:'gezamenlijk'};
  const state={accountProfiles:[profile],transactions:[],bankSyncStatus:{pay:{complete:false,fetchedAt:'2026-12-04T11:00:00Z'}}};
  const scope={householdId:'fake',accountProfiles:[profile]};
  let previous=null;
  function observe(fetchedAt,balances) {
    previous=stageProviderSnapshot({version:1,runId:fetchedAt,householdId:'fake',accountProfileId:'pay',
      account:{iban:profile.identifier,identificationHash:'fake-hash'},fetchedAt,fromDate:'2026-11-20',toDate:'2026-12-03',
      complete:true,balances,transactions:[]},state,previous,[],()=>{});
    applyProviderObservations(state,previous);
  }
  const monthEnd=()=>selectAccountBalance(state,{accountProfileId:'pay',toDate:'2026-11-30',scope,historicalClosing:true});
  observe('2026-11-30T22:55:00Z',[closing('2026-11-30')]);
  assert.equal(monthEnd().balanceCents,null);
  observe('2026-11-30T23:01:00Z',[closing('2026-11-30'),{...closing('2026-12-01','999.00'),balance_type:'XPCD',last_change_date_time:'2026-11-30T23:00:00Z'}]);
  assert.equal(monthEnd().balanceCents,12501);
  assert.equal(monthEnd().status,'confirmed');
  observe('2026-12-01T23:01:00Z',[closing('2026-11-30')]);
  observe('2026-12-01T23:01:00Z',[closing('2026-11-30')]);
  assert.equal(state.bankBalanceObservations.length,4);
  assert.equal(state.bankSyncStatus.pay.fetchedAt,'2026-12-04T11:00:00Z');
  observe('2026-12-02T23:01:00Z',[closing('2026-11-30','120.01')]);
  assert.equal(monthEnd().balanceCents,12001);
});
test('browser applies automatic snapshots once through the existing import flow and only acknowledges cloud proof',async()=>{
  const f=await connected();
  const service=f.service();
  await call(service);
  const { installBankConnection }=await import('../src/ui/bank-connection.mjs');
  const profile=f.profiles.get('profile-dion'), scope='synthetic-house';
  const state={accountProfiles:[profile],transactions:[],bankCoverage:[]};
  const calls=[],batches=new Map();
  let cloudReady=false,commits=0,renders=0;
  const root={
    state, CloudAdapter:{importScope:()=>scope,isConnected:()=>true,initialSyncComplete:true},
    FinizeAuth:{assignment:{bankAccess:true,householdId:scope},user:{getIdToken:async()=>'dion'}},
    FinizeUpdate4Runtime:{
      resolveProviderImportBase:async(_,id)=>batches.get(id),
      classifyOriginal:()=>({processing:{category:'Voorgesteld'},certainty:'zeker'}),
      ImportStore:{listImports:async()=>[...batches.values()],listSync:async()=>[]},
      persistImportDraft:async(_,draft)=>{
        batches.set(draft.id,draft);
        applyProviderObservations(state,draft);
        commits++;
      },
      flushImportSync:async()=>cloudReady
    },
    fetch:async(url,request)=>{
      const payload=JSON.parse(request.body);
      const ack=new URL(url).pathname.endsWith('/auto/ack');
      calls.push(ack?'ack':'next');
      return Response.json(await service.automaticSnapshot('dion',payload.accountProfileId,ack?payload:undefined));
    },
    renderActiveTab:()=>{renders++;}
  };
  const ui=installBankConnection(root);
  await ui.catchUpBook();
  assert.equal(commits,1);assert.equal(renders,1);assert(f.records.get(key).pending);
  const batch=[...batches.values()][0];
  assert.equal(batch.rows[0].processingStatus,'nakijken');
  assert.equal(batch.rows[0].approvalSource,'');
  batch.rows[0].processing.category='Handmatige keuze';
  cloudReady=true;
  await ui.resumeCatchUp();
  assert.equal(commits,1);
  assert.equal(calls.filter(item=>item==='ack').length,1);
  f.advance(13 * 3600000);
  const tomorrow={id:'2026-10-26T0001',date:'2026-10-26'};
  await call(service,'profile-dion',tomorrow);
  await ui.catchUpBook();
  assert.equal(commits,2);
  assert.equal([...batches.values()][0].rows.length,1);
  assert.equal([...batches.values()][0].rows[0].processing.category,'Handmatige keuze');
});
test('proved balances outlive the 45-day transaction queue and manual pulls also preserve them',async()=>{
  const f=await connected(), service=f.service();
  await call(service);
  const proofKey=f.records.get(key).proofKey;
  assert.match(proofKey,/^bank-balance-/);
  const proof=f.records.get(proofKey);
  assert.equal(bankMetadataExpiry(proofKey,proof,clock),null);
  assert.deepEqual(JSON.parse(proof.payload).transactions,[]);
  f.records.get(key).expiresAt=clock-1;
  const balance=await service.automaticSnapshot('dion','profile-dion');
  assert.equal(balance.balanceOnly,true);
  assert.equal(balance.snapshot.balances[0].balance_amount.amount,'125.01');
  await service.automaticSnapshot('dion','profile-dion',{slot:balance.slot,runId:balance.snapshot.runId});
  assert.equal(f.records.get(proofKey).pending,false);
  assert.equal(f.records.get(proofKey).payload,proof.payload);
  const manual=await f.sync('gezamenlijk');
  assert.equal(manual.complete,true);
  const manualBalance=await service.automaticSnapshot('dion','profile-gezamenlijk');
  assert.equal(manualBalance.balanceOnly,true);
  assert.equal(manualBalance.snapshot.runId,manual.runId);
});
test('automatic balance outage keeps booked rows pending and does not fabricate a zero balance',async()=>{
  const f=await connected(), provider=f.dependencies.provider;
  f.dependencies.provider=(...args)=>args[1].endsWith('/balances')?Promise.reject(deny('provider-unavailable')):provider(...args);
  const service=f.service();
  assert.deepEqual(await call(service),{state:'partial'});
  const {snapshot}=await service.automaticSnapshot('dion','profile-dion');
  assert.equal(snapshot.transactions.length,1);
  assert.deepEqual(snapshot.balances,[]);
  assert.equal(snapshot.issue,'balance-incomplete');
  assert.equal(f.records.get('sync-status').lastSuccessfulSync,null);
});
test('historical recap uses closing proof and never the January bank balance',async()=>{
  const {createRequire}=await import('node:module');
  const require=createRequire(import.meta.url);
  const {fixture,options}=require('./helpers/month-end-savings.cjs');
  const {selectMonthRecap}=await import('../src/core/month-recap.mjs');
  const state=fixture({asOf:'2026-12-31',first:1960});
  state.balanceCheckpoints=[];
  const profile=state.accountProfiles[0];
  const base={version:1,householdId:'legacy',accountProfileId:'joint',
    account:{iban:profile.identifier,identificationHash:'synthetic-joint'},fromDate:'2026-12-20',toDate:'2027-01-01',
    complete:true,transactions:[]};
  const get=()=>selectMonthRecap(state,{...options(state),month:'2026-12',now:new Date('2027-01-02T12:00:00Z'),primary:true});
  const observe=(fetchedAt,balances,scheduledSlot)=>applyProviderObservations(state,
    stageProviderSnapshot({...base,runId:fetchedAt,fetchedAt,balances,scheduledSlot},state,null,[],()=>{}));
  assert.equal(get().balanceStatus,'unknown');
  observe('2026-12-31T22:55:00Z',[closing('2026-12-31','2845.00')]);
  assert.equal(get().balanceStatus,'provisional');
  assert.equal(get().savings.space,null);
  observe('2026-12-31T23:01:00Z',[closing('2026-12-31','2845.00'),
    {...closing('2027-01-01','9999.00'),balance_type:'XPCD',last_change_date_time:'2026-12-31T23:00:58Z'}],'2027-01-01T0001');
  assert.equal(get().balanceStatus,'confirmed');
  assert.equal(get().savings.balance,284500);
  assert.equal(get().savings.required,null);
  assert.equal(get().savings.space,null);
});

test('latest observations bypass seven queued days for two accounts and retain the month boundary',async()=>{
  const f=await connected({startAt:Date.parse('2026-11-30T23:01:07Z')});
  for(const [key,value] of f.records) if(key.endsWith('connection'))value.validUntil='2026-12-15T00:00:00Z';
  for(const session of f.sessions.values()) session.validUntil='2026-12-15T00:00:00Z';
  const profiles=['profile-dion','profile-gezamenlijk'];
  let amount='600.00';
  const provider=f.dependencies.provider;
  f.dependencies.provider=(method,path,...rest)=>path.endsWith('/balances')
    ? Promise.resolve({balances:[{balance_type:'XPCD',balance_amount:{amount,currency:'EUR'}}]})
    : provider(method,path,...rest);
  const service=f.service();
  for(let day=1;day<=7;day++){
    amount=(600+day)+'.00';
    const slot=automaticBankSlot(new Date(f.dependencies.now()).toISOString(), f.dependencies.now());
    // Scheduler start is kept at 00:01; provider retrieval is seven seconds later.
    assert.equal(slot.date,'2026-12-0'+day);
    assert.deepEqual(await runAutomaticBankSync(service,slot),{eligible:2,complete:2,partial:0,skipped:0,failed:0});
    if(day<7)f.advance(86400000);
  }
  const {selectMonthBoundaryBalance,selectStoredProviderBalance}=await import('../src/core/current-account-balance.mjs');
  const {stageProviderSnapshots}=await import('../src/import/enable-banking-adapter.mjs');
  const reads=f.calls.length;
  const latest=await Promise.all(profiles.map(id=>service.readAutomatic('dion',id,'latest')));
  assert.equal(f.calls.length,reads);
  assert.deepEqual(latest.map(x=>[x.balance.balances[0].balance_amount.amount,x.balance.fetchedAt,x.balance.transactions.length]),[
    ['607.00','2026-12-06T23:01:07.000Z',0],['607.00','2026-12-06T23:01:07.000Z',0]
  ]);
  assert.equal((await f.store.listAutomatic(10)).length,7);
  for(const id of profiles){
    const {snapshots}=await service.readAutomatic('dion',id,'batch');
    assert.equal(snapshots.length,7);
    assert.equal(snapshots[0].snapshot.scheduledSlot,'2026-12-01T0001');
    const profile=f.profiles.get(id),scope={householdId:'synthetic-house',accountProfiles:[profile]};
    const state={accountProfiles:[profile],transactions:[]};
    const classify=()=>({processing:{category:'Voorgesteld'}});
    const rows=snapshots.map(x=>x.snapshot);
    const previous=stageProviderSnapshot(rows[0],state,null,[],classify);
    previous.rows[0].processing.category='Eigen keuze';
    previous.rows[0].approvalSource='manual';
    const grouped=stageProviderSnapshots(rows,state,previous,[],classify);
    applyProviderObservations(state,grouped);
    assert.equal(grouped.rows.length,1);
    assert.equal(grouped.rows[0].processing.category,'Eigen keuze');
    assert.equal(grouped.rows[0].approvalSource,'manual');
    assert.equal(state.bankCoverage.length,7);
    assert.equal(state.bankBalanceObservations.length,7);
    const boundaryOptions={accountProfileId:id,scope,toDate:'2026-11-30',scheduledSlot:'2026-12-01T0001'};
    const boundary=selectMonthBoundaryBalance(state,boundaryOptions);
    assert.equal(boundary.balanceCents,60100);
    assert.equal(boundary.providerType,'XPCD');
    assert.equal(boundary.fetchedAt,rows[0].fetchedAt);
    assert.equal(selectStoredProviderBalance(state,{...boundaryOptions,toDate:'2026-12-07'}).balanceCents,60700);
    for(const {snapshot,slot} of snapshots)
      await service.automaticSnapshot('dion',id,{slot,runId:snapshot.runId});
    assert.deepEqual(await service.readAutomatic('dion',id,'batch'),{snapshots:[]});
    assert.equal((await service.readAutomatic('dion',id,'latest')).balance.fetchedAt,rows.at(-1).fetchedAt);
    assert.equal(selectMonthBoundaryBalance(state,boundaryOptions).observationId,boundary.observationId);
  }
  f.advance(45*60000);
  amount='609.00';
  const manual=await service.sync('dion',{accountProfileId:profiles[0],fromDate:'2026-12-01',toDate:'2026-12-06'});
  const manualLatest=(await service.readAutomatic('dion',profiles[0],'latest')).balance;
  assert.equal(manualLatest.balances[0].balance_amount.amount,'609.00');
  assert.equal(manualLatest.fetchedAt,manual.fetchedAt);
  assert.equal((await service.readAutomatic('dion',profiles[1],'latest')).balance.balances[0].balance_amount.amount,'607.00');
});

test('November recap uses the original scheduled expected balance and leaves missing evidence unknown',async()=>{
  const {createRequire}=await import('node:module');
  const require=createRequire(import.meta.url);
  const {fixture,options}=require('./helpers/month-end-savings.cjs');
  const {selectMonthRecap}=await import('../src/core/month-recap.mjs');
  const state=fixture({asOf:'2026-11-30',first:1960});
  state.balanceCheckpoints=[];
  const profile=state.accountProfiles[0];
  const base={version:1,householdId:'legacy',accountProfileId:'joint',
    account:{iban:profile.identifier,identificationHash:'synthetic-joint'},fromDate:'2026-11-20',toDate:'2026-12-01',
    complete:true,transactions:[]};
  const get=()=>selectMonthRecap(state,{...options(state),month:'2026-11',now:new Date('2026-12-03T12:00:00Z'),primary:true});
  const observe=(fetchedAt,amount,scheduledSlot)=>applyProviderObservations(state,stageProviderSnapshot({
    ...base,fetchedAt,runId:fetchedAt,scheduledSlot,balances:[{balance_type:'XPCD',balance_amount:{amount,currency:'EUR'}}]
  },state,null,[],()=>{}));
  observe('2026-12-01T12:00:00Z','9900.00');
  const before = get();
  assert.equal(before.savings.balance,null);
  assert(before.messages.some(message=>message.includes('Maandgrensstand ontbreekt')));
  observe('2026-11-30T23:05:07Z','2845.00','2026-12-01T0001');
  const after=get();
  assert.equal(after.balanceStatus,'planning');
  assert.equal(after.savings.balance,284500);
  assert.equal(after.balanceObservation.fetchedAt,'2026-11-30T23:05:07Z');
  assert(after.messages.some(message=>message.includes('verwachte stand')));
  assert.deepEqual(after.actual,before.actual);
  assert.deepEqual(after.budgets,before.budgets);
  assert.deepEqual(after.goals,before.goals);
});

test('scheduled close preserves the prior-generation plan and members during an offline client interval',async()=>{
  const {createRequire}=await import('node:module');
  const {fixture,options}=createRequire(import.meta.url)('./helpers/month-end-savings.cjs');
  const original=fixture({asOf:'2026-11-30',first:1960});
  original.meta={...original.meta,schemaVersion:11,book:'household',bookOwner:'test-house',revision:7};
  const {descriptor}=await encodeCloudState(original,'generation-seven');
  const manifest=cloudStateManifest({...descriptor,complete:true},{
    syncVersion:7,commitId:'seven',updatedAt:'2026-11-29T18:00:00Z',updatedBy:'fixture'
  });
  const at=new Date('2026-11-30T23:01:00Z'),readTime={toDate:()=>at,isEqual:value=>value===readTime};
  const rows=new Map([
    ['accountLinks/test@example.com',{bookUid:'member',householdId:'test-house',role:'dion'}],
    ['accounts/member',{bankAccess:true,householdId:'test-house',role:'dion'}],
    ['householdBooks/test-house/budgetState/current',manifest],
    ['households/test-house',{members:['member']}],
    ['households/test-house/members/member',{uid:'member',householdId:'test-house',role:'dion',fromMonth:'2026-01'}]
  ]);
  const db={doc:path=>path,runTransaction:(action,settings)=>{
    assert.deepEqual(settings,{readOnly:true,readTime});
    return action({get:async path=>({data:()=>rows.get(path),readTime,updateTime:readTime})});
  }};
  const statement=await readClosingPlanBasis(db,readTime,{
    householdId:'test-house',accountOwner:'gezamenlijk',accountProfileId:'joint',uid:'member',email:'test@example.com',actorRole:'dion'
  },'2026-12-01T0001');
  assert.equal(statement.referenceMonth,'2026-11');
  assert.equal(statement.generation,'generation-seven');
  assert.deepEqual(statement.members,[{role:'dion',fromMonth:'2026-01'}]);
  const later=structuredClone(original);
  later.meta.revision=8;
  later.monthlyBudgets={};
  const scope={householdId:'household:test-house',accountProfiles:later.accountProfiles};
  const snapshot={version:1,householdId:scope.householdId,accountProfileId:'joint',runId:'original-run',
    account:{iban:original.accountProfiles[0].identifier,identificationHash:'synthetic-joint'},
    fetchedAt:'2026-11-30T23:01:14Z',fromDate:'2026-11-21',toDate:'2026-12-01',
    scheduledSlot:'2026-12-01T0001',complete:true,transactions:[],
    balances:[{balance_type:'XPCD',balance_amount:{amount:'2845.00',currency:'EUR'}}]};
  snapshot.historicalPlanBasis={...statement,accountHash:snapshot.account.identificationHash,runId:snapshot.runId,fetchedAt:snapshot.fetchedAt};
  const draft=stageProviderSnapshot(snapshot,later,null,[],()=>{});
  applyProviderObservations(later,draft);
  later.importSummaries=[{id:draft.id,version:draft.version,accountProfileId:'joint'}];
  const before=structuredClone(later);
  assert.equal(importedPlanBasis(later,[draft],'2026-11','joint',scope).generation,'generation-seven');
  assert.equal(importedPlanBasis(later,[draft],'2026-11','other',scope),null);
  assert.equal(importedPlanBasis(later,[{...draft,version:draft.version+1}],'2026-11','joint',scope),null);
  assert.equal(importedPlanBasis(later,[{...draft,lifecycle:'deleted'}],'2026-11','joint',scope),null);
  assert.deepEqual(later,before);
  // A repeated snapshot with existing coverage must repair the plan before acknowledgement.
  const {installBankConnection}=await import('../src/ui/bank-connection.mjs');
  let saved=0,ack=0;
  const root={state:later,CloudAdapter:{importScope:()=>scope.householdId,isConnected:()=>true,initialSyncComplete:true},
    FinizeAuth:{assignment:{bankAccess:true,householdId:scope.householdId},user:{getIdToken:async()=>'synthetic'}},
    FinizeUpdate4Runtime:{ImportStore:{listSync:async()=>[]},flushImportSync:async()=>true,
      persistImportDraft:async()=>assert.fail('Dubbele import')},
    commitChange:async change=>{change();saved++;return true;},renderActiveTab(){},
    fetch:async(url,request)=>{
      const {mode}=JSON.parse(request.body);
      if(mode==='latest')return Response.json({balance:snapshot});
      if(mode==='batch')return Response.json({snapshots:ack?[]:[{slot:snapshot.scheduledSlot,snapshot,balanceOnly:false}]});
      assert.equal(saved,1);
      ack++;
      return Response.json({});
    }};
  await installBankConnection(root).catchUpBook();
  assert.equal(saved,1);
  assert.equal(ack,1);
  assert.deepEqual(later.transactions,before.transactions);
  assert.equal(recordHistoricalPlanBasis(later,draft.historicalPlanBases[0],scope),false);
  const stored=later.monthRecords['2026-11'].historicalPlanBases.joint;
  const parameters={month:'2026-11',accountProfileId:'joint',scope,source:stored,options:options(original)};
  assert.equal((await prepareHistoricalSavings(later,{...parameters,planState:original})).balanceCents,284500);
  assert.equal(await prepareHistoricalSavings(later,{...parameters,planState:later}),null);
  assert.equal(await prepareHistoricalSavings(later,{...parameters,planState:original,
    source:{...stored,capturedAt:'2026-12-01T12:00:00Z'}}),null);
  assert.throws(()=>assertHistoricalSavingsRetained(later.monthRecords,{}),{code:'historical-savings-conflict'});
});

test('unusable queued transaction cannot discard the verified recent balance or acknowledge a run',async()=>{
  const {installBankConnection}=await import('../src/ui/bank-connection.mjs');
  const profile={id:'joint',identifier:'NL91ABNA0417164300',status:'active'};
  const scope='synthetic';
  const snapshot={version:1,runId:'synthetic-run',householdId:scope,accountProfileId:profile.id,
    account:{iban:profile.identifier,identificationHash:'synthetic-account'},
    fetchedAt:'2026-12-01T00:01:00+01:00',fromDate:'2026-11-20',toDate:'2026-12-01',
    balances:[{balance_type:'XPCD',balance_amount:{amount:'1000.19',currency:'EUR'}}],
    transactions:[{entry_reference:'invalid-amount',transaction_amount:{amount:'invalid',currency:'EUR'}}]};
  const state={accountProfiles:[profile],transactions:[]};
  let saved=0;
  const root={state,CloudAdapter:{importScope:()=>scope,isConnected:()=>true,initialSyncComplete:true},
    FinizeAuth:{assignment:{bankAccess:true,householdId:scope},user:{getIdToken:async()=>'synthetic'}},
    FinizeUpdate4Runtime:{resolveProviderImportBase:async()=>null,ImportStore:{listImports:async()=>[]},
      persistImportDraft:async()=>assert.fail('Ongeldige import kreeg toch een schrijfopdracht'),
      flushImportSync:async()=>assert.fail('Publicatie zonder importbewijs')},
    commitChange:async change=>{change(state);saved++;return true;},renderActiveTab(){},
    fetch:async(url,request)=>{
      const {mode}=JSON.parse(request.body);
      if(mode==='latest')return Response.json({balance:{...snapshot,transactions:[]}});
      if(mode==='batch')return Response.json({snapshots:[{slot:'2026-12-01T0001',snapshot,balanceOnly:false}]});
      assert.fail('ACK zonder opgeslagen import');
    }};
  const ui=installBankConnection(root);
  await ui.catchUpBook();
  await ui.catchUpBook();
  assert.equal(saved,1);
  assert.equal(state.bankBalanceObservations[0].facts.amountCents,100019);
  assert.equal(state.bankCoverage,undefined);
  assert.equal(ui.syncStatus(profile.id),'failed');
});
