import {selectActiveTransactions,selectTransactionProjections,representedFixedRefund,unmatchedMonthlyRefundTotal} from './transaction-engine.mjs';
import {resolvePlannedIncomeForMonth} from './planning-timeline.mjs';
const round2=value=>Math.round((value+Number.EPSILON)*100)/100;
import { decimalAmountToCents } from '../import/bank-input-contract.mjs';

/** Personal overview arithmetic; never adds income to the household or changes savings. */
export function personalMonthRemaining({income,fixed,usedBudget}){
  const cents=decimalAmountToCents(income)-decimalAmountToCents(fixed)-decimalAmountToCents(usedBudget);
  if(!Number.isSafeInteger(cents))throw new Error('Maandbedrag valt buiten het exacte centbereik.');
  return cents/100;
}

export function incomeSourceLabel(type){
  return {terugbetaling:'Terugbetalingen',vakantiegeld:'Vakantiegeld',nabetaling:'Nabetaling',vergoeding:'Vergoedingen',belastingteruggave:'Belastingteruggave','overige-inkomsten':'Overige inkomsten'}[type]||'Overige inkomsten';
}
export function personalIncomeAmount(row){
  return row.effects.incomeImpact || (['terugbetaling','refund'].includes(row.transactionType) ? row.amount : 0);
}

export function isAllowanceReceipt(row,owner){
  return owner!=='gezamenlijk'&&row.transactionType==='maandelijkse-bijdrage'&&row.financialFor===owner&&
    row.internalTransfer&&row.effects.accountCashflow>0;
}

export function personalMonthIncome(state,month,owner,{allowance,showAllowance,salary}){
  const refundOverride=state.monthlyRefundOverrides?.[month]?.[owner];
  const refund=Number.isFinite(Number(refundOverride))?round2(Number(refundOverride)):resolvePlannedIncomeForMonth(state,month,owner).refund;
  const monthTransactions=selectActiveTransactions(state,{month});
  const rows=selectActiveTransactions(state,{month,account:owner});
  const sources=new Map();
  if(salary!==undefined)sources.set('Salarissen',salary);
  if(showAllowance)sources.set('Zakgeld',round2(Number(allowance)||0));
  const add=(label,amount)=>{amount=round2(Math.abs(Number(amount)||0));if(amount)sources.set(label,round2((sources.get(label)||0)+amount));};
  selectTransactionProjections(state,{month,account:owner}).forEach(p=>{
    const type=p.transactionType,amount=personalIncomeAmount(p);
    if(!amount||type==='salaris')return;
    const label=incomeSourceLabel(type);
    add(label,amount);
  });
  const monthlyRefunds=unmatchedMonthlyRefundTotal(state,owner,month,monthTransactions);
  add('Vaste teruggaven',Math.max(0,refund-representedFixedRefund(state,owner,month,rows)));
  add('Persoonlijke teruggaven',monthlyRefunds);
  const items=[...sources.entries()].map(([label,amount])=>({label,amount}));
  return {total:round2(items.reduce((sum,item)=>sum+item.amount,0)),items};
}
