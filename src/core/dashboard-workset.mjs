import { transactionPeriodDependencies } from '../storage/period-projections.mjs';
import { createLiquiditySelector } from './daily-liquidity.mjs';
import { attachCurrentBalance, selectCurrentAccountBalance } from './current-account-balance.mjs';

export function dashboardWorkset(state,imports,month,chart,kpis){
  const months=[...new Set([month,...chart.requiredMonths,...kpis.requiredMonths])];
  const selection=transactionPeriodDependencies(state,months);
  const ids=new Set();
  for(const period of selection.values())for(const id of period)ids.add(id);
  const transactions=state.transactions.filter(row=>ids.has(row.id));
  if(transactions.length>Math.max(100,state.transactions.length/2))return null;

  const sources=new Map();
  for(const row of transactions){
    for(const ref of row.importReferences||[]){
      if(!sources.has(ref.batchId))sources.set(ref.batchId,new Set());
      sources.get(ref.batchId).add(ref.rowId);
    }
    if(row.importBatchId&&row.importTransactionId){
      if(!sources.has(row.importBatchId))sources.set(row.importBatchId,new Set());
      sources.get(row.importBatchId).add(row.importTransactionId);
    }
  }
  const compactImports=imports.map(batch=>({...batch,rows:(batch.rows||[]).filter(row=>
    sources.get(batch.id)?.has(row.id)||months.includes(row.bankOriginal?.bankDate?.slice(0,7))||
    months.includes(row.processing?.processingDate?.slice(0,7)))})).filter(batch=>batch.rows.length);
  return {state:{...state,transactions},imports:compactImports,months};
}

export function projectDashboardWorkset(workset,{month,asOfDate,period,profile,scope,monthlyForecast}){
  const {state,imports}=workset,accountProfileId=profile.id;
  const options={accountProfileId,asOfDate,scope:{householdId:scope,accountProfiles:state.accountProfiles||[]},imports};
  const balance=selectCurrentAccountBalance(state,{...options,toDate:asOfDate,importsAvailable:true});
  const calculate=createLiquiditySelector(state,imports);
  const args={...options,monthlyForecast,currentObservation:balance?{date:asOfDate,balance}:null};
  const kpis=attachCurrentBalance(state,args,calculate({...args,incomeKpis:true,monthEndSavingsMonth:month}),balance);
  const chart=calculate({...args,...period});
  return {kpis,chart};
}
