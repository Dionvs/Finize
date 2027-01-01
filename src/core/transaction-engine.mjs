import { isBankSource, sourceRecordKey, bankSourceForTransaction, bankSourceActive } from './bank-sources.mjs';
import { processingFamily, processingCents, splitDifference } from './processing-lines.mjs';
import { ACCOUNT_CONTEXTS, getTransactionAccountContext, getTransactionFinancialDestination, getTransactionSource, getTransactionProcessingStatus, getTransactionDate, getTransactionClassification, isTransactionFinanciallyActive } from './transaction-model.mjs';
import { allowanceDivision, usesLegacyPersonalPlanning, resolveRecurringAmount, resolvePlannedIncomeForMonth, resolveFixedExpensesForMonth, resolveVariableBudgetsForMonth } from './planning-timeline.mjs';
import { plannedOccurrences } from './recurring-occurrences.mjs';
import { resolveBudgetAssignment, budgetNameKey } from './budget-assignment.mjs';
import { profileCount } from '../storage/performance.mjs';
import { salaryPerson, salaryLink } from './salary-assignment.mjs';
import { applySavingsContributions } from './savings-contributions.mjs';
const copy=value=>JSON.parse(JSON.stringify(value));
const money=value=>Math.round((Number(value||0)+Number.EPSILON)*100)/100;
const cents=value=>Math.round(Number(value)*100);
const incomeTypes=new Set(['inkomen','salaris','vakantiegeld','nabetaling','vergoeding','belastingteruggave','overige-inkomsten']);
const savingsTypes=new Set(['sparen','naar-spaarrekening','van-spaarrekening']);
const transferTypes=new Set(['interne-overboeking','maandelijkse-bijdrage','extra-bijdrage']);
const monthOf=value=>/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(String(value))?String(value).slice(0,7):null;
export function transactionSourceKey(tx) {return sourceRecordKey(tx);}
export function getTransactionFinancialMonth(tx,{dimension='calendar',occurrence=null}={}) {
  if(dimension==='fixed')return occurrence?.month || tx.fixedOccurrenceMonth || tx.processing?.fixedOccurrenceMonth || monthOf(String(tx.fixedOccurrenceId||tx.processing?.fixedOccurrenceId||'').slice(-10));
  return monthOf(getTransactionDate(tx));
}
function amountOf(tx){return money(Math.abs(Number(tx.amount??tx.processing?.processedAmount??tx.bankOriginal?.amount??0)));}
function sourceCash(tx){
  if(Number.isFinite(Number(tx.bankOriginal?.amount)))return money(tx.bankOriginal.amount);
  if(tx.accountDelta!==undefined&&Number.isFinite(Number(tx.accountDelta)))return money(tx.accountDelta);
  const amount=amountOf(tx);return incomeTypes.has(getTransactionClassification(tx))||['van-spaarrekening','terugbetaling','refund'].includes(getTransactionClassification(tx))||tx.kind==='inkomen'?amount:-amount;
}
function replacementSuppresses(tx,state){return(state.manualTransactionReplacements||[]).some(row=>row.active!==false&&(row.manualTransaction?.id===tx.id||row.manualTransactionId===tx.id));}
function pairFor(tx,state){return(state.internalTransferPairs||[]).find(pair=>['bevestigd','confirmed','uitgevoerd'].includes(pair.status)&&pair.active!==false&&(pair.transactionIds||[]).some(id=>id===tx.id||id===tx.sourceTransactionId||((state.transactions||[]).find(row=>row.id===id)&&transactionSourceKey((state.transactions||[]).find(row=>row.id===id))===transactionSourceKey(tx))));}
function projectBaseTransaction(tx,{state={},materialized=false,sourceApproved=null,sourceCashflow=null,preparation=null}={}) {
  const sourceHeader=preparation?preparation.sources.get(tx.bankSourceId):bankSourceForTransaction(state,tx);
  const status=getTransactionProcessingStatus(tx),active=(sourceHeader?bankSourceActive(state,sourceHeader):!['withdrawn','deleted'].includes(tx.batchLifecycle))&&(sourceApproved??isTransactionFinanciallyActive(tx))&&status==='goedgekeurd'&&!replacementSuppresses(tx,state);
  const accountContext=getTransactionAccountContext(tx,{accountProfiles:state.accountProfiles||[]});let financialFor=getTransactionFinancialDestination(tx);
  let type=getTransactionClassification(tx);
  const linkedSource=(state.recurringIncomeSources||[]).find(source=>source.id===(tx.incomeSourceId||tx.processing?.incomeSourceId));
  if(linkedSource?.legacyKind==='salary'&&['salaris','inkomen'].includes(type))type='salaris';
  if(type==='salaris')financialFor=salaryPerson(tx,state)||financialFor;
  const amount=amountOf(tx),calendarMonth=getTransactionFinancialMonth(tx),key=transactionSourceKey(tx);
  const diagnostics=[];if(!accountContext)diagnostics.push({code:'ambiguous-account-context',id:tx.id});if(!calendarMonth)diagnostics.push({code:'missing-transaction-date',id:tx.id});
  const rawSplits=tx.processing?.splits||tx.splits;
  const processing=tx.processing||{},fixedId=tx.fixedOccurrenceId||processing.fixedOccurrenceId||'';
  const fixedMonth=fixedId?getTransactionFinancialMonth(tx,{dimension:'fixed'}):null;
  const fixed=type==='vaste-last'||!!(tx.fixedExpenseId||processing.fixedExpenseId||fixedId);
  const income=incomeTypes.has(type);
  const refund=type==='terugbetaling'||type==='refund';
  const special=savingsTypes.has(type)||transferTypes.has(type)||type==='terugbetaling-voorschot'||refund;
  const stored=tx.expenseImpact,legacyStored=stored!==undefined&&stored!==null&&stored!==''&&Number.isFinite(Number(stored));
  const paired=!!pairFor(tx,state);
  const budget=active&&!fixed&&!income&&!special&&!paired?money(legacyStored?Math.max(0,Number(stored)):amount):0;
  const realExpense=active&&!income&&!special&&!paired?amount:0;
  const cash=active?money(sourceCashflow??sourceCash(tx)):0;
  const pair=pairFor(tx,state),internal=transferTypes.has(type)||!!pair;
  const structural=savingsTypes.has(type)||type==='terugbetaling-voorschot';
  const effects={accountCashflow:cash,householdCashflow:cash,externalHouseholdCashflow:internal||structural?0:cash,unconfirmedTransferCashflow:internal&&!pair?cash:0,incomeImpact:active&&income&&!internal?amount:0,realExpense,budgetImpact:budget,fixedRealization:active&&fixedId?amount:0,savingsEffect:active&&savingsTypes.has(type)?amount:0,refundEffect:active&&refund?amount:0,advanceRepaymentEffect:active&&type==='terugbetaling-voorschot'?amount:0};
  const budgetItemId=tx.budgetItemId||processing.budgetItemId||'';
  let budgetRows=null;
  if(preparation&&calendarMonth&&financialFor&&!fixed&&!special&&!income){
    const key=calendarMonth+':'+financialFor;
    if(!preparation.budgets.has(key)){preparation.budgets.set(key,resolveVariableBudgetsForMonth(state,calendarMonth,financialFor));profileCount('financial.budgetPlanningReads');}
    budgetRows=preparation.budgets.get(key);
  }
  const budgetRow=calendarMonth&&financialFor&&!fixed&&!special&&!income?resolveBudgetAssignment(state,calendarMonth,financialFor,{category:tx.category||processing.category,budgetItemId},budgetRows):null;
  const result={id:tx.id,sourceKey:key,source:getTransactionSource(tx),accountContext,financialFor,status,active,internalTransfer:internal,transactionType:type,category:budgetRow?.post||budgetRow?.categorie||tx.category||processing.category||'Overig',budgetItemId:budgetRow?.id||budgetItemId,amount,calendarMonth,financialMonth:fixedMonth||calendarMonth,fixedMonth,fixedOccurrenceId:fixedId,fixedExpenseId:tx.fixedExpenseId||processing.fixedExpenseId||'',incomeSourceId:tx.incomeSourceId||processing.incomeSourceId||'',incomeOccurrenceId:tx.incomeOccurrenceId||processing.incomeOccurrenceId||'',splitId:tx.splitId||'',effects,diagnostics,transaction:tx};
  // Existing stored rows are already materialized processing lines, even though the source's
  // full split list is repeated on every row. Only an unmaterialized source is expanded.
  if(!materialized&&!tx.splitId&&Array.isArray(rawSplits)&&rawSplits.length){
    const cashIndex=rawSplits.findIndex(split=>split.include!==false&&split.transactionType!=='niet-meetellen');
    result.lines=rawSplits.map((split,index)=>projectBaseTransaction({...tx,...split,source:tx.source,bankOriginal:tx.bankOriginal,rawData:tx.rawData,accountContext:tx.accountContext,accountContextEvidence:tx.accountContextEvidence,account:tx.account,accountOwner:tx.accountOwner,accountProfileId:tx.accountProfileId,transactionDate:tx.transactionDate,date:tx.date,bookingDate:tx.bookingDate,importBatchId:tx.importBatchId,importTransactionId:tx.importTransactionId,processingStatus:tx.processingStatus,certainty:tx.certainty,reviewStatus:tx.reviewStatus,approvalSource:tx.approvalSource,approvedAt:tx.approvedAt,id:`${tx.id}:split:${split.id||index}`,splitId:split.id||String(index),sourceTransactionId:tx.id,expenseImpact:split.expenseImpact,amount:split.amount,transactionType:split.transactionType||(type==='vaste-last'?'uitgave':type),fixedExpenseId:split.fixedExpenseId||'',fixedOccurrenceId:split.fixedOccurrenceId||'',fixedOccurrenceMonth:split.fixedOccurrenceMonth||'',budgetOwner:split.budgetOwner||financialFor,financialFor:split.financialFor||split.budgetOwner||financialFor,category:split.category,budgetItemId:split.budgetItemId||'',processing:{...processing,...split,fixedExpenseId:split.fixedExpenseId||'',fixedOccurrenceId:split.fixedOccurrenceId||'',fixedOccurrenceMonth:split.fixedOccurrenceMonth||'',splits:[]}}, {state,materialized:true,sourceApproved:active,sourceCashflow:index===cashIndex?cash:0,preparation}));
    for(const dimension of ['incomeImpact','realExpense','budgetImpact','fixedRealization','savingsEffect','refundEffect','advanceRepaymentEffect'])result.effects[dimension]=money(result.lines.reduce((sum,line)=>sum+line.effects[dimension],0));
  }
  return result;
}
let renderProjections=null;

