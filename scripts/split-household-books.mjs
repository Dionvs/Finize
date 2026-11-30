import {historicalAccountBalances} from '../src/core/account-profiles.mjs';
// Offline conversion. All input is supplied by the caller. No Firebase connection.
import {ACCOUNT_CONTEXTS as owners,getTransactionAccountContext} from '../src/core/transaction-model.mjs';
import {financialForecastForMonth,incomeExcludedFromAllowance,selectTransactionProjections} from '../src/core/transaction-engine.mjs';
import {nextPlanningMonth} from '../src/core/planning-timeline.mjs';

const joint='gezamenlijk';
const block=path=>{throw new Error('Omzetting gestopt. Controleer eigendom of herkomst van '+path+'.');};
const copy=structuredClone;
const pairs=source=>Object.entries(source || {});
const roleOf=(row,state)=>getTransactionAccountContext(row,{accountProfiles:state.accountProfiles});
const personalOwners=['dion','dara'];

// Existing two-person salaries and their distribution plan belonged to the household.
// Bank records follow the physical account. Links whose records would change books
// require an explicit resolution before any staged books can be activated.
export function splitHouseholdBooks(source,{uids,householdId,imports=[],throughMonth}){
  if(source.meta?.schemaVersion!==11 || source.meta.book || source.__finizePartialHistory)block('volledige schema-v11-administratie');
  if(!householdId || !uids?.dion || !uids?.dara || uids.dion===uids.dara)block('accountkoppelingen');
  const metaKeys=['schemaVersion','revision','selectedMonth','scenario','updatedAt','updatedBy','incomeHistoryMigrated','createdAt','version','budgetHistoryMigrated','lastModified'];
  for(const key of Object.keys(source.meta))if(!metaKeys.includes(key))block('meta.'+key);
  const books=Object.fromEntries(owners.map(owner=>[owner,{
    meta:{...copy(source.meta),book:owner===joint?'household':'personal',bookOwner:uids[owner] || householdId,...(owner===joint?{}:{personalRole:owner,legacyThroughMonth:throughMonth})},
    personen:{},planning:{verdeling:{minimumDion:0},spaarpotDezeMaand:0},
    spaardoelen:{gezamenlijk:[],dion:[],dara:[]},accountSettings:{},budgetDefaultsHistory:{},incomeDefaultsHistory:{}
  }]));
  const home=books[joint];
  const txn=new Map((source.transactions || []).map(row=>[row.id,roleOf(row,source)]));
  const profiles=new Map((source.accountProfiles || []).map(row=>[row.id,row.accountOwner]));
  const goals=new Map(owners.flatMap(owner=>(source.spaardoelen?.[owner] || []).map(row=>[row.id,owner])));
  const seen=new Set(['meta','personen','planning','spaardoelen','accountSettings','budgetDefaultsHistory','incomeDefaultsHistory','monthRecords']);
  for(const owner of owners){
    const own=books[owner];
    for(const target of Object.values(books)){
      target.planning[owner]={vasteLasten:[],variabel:[],...(owner===joint?{hypotheek:[]}:{})};
      if(owner!==joint)target.personen[owner]={naam:source.personen?.[owner]?.naam || (owner==='dion'?'Dion':'Dara'),salaris:0,vasteTeruggaven:[]};
    }
    if(source.planning?.[owner])own.planning[owner]=copy(source.planning[owner]);
    own.spaardoelen[owner]=copy(source.spaardoelen?.[owner] || []);
    if(source.accountSettings?.[owner])own.accountSettings[owner]=copy(source.accountSettings[owner]);
    const balances=historicalAccountBalances(source,owner);
    if(balances.length)(own.accountSettings[owner] ||= {}).historicalBalances=balances;
    own.monthRecords={};
    own.budgetDefaultsHistory[owner]=copy(source.budgetDefaultsHistory?.[owner] || []);
    if(owner!==joint && source.personen?.[owner])home.personen[owner]=copy(source.personen[owner]);
  }
  for(const [key,value] of pairs(source.planning)){
    if(owners.includes(key))continue;
    if(!['verdeling','spaarpotDezeMaand'].includes(key))block('planning.'+key);
    home.planning[key]=copy(value);
  }
  home.incomeDefaultsHistory=copy(source.incomeDefaultsHistory || {});
  const importOwner=row=>profiles.get(row.accountProfileId) || row.accountOwner;
  const headers=new Map(imports.map(batch=>[batch.id,batch]));
  const archiveOnly={savingsGoalLedger:0,importDeletionProofs:0,bankImportRules:0,recognitionRules:0};
  const rowOwners={
    transactions:row=>roleOf(row,source),accountProfiles:row=>row.accountOwner,
    savingsGoalLedger:row=>goals.get(row.goalId) || txn.get(row.transactionId),balanceCheckpoints:row=>profiles.get(row.accountProfileId),
    bankBalanceObservations:row=>profiles.get(row.accountProfileId),bankCoverage:row=>profiles.get(row.accountProfileId),
    importSummaries:importOwner,importDeletionProofs:row=>importOwner(row) || importOwner(headers.get(row.id) || {}),
    recurringFixedExpenses:row=>row.financialFor || row.rekening,legacyPlanningReferences:row=>row.financialFor || row.rekening,
    recurringIncomeSources:row=>row.rekening || row.financialFor,
    bankImportRules:row=>row.accountOwner || row.account,recognitionRules:row=>profiles.get(row.context?.accountProfileId) || row.context?.accountOwner || row.account,
    reserveLedger:row=>row.owner,monthCorrections:row=>row.account,
    transactionReviewQueue:row=>txn.get(row.transactionId) || row.accountOwner,
    manualTransactionReplacements:row=>roleOf(row.manualTransaction,source),
    internalTransfers:row=>row.sourceAccount,advanceLedger:row=>txn.get(row.transactionId),
    advanceRepayments:row=>txn.get(row.transactionId),
    savingsCoverageAllocations:row=>txn.get(row.expenseTransactionId)===txn.get(row.withdrawalTransactionId)?txn.get(row.expenseTransactionId):null
  };
  for(const [key,resolve] of pairs(rowOwners)){
    seen.add(key);
    for(const book of Object.values(books))book[key]=[];
    for(const row of source[key] || []){
      const owner=resolve(row);
      if(!owners.includes(owner)){
        if(Object.hasOwn(archiveOnly,key)){archiveOnly[key]++;continue;}
        block(key+'.'+row.id);
      }
      const record=copy(row);
      if(['bankBalanceObservations','bankCoverage','balanceCheckpoints','importSummaries'].includes(key) && Object.hasOwn(record,'householdId')){
        if(record.householdId!==householdId)block(key+'.'+row.id+'.householdId');
        record.householdId=owner===joint?'household:'+householdId:'account:'+uids[owner];
      }
      books[owner][key].push(record);
    }
  }
  seen.add('internalTransferPairs');
  for(const book of Object.values(books))book.internalTransferPairs=[];
  for(const pair of source.internalTransferPairs || []){
    const scopes=new Set((pair.transactionIds || []).map(id=>txn.get(id)));
    if(pair.transactionIds?.length!==2 || [...scopes].some(role=>!owners.includes(role)))block('internalTransferPairs.'+pair.id);
    for(const role of scopes){
      if(scopes.size===1){books[role].internalTransferPairs.push(copy(pair));continue;}
      // Keep each confirmed side in the book that owns its bank transaction.
      const {id,status,active}=pair;
      books[role].internalTransferPairs.push({
        id,status,...(active===undefined?{}:{active}),
        transactionIds:pair.transactionIds.filter(id=>txn.get(id)===role)
      });
    }
  }
  const jointPayments=home.accountProfiles.filter(p=>p.status!=='archived' && p.accountType==='payment' && p.liquidity?.primaryForOwner);
  for(const role of personalOwners){
    const dated=books[role].accountProfiles.filter(p=>p.status!=='archived' && p.accountType==='payment' && p.liquidity?.allowanceDays?.[role]);
    if(!dated.length)continue;
    if(dated.length!==1 || jointPayments.length!==1)block('betaaldag zakgeld '+role);
    (jointPayments[0].liquidity.allowanceDays ||= {})[role]=dated[0].liquidity.allowanceDays[role];
  }
  seen.add('bankSyncStatus');
  for(const [id,status] of pairs(source.bankSyncStatus)){
    const owner=profiles.get(id);
    if(!owners.includes(owner))block('bankSyncStatus.'+id);
    (books[owner].bankSyncStatus ||= {})[id]=copy(status);
  }
  const incomeMaps=['monthlyIncome','monthlyIncomeOverrides','monthlyRefundOverrides','monthlyTeruggaven','actualIncomeOverrides'];
  for(const key of incomeMaps){
    seen.add(key);
    for(const book of Object.values(books))book[key]={};
    home[key]=copy(source[key] || {});
  }
  for(const key of ['monthlySavingOverrides','monthlyBudgets','monthlyBudgetOverrides','spaardoelGeschiedenis']){
    seen.add(key);
    for(const book of Object.values(books))book[key]={};
    for(const [id,value] of pairs(source[key])){
      if(key==='spaardoelGeschiedenis'){
        const owner=id.split(':')[0];
        if(!owners.includes(owner) || value.eigenaar && value.eigenaar!==owner)block(key+'.'+id);
        books[owner][key][id]=copy(value);continue;
      }
      for(const [sub,entry] of pairs(value)){
        const owner=key==='monthlyBudgets'?sub.replace(/Variabel$/,''):sub;
        if(!owners.includes(owner))block(key+'.'+id+'.'+sub);
        (books[owner][key][id] ||= {})[sub]=copy(entry);
      }
    }
  }
  seen.add('activeImportId');
  const batches=Object.fromEntries(owners.map(owner=>[owner,[]]));
  for(const batch of imports){
    const owner=profiles.get(batch.accountProfileId) || batch.accountOwner;
    if(batch.lifecycle==='deleted' && !owners.includes(owner))continue;
    if(!owners.includes(owner) || batch.accountOwner && batch.accountOwner!==owner)block('imports.'+batch.id);
    batches[owner].push(copy(batch));
  }
  for(const owner of owners){
    const book=books[owner];
    book.activeImportId=book.importSummaries.some(row=>row.id===source.activeImportId)?source.activeImportId:'';
    for(const row of [...book.importSummaries,...book.importDeletionProofs])if(!batches[owner].some(batch=>batch.id===row.id))block('ontbrekende import '+row.id);
  }
  for(const key of Object.keys(source))if(!seen.has(key))block(key);
  const dateMatches=[...JSON.stringify(source).matchAll(/"(\d{4}-(?:0[1-9]|1[0-2]))(?:-\d{2}[^"]*)?"/g)]
    .map(match=>match[1]).filter(m=>m>='2000-01').sort();
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(throughMonth))block('laatste controlemaand');
  const start=dateMatches[0] && dateMatches[0]<throughMonth?dateMatches[0]:throughMonth;
  const end=throughMonth;
  // Retain only the amounts that the old planner had already assigned to shared
  // finances. The private bank records themselves stay in their own books.
  const sourceProjections=selectTransactionProjections(source);
  for(const row of sourceProjections){
    if(row.accountContext===joint || !incomeExcludedFromAllowance(row) || !row.calendarMonth || row.calendarMonth>end)continue;
    const values=home.planning.verdeling.legacyRetainedIncomeByMonth ||= {};
    const amount=Math.round(row.effects.incomeImpact*100);
    values[row.calendarMonth]=(Math.round((values[row.calendarMonth]||0)*100)+amount)/100;
  }
  const projections=Object.fromEntries(owners.map(role=>[role,new Map(selectTransactionProjections(books[role]).map(row=>[row.id,row]))]));
  for(const row of sourceProjections){
    const target=projections[row.accountContext]?.get(row.id);
    if(!target)block('financiële bron '+(row.calendarMonth || 'zonder maand'));
    for(const field of ['accountCashflow','externalHouseholdCashflow','realExpense','budgetImpact','incomeImpact','fixedRealization','refundCashflow','savingsDeposit']){
      if(Math.round(row.effects[field]*100)!==Math.round(target.effects[field]*100))
        block((row.calendarMonth || 'zonder maand')+' transactie-effect '+field);
    }
  }
  const checked=[];
  for(let month=start;month<=end;month=nextPlanningMonth(month)){
    const before=financialForecastForMonth(source,month),after=financialForecastForMonth(home,month);
    const compare=(oldValue,newValue,key)=>{if(Math.round(oldValue*100)!==Math.round(newValue*100))block(month+' '+key);};
    compare(before.distributable,after.distributable,'zakgeldpot');
    compare(before.owners[joint].available,after.owners[joint].available,'gezamenlijk beschikbaar');
    for(const role of personalOwners){
      const forecast=financialForecastForMonth(books[role],month,{personalAllowance:after.owners[role].allowance});
      compare(before.owners[role].allowance,forecast.owners[role].allowance,role+' zakgeld');
      compare(before.owners[role].available,forecast.owners[role].available,role+' beschikbaar');
      compare(before.allowanceBasis.owners[role].savingsReserve,forecast.allowanceBasis.owners[role].savingsReserve,role+' spaarplan');
    }
    checked.push(month);
  }
  return {books,batches,checked,archiveOnly};
}
