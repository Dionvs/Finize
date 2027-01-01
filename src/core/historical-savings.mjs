import { backupDigest } from '../storage/migration-backups.mjs';
import { selectMonthBoundaryBalance } from './current-account-balance.mjs';
import { financialForecastForMonth } from './transaction-engine.mjs';
import { monthEnd, selectRecapSavings, shiftLiquidityDay } from './daily-liquidity.mjs';

const version = 1;
const shaPattern = /^[a-f0-9]{64}$/;
const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
const formatDutch = new Intl.DateTimeFormat('sv-SE',{
  timeZone:'Europe/Amsterdam',dateStyle:'short',timeStyle:'medium',hourCycle:'h23'
});

function validPlanTimes(source,month){
  const captured=new Date(source.capturedAt),confirmed=new Date(source.confirmedAt);
  if(!Number.isFinite(captured.getTime())||!Number.isFinite(confirmed.getTime()))return false;
  const slot=shiftLiquidityDay(monthEnd(month),1)+' 00:01:00';
  return captured<=confirmed&&formatDutch.format(confirmed)>=slot&&
    (source.version===1?formatDutch.format(captured)===slot:formatDutch.format(captured)<=slot);
}

export function readHistoricalSavings(state,month,accountProfileId,scope){
  const row=state.monthRecords?.[month]?.historicalSavings?.[accountProfileId];
  if(!row||row.version!==version||row.month!==month||row.scope!==scope?.householdId||
    row.accountProfileId!==accountProfileId||!Number.isSafeInteger(row.balanceCents)||
    !Number.isSafeInteger(row.requiredCents)||!Number.isSafeInteger(row.spaceCents)||
    row.spaceCents!==row.balanceCents-row.requiredCents)return null;
  const slot=shiftLiquidityDay(monthEnd(month),1)+'T0001';
  if(row.bank?.scheduledSlot!==slot||!row.bank.observationId||!row.bank.fetchedAt||
      !row.bank.providerType||!row.bank.accountHash||!shaPattern.test(row.plan?.canonicalSha256)||
      !row.plan?.generation||!row.plan?.capturedAt)return null;
  return row;
}

// planState and source are supplied by the verifier of the original closed
// generation. A caller that only has the current planning settings cannot
// produce a closure from them.
export async function prepareHistoricalSavings(state,{month,accountProfileId,scope,planState,householdState=null,source,options={}}){
  if(!monthPattern.test(month)||!planState||!source||source.scope!==scope?.householdId||
    !shaPattern.test(source.canonicalSha256)||!source.generation||!Number.isSafeInteger(source.revision)||
    source.revision!==Number(planState.meta?.revision)||source.referenceMonth!==month||
    await backupDigest(JSON.stringify(planState))!==source.canonicalSha256)return null;
  if(!validPlanTimes(source,month))return null;
  const toDate=monthEnd(month),nextDay=shiftLiquidityDay(toDate,1),slot=nextDay+'T0001';
  const balance=selectMonthBoundaryBalance(state,{accountProfileId,scope,toDate,scheduledSlot:slot});
  if(!balance||!Number.isSafeInteger(balance.balanceCents))return null;
  if(source.version===1&&(source.accountProfileId!==accountProfileId||source.scheduledSlot!==slot||
       source.accountHash!==balance.accountHash||source.fetchedAt!==balance.fetchedAt||
       !planState.accountProfiles?.some(profile=>profile.id===accountProfileId&&profile.status!=='archived')))return null;
  // A modern household forecast uses membership at the original close.
  // Never substitute the live membership or a later household allowance.
  let historicalOptions={...options};
  if(planState.meta?.book==='household'){
    if(!Array.isArray(source.members)||!shaPattern.test(source.membersSha256)||
        await backupDigest(JSON.stringify(source.members))!==source.membersSha256)return null;
    historicalOptions.monthlyForecast=(candidate,period)=>financialForecastForMonth(candidate,period,{members:source.members});
  }
  if(planState.meta?.book==='personal'){
    if(source.requiresHouseholdBasis===true){
      const joint=source.household;
      if(!joint||!['dion','dara'].includes(joint.role)||planState.meta.personalRole!==joint.role||
         householdState?.meta?.book!=='household'||householdState.meta.bookOwner!==joint.id||
         !shaPattern.test(joint.manifest?.totalSha256)||await backupDigest(JSON.stringify(householdState))!==joint.manifest.totalSha256||
         !Array.isArray(source.members)||!source.members.some(member=>member.role===joint.role)||
         await backupDigest(JSON.stringify(source.members))!==source.membersSha256)return null;
      historicalOptions.monthlyForecast=(candidate,period)=>financialForecastForMonth(candidate,period,{
        personalAllowance:financialForecastForMonth(householdState,period,{members:source.members}).owners[joint.role].allowance
      });
    }else{
      if(source.requiresHouseholdBasis!==false)return null;
      historicalOptions.monthlyForecast=(candidate,period)=>financialForecastForMonth(candidate,period);
    }
  }
  const result=selectRecapSavings(planState,{...historicalOptions,accountProfileId,scope,toDate,balance,historical:true});
  if(!Number.isSafeInteger(result.required)||!Number.isSafeInteger(balance.balanceCents-result.required))return null;
  return {version,month,scope:scope.householdId,accountProfileId,balanceCents:balance.balanceCents,
    requiredCents:result.required,spaceCents:balance.balanceCents-result.required,
    bank:{scheduledSlot:slot,observationId:balance.observationId,providerType:balance.providerType,
      fetchedAt:balance.fetchedAt,accountHash:balance.accountHash},
    plan:{generation:source.generation,revision:source.revision,canonicalSha256:source.canonicalSha256,
      capturedAt:source.capturedAt,confirmedAt:source.confirmedAt,
      ...(source.membersSha256?{membersSha256:source.membersSha256}:{}),
      ...(source.household?{householdGeneration:source.household.manifest.activeGeneration,
        householdSha256:source.household.manifest.totalSha256}:{})}};
}