export function withRenderTransactionProjections(render,cache=new WeakMap()){
  if(renderProjections)return render();
  renderProjections=cache;
  try{return render();}
  finally{renderProjections=null;}
}

const projectionMonth=(row,dimension)=>dimension==='fixed'?row.fixedMonth:
  dimension==='budget'&&row.effects.refundCorrection?row.refundMonth:row.calendarMonth;

export function updateStandaloneExpenseProjection(cache,state,id,value){
  const basis=cache.get(state);
  if(!basis)return;
  const index=basis.rows.findIndex(row=>row.id===id);
  const before=index<0?null:basis.rows[index];
  const after=value?projectAllTransactions({...state,transactions:[value]})[0]:null;
  if(index<0){
    if(after)basis.rows.push(after);
  }else if(after)basis.rows[index]=after;
  else basis.rows.splice(index,1);
  for(const [dimension,months] of basis.months){
    const from=before&&projectionMonth(before,dimension),to=after&&projectionMonth(after,dimension);
    const previous=before&&months.get(from),position=previous?previous.indexOf(before):-1;
    if(position>=0)previous.splice(position,1,...(after&&from===to?[after]:[]));
    if(!after||before&&from===to)continue;
    if(!before){
      if(!months.has(to))months.set(to,[]);
      months.get(to).push(after);
    }else months.set(to,basis.rows.filter(row=>projectionMonth(row,dimension)===to));
  }
  if(before)basis.activeById?.delete(id);
  if(after?.active)basis.activeById?.set(id,after);
  for(const row of [before,after])if(row)basis.budgetActuals?.delete(projectionMonth(row,'budget'));
}

function transactionBasis(state){
  let basis=renderProjections?.get(state);
  if(!basis){
    basis={rows:projectAllTransactions(state),months:new Map()};
    renderProjections?.set(state,basis);
  }
  return basis;
}

export function selectTransactionProjections(state,{month=null,dimension='calendar',account=null,owner=null,includeInactive=false}={}) {
  if(state?.__finizePartialHistory)state=periodDependencyState(state,month);
  const basis=transactionBasis(state);
  let rows=basis.rows;
  if(month&&renderProjections){
    if(!basis.months.has(dimension)){
      const months=new Map();
      for(const row of rows){
        const key=projectionMonth(row,dimension);
        if(!months.has(key))months.set(key,[]);
        months.get(key).push(row);
      }
      basis.months.set(dimension,months);
    }
    rows=basis.months.get(dimension).get(month)||[];
  }
  return rows.filter(p=>(includeInactive||p.active)&&(!month||renderProjections||projectionMonth(p,dimension)===month)&&
    (!account||p.accountContext===account)&&(!owner||p.financialFor===owner));
}

function projectAllTransactions(state){
  profileCount('financial.projectionCalls');
  const preparation={sources:new Map(),budgets:new Map()};
  for(const source of state.transactions||[])if(isBankSource(source)&&!preparation.sources.has(source.bankSourceId))preparation.sources.set(source.bankSourceId,source);
  const groups=new Map();(state.transactions||[]).filter(tx=>!isBankSource(tx)).forEach(tx=>{const key=transactionSourceKey(tx);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(tx);});
  const projections=[];
  groups.forEach(group=>{
    const csvMaterialized=group.some(tx=>tx.importBatchId&&tx.importTransactionId&&(tx.splitId||tx.accountDelta!==undefined))||group.length>1;
    const approved=group.every(tx=>['goedgekeurd','niet-meetellen'].includes(getTransactionProcessingStatus(tx)))&&group.some(isTransactionFinanciallyActive);
    const cashTarget=group.find(isTransactionFinanciallyActive);
    const cashEvidence=group.find(tx=>tx.bankOriginal)||group.find(tx=>Number(tx.accountDelta)!==0)||group[0];
    group.forEach(tx=>{
      const p=projectBaseTransaction(tx,{state,materialized:csvMaterialized,sourceApproved:approved,sourceCashflow:csvMaterialized?(tx===cashTarget?sourceCash(cashEvidence):0):null,preparation});
      projections.push(...(p.lines||[p]));
    });
  });
  applySavingsAndRefundEffects(projections,state);
  applySavingsContributions(projections,state);
  return projections;
}
export function selectActiveTransactions(state,options={}) {
  const seen=new Set();return selectTransactionProjections(state,options).map(p=>p.transaction).filter(tx=>{if(seen.has(tx.id))return false;seen.add(tx.id);return true;});
}
export function periodDependencyState(state,month){
  if(!state?.__finizePartialHistory)return state;
  if(!month||!state.verifiedPeriods?.includes(month)||!state.__finizePeriodContext?.periods?.some(row=>row.month===month))throw Object.assign(new Error('Een vereiste financiële periode is niet geverifieerd. Ontbrekende historie is geen nul.'),{code:'period-incomplete'});
  return {...state,__finizePartialHistory:false};
}
export function selectDependencyProjections(state,options={}){
  if(state?.__finizePartialHistory&&!state.__finizePeriodContext?.periods?.length)throw Object.assign(new Error('De financiële afhankelijkheidsbasis ontbreekt.'),{code:'period-incomplete'});
  return selectTransactionProjections(state?.__finizePartialHistory?{...state,__finizePartialHistory:false}:state,options);
}
export function sumProjectionEffects(projections,dimension){
  return money(projections.reduce((sum,p)=>sum+Number(p.effects[dimension]||0),0));
}
export function sumTransactionEffects(state,dimension,options={}) {
  if(state?.__finizePartialHistory&&!options.month){
    if(options.account||options.owner)throw Object.assign(new Error('Kies een geverifieerde maand voor een rekening- of eigenaartotaal.'),{code:'period-incomplete'});
    const proof=state.__finizePeriodContext,base=proof?.localCumulative||JSON.parse(proof?.global?.payload||'null');
    if(!Number.isSafeInteger(base?.totalsCents?.[dimension]))throw Object.assign(new Error('De vereiste cumulatieve projectie ontbreekt.'),{code:'period-incomplete'});
    return base.totalsCents[dimension]/100;
  }
  return sumProjectionEffects(selectTransactionProjections(state,{...options,...(dimension==='budgetImpact'?{dimension:'budget'}:{})}),dimension);
}
export function categoryActuals(state,month,owner) {
  const result={};selectTransactionProjections(state,{month,dimension:'budget'}).forEach(p=>{const category=p.effects.refundCorrection?p.refundCategory:p.category;if((!owner||p.financialFor===owner)&&p.effects.budgetImpact&&!p.directBudgetAllocations?.length)result[category]=money((result[category]||0)+p.effects.budgetImpact);(p.directBudgetAllocations||[]).filter(a=>!owner||(a.budgetOwner||p.financialFor)===owner).forEach(a=>{result[a.category]=money((result[a.category]||0)-a.amount);});});return result;
}
export function createBudgetActuals(state,month,owner,{acceptProjection,resolvedRows}={}){
  const budgets=resolvedRows??resolveVariableBudgetsForMonth(state,month,owner);
  const assignments=new Map(),totals=new Map();
  const resolveKey=(category,id)=>{
    const name=budgetNameKey(category),lookup=id?'id:'+id:'name:'+name;
    if(!assignments.has(lookup)){
      const budget=resolveBudgetAssignment(state,month,owner,{category,budgetItemId:id},budgets);
      assignments.set(lookup,budget?'id:'+budget.id:!id&&name?'name:'+name:null);
    }
    return assignments.get(lookup);
  };
  for(const p of selectTransactionProjections(state,{month,dimension:'budget'})){
    if(acceptProjection&&!acceptProjection(p))continue;
    if(p.directBudgetAllocations?.length){
      const impacts=new Map();
      for(const allocation of p.directBudgetAllocations){
        if((allocation.budgetOwner||p.financialFor)!==owner)continue;
        const key=resolveKey(allocation.category,allocation.budgetItemId);
        if(key)impacts.set(key,(impacts.get(key)||0)-allocation.amount);
      }
      for(const [key,amount] of impacts)totals.set(key,(totals.get(key)||0)+amount);
    }else if(p.financialFor===owner){
      const key=resolveKey(p.effects.refundCorrection?p.refundCategory:p.category,p.effects.refundCorrection?'':p.budgetItemId);
      if(key)totals.set(key,(totals.get(key)||0)+p.effects.budgetImpact);
    }
  }
  return (category,budgetItemId='')=>money(totals.get(budgetItemId?'id:'+budgetItemId:resolveKey(category,'')));
}

