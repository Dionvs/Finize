import {financialForecastForMonth,categoryActuals,selectTransactionProjections} from './transaction-engine.mjs';
import {resolveVariableBudgetsForMonth,usesLegacyPersonalPlanning} from './planning-timeline.mjs';
import {personalMonthRemaining,personalMonthIncome} from './personal-month-summary.mjs';

// Only presentation values cross the account boundary. Never return source records.
export function sharedPersonalMonth(state,month,{hiddenKpis,personalAllowance}){
  if(!state)return null;
  const role=state.meta.personalRole || 'dion';
  const owner=financialForecastForMonth(state,month,{personalAllowance}).owners[role];
  const {total:income}=personalMonthIncome(state,month,role,{allowance:owner.allowance,showAllowance:true,salary:usesLegacyPersonalPlanning(state,month)?undefined:owner.salary});
  const actuals=categoryActuals(state,month,role);
  const used=Object.values(actuals).reduce((sum,value)=>sum+value,0);
  const result={month};
  if(!hiddenKpis.includes('income'))result.income=income;
  if(!hiddenKpis.includes('fixed'))result.fixed=owner.fixedBurden;
  if(!hiddenKpis.includes('saving'))result.remaining=personalMonthRemaining({income,fixed:owner.fixedBurden,usedBudget:used});
  if(!hiddenKpis.includes('variable')){
    result.budgets=resolveVariableBudgetsForMonth(state,month,role).map(row=>({name:row.post||row.categorie,amount:row.bedrag}));
    result.used=Math.round(used*100)/100;
    result.expenses=selectTransactionProjections(state,{month,account:role}).filter(row=>row.effects.realExpense>0 && !row.fixedOccurrenceId)
      .map(row=>({name:row.transaction.description || row.category,amount:row.effects.realExpense}));
  }
  result.goals=(state.spaardoelen?.[role] || []).map(goal=>({name:goal.naam,target:goal.doelbedrag,saved:goal.algespaard}));
  return result;
}
