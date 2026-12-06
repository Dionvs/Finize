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

test('late retrieval of a dated closing proves month-end and repeated identical observations are compacted',()=>{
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
  assert.equal(state.bankBalanceObservations.length,3);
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
  const observe=(fetchedAt,balances)=>applyProviderObservations(state,
    stageProviderSnapshot({...base,runId:fetchedAt,fetchedAt,balances},state,null,[],()=>{}));
  assert.equal(get().balanceStatus,'unknown');
  observe('2026-12-31T22:55:00Z',[closing('2026-12-31','2845.00')]);
  assert.equal(get().balanceStatus,'provisional');
  assert.equal(get().savings.space,null);
  observe('2026-12-31T23:01:00Z',[closing('2026-12-31','2845.00'),
    {...closing('2027-01-01','9999.00'),balance_type:'XPCD',last_change_date_time:'2026-12-31T23:00:58Z'}]);
  assert.equal(get().balanceStatus,'confirmed');
  assert.equal(get().savings.balance,284500);
  assert.equal(get().savings.required,216000);
  assert.equal(get().savings.space,68500);
});