export function budgetActual(state,month,owner,category,budgetItemId='',options){
  if(options||!renderProjections||state.__finizePartialHistory)
    return createBudgetActuals(state,month,owner,options)(category,budgetItemId);
  const basis=transactionBasis(state),actuals=basis.budgetActuals??=new Map();
  if(!actuals.has(month))actuals.set(month,new Map());
  const byOwner=actuals.get(month);
  if(!byOwner.has(owner))byOwner.set(owner,createBudgetActuals(state,month,owner));
  return byOwner.get(owner)(category,budgetItemId);
}

export function fixedOccurrenceActuals(state,occurrence) {
  const rows=selectTransactionProjections(state,{month:occurrence.month,dimension:'fixed'}).filter(p=>p.fixedOccurrenceId===occurrence.id);
  const actual=money(rows.reduce((sum,p)=>sum+p.effects.fixedRealization,0)),planned=money(occurrence.amount);
  return {planned,actual,deviation:money(actual-planned),paid:rows.length>0,status:rows.length?'Betaald':'Niet betaald',rows};
}
export function actualIncomeForMonth(state,month,owner=null) {
  const rows=selectTransactionProjections(state,{month}).filter(p=>p.effects.incomeImpact>0);
  if(rows.length)return {amount:money(rows.filter(p=>!owner||p.financialFor===owner).reduce((sum,p)=>sum+p.effects.incomeImpact,0)),source:'transactions',rows};
  const override=state.actualIncomeOverrides?.[month],manual=owner?override?.[owner]:override?.total;
  return {amount:Number.isFinite(Number(manual))?money(manual):0,source:manual!==undefined?'manual-correction':'none',rows:[]};
}
// Legacy links require an existing person or salary source. Never guess by amount/name.
export function legacySalaryForecastOwners(state,month){
  const result=new Map();
  for(const p of selectTransactionProjections(state,{month}))if(p.transactionType==='salaris'&&p.effects.incomeImpact>0){
    try{const link=salaryLink(p.transaction,state);result.set(p.id,link.salaryPersonId);}
    catch(error){if(error.code==='salary-person-required')Object.assign(error,{salaryReviewMonth:month,salaryReviewTransactionId:p.transaction.id});throw error;}
  }
  return result;
}
export function incomeProjectionForMonth(state,month,owner,planned,{legacyOwners=new Map()}={}) {
  const rows=selectTransactionProjections(state,{month}).filter(p=>p.effects.incomeImpact>0&&(legacyOwners.get(p.id)||p.financialFor)===owner),salary=rows.filter(p=>p.transactionType==='salaris');
  return {salary:salary.length?money(salary.reduce((sum,p)=>sum+p.effects.incomeImpact,0)):money(planned.salary),salaryActual:salary.length>0,extra:money(rows.filter(p=>p.transactionType!=='salaris').reduce((sum,p)=>sum+p.effects.incomeImpact,0)),rows};
}
export function validateTransactionProcessing(source,{fixedOccurrences=null,validFixedId=null,goalExists=null,refundCategoryExists=null}={}) {
  const p=source.processing||source,errors=[];
  const amount=p.processedAmount??source.amount??source.bankOriginal?.amount;
  const validMoney=value=>value!==null&&value!==undefined&&String(value).trim()!==''&&Number.isFinite(Number(value))&&Number.isSafeInteger(cents(value))&&Math.abs(Number(value)*100-cents(value))<1e-6;
  if(!validMoney(amount))errors.push({code:'amount',message:'Bedrag moet een geldig bedrag in eurocenten zijn.'});
  const splits=p.splits??source.splits;
  if(splits!==undefined&&!Array.isArray(splits))errors.push({code:'splits',message:'Ongeldige splitstructuur.'});
  if(Array.isArray(splits)&&splits.length){
    const signed=splits.some(split=>Number(split.amount)<0);
    const total=splits.reduce((sum,split)=>sum+(validMoney(split.amount)?cents(split.amount):0),0);
    const expected=signed?(Number(amount)<0?cents(amount):-Math.abs(cents(amount))):Math.abs(cents(amount));
    if(total!==expected||splits.some(split=>!validMoney(split.amount))){const diff=Math.abs(expected)-Math.abs(total),format=c=>(c/100).toLocaleString('nl-NL',{style:'currency',currency:'EUR'});errors.push({code:'splits',field:'amount',expectedCents:Math.abs(expected),actualCents:Math.abs(total),differenceCents:diff,message:diff>0?`Er is ${format(Math.abs(total))} verdeeld. Nog ${format(diff)} te verdelen.`:diff<0?`De splitsingen zijn samen ${format(-diff)} hoger dan het transactiebedrag.`:'Vul alle splitbedragen in gehele eurocenten in.'});}
  }
  (Array.isArray(splits)&&splits.length?splits:[p]).forEach((line,index)=>{
    const start=errors.length;
    const type=line.transactionType||p.transactionType||source.transactionType||source.kind;
    if(p.editorVersion>=113&&splits?.length&&processingFamily(type)!==processingFamily(p.transactionType)&&type!=='niet-meetellen')errors.push({code:'split-family',field:'transactionType',message:'Kies een bestemming binnen het hoofdtype van deze transactie.'});
    if(!type)errors.push({code:'split-fields',field:'transactionType',message:'Kies een verwerkingstype.'});
    if(!line.category&&!savingsTypes.has(type)&&type!=='niet-meetellen')errors.push({code:'split-fields',field:'category',message:'Kies een budgetcategorie.'});
    if(!ACCOUNT_CONTEXTS.includes(line.budgetOwner||line.financialFor||p.budgetOwner||source.financialFor))errors.push({code:'split-fields',field:'budgetOwner',message:'Kies de budgeteigenaar.'});
    const fixed=line.fixedExpenseId||(!splits?.length?p.fixedExpenseId:'');
    const occurrenceId=line.fixedOccurrenceId||(!splits?.length?p.fixedOccurrenceId:'');
    if(occurrenceId&&!fixed)errors.push({code:'fixed-choice',message:'Kies de vaste last die bij het geplande betaalmoment hoort.'});
    if(type==='vaste-last'&&!fixed)errors.push({code:'fixed-choice',message:'Kies de vaste last en het betaalmoment.'});
    if(fixed&&validFixedId&&!validFixedId(fixed,line.fixedOccurrenceMonth||p.fixedOccurrenceMonth))errors.push({code:'fixed',message:'De geselecteerde vaste last bestaat niet voor deze maand.'});
    if(fixed&&fixedOccurrences&&(!occurrenceId||!fixedOccurrences.some(row=>row.id===occurrenceId&&row.itemId===fixed)))errors.push({code:'fixed',message:'Kies een geldig gepland betaalmoment.'});
    if(savingsTypes.has(type)&&!(line.savingsGoalId||p.savingsGoalId))errors.push({code:'goal-choice',message:'Kies één spaardoel voor iedere spaarbeweging.'});
    if(['terugbetaling','refund'].includes(type)){
      const category=line.refundCategory,month=line.refundMonth||(p.editorVersion>=113?String(source.bankOriginal?.bankDate||'').slice(0,7):'');
      if(!category)errors.push({code:'refund-category',message:'Kies een budgetcategorie voor de terugbetaling.'});
      if(!validMonth(month))errors.push({code:'refund-month',message:'Kies een geldige correctiemaand.'});
      if(category&&validMonth(month)&&refundCategoryExists&&!refundCategoryExists(category,month,line.budgetOwner||line.financialFor||p.budgetOwner||p.financialFor||source.financialFor))errors.push({code:'refund-category',message:'Deze categorie is niet herkenbaar in de gekozen historische context.'});
      const cash=source.bankOriginal?.amount??source.accountDelta;
      if(!(Number(line.amount??amount)>0)||cash!==undefined&&!(Number(cash)>0))errors.push({code:'refund-direction',message:'Een aankooprefund moet een inkomende betaling zijn.'});
    }
    if(savingsTypes.has(type)&&line.savingsGoalId&&p.savingsGoalId&&line.savingsGoalId!==p.savingsGoalId)errors.push({code:'goal-choice',field:'savingsGoalId',message:'De volledige spaarbeweging moet aan hetzelfde spaardoel gekoppeld blijven.'});
    if(type==='van-spaarrekening'&&line.withdrawalBudgetCategory&&refundCategoryExists&&!refundCategoryExists(line.withdrawalBudgetCategory,String(source.bankOriginal?.bankDate||'').slice(0,7),line.budgetOwner||p.budgetOwner))errors.push({code:'budget-category',field:'withdrawalBudgetCategory',message:'Kies een geldige budgetcategorie voor deze maand.'});
    if(line.savingsGoalId&&goalExists&&!goalExists(line.savingsGoalId))errors.push({code:'split-goal',field:'savingsGoalId',message:'Het gekoppelde spaardoel bestaat niet.'});
    errors.slice(start).forEach(error=>Object.assign(error,{splitId:splits?.length?line.id||String(index):'',splitIndex:splits?.length?index:null,message:splits?.length?`Split ${index+1}: ${error.message}`:error.message}));
  });
  const goalIds=new Set((Array.isArray(splits)&&splits.length?splits:[p]).filter(line=>savingsTypes.has(line.transactionType||p.transactionType)).map(line=>line.savingsGoalId).filter(Boolean));
  if(goalIds.size>1)errors.push({code:'goal-choice',message:'Eén spaarbeweging kan niet over meerdere spaardoelen worden verdeeld.'});
  if(p.singleLineAmount!==undefined&&processingCents(p.singleLineAmount)!==Math.abs(processingCents(amount)??0))errors.push({code:'splits',field:'amount',...splitDifference(p),message:'Het resterende bedrag moet exact overeenkomen met het te verwerken totaal.'});
  errors.forEach(error=>{error.rowId=source.id||'';error.sourceTransactionId=source.id||'';error.field=error.field||({'refund-category':'refundCategory','refund-month':'refundMonth','fixed':'fixedOccurrenceId','fixed-choice':'fixedExpenseId','goal-choice':'savingsGoalId','split-fields':'category'}[error.code]||'processedAmount');});
  return {ok:!errors.length,errors};
}
export function confirmInternalTransferPair(state,id) {
  const pair=(state.internalTransferPairs||[]).find(row=>row.id===id);if(!pair)throw new Error('Transferpaar ontbreekt.');
  const groups=(pair.transactionIds||[]).map(id=>(state.transactions||[]).find(tx=>tx.id===id));
  if(groups.length!==2||groups.some(tx=>!tx||!isTransactionFinanciallyActive(tx)))throw new Error('Beide transfers moeten financieel actief zijn.');
  const [a,b]=groups,accountA=getTransactionAccountContext(a,{accountProfiles:state.accountProfiles||[]}),accountB=getTransactionAccountContext(b,{accountProfiles:state.accountProfiles||[]});
  if(!accountA||!accountB||accountA===accountB||cents(sourceCash(a))+cents(sourceCash(b))!==0)throw new Error('Rekeningen of bedragen vormen geen geldig intern paar.');
  if((state.internalTransferPairs||[]).some(row=>row.id!==id&&row.active!==false&&['bevestigd','confirmed','uitgevoerd'].includes(row.status)&&(row.transactionIds||[]).some(txid=>pair.transactionIds.includes(txid))))throw new Error('Een transactie is al gekoppeld.');
  pair.status='bevestigd';return pair;
}
export function confirmManualReplacement(state,row,manualId,importId) {
  const manual=(state.transactions||[]).find(tx=>tx.id===manualId&&!tx.importBatchId);if(!manual)throw new Error('Handmatige transactie ontbreekt.');
  const id=`replacement-${importId}-${manualId}`,existing=(state.manualTransactionReplacements||[]).find(item=>item.id===id);
  if((state.manualTransactionReplacements||[]).some(item=>item.active!==false&&(item.manualTransactionId===manualId||item.manualTransaction?.id===manualId)&&(item.importBatchId!==importId||item.importTransactionId!==row.id)))throw new Error('Handmatige transactie is al vervangen.');
  state.manualTransactionReplacements=state.manualTransactionReplacements||[];
  if(!existing)state.manualTransactionReplacements.push({id,manualTransactionId:manualId,manualTransaction:copy(manual),importBatchId:importId,importTransactionId:row.id,active:true});
  if(existing)existing.active=true;
  const p=row.processing;
  for(const field of ['category','budgetOwner','transactionType','fixedExpenseId','fixedOccurrenceId','fixedOccurrenceMonth','savingsGoalId','refundCategory','refundMonth','splits']){
    const value=manual.processing?.[field]??manual[field]??(field==='budgetOwner'?getTransactionFinancialDestination(manual):undefined);
    if(value!==undefined)p[field]=copy(value);
  }
  p.manualMatchId=manualId;p.processedAmount=Math.abs(Number(row.bankOriginal.amount));p.processingDate=row.bankOriginal.bankDate;p.description=row.bankOriginal.description;
  row.certainty='nakijken';row.processingStatus='nakijken';row.approvalSource='';row.approvedAt='';return row;
}