export function recordHistoricalPlanBasis(state,source,scope){
  if(source?.version!==1||source.scope!==scope.householdId||!monthPattern.test(source.referenceMonth)||
     !shaPattern.test(source.canonicalSha256)||source.manifest?.totalSha256!==source.canonicalSha256||
     !source.generation||source.manifest?.activeGeneration!==source.generation||
     !Number.isSafeInteger(source.revision)||source.manifest?.revision!==source.revision||
     !validPlanTimes(source,source.referenceMonth)||!source.runId||
     !Array.isArray(source.members)||!shaPattern.test(source.membersSha256))return false;
  const {referenceMonth:month,accountProfileId,scheduledSlot}=source;
  const balance=selectMonthBoundaryBalance(state,{accountProfileId,scope,toDate:monthEnd(month),scheduledSlot});
  if(!balance||balance.accountHash!==source.accountHash||balance.fetchedAt!==source.fetchedAt)return false;
  const record=(state.monthRecords??={})[month]??={month,status:'open'};
  const bases=(record.historicalPlanBases??={});
  if(bases[accountProfileId])return false;
  bases[accountProfileId]=structuredClone(source);
  return true;
}

// Use a detached record so looking up a proof cannot modify any month.
export function importedPlanBasis(state,imports,month,accountProfileId,scope){
  for(const batch of imports||[]){
    if(batch.channel!=='bank-api'||batch.householdId!==scope?.householdId||
       batch.accountProfileId!==accountProfileId||['deleted','withdrawn'].includes(batch.lifecycle)||
       !state.importSummaries?.some(row=>row.id===batch.id&&row.accountProfileId===accountProfileId&&
         row.version===batch.version&&!['deleted','withdrawn'].includes(row.lifecycle))||
       !Array.isArray(batch.historicalPlanBases))continue;
    for(const proof of batch.historicalPlanBases){
      if(proof?.referenceMonth!==month||proof.accountProfileId!==accountProfileId)continue;
      const candidate={...state,monthRecords:{}};
      if(recordHistoricalPlanBasis(candidate,proof,scope))return proof;
    }
  }
  return null;
}

export function assertHistoricalSavingsRetained(before,after){
  for(const [month,entry] of Object.entries(before||{})){
    for(const key of ['historicalSavings','historicalPlanBases']){
      for(const [accountId,record] of Object.entries(entry?.[key]||{})){
        if(JSON.stringify(record)!==JSON.stringify(after?.[month]?.[key]?.[accountId])){
          throw Object.assign(new Error('Het vastgelegde historische spaarbewijs moet behouden blijven.'),{code:'historical-savings-conflict'});
        }
      }
    }
  }
}

export function recordHistoricalSavings(state,record){
  const {month,accountProfileId}=record;
  const scoped={monthRecords:{[month]:{historicalSavings:{[accountProfileId]:record}}}};
  if(!readHistoricalSavings(scoped,month,accountProfileId,{householdId:record.scope}))return false;
  const target=(state.monthRecords??={});
  const monthRecord=(target[month]??={month,status:'open'});
  const snapshots=(monthRecord.historicalSavings??={});
  if(snapshots[accountProfileId])return false;
  snapshots[accountProfileId]=structuredClone(record);
  return true;
}
