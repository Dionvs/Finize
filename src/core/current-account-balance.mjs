import { normalizeBankInput } from '../import/bank-input-contract.mjs';
import { validCalendarDate } from '../import/import-identity.mjs';
import { isUsableProviderBalance, normalizeProviderBalances, providerBalanceTime, providerBankDay } from '../import/enable-banking-adapter.mjs';
import { selectAccountBalance } from './balance-checkpoints.mjs';

// Latest external current balance; never reclassify an expected balance as booked.
export function selectCurrentAccountBalance(state, options) {
  const {accountProfileId,scope,imports=[]}=options;
  const values=[...(state.bankBalanceObservations||[])];
  for(const batch of imports){
    if(batch.channel!=='bank-api'||batch.accountProfileId!==accountProfileId||batch.householdId!==scope.householdId||['deleted','withdrawn'].includes(batch.lifecycle)||!(state.importSummaries||[]).some(s=>s.id===batch.id&&!['deleted','withdrawn'].includes(s.lifecycle)))continue;
    const input=batch.rows?.find(r=>r.providerInput?.accountProfileId===accountProfileId)?.providerInput;
    if(!input?.provenance?.accountHash)continue;
    for(const value of batch.balanceObservations||[]){
      if(!value.unusable){values.push(value);continue;}
      // Recover the retained original response in memory; never migrate the import.
      try{values.push(...normalizeProviderBalances({householdId:scope.householdId,accountProfileId,account:{identificationHash:input.provenance.accountHash},fetchedAt:batch.providerSync?.fetchedAt,balances:[value.raw]},scope));}catch{}
    }
  }
  const {balance,conflict}=selectProviderBalance(state,options,values);
  return balance||{...selectAccountBalance(state,options),source:'reconstruction',externalConflict:conflict};
}

export function selectStoredProviderBalance(state,options){
  const values = state.bankBalanceObservations || [];
  return selectProviderBalance(state,options,options.additionalObservations?.length
    ? [...values,...options.additionalObservations] : values).balance;
}

export function selectMonthBoundaryBalance(state, {accountProfileId,scope,toDate,scheduledSlot}) {
  if (!validCalendarDate(toDate)) return null;
  const nextDay = new Date(Date.parse(toDate + 'T00:00:00Z') + 86400000).toISOString().slice(0,10);
  if (!nextDay.endsWith('-01') || scheduledSlot !== nextDay + 'T0001') return null;
  const values = (state.bankBalanceObservations || []).filter(row => row.accountProfileId === accountProfileId &&
    row.provenance?.scheduledSlot === scheduledSlot &&
    (row.provenance?.providerType === 'CLBD' ? row.facts?.asOfDate === toDate : row.facts?.asOfDate >= toDate));
  const options = {accountProfileId,scope,toDate:nextDay};
  const booked = selectProviderBalance(state,options,values.filter(row => row.provenance.providerType === 'CLBD'));
  if (booked.conflict) return null;
  const balance = booked.balance || selectProviderBalance(state,options,values.filter(row => row.provenance.providerType !== 'CLBD')).balance;
  return balance ? {...balance,scheduledSlot} : null;
}

function compareProviderBalances(a,b){
  const types=['XPCD','ITAV','ITBD','CLBD'];
  return b.sortAt-a.sortAt||Date.parse(b.fetchedAt)-Date.parse(a.fetchedAt)||
    types.indexOf(a.providerType)-types.indexOf(b.providerType);
}

export function newerProviderBalance(recorded,preview){
  return recorded&&(!preview||compareProviderBalances(recorded,preview)<=0)?recorded:preview;
}

function selectProviderBalance(state,{accountProfileId,scope,toDate},values){
  const matches=(state.accountProfiles||[]).filter(row=>row.id===accountProfileId);
  if(matches.length!==1||matches[0].status==='archived')return {balance:null,conflict:false};
  const candidates=[];
  for(const value of values){
    const result=normalizeBankInput(value,scope);if(!result.ok)continue;
    const r=result.record,{facts:f,provenance:p}=r;
    if(r.accountProfileId!==accountProfileId||r.channel!=='bank-api'||r.authority!=='enablebanking:ING:NL'||!isUsableProviderBalance(r))continue;
    const sortAt=providerBalanceTime(r);
    if(f.asOfDate>toDate||providerBankDay(p.fetchedAt)>toDate)continue;
    candidates.push({source:'external',accountProfileId,accountHash:p.accountHash,balanceCents:f.amountCents,balanceType:f.balanceType,boundary:f.boundary,providerType:p.providerType,observedAt:f.observedAt,asOfDate:f.asOfDate,fetchedAt:p.fetchedAt,authority:r.authority,observationId:r.identity.id,observationTimeBasis:p.observationTimeBasis,sortAt});
  }
  candidates.sort(compareProviderBalances);
  const selected=candidates[0];
  const conflict=selected&&candidates.some(c=>c.sortAt===selected.sortAt&&c.fetchedAt===selected.fetchedAt&&c.providerType===selected.providerType&&c.balanceCents!==selected.balanceCents);
  return {balance:conflict?null:selected||null,conflict:!!conflict};
}

export function attachCurrentBalance(state, options, projection, balance=null){
  if(projection.horizon?.endDate<options.asOfDate)return projection;
  const current=balance??selectCurrentAccountBalance(state,{...options,toDate:options.asOfDate});
  return {...projection,externalCurrentBalance:current,
    forecastNotice:current.source==='external'&&['expected','available'].includes(current.balanceType)
      ? 'De prognose begint bij de laatst ontvangen ING-stand. Een betaling kan hierin al verwerkt zijn terwijl de vaste last nog gepland staat. Totdat de transactie verwerkt en gekoppeld is, kan de prognose tijdelijk te voorzichtig zijn.' : null};
}