// P4 enriches the same P3 projections. These readers never mutate persistent state.
const validMonth=value=>/^\d{4}-(0[1-9]|1[0-2])$/.test(String(value||''));
const categoryKey=value=>String(value||'').trim().toLocaleLowerCase('nl-NL');
const categoryContext=(owner,month,category)=>`${owner}|${month}|${categoryKey(category)}`;
const goalExistsIn=(state,id)=>ACCOUNT_CONTEXTS.some(owner=>(state.spaardoelen?.[owner]||[]).some(goal=>goal.id===id));
export function projectionLineReference(p){return {transactionId:p.id,sourceKey:p.transaction?.sourceTransactionId||p.sourceKey,splitId:p.splitId||''};}
function allocationEndpoint(rows,allocation,side){
  const source=allocation[`${side}SourceKey`],split=allocation[`${side}SplitId`]||'',id=allocation[`${side}TransactionId`];
  return source?rows.find(p=>{const ref=projectionLineReference(p);const tx=p.transaction,legacy=tx.importBatchId&&tx.importTransactionId?`${tx.importBatchId}:${tx.importTransactionId}`:'';return (ref.sourceKey===source||legacy===source)&&ref.splitId===split;}):rows.find(p=>p.id===id);
}
export function refundCategoryIsRecognizable(state,category,month,owner){
  if(!validMonth(month)||!ACCOUNT_CONTEXTS.includes(owner)||!category)return false;
  const names=[...resolveVariableBudgetsForMonth(state,month,owner).map(row=>row.post||row.categorie),...resolveFixedExpensesForMonth(state,month,owner).map(row=>row.categorie),...(state.transactions||[]).filter(tx=>getTransactionFinancialDestination(tx)===owner&&getTransactionFinancialMonth(tx)===month).map(tx=>tx.category)];
  return names.some(value=>categoryKey(value)===categoryKey(category));
}
function coverageEligibility(withdrawal,expense,state){
  if(!withdrawal||!expense)return 'coverage-missing-reference';
  if(!withdrawal.active||!expense.active)return 'coverage-inactive-reference';
  if(withdrawal.transactionType!=='van-spaarrekening'||!withdrawal.savingsGoalId||!goalExistsIn(state,withdrawal.savingsGoalId))return 'coverage-withdrawal';
  if(!(expense.effects.realExpense>0)||!(expense.regularExpenseBase>0))return 'coverage-expense';
  if(!withdrawal.calendarMonth||withdrawal.calendarMonth!==expense.calendarMonth)return 'coverage-month';
  if(expense.fixedOccurrenceId&&expense.fixedMonth!==expense.calendarMonth)return 'coverage-fixed-month';
  return '';
}
function applySavingsAndRefundEffects(rows,state){
  const eligible=[],withdrawalTotals=new Map(),expenseTotals=new Map(),occurrenceCache=new Map();
  rows.forEach(p=>{
    const tx=p.transaction,processing=tx.processing||{};
    p.savingsGoalId=tx.savingsGoalId||processing.savingsGoalId||'';
    p.refundCategory=tx.refundCategory||processing.refundCategory||'';
    p.refundMonth=tx.refundMonth||processing.refundMonth||'';
    p.budgetCategory=p.category;
    if(p.fixedOccurrenceId&&validMonth(p.fixedMonth)){if(!occurrenceCache.has(p.fixedMonth))occurrenceCache.set(p.fixedMonth,plannedOccurrences(resolveFixedExpensesForMonth(state,p.fixedMonth),p.fixedMonth));p.budgetCategory=occurrenceCache.get(p.fixedMonth).find(row=>row.id===p.fixedOccurrenceId)?.categorie||p.category;}
    p.regularExpenseBase=p.fixedOccurrenceId?p.effects.realExpense:Math.min(p.effects.realExpense,p.effects.budgetImpact);
    p.effects.savingsDeposit=p.active&&['sparen','naar-spaarrekening'].includes(p.transactionType)?p.amount:0;
    p.effects.savingsWithdrawal=p.active&&p.transactionType==='van-spaarrekening'?p.amount:0;
    p.effects.goalDelta=p.savingsGoalId&&goalExistsIn(state,p.savingsGoalId)?money(p.effects.savingsDeposit-p.effects.savingsWithdrawal):0;
    p.directBudgetAllocations=p.active&&p.transactionType==='van-spaarrekening'?(processing.directBudgetAllocations||[]).filter(a=>a.category&&Number(a.amount)>0):[];
    const direct=p.directBudgetAllocations.reduce((sum,a)=>sum+cents(a.amount),0);
    p.effects.directSavingsCorrection=direct/100;
    p.effects.budgetImpact=money(p.effects.budgetImpact-direct/100);
    p.effects.savingsFunded=direct/100;p.effects.unusedSavings=money(p.effects.savingsWithdrawal-direct/100);p.effects.refundCorrection=0;p.effects.categoryOnlyRefundCorrection=0;
    const refund=['terugbetaling','refund'].includes(p.transactionType),incoming=sourceCash(tx)>0;
    p.effects.refundCashflow=p.active&&refund&&incoming?p.amount:0;
    p.effects.refundEffect=p.effects.refundCashflow;
    p.effects.fixedRegularImpact=p.fixedOccurrenceId?p.effects.realExpense:0;
    if(savingsTypes.has(p.transactionType)&&!p.savingsGoalId)p.diagnostics.push({code:'legacy-savings-goal-missing',id:p.id});
    if(refund&&(!incoming||!p.refundCategory||!validMonth(p.refundMonth)))p.diagnostics.push({code:!incoming?'legacy-refund-direction':'legacy-refund-context-missing',id:p.id});
    if(direct>cents(p.effects.savingsWithdrawal))p.diagnostics.push({code:'coverage-exceeds-withdrawal',id:p.id});
    p.coverageAllocations=[];
  });
  (state.savingsCoverageAllocations||[]).filter(a=>a.active!==false).forEach(allocation=>{
    const withdrawal=allocationEndpoint(rows,allocation,'withdrawal'),expense=allocationEndpoint(rows,allocation,'expense');
    const amount=Number(allocation.amountCents),reason=coverageEligibility(withdrawal,expense,state)||(!Number.isSafeInteger(amount)||amount<=0?'coverage-cents':'');
    const status={id:allocation.id,active:false,reason,amountCents:amount,withdrawalTransactionId:withdrawal?.id||allocation.withdrawalTransactionId,expenseTransactionId:expense?.id||allocation.expenseTransactionId};
    if(withdrawal)withdrawal.coverageAllocations.push(status);if(expense)expense.coverageAllocations.push(status);
    if(reason)return;
    eligible.push({allocation,withdrawal,expense,status});
    withdrawalTotals.set(withdrawal.id,(withdrawalTotals.get(withdrawal.id)||0)+amount);
    expenseTotals.set(expense.id,(expenseTotals.get(expense.id)||0)+amount);
  });
  eligible.forEach(({allocation,withdrawal,expense,status})=>{
    const reason=withdrawalTotals.get(withdrawal.id)+cents(withdrawal.effects.directSavingsCorrection)>cents(withdrawal.amount)?'coverage-exceeds-withdrawal':expenseTotals.get(expense.id)>cents(expense.regularExpenseBase)?'coverage-exceeds-expense':'';
    if(reason){status.reason=reason;expense.diagnostics.push({code:reason,allocationId:allocation.id});return;}
    status.active=true;
    expense.effects.savingsFunded=money(expense.effects.savingsFunded+allocation.amountCents/100);
    withdrawal.effects.unusedSavings=money(withdrawal.effects.unusedSavings-allocation.amountCents/100);
  });
  const categoryCapacity=new Map(),fixedCategories=new Set(),refundGroups=new Map();
  rows.forEach(p=>{
    if(!p.active)return;
    if(p.effects.realExpense>0){
      const amount=money(p.regularExpenseBase-p.effects.savingsFunded);
      if(p.fixedOccurrenceId)p.effects.fixedRegularImpact=amount;else p.effects.budgetImpact=amount;
      const key=categoryContext(p.financialFor,p.fixedOccurrenceId?p.fixedMonth:p.calendarMonth,p.budgetCategory);
      categoryCapacity.set(key,(categoryCapacity.get(key)||0)+cents(amount));
      if(p.fixedOccurrenceId)fixedCategories.add(key);
    }
    if(p.effects.refundCashflow&&validMonth(p.refundMonth)&&p.refundCategory){
      const key=categoryContext(p.financialFor,p.refundMonth,p.refundCategory);
      if(!refundGroups.has(key))refundGroups.set(key,[]);refundGroups.get(key).push(p);
    }
  });
  refundGroups.forEach((refunds,key)=>{
    // A refund has no purchase link: do not allocate a mixed fixed/variable category correction.
    refunds.forEach(p=>{p.effects.refundCorrection=p.amount;p.effects.categoryOnlyRefundCorrection=fixedCategories.has(key)?p.amount:0;p.effects.budgetImpact=fixedCategories.has(key)?0:-p.amount;});
  });
}
export function projectTransaction(tx,{state={},...options}={}){
  state=periodDependencyState(state,getTransactionFinancialMonth(tx));
  const present=(state.transactions||[]).some(row=>row===tx||row.id===tx.id);
  const candidate=present?state:{...state,transactions:[...(state.transactions||[]),tx]};
  const base=projectBaseTransaction(tx,{state:candidate,...options});
  const refs=base.lines||[base],rows=selectTransactionProjections(candidate,{includeInactive:true});
  const projected=refs.map(line=>rows.find(p=>p.id===line.id)||line);
  if(!base.lines)return projected[0];
  base.lines=projected;
  for(const dimension of Object.keys(projected[0]?.effects||{}))base.effects[dimension]=money(projected.reduce((sum,line)=>sum+Number(line.effects[dimension]||0),0));
  return base;
}
export function coverageAllocationStatus(state,rows){
  const allocations=state.savingsCoverageAllocations||[];
  if(!allocations.length){
    if(!rows&&state.__finizePartialHistory&&!state.__finizePeriodContext?.periods?.length)selectDependencyProjections(state);
    return [];
  }
  const statuses=new Map();
  for(const p of rows??selectDependencyProjections(state,{includeInactive:true}))
    for(const allocation of p.coverageAllocations||[])statuses.set(allocation.id,allocation);
  return allocations.map(a=>a.active===false?{id:a.id,active:false,reason:'removed',amountCents:a.amountCents}:statuses.get(a.id)||{id:a.id,active:false,reason:'coverage-missing-reference',amountCents:a.amountCents});
}
export function validateSavingsCoverageAllocation(state,allocation){
  const rows=selectDependencyProjections(state,{includeInactive:true}),withdrawal=allocationEndpoint(rows,allocation,'withdrawal'),expense=allocationEndpoint(rows,allocation,'expense');
  const code=coverageEligibility(withdrawal,expense,state);
  if(code)throw new Error(coverageMessage(code));
  if(!Number.isSafeInteger(allocation.amountCents)||allocation.amountCents<=0)throw new Error(coverageMessage('coverage-cents'));
}
export function coverageMessage(code){return {'coverage-missing-reference':'De gekoppelde bronregel bestaat niet meer.','coverage-inactive-reference':'Beide transacties moeten financieel actief zijn.','coverage-withdrawal':'Kies een actieve spaaropname met een geldig spaardoel.','coverage-expense':'Kies een echte uitgave met reguliere maandbelasting.','coverage-month':'Spaardekking kan alleen binnen dezelfde bankkalendermaand.','coverage-fixed-month':'Bij vaste lasten moeten bankmaand en geplande occurrence-maand gelijk zijn.','coverage-cents':'Het dekkingsbedrag moet positief zijn en uit gehele eurocenten bestaan.','coverage-exceeds-withdrawal':'De totale dekking is hoger dan de spaaropname.','coverage-exceeds-expense':'De totale dekking is hoger dan de relevante uitgave.'}[code]||code;}
export function categoryFinancialActuals(state,month,owner=null){
  state=periodDependencyState(state,month);
  const map=new Map(),ensure=category=>{const key=categoryKey(category);if(!map.has(key))map.set(key,{category,realExpense:0,savingsFunded:0,refundCorrection:0,categoryOnlyRefundCorrection:0,budgetImpact:0});return map.get(key);};
  selectTransactionProjections(state).forEach(p=>{
    if(owner&&p.financialFor!==owner&&!p.directBudgetAllocations?.some(a=>a.budgetOwner===owner))return;
    const expenseMonth=p.fixedOccurrenceId?p.fixedMonth:p.calendarMonth;
    if(expenseMonth===month&&p.effects.realExpense>0){const row=ensure(p.budgetCategory||p.category);row.realExpense=money(row.realExpense+p.effects.realExpense);row.savingsFunded=money(row.savingsFunded+p.effects.savingsFunded);row.budgetImpact=money(row.budgetImpact+p.regularExpenseBase-p.effects.savingsFunded);}
    if(p.calendarMonth===month)(p.directBudgetAllocations||[]).forEach(a=>{if(owner&&(a.budgetOwner||p.financialFor)!==owner)return;const row=ensure(a.category);row.savingsFunded=money(row.savingsFunded+a.amount);row.budgetImpact=money(row.budgetImpact-a.amount);});
    if(p.refundMonth===month&&p.effects.refundCorrection){const row=ensure(p.refundCategory);row.refundCorrection=money(row.refundCorrection+p.effects.refundCorrection);row.categoryOnlyRefundCorrection=money(row.categoryOnlyRefundCorrection+p.effects.categoryOnlyRefundCorrection);row.budgetImpact=money(row.budgetImpact-p.effects.refundCorrection);}
  });return [...map.values()];
}
// Detail rows are financial explanations linked to their existing source, never bank mutations.
export function categoryProcessingDetails(state,month,owner=null,{budgetOnly=false}={}){
  state=periodDependencyState(state,month);
  const details=[];
  for(const p of selectTransactionProjections(state)){
    const fixed=p.transactionType==='vaste-last'||p.fixedExpenseId||p.fixedOccurrenceId;
    if((!budgetOnly||!fixed)&&(!owner||p.financialFor===owner)){
      const effectiveMonth=p.effects.refundCorrection?p.refundMonth:p.fixedOccurrenceId?p.fixedMonth:p.calendarMonth;
      if(effectiveMonth===month&&(p.effects.realExpense>0||p.effects.refundCorrection>0))details.push({...p.transaction,id:p.transaction.sourceTransactionId||p.id,budgetItemId:p.effects.refundCorrection?'':p.budgetItemId,category:p.effects.refundCorrection?p.refundCategory:p.budgetCategory||p.category,displayImpact:p.effects.refundCorrection?-p.effects.refundCorrection:p.fixedOccurrenceId?p.effects.fixedRegularImpact:p.effects.budgetImpact,savingsFunded:p.effects.savingsFunded,refundCorrection:p.effects.refundCorrection,categoryOnlyRefundCorrection:p.effects.categoryOnlyRefundCorrection});
    }
    if(p.calendarMonth!==month)continue;
    const categories=new Map();
    for(const a of p.directBudgetAllocations||[])if(!owner||(a.budgetOwner||p.financialFor)===owner)categories.set(a.category,money((categories.get(a.category)||0)+a.amount));
    for(const [category,amount] of categories)details.push({...p.transaction,id:p.transaction.sourceTransactionId||p.id,budgetItemId:'',category,displayImpact:-amount,savingsFunded:amount,directSavingsCorrection:amount});
  }
  return details;
}
export function bankText(value){
  return String(value || '').toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
}
function transactionMatchesLegacyRefund(tx,refund){
  const amountMatches=Math.abs(Math.abs(Number(tx?.amount)||0)-Math.abs(Number(refund?.bedrag)||0))<.005;
  const refundText=bankText(refund?.omschrijving||'');
  const transactionText=bankText(tx?.description||tx?.title||tx?.name||'');
  return amountMatches&&!!refundText&&transactionText.includes(refundText);
}
export function unmatchedMonthlyRefundTotal(state,owner,month,transactions){
  return money((state.monthlyTeruggaven?.[month]?.[owner]||[]).reduce((sum,refund)=>{
    return transactions.some(tx=>getTransactionFinancialDestination(tx)===owner&&transactionMatchesLegacyRefund(tx,refund))?sum:sum+(Number(refund.bedrag)||0);
  },0));
}
export function representedFixedRefund(state,owner,month,incomeRows){
  const sources=(state.recurringIncomeSources||[]).filter(source=>source.legacyKind==='fixed-refund'&&source.eigenaar===owner&&source.actief!==false);
  return money(sources.reduce((sum,source)=>{
    const recognition=source.recognition||{};
    const expected=Math.abs(resolveRecurringAmount(source,month));
    const tolerance=Math.max(0,Number(recognition.amountTolerance)||0);
    const recognitionText=bankText(recognition.text||source.naam||'');
    const represented=incomeRows.some(tx=>{
      if(getTransactionFinancialDestination(tx)!==owner||getTransactionClassification(tx)==='salaris')return false;
      const text=bankText(tx.description||tx.title||tx.name||'');
      return !!recognitionText&&text.includes(recognitionText)&&Math.abs(Math.abs(Number(tx.amount)||0)-expected)<=tolerance;
    });
    return represented?sum+expected:sum;
  },0));
}
export function incomeExcludedFromAllowance(projection){
  return projection.effects.incomeImpact>0 && projection.transactionType!=='salaris' &&
    (projection.transaction.processing?.meetellenVoorVerdeling??projection.transaction.meetellenVoorVerdeling)===false;
}
export function forecastVariableExpense(row){
  return row.effects.realExpense>0&&!row.fixedOccurrenceId?row.effects.budgetImpact:0;
}

