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
export async function prepareHistoricalSavings(state,{month,accountProfileId,scope,planState,source,options={}}){
  if(!monthPattern.test(month)||!planState||!source||source.scope!==scope?.householdId||
    !shaPattern.test(source.canonicalSha256)||!source.generation||!Number.isSafeInteger(source.revision)||
    source.revision!==Number(planState.meta?.revision)||source.referenceMonth!==month||
    await backupDigest(JSON.stringify(planState))!==source.canonicalSha256)return null;
  const captured=new Date(source.capturedAt),confirmed=new Date(source.confirmedAt);
  if(!Number.isFinite(captured.getTime())||!Number.isFinite(confirmed.getTime()))return null;
  const toDate=monthEnd(month),nextDay=shiftLiquidityDay(toDate,1),slot=nextDay+'T0001';
  if(formatDutch.format(captured)>nextDay+' 00:01:00'||formatDutch.format(confirmed)<nextDay+' 00:01:00'||captured>confirmed)return null;
  const balance=selectMonthBoundaryBalance(state,{accountProfileId,scope,toDate,scheduledSlot:slot});
  if(!balance||!Number.isSafeInteger(balance.balanceCents))return null;
  // A modern household forecast uses membership at the original close.
  // Never substitute the live membership or a later household allowance.
  let historicalOptions={...options};
  if(planState.meta?.book==='household'){
    if(!Array.isArray(source.members)||!shaPattern.test(source.membersSha256)||
        await backupDigest(JSON.stringify(source.members))!==source.membersSha256)return null;
    historicalOptions.monthlyForecast=(candidate,period)=>financialForecastForMonth(candidate,period,{members:source.members});
  }
  if(planState.meta?.book==='personal'&&source.requiresHouseholdBasis!==false)return null;
  const result=selectRecapSavings(planState,{...historicalOptions,accountProfileId,scope,toDate,balance,historical:true});
  if(!Number.isSafeInteger(result.required)||!Number.isSafeInteger(balance.balanceCents-result.required))return null;
  return {version,month,scope:scope.householdId,accountProfileId,balanceCents:balance.balanceCents,
    requiredCents:result.required,spaceCents:balance.balanceCents-result.required,
    bank:{scheduledSlot:slot,observationId:balance.observationId,providerType:balance.providerType,
      fetchedAt:balance.fetchedAt,accountHash:balance.accountHash},
    plan:{generation:source.generation,revision:source.revision,canonicalSha256:source.canonicalSha256,
      capturedAt:source.capturedAt,confirmedAt:source.confirmedAt}};
}

export function assertHistoricalSavingsRetained(before,after){
  for(const [month,entry] of Object.entries(before||{})){
    for(const [accountId,record] of Object.entries(entry?.historicalSavings||{})){
      if(JSON.stringify(record)!==JSON.stringify(after?.[month]?.historicalSavings?.[accountId])){
        throw Object.assign(new Error('De vastgelegde historische spaarruimte moet behouden blijven.'),{code:'historical-savings-conflict'});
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
