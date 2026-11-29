// Offline conversion. All input is supplied by the caller. No Firebase connection.
import {ACCOUNT_CONTEXTS as owners,getTransactionAccountContext} from '../src/core/transaction-model.mjs';
import {financialForecastForMonth} from '../src/core/transaction-engine.mjs';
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
  const metaKeys=['schemaVersion','revision','selectedMonth','scenario','updatedAt','updatedBy','incomeHistoryMigrated','createdAt','version'];
  for(const key of Object.keys(source.meta))if(!metaKeys.includes(key))block('meta.'+key);
  const books=Object.fromEntries(owners.map(owner=>[owner,{
    meta:{...copy(source.meta),book:owner===joint?'household':'personal',bookOwner:uids[owner] || householdId,...(owner===joint?{}:{personalRole:owner})},
    personen:{},planning:{verdeling:{minimumDion:0},spaarpotDezeMaand:0},
    spaardoelen:{gezamenlijk:[],dion:[],dara:[]},accountSettings:{},budgetDefaultsHistory:{},incomeDefaultsHistory:{}
  }]));
  const home=books[joint];
  const txn=new Map((source.transactions || []).map(row=>[row.id,roleOf(row,source)]));
  const profiles=new Map((source.accountProfiles || []).map(row=>[row.id,row.accountOwner]));
  const goals=new Map(owners.flatMap(owner=>(source.spaardoelen?.[owner] || []).map(row=>[row.id,owner])));
  const seen=new Set(['meta','personen','planning','spaardoelen','accountSettings','budgetDefaultsHistory','incomeDefaultsHistory']);
  for(const owner of owners){
    const own=books[owner];
    for(const target of Object.values(books)){
      target.planning[owner]={vasteLasten:[],variabel:[],...(owner===joint?{hypotheek:[]}:{})};
      if(owner!==joint)target.personen[owner]={naam:source.personen?.[owner]?.naam || (owner==='dion'?'Dion':'Dara'),salaris:0,vasteTeruggaven:[]};
    }
    if(source.planning?.[owner])own.planning[owner]=copy(source.planning[owner]);
    own.spaardoelen[owner]=copy(source.spaardoelen?.[owner] || []);
    if(source.accountSettings?.[owner])own.accountSettings[owner]=copy(source.accountSettings[owner]);
    own.budgetDefaultsHistory[owner]=copy(source.budgetDefaultsHistory?.[owner] || []);
    if(owner!==joint && source.personen?.[owner])home.personen[owner]=copy(source.personen[owner]);
  }
  for(const [key,value] of pairs(source.planning)){
    if(owners.includes(key))continue;
    if(!['verdeling','spaarpotDezeMaand'].includes(key))block('planning.'+key);
    home.planning[key]=copy(value);
  }
  home.incomeDefaultsHistory=copy(source.incomeDefaultsHistory || {});
  const rowOwners={
    transactions:row=>roleOf(row,source),accountProfiles:row=>row.accountOwner,
    savingsGoalLedger:row=>goals.get(row.goalId),balanceCheckpoints:row=>profiles.get(row.accountProfileId),
    bankBalanceObservations:row=>profiles.get(row.accountProfileId),bankCoverage:row=>profiles.get(row.accountProfileId),
    importSummaries:row=>profiles.get(row.accountProfileId) || row.accountOwner,
    recurringFixedExpenses:row=>row.financialFor || row.rekening,legacyPlanningReferences:row=>row.financialFor || row.rekening,
    recurringIncomeSources:row=>row.rekening || row.financialFor,
    bankImportRules:row=>row.accountOwner || row.account,recognitionRules:row=>row.account,
    reserveLedger:row=>row.owner,monthCorrections:row=>row.account,
    transactionReviewQueue:row=>txn.get(row.transactionId) || row.accountOwner,
    manualTransactionReplacements:row=>roleOf(row.manualTransaction,source),
    internalTransfers:row=>row.sourceAccount,advanceLedger:row=>txn.get(row.transactionId),
    advanceRepayments:row=>txn.get(row.transactionId),
    internalTransferPairs:row=>{
      const ids=row.transactionIds || [];
      const owner=txn.get(ids[0]);
      return ids.length===2 && ids.every(id=>txn.get(id)===owner)?owner:null;
    },
    savingsCoverageAllocations:row=>txn.get(row.expenseTransactionId)===txn.get(row.withdrawalTransactionId)?txn.get(row.expenseTransactionId):null
  };
  for(const [key,resolve] of pairs(rowOwners)){
    seen.add(key);
    for(const book of Object.values(books))book[key]=[];
    for(const row of source[key] || []){
      const owner=resolve(row);
      if(!owners.includes(owner))block(key+'.'+row.id);
      const record=copy(row);
      if(['bankBalanceObservations','bankCoverage','balanceCheckpoints','importSummaries'].includes(key) && Object.hasOwn(record,'householdId')){
        if(record.householdId!==householdId)block(key+'.'+row.id+'.householdId');
        record.householdId=owner===joint?'household:'+householdId:'account:'+uids[owner];
      }
      books[owner][key].push(record);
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
  for(const key of ['monthlySavingOverrides','monthlyBudgets','spaardoelGeschiedenis','monthRecords']){
    seen.add(key);
    for(const book of Object.values(books))book[key]={};
    for(const [id,value] of pairs(source[key])){
      if(key==='spaardoelGeschiedenis'){
        const owner=id.split(':')[0];
        if(!owners.includes(owner) || value.eigenaar && value.eigenaar!==owner)block(key+'.'+id);
        books[owner][key][id]=copy(value);continue;
      }
      if(key==='monthRecords'){
        // A historical closure may embed private goal IDs or complete transaction lists.
        // Only simple, known aggregate snapshots are safe in the household archive.
        const raw=JSON.stringify(value);
        if([...goals].some(([goal,role])=>role!==joint && raw.includes(JSON.stringify(goal))) ||
            [...txn].some(([tx,role])=>role!==joint && raw.includes(JSON.stringify(tx))))block(key+'.'+id);
        if(!Object.keys(value).every(k=>['month','status','closedAt','reopenedAt','activeClosureId','closureHistory','snapshot','revision'].includes(k)))block(key+'.'+id);
        if(value.closureHistory?.some(row=>Object.keys(row).some(k=>!['id','closingId','month','revision','version','status','source','createdAt','closedAt','supersedesClosingId'].includes(k))))block(key+'.'+id+'.closureHistory');
        if(value.snapshot && Object.entries(value.snapshot).some(([k,v])=>!['income','expenses'].includes(k)||!Number.isFinite(v)))block(key+'.'+id+'.snapshot');
        home[key][id]=copy(value);continue;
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
    if(!owners.includes(owner) || batch.accountOwner && batch.accountOwner!==owner)block('imports.'+batch.id);
    batches[owner].push(copy(batch));
  }
  for(const owner of owners){
    const book=books[owner];
    book.activeImportId=book.importSummaries.some(row=>row.id===source.activeImportId)?source.activeImportId:'';
    for(const row of book.importSummaries)if(!batches[owner].some(batch=>batch.id===row.id))block('ontbrekende import '+row.id);
  }
  for(const key of Object.keys(source))if(!seen.has(key))block(key);
  const dateMatches=[...JSON.stringify(source).matchAll(/"(\d{4}-(?:0[1-9]|1[0-2]))(?:-\d{2}[^"]*)?"/g)]
    .map(match=>match[1]).filter(m=>m>='2000-01').sort();
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(throughMonth))block('laatste controlemaand');
  const start=dateMatches[0] && dateMatches[0]<throughMonth?dateMatches[0]:throughMonth;
  const end=throughMonth;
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
  return {books,batches,checked};
}