// Round the exact fraction to cents, with half cents going towards +infinity like Math.round.
function proportionalCents(total,weight,sum){
  const numerator=BigInt(total)*BigInt(weight);
  const denominator=BigInt(sum);
  const remainder=(numerator%denominator+denominator)%denominator;
  const floor=(numerator-remainder)/denominator;
  return Number(remainder*2n>=denominator ? floor+1n : floor);
}

function allowanceAfterEqualCosts(income,equalReserve,distributable){
  const equal=cents(equalReserve);
  const firstHalf=Math.round(equal/2);
  const secondHalf=equal-firstHalf;
  const first=cents(income.dion)-firstHalf;
  const second=cents(income.dara)-secondHalf;
  const positiveTotal=Math.max(0,first)+Math.max(0,second);
  const weight=positiveTotal ? Math.max(0,first) : 1;
  const denominator=positiveTotal || 2;
  const total=cents(distributable);
  // A shortfall from the equal costs stays with its owner.
  const shortfallA=Math.min(first,0),shortfallB=Math.min(second,0);
  const share=shortfallA+proportionalCents(total-shortfallA-shortfallB,weight,denominator);
  return {
    ratio:weight/denominator,
    amounts:[share/100,(total-share)/100],
    income:[income.dion,income.dara],
    jointIncome:income.gezamenlijk,
    retainedFraction:first>0 && second>0 && total>=0 ? total/positiveTotal : null,
    equal:[firstHalf/100,secondHalf/100],
    remaining:[first/100,second/100],
    reserves:[(first-share)/100,(second-(total-share))/100],
    noPositiveIncome:positiveTotal===0
  };
}

export function allowanceAmountPlan(available,requested,mode){
  const room=cents(available);
  const target=cents(requested);
  const total=mode==='fixed'?target:Math.min(room,target);
  return {
    available:room/100,requested:target/100,total:total/100,
    extraSaving:Math.max(0,room-total)/100,
    deficit:Math.max(0,total-room)/100
  };
}

export function financialForecastForMonth(state,month,options={}){
  return withRenderTransactionProjections(()=>forecastForMonth(state,month,options));
}

function forecastForMonth(state,month,{compatibilityIncome,plannedIncome=null,fixedOccurrences=null,members=null,personalAllowance=0}){
  state=periodDependencyState(state,month);
  if(!validMonth(month))throw new Error('Ongeldige prognosemaand.');
  const planned=Object.fromEntries(['dion','dara'].map(owner=>{
    const config=plannedIncome?.[owner]||resolvePlannedIncomeForMonth(state,month,owner),manual=state.monthlyIncomeOverrides?.[month]?.[owner];
    return [owner,{...config,salary:manual!==undefined?money(manual):money(config.salary)}];
  }));
  const basis=transactionBasis(state),rows=selectTransactionProjections(state,{month});
  if(!compatibilityIncome){
    const transactions=rows.map(row=>row.transaction);
    compatibilityIncome=Object.fromEntries(ACCOUNT_CONTEXTS.map(owner=>{
      const override=state.monthlyRefundOverrides?.[month]?.[owner];
      const refund=owner==='gezamenlijk'?0:Number.isFinite(Number(override))?Number(override):planned[owner].refund;
      return [owner,money(Math.max(0,(refund || 0)-representedFixedRefund(state,owner,month,transactions))+unmatchedMonthlyRefundTotal(state,owner,month,transactions))];
    }));
  }
  const legacyOwners=legacySalaryForecastOwners(state,month,planned),owners=Object.fromEntries(ACCOUNT_CONTEXTS.map(owner=>[owner,{owner,income:money(compatibilityIncome[owner]),salary:0,salarySource:'none',extraIncome:0,fixedBurden:0,variableBurden:0,savingsDeposit:0,savingsFunded:0,unusedSavings:0,refundCashflow:0,available:0}]));
  ['dion','dara'].forEach(owner=>{const income=incomeProjectionForMonth(state,month,owner,planned[owner],{legacyOwners});owners[owner].salary=income.salary;owners[owner].salarySource=income.salaryActual?'transactions':state.monthlyIncomeOverrides?.[month]?.[owner]!==undefined?'manual':'planned';owners[owner].extraIncome=income.extra;owners[owner].income=money(owners[owner].income+income.salary+income.extra);});
  rows.forEach(p=>{
    const target=owners[p.financialFor];if(!target)return;
    if(p.financialFor==='gezamenlijk'&&!legacyOwners.has(p.id))target.income=money(target.income+p.effects.incomeImpact);
    target.variableBurden=money(target.variableBurden+forecastVariableExpense(p));
    for(const a of p.directBudgetAllocations||[]){const budgetOwner=owners[a.budgetOwner||p.financialFor];if(budgetOwner)budgetOwner.variableBurden=money(budgetOwner.variableBurden-a.amount);}
    for(const field of ['savingsDeposit','savingsFunded','unusedSavings','refundCashflow'])target[field]=money(target[field]+p.effects[field]);
    if(p.effects.existingCapitalDeposit)target.existingCapitalDeposit=money((target.existingCapitalDeposit||0)+p.effects.existingCapitalDeposit);
  });
  const occurrences=fixedOccurrences||plannedOccurrences(resolveFixedExpensesForMonth(state,month),month);
  const allowanceOwners=Object.fromEntries(ACCOUNT_CONTEXTS.map(owner=>[owner,{fixedReserve:0,budgetReserve:money(resolveVariableBudgetsForMonth(state,month,owner).reduce((sum,row)=>sum+Number(row.bedrag||0),0)),savingsReserve:0,totalReserve:0}]));
  let equalJointReserve=0;
  if(occurrences.length&&!basis.fixedRealizations){
    basis.fixedRealizations=new Map();
    for(const row of basis.rows)if(row.active&&row.fixedOccurrenceId){
      const id=row.fixedOccurrenceId;
      basis.fixedRealizations.set(id,(basis.fixedRealizations.get(id)||0)+row.effects.fixedRegularImpact);
    }
  }
  occurrences.forEach(occurrence=>{
    const amount=money(basis.fixedRealizations.get(occurrence.id)??occurrence.amount);
    const owner=owners[occurrence.financialFor];if(!owner)return;owner.fixedBurden=money(owner.fixedBurden+amount);
    allowanceOwners[occurrence.financialFor].fixedReserve=money(allowanceOwners[occurrence.financialFor].fixedReserve+Number(occurrence.amount));
    if(occurrence.financialFor==='gezamenlijk'&&occurrence.source?.distributionMode==='equal')equalJointReserve=money(equalJointReserve+Number(occurrence.amount));
  });
  // Keep all income in the household forecast; only explicitly opted-out extra income
  // stays on the joint account instead of increasing either allowance.
  const allowanceIncome=Object.fromEntries(ACCOUNT_CONTEXTS.map(owner=>[owner,owners[owner].income]));
  for(const p of rows)if(incomeExcludedFromAllowance(p)&&owners[p.financialFor])allowanceIncome[p.financialFor]=money(allowanceIncome[p.financialFor]-p.effects.incomeImpact);
  // A linked saving funded by explicitly joint-retained income consumes that joint
  // money, including when the saving itself belongs to a personal goal.
  const jointFundedSavings=Object.fromEntries(ACCOUNT_CONTEXTS.map(owner=>[owner,0]));
  for(const p of rows)if(p.financialFor!=='gezamenlijk'&&p.savingsContribution?.kind==='income'){
    basis.activeById??=new Map(basis.rows.filter(row=>row.active).map(row=>[row.id,row]));
    const source=basis.activeById.get(p.savingsContribution.sourceId);
    if(source?.transactionType!=='salaris'&&(source?.transaction.processing?.meetellenVoorVerdeling??source?.transaction.meetellenVoorVerdeling)===false)jointFundedSavings[p.financialFor]=money(jointFundedSavings[p.financialFor]+p.savingsContribution.amountCents/100);
  }
  const jointSavingFunding=money(jointFundedSavings.dion+jointFundedSavings.dara);
  const carriedIncome=money(state.planning?.verdeling?.legacyRetainedIncomeByMonth?.[month]);
  const retainedJointIncome=money(carriedIncome+ACCOUNT_CONTEXTS.reduce((sum,owner)=>sum+owners[owner].income-allowanceIncome[owner],0));
  const dion=owners.dion,dara=owners.dara,joint=owners.gezamenlijk;
  const incomeBasis=money(dion.income+dara.income);
  const distributionIncomeBasis=money(allowanceIncome.dion+allowanceIncome.dara);
  const burden=owner=>money(owner.fixedBurden+owner.variableBurden+owner.savingsDeposit-(owner.existingCapitalDeposit||0)-(jointFundedSavings[owner.owner]||0)+(owner.owner==='gezamenlijk'?jointSavingFunding:0)-owner.unusedSavings-owner.refundCashflow);
  // Allowance is determined by month planning. Actual spending, refunds, coverage and
  // savings realizations only affect forecast/account buffers, never this reservation.
  const savingsOverrides=state.monthlySavingOverrides?.[month]||{};
  const jointPlan=allowanceOwners.gezamenlijk;
  jointPlan.savingsReserve=money(Object.hasOwn(savingsOverrides,'gezamenlijk')?savingsOverrides.gezamenlijk:state.planning?.spaarpotDezeMaand);
  jointPlan.totalReserve=money(jointPlan.fixedReserve+jointPlan.budgetReserve+jointPlan.savingsReserve);
  let distributable=money(distributionIncomeBasis+allowanceIncome.gezamenlijk-jointPlan.totalReserve);
  const division=allowanceDivision(state,month);
  const active=members?.filter(member=>member.fromMonth<=month);
  if(division.amountMode && state.meta?.book!=='personal' && active?.length!==0){
    const override=division.monthAmounts?.[month];
    const requested=(override??division.amountCents)/100;
    const plan=allowanceAmountPlan(distributable,requested,division.amountMode);
    jointPlan.allowance={...plan,mode:division.amountMode,adjusted:override!==undefined,baseSaving:jointPlan.savingsReserve};
    jointPlan.savingsReserve=money(jointPlan.savingsReserve+plan.extraSaving);
    jointPlan.totalReserve=money(jointPlan.totalReserve+plan.extraSaving);
    distributable=plan.total;
  }
  let ratioDion,calculation;
  if(division.method==='standard' && division.calculationVersion===2){
    calculation=allowanceAfterEqualCosts(allowanceIncome,equalJointReserve,distributable);
    if(jointPlan.allowance?.deficit){
      const planned=allowanceAfterEqualCosts(allowanceIncome,equalJointReserve,jointPlan.allowance.available);
      calculation.reserves=planned.reserves;
      calculation.deficits=calculation.amounts.map((amount,index)=>money(amount-planned.amounts[index]));
      calculation.retainedFraction=null;
    }
    ratioDion=calculation.ratio;
    [dion.allowance,dara.allowance]=calculation.amounts;
  }else{
    const minimum=Number(state.planning?.verdeling?.minimumDion??.4);
    ratioDion=Math.max(minimum,distributionIncomeBasis>0?allowanceIncome.dion/distributionIncomeBasis:0);
    const ratioCosts=money(jointPlan.totalReserve-equalJointReserve-allowanceIncome.gezamenlijk);
    dion.allowance=money(allowanceIncome.dion-equalJointReserve*.5-ratioCosts*ratioDion);
    dara.allowance=money(allowanceIncome.dara-equalJointReserve*.5-ratioCosts*(1-ratioDion));
  }
  const ratioDara=1-ratioDion;
  const legacyPersonal=usesLegacyPersonalPlanning(state,month);
  if (state.meta?.book==='personal') {
    calculation=undefined;
    const personalRole=state.meta.personalRole || 'dion';
    const receipts=rows.filter(p=>p.accountContext===personalRole &&
      p.transactionType==='maandelijkse-bijdrage' && p.effects.accountCashflow!==0);
    dion.allowance=0;
    dara.allowance=0;
    owners[personalRole].allowance=!legacyPersonal && receipts.length ? money(receipts.reduce((sum,p)=>sum+p.effects.accountCashflow,0)) : personalAllowance;
  } else if (members || division.method==='percent') {
    if(active && active.length<2)calculation=undefined;
    if (active?.length===0) {
      dion.allowance=0;
      dara.allowance=0;
    } else if (active?.length===1 || division.method==='percent') {
      const share=active?.length===1 ? (active[0].role==='dion' ? 100 : 0) : division.firstPercent;
      const totalCents=Math.round(distributable*100);
      const firstCents=Math.round(totalCents*share/100);
      dion.allowance=(firstCents || 0)/100;
      dara.allowance=(totalCents-firstCents)/100;
    }
  }
  const availableIncome=owner=>money(owners[owner].allowance+(state.meta?.book==='personal' && !legacyPersonal ? owners[owner].income : 0));
  ['dion','dara'].forEach(owner=>{const plan=allowanceOwners[owner];plan.automaticallyAvailableForSavings=money(availableIncome(owner)-plan.fixedReserve-plan.budgetReserve);plan.savingsReserve=Object.hasOwn(savingsOverrides,owner)?money(savingsOverrides[owner]):Math.max(0,plan.automaticallyAvailableForSavings);plan.totalReserve=money(plan.fixedReserve+plan.budgetReserve+plan.savingsReserve);});
  dion.available=money(availableIncome('dion')-burden(dion));dara.available=money(availableIncome('dara')-burden(dara));
  joint.availableBeforeAllowance=money(incomeBasis+joint.income+carriedIncome-burden(joint));joint.available=money(joint.availableBeforeAllowance-dion.allowance-dara.allowance);
  const household={income:money(carriedIncome+ACCOUNT_CONTEXTS.reduce((sum,owner)=>sum+owners[owner].income,0)),available:money(carriedIncome+ACCOUNT_CONTEXTS.reduce((sum,owner)=>sum+owners[owner].income-burden(owners[owner]),0)),actualIncome:actualIncomeForMonth(state,month).amount,realExpense:sumTransactionEffects(state,'realExpense',{month}),savingsFunded:sumTransactionEffects(state,'savingsFunded',{month}),unusedSavings:sumTransactionEffects(state,'unusedSavings',{month}),refundCashflow:sumTransactionEffects(state,'refundCashflow',{month})};
  if(state.meta?.book==='personal'){
    const role=state.meta.personalRole || 'dion';
    household.income=availableIncome(role);
    household.available=owners[role].available;
  }
  const allowanceBasis={owners:allowanceOwners,distributable,income:money(distributionIncomeBasis+allowanceIncome.gezamenlijk)};
  if(retainedJointIncome)allowanceBasis.retainedJointIncome=retainedJointIncome;
  if(calculation)allowanceBasis.calculation={...calculation,otherFixed:money(jointPlan.fixedReserve-equalJointReserve)};
  if(active && active.length<2)allowanceBasis.activeMembers=active.length;
  return {month,owners,household,ratioDion,ratioDara,distributable,allowanceBasis,coverage:coverageAllocationStatus(state)};
}
