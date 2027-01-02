import { usesLegacyPersonalPlanning, allowanceDivision, setAllowanceDivision, setMonthlyAllowance, resolveRecurringAmount, resolveRecurringConfig, resolveFixedExpensesForMonth, resolveIncomeSourcesForMonth, resolveVariableBudgetsForMonth, resolvePlannedIncomeForMonth, setRecurringFromMonth, endRecurringFromMonth, nextPlanningMonth, setBudgetItemForMonth, setBudgetForMonth, setPlannedIncomeFromMonth, validateTimelineState, expenseCategoriesForMonth, setSavingsPlanForMonth, setIncomeSourceForMonth, endIncomeSourceFromMonth } from './planning-timeline.mjs';
import { historicalAccountBalances, applyAccountProfileCommand, assertAccountProfileMutation } from './account-profiles.mjs';
import { incomeSourceLabel, isAllowanceReceipt, personalIncomeAmount, personalMonthIncome, personalMonthRemaining } from './personal-month-summary.mjs';
import { newerProviderBalance, attachCurrentBalance, selectCurrentAccountBalance, selectStoredProviderBalance } from './current-account-balance.mjs';
import { installBankConnection } from '../ui/bank-connection.mjs';
import { fixedPaymentDay, fixedCashDate } from './liquidity-settings.mjs';
import { createDashboard, loadingSkeleton, dashboardPeriod, primaryAccount, mobileGoalRow, budgetRowsHtml } from '../ui/dashboard.mjs';
import { importedPlanBasis, prepareHistoricalSavings, readHistoricalSavings, recordHistoricalSavings } from './historical-savings.mjs';
import { recapAvailable, recapDate, recapMonths, selectMonthRecap } from './month-recap.mjs';
import { balanceRequiredMonths, checkpointHistory } from './balance-checkpoints.mjs';
import { providerBalanceAnchor } from './provider-balances.mjs';
import { profileSync, profileStart, profileCount } from '../storage/performance.mjs';
import { salaryPerson } from './salary-assignment.mjs';
import { budgetAssignmentMatches, budgetNameKey, resolveBudgetAssignment } from './budget-assignment.mjs';
import { budgetActual, bankText, unmatchedMonthlyRefundTotal, representedFixedRefund, projectTransaction, selectTransactionProjections, withRenderTransactionProjections, updateStandaloneExpenseProjection, selectDependencyProjections, selectActiveTransactions, sumTransactionEffects, categoryActuals, fixedOccurrenceActuals, actualIncomeForMonth, incomeProjectionForMonth, legacySalaryForecastOwners, getTransactionFinancialMonth, confirmInternalTransferPair, allowanceAmountPlan, financialForecastForMonth, forecastVariableExpense, categoryFinancialActuals, categoryProcessingDetails, coverageAllocationStatus, projectionLineReference, coverageMessage } from './transaction-engine.mjs';
import { needsBankReview, selectBankTransactions, administrativeBankTransactionPages, administrativeBankTransactionIndex, sourceRecordKey } from './bank-sources.mjs';
import { createAccountBalanceUI } from '../ui/account-balances.mjs';
import { createBankAccountsUI } from '../ui/bank-accounts.mjs';
import { createLiquiditySelector, selectDailyLiquidity, liquidityRequiredMonths, monthEnd, budgetBeforeIncomeProposal, budgetProposalMonths } from './daily-liquidity.mjs';
import { createStateBackupStore, readLegacyStateBackup } from '../storage/state-backups.mjs';
import { FINANCIAL_CHANGE_CHANNEL } from '../storage/financial-projections.mjs';
import { createHouseholdStore } from '../storage/household-store.mjs';
import { reviewLegacyChanges, showLegacyReview } from '../ui/legacy-review.mjs';
import { installRecordSessions } from '../storage/record-session.mjs';
import { refreshWorkspaceTotals,assertWorkspaceMutation,requiredMutationPeriods,mergeWorkspaceIntent } from '../storage/period-workspace.mjs';
import { readLegacyCloudImports } from '../storage/legacy-import-readback.mjs';
import { backupDigest, createMigrationBackupStore, readLegacyMigrationBackup } from '../storage/migration-backups.mjs';
import { createChunkedCloudStore, cloudStateManifest, cloudManifestIdentity } from '../storage/cloud-chunks.mjs';
import { assertNoDuplicateSources } from '../import/import-identity.mjs';
import { findImportConflicts } from '../import/import-sync-protocol.mjs';
/* =========================================================
   Finize — Budget Planner V3 (lokale HTML-versie)
   Rekenmotor is 1-op-1 gebaseerd op de formules uit het
   originele Excel-werkboek (V29).
   ========================================================= */

import { cloneState as clone } from "./state.js";
import { CURRENT_SCHEMA_VERSION, migrateStateData, detectSchemaVersion, ensureStableRowIds, stableId } from './data-normalization.mjs';
import { householdControls, bindHouseholdControls } from '../ui/household.mjs';
import { normalizeDataTransaction, assertOriginalBankDataUnchanged, getTransactionClassification, getTransactionFinancialDestination, getTransactionAccountContext, getTransactionSource, getTransactionDate, INCOME_TRANSACTION_TYPES } from './transaction-model.mjs';
import { describeMutationError } from './mutation-errors.mjs';
import { plannedOccurrences, occurrenceDates } from './recurring-occurrences.mjs';
import { synchronizeChangedSavings, assertFinancialMutationSafe, prepareManualFinancialTransaction, manualExpenseDependencies, upsertManualFinancialTransaction, setSavingsCoverageAllocation, removeSavingsCoverageAllocation, correctGoalBalance, localTransactionToday, assertManualCandidateSafe } from './transaction-processing.mjs';
import { DEFAULT_FIREBASE_CONFIG, FIREBASE_SDK_VERSION } from "../config/firebase.js";
import {
  CLOUD_CONFLICT_CODE,
  assertCloudBase,
  cloudDocumentVersion,
  cloudStateSignature,
  isStaleCloudSnapshot,
  rebaseLocalChanges,
  assertCheckpointHistoryPreserved,
  assertAccountProfilesPreserved
} from "../storage/sync-protocol.mjs";
import {
  cloudBudgetDocumentPath,
  cloudImportChunkPath,
  cloudImportDocumentPath,
  storageKeysForSession, normalizeAccountSession
} from "../storage/account-scope.mjs";
import {
  applyProductSnapshot,
  fetchProductSnapshot,
  normalizeProductSnapshot,
  normalizeProductUrl,
  shouldFetchProductSnapshot
} from "../goals/product-link.mjs";
import { dashboardWorkset, projectDashboardWorkset } from './dashboard-workset.mjs';


/* ---------- helpers ---------- */
function round2(n){ return Math.round((n + Number.EPSILON) * 100) / 100; }
function eur(n){
  if (n === null || n === undefined || isNaN(n)) return '€ -';
  const sign = n < 0 ? '-' : '';
  return sign + '€ ' + Math.abs(n).toLocaleString('nl-NL', {minimumFractionDigits:2, maximumFractionDigits:2});
}
function pct(n){ return (Math.round((n||0)*1000)/10) + '%'; }
function percentInputValue(n){
  if (n === null || n === undefined || isNaN(n)) return '';
  return round2((Number(n)||0) * 100);
}
function uid(){
  if (globalThis.crypto?.randomUUID) return 'id-' + globalThis.crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2,10);
}
function findItemById(path, id){
  const rows = dashboardPreview?.result.goalView&&path.startsWith('spaardoelen.')
    ?goalsForView(path.split('.')[1]):getPath(state,path);
  return Array.isArray(rows) ? rows.find(item=>item?.id === id) || null : null;
}
function updateItemById(path, id, changes){
  const item = findItemById(path, id);
  if (!item) return false;
  Object.assign(item, typeof changes === 'function' ? changes({...item}) : changes);
  return true;
}
function removeItemById(path, id){
  const rows = getPath(state, path);
  if (!Array.isArray(rows)) return null;
  const index = rows.findIndex(item=>item?.id === id);
  if (index < 0) return null;
  return {item:rows.splice(index, 1)[0], index, path};
}
function moveItemById(sourcePath, targetPath, id, targetIndex){
  const source = getPath(state, sourcePath);
  const target = getPath(state, targetPath);
  if (!Array.isArray(source) || !Array.isArray(target)) return false;
  const sourceIndex = source.findIndex(item=>item?.id === id);
  if (sourceIndex < 0) return false;
  const item = source.splice(sourceIndex, 1)[0];
  const safeIndex = Number.isInteger(targetIndex) ? Math.max(0, Math.min(targetIndex, target.length)) : target.length;
  target.splice(safeIndex, 0, item);
  return {item, sourcePath, targetPath, sourceIndex, targetIndex:safeIndex};
}
function createGoalRecord(owner){
  return {id:uid(),naam:'Nieuw doel',doelbedrag:0,algespaard:0,doeldatum:'',vasteInleg:0,vastBedrag:false,rendement:.0125,rendementPeriode:'jaarlijks',favoriet:false,eigenaar:owner,ratoVerdeling:true,subdoelen:[]};
}
async function createGoalForOwner(owner){
  if(!manageableGoalOwnerKeys().includes(owner))return;
  const goal=createGoalRecord(owner);
  if(window.innerWidth<768)return openMobileGoalEditor(owner,goal.id,{...goal,naam:''});
  if(!await commitChange(()=>state.spaardoelen[owner].push(goal),{render:false}))return;
  openMobileGoalEditor(owner,goal.id);
}
function goalOrderControls(label){
  return `<span class="goal-direct-order-controls" aria-label="Volgorde aanpassen"><button type="button" class="goal-direct-order-arrow up" data-goal-move="-1" aria-label="${label} omhoog" title="Omhoog"></button><button type="button" class="goal-direct-order-arrow down" data-goal-move="1" aria-label="${label} omlaag" title="Omlaag"></button></span>`;
}
function bindDirectGoalOrdering(root){
  if(root.id==='tab-spaardoelen'){
    root.querySelectorAll('.mobile-savings-overview > .manage-stack').forEach(stack=>stack.remove());
    root.querySelectorAll('.mobile-goal-section').forEach(section=>{
      const owner=section.dataset.goalOwner;
      if(!owner)return;
      let actions=section.querySelector('.u2-inline-actions');
      if(!actions){actions=document.createElement('div');actions.className='u2-inline-actions';section.querySelector('h2')?.insertAdjacentElement('afterend',actions);}
      if(!actions.querySelector('[data-add-goal]'))actions.insertAdjacentHTML('beforeend',`<button type="button" class="ghost small" data-add-goal="${owner}">+ Spaardoel</button>`);
      section.querySelectorAll('.mobile-goal-row,.mt-goal').forEach(row=>{
        const editor=row.querySelector('[data-open-goal-editor]');
        const reference=editor?.dataset.openGoalEditor||'';
        const [rowOwner,id]=reference.split(':');
        if(!id)return;
        const card=row.closest('.u2-goal-accordion')||row;
        card.dataset.reorderGoal='';card.dataset.goalOwner=rowOwner||owner;card.dataset.goalId=id;
        if(!card.querySelector(':scope > .goal-direct-order-controls')){
          const label=attrSafe(goalsForView(rowOwner||owner).find(goal=>goal.id===id)?.naam||'Spaardoel');
          card.insertAdjacentHTML('afterbegin',goalOrderControls(label));
        }
      });
    });
  }
  const move=async (owner,id,targetIndex)=>{
    const path=`spaardoelen.${owner}`;
    if(!await commitChange(()=>moveItemById(path,path,id,targetIndex),{render:false}))return;
    renderActiveTab();
  };
  root.querySelectorAll('[data-reorder-goal]').forEach(card=>{
    const owner=card.dataset.goalOwner,id=card.dataset.goalId;
    const goals=goalsForView(owner);
    const index=goals.findIndex(goal=>goal.id===id);
    card.querySelectorAll('[data-goal-move]').forEach(button=>{
      const direction=Number(button.dataset.goalMove)||0;
      button.disabled=index<0||index+direction<0||index+direction>=goals.length;
      button.addEventListener('click',async event=>{
        event.preventDefault();event.stopPropagation();
        if(button.disabled)return;
        await move(owner,id,index+direction);
      });
    });
  });
}
function formatDateNL(value){
  if (!value) return '';
  const d = new Date(value);
  if (isNaN(d)) return value;
  return String(d.getDate()).padStart(2,'0') + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + d.getFullYear();
}
function formatDayMonth(value){
  if (!value) return '';
  const d = new Date(value);
  if (isNaN(d)) return value;
  return String(d.getDate()).padStart(2,'0') + '-' + String(d.getMonth()+1).padStart(2,'0');
}
function getPath(obj, path){
  return path.split('.').reduce((o,k)=> (o==null?o:o[k]), obj);
}
function setPath(obj, path, value){
  const keys = path.split('.');
  let o = obj;
  for (let i=0;i<keys.length-1;i++) o = o[keys[i]];
  o[keys[keys.length-1]] = value;
}
function sumBedrag(list){
  return round2((list||[]).reduce((s,r)=> s + (Number(r.bedrag)||0), 0));
}
function effectiveBedrag(row){
  const b = Number(row.bedrag)||0;
  return row.jaarlijks ? b/12 : b;
}
function normalizeCategoryName(categorie){
  const raw = String(categorie||'').trim();
  if (!raw) return 'Overig';
  const normalized = raw.toLowerCase().replace(/\s+/g, ' ');
  const aliases = [
    [/^(belasting|belastingen)$/i, 'Belastingen'],
    [/^entertainment$/i, 'Entertainment'],
    [/^(internet|telefoon|internet\/telefoon|internet & telefoon)$/i, 'Internet/telefoon'],
    [/^verzekeringen?$/i, 'Verzekeringen'],
    [/^water$/i, 'Water'],
    [/^energie$/i, 'Energie'],
    [/^huis(dier)?$/i, raw.toLowerCase() === 'huisdier' ? 'Huisdier' : 'Huis'],
    [/^pensioen$/i, 'Pensioen'],
    [/^overig$/i, 'Overig'],
    [/^variabel$/i, 'Variabel'],
  ];
  for (const [re, label] of aliases) if (re.test(normalized)) return label;
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}
function monthKey(date=new Date()){
  return date.getFullYear() + '-' + String(date.getMonth()+1).padStart(2,'0');
}
function monthLabel(key){
  const [y,m] = String(key||monthKey()).split('-').map(Number);
  const d = new Date(y, (m||1)-1, 1);
  return d.toLocaleDateString('nl-NL', {month:'long', year:'numeric'});
}
function yearsWithMonthData(selected=getSelectedMonth()){
  if(dashboardPreview?.result.knownYears)return dashboardPreview.result.knownYears;
  const years = new Set([String(selected).slice(0,4), String(monthKey()).slice(0,4)]);
  Object.keys(state.monthlyIncome || {}).forEach(key=>{ if (/^\d{4}-\d{2}$/.test(key)) years.add(key.slice(0,4)); });
  Object.keys(state.monthlyBudgets || {}).forEach(key=>{ if (/^\d{4}-\d{2}$/.test(key)) years.add(key.slice(0,4)); });
  (state.transactions || []).forEach(tx=>{
    const key = transactionMonth(tx);
    if (/^\d{4}-\d{2}$/.test(key)) years.add(key.slice(0,4));
  });
  return Array.from(years).map(Number).filter(Number.isFinite).sort((a,b)=>a-b);
}
function transactionMonth(tx){ return getTransactionFinancialMonth(tx)||''; }
function getSelectedMonth(){
  return bookView.month || state?.meta?.selectedMonth || monthKey();
}
function materializeMonthlyIncome(month){
  return state.monthlyIncome[month] ??= {
    dion: Number(state.personen?.dion?.salaris)||0,
    dara: Number(state.personen?.dara?.salaris)||0
  };
}
function normalizeGoalDefaults(target=state){
  ['gezamenlijk','dion','dara'].forEach(group=>{
    (target.spaardoelen?.[group]||[]).forEach(goal=>{
      if (!goal.rendementPeriode) goal.rendementPeriode = 'jaarlijks';
      if (!['jaarlijks','maandelijks'].includes(goal.rendementPeriode)) goal.rendementPeriode = 'jaarlijks';
      if (goal.favoriet === undefined) goal.favoriet = false;
      goal.eigenaar = group;
      if (goal.ratoVerdeling === undefined) goal.ratoVerdeling = !goal.vastBedrag;
      goal.ratoVerdeling = !!goal.ratoVerdeling;
      goal.subdoelen = Array.isArray(goal.subdoelen) ? goal.subdoelen : [];
      goal.subdoelen = goal.subdoelen.map((child,index)=>{
        if(!isPlainObject(child))throw new Error(`Spaardoel ${goal.id} bevat een ongeldig subdoel.`);
        const target = Math.max(0, Number(child.doelbedrag)||0);
        const current = Number(child.gespaard);
        return {...child,id:child.id||stableId(`subgoals:${goal.id}`,index),naam:child.naam||`Subdoel ${index+1}`,link:child.link||'',volgorde:child.volgorde??index,voltooid:child.voltooid??(target>0&&current>=target)};
      });
      // Neither goal balances nor child allocations are recalculated on read.
    });
  });
}
function normalizePersonDefaults(target){
  target.personen = isPlainObject(target.personen) ? target.personen : {};
  ['dion','dara'].forEach(person=>{
    target.personen[person] = isPlainObject(target.personen[person]) ? target.personen[person] : {};
    target.personen[person].naam = target.personen[person].naam || (person === 'dion' ? 'Dion' : 'Dara');
    target.personen[person].salaris = Number(target.personen[person].salaris)||0;
    const rows = Array.isArray(target.personen[person].vasteTeruggaven) ? target.personen[person].vasteTeruggaven : [];
    target.personen[person].vasteTeruggaven = rows.map(row=>({
      ...row,
      id: row.id || stableId(`refunds:${person}`,rows.indexOf(row)),
      omschrijving: row.omschrijving ?? row.post ?? '',
      bedrag: Number(row.bedrag)||0
    }));
  });
}

function normalizeIncomeDefaults(target){
  target.incomeDefaultsHistory=isPlainObject(target.incomeDefaultsHistory)?target.incomeDefaultsHistory:{};
  target.monthlyRefundOverrides=isPlainObject(target.monthlyRefundOverrides)?target.monthlyRefundOverrides:{};
  ['dion','dara'].forEach(person=>{
    const fallbackSalary=round2(Number(target.personen?.[person]?.salaris)||0);
    const fallbackRefund=round2(sumBedrag(target.personen?.[person]?.vasteTeruggaven||[]));
    const rows=Array.isArray(target.incomeDefaultsHistory[person])?target.incomeDefaultsHistory[person]:[];
    const normalized=rows.map(row=>({
      ...row,
      id:String(row.id||stableId(`income-history:${person}`,rows.indexOf(row))),
      effectiveFrom:/^\d{4}-\d{2}$/.test(String(row.effectiveFrom||''))?String(row.effectiveFrom):'0000-01',
      salary:round2(Number(row.salary)||0),
      refund:round2(Number(row.refund)||0),
      updatedAt:String(row.updatedAt||new Date(0).toISOString())
    })).sort((a,b)=>a.effectiveFrom.localeCompare(b.effectiveFrom));
    if(!normalized.length)normalized.push({id:stableId(`income-history:${person}`,0),effectiveFrom:'0000-01',salary:fallbackSalary,refund:fallbackRefund,updatedAt:new Date(0).toISOString()});
    target.incomeDefaultsHistory[person]=normalized;
  });
}
function getIncomeDefaultsAt(person,month=getSelectedMonth()){
  return resolvePlannedIncomeForMonth(state,month,person);
}
function setIncomeDefaultsFromMonth(person,month,salary,refund){

  setPlannedIncomeFromMonth(state,person,month,salary,refund);
}
function getDistributionIncomeParts(person,month=getSelectedMonth()){
  const defaults=getIncomeDefaultsAt(person,month);
  const salaryOverride=state.monthlyIncomeOverrides?.[month]?.[person];
  const refundOverride=state.monthlyRefundOverrides?.[month]?.[person];
  return {salary:Number.isFinite(Number(salaryOverride))?round2(Number(salaryOverride)):defaults.salary,refund:Number.isFinite(Number(refundOverride))?round2(Number(refundOverride)):defaults.refund};
}

function normalizeBudgetDefaults(target){
  target.budgetDefaultsHistory=isPlainObject(target.budgetDefaultsHistory)?target.budgetDefaultsHistory:{};
  ['voor','na'].forEach(scenario=>{
    target.budgetDefaultsHistory[scenario]=isPlainObject(target.budgetDefaultsHistory[scenario])?target.budgetDefaultsHistory[scenario]:{};
    ['gezamenlijk','dion','dara'].forEach(owner=>{
      const sourceRows=Array.isArray(target[scenario]?.[owner]?.variabel)?target[scenario][owner].variabel:[];
      const history=Array.isArray(target.budgetDefaultsHistory[scenario][owner])?target.budgetDefaultsHistory[scenario][owner]:[];
      const normalized=history.map(entry=>({
        ...entry,
        id:String(entry.id||stableId(`budget-history:${scenario}:${owner}`,history.indexOf(entry))),
        effectiveFrom:/^\d{4}-\d{2}$/.test(String(entry.effectiveFrom||''))?String(entry.effectiveFrom):'0000-01',
        rows:clone(Array.isArray(entry.rows)?entry.rows:sourceRows),
        updatedAt:String(entry.updatedAt||new Date(0).toISOString())
      })).sort((a,b)=>a.effectiveFrom.localeCompare(b.effectiveFrom));
      if(!normalized.length)normalized.push({id:stableId(`budget-history:${scenario}:${owner}`,0),effectiveFrom:'0000-01',rows:clone(sourceRows),updatedAt:new Date(0).toISOString()});
      target.budgetDefaultsHistory[scenario][owner]=normalized;
    });
  });
}

/* ---------- Update 3: schema v4 en pure maandadministratie ---------- */
var U3_SCHEMA_VERSION = CURRENT_SCHEMA_VERSION;
var U3_ACCOUNTS = ['gezamenlijk','dion','dara'];
var U3_FREQUENCY_UNITS = ['weken','maanden','jaren'];

function u3IsoDate(date){
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}
function u3ParseDate(value){
  const match = String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2])-1, Number(match[3]), 12);
  return date.getFullYear() === Number(match[1]) && date.getMonth() === Number(match[2])-1 && date.getDate() === Number(match[3]) ? date : null;
}
function u3AmountAt(item,dateOrMonth){
  return resolveRecurringAmount(item,String(dateOrMonth).slice(0,7));
}
function u3OccurrenceDates(item,month){return occurrenceDates(item,month);}
function u3MonthlyAverage(item){
  item=resolveRecurringConfig(item,getSelectedMonth(),{includeInactive:true});
  const amount = Math.abs(u3AmountAt(item,getSelectedMonth()));
  const count = Math.max(1,Number(item?.frequentieAantal)||1);
  if (item?.frequentieEenheid === 'weken') return round2(amount*(365.2425/12)/(7*count));
  if (item?.frequentieEenheid === 'jaren') return round2(amount/(12*count));
  return round2(amount/count);
}
function u3PlannedOccurrences(items,month){return plannedOccurrences(items,month);}
function u3RecognitionFromLegacy(rule){
  return {
    ...rule,
    id:rule.id||`recognition-${bankText(rule.match||rule.description||'legacy')}`,
    text:String(rule.text||rule.match||''),counterparty:String(rule.counterparty||''),
    account:U3_ACCOUNTS.includes(rule.account)?rule.account:'',
    category:String(rule.category||'Overig'),fixedExpenseId:rule.fixedExpenseId||'',
    incomeSourceId:rule.incomeSourceId||'',financialFor:U3_ACCOUNTS.includes(rule.financialFor)?rule.financialFor:'',
    amount:rule.amount!==null&&rule.amount!==undefined&&rule.amount!==''&&Number.isFinite(Number(rule.amount))?round2(Number(rule.amount)):null,
    tolerance:Number.isFinite(Number(rule.tolerance))?Math.max(0,round2(Number(rule.tolerance))):5,
    updatedAt:rule.updatedAt||new Date(0).toISOString()
  };
}
function u3LegacyStartMonth(target){
  const keys = [
    ...Object.keys(target?.monthlyIncome||{}),
    ...Object.keys(target?.monthlyBudgets||{}),
    String(target?.meta?.selectedMonth||'')
  ].filter(key=>/^\d{4}-\d{2}$/.test(key)).sort();
  if (!keys.length) throw new Error('Legacy planning mist een betrouwbare ingangsmaand; er wordt geen datum gegokt.');
  return `${keys[0]}-01`;
}
function u3MigrateFixedExpenses(target){
  target.recurringFixedExpenses = isPlainObject(target.recurringFixedExpenses) ? target.recurringFixedExpenses : {};
  const start = u3LegacyStartMonth(target);
  ['voor','na'].forEach(scenario=>{
    const existing = Array.isArray(target.recurringFixedExpenses[scenario]) ? target.recurringFixedExpenses[scenario] : [];
    const ids = new Set(existing.map(item=>item.legacyKey).filter(Boolean));
    U3_ACCOUNTS.forEach(account=>{
      const groups = [{kind:'vasteLasten',rows:target?.[scenario]?.[account]?.vasteLasten||[]}];
      if (scenario === 'na' && account === 'gezamenlijk') groups.push({kind:'hypotheek',rows:target?.na?.gezamenlijk?.hypotheek||[]});
      groups.forEach(group=>group.rows.forEach(row=>{
        const legacyKey = `${scenario}:${account}:${group.kind}:${row.id}`;
        if (ids.has(legacyKey)) return;
        existing.push({
          id:`fixed-${scenario}-${account}-${row.id}`,legacyKey,naam:String(row.post||row.omschrijving||row.categorie||'Vaste last'),
          categorie:String(row.categorie||'Overig'),bedrag:round2(Number(row.bedrag)||0),rekening:account,
          frequentieAantal:row.jaarlijks?1:1,frequentieEenheid:row.jaarlijks?'jaren':'maanden',
          begindatum:start,einddatum:'',afschrijfdatum:String(row.afschrijfdatum||''),...(Object.hasOwn(row,'afschrijfdag')?{afschrijfdag:row.afschrijfdag}:{}),actief:true,amountHistory:[{id:`amount-${row.id}`,effectiveFrom:start,amount:round2(Number(row.bedrag)||0)}],
          monthOverrides:{},recognition:{text:bankText(row.post||row.omschrijving||''),counterparty:'',amountTolerance:5},legacyKind:group.kind
        });
        ids.add(legacyKey);
      }));
    });
    target.recurringFixedExpenses[scenario] = existing;
  });
}
function u3MigrateIncomeSources(target){
  target.recurringIncomeSources = Array.isArray(target.recurringIncomeSources) ? target.recurringIncomeSources : [];
  const existingIds = new Set(target.recurringIncomeSources.map(item=>item.id));
  const start = u3LegacyStartMonth(target);
  ['dion','dara'].forEach(owner=>{
    if(target.meta?.book==='personal' && owner!==(target.meta.personalRole || 'dion'))return;
    const salaryId = `income-loon-${owner}`;
    if (!existingIds.has(salaryId)){
      const base = round2(Number(target?.personen?.[owner]?.salaris)||0);
      const source = {id:salaryId,naam:`Loon ${target.personen?.[owner]?.naam || (owner==='dion'?'Dion':'Dara')}`,type:'loon',eigenaar:owner,rekening:target.meta?.book==='personal'?owner:'gezamenlijk',financialFor:target.meta?.book==='personal'?owner:'gezamenlijk',verwachtBedrag:base,meetellenVoorVerdeling:true,frequentieAantal:1,frequentieEenheid:'maanden',begindatum:start,einddatum:'',actief:true,amountHistory:[{id:`amount-${salaryId}`,effectiveFrom:start,amount:base}],monthOverrides:{},recognition:{text:'',counterparty:'',amountTolerance:100},legacyKind:'salary'};
      Object.entries(target.monthlyIncome||{}).forEach(([month,data])=>{
        const value = Number(data?.[owner]);
        if (Number.isFinite(value) && value !== 0 && round2(value)!==base) source.monthOverrides[month]=round2(value);
      });
      target.recurringIncomeSources.push(source); existingIds.add(salaryId);
    }
    (target?.personen?.[owner]?.vasteTeruggaven||[]).forEach(row=>{
      const id=`income-refund-${owner}-${row.id}`;
      if (existingIds.has(id)) return;
      const amount=round2(Number(row.bedrag)||0);
      target.recurringIncomeSources.push({id,naam:String(row.omschrijving||'Vaste vergoeding'),type:'vergoeding/teruggave',eigenaar:owner,rekening:target.meta?.book==='personal'?owner:'gezamenlijk',financialFor:target.meta?.book==='personal'?owner:'gezamenlijk',verwachtBedrag:amount,meetellenVoorVerdeling:true,frequentieAantal:1,frequentieEenheid:'maanden',begindatum:start,einddatum:'',actief:true,amountHistory:[{id:`amount-${id}`,effectiveFrom:start,amount}],monthOverrides:{},recognition:{text:bankText(row.omschrijving||''),counterparty:'',amountTolerance:10},legacyKind:'fixed-refund'});
      existingIds.add(id);
    });
  });
}
function u3NormalizeRecurringItem(item,kind){
  if(!item.id)throw new Error('Terugkerende regel mist een stabiel ID.');
  item.naam=String(item.naam||'');
  item.rekening=U3_ACCOUNTS.includes(item.rekening)?item.rekening:'gezamenlijk';
  item.frequentieAantal=Math.max(1,Math.floor(Number(item.frequentieAantal)||1));
  item.frequentieEenheid=U3_FREQUENCY_UNITS.includes(item.frequentieEenheid)?item.frequentieEenheid:'maanden';
  if (!u3ParseDate(item.begindatum)) throw new Error(`Regel ${item.id} mist een betrouwbare begindatum.`);
  item.einddatum=u3ParseDate(item.einddatum)?item.einddatum:'';
  item.actief=item.actief!==false;
  item.amountHistory=Array.isArray(item.amountHistory)?item.amountHistory:[];
  if(!item.amountHistory.length){
    const amount=round2(Number(kind==='income'?item.verwachtBedrag:item.bedrag)||0);
    item.amountHistory=[{id:`amount-${item.id}`,effectiveFrom:item.begindatum,amount}];
  }
  item.monthOverrides=isPlainObject(item.monthOverrides)?item.monthOverrides:{};
  item.recognition=isPlainObject(item.recognition)?item.recognition:{text:'',counterparty:'',amountTolerance:5};
  if(kind==='income'){
    item.type=['loon','toeslag','vergoeding/teruggave','overig'].includes(item.type)?item.type:'overig';
    item.eigenaar=U3_ACCOUNTS.includes(String(item.eigenaar).toLowerCase())?String(item.eigenaar).toLowerCase():'gezamenlijk';
    item.financialFor=U3_ACCOUNTS.includes(item.financialFor)?item.financialFor:item.rekening;
    item.meetellenVoorVerdeling=!!item.meetellenVoorVerdeling;
    item.verwachtBedrag=round2(Number(item.verwachtBedrag)||0);
  }else{
    item.categorie=String(item.categorie||'Overig');
    item.bedrag=round2(Number(item.bedrag)||0);
    item.financialFor=U3_ACCOUNTS.includes(item.financialFor)?item.financialFor:item.rekening;
    item.distributionMode=['income-ratio','equal'].includes(item.distributionMode)?item.distributionMode:'';
  }
  return item;
}
function u3NormalizeState(target){
  target.meta=isPlainObject(target.meta)?target.meta:{};
  target.monthlyIncomeOverrides=isPlainObject(target.monthlyIncomeOverrides)?target.monthlyIncomeOverrides:{};
  target.monthlyRefundOverrides=isPlainObject(target.monthlyRefundOverrides)?target.monthlyRefundOverrides:{};
  normalizeIncomeDefaults(target);
  // Migreer de oude maandwaarden slechts één keer. Zonder deze markering werden
  // ze bij iedere start opnieuw als override aangemaakt en blokkeerden ze een
  // nieuw standaardsalaris voor toekomstige maanden.
  if(target.meta.incomeHistoryMigrated!==true){
    Object.entries(target.monthlyIncome||{}).forEach(([month,values])=>{
      if(!isPlainObject(values))return;
      const overrides=isPlainObject(target.monthlyIncomeOverrides[month])?target.monthlyIncomeOverrides[month]:{};
      ['dion','dara'].forEach(owner=>{
        if(!Object.prototype.hasOwnProperty.call(values,owner))return;
        const value=Number(values[owner]);
        const expected=Number(target.personen?.[owner]?.salaris)||0;
        if(Number.isFinite(value)&&(value===0||round2(value)!==round2(expected)))overrides[owner]=round2(value);
      });
      if(Object.keys(overrides).length)target.monthlyIncomeOverrides[month]=overrides;
    });
    target.meta.incomeHistoryMigrated=true;
  }
  // Existing overrides are preserved during migration/read; cleanup is a separate financial operation.
  if(Number(target.meta.schemaVersion||1)<4||!isPlainObject(target.recurringFixedExpenses))u3MigrateFixedExpenses(target);
  if(Number(target.meta.schemaVersion||1)<4||!Array.isArray(target.recurringIncomeSources))u3MigrateIncomeSources(target);
  ['voor','na'].forEach(scenario=>{
    target.recurringFixedExpenses[scenario]=(target.recurringFixedExpenses[scenario]||[]).map(item=>u3NormalizeRecurringItem(item,'fixed'));
  });
  target.recurringIncomeSources=target.recurringIncomeSources.map(item=>u3NormalizeRecurringItem(item,'income'));
  target.transactionReviewQueue=Array.isArray(target.transactionReviewQueue)?target.transactionReviewQueue:[];
  target.recognitionRules=Array.isArray(target.recognitionRules)?target.recognitionRules.map(u3RecognitionFromLegacy):[];
  (target.bankImportRules||[]).forEach(rule=>{
    const normalized=u3RecognitionFromLegacy(rule);
    if(normalized.text && !target.recognitionRules.some(item=>item.text===normalized.text && item.account===normalized.account)) target.recognitionRules.push(normalized);
  });
  target.monthRecords=isPlainObject(target.monthRecords)?target.monthRecords:{};
  target.accountSettings=isPlainObject(target.accountSettings)?target.accountSettings:{};
  U3_ACCOUNTS.forEach(account=>{
    const row=isPlainObject(target.accountSettings[account])?target.accountSettings[account]:{};
    target.accountSettings[account]={...row,openingBalance:round2(Number(row.openingBalance)||0),effectiveMonth:/^\d{4}-\d{2}$/.test(row.effectiveMonth)?row.effectiveMonth:String(target.meta.selectedMonth||''),openingBalanceSet:row.openingBalanceSet===true};
  });
  ['reserveLedger','advanceLedger','internalTransfers','monthCorrections'].forEach(key=>{target[key]=Array.isArray(target[key])?target[key]:[];});
  target.transactions=Array.isArray(target.transactions)?target.transactions:[];
  target.transactions.forEach(tx=>{
    if(!isPlainObject(tx))throw new Error('Ongeldige transactieregel; oorspronkelijke data behouden.');
    ['fixedExpenseId','fixedOccurrenceId','incomeSourceId','incomeOccurrenceId'].forEach(key=>{if(tx[key]===undefined)tx[key]='';});
  });
  ['reserveLedger','internalTransfers','monthCorrections','savingsGoalLedger'].forEach(key=>{
    (target[key]||[]).forEach(row=>{
      if(!row.sourceClosingId&&row.closureId)row.sourceClosingId=row.closureId;
    });
  });
  target.meta.schemaVersion=10; // Legacy conversion stage; v11 follows in the shared migration route.
  return target;
}

function normalizeBudgetState(candidate){
  return migrateBudgetState(candidate);
}
function normalizeLegacyBudgetState(candidate){
  const normalized = clone(candidate);
  normalized.meta = isPlainObject(normalized.meta) ? normalized.meta : {};
  if(normalized.meta.scenario===undefined)normalized.meta.scenario='voor';
  // Persisted read-normalization is independent of device, wall clock and viewport.
  if(normalized.meta.revision===undefined)normalized.meta.revision=0;
  if(normalized.meta.updatedAt===undefined)normalized.meta.updatedAt='';
  if(normalized.meta.updatedBy===undefined)normalized.meta.updatedBy='';
  ['monthlyIncome','monthlyBudgets','monthlySavingOverrides','monthlyTeruggaven','spaardoelGeschiedenis'].forEach(key=>{
    if(normalized[key]===undefined)normalized[key]={};
    if(!isPlainObject(normalized[key]))throw new Error(`${key}: ongeldig object; oorspronkelijke data behouden.`);
  });
  ['transactions','bankImportRules'].forEach(key=>{
    if(normalized[key]===undefined)normalized[key]=[];
    if(!Array.isArray(normalized[key]))throw new Error(`${key}: ongeldige lijst.`);
  });
  ensurePersistentIds(normalized);
  normalizePersonDefaults(normalized);
  normalizeIncomeDefaults(normalized);
  normalizeBudgetDefaults(normalized);
  u3NormalizeState(normalized);
  normalizeGoalDefaults(normalized);
  ensurePersistentIds(normalized);
  return normalized;
}
function getMonthlyBaseIncome(person,month=getSelectedMonth()){
  return getDistributionIncomeParts(person,month).salary;
}
function sumVasteTeruggaven(person,month=getSelectedMonth()){
  return getDistributionIncomeParts(person,month).refund;
}
function sumMaandTeruggaven(person, month=getSelectedMonth()){
  return sumBedrag(state.monthlyTeruggaven?.[month]?.[person] || []);
}
function getTotalMonthlyIncome(person,month=getSelectedMonth()){
  const parts=getDistributionIncomeParts(person,month);
  return round2(parts.salary+parts.refund+sumMaandTeruggaven(person,month));
}
function getMonthlyIncome(person){ return getMonthlyBaseIncome(person); }
function setMonthlyIncome(person, amount){
  const month=getSelectedMonth();
  materializeMonthlyIncome(month);
  state.monthlyIncomeOverrides[month]=isPlainObject(state.monthlyIncomeOverrides[month])?state.monthlyIncomeOverrides[month]:{};
  state.monthlyIncomeOverrides[month][person]=round2(Number(amount)||0);
  state.monthlyIncome[month][person]=round2(Number(amount)||0);
}
function getMonthlyScenarioData(month=getSelectedMonth()){
  const result=clone(state.planning);
  U3_ACCOUNTS.forEach(owner=>{
    result[owner]={...result[owner],variabel:resolveVariableBudgetsForMonth(state,month,owner),vasteLasten:u3FixedOccurrences(month).filter(row=>row.financialFor===owner).map(row=>({id:row.id,categorie:row.categorie,post:row.naam,bedrag:row.amount,u3OccurrenceId:row.id,distributionMode:u3FixedDistributionMode(row.source,owner)}))};
    if(owner==='gezamenlijk')result[owner].hypotheek=[];
  });
  return result;
}
function getTransactionExpenseImpact(tx){return projectTransaction(tx,{state,materialized:!!tx.importBatchId}).effects.budgetImpact;}

function sumTransactions(owner=null, category=null, month=getSelectedMonth(), budgetItemId='',source=state){
  if(category&&owner)return budgetActual(source,month,owner,category,budgetItemId);
  const actuals=categoryActuals(source,month,owner);
  return round2(Object.entries(actuals).reduce((sum,[label,amount])=>category&&!budgetCategoryMatches({category:label},category)?sum:sum+amount,0));
}

let jointBudgetForAllowance=null;
let jointAllowanceHash=null;
let jointCloudAllowanceHash=null;
let jointCloudAllowanceLoaded=false;
let renderForecasts=null;
let confirmedView=null;
function withConfirmedFinancialView(compute){
  const verified=DataAdapter.verifiedBase;
  if(dashboardPreview||!verified||verified.state!==committedStateSnapshot||state.__finizePartialHistory)
    return withRenderTransactionProjections(compute);
  const audience=projectionAudience();
  if(confirmedView?.verified!==verified||confirmedView.state!==state||confirmedView.audience!==audience||
      confirmedView.householdHash!==jointAllowanceHash){
    confirmedView={verified,state,audience,householdHash:jointAllowanceHash,forecasts:new Map(),projections:new WeakMap()};
  }
  const previous=renderForecasts;
  renderForecasts=confirmedView.forecasts;
  try{return withRenderTransactionProjections(compute,confirmedView.projections);}
  finally{renderForecasts=previous;}
}
function inheritedMonthlyAllowance(month,members){
  if(currentBook()!=='personal'||!jointBudgetForAllowance)return 0;
  const role=activeAuthSession.assignment.role;
  return financialForecastForMonth(jointBudgetForAllowance,month,{members}).owners[role].allowance;
}
function monthlyFinancialForecast(month=getSelectedMonth(),candidate=state,confirmedAllowance){
  const forecasts=candidate===state&&confirmedAllowance===undefined?renderForecasts:null;
  if(forecasts?.has(month))return forecasts.get(month);
  const members=globalThis.FinizeAuth?.householdMembers||[];
  const personalAllowance=confirmedAllowance??inheritedMonthlyAllowance(month,members);
  const forecast=financialForecastForMonth(candidate,month,{
    fixedOccurrences:u3PlannedOccurrences(resolveFixedExpensesForMonth(candidate,month),month),
    members:currentBook()==='household'?members:null,personalAllowance
  });
  forecasts?.set(month,forecast);
  return forecast;
}
function dashboardIncomeBreakdown(month=getSelectedMonth()){
  const distributionIncome=round2(calcScenario(state,month).totaalSalaris);
  const standard={dion:getDistributionIncomeParts('dion',month),dara:getDistributionIncomeParts('dara',month)};
  const monthTransactions=selectActiveTransactions(state,{month});
  const rows=monthTransactions;
  const legacyOwners=legacySalaryForecastOwners(state,month,standard);
  const dion=incomeProjectionForMonth(state,month,'dion',standard.dion,{legacyOwners}),dara=incomeProjectionForMonth(state,month,'dara',standard.dara,{legacyOwners});
  const projections=selectTransactionProjections(state,{month,account:'gezamenlijk'});
  const extraTransactions=round2(projections.reduce((sum,p)=>sum+(p.transactionType==='salaris'&&['dion','dara'].includes(legacyOwners.get(p.id)||p.financialFor)?0:p.effects.incomeImpact),0));
  const salaryBase=round2(dion.salary+dara.salary);
  const fixedRefundBase=round2(
    Math.max(0,standard.dion.refund-representedFixedRefund(state,'dion',month,rows))+
    Math.max(0,standard.dara.refund-representedFixedRefund(state,'dara',month,rows))
  );
  const visibleBase=round2(salaryBase+fixedRefundBase);
  const manualRefunds=unmatchedMonthlyRefundTotal(state,'gezamenlijk',month,monthTransactions);
  const extra=round2(extraTransactions+manualRefunds);
  const salaries={dion:round2(dion.salary+Math.max(0,standard.dion.refund-representedFixedRefund(state,'dion',month,rows))),dara:round2(dara.salary+Math.max(0,standard.dara.refund-representedFixedRefund(state,'dara',month,rows)))};
  // Presentation of the exact components already included in this total.
  const sourceCents=new Map([['Salarissen',Math.round(salaryBase*100)]]);
  const addSource=(label,amount)=>sourceCents.set(label,(sourceCents.get(label)||0)+Math.round(amount*100));
  addSource('Vaste teruggaven',fixedRefundBase);
  addSource('Terugbetalingen',manualRefunds);
  projections.forEach(p=>{
    if(p.transactionType==='salaris'&&['dion','dara'].includes(legacyOwners.get(p.id)||p.financialFor))return;
    addSource(incomeSourceLabel(p.transactionType),p.effects.incomeImpact);
  });
  const items=['Salarissen','Vaste teruggaven','Terugbetalingen','Vakantiegeld','Nabetaling','Vergoedingen','Belastingteruggave','Overige inkomsten']
    .filter(label=>label==='Salarissen'||sourceCents.get(label))
    .map(label=>({label,amount:sourceCents.get(label)/100}));
  return {distributionIncome,extra,total:round2(visibleBase+extra),visibleBase,salaries,items};
}
function personalIncomeOverview(owner,allowance,month=getSelectedMonth()){
  const personal=state.meta?.book==='personal';
  return personalMonthIncome(state,month,owner,{
    allowance, showAllowance:!personal || Boolean(activeAuthSession?.assignment?.householdId),
    salary:personal&&!usesLegacyPersonalPlanning(state,month)?monthlyFinancialForecast(month).owners[owner].salary:undefined
  });
}
function dashboardIncomeDisplay(overview,owner,month){
  const rows=selectTransactionProjections(state,{month,account:owner})
    .filter(row=>row.internalTransfer&&row.effects.accountCashflow>0);
  if(!rows.length)return overview;
  const incoming=round2(rows.reduce((sum,row)=>sum+row.effects.accountCashflow,0));
  const allowance=overview.items.find(item=>item.label==='Zakgeld');
  const receivedAllowance=round2(rows.filter(row=>isAllowanceReceipt(row,owner))
    .reduce((sum,row)=>sum+row.effects.accountCashflow,0));
  const covered=allowance?Math.min(allowance.amount,receivedAllowance):0;
  const items=overview.items.map(item=>item===allowance?
    {...item,amount:Math.max(item.amount,receivedAllowance)}:item);
  if(!allowance&&receivedAllowance)items.push({label:'Zakgeld',amount:receivedAllowance});
  const other=round2(incoming-receivedAllowance);
  if(other)items.push({label:'Interne bijschrijvingen',amount:other,detailOnly:true});
  return {...overview,total:round2(overview.total+incoming-covered),items};
}
function renderIncomeSources(overview,owner='gezamenlijk'){
  return `<div class="personal-income-sources">${overview.items.map(item=>`<div><span>${item.detailOnly?textSafe(item.label):`<button type="button" class="income-source-link" data-income-source="${attrSafe(item.label)}" data-income-owner="${attrSafe(owner)}" data-income-month="${attrSafe(getSelectedMonth())}" aria-label="Transacties bij ${attrSafe(item.label)} bekijken">${textSafe(item.label)}</button>`}</span><strong>${eur(item.amount)}</strong></div>`).join('')}</div>`;
}
function renderPersonalIncomeSources(overview,owner='gezamenlijk'){return renderIncomeSources(overview,owner);}
function incomeSourceProjectionRows(owner,label,month){
  const joint=owner==='gezamenlijk';
  const projections=selectTransactionProjections(state,{month,account:owner});
  const standard=joint?{dion:getDistributionIncomeParts('dion',month),dara:getDistributionIncomeParts('dara',month)}:null;
  const legacyOwners=joint?legacySalaryForecastOwners(state,month,standard):null;
  return projections.filter(p=>{
    if(label==='Zakgeld')return isAllowanceReceipt(p,owner);
    const salary=p.transactionType==='salaris';
    if(joint){
      const salaryInBase=salary&&['dion','dara'].includes(legacyOwners.get(p.id)||p.financialFor);
      return p.effects.incomeImpact!==0&&(salaryInBase?label==='Salarissen':incomeSourceLabel(p.transactionType)===label);
    }
    const amount=personalIncomeAmount(p);
    if(salary && state.meta?.book==='personal')return label==='Salarissen';
    return !salary&&!!amount&&incomeSourceLabel(p.transactionType)===label;
  });
}
function bindIncomeSourceLinks(root){
  root.querySelectorAll('[data-income-source]').forEach(button=>button.addEventListener('click',event=>{
    event.preventDefault();event.stopPropagation();
    openIncomeSourceTransactions(button.dataset.incomeOwner,button.dataset.incomeSource,button.dataset.incomeMonth,button);
  }));
}
function openIncomeSourceTransactions(owner,label,month,trigger){
  if(dashboardPreview)return withFinancialBook(()=>openIncomeSourceTransactions(owner,label,month,trigger));
  if(owner!=='gezamenlijk'&&(!canViewPersonalTab(owner)||!personalKpiVisible(owner,'income')))return;
  const overview=owner==='gezamenlijk'?dashboardIncomeBreakdown(month):personalIncomeOverview(owner,calcScenario(state,month)[owner].zakgeld,month);
  const sources=label==='Zakgeld'&&trigger?.closest('.income-sheet')?dashboardIncomeDisplay(overview,owner,month):overview;
  const item=sources.items.find(row=>row.label===label);if(!item)return;
  const all=incomeSourceProjectionRows(owner,label,month);
  const rows=all.filter(p=>p.accountContext==='gezamenlijk'||(canViewPersonalTab(p.accountContext)&&personalKpiVisible(p.accountContext,'income')));
  const hidden=rows.length<all.length;
  const linkedCents=all.reduce((sum,p)=>sum+Math.round((p.effects.incomeImpact||p.amount)*100),0);
  const unlinked=linkedCents!==Math.round(item.amount*100);
  const modal=document.getElementById('transactionModal');
  const fromOverview=document.getElementById('incomeEditModal').classList.contains('open');
  if(fromOverview)document.getElementById('incomeEditModal').classList.remove('open');
  modal.innerHTML=`<div class="modal budget-transactions-modal" role="dialog" aria-modal="true" aria-labelledby="incomeSourceTitle">
    <div class="modal-head"><div><h2 id="incomeSourceTitle">${textSafe(label)}</h2><p>${textSafe(monthLabel(month))} · ${eur(item.amount)}</p></div><button type="button" class="ghost" data-close-income-source>Sluiten</button></div>
    <div class="budget-transactions-list">${rows.map(p=>`<div class="budget-transaction-row" data-income-transaction-id="${attrSafe(p.transaction.id)}"><span><strong>${textSafe(p.transaction.description||p.category||'Transactie')}</strong><small>${textSafe(formatDateNL(getTransactionDate(p.transaction)))} · ${textSafe(p.accountContext?ownerLabel(p.accountContext):'Rekening onbekend')}${p.splitId?' · deeltransactie':''}</small></span><b class="value pos">${eur(p.effects.incomeImpact||p.amount)}</b></div>`).join('')}
    ${hidden?'<p class="hint">Persoonlijke transactiedetails worden alleen getoond wanneer deze gedeeld zijn.</p>':''}
    ${label==='Zakgeld'&&!all.length?'<p class="hint">Zakgeld wordt bepaald door de maandplanning. Dit is geen afzonderlijke inkomenstransactie.</p>':unlinked?'<p class="hint">Deze bron bevat ook geplande of eerder ingevoerde bedragen zonder gekoppelde transactie.</p>':!all.length?'<p class="hint">Geen gekoppelde transacties voor deze bron in deze maand.</p>':''}
    </div></div>`;
  const close=()=>{
    modal.classList.remove('open');modal.removeEventListener('keydown',onKey);
    if(fromOverview)document.getElementById('incomeEditModal').classList.add('open');
    if(trigger?.isConnected)trigger.focus();
  };
  const onKey=event=>{if(event.key==='Escape'){event.stopPropagation();close();}};
  modal.querySelector('[data-close-income-source]').addEventListener('click',close);
  modal.addEventListener('keydown',onKey);bindModalBackdrop(modal,close);modal.classList.add('open');
  modal.querySelector('[data-close-income-source]').focus();
}
function budgetCategoryMatches(tx, category, owner='gezamenlijk', month=getSelectedMonth(), budgetItemId=''){
  return budgetAssignmentMatches(state,month,owner,tx,category,budgetItemId);
}
function budgetStatus(used, budget){
  if (!budget) return {ratio:0, label:'Geen budget', cls:'muted'};
  const ratio = used / budget;
  if (ratio > 1) return {ratio, label:'Overschreden', cls:'red'};
  if (ratio >= .85) return {ratio, label:'Bijna vol', cls:'amber'};
  return {ratio, label:'Op schema', cls:''};
}
function textSafe(value){
  return String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}
function attrSafe(value){
  return textSafe(value).replace(/`/g,'&#96;').replace(/[\u0000-\u001f\u007f]/g,'');
}
function safeImageUrl(value){
  const source=String(value||'').trim();
  if(/^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(source))return source.replace(/\s+/g,'');
  if(/^blob:https?:\/\/[a-z0-9.-]+(?::\d+)?\/[a-z0-9-]+$/i.test(source))return source;
  return '';
}
function goalIcon(goal){
  return iconSvg(goalIconName(goal));
}
function goalThumbGradient(goal){
  const name = String(goal?.naam || '').toLowerCase();
  if (/vakantie|reis|travel|vliegtuig|japan|fonds/.test(name)) return 'linear-gradient(135deg,#8fb7d8,#5f8fb8)';
  if (/buffer|nood|reserve|veilig/.test(name)) return 'linear-gradient(135deg,#a7c8ba,#5f9c86)';
  if (/beleg|invest|aandeel/.test(name)) return 'linear-gradient(135deg,#c7cf8a,#8a9c4f)';
  if (/koffie|coffee/.test(name)) return 'linear-gradient(135deg,#d8b48f,#a8703f)';
  if (/huis|inrichting|wonen|keuken|tuin/.test(name)) return 'linear-gradient(135deg,#e0b98f,#c17f4a)';
  if (/hond|dieren|huisdier/.test(name)) return 'linear-gradient(135deg,#e0a2a2,#c46b6b)';
  if (/auto|vervoer/.test(name)) return 'linear-gradient(135deg,#b7b7c7,#7d7d99)';
  return 'linear-gradient(135deg, var(--green-soft), var(--green))';
}
function iconSvg(name){
  // Lucide-symbolen uit het Finize-prototype en bestaande Finize-iconen.
  const icons = {
    income:'<path d="M4 15h10"/><path d="M4 10h16"/><path d="M4 19h12"/><circle cx="18" cy="16" r="3"/>',
    incomecard:'<rect x="3.5" y="6" width="17" height="11.5" rx="2.4"/><circle cx="12" cy="11.75" r="2.5"/><path d="M10.7 11.75h2.7"/><path d="M12 10.4v2.7"/><path d="M6.2 9.1h1.2M16.6 14.3h1.2"/>',
    jointfund:'<rect x="3.5" y="7" width="17" height="10.5" rx="2.3"/><path d="M7 7V5.8a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2V7"/><path d="M8 12h8"/><path d="M12 9.7v4.6"/>',
    budgetmeter:'<path d="M5 17a7 7 0 0 1 14 0"/><path d="M12 10v4.5"/><path d="M17.5 10.5l-3.2 2.2"/><circle cx="12" cy="17" r="1.4" fill="currentColor" stroke="none"/><path d="M6.4 17H5"/><path d="M19 17h-1.4"/>',
    users:'<circle cx="9" cy="7" r="4"/><path d="M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1M16 3.2a4 4 0 0 1 0 7.6M17.5 14.5a6 6 0 0 1 4.5 5.8v.7"/>',
    wallet:'<path d="M21 10V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-2"/><path d="M21 10h-5a2.5 2.5 0 0 0 0 5h5z"/>',
    allowance:'<circle cx="17.5" cy="7.5" r="2.5"/><path d="M3.5 13.5h3v5.5h-3Z"/><path d="M6.5 16h3.2c.7 0 1.3-.6 1.3-1.3 0-.7-.6-1.2-1.3-1.2H8.8"/><path d="M6.5 17.9h7.1c.6 0 1.1-.2 1.5-.6l1.9-1.8c.3-.3.7-.5 1.1-.5H20"/><path d="M15.2 10.7h4.6"/>',
    split:'<path d="M12 21V10M12 10l-6-6m0 0v5m0-5h5m1 6 6-6m0 0v5m0-5h-5"/>',
    target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    chart:'<path d="M5 18V9"/><path d="M11 18V6"/><path d="M17 18V12"/><path d="M3 18h18"/>',
    list:'<path d="M9 7h10"/><path d="M9 12h10"/><path d="M9 17h10"/><circle cx="5" cy="7" r="1" fill="currentColor" stroke="none"/><circle cx="5" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="5" cy="17" r="1" fill="currentColor" stroke="none"/>',
    person:'<circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/>',
    cart:'<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
    fuel:'<path d="M7 19V6.5A1.5 1.5 0 0 1 8.5 5h5A1.5 1.5 0 0 1 15 6.5V19"/><path d="M7 11h8"/><path d="M15 8h2l2 2v7a1.5 1.5 0 0 1-3 0v-3"/>',
    spark:'<path d="M12 4.5l1.9 4.1l4.6.5l-3.4 3l1 4.4L12 14.3L7.9 16.5l1-4.4l-3.4-3l4.6-.5L12 4.5Z"/>',
    home:'<path d="M4.5 11.5L12 5l7.5 6.5"/><path d="M6.5 10.5V19h11v-8.5"/><path d="M10 19v-4.5h4V19"/>',
    plane:'<path d="M21 4L10 13"/><path d="M21 4l-7 17l-4-8l-8-4l19-5Z"/>',
    shield:'<path d="M12 4l6 2v5c0 4.2-2.5 7.3-6 9c-3.5-1.7-6-4.8-6-9V6l6-2Z"/>',
    trend:'<path d="M4 16l5-5l3 3l7-7"/><path d="M14 7h5v5"/>',
    coffee:'<path d="M6 9h9v4a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4V9Z"/><path d="M15 10h1.5a2 2 0 0 1 0 4H15"/><path d="M8 5v2"/><path d="M11 5v2"/>',
    car:'<path d="M5 15l1.5-4h11L19 15"/><path d="M4 15h16v3H4Z"/><circle cx="7.5" cy="18" r="1.5"/><circle cx="16.5" cy="18" r="1.5"/>',
    house:'<path d="M4.5 11.5L12 5l7.5 6.5"/><path d="M6.5 10.5V19h11v-8.5"/><path d="M10 19v-4.5h4V19"/>',
    heart:'<path d="M12 19s-6.5-4-8-7.8C2.8 8.8 4.3 6 7.2 6c1.8 0 3 .9 3.8 2c.8-1.1 2-2 3.8-2c2.9 0 4.4 2.8 3.2 5.2C18.5 15 12 19 12 19Z"/>',
    piggy:'<path d="M11 17h3v2a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3a3.16 3.16 0 0 0 2-2h1a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1h-1a5 5 0 0 0-2-4V3a4 4 0 0 0-3.2 1.6l-.3.4H11a6 6 0 0 0-6 6v1a5 5 0 0 0 2 4v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1z"/><path d="M16 10h.01"/><path d="M2 8v1a2 2 0 0 0 2 2h1"/>',
    euro:'<path d="M15.5 7.5a4.8 4.8 0 0 0-2.9-1c-2.5 0-4.6 1.8-5.1 4.2"/><path d="M6.5 11H13"/><path d="M6 14h6.5"/><path d="M7.5 14c.5 2.3 2.6 4 5 4c1.1 0 2.1-.3 3-.9"/>',
    drop:'<path d="M12 3.5s-5 5.4-5 9.5a5 5 0 0 0 10 0c0-4.1-5-9.5-5-9.5Z"/><path d="M9.3 14a2.8 2.8 0 0 0 2.7 2.7"/>',
    bolt:'<path d="M13 2.8L5.5 13h5L9.8 21.2L18.5 10h-5L13 2.8Z"/>',
    building:'<path d="M5 20V6.5A1.5 1.5 0 0 1 6.5 5h11A1.5 1.5 0 0 1 19 6.5V20"/><path d="M3.5 20h17"/><path d="M8 9h2M14 9h2M8 13h2M14 13h2M11 20v-4h2v4"/>',
    phone:'<rect x="8" y="3.5" width="8" height="17" rx="2"/><path d="M11 17.5h2"/>',
    play:'<rect x="4.5" y="6.5" width="15" height="11" rx="2"/><path d="M10.5 9.5l4 2.5l-4 2.5Z"/>',
    receipt:'<path d="M13 16H8"/><path d="M14 8H8"/><path d="M16 12H8"/><path d="M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z"/>',
    more:'<circle cx="7" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="17" cy="12" r="1.3" fill="currentColor" stroke="none"/>',
    dashboard:'<rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>',
    cloud:'<path d="M7 18a4.5 4.5 0 1 1 .8-8.93A6 6 0 0 1 19 10.5a3.75 3.75 0 0 1-.75 7.5Z"/><path d="m9 13 2 2 4-4"/>',
    handCoins:'<path d="M11 15h2a2 2 0 1 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 17"/><path d="m7 21 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.75-2.91l-4.2 3.9"/><path d="m2 16 6 6"/><circle cx="16" cy="9" r="2.9"/><circle cx="6" cy="5" r="3"/>',
    calendar:'<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    edit:'<path d="m15 5 4 4M4 20l5-1 12-12-5-5L4 14v6Z"/>',
    trash:'<path d="M3 6h18M9 6V3h6v3m4 0-1 15H6L5 6m5 4v7m4-7v7"/>',
    upload:'<path d="M12 16V5M8 9l4-4l4 4"/><path d="M5 16v3h14v-3"/>',
    download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
    previous:'<path d="m15 18-6-6 6-6"/>',
    next:'<path d="m9 18 6-6-6-6"/>',
    profile:'<circle cx="10" cy="7" r="4"/><path d="M2 21v-2a5 5 0 0 1 5-5h5"/><circle cx="18" cy="17" r="3"/><path d="M18 12v2m0 6v2m-5-5h2m6 0h2m-8.5-3.5 1.4 1.4m4.2 4.2 1.4 1.4m0-7-1.4 1.4m-4.2 4.2-1.4 1.4"/>',
    'refresh-cw':'<path d="M3 12a9 9 0 0 1 9-9 9 9 0 0 1 6.74 3.03L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9 9 0 0 1-6.74-3.03L3 16"/><path d="M8 16H3v5"/>',
    sync:'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M4.6 9a8 8 0 0 1 13-4L20 12M4 12l2.4 7a8 8 0 0 0 13-4"/>',
    undo:'<path d="M9 7L5 11l4 4"/><path d="M5 11h8a6 6 0 0 1 6 6"/>',
    circleCheck:'<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>',
    circleAlert:'<circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01"/>',
    check:'<path d="m5 12 4 4L19 6"/>',
    close:'<path d="m6 6 12 12M18 6 6 18"/>',
    filter:'<path d="M4 6h16M4 12h16M4 18h16M8 3v6m8 0v6m-5 0v6"/>',
    search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
    warning:'<path d="M12 4l9 16H3L12 4Z"/><path d="M12 9v5"/><circle cx="12" cy="17" r=".7" fill="currentColor" stroke="none"/>',
    tax:'<path d="M6 4h9l3 3v13H6V4Z"/><path d="M15 4v4h4M9 11h6M9 15h4"/>',
    water:'<path d="M12 3.5s-5 5.4-5 9.5a5 5 0 0 0 10 0c0-4.1-5-9.5-5-9.5Z"/>',
    energy:'<path d="M13 2.8L5.5 13h5L9.8 21.2L18.5 10h-5L13 2.8Z"/>',
    internet:'<path d="M4 9a12 12 0 0 1 16 0M7 12a8 8 0 0 1 10 0M10 15a4 4 0 0 1 4 0"/><circle cx="12" cy="18" r="1" fill="currentColor" stroke="none"/>',
    pension:'<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
    debt:'<circle cx="12" cy="12" r="8"/><path d="M8 12h8"/>',
    transfer:'<path d="M5 8h13M15 5l3 3l-3 3M19 16H6M9 13l-3 3l3 3"/>',
    lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    settings:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1l-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3a1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6a1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1a1.7 1.7 0 0 0-.3-1.9L4.2 7L7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 10 3V2.8h4V3a1.7 1.7 0 0 0 1 1.6a1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9a1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z"/>',
    image:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="2"/><path d="m3 17 5-5 4 4 4-6 5 7"/>'
  };
  return `<svg viewBox="0 0 24 24" class="ui-svg" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${icons[name] || icons.wallet}</svg>`;
}
function iconBadge(name, tone='green', extra=''){
  return `<span class="icon-badge tone-${tone} ${extra}">${iconSvg(name)}</span>`;
}

const FINIZE_NAV_ICONS={transactions:'receipt',dashboard:'dashboard',gezamenlijk:'users',dion:'person',dara:'person',spaardoelen:'piggy',data:'cloud',settings:'settings'};
function finizeIconWrap(name, cls='finize-action-icon'){
  return `<span class="${cls}" aria-hidden="true">${iconSvg(name)}</span>`;
}
function applyFinizeIconSystem(root=document){
  root.querySelectorAll('.tab-btn[data-tab] .u5-nav-icon').forEach(slot=>{
    const tab=slot.closest('[data-tab]')?.dataset.tab;
    const iconName=FINIZE_NAV_ICONS[tab]||'dashboard';
    if(slot.dataset.finizeIcon===iconName) return;
    slot.dataset.finizeIcon=iconName;
    slot.innerHTML=iconSvg(iconName);
  });
  root.querySelectorAll('.bottom-nav-btn[data-tab] .bn-icon').forEach(slot=>{
    const tab=slot.closest('[data-tab]')?.dataset.tab;
    const iconName=tab==='settings'?'profile':FINIZE_NAV_ICONS[tab];
    if(slot.dataset.finizeIcon===iconName) return;
    slot.dataset.finizeIcon=iconName;
    slot.innerHTML=iconSvg(iconName);
  });
  const monthButton=root.querySelector('#monthPickerButton');
  if(monthButton&&!monthButton.querySelector('.month-picker-label')){
    const text=monthButton.textContent.trim();
    monthButton.innerHTML=finizeIconWrap('calendar')+`<span class="month-picker-label">${text}</span>`;
  }
  const buttonRules=[
    ['[data-open-joint-transaction], [data-open-personal-transaction]', 'plus'],
    ['[data-addrow], [data-addrefund], [data-addgoal], [data-add-subgoal], [data-add-account]', 'plus'],
    ['[data-u3-open="planning"], [data-open-owner-variable], .joint-fixed-edit-btn, .joint-variable-edit-btn', 'edit'],
    ['[data-remove], [data-remove-transaction], .danger-ghost', 'trash'],
    ['#btnExport, [data-export]', 'download'],
    ['#btnImport, [data-import]', 'upload'],
    ['#btnRestoreBackup, [data-restore]', 'undo'],
    ['#btnConnectFirebase, #btnReloadCloud, [data-sync]', 'sync'],
    ['#btnSaveFirebaseConfig, #btnSaveTransaction, [data-save]', 'check'],
    ['#btnCloseTransaction, #btnCancelTransaction, [data-close]', 'close']
  ];
  buttonRules.forEach(([selector,name])=>{
    root.querySelectorAll(selector).forEach(btn=>{
      if(!(btn instanceof HTMLElement)||btn.querySelector(':scope > .finize-action-icon')) return;
      btn.classList.add('has-finize-icon');
      btn.insertAdjacentHTML('afterbegin',finizeIconWrap(name));
    });
  });
  root.querySelectorAll('button').forEach(btn=>{
    if(btn.querySelector(':scope > .finize-action-icon')) return;
    const cue=`${btn.textContent||''} ${btn.getAttribute('aria-label')||''} ${btn.title||''}`.toLowerCase();
    let name='';
    if(/verwijder|wissen|prullen/.test(cue)) name='trash';
    else if(/bewerk|aanpassen/.test(cue)) name='edit';
    else if(/toevoegen|nieuwe|uitgave toevoegen/.test(cue)) name='plus';
    else if(/opslaan|bevestig|goedkeur/.test(cue)) name='check';
    else if(/import/.test(cue)) name='upload';
    else if(/export/.test(cue)) name='download';
    else if(/herstel|terugzetten/.test(cue)) name='undo';
    else if(/synchron|cloud verbinden|verbinden met cloud/.test(cue)) name='sync';
    if(!name) return;
    btn.classList.add('has-finize-icon');
    btn.insertAdjacentHTML('afterbegin',finizeIconWrap(name));
  });
  root.querySelectorAll('td:first-child').forEach(cell=>{
    const text=cell.textContent.trim();
    if(/^[⌂~⚡◆▤▶◌▣□€•…]$/.test(text)){
      const row=cell.closest('tr');
      const category=row?.querySelector('input[data-path$=".categorie"]')?.value||row?.querySelector('td:nth-child(2) input')?.value||'';
      cell.classList.add('finize-icon-cell');
      cell.innerHTML=iconSvg(categoryIconName(category));
    }
  });
}
function dashboardSectionIconName(title){
  const t = String(title||'').toLowerCase();
  if (/gezamenlijke rekening/.test(t)) return 'wallet';
  if (/zakgeld/.test(t)) return 'allowance';
  if (/gezamenlijk budget/.test(t)) return 'chart';
  if (/spaardoelen/.test(t)) return 'piggy';
  if (/jaaroverzicht/.test(t)) return 'chart';
  if (/vaste lasten/.test(t)) return 'list';
  if (/gezamenlijk/.test(t)) return 'wallet';
  if (/dion|dara/.test(t)) return 'person';
  return 'wallet';
}
function categoryIconName(categorie){
  const c = String(categorie||'').toLowerCase();
  if (/boodschap|supermarkt|eten|restaurant/.test(c)) return 'cart';
  if (/benzine|tank|brandstof/.test(c)) return 'fuel';
  if (/auto|vervoer|ov|trein|bus/.test(c)) return 'car';
  if (/uitje|entertainment|vrije tijd|hobby|netflix|spotify|disney|prime/.test(c)) return 'spark';
  if (/hypotheek|huis|wonen|huur|vve/.test(c)) return 'house';
  if (/water|evides/.test(c)) return 'water';
  if (/energie|eneco|gas|stroom|warmtepomp/.test(c)) return 'energy';
  if (/verzeker/.test(c)) return 'shield';
  if (/belasting|gemeente|waterschap/.test(c)) return 'tax';
  if (/internet|wifi/.test(c)) return 'internet';
  if (/telefoon|mobiel/.test(c)) return 'phone';
  if (/pensioen/.test(c)) return 'pension';
  if (/schuld|duo|lening|correctie/.test(c)) return 'debt';
  if (/beleg|invest|aandeel/.test(c)) return 'trend';
  if (/spaar|buffer/.test(c)) return 'piggy';
  if (/inkom|salaris|teruggave|toeslag/.test(c)) return 'incomecard';
  if (/huisdier|hond|kat/.test(c)) return 'heart';
  return 'more';
}
function goalIconName(goal){
  const name = String(goal?.naam || '').toLowerCase();
  if (/vakantie|reis|travel|vliegtuig|japan/.test(name)) return 'plane';
  if (/buffer|nood|reserve|veilig/.test(name)) return 'shield';
  if (/beleg|invest|aandeel/.test(name)) return 'trend';
  if (/koffie|coffee/.test(name)) return 'coffee';
  if (/huis|inrichting|wonen|keuken|tuin/.test(name)) return 'home';
  if (/hond|dieren|huisdier/.test(name)) return 'heart';
  if (/auto|vervoer/.test(name)) return 'car';
  return 'target';
}

let dashboardPreview=null, openingFinancialBook=null;
const previewHeadHash=()=>dashboardPreview?.accountChangeHash??dashboardPreview?.basis.sha256;

function ownerLabel(owner){
  const projected=dashboardPreview?.result.ownerLabels?.[owner];
  if(projected)return projected;
  if(owner!=='gezamenlijk' && currentBook()){
    if(currentBook()==='personal' && owner===update6AccountContext().role)return activeAuthSession.assignment.displayName;
    const member=currentBook()==='personal'?update6AccountContext().otherProfile:globalThis.FinizeAuth.householdMembers.find(member=>member.role===owner);
    return member?.displayName || 'Partner';
  }
  return owner === 'gezamenlijk' ? 'Gezamenlijk' : (state.personen?.[owner]?.naam || (owner === 'dion' ? 'Dion' : 'Dara')); }
function fixedPaymentProgress(owner,month=getSelectedMonth()){
  const categories=new Map(),actuals=new Map();
  // Same approved fixed-realization effects as fixedOccurrenceActuals, grouped
  // once for this view. Never infer a payment from its date or matching amount.
  for(const p of selectTransactionProjections(state,{month,dimension:'fixed'}))actuals.set(p.fixedOccurrenceId,round2((actuals.get(p.fixedOccurrenceId)||0)+p.effects.fixedRealization));
  for(const occurrence of u3FixedOccurrences(month).filter(row=>row.financialFor===owner)){
    const actual={actual:actuals.get(occurrence.id)||0,planned:Number(occurrence.amount)||0},category=normalizeCategoryName(occurrence.categorie);
    const row=categories.get(category)||{paid:0,planned:0};
    row.paid=round2(row.paid+actual.actual);row.planned=round2(row.planned+actual.planned);categories.set(category,row);
  }
  return {categories};
}
function fixedPaymentAmounts(row){return `${eur(row.paid)} / ${eur(row.planned)}`;}
function fixedPaymentTrack(row,label){
  const percent=row.planned>0?Math.round(row.paid/row.planned*100):null,fill=percent===null?0:Math.max(0,Math.min(100,percent));
  return `<div class="progress-track fixed-payment-track" role="progressbar" aria-label="${attrSafe(label)} betaald" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${fill}" aria-valuetext="${attrSafe(fixedPaymentAmounts(row))} betaald van gepland${percent===null?'':', '+percent+'%'}"><div class="progress-fill" style="width:${fill}%"></div><span class="fixed-payment-percent">${percent===null?'—':percent+'%'}</span></div>`;
}
function fixedPaymentTotal(owner){
  const progress=fixedPaymentProgress(owner),row={paid:0,planned:0};
  for(const category of progress.categories.values()){row.paid=round2(row.paid+category.paid);row.planned=round2(row.planned+category.planned);}
  return row;
}
function fixedPaymentKpi(owner,row=fixedPaymentTotal(owner)){
  return `<div class="fixed-payment-kpi" data-fixed-payment-total="${attrSafe(owner)}"><span class="fixed-payment-amounts"><span>${eur(row.paid)}</span><span>/ ${eur(row.planned)}</span></span><span class="fixed-payment-label">Betaald / gepland</span>${fixedPaymentTrack(row,'Vaste lasten totaal')}</div>`;
}
function renderJointFixedCostsCardHead(owner='gezamenlijk', options={}){
  const name = ownerLabel(owner);
  const editAction = `data-u3-open="planning" data-u3-planning-owner="${owner}" aria-label="Vaste lasten van ${textSafe(name)} wijzigen"`;
  return `<div class="card-head joint-fixed-card-head">
    <div class="card-head-title">${iconBadge(dashboardSectionIconName('Vaste lasten verdeling'), 'green', 'card-head-icon')}<h2>${owner === 'gezamenlijk' ? 'Vaste lasten verdeling' : `${name} vaste lasten`}</h2><button type="button" class="joint-fixed-edit-btn" ${editAction}>${iconSvg('receipt')}</button></div>
  </div>`;
}
function jointVariableCategoryOptions(selectedCategory='',owner='gezamenlijk',month=getSelectedMonth(),candidate=state){
  return expenseCategoriesForMonth(candidate,month,owner,{existingCategory:selectedCategory});
}
function currentBankTransactions(options={}){
  const imports=[...(window.FinizeUpdate4?.importStore?.bankReadCache?.values?.()||[])];
  return selectBankTransactions(state,{...options,imports});
}
const transactionPageSize=50;
function accountTransactionPages(account,month=getSelectedMonth(),imports){
  const sources=imports??[...(window.FinizeUpdate4?.importStore?.bankReadCache?.values?.()||[])];
  if(confirmedView?.verified!==DataAdapter.verifiedBase||confirmedView?.state!==state)
    return administrativeBankTransactionPages(state,{account,month,imports:sources});
  const selections=confirmedView.administrativeSelections??=new Map();
  const cached=selections.get(month);
  if(cached?.sources.length===sources.length&&cached.sources.every((batch,index)=>batch===sources[index]))
    return cached.read(account);
  const read=administrativeBankTransactionIndex(state,{month,imports:sources});
  if(selections.size>=6)selections.delete(selections.keys().next().value);
  selections.set(month,{sources,read});
  return read(account);
}
function transactionDisplayAmount(tx,source=state){
  if(tx.bankAmount!==undefined)return tx.bankAmount;
  const p=projectTransaction(tx,{state:source,materialized:!!tx.importBatchId});
  const credit=p.transactionType==='inkomen'||INCOME_TRANSACTION_TYPES.includes(p.transactionType)||['van-spaarrekening','terugbetaling','refund'].includes(p.transactionType)||tx.kind==='inkomen';
  return (credit?1:-1)*p.amount;
}
function renderJointTransactionsCardHead(){
  return `<div class="card-head joint-transactions-card-head">
    <div class="card-head-title"><h2>Gezamenlijke transacties <span>— ${monthLabel(getSelectedMonth())}</span></h2><button type="button" class="joint-transaction-add-btn" data-open-joint-transaction aria-label="Gezamenlijke uitgave toevoegen">${iconSvg('receipt')}</button></div>
    <button type="button" class="ghost small" data-all-transactions="gezamenlijk">Alle transacties bekijken</button>
  </div>`;
}
function compactTransactionLabel(tx,imports=window.FinizeUpdate4?.importStore?.bankReadCache) {
    const bank = tx.bankOriginal || {};
    const clean = value => String(value || '').replace(/\s+/g, ' ').trim();
    const stop = /\s+(?:IBAN|BIC|Kenmerk|Machtigingskenmerk|Incassant(?:\s*ID)?|Rekeningnummer|Pasvolgnr|Pasnr|Kaartnr|Terminal|Transactie(?:nummer)?|Valutadatum|Boekdatum|Datum|Tijd)\s*:/i;
    const trimBankDetails = value => clean(value).replace(/^BEA,?\s*(?:Betaalpas\s*)?/i, '').split(stop)[0].replace(/[, ]+PAS\d+\b.*$/i, '').replace(/\s+(?:IBAN\s+)?[A-Z]{2}\d{2}[A-Z0-9]{10,30}\b.*$/i, '').trim();
    const raw = clean(bank.rawDescription || bank.description || tx.description);
    const field = label => {
      const match = raw.match(new RegExp('(?:^|\\s)' + label + ':\\s*(.*?)(?=\\s+(?:Naam|Omschrijving|Mededelingen|IBAN|BIC|Kenmerk|Machtigingskenmerk|Incassant(?:\\s*ID)?|Rekeningnummer|Pasvolgnr|Pasnr|Kaartnr|Terminal|Transactie(?:nummer)?|Valutadatum|Boekdatum|Datum|Tijd|Plaats):|$)', 'i'));
      return match ? trimBankDetails(match[1]) : '';
    };
    const imported=tx.providerInput||tx.bankInput?null:imports?.get(tx.importBatchId)?.rows?.find(row=>row.id===tx.importTransactionId);
    const payload = (tx.providerInput || tx.bankInput || imported?.providerInput || {}).provenance?.payload || {};
    const party = tx.bankAmount > 0 || bank.amount > 0 ? payload.debtor : payload.creditor;
    const name = field('Naam') || clean(bank.counterpartyName || tx.counterpartyName || party?.name);
    const displayDescription = tx.approvedProcessing?.description || tx.processing?.description || tx.description;
    const description = trimBankDetails(displayDescription || bank.description || raw);
    const edited = clean(displayDescription) && clean(displayDescription) !== clean(bank.description || bank.rawDescription);
    const detail = edited ? description : field('Omschrijving') || field('Mededelingen') || (name ? description.replace(/^SEPA\s+[^:]+:\s*/i, '') : description);
    const values = name ? [name, detail] : [description];
    if (tx.note) values.push(trimBankDetails(tx.note));
    const seen = new Set();
    const parts = values.filter(value => {
      if (!value || /^(?:SEPA\b|Naam\s*:)/i.test(value)) return false;
      const key = value.toLocaleLowerCase('nl');
      if (seen.has(key)) return false;
      seen.add(key);return true;
    });
    return parts.join(' – ') || 'Banktransactie';
  }

function transactionRowView(tx,imports,source=state){
  return {id:tx.id,date:tx.date,category:tx.category,label:compactTransactionLabel(tx,imports),
    amount:transactionDisplayAmount(tx,source),source:getTransactionSource(tx),
    pending:needsBankReview(tx)};
}
function renderOverviewTransactionRow(tx,owner){
  const {label,amount}=tx,separator=label.indexOf(' – ');
  const title=separator<0?label:label.slice(0,separator),detail=separator<0?'':label.slice(separator+3);
  const attr=owner==='gezamenlijk'?'data-edit-joint-transaction':'data-edit-personal-transaction';
  return `<div class="joint-transaction-row ux-action-card transaction-overview-row" ${attr}="${attrSafe(tx.id)}" data-owner="${attrSafe(owner)}"><button type="button" class="ux-card-primary" aria-label="${attrSafe(formatDayMonth(tx.date)+' · '+label)} ${eur(amount)} · Transactie bewerken"></button><span class="joint-transaction-meta"><span class="joint-transaction-date" title="${formatDateNL(tx.date)}">${formatDayMonth(tx.date)}</span></span><span class="transaction-overview-icon" aria-hidden="true">${iconSvg(categoryIconName(tx.category||''))}</span><span class="joint-transaction-description"><strong class="transaction-overview-name">${textSafe(title)}</strong>${detail?`<small class="transaction-overview-detail">${textSafe(detail)}</small>`:''}</span><strong class="joint-transaction-amount ${amount>0?'transaction-overview-credit':''}">${eur(amount)}</strong></div>`;
}

function renderJointTransactionsCard({transactions,expenses}) {
    const rowsHtml = transactions.slice(0,transactionPageSize).map(tx=>renderOverviewTransactionRow(tx,'gezamenlijk')).join('');
    return `<div class="card joint-two-column-card joint-transactions-card">${renderJointTransactionsCardHead()}<div class="joint-transactions-list">${rowsHtml || renderEmptyState(iconSvg('receipt'),'Nog geen uitgaven deze maand.','')}</div><div class="joint-transactions-total"><span>Totaal uitgaven</span><strong>${eur(expenses)}</strong></div></div>`;
  }

function legacyIconName(icon){
  const map={'▤':'receipt','◈':'wallet','↗':'trend','◔':'budgetmeter','▥':'dashboard','◎':'target','€':'euro','⌘':'list','☁':'cloud','✈':'plane','⌂':'house'};
  return map[String(icon||'').trim()] || (String(icon||'').includes('<svg') ? '' : String(icon||'').trim());
}
function renderIconContent(icon){
  if(String(icon||'').includes('<svg')) return icon;
  const name=legacyIconName(icon);
  return iconSvg(name||'wallet');
}
function renderIconKpi(icon, color, label, value, sub, opts={}){
  const valClass = opts.valueClass ? ` ${opts.valueClass}` : '';
  const action = opts.openFixedOwner
    ? `button type="button" data-u3-open="planning" data-u3-planning-owner="${opts.openFixedOwner}" aria-label="Vaste lasten van ${textSafe(ownerLabel(opts.openFixedOwner))} wijzigen"`
    : (opts.editSavingOwner
      ? `button type="button" data-personal-saving-edit="${opts.editSavingOwner}" aria-label="Spaargeld van ${textSafe(ownerLabel(opts.editSavingOwner))} voor deze maand aanpassen"`
      : (opts.editSaving ? 'button type="button" data-saving-edit aria-label="Spaargeld van deze maand aanpassen"' : 'div'));
  const tag = action.startsWith('button') ? 'button' : 'div';
  const attrs = tag === 'button' ? action.slice('button'.length) : '';
  const kpiId = opts.kpiId ? ` data-personal-kpi="${opts.kpiId}"` : '';
  return `<${tag}${attrs}${kpiId} class="card metric-card icon-kpi ${opts.span || 'span-3'}${tag === 'button' ? ' overview-kpi-action' : ''}">
    <div class="icon-kpi-top"><span class="icon-circle ${color}">${renderIconContent(icon)}</span><div class="metric-label">${label}</div></div>
    <div class="metric-value${valClass}">${value}</div>
    ${sub ? `<div class="metric-sub">${sub}</div>` : ''}
  </${tag}>`;
}
function renderStatusCard(icon, color, title, desc, extra=''){
  return `<div class="card status-card span-4">
    <span class="icon-circle ${color}">${renderIconContent(icon)}</span>
    <div><h3>${title}</h3><p>${desc}</p>${extra}</div>
  </div>`;
}
function renderEmptyState(icon, title, text, action=''){
  return `<div class="empty-state"><span class="icon-circle">${renderIconContent(icon)}</span><h4>${title}</h4>${text?'<p>'+text+'</p>':''}${action}</div>`;
}
function renderPageHeading(title, subtitle){
  return `<div class="page-heading"><h2>${textSafe(title)}</h2>${subtitle ? `<p>${textSafe(subtitle)}</p>` : ''}</div>`;
}
function goalStatusBadge(progress){
  if (progress >= 1) return '<span class="status-badge">Op schema</span>';
  if (progress >= .75) return '<span class="status-badge amber">Bijna klaar</span>';
  return '<span class="status-badge muted">Nog te gaan</span>';
}
function renderDesktopGoalsPreview(doelen, pot, owner='gezamenlijk',extraSaving=0){
  const name = ownerLabel(owner);
  const editAttribute = owner === 'gezamenlijk' ? 'data-saving-edit' : `data-personal-saving-edit="${owner}"`;
  const editLabel = owner === 'gezamenlijk' ? 'Spaargeld van deze maand aanpassen' : `Spaargeld van ${name} voor deze maand aanpassen`;
  return `<div class="card span-12 u5-joint-goals-preview">
    <div class="card-head">
      <h2>${owner === 'gezamenlijk' ? 'Spaardoelen preview' : `${name} spaardoelen`}</h2>
      <div class="goals-preview-actions">
        <button type="button" class="ghost small savings-month-button" ${editAttribute} aria-label="${textSafe(editLabel)}">Spaargeld deze maand <strong>${eur(pot)}</strong></button>
        <button type="button" class="ghost small" data-tab-shortcut="spaardoelen">Bekijk alle doelen →</button>
      </div>
    </div>
    ${renderGoalOverviewTable(doelen, pot, owner,extraSaving)}
  </div>`;
}
function goalMonthlyInlegText(item){
  const total=Number(item.werkelijkeInleg)||0;
  return `<span class="goal-inleg-breakdown"><b style="grid-column:1/-1"><span class="goal-inleg-label">Inleg deze maand</span><span class="goal-inleg-value">${eur(total)}</span></b></span>`;
}
function goalMonthlyInlegBreakdown(item){
  const fixed=Number(item.vasteInlegWerkelijk??item.doel.vasteInleg)||0;
  const extra=Number(item.berekendeExtraInleg)||0;
  return `<span class="goal-inleg-breakdown"><b><span class="goal-inleg-label">Vast</span><span class="goal-inleg-value">${eur(fixed)}</span></b><b><span class="goal-inleg-label">Naar rato</span><span class="goal-inleg-value">${eur(extra)}</span></b></span>`;
}
function goalImageIcon(goal){
  const source = safeImageUrl(goalImageSource(goal));
  return `<span class="joint-savings-goal-icon${source?' has-image':''}"${source ? ` style="background-image:url('${source}')"` : ''}>${source ? '' : goalIcon(goal)}</span>`;
}
function renderManageSection(title, body, open=false, attributes=''){
  return `<details class="manage-section" ${String(attributes||'').trim()} ${open?'open':''}>
    <summary><span class="manage-title">${title}</span><span class="expand-chevron" aria-hidden="true"></span></summary>
    <div class="manage-body">${body}</div>
  </details>`;
}
function bindDashboardAccordionKeyboard(root){
  if(!root||root.dataset.dashboardAccordionKeyboardBound==='true')return;
  root.dataset.dashboardAccordionKeyboardBound='true';
  root.addEventListener('keydown',event=>{
    const summary=event.target.closest?.('[data-dashboard-accordion] > summary');
    if(!summary||!root.contains(summary)||!['Enter',' ','Spacebar'].includes(event.key))return;
    event.preventDefault();
    summary.parentElement.open=!summary.parentElement.open;
  });
}

function bankAmount(value){
  let text = String(value || '').trim().replace(/\s/g,'').replace(/€|EUR/gi,'');
  if (!text) return NaN;
  if (text.includes(',') && text.includes('.')) text = text.lastIndexOf(',') > text.lastIndexOf('.') ? text.replace(/\./g,'').replace(',','.') : text.replace(/,/g,'');
  else text = text.replace(',','.');
  return Number(text);
}
function dataUrlByteSize(dataUrl){
  const comma = String(dataUrl || '').indexOf(',');
  if (comma < 0) return 0;
  return Math.ceil(String(dataUrl).slice(comma + 1).length * 3 / 4);
}
async function compressGoalImage(file){
  if (!file) return '';
  if (!String(file.type || '').startsWith('image/')) throw new Error('Kies een geldig afbeeldingsbestand.');
  if (file.size > 12000000) throw new Error('Kies een afbeelding kleiner dan 12 MB.');

  let bitmap;
  let sourceUrl = '';
  if ('createImageBitmap' in window){
    try{ bitmap = await createImageBitmap(file, {imageOrientation:'from-image'}); }
    catch{ throw new Error('De afbeelding kon niet worden gelezen. Kies een ander bestand.'); }
  }else{
    sourceUrl = URL.createObjectURL(file);
    bitmap = await new Promise((resolve,reject)=>{
      const image = new Image();
      image.onload = ()=>resolve(image);
      image.onerror = ()=>reject(new Error('De afbeelding kon niet worden gelezen.'));
      image.src = sourceUrl;
    });
  }
  try{
    const sourceWidth = bitmap.width || bitmap.naturalWidth;
    const sourceHeight = bitmap.height || bitmap.naturalHeight;
    const scale = Math.min(1, 640 / Math.max(sourceWidth, sourceHeight));
    let width = Math.max(1, Math.round(sourceWidth * scale));
    let height = Math.max(1, Math.round(sourceHeight * scale));
    let result = '';
    for (let pass = 0; pass < 3; pass++){
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const context = canvas.getContext('2d', {alpha:false});
      context.fillStyle = '#fffdfa'; context.fillRect(0,0,width,height);
      context.drawImage(bitmap,0,0,width,height);
      for (const quality of [.82,.72,.62,.52,.44]){
        result = canvas.toDataURL('image/webp', quality);
        if (!result.startsWith('data:image/webp')) result = canvas.toDataURL('image/jpeg', quality);
        if (dataUrlByteSize(result) <= 85000) return result;
      }
      width = Math.max(240, Math.round(width * .78));
      height = Math.max(240, Math.round(height * .78));
    }
    if (dataUrlByteSize(result) > 140000) throw new Error('De afbeelding kon niet klein genoeg worden gemaakt.');
    return result;
  } finally {
    if (typeof bitmap?.close === 'function') bitmap.close();
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
  }
}
function bankOwnerCategories(owner,month=getSelectedMonth()){
  return [...expenseCategoriesForMonth(state,month,owner),'Vaste lasten'];
}
/* ---------- rekenmotor ---------- */
function monthsRemaining(targetDateStr, today){
  if (!targetDateStr) return null;
  const t = new Date(targetDateStr);
  if (isNaN(t)) return null;
  const months = (t.getFullYear()-today.getFullYear())*12 + (t.getMonth()-today.getMonth());
  return Math.max(0, months+1);
}
function monthlyRateFromGoal(doel){
  const rate = Number(doel.rendement)||0;
  if (!rate) return 0;
  return doel.rendementPeriode === 'maandelijks' ? rate : Math.pow(1 + rate, 1/12) - 1;
}
function futureValue(current, monthlyFixed, monthlyRate, months){
  current = current || 0; monthlyFixed = monthlyFixed || 0;
  if (!monthlyRate) return current + monthlyFixed*months;
  const i = monthlyRate;
  const growth = Math.pow(1+i, months);
  return current*growth + monthlyFixed*((growth-1)/i);
}
function calcDoel(doel, today){
  const doelbedrag = Number(doel.doelbedrag)||0;
  const algespaard = Number(doel.algespaard)||0;
  const vasteInleg = Number(doel.vasteInleg)||0;
  const rendement = monthlyRateFromGoal(doel);
  const nogTeGaan = Math.max(0, doelbedrag - algespaard);
  const voortgang = doelbedrag>0 ? algespaard/doelbedrag : 0;
  let benodigdPerMaand = null, benodigdeExtraInleg = null, verwachteWaarde = null;
  const months = monthsRemaining(doel.doeldatum, today);
  if (months !== null && doelbedrag > 0){
    const fv = futureValue(algespaard, vasteInleg, rendement, months);
    verwachteWaarde = round2(fv);
    const tekort = doelbedrag - fv;
    if (!rendement){ benodigdeExtraInleg = round2(Math.max(0, tekort/months)); }
    else{
      const i = rendement;
      const annuiteit = (Math.pow(1+i,months)-1)/i;
      benodigdeExtraInleg = round2(Math.max(0, tekort/annuiteit));
    }
    benodigdPerMaand = round2(vasteInleg + benodigdeExtraInleg);
  }
  return { nogTeGaan, voortgang, benodigdPerMaand, benodigdeExtraInleg, verwachteWaarde, months };
}
function calcGroep(doelen, spaarpotDezeMaand, today){
  const berekend = doelen.map(d => ({ doel:d, ...calcDoel(d, today) }));
  const potCents = Math.max(0, Math.round((Number(spaarpotDezeMaand)||0)*100));
  // Ook vaste inleg stopt bij het resterende doelbedrag. Het vrijgevallen deel kan daarna naar andere doelen.
  const vasteCents = berekend.map(b=>Math.min(
    Math.max(0,Math.round((Number(b.doel.vasteInleg)||0)*100)),
    Math.max(0,Math.round((Number(b.nogTeGaan)||0)*100))
  ));
  const totaalVasteCents = vasteCents.reduce((sum,value)=>sum+value,0);
  const totaalVasteInleg = round2(totaalVasteCents/100);
  // Het extra overschot/tekort wordt alleen naar rato verdeeld over doelen die NIET op 'alleen vast bedrag' staan.
  const verdeelbaar = berekend.filter(b => !b.doel.vastBedrag);
  const totaalBenodigd = round2(verdeelbaar.reduce((s,b)=> s + (b.benodigdPerMaand||0), 0));
  const totaalExtraBenodigd = round2(verdeelbaar.reduce((s,b)=> s + (b.benodigdeExtraInleg||0), 0));
  const extraPotCents = Math.max(0,potCents-totaalVasteCents);
  let resterendePotCents = extraPotCents;
  const extraCents = berekend.map(()=>0);
  const capacities = berekend.map((b,index)=>Math.max(0,Math.round((Number(b.nogTeGaan)||0)*100)-vasteCents[index]));
  let active = berekend.map((b,index)=>({index,weight:Math.max(0,Number(b.benodigdeExtraInleg)||0)})).filter(item=>!berekend[item.index].doel.vastBedrag && item.weight>0 && capacities[item.index]>0);

  // Verdeel herhaaldelijk. Bereikt een doel zijn maximum, dan gaat het restant opnieuw naar rato naar de overige doelen.
  while (resterendePotCents>0 && active.length){
    const totalWeight=active.reduce((sum,item)=>sum+item.weight,0);
    if (!(totalWeight>0)) break;
    const capped=active.filter(item=>(resterendePotCents*(item.weight/totalWeight))>=capacities[item.index]);
    if (capped.length){
      const cappedIndexes=new Set(capped.map(item=>item.index));
      capped.forEach(item=>{const amount=capacities[item.index];extraCents[item.index]=amount;resterendePotCents-=amount;});
      active=active.filter(item=>!cappedIndexes.has(item.index));
      continue;
    }
    const shares=active.map(item=>{const raw=resterendePotCents*(item.weight/totalWeight);return {...item,cents:Math.floor(raw),fraction:raw-Math.floor(raw)};});
    let assigned=shares.reduce((sum,item)=>sum+item.cents,0);
    shares.sort((a,b)=>b.fraction-a.fraction||a.index-b.index);
    for(let cent=0;cent<resterendePotCents-assigned;cent++) shares[cent%shares.length].cents+=1;
    shares.forEach(item=>{extraCents[item.index]=Math.min(item.cents,capacities[item.index]);});
    resterendePotCents=0;
  }

  const extraPot = round2(extraPotCents/100);
  const onverdeeld = round2(resterendePotCents/100);
  return berekend.map((b,index)=>{
    const vasteInleg=round2(vasteCents[index]/100);
    const berekendeExtraInleg=round2(extraCents[index]/100);
    return { ...b, berekendeExtraInleg, werkelijkeInleg:round2(vasteInleg+berekendeExtraInleg), vasteInlegWerkelijk:vasteInleg, totaalVasteInleg, totaalBenodigd, totaalExtraBenodigd, spaarpotDezeMaand:round2(potCents/100), extraPot, onverdeeld };
  });
}
function calcScenario(state,selectedMonth=getSelectedMonth()){
  const dionIncomeParts=getDistributionIncomeParts('dion',selectedMonth);
  const daraIncomeParts=getDistributionIncomeParts('dara',selectedMonth);
  const forecast=monthlyFinancialForecast(selectedMonth);
  const basisInkomenDion=forecast.owners.dion.salary;
  const basisInkomenDara=forecast.owners.dara.salary;
  const vasteTeruggavenDion=dionIncomeParts.refund;
  const vasteTeruggavenDara=daraIncomeParts.refund;
  const salarisDion = forecast.owners.dion.income;
  const salarisDara = forecast.owners.dara.income;
  const totaalSalaris = salarisDion + salarisDara;
  const inkomenRatioDion = totaalSalaris>0 ? salarisDion/totaalSalaris : 0;
  const inkomenRatioDara = totaalSalaris>0 ? salarisDara/totaalSalaris : 0;
  const s = getMonthlyScenarioData(selectedMonth);
  const vasteLastenTotaal = forecast.owners.gezamenlijk.fixedBurden;
  const variabelBudgetTotaal = sumBedrag(s.gezamenlijk.variabel);
  const variabelTotaal = sumTransactions('gezamenlijk',null,selectedMonth);
  // Zakgeld reserves the full historical month plan; realizations remain forecast components.
  const variabelVoorVerdelingTotaal = forecast.allowanceBasis.owners.gezamenlijk.budgetReserve;
  const spaarpotDezeMaand=forecast.allowanceBasis.owners.gezamenlijk.savingsReserve;

  const effDion=forecast.ratioDion,effDara=forecast.ratioDara,hypotheekBedrag=0;
  const zakgeldDion=forecast.owners.dion.allowance,zakgeldDara=forecast.owners.dara.allowance;
  function persoonlijk(p, zakgeld){
    const persoonlijkeVasteLasten = forecast.owners[p].fixedBurden;
    const persoonlijkVariabelBudget = sumBedrag(s[p].variabel);
    const persoonlijkInkomen=zakgeld+(state.meta.book==='personal'&&!usesLegacyPersonalPlanning(state,selectedMonth)?forecast.owners[p].income:0);
    const resterendVoorVariabel = round2(persoonlijkInkomen - persoonlijkeVasteLasten);
    const variabeleUitgaven = sumTransactions(p,null,selectedMonth);
    // v49: de spaarpot is een planningsbedrag en gebruikt daarom het
    // ingestelde variabele budget, niet de werkelijke transacties.
    const automatischBeschikbaarVoorSparen = forecast.allowanceBasis.owners[p].automaticallyAvailableForSavings;
    const monthOverrides=state.monthlySavingOverrides?.[selectedMonth];
    const handmatigSparen=isPlainObject(monthOverrides)&&Object.prototype.hasOwnProperty.call(monthOverrides,p);
    const beschikbaarVoorSparen=handmatigSparen?round2(Number(monthOverrides[p])||0):automatischBeschikbaarVoorSparen;
    return {
      persoonlijkeVasteLasten,persoonlijkVariabelBudget,resterendVoorVariabel,variabeleUitgaven,available:forecast.owners[p].available,
      automatischBeschikbaarVoorSparen,beschikbaarVoorSparen,
      savingsSource:handmatigSparen?'handmatig':'automatisch'
    };
  }
  const dion = { zakgeld: zakgeldDion, ...persoonlijk('dion', zakgeldDion) };
  const dara = { zakgeld: zakgeldDara, ...persoonlijk('dara', zakgeldDara) };
  return {
    forecast,basisInkomenDion, basisInkomenDara, vasteTeruggavenDion, vasteTeruggavenDara,
    salarisDion, salarisDara, totaalSalaris, inkomenRatioDion, inkomenRatioDara,
    vasteLastenTotaal: round2(vasteLastenTotaal + hypotheekBedrag),
    gezamenlijkeLastenTotaal: round2(forecast.allowanceBasis.owners.gezamenlijk.fixedReserve + variabelVoorVerdelingTotaal),
    overigeVasteLastenTotaal: vasteLastenTotaal, hypotheekBedrag,
    variabelTotaal, variabelBudgetTotaal, variabelVoorVerdelingTotaal, spaarpotDezeMaand, effDion, effDara, dion, dara
  };
}

/* ---------- default data (zelfde uitgangspunt als het Excel-bestand) ---------- */
function newBookState(assignment){
  const members=globalThis.FinizeAuth?.householdMembers || [];
  const personal=assignment.book!=='household';
  const section=()=>({vasteLasten:[],variabel:[]});
  const scenario=()=>({verdeling:personal?{minimumDion:0}:{history:[{effectiveFrom:'0000-01',method:'standard',calculationVersion:2}]},spaarpotDezeMaand:0,gezamenlijk:{...section(),hypotheek:[]},dion:section(),dara:section()});
  const person=role=>({naam:(personal && role==='dion' ? assignment.displayName : members.find(m=>m.role===role)?.displayName) || 'Partner', salaris:0, vasteTeruggaven:[]});
  return {meta:{book:personal?'personal':'household',bookOwner:personal?activeAuthSession.user.uid:assignment.householdId,scenario:'voor',selectedMonth:monthKey(),schemaVersion:1},
    personen:{dion:person('dion'),dara:person('dara')},voor:scenario(),na:scenario(),spaardoelen:{gezamenlijk:[],dion:[],dara:[]}};
}
function defaultState(){
  if (activeAuthSession?.assignment?.kind==='account') return newBookState(activeAuthSession.assignment);
  const blankVar = (n) => Array.from({length:n}, ()=>({id:uid(), categorie:'Variabel', post:'', bedrag:0}));

  return {
    meta: { scenario:'voor', selectedMonth: monthKey(), schemaVersion:1, revision:0, updatedAt:'', updatedBy:getDeviceId() },
    personen: {
      dion: { naam:'Dion', salaris:2450, vasteTeruggaven: [] },
      dara: { naam:'Dara', salaris:3010, vasteTeruggaven: [] },
    },
    voor: {
      verdeling: { history:[{effectiveFrom:'0000-01',method:'standard',calculationVersion:2}] },
      spaarpotDezeMaand: 0,
      gezamenlijk: {
        vasteLasten: [
          {id:uid(), categorie:'Huis', post:'Hypotheek', bedrag:2000},
          {id:uid(), categorie:'Water', post:'Evides nieuw adres', bedrag:20},
          {id:uid(), categorie:'Water', post:'Evides oud adres', bedrag:20},
          {id:uid(), categorie:'Energie', post:'Eneco nieuw adres', bedrag:32},
          {id:uid(), categorie:'Energie', post:'Eneco oud adres', bedrag:50},
          {id:uid(), categorie:'Verzekeringen', post:'Woon nieuw adres', bedrag:24.23},
          {id:uid(), categorie:'Verzekeringen', post:'Woon oud adres', bedrag:9.29},
          {id:uid(), categorie:'Belastingen', post:'Gemeente', bedrag:83.96},
          {id:uid(), categorie:'Belastingen', post:'Waterschap', bedrag:37.22},
          {id:uid(), categorie:'Entertainment', post:'Netflix', bedrag:15.99},
          {id:uid(), categorie:'Overig', post:'ING', bedrag:4.55},
          {id:uid(), categorie:'Overig', post:'Sportschool', bedrag:62.95},
        ],
        variabel: [
          {id:uid(), categorie:'Variabel', post:'Boodschappen', bedrag:500},
          {id:uid(), categorie:'Variabel', post:'Benzine', bedrag:0},
          {id:uid(), categorie:'Variabel', post:'Uitjes', bedrag:0},
          ...blankVar(4),
        ],
      },
      dion: {
        vasteLasten: [
          {id:uid(), categorie:'Verzekeringen', post:'Autoverzekering', bedrag:28.89},
          {id:uid(), categorie:'Verzekeringen', post:'Zorgverzekering', bedrag:191.45},
          {id:uid(), categorie:'Internet/telefoon', post:'Telefoon', bedrag:7.5},
          {id:uid(), categorie:'Overig', post:'ANWB', bedrag:8.58},
          {id:uid(), categorie:'Overig', post:'ING', bedrag:3.9},
          {id:uid(), categorie:'Entertainment', post:'Spotify', bedrag:6.99},
          {id:uid(), categorie:'Entertainment', post:'Prime', bedrag:4.99},
          {id:uid(), categorie:'Belastingen', post:'Wegenbelasting', bedrag:23},
          {id:uid(), categorie:'Verzekeringen', post:'Reisverzekering', bedrag:23.12},
          {id:uid(), categorie:'Inkomsten/Correcties', post:'Zorgtoeslag', bedrag:0},
          {id:uid(), categorie:'Schuld/Correcties', post:'DUO', bedrag:-324},
          {id:uid(), categorie:'Belasting', post:'Belastingdienst', bedrag:0},
        ],
        variabel: ['Eten buiten de deur','Benzine/vervoer','Uitjes','Kleding/hobby','Overig']
          .map(post=>({id:uid(), categorie:'Variabel', post, bedrag:0})),
      },
      dara: {
        vasteLasten: [
          {id:uid(), categorie:'Huis', post:'Hypotheek', bedrag:907.51},
          {id:uid(), categorie:'Huis', post:'VVE', bedrag:164.1},
          {id:uid(), categorie:'Belastingen', post:'Wegenbelasting', bedrag:23},
          {id:uid(), categorie:'Belastingen', post:'Waterschap', bedrag:37.22},
          {id:uid(), categorie:'Belastingen', post:'Gemeente', bedrag:83.96},
          {id:uid(), categorie:'Verzekeringen', post:'Zorgverzekering', bedrag:225},
          {id:uid(), categorie:'Verzekeringen', post:'Auto', bedrag:43.59},
          {id:uid(), categorie:'Verzekeringen', post:'Fiets p/j', bedrag:9.66},
          {id:uid(), categorie:'Entertainment', post:'Prime', bedrag:4.99},
          {id:uid(), categorie:'Entertainment', post:'Disney+', bedrag:10.99},
          {id:uid(), categorie:'Internet/telefoon', post:'Telefoon', bedrag:10},
          {id:uid(), categorie:'Internet/telefoon', post:'Internet', bedrag:32.5},
          {id:uid(), categorie:'Overig', post:'ING', bedrag:3.9},
          {id:uid(), categorie:'Overig', post:'ANWB p/j', bedrag:6},
          {id:uid(), categorie:'Belasting', post:'Belastingteruggave', bedrag:-226},
        ],
        variabel: ['Eten buiten de deur','Benzine/vervoer','Uitjes','Kleding/hobby','Overig']
          .map(post=>({id:uid(), categorie:'Variabel', post, bedrag:0})),
      },
    },
    na: {
      verdeling: { hypotheekDion: 0.50 },
      spaarpotDezeMaand: 500,
      gezamenlijk: {
        hypotheek: [
          {id:uid(), categorie:'Huis', post:'Hypotheek', bedrag:2000},
        ],
        vasteLasten: [
          {id:uid(), categorie:'Water', post:'Evides', bedrag:20},
          {id:uid(), categorie:'Energie', post:'Eneco', bedrag:75},
          {id:uid(), categorie:'Verzekeringen', post:'Zorg Dara', bedrag:225},
          {id:uid(), categorie:'Verzekeringen', post:'Zorg Dion', bedrag:191.45},
          {id:uid(), categorie:'Verzekeringen', post:'Woon', bedrag:24.23},
          {id:uid(), categorie:'Verzekeringen', post:'Auto Dara', bedrag:43.59},
          {id:uid(), categorie:'Verzekeringen', post:'Auto Dion', bedrag:28.89},
          {id:uid(), categorie:'Verzekeringen', post:'Reis Dion', bedrag:9.64},
          {id:uid(), categorie:'Verzekeringen', post:'Fiets Dara', bedrag:0},
          {id:uid(), categorie:'Belastingen', post:'Weg Dara', bedrag:23},
          {id:uid(), categorie:'Belastingen', post:'Weg Dion', bedrag:23},
          {id:uid(), categorie:'Belastingen', post:'Gemeente', bedrag:83.96},
          {id:uid(), categorie:'Belastingen', post:'Waterschap', bedrag:37.22},
          {id:uid(), categorie:'Internet/telefoon', post:'Internet', bedrag:32.5},
          {id:uid(), categorie:'Internet/telefoon', post:'Tel Dara', bedrag:10},
          {id:uid(), categorie:'Internet/telefoon', post:'Tel Dion', bedrag:7.5},
          {id:uid(), categorie:'Entertainment', post:'Netflix', bedrag:15.99},
          {id:uid(), categorie:'Entertainment', post:'Disney+', bedrag:10.99},
          {id:uid(), categorie:'Entertainment', post:'Spotify Dion', bedrag:6.99},
          {id:uid(), categorie:'Pensioen', post:'SPF pensioen', bedrag:312},
          {id:uid(), categorie:'Overig', post:'ANWB', bedrag:18},
          {id:uid(), categorie:'Overig', post:'ING', bedrag:4.55},
          {id:uid(), categorie:'Overig', post:'Sportschool', bedrag:62.95},
          {id:uid(), categorie:'Overig', post:'Waterpomp', bedrag:17},
        ],
        variabel: [
          {id:uid(), categorie:'Variabel', post:'Boodschappen', bedrag:500},
          {id:uid(), categorie:'Variabel', post:'Benzine', bedrag:150},
          {id:uid(), categorie:'Variabel', post:'Uitjes', bedrag:0},
          {id:uid(), categorie:'Variabel', post:'overig', bedrag:100},
          ...blankVar(4),
        ],
      },
      dion: {
        vasteLasten: [{id:uid(), categorie:'Entertainment', post:'Prime', bedrag:4.99}],
        variabel: [{id:uid(), categorie:'Variabel', post:'Eten buiten de deur', bedrag:0}],
      },
      dara: {
        vasteLasten: [{id:uid(), categorie:'Entertainment', post:'Prime', bedrag:4.99}],
        variabel: [{id:uid(), categorie:'Variabel', post:'Eten buiten de deur', bedrag:0}],
      },
    },
    spaardoelen: {
      gezamenlijk: [
        {id:uid(), naam:'vakantie', doelbedrag:5000, algespaard:100, doeldatum:'2028-12-31', vasteInleg:0, rendement:0.0125},
        {id:uid(), naam:'buffer', doelbedrag:10000, algespaard:0, doeldatum:'2030-12-31', vasteInleg:0, rendement:0.0125},
        {id:uid(), naam:'Beleggen', doelbedrag:50000, algespaard:17941, doeldatum:'2030-12-31', vasteInleg:0, rendement:0.08, vastBedrag:true},
      ],
      dion: [
        {id:uid(), naam:'koffie', doelbedrag:300, algespaard:6.77, doeldatum:'2026-12-31', vasteInleg:0, rendement:0.0125},
        {id:uid(), naam:'buffer', doelbedrag:5000, algespaard:800, doeldatum:'2028-12-31', vasteInleg:0, rendement:0.0125},
        {id:uid(), naam:'Beleggen', doelbedrag:50000, algespaard:17941, doeldatum:'2030-12-31', vasteInleg:250, rendement:0.08, vastBedrag:true},
      ],
      dara: [],
    },
    monthlyIncome: {},
    monthlyBudgets: {},
    budgetDefaultsHistory: {},
    monthlySavingOverrides: {},
    transactions: [],
    bankImportRules: [],
    recurringFixedExpenses: {voor:[],na:[]},
    recurringIncomeSources: [],
    transactionReviewQueue: [],
    recognitionRules: [],
    monthRecords: {},
    accountSettings: {},
    reserveLedger: [],
    advanceLedger: [],
    internalTransfers: [],
    monthCorrections: [],
  };
}

/* ---------- opslag: lokaal + optionele Firebase/Firestore-sync ---------- */
const DEVICE_ID_STORAGE_KEY = 'finize-device-id';
const FIREBASE_CONFIG_STORAGE_KEY = 'finize-firebase-config';
const GOAL_IMAGE_DB_NAME = 'finize-goal-images-v1';
const GOAL_IMAGE_STORE_NAME = 'images';
const GOAL_IMAGE_REF_PREFIX = 'idb:goal-image:';
let activeAuthSession = globalThis.FinizeAuth?.enabled ? null : {status:'disabled'};

function currentBook(){return normalizeAccountSession(activeAuthSession)?.book || null;}
function financialScope(){return normalizeAccountSession(activeAuthSession)?.storageId || 'legacy';}
function reloadAfterJoining(book,tab){
  const user=activeAuthSession.user;
  sessionStorage.setItem('finize-view:'+user.uid,JSON.stringify({book,tab,month:getSelectedMonth()}));
  location.reload();
}
let switchingBook=false;

function selectFinancialSession(book){
  const assignment=FinizeAuth.selectBook(book);
  activeAuthSession={...activeAuthSession,assignment};
  window.__finizeBootstrap.authSession=activeAuthSession;
  DataAdapter.verifiedBase=null;
  DataAdapter.loadedFromStorage=false;
  confirmedView=null;
  state=migrateBudgetState(defaultState());
  committedStateSnapshot=clone(state);
  delete window.state;
  window.FinizeImportSync?.setScope();
}

// De knoppen worden bij de schermopbouw vervangen. Behoud de lopende beweging.
let accountMotion;
function moveAccountIndicator(book){
  const pill=document.querySelector('.wrap.active .account-indicator');
  if(!pill)return;
  const selector=pill.parentElement;
  const from=getComputedStyle(pill).transform;
  accountMotion?.cancel();
  selector.setAttribute('aria-busy','true');
  const personal=book==='personal';
  for(const button of selector.querySelectorAll('[data-p3-context]')){
    button.setAttribute('aria-pressed',String((button.dataset.p3Context==='persoonlijk')===personal));
  }
  if(!pill.animate||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const to=getComputedStyle(pill).transform;
  if(from===to)return;
  const motion=pill.animate([{transform:from},{transform:to}],{duration:300,easing:'ease-in-out'});
  accountMotion=motion;
  motion.onfinish=motion.oncancel=()=>{
    if(accountMotion===motion)accountMotion=null;
  };
}

function showBookLoading(tab){
  p3Dashboard?.unmount();
  p3Dashboard=null;
  ledgerObserver?.disconnect();
  mobileLedger=null;
  renderedFinancialView=null;
  const root=document.querySelector('.wrap.active');
  const header=root?.querySelector(':scope > .account-header');
  const toolbar=root?.querySelector('.p3-toolbar');
  if(!header)parkMonthControlBeforeRender();
  for(const page of document.querySelectorAll('.wrap:not(.active)'))page.replaceChildren();
  if(!header&&toolbar)root.prepend(toolbar);
  for(const child of [...root.children]){
    if(child!==(header||toolbar))child.remove();
  }
  header?.querySelector('.ledger-tools')?.remove();
  const bank=header?.querySelector('.account-bank');
  if(bank){
    bank.style.minHeight=bank.offsetHeight+'px';
    showBankLoading(bank);
  }
  if(!showViewLoading(tab,true))setFinancialViewStatus('Rekening laden…');
}

async function openBook(book,tab){
  const previous=currentBook();
  if(!previous||book===previous||!activeAuthSession.assignment.householdId)return;
  if(switchingBook)return;
  if(financialRefreshBlocker()||CloudAdapter.conflict){
    setFinancialViewStatus('Rond de openstaande bewerking of het conflict af voordat je wisselt.');
    return;
  }
  const month=getSelectedMonth();
  const previousTab=document.querySelector('.wrap.active')?.id.slice(4)||activeTab;
  const entryKey='finize-view:'+activeAuthSession.user.uid;
  switchingBook=true;
  let requestedBook=book;
  const guard=new AbortController();
  let destination=null;
  let refreshPreview=null;
  let previewVersion=0;
  let displayedPage=null;
  const pageFor=target=>{
    if(destination==='transactions')return target==='personal'?update6AccountContext().role:'gezamenlijk';
    const page=destination||(target===previous?previousTab:tab);
    return page==='persoonlijk'?update6AccountContext().role:page;
  };
  // Alleen navigatie en lokaal zoeken mogen door tijdens een rekeningwissel.
  document.addEventListener('click',event=>{
    if(displayedPage&&event.target.closest('.wrap.active .ledger-search input[type=search]'))return;
    event.stopImmediatePropagation();
    event.preventDefault();
    const nav=event.target.closest('#bottomNav .bottom-nav-btn')?.dataset.tab;
    if(window.innerWidth<768&&['dashboard','transactions','spaardoelen','settings'].includes(nav)){
      destination=nav;
      profileReturn=null;
      if(nav==='settings'){
        mobileProfilePage='';
        bankAccountsSettingsOpen=false;
      }
      ++previewVersion;
      displayedPage=null;
      showBookLoading(pageFor(requestedBook));
      markMobileDestination(nav);
      refreshPreview?.();
      return;
    }
    const choice=event.target.closest('[data-p3-context]');
    if(!choice)return;
    const target=choice.dataset.p3Context==='gezamenlijk'?'household':'personal';
    if(target===requestedBook)return;
    requestedBook=target;
    ++previewVersion;
    displayedPage=null;
    if(document.querySelector('.wrap.active .p3-context[aria-busy]')){
      if(!document.querySelector('.wrap.active > .view-loading'))showBookLoading(pageFor(target));
      moveAccountIndicator(target);
    }
  },{capture:true,signal:guard.signal});
  let failure='';
  const activate=async target=>{
    refreshPreview=null;
    displayedPage=null;
    const verified=DataAdapter.verifiedBase;
    const allowanceBasis=target==='personal'&&currentBook()==='household'&&
      verified&&verified.state===committedStateSnapshot&&verified.store===DataAdapter.store()&&
      !verified.manualExpense&&!verified.state.__finizePartialHistory?verified:null;
    dashboardPreview=null;
    projectedAccountMonth=null;
    await CloudAdapter.signOut({switchBook:true});
    selectFinancialSession(target);
    const session=activeAuthSession;
    let previewHash;
    // Een nagekomen resultaat mag nooit een nieuwere tab- of rekeningkeuze vervangen.
    refreshPreview=()=>{
      const page=pageFor(target);
      if(window.innerWidth>=768||requestedBook!==target||window.state||page==='settings')return;
      const version=++previewVersion;
      const current=()=>version===previewVersion&&switchingBook&&!window.state&&
        session===activeAuthSession&&requestedBook===target&&window.innerWidth<768;
      const preview=page==='dashboard'?readWarmDashboard(session,month):
        page==='spaardoelen'?readWarmGoals(session,month):readWarmAccount(session,{tab:page,month,current});
      return preview.then(view=>{
        if(!view||!current())return;
        dashboardPreview=view;
        activeTab=page;
        renderActiveTabMeasured(false);
        displayedPage=page;
        previewHash=page==='dashboard'?view.basis.sha256:null;
        document.querySelector('.wrap.active .p3-context')?.setAttribute('aria-busy','true');
      }).catch(error=>console.warn('Maandweergave niet beschikbaar',error));
    };
    // Geef de gecontroleerde maandweergave voorrang op duizenden losse opslaglezingen.
    // Een vastgelopen preview mag het openen van de administratie niet tegenhouden.
    const preview=refreshPreview();
    if(preview){
      let timer;
      await Promise.race([preview,new Promise(resolve=>{timer=setTimeout(resolve,200);})]);
      clearTimeout(timer);
    }
    openingFinancialBook=loadFinancialBook(session,allowanceBasis);
    try{
      await openingFinancialBook;
    }finally{
      openingFinancialBook=null;
    }
    if(window.__finizeBootstrap.update4Ready)await window.FinizeImportSync?.activateBook();
    else{
      resolveDataReady();
      await window.FinizeImportSync?.ready;
    }
    // Behoud de getoonde grafiek alleen bij exact dezelfde bevestigde gegevens.
    if(displayedPage==='dashboard'&&previewHash&&previewHash===DataAdapter.verifiedBase?.sha256&&requestedBook===target){
      renderedFinancialView=['dashboard',month,financialScope(),false];
    }
  };
  try{
    ++dashboardNavigation;
    stopDeferredFinancialRefresh();
    const sync=window.FinizeImportSync;
    const cloud=CloudAdapter;
    // Alleen een geverifieerde publicatie met eigen opslagcontext mag doorlopen.
    const busy=()=>pendingFinancialWrites||openingFinancialBook||(cloud.writeInFlight&&!cloud.canDetachPublication())||
      cloud.applyingRemote||cloud.receivingSnapshots||cloud.generationRecovery||
      cloud.initializingBook||sync?.busy()||(!dashboardPreview&&!window.__finizeBootstrap.update4Ready);
    const ready=async()=>{
      const start=performance.now(),failures=localSaveFailures;
      while(requestedBook!==currentBook()){
        if(cloud.conflict||financialRefreshBlocker()){
          failure='Rond de openstaande bewerking of het conflict af voordat je wisselt.';
          return false;
        }
        if(localSaveFailures!==failures){
          failure='De laatste wijziging kon niet veilig worden bevestigd. Controleer de huidige rekening.';
          return false;
        }
        // Start een nog geplande verzending vóór het loskoppelen van de sessie.
        if(!busy()&&cloud.pendingState&&cloud.saveTimer&&cloud.isConnected()&&
          cloud.initialSyncComplete&&!cloud.recordSession&&!cloud.writeInFlight){
          clearTimeout(cloud.saveTimer);
          cloud.saveTimer=null;
          void cloud.flushQueue();
        }
        if(!busy())return true;
        if(performance.now()-start>15000){
          failure='De huidige rekening is nog bezig met opslaan of herstellen. Deze rekening blijft geopend.';
          return false;
        }
        await new Promise(resolve=>setTimeout(resolve,50));
      }
      return false;
    };
    showBookLoading(tab);
    moveAccountIndicator(requestedBook);
    if(await ready()&&!busy()&&!cloud.conflict){
      bookView={month};
      savedBookView='';
      try{
        do{
          await activate(requestedBook);
        }while(requestedBook!==currentBook()&&await ready()&&!busy()&&!cloud.conflict);
      }catch(error){
        console.warn('Rekening niet geladen, vorige administratie herstellen.',error);
        destination=null;
        showBookLoading(previousTab);
        moveAccountIndicator(previous);
        await activate(previous);
        failure='Rekening niet geladen. Je ziet nog de vorige administratie.';
      }
      activeTab=pageFor(currentBook());
      if(displayedPage!==activeTab)mobileDestination=destination||(['gezamenlijk','dion','dara'].includes(activeTab)?'transactions':null);
      sessionStorage.setItem(entryKey,JSON.stringify({book:currentBook()}));
      configureUpdate6Navigation();
    }else activeTab=previousTab;
  }catch(error){
    console.error('Rekening wisselen mislukt',error);
    // Herstel via de laatst geopende, geverifieerde administratie.
    sessionStorage.setItem(entryKey,JSON.stringify({book:previous,month,tab:previousTab}));
    location.reload();
    return;
  }finally{
    guard.abort();
    document.querySelector('.wrap.active .p3-context')?.removeAttribute('aria-busy');
    switchingBook=false;
  }
  const search=displayedPage===activeTab&&document.activeElement?.matches('.wrap.active .ledger-search input')?
    document.activeElement:null;
  const selection=search&&[search.selectionStart,search.selectionEnd];
  const scroll=displayedPage===activeTab?window.scrollY:0;
  renderActiveTab();
  if(selection){
    const input=document.querySelector('.wrap.active .ledger-search input');
    input?.focus({preventScroll:true});
    input?.setSelectionRange(...selection);
  }
  if(scroll)window.scrollTo(0,scroll);
  setFinancialViewStatus(failure);
  if(navigator.onLine&&cloudConnectionAllowed())void CloudAdapter.connect();
}

function activeStorageKeys(){ return storageKeysForSession(activeAuthSession); }

let bookView={}, savedBookView='';
function bookViewKey(){
  const keys=activeStorageKeys();
  return keys && 'finize-view:'+JSON.stringify([activeAuthSession?.user?.uid||'local',keys.state]);
}
function readBookView(storage,key){
  try{return key ? JSON.parse(storage.getItem(key)) || {} : {};}
  catch{return {};}
}
// An ordinary launch starts a new view. Resuming a live page (including
// bfcache) does not bootstrap again. Keep explicit refresh and account recovery.
function requestedBookView(session){
  const view=readBookView(localStorage,bookViewKey());
  const navigationType=window.navigation?.activation?.navigationType??performance.getEntriesByType('navigation')[0]?.type;
  if(document.wasDiscarded||navigationType!=='reload')view.tab='dashboard';
  const entry=readBookView(sessionStorage,session?.user?.uid&&'finize-view:'+session.user.uid);
  if(!document.wasDiscarded&&entry.book===currentBook()&&entry.tab){
    view.tab=entry.tab;
    if(/^\d{4}-(0[1-9]|1[0-2])$/.test(entry.month))view.month=entry.month;
  }
  return view;
}
function saveBookView(){
  const key=bookViewKey();
  if(!key)return;
  bookView={month:getSelectedMonth(),tab:activeTab};
  const value=JSON.stringify(bookView);
  if(value===savedBookView)return;
  try{localStorage.setItem(key,value);savedBookView=value;}
  catch{/* A device that blocks preferences can still use the current view. */}
}

function cloudConnectionAllowed(){
  const localRuntime = ['localhost','127.0.0.1'].includes(location.hostname);
  const explicitCloudTest = new URLSearchParams(location.search).get('cloud-test') === '1';
  if(globalThis.FinizeAuth?.enabled&&(activeAuthSession?.status!=='ready'||globalThis.FinizeAuth.assignmentPending))return false;
  return !localRuntime || explicitCloudTest;
}

const GoalImageStore = {
  dbPromise:null,
  cache:new Map(),
  storageKey(goalId){const household=activeAuthSession?.status==='ready' && financialScope();return household?JSON.stringify([household,String(goalId)]):String(goalId);},
  ref(goalId){ return GOAL_IMAGE_REF_PREFIX + goalId; },
  keyFromRef(value){
    const raw = String(value || '');
    return raw.startsWith(GOAL_IMAGE_REF_PREFIX) ? raw.slice(GOAL_IMAGE_REF_PREFIX.length) : '';
  },
  open(){
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve,reject)=>{
      if (!('indexedDB' in window)){
        reject(new Error('IndexedDB is niet beschikbaar op dit toestel.'));
        return;
      }
      const request = indexedDB.open(GOAL_IMAGE_DB_NAME, 1);
      request.onupgradeneeded = ()=>{
        const db = request.result;
        if (!db.objectStoreNames.contains(GOAL_IMAGE_STORE_NAME)) db.createObjectStore(GOAL_IMAGE_STORE_NAME);
      };
      request.onsuccess = ()=>resolve(request.result);
      request.onerror = ()=>reject(request.error || new Error('Afbeeldingenopslag openen mislukt.'));
    });
    return this.dbPromise;
  },
  async transact(mode, action){
    const db = await this.open();
    return new Promise((resolve,reject)=>{
      const tx = db.transaction(GOAL_IMAGE_STORE_NAME, mode);
      const store = tx.objectStore(GOAL_IMAGE_STORE_NAME);
      try{ action(store); }
      catch(error){ reject(error); return; }
      tx.oncomplete = ()=>resolve();
      tx.onerror = ()=>reject(tx.error || new Error('Afbeeldingenopslag mislukt.'));
      tx.onabort = ()=>reject(tx.error || new Error('Afbeeldingenopslag is afgebroken.'));
    });
  },
  async put(goalId, dataUrl){
    if (!goalId || !dataUrl) return;
    const storageKey=this.storageKey(goalId);
    await this.transact('readwrite', store=>store.put(String(dataUrl), storageKey));
    this.cache.set(storageKey, String(dataUrl));
  },
  async get(goalId,{allowLegacy=false}={}){
    const key = String(goalId || '');
    if (!key) return '';
    const storageKey=this.storageKey(key);
    if (this.cache.has(storageKey)) return this.cache.get(storageKey) || '';
    const db = await this.open();
    const read=lookup=>new Promise((resolve,reject)=>{
      const tx = db.transaction(GOAL_IMAGE_STORE_NAME, 'readonly');
      const request = tx.objectStore(GOAL_IMAGE_STORE_NAME).get(lookup);
      request.onsuccess = ()=>resolve(request.result || '');
      request.onerror = ()=>reject(request.error || new Error('Afbeelding laden mislukt.'));
    });
    let value=await read(storageKey);
    if(!value&&allowLegacy&&storageKey!==key){
      value=await read(key);
      if(value){if(this.storageKey(key)!==storageKey)throw new Error('Het huishouden wijzigde tijdens fotomigratie.');await this.put(key,value);}
    }
    if (value) this.cache.set(storageKey, value);
    return value || '';
  },
  async remove(goalId){
    const key = String(goalId || '');
    if (!key) return;
    const storageKey=this.storageKey(key);
    await this.transact('readwrite', store=>store.delete(storageKey));
    this.cache.delete(storageKey);
  },
  source(goal){
    const raw = String(goal?.afbeelding || '');
    const key = this.keyFromRef(raw);
    if (key) return this.cache.get(this.storageKey(key)) || '';
    return raw.startsWith('data:image/') ? raw : '';
  },
  async storeOrFallback(goalId, dataUrl){
    if (!dataUrl) return '';
    try{
      await this.put(goalId, dataUrl);
      return this.ref(goalId);
    }catch(error){
      console.warn('IndexedDB niet beschikbaar; spaardoelfoto blijft in lokale app-data.', error);
      return dataUrl;
    }
  },
  async initializeState(target,{legacySource=null}={}){
    const legacyReferences=new Set(['gezamenlijk','dion','dara'].flatMap(owner=>(legacySource?.spaardoelen?.[owner]||[]).map(goal=>this.keyFromRef(goal.afbeelding))));
    let changed = false;
    for (const owner of ['gezamenlijk','dion','dara']){
      for (const goal of (target?.spaardoelen?.[owner] || [])){
        const raw = String(goal.afbeelding || '');
        if (raw.startsWith('data:image/')){
          const stored = await this.storeOrFallback(goal.id, raw);
          if (stored !== raw){ goal.afbeelding = stored; changed = true; }
        }else{
          const key = this.keyFromRef(raw);
          if (key){
            try{
              const image = await this.get(key,{allowLegacy:legacyReferences.has(key)});
              if (!image){
                console.warn('Spaardoelfoto ontbreekt; oorspronkelijke verwijzing blijft behouden:', goal.id);
              }
            }catch(error){
              console.warn('Spaardoelfoto niet leesbaar; oorspronkelijke verwijzing blijft behouden:', goal.id, error);
            }
          }
        }
      }
    }
    return changed;
  },
  async expandStateForTransfer(target,{strict=false}={}){
    for (const owner of ['gezamenlijk','dion','dara']){
      for (const goal of (target?.spaardoelen?.[owner] || [])){
        const key = this.keyFromRef(goal.afbeelding);
        if (!key) continue;
        try{
          const image = await this.get(key);
          if (image) goal.afbeelding = image;
          else{
            if(strict)throw new Error('Spaardoelfoto ontbreekt; de cloudstand blijft ongewijzigd: '+goal.id);
            console.warn('Spaardoelfoto ontbreekt; overdracht gaat verder zonder foto:', goal.id);
            goal.afbeelding = '';
          }
        }catch(error){
          if(strict)throw error;
          console.warn('Spaardoelfoto kon niet worden geladen; overdracht gaat verder zonder foto:', goal.id, error);
          goal.afbeelding = '';
        }
      }
    }
    return target;
  }
};

function goalImageSource(goal){ return GoalImageStore.source(goal); }

function getDeviceId(){
  try{
    let id = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (!id){
      id = uid();
      localStorage.setItem(DEVICE_ID_STORAGE_KEY, id);
    }
    return id;
  }catch(e){
    if (!getDeviceId.fallback) getDeviceId.fallback = uid();
    return getDeviceId.fallback;
  }
}

function ensureRowIds(rows,path='legacy-rows'){
  ensureStableRowIds(rows,path);
}
function ensurePersistentIds(target){
  if(Number(target.meta?.schemaVersion)>=11){
    ['transactions','recurringFixedExpenses','recurringIncomeSources','transactionReviewQueue','recognitionRules','reserveLedger','advanceLedger','internalTransfers','monthCorrections'].forEach(key=>ensureRowIds(target[key],key));
    U3_ACCOUNTS.forEach(owner=>(target.budgetDefaultsHistory?.[owner]||[]).forEach(entry=>ensureRowIds(entry.rows,`budget-history:${owner}:${entry.id}`)));
    return;
  }
  ['voor','na'].forEach(scenario=>{
    ['gezamenlijk','dion','dara'].forEach(owner=>{
      ['vasteLasten','variabel'].forEach(key=>ensureRowIds(target?.[scenario]?.[owner]?.[key],`${scenario}.${owner}.${key}`));
      (target?.budgetDefaultsHistory?.[scenario]?.[owner]||[]).forEach((entry,index)=>{
        if(!entry.id)entry.id=stableId(`budget-history:${scenario}:${owner}`,index);
        ensureRowIds(entry.rows,`budget-history:${scenario}:${owner}:${entry.id}`);
      });
    });
    ensureRowIds(target?.[scenario]?.gezamenlijk?.hypotheek,`${scenario}.gezamenlijk.hypotheek`);
    ensureRowIds(target?.recurringFixedExpenses?.[scenario],`recurringFixedExpenses.${scenario}`);
  });
  ['dion','dara'].forEach(owner=>{
    ensureRowIds(target?.personen?.[owner]?.vasteTeruggaven,`personen.${owner}.vasteTeruggaven`);
    ensureRowIds(target?.incomeDefaultsHistory?.[owner],`incomeDefaultsHistory.${owner}`);
  });
  Object.entries(target?.monthlyBudgets||{}).forEach(([month,data])=>{
    ['voor','na'].forEach(scenario=>['gezamenlijkVariabel','dionVariabel','daraVariabel'].forEach(key=>ensureRowIds(data?.[scenario]?.[key],`monthlyBudgets.${month}.${scenario}.${key}`)));
  });
  Object.entries(target?.monthlyTeruggaven||{}).forEach(([month,data])=>['gezamenlijk','dion','dara'].forEach(owner=>ensureRowIds(data?.[owner],`monthlyTeruggaven.${month}.${owner}`)));
  ['transactions','recurringIncomeSources','transactionReviewQueue','recognitionRules','reserveLedger','advanceLedger','internalTransfers','monthCorrections'].forEach(key=>ensureRowIds(target?.[key],key));
  ['gezamenlijk','dion','dara'].forEach(owner=>{
    ensureRowIds(target?.spaardoelen?.[owner],`spaardoelen.${owner}`);
    (target?.spaardoelen?.[owner]||[]).forEach(goal=>ensureRowIds(goal.subdoelen,`spaardoelen.${owner}.${goal.id}.subdoelen`));
  });
  Object.entries(target?.monthRecords||{}).forEach(([month,record])=>ensureRowIds(record?.closureHistory,`monthRecords.${month}.closureHistory`));
}

function migrateBudgetState(candidate){
  try{
    const diagnostics=[];
    const migrated=migrateStateData(candidate,{normalizeLegacy:normalizeLegacyBudgetState,validate:validateBudgetState,diagnostics});
    migrateBudgetState.lastDiagnostics=diagnostics;
    if(diagnostics.length)console.warn('Finize datamigratie: compatibiliteitsmeldingen '+JSON.stringify(diagnostics.reduce((counts,item)=>{counts[item.code]=(counts[item.code]||0)+1;return counts;},{})));
    return migrated;
  }catch(error){
    console.error('Datamigratie mislukt; oude gegevens blijven behouden',error);
    throw error;
  }
}

const migrationBackupStore = createMigrationBackupStore();
window.FinizeMigrationBackups = {
  list: async () => migrationBackupStore.list(activeStorageKeys()?.migration),
  get: async id => migrationBackupStore.get(activeStorageKeys()?.migration,id),
  legacy: () => readLegacyMigrationBackup(localStorage,activeStorageKeys()?.migration)
};
async function ensureMigrationBackup(original,source='local',metadata={}){
  const fromVersion=detectSchemaVersion(original);
  if(fromVersion>=CURRENT_SCHEMA_VERSION)return true;
  const scope=activeStorageKeys()?.migration;
  if(!scope)return false;
  // Old localStorage envelopes remain untouched and independently restorable.
  readLegacyMigrationBackup(localStorage,scope);
  const field=source==='cloud'?'package2CloudOriginal':'package2Original';
  const envelope={ [field]:{fromVersion,state:clone(original),v10State:migrateStateData(original,{normalizeLegacy:normalizeLegacyBudgetState,targetVersion:10})} };
  if(fromVersion<10)envelope[source==='cloud'?'package1CloudOriginal':'package1Original']={fromVersion,state:clone(original)};
  const result=await migrationBackupStore.persist(scope,envelope,{
    sourceSchema:fromVersion,source,household:financialScope(),
    revision:original.meta?.revision??null,syncVersion:metadata.syncVersion??original.meta?.syncVersion??null
  });
  {
    const {payload,...metadata}=result.record;
    console.info('Finize migratieback-up bevestigd: '+JSON.stringify({...metadata,created:result.created,integrity:'readback-sha256-ok'}));
  }
  return true;
}

function isPlainObject(value){
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validateRows(rows, label, errors){
  if (!Array.isArray(rows)){
    errors.push(label + ' moet een lijst zijn.');
    return;
  }
  const ids = new Set();
  rows.forEach((row, i)=>{
    if (!isPlainObject(row)) errors.push(label + '[' + i + '] is geen geldige regel.');
    else if (!row.id) errors.push(label + '[' + i + '] mist een ID.');
    else if (ids.has(row.id)) errors.push(label + ' bevat een dubbele ID: ' + row.id + '.');
    else ids.add(row.id);
  });
}

function validateGoalRows(rows, label, errors){
  if (!Array.isArray(rows)){
    errors.push(label + ' moet een lijst zijn.');
    return;
  }
  validateRows(rows, label, errors);
  rows.forEach((goal,index)=>{
    if (!isPlainObject(goal)) return;
    if (goal.subdoelen !== undefined) validateRows(goal.subdoelen, `${label}[${index}].subdoelen`, errors);
    if (goal.eigenaar !== undefined && !['gezamenlijk','dion','dara'].includes(goal.eigenaar)){
      errors.push(`${label}[${index}].eigenaar is ongeldig.`);
    }
  });
}

function validateScopedBudgetState(candidate){
  const scope=normalizeAccountSession(activeAuthSession);
  if(scope?.book && (candidate?.meta?.book!==scope.book || candidate.meta.bookOwner!==scope.bookOwner))
    return {ok:false,errors:['Deze administratie hoort bij een ander account of huishouden.']};
  return validateBudgetState(candidate);
}

function validateBudgetState(candidate){
  if(Number(candidate?.meta?.schemaVersion)>=11){
    const result=validateTimelineState(candidate),errors=[...result.errors];
    ['meta','personen','spaardoelen','monthRecords','accountSettings'].forEach(key=>{if(!isPlainObject(candidate[key]))errors.push(`${key}: ongeldig onderdeel.`);});
    ['transactions','recurringIncomeSources','transactionReviewQueue','recognitionRules','reserveLedger','advanceLedger','internalTransfers','monthCorrections','savingsGoalLedger','importSummaries'].forEach(key=>validateRows(candidate[key],key,errors));
    U3_ACCOUNTS.forEach(owner=>validateGoalRows(candidate.spaardoelen?.[owner],`spaardoelen.${owner}`,errors));
    return {ok:!errors.length,errors};
  }
  const errors = [];
  if (!isPlainObject(candidate)){
    return { ok:false, errors:['Het bestand bevat geen budgetplanner-gegevens.'] };
  }
  ['meta','personen','voor','na','spaardoelen'].forEach(key=>{
    if (!isPlainObject(candidate[key])) errors.push('Ontbrekend of ongeldig onderdeel: ' + key + '.');
  });
  if (errors.length) return { ok:false, errors };

  if (!['voor','na'].includes(candidate.meta.scenario)){
    errors.push('Scenario moet "voor" of "na" zijn.');
  }
  if (candidate.meta.selectedMonth && !/^\d{4}-\d{2}$/.test(String(candidate.meta.selectedMonth))){
    errors.push('Geselecteerde maand moet de vorm YYYY-MM hebben.');
  }
  ['dion','dara'].forEach(person=>{
    if (!isPlainObject(candidate.personen[person])) errors.push('Persoon ontbreekt: ' + person + '.');
    else if (candidate.personen[person].vasteTeruggaven !== undefined){
      validateRows(candidate.personen[person].vasteTeruggaven, 'personen.' + person + '.vasteTeruggaven', errors);
    }
  });

  ['voor','na'].forEach(scenario=>{
    const s = candidate[scenario];
    if (!isPlainObject(s.verdeling)) errors.push(scenario + '.verdeling ontbreekt.');
    if (!isPlainObject(s.gezamenlijk)) errors.push(scenario + '.gezamenlijk ontbreekt.');
    if (!isPlainObject(s.dion)) errors.push(scenario + '.dion ontbreekt.');
    if (!isPlainObject(s.dara)) errors.push(scenario + '.dara ontbreekt.');
    if (isPlainObject(s.gezamenlijk)){
      validateRows(s.gezamenlijk.vasteLasten, scenario + '.gezamenlijk.vasteLasten', errors);
      validateRows(s.gezamenlijk.variabel, scenario + '.gezamenlijk.variabel', errors);
      if (scenario === 'na') validateRows(s.gezamenlijk.hypotheek, 'na.gezamenlijk.hypotheek', errors);
    }
    ['dion','dara'].forEach(person=>{
      if (isPlainObject(s[person])){
        validateRows(s[person].vasteLasten, scenario + '.' + person + '.vasteLasten', errors);
        validateRows(s[person].variabel, scenario + '.' + person + '.variabel', errors);
      }
    });
  });

  ['gezamenlijk','dion','dara'].forEach(group=>{
    validateGoalRows(candidate.spaardoelen[group], 'spaardoelen.' + group, errors);
  });
  if (candidate.monthlyIncome !== undefined && !isPlainObject(candidate.monthlyIncome)){
    errors.push('monthlyIncome moet een object zijn.');
  }
  if (candidate.monthlyBudgets !== undefined && !isPlainObject(candidate.monthlyBudgets)){
    errors.push('monthlyBudgets moet een object zijn.');
  }
  if (candidate.budgetDefaultsHistory !== undefined && !isPlainObject(candidate.budgetDefaultsHistory)){
    errors.push('budgetDefaultsHistory moet een object zijn.');
  }
  if (candidate.monthlySavingOverrides !== undefined && !isPlainObject(candidate.monthlySavingOverrides)){
    errors.push('monthlySavingOverrides moet een object zijn.');
  }
  if (candidate.transactions !== undefined){
    validateRows(candidate.transactions, 'transactions', errors);
  }
  if (!isPlainObject(candidate.recurringFixedExpenses)) errors.push('recurringFixedExpenses moet een object zijn.');
  else ['voor','na'].forEach(scenario=>validateRows(candidate.recurringFixedExpenses[scenario],`recurringFixedExpenses.${scenario}`,errors));
  validateRows(candidate.recurringIncomeSources,'recurringIncomeSources',errors);
  validateRows(candidate.transactionReviewQueue,'transactionReviewQueue',errors);
  validateRows(candidate.recognitionRules,'recognitionRules',errors);
  validateRows(candidate.reserveLedger,'reserveLedger',errors);
  validateRows(candidate.advanceLedger,'advanceLedger',errors);
  validateRows(candidate.internalTransfers,'internalTransfers',errors);
  validateRows(candidate.monthCorrections,'monthCorrections',errors);
  if (!isPlainObject(candidate.monthRecords)) errors.push('monthRecords moet een object zijn.');
  if (!isPlainObject(candidate.accountSettings)) errors.push('accountSettings moet een object zijn.');
  if (candidate.spaardoelGeschiedenis !== undefined){
    if (!isPlainObject(candidate.spaardoelGeschiedenis)) errors.push('spaardoelGeschiedenis moet een object zijn.');
    else Object.entries(candidate.spaardoelGeschiedenis).forEach(([key,entry])=>{
      if (!isPlainObject(entry)) errors.push(`spaardoelGeschiedenis.${key} is ongeldig.`);
      else{
        if (entry.id !== key) errors.push(`spaardoelGeschiedenis.${key} heeft een afwijkend ID.`);
        if (!/^(gezamenlijk|dion|dara):\d{4}-\d{2}$/.test(key)) errors.push(`spaardoelGeschiedenis.${key} heeft een ongeldige maand-ID.`);
        validateRows(entry.transacties, `spaardoelGeschiedenis.${key}.transacties`, errors);
      }
    });
  }

  return { ok:errors.length === 0, errors };
}

function backupLabel(){
  return new Date().toLocaleString('nl-NL');
}

function downloadJson(filename, data){
  const blob = new Blob([JSON.stringify(data, null, 2)], {type:'application/json'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}


async function localSave(target,options={}){
  return await DataAdapter.save(target,{...options,queueCloud:false,throwOnError:true});
}

function firebaseConfigTemplate(){
  return JSON.stringify(DEFAULT_FIREBASE_CONFIG, null, 2);
}

function loadFirebaseConfig(){
  try{
    const raw = localStorage.getItem(FIREBASE_CONFIG_STORAGE_KEY);
    if (!raw) return {...DEFAULT_FIREBASE_CONFIG};
    return {...DEFAULT_FIREBASE_CONFIG, ...JSON.parse(raw)};
  }catch(e){
    console.error('Firebase-config laden mislukt', e);
    return {...DEFAULT_FIREBASE_CONFIG};
  }
}

function firebaseConfigIsComplete(config){
  return !!(config && config.apiKey && config.authDomain && config.projectId && config.appId);
}

function saveFirebaseConfigFromText(text){
  const parsed = JSON.parse(text);
  const config = {...DEFAULT_FIREBASE_CONFIG, ...parsed};
  if (!firebaseConfigIsComplete(config)){
    throw new Error('Firebase-config mist apiKey, authDomain, projectId of appId.');
  }
  localStorage.setItem(FIREBASE_CONFIG_STORAGE_KEY, JSON.stringify(config));
  return config;
}

const backgroundPublications=new Map();
const CloudAdapter = {
  publication:null,
  canDetachPublication(){
    return !!this.publication && this.publication.ref===this.docRef &&
      !this.pendingState && !this.importSyncRequested && !this.remoteStateWaiting && !this.recoveringPending;
  },
  app:null, db:null, docRef:null, modules:null, unsubscribe:null, connectPromise:null,initializingBook:false,
  status:'Offline — lokaal bewaard', saveTimer:null, applyingRemote:false,
  pendingState:null, importSyncRequested:false, writeInFlight:false, retryTimer:null, retryAttempt:0,
  lastConfirmedRevision:0, lastFailureRetryable:true,
  initialSyncComplete:false, cloudVersion:null, lastCloudSignature:'',
  lastConfirmedCommitId:'', activeCommitId:'', conflict:false, remoteStateWaiting:null, confirmedState:null,
  config:loadFirebaseConfig(),
  importScope(){return financialScope();},
  statusText(){ return this.status; },
  isConfigured(){ return firebaseConfigIsComplete(this.config); },
  isConnected(){ return !!this.recordSession || !!(this.db && this.docRef); },
  async loadModules(){
    if (this.modules) return this.modules;
    const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
    const [app, firestore] = await Promise.all([
      import(`${base}/firebase-app.js`),
      import(`${base}/firebase-firestore.js`)
    ]);
    this.modules = {app, firestore};
    return this.modules;
  },
  async connect({initialBook=false}={}){
    if(switchingBook&&!initialBook)return false;
    // Bij snel terugwisselen is lokaal werken direct mogelijk. De nieuwe
    // verbinding leest de cloud pas na de eerdere publicatie van dit boek.
    const session=activeAuthSession;
    const previous=backgroundPublications.get(financialScope());
    if(previous){
      await previous.done;
      if(session!==activeAuthSession||(switchingBook&&!initialBook))return false;
    }
    if(this.recordSession)return true;
    if(state?.__finizePartialHistory){this.status='Offline — geverifieerde perioden lokaal bewaard';return false;}
    if (!cloudConnectionAllowed()){
      this.status = 'Offline — lokaal bewaard';
      renderCloudStatus();
      return false;
    }
    if (this.isConnected()) return true;
    if (this.connectPromise) return this.connectPromise;
    this.initializingBook=initialBook;
    const connection=this.connectOnce(initialBook,activeAuthSession);
    this.connectPromise=connection;
    try{
      return await connection;
    }finally{
      if(this.connectPromise===connection){
        this.connectPromise=null;
        this.initializingBook=false;
      }
    }
  },
  async connectOnce(initialBook,session){
    if (!this.isConfigured()){
      this.status = 'Offline — lokaal bewaard';
      renderCloudStatus();
      return false;
    }
    try{
      this.status = 'Opslaan…';
      renderCloudStatus();
      const {app, firestore} = await this.loadModules();
      if(session!==activeAuthSession||switchingBook&&!initialBook)return false;
      this.app = app.getApps().length ? app.getApps()[0] : app.initializeApp(this.config);
      this.db = firestore.getFirestore(this.app);
      const documentPath = cloudBudgetDocumentPath(activeAuthSession);
      if (!documentPath) throw new Error('De accountkoppeling voor cloudopslag ontbreekt.');
      this.docRef = firestore.doc(this.db,...documentPath);
      if(initialBook){
        const snap=await firestore.getDocFromServer(this.docRef);
        if(!snap.exists())throw new Error('De gemigreerde administratie ontbreekt in de cloud.');
        const data=await this.cloudStore().hydrate(snap.data());
        const remote=migrateBudgetState(data.state);
        const validation=validateScopedBudgetState(remote);
        if(!validation.ok)throw new Error('De cloudadministratie is ongeldig: '+validation.errors.join(' '));
        if(!await this.acceptRemote(data,remote,'',{initialBook}))throw new Error('De eerste cloudstand kon niet worden bevestigd.');
      }
      if(currentBook()==='personal' && activeAuthSession.assignment.householdId){
        const ref=firestore.doc(this.db,'householdBooks',activeAuthSession.assignment.householdId,'budgetState','current');
        const chunks=createChunkedCloudStore(firestore,this.db,ref);
        const personalRef=this.docRef,householdId=activeAuthSession.assignment.householdId;
        let confirmed='',pending='',sequence=0;
        if(initialBook){
          const snap=await firestore.getDocFromServer(ref);
          const joint=snap.exists()?await chunks.hydrate(snap.data()):null;
          if(joint?.state?.meta?.book!=='household'||joint.state.meta.bookOwner!==householdId)
            throw new Error('De gezamenlijke cloudadministratie kon niet worden bevestigd.');
          confirmed=cloudManifestIdentity(joint);
          jointBudgetForAllowance=joint.state;
          jointCloudAllowanceLoaded=true;
          jointAllowanceHash=joint.totalSha256||null;
          jointCloudAllowanceHash=jointAllowanceHash||'';
        }
        this.stopHousehold=firestore.onSnapshot(ref,async snap=>{
          if(this.docRef!==personalRef||snap.metadata?.hasPendingWrites||!snap.exists()&&snap.metadata?.fromCache)return;
          const documentData=snap.exists()?snap.data():null;
          const identity=cloudManifestIdentity(documentData);
          if(identity&&(identity===confirmed||identity===pending))return;
          const request=++sequence;
          pending=identity;
          try{
            const preview=dashboardPreview;
            if(identity&&preview?.result.householdBasis?.sha256===documentData.totalSha256){
              const household=allowanceHouseholdStore();
              const base=await household?.readGenerationBase({metadataOnly:true});
              if(request!==sequence||this.docRef!==personalRef)return;
              if(preview===dashboardPreview&&base?.identity===identity&&base.path===ref.path&&
                base.project===this.app?.options.projectId&&base.sha256===preview.result.householdBasis.sha256){
                confirmed=identity;
                jointCloudAllowanceHash=documentData.totalSha256;
                return;
              }
            }
            const hydrated=documentData?await chunks.hydrate(documentData):null;
            if(request!==sequence||this.docRef!==personalRef)return;
            if(hydrated&&(hydrated.state?.meta?.book!=='household'||hydrated.state.meta.bookOwner!==householdId))
              throw new Error('De ontvangen gezamenlijke administratie hoort bij een ander boek.');
            confirmed=identity;
            jointBudgetForAllowance=hydrated?.state || null;
            jointCloudAllowanceLoaded=true;
            jointAllowanceHash=hydrated?.totalSha256||null;
            jointCloudAllowanceHash=jointAllowanceHash||'';
            if(dashboardPreview)await ensureFinancialBook();
            if(request===sequence&&this.docRef===personalRef&&window.__finizeBootstrap.rendered)refreshFinancialView();
          }catch(error){console.error('Huishoudzakgeld laden mislukt',error);}
          finally{if(request===sequence)pending='';}
        });
      }
      this.attachSnapshot();
      if(!initialBook)this.status = this.pendingState ? 'Opslaan…' : 'Lokaal opgeslagen';
      renderCloudStatus();
      window.dispatchEvent(new CustomEvent('finize:cloud-connected'));
      return true;
    }catch(e){
      if(session!==activeAuthSession)return false;
      console.error('Firebase verbinden mislukt', e);
      if(initialBook)this.docRef=null;
      this.status = 'Synchronisatie mislukt';
      renderCloudStatus();
      return false;
    }
  },
  async generationBase(documentData,remote,source=this){
    return {id:'generation-base',path:source.docRef?.path||'',project:source.app?.options.projectId||'',version:cloudDocumentVersion(documentData),
      commitId:String(documentData.commitId||''),sha256:await backupDigest(JSON.stringify(remote)),state:remote,
      identity:cloudManifestIdentity(documentData),revision:Number(remote.meta?.revision)||0,signature:cloudStateSignature(remote)};
  },
  useGenerationBase(documentData,remote){
    this.cloudVersion=cloudDocumentVersion(documentData);
    this.lastCloudSignature=cloudStateSignature(remote);
    this.lastConfirmedCommitId=String(documentData.commitId||'');
    this.lastConfirmedRevision=Number(remote.meta?.revision)||0;
    this.confirmedManifest=cloudManifestIdentity(documentData);
    this.confirmedState=clone(remote);
    const first=!this.initialSyncComplete;
    this.initialSyncComplete=true;
    if(first)queueMicrotask(()=>window.dispatchEvent(new Event('finize:cloud-ready')));
  },
  async holdRecovery(documentData,remote,kind,importIds=[]){
    const local=committedStateSnapshot||this.pendingState;
    this.conflict=true;
    this.lastFailureRetryable=false;
    const status=kind==='unverified-cloud-base'
      ? 'Cloudbasis niet bevestigd — lokale stand voorlopig'
      : 'Synchronisatieconflict — lokale stand voorlopig';
    this.status=status;
    this.remoteStateWaiting={documentData,normalizedRemote:remote,recovery:true};
    renderCloudStatus();
    if(remote&&kind==='unverified-cloud-base')await window.FinizeImportSync?.beforeInitialRemote?.(remote);
    else if(importIds.length)await window.FinizeImportSync?.beforeInitialRemote?.(remote,importIds);
    const proof={syncVersion:cloudDocumentVersion(documentData),commitId:String(documentData.commitId||'')};
    await this.preserveImportStateConflict(local,remote,[{kind}],{documentData:proof,recovery:true});
    this.pendingState=this.pendingState||clone(local);
  },
  conflictBackups(){
    const key=activeStorageKeys()?.backup;
    const valid=()=>key&&key===activeStorageKeys()?.backup;
    return {
      keys:()=>stateBackupStore.listKeys(key),
      async read(id){
        const copy=await stateBackupStore.read(key,id);
        if(!valid()||!Number.isFinite(Date.parse(copy.savedAt))||copy.state.__finizePartialHistory||
          !validateScopedBudgetState(copy.state).ok)throw new Error('Deze kopie kan niet worden gecontroleerd.');
        return copy;
      }
    };
  },
  async inspectConflict(){
    if(dashboardPreview)await ensureFinancialBook();
    const ref=this.docRef,local=committedStateSnapshot;
    if(!ref||this.recordSession||!local||local.__finizePartialHistory||!navigator.onLine)
      throw new Error('Maak verbinding met de cloud en open de volledige administratie.');
    const snap=await this.modules.firestore.getDocFromServer(ref);
    if(ref!==this.docRef||!snap.exists())throw new Error('De actuele cloudstand ontbreekt.');
    const data=await this.cloudStore().hydrate(snap.data());
    const remote=migrateBudgetState(data.state);
    if(ref!==this.docRef||local!==committedStateSnapshot||!validateScopedBudgetState(remote).ok||
      !data.commitId||remote.meta?.bookOwner!==local.meta?.bookOwner||remote.meta?.book!==local.meta?.book)
      throw new Error('De administratie is gewijzigd. Open de vergelijking opnieuw.');
    return {ref,local:clone(local),remote,data,version:cloudDocumentVersion(data),commitId:data.commitId};
  },
  async commitConflictChoice(review,conflict,candidate,importMutation){
    return coordinateFinancialWrite(async()=>{
      const snapshot=committedStateSnapshot;
      const unchanged=()=>review.ref===this.docRef&&snapshot===committedStateSnapshot&&!this.writeInFlight&&
        !this.applyingRemote&&!switchingBook&&JSON.stringify(snapshot)===JSON.stringify(review.local)&&
        (!this.pendingState||JSON.stringify(this.pendingState)===JSON.stringify(snapshot));
      if(!unchanged())throw new Error('De lokale stand is gewijzigd. Vergelijk opnieuw.');
      const next=clone(candidate);
      assertNoDuplicateSources(snapshot,next);
      assertFinancialMutationSafe(snapshot,next);
      for(const previous of [snapshot,review.remote]){
        assertCheckpointHistoryPreserved(previous,next);
        assertAccountProfilesPreserved(previous,next);
      }
      next.meta=revisedFinancialMeta({...next.meta,revision:Math.max(snapshot.meta.revision,review.remote.meta.revision,next.meta.revision)});
      const validation=validateScopedBudgetState(next);
      if(!validation.ok)throw new Error(validation.errors.join(' '));
      await window.FinizeImportSync.assertRecoveryImports(next);
      if(!unchanged()||!await DataAdapter.backup(snapshot,'lokale stand vóór conflictkeuze'))
        throw new Error('De lokale herstelkopie kon niet worden bevestigd.');
      if(!unchanged()||!await DataAdapter.backup(review.remote,'cloudstand vóór conflictkeuze'))
        throw new Error('De cloudkopie kon niet worden bevestigd.');
      const generationBase=await this.generationBase(review.data,review.remote);
      const fresh=await this.modules.firestore.getDocFromServer(review.ref);
      if(!unchanged()||!fresh.exists()||fresh.data().commitId!==review.commitId||cloudDocumentVersion(fresh.data())!==review.version)
        throw new Error('De cloud of lokale stand is gewijzigd. Vergelijk opnieuw.');
      clearTimeout(this.saveTimer);
      this.writeInFlight=true;
      try{
        await DataAdapter.save(next,{throwOnError:true,generationBase,importMutation,operationId:importMutation?.batch.operationId,
          generationResolution:{id:conflict.id,createdAt:conflict.createdAt,reviewed:JSON.stringify(conflict)}});
        if(review.ref!==this.docRef)return false;
        this.useGenerationBase(review.data,review.remote);
        this.remoteStateWaiting=null;
        this.recoveringPending=true;
        DataAdapter.adoptDurableState(next);
        return true;
      }finally{if(review.ref===this.docRef)this.writeInFlight=false;}
    });
  },
  async resolveGenerationRecovery(conflict){
    const ref=this.docRef;
    if(!ref||this.writeInFlight)throw new Error('Wacht op de cloudverbinding en probeer opnieuw.');
    const snap=await this.modules.firestore.getDocFromServer(ref);
    if(this.docRef!==ref||!snap.exists())throw new Error('De cloudstand kon niet worden bevestigd.');
    const documentData=await this.cloudStore().hydrate(snap.data());
    const remote=migrateBudgetState(documentData.state);
    const proof=conflict.cloudChoice;
    if(cloudDocumentVersion(documentData)!==cloudDocumentVersion(proof.documentData)
      ||String(documentData.commitId||'')!==proof.documentData.commitId
      ||JSON.stringify(remote)!==JSON.stringify(proof.state))
      throw new Error('De cloudstand is gewijzigd. Open Finize opnieuw en beoordeel de nieuwste stand.');
    if(this.docRef!==ref||!validateScopedBudgetState(remote).ok)throw new Error('De cloudstand is ongeldig voor dit boek.');
    const snapshot=committedStateSnapshot;
    const base=conflict.localChoice.state;
    const merged=rebaseLocalChanges(base,snapshot,remote,true);
    assertNoDuplicateSources(remote,merged);
    assertFinancialMutationSafe(remote,merged);
    assertCheckpointHistoryPreserved(snapshot,merged);
    assertAccountProfilesPreserved(snapshot,merged);
    merged.meta.revision=Math.max(Number(snapshot.meta?.revision)||0,Number(remote.meta?.revision)||0)+1;
    merged.meta.updatedAt=new Date().toISOString();
    merged.meta.updatedBy=getDeviceId();
    await window.FinizeImportSync?.assertRecoveryImports?.(merged);
    const validation=validateScopedBudgetState(merged);
    if(!validation.ok)throw new Error(validation.errors.join(' '));
    if(!await DataAdapter.backup(snapshot,'lokale stand vóór conflictkeuze'))throw new Error('De lokale herstelback-up kon niet worden bevestigd.');
    const generationBase=await this.generationBase(documentData,remote);
    if(this.docRef!==ref||committedStateSnapshot!==snapshot)throw new Error('De lokale stand is gewijzigd. Beoordeel het conflict opnieuw.');
    await DataAdapter.save(merged,{throwOnError:true,generationBase,generationResolution:{id:conflict.id,createdAt:conflict.createdAt}});
    if(this.docRef!==ref)return false;
    this.useGenerationBase(documentData,remote);
    this.remoteStateWaiting=null;
    this.recoveringPending=true;
    DataAdapter.adoptDurableState(merged);
    refreshFinancialView();
    return true;
  },
  async recoverPendingGeneration(documentData,remote){
    const store=DataAdapter.store(),ref=this.docRef;
    const base=await store.readGenerationBase();
    const incoming=await this.generationBase(documentData,remote);
    const trusted=base?.path===incoming.path&&base.project===incoming.project&&base.state&&base.sha256===await backupDigest(JSON.stringify(base.state))
      &&validateScopedBudgetState(base.state).ok;
    if(this.docRef!==ref||this.conflict)return;
    if(trusted&&incoming.version<base.version)return;
    const unchanged=trusted&&incoming.version===base.version&&incoming.commitId===base.commitId&&incoming.sha256===base.sha256;
    // The server can finish publishing while the browser is closing, before the local acknowledgement.
    const matchesLocal=!unchanged&&(!trusted||incoming.version>base.version)&&await store.hasPendingCloudReceipt(incoming.sha256);
    if(this.docRef!==ref||this.conflict)return;
    if(unchanged||matchesLocal){
      await store.acknowledgeCloud('',incoming);
      if(this.docRef!==ref)return;
      this.useGenerationBase(documentData,remote);
      this.recoveringPending=true;
    }else if(trusted&&incoming.version>base.version){
      if(!await this.rebasePendingOntoRemote(documentData,remote,this.pendingState,undefined,{base:base.state,recovery:true}))return;
      this.recoveringPending=true;
    }else{
      await this.holdRecovery(documentData,remote,'unverified-cloud-base');
      return;
    }
    void this.flushQueue();
  },
  async acceptRemote(documentData, normalizedRemote, backupReason='voor Firestore-sync',{initialBook=false}={}){
    const acceptanceScope=activeStorageKeys()?.state, acceptanceRef=this.docRef;
    const acceptanceSnapshot=committedStateSnapshot;
    const retainNewLocalCommit=()=>{
      // Another accepted remote may advance the serialized base. A local commit
      // during preparation must instead keep its state, receipts and outbox.
      if(committedStateSnapshot===acceptanceSnapshot||committedStateSnapshot===this.lastRemoteAcceptanceSnapshot)return false;
      this.remoteStateWaiting={documentData:clone(documentData),normalizedRemote:clone(normalizedRemote)};
      this.status='Lokaal opgeslagen — cloudstand wordt opnieuw gecontroleerd';
      renderCloudStatus();return true;
    };
    if (this.initialSyncComplete && isStaleCloudSnapshot(
      {...documentData, state:normalizedRemote},
      this.cloudVersion,
      this.lastCloudSignature
    )){
      console.warn('Vertraagde oudere cloudsnapshot genegeerd.');
      return false;
    }
    const pendingImportConflict=!this.initialSyncComplete&&await window.FinizeImportSync?.beforeInitialRemote?.(normalizedRemote);
    const normalizedCloudData = !initialBook && documentData.state !== undefined && JSON.stringify(documentData.state) !== JSON.stringify(normalizedRemote);
    if(normalizedCloudData && !await ensureMigrationBackup(documentData.state,'cloud',{syncVersion:documentData.syncVersion}))throw new Error('Migratieback-up ontbreekt; cloudstate is niet vervangen.');
    // Backup I/O can yield to a newer listener; apply the existing revision guard again.
    if(this.initialSyncComplete && isStaleCloudSnapshot({...documentData,state:normalizedRemote},this.cloudVersion,this.lastCloudSignature))return false;
    if (backupReason && !await DataAdapter.backup(state, backupReason)) throw new Error('Noodback-up niet bevestigd; state is niet vervangen.');
    // Network hydration and backup preparation stay outside the local commit sequence.
    return coordinateFinancialWrite(async()=>{
    if(activeStorageKeys()?.state!==acceptanceScope || this.docRef!==acceptanceRef)return false;
    if(this.initialSyncComplete && isStaleCloudSnapshot({...documentData,state:normalizedRemote},this.cloudVersion,this.lastCloudSignature))return false;
    if(retainNewLocalCommit())return false;
    const previousState=state;
    const candidate=clone(normalizedRemote);
    try{assertAccountProfilesPreserved(committedStateSnapshot||state,candidate,this.confirmedState);}
    catch(error){await this.preserveAccountProfileConflict(committedStateSnapshot||state,normalizedRemote,documentData);throw error;}
    assertCheckpointHistoryPreserved(committedStateSnapshot||state,candidate);
    await GoalImageStore.initializeState(candidate);
    if(activeStorageKeys()?.state!==acceptanceScope || this.docRef!==acceptanceRef)return false;
    if(this.initialSyncComplete && isStaleCloudSnapshot({...documentData,state:normalizedRemote},this.cloudVersion,this.lastCloudSignature))return false;
    if(retainNewLocalCommit())return false;
    if(normalizedCloudData){candidate.meta.revision=Math.max(Number(candidate.meta.revision)||0,Number(normalizedRemote.meta?.revision)||0)+1;candidate.meta.updatedAt=new Date().toISOString();candidate.meta.updatedBy=getDeviceId();}
    const generationBase=await this.generationBase(documentData,normalizedRemote);
    if(activeStorageKeys()?.state!==acceptanceScope || this.docRef!==acceptanceRef || retainNewLocalCommit())return false;
    await localSave(candidate,{preserveBackup:normalizedCloudData,generationBase});
    if(activeStorageKeys()?.state!==acceptanceScope || this.docRef!==acceptanceRef)return false;
    if(this.initialSyncComplete && isStaleCloudSnapshot({...documentData,state:normalizedRemote},this.cloudVersion,this.lastCloudSignature))return false;
    clearTimeout(this.saveTimer);
    this.pendingState = null;
    this.importSyncRequested=false;
    this.remoteStateWaiting = null;
    this.useGenerationBase(documentData,normalizedRemote);
    this.conflict = false;
    this.lastFailureRetryable = true;
    this.applyingRemote = true;
    state = candidate;
    window.state = state;
    committedStateSnapshot = clone(state);
    const store=DataAdapter.store();
    DataAdapter.verifiedBase={state:committedStateSnapshot,store,sha256:store.head.sha256};
    this.lastRemoteAcceptanceSnapshot=committedStateSnapshot;
    window.FinizeImportSync?.setScope?.();
    this.applyingRemote = false;
    DataAdapter.loadedFromStorage = true;
    if (normalizedCloudData){
      if(!await DataAdapter.save(state,{preserveBackup:true}))return false;
      this.flushQueue();
    }else{
      this.status = 'Cloud opgeslagen';
      try{await DataAdapter.confirmCloudSnapshot(candidate);}catch(error){console.warn('De cloudstand is bevestigd; lokale outboxbevestiging wordt later herhaald.',error);}
    }
    if(!initialBook || window.__finizeBootstrap.rendered)refreshFinancialView(previousState);
    if(pendingImportConflict){this.conflict=true;this.status='Synchronisatieconflict — lokale keuze bewaard';renderCloudStatus();}
    window.FinizeImportSync?.refresh?.();
    window.FinizeImportSync?.onCloudAccepted?.();
    return true;
    });
  },
  async rebasePendingOntoRemote(documentData, normalizedRemote, localSnapshot=this.pendingState, backupReason='lokale wijzigingen voor cloudherstel',{base=this.confirmedState,recovery=!!this.recoveringPending||!!currentBook()}={}){
    localSnapshot=this.pendingState||localSnapshot;
    if (!localSnapshot) return false;
    const localBase=committedStateSnapshot;
    const scope=activeStorageKeys()?.state,ref=this.docRef;
    base=base||normalizedRemote;
    const conflicts=findImportConflicts(base,localSnapshot,normalizedRemote);
    if(recovery&&conflicts.length){
      const ids=conflicts.filter(item=>['importSummaries','importDeletionProofs'].includes(item.kind)).map(item=>item.id);
      for(const row of localSnapshot.transactions||[]){
        const key=row.bankSourceId||(row.importBatchId&&row.importTransactionId?row.importBatchId+':'+row.importTransactionId:null);
        if(row.importBatchId&&conflicts.some(item=>item.kind==='source'&&item.sourceKey===key))ids.push(row.importBatchId);
      }
      await this.holdRecovery(documentData,normalizedRemote,'import-recovery-conflict',ids);
      return false;
    }
    if(conflicts.length){await this.preserveImportStateConflict(localSnapshot,normalizedRemote,conflicts);await this.acceptRemote(documentData,normalizedRemote,backupReason);this.conflict=true;this.lastFailureRetryable=false;this.status='Synchronisatieconflict — lokale keuze bewaard';renderCloudStatus();return false;}
    let merged;
    try{
      merged=rebaseLocalChanges(base,localSnapshot,normalizedRemote,recovery);
      assertNoDuplicateSources(normalizedRemote,merged);
      assertFinancialMutationSafe(normalizedRemote,merged);
    }catch(error){
      if(recovery){await this.holdRecovery(documentData,normalizedRemote,'financial-recovery-conflict');return false;}
      if(error.accountProfileConflict)await this.preserveAccountProfileConflict(localSnapshot,normalizedRemote,documentData);
      throw error;
    }
    merged.meta = isPlainObject(merged.meta) ? merged.meta : {};
    merged.meta.schemaVersion = U3_SCHEMA_VERSION;
    merged.meta.revision = Math.max(
      Number(normalizedRemote.meta?.revision) || 0,
      Number(localSnapshot.meta?.revision) || 0
    ) + 1;
    merged.meta.updatedAt = new Date().toISOString();
    merged.meta.updatedBy = getDeviceId();
    const validation = validateScopedBudgetState(merged);
    if (!validation.ok){
      if(recovery){await this.holdRecovery(documentData,normalizedRemote,'financial-recovery-conflict');return false;}
      throw new Error(validation.errors.join(' '));
    }
    if (backupReason && !await DataAdapter.backup(state, backupReason)) throw new Error('Noodback-up niet bevestigd; state is niet vervangen.');
    if(this.initialSyncComplete && isStaleCloudSnapshot({...documentData,state:normalizedRemote},this.cloudVersion,this.lastCloudSignature))return false;
    const generationBase=await this.generationBase(documentData,normalizedRemote);
    const status=await coordinateFinancialWrite(async()=>{
    if(activeStorageKeys()?.state!==scope||this.docRef!==ref||this.conflict)return false;
    if(committedStateSnapshot!==localBase)return 'retry';
    if(this.initialSyncComplete&&isStaleCloudSnapshot({...documentData,state:normalizedRemote},this.cloudVersion,this.lastCloudSignature))return false;
    try{await DataAdapter.save(merged,{throwOnError:true,generationBase});}
    catch(error){
      if(error.code==='storage-conflict'&&committedStateSnapshot!==localBase&&activeStorageKeys()?.state===scope&&this.docRef===ref){
        return 'retry';
      }
      throw error;
    }
    clearTimeout(this.saveTimer);
    if(activeStorageKeys()?.state!==scope||this.docRef!==ref)return false;
    this.useGenerationBase(documentData,normalizedRemote);
    this.remoteStateWaiting = null;
    const previousState=state;
    state = merged;
    window.state = state;
    committedStateSnapshot = clone(state);
    this.pendingState = committedStateSnapshot;
    this.status = 'Opslaan…';
    refreshFinancialView(previousState);
    return true;
    });
    if(status==='retry'){
      if(recovery&&!this.initialSyncComplete)await this.recoverPendingGeneration(documentData,normalizedRemote);
      return false;
    }
    return status;
  },
  async preserveAccountProfileConflict(local,remote,documentData){
    if(!window.FinizeImportSync?.preserveConflict)throw new Error('Rekeningconflict kan nog niet veilig worden opgeslagen.');
    await window.FinizeImportSync.preserveConflict({id:'account-profiles',fileName:'Bankrekeningen',state:clone(local)},{id:'account-profiles',fileName:'Bankrekeningen',state:clone(remote),documentData:clone(documentData)},[{kind:'account-profile-conflict'}]);
    this.remoteStateWaiting={documentData:clone(documentData),normalizedRemote:clone(remote)};this.conflict=true;this.lastFailureRetryable=false;this.status='Rekeningconflict — beide versies bewaard';renderCloudStatus();
  },
  async preserveImportStateConflict(local,remote,conflicts,proof){const id='compact-state';if(!window.FinizeImportSync?.preserveConflict)throw new Error('Importconflict kan nog niet veilig worden opgeslagen.');await window.FinizeImportSync.preserveConflict({id,state:clone(local)},{id,state:clone(remote),...proof},conflicts);},
  async resumePendingSnapshot(documentData,normalizedRemote){
    if(!this.pendingState||this.conflict||this.writeInFlight)return;
    if(!this.initialSyncComplete){
      if(this.generationRecovery)return;
      const recovery=this.recoverPendingGeneration(documentData,normalizedRemote);
      this.generationRecovery=recovery;
      try{await recovery;}finally{if(this.generationRecovery===recovery)this.generationRecovery=null;}
      return;
    }
    await this.rebasePendingOntoRemote(documentData,normalizedRemote);
    void this.flushQueue();
  },
  receivingSnapshots:0,
  attachSnapshot(){
    if (this.unsubscribe || !this.docRef) return;
    const {firestore} = this.modules;
    const subscriptionRef=this.docRef,session=activeAuthSession,receiving=new Set();
    this.unsubscribe = firestore.onSnapshot(this.docRef, {includeMetadataChanges:true}, async snap=>{
      this.receivingSnapshots++;
      let receivingIdentity='';
      try{
      if(this.docRef!==subscriptionRef||snap.metadata?.fromCache||snap.metadata?.hasPendingWrites||this.conflict)return;
      if(this.generationRecovery)await this.generationRecovery;
      if(this.docRef!==subscriptionRef||this.conflict)return;
      if (!snap.exists()){
        if(dashboardPreview)await ensureFinancialBook();
        if(this.docRef!==subscriptionRef)return;
        if(this.initialSyncComplete&&this.cloudVersion>0)return;
        const base=await DataAdapter.store().readGenerationBase();
        if(this.docRef!==subscriptionRef||this.initialSyncComplete)return;
        if(base?.path===subscriptionRef.path&&base.project===(this.app?.options.projectId||'')&&base.version>0){
          await this.holdRecovery({syncVersion:0},null,'unverified-cloud-base');
          return;
        }
        this.initialSyncComplete = true;
        window.dispatchEvent(new Event('finize:cloud-ready'));
        this.cloudVersion = 0;
        this.lastCloudSignature = '';
        this.lastConfirmedCommitId = '';
        this.status = this.pendingState ? 'Opslaan…' : 'Lokaal opgeslagen';
        renderCloudStatus();
        if (this.pendingState) this.flushQueue();
        window.FinizeImportSync?.onCloudAccepted?.();
        return;
      }
      const rawDocumentData=snap.data(),identity=cloudManifestIdentity(rawDocumentData);
      if(identity&&(identity===this.confirmedManifest||receiving.has(identity))){
        profileCount('cloud.hydrate.exactEcho');
        return;
      }
      if(identity){receivingIdentity=identity;receiving.add(identity);}
      const publication=this.activePublication;
      const ownCommitAtArrival=!!identity&&publication?.ref===subscriptionRef&&publication.identity===identity;
      if(dashboardPreview&&!ownCommitAtArrival){
        const preview=dashboardPreview,store=DataAdapter.store();
        const [base,pending,recovery]=await Promise.all([
          store.readGenerationBase({metadataOnly:true}),store.pendingCloud(),store.needsProjectionRecovery({online:true})
        ]);
        if(this.docRef!==subscriptionRef||store!==DataAdapter.store())return;
        const isCurrent=base?.identity&&base.identity===identity&&base.sha256===previewHeadHash()&&
          await store.matchesVerifiedHead(base.sha256);
        if(this.docRef!==subscriptionRef||store!==DataAdapter.store())return;
        if(preview!==dashboardPreview)profileCount('cloud.hydrate.previewChanged');
        else if(pending)profileCount('cloud.hydrate.previewPending');
        else if(recovery)profileCount('cloud.hydrate.previewRecovery');
        else if(!isCurrent)profileCount('cloud.hydrate.previewBasisMismatch');
        else if(base.path!==subscriptionRef.path||base.project!==this.app?.options.projectId)profileCount('cloud.hydrate.previewScopeMismatch');
        if(preview===dashboardPreview&&!pending&&!recovery&&isCurrent&&base.path===subscriptionRef.path&&base.project===this.app?.options.projectId){
          this.cloudVersion=base.version;
          this.lastCloudSignature=base.signature;
          this.lastConfirmedCommitId=base.commitId;
          this.lastConfirmedRevision=base.revision;
          this.confirmedManifest=identity;
          this.initialSyncComplete=true;
          this.status='Cloud opgeslagen';
          renderCloudStatus();
          profileCount('cloud.hydrate.projectedEcho');
          window.dispatchEvent(new Event('finize:cloud-ready'));
          return;
        }
        await ensureFinancialBook();
        if(this.docRef!==subscriptionRef)return;
      }
      profileCount(ownCommitAtArrival?'cloud.hydrate.verifiedPublication':'cloud.hydrate');
      let documentData;
      if(ownCommitAtArrival)documentData={...rawDocumentData,state:publication.state};
      else{
        // De losse cloudgegevens worden pas na controle van de abonnementssessie toegepast.
        const store=this.cloudStore();
        this.receivingSnapshots--;
        try{documentData=await store.hydrate(rawDocumentData);}
        finally{this.receivingSnapshots++;}
        if(this.docRef!==subscriptionRef||session!==activeAuthSession)return;
      }
      if(!ownCommitAtArrival&&identity)profileCount('cloud.hydrate.bytes',rawDocumentData.totalByteLength);
      if(this.generationRecovery)await this.generationRecovery;
      if(this.docRef!==subscriptionRef||this.conflict)return;
      const remote = documentData.state;
      let normalizedRemote;
      try{ normalizedRemote = migrateBudgetState(remote); }
      catch(error){
        console.error('Firestore-data kon niet worden gemigreerd', error);
        this.status = 'Synchronisatie mislukt';
        renderCloudStatus();
        return;
      }
      const validation = validateScopedBudgetState(normalizedRemote);
      if (!validation.ok){
        console.error('Firestore-data ongeldig', validation.errors);
        this.status = 'Synchronisatie mislukt';
        renderCloudStatus();
        return;
      }
      const remoteVersion = cloudDocumentVersion(documentData);
      const remoteSignature = cloudStateSignature(normalizedRemote);
      if (this.initialSyncComplete && isStaleCloudSnapshot(
        {...documentData, state:normalizedRemote},
        this.cloudVersion,
        this.lastCloudSignature
      )){
        console.warn('Vertraagde oudere cloudsnapshot genegeerd.');
        return;
      }
      const legacyEcho=!identity&&this.confirmedState&&remoteVersion===this.cloudVersion
        &&documentData.commitId===this.lastConfirmedCommitId
        &&JSON.stringify(normalizedRemote)===JSON.stringify(this.confirmedState);
      if(legacyEcho)return;
      if(ownCommitAtArrival){
        this.useGenerationBase(documentData,normalizedRemote);
        if(!this.pendingState&&!this.writeInFlight){this.status='Cloud opgeslagen';renderCloudStatus();}
        return;
      }

      const cloudChanged = this.initialSyncComplete
        && (remoteVersion !== this.cloudVersion || remoteSignature !== this.lastCloudSignature);
      if (this.writeInFlight && cloudChanged){
        this.remoteStateWaiting = {documentData, normalizedRemote};
        this.status = 'Opslaan…';
        renderCloudStatus();
        return;
      }

      if(this.pendingState&&(!this.initialSyncComplete||cloudChanged)){
        await this.resumePendingSnapshot(documentData,normalizedRemote);
        return;
      }

      if (this.pendingState || this.writeInFlight){
        this.status = 'Opslaan…';
        renderCloudStatus();
        return;
      }

      const accepted=await this.acceptRemote(documentData,normalizedRemote);
      if(!accepted&&this.docRef===subscriptionRef&&this.remoteStateWaiting?.documentData.commitId===documentData.commitId){
        await this.resumePendingSnapshot(documentData,normalizedRemote);
      }
      }catch(error){
        if(this.docRef!==subscriptionRef||session!==activeAuthSession)return;
        console.error('Cloudstate niet geaccepteerd; bestaande state behouden',error);
        this.status='Synchronisatie mislukt';
        renderCloudStatus();
      }
      finally{this.receivingSnapshots--;if(receivingIdentity)receiving.delete(receivingIdentity);}
    }, err=>{
      if(this.docRef!==subscriptionRef)return;
      console.error('Firestore live-sync fout', err);
      this.status = navigator.onLine ? 'Synchronisatie mislukt' : 'Offline — lokaal bewaard';
      renderCloudStatus();
    });
  },
  queueSave(state,{imports=false,verifiedSnapshot=false}={}){
    if(state?.__finizePartialHistory&&!this.recordSession){this.status='Offline — periodewijzigingen duurzaam bewaard';return;}
    if (this.applyingRemote) return;
    this.importSyncRequested ||= imports;
    this.pendingState = imports ? committedStateSnapshot : verifiedSnapshot ? state : clone(state);
    this.status = this.conflict
      ? this.status
      : (this.isConnected() ? 'Opslaan…' : 'Offline — lokaal bewaard');
    renderCloudStatus();
    if (!this.isConnected() || !this.initialSyncComplete || this.conflict || this.recordSession && !this.recordAutomatic) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(()=>{this.saveTimer=null;void this.flushQueue();}, 350);
  },
  async flushQueue(){
    if (this.writeInFlight || !this.isConnected() || !this.initialSyncComplete || this.conflict) return false;
    if(this.recordSession&&!this.pendingState)return false;
    const queued=this.pendingState||committedStateSnapshot,includeImports=this.importSyncRequested;
    const targetRef=this.docRef,targetStore=DataAdapter.store();
    let snapshot=queued;
    this.pendingState = null;
    this.importSyncRequested=false;
    this.writeInFlight = true;
    let ok;
    try {
      const pending=this.recordSession ? null : await targetStore.pendingCloud();
      if(this.docRef!==targetRef||targetStore!==DataAdapter.store())return false;
      if(this.recordSession)ok=await this.saveNow(snapshot,{queued:true});
      else if(!pending&&!includeImports){
        profileCount('cloud.drain.idle');
        if(!this.pendingState){this.status='Cloud opgeslagen';renderCloudStatus();}
        ok=true;
      }else{
        const hash=await backupDigest(JSON.stringify(snapshot));
        if(pending ? hash!==pending.sha256 : !await targetStore.matchesVerifiedHead(hash)){
          // A newer commit can advance the shared outbox during this read. It
          // owns the next drain; a foreign tab keeps its own durable operation.
          if(this.pendingState){this.importSyncRequested ||= includeImports;ok=true;}
          else if(pending&&await targetStore.hasPendingCloudReceipt(hash)
            &&this.docRef===targetRef&&targetStore===DataAdapter.store()){
            ok=await this.saveNow(snapshot,{queued:true});
          }else{
            this.status='Lokaal opgeslagen — heropen voor de actuele stand';
            renderCloudStatus();
            return false;
          }
        }else if(this.docRef===targetRef&&targetStore===DataAdapter.store())ok=await this.saveNow(snapshot,{queued:true});
      }
    } catch (error) {
      if(this.docRef!==targetRef)return false;
      this.lastFailureRetryable = !this.conflict;
      this.status = this.conflict ? 'Synchronisatieconflict' : 'Cloud tijdelijk niet bereikbaar — wijzigingen wachten';
      console.error('Cloudsynchronisatie kon niet worden afgerond', error);
      renderCloudStatus();
    } finally {
      if(this.docRef===targetRef)this.writeInFlight = false;
    }
    if(this.docRef!==targetRef)return false;
    if (ok){
      this.retryAttempt = 0;
      clearTimeout(this.retryTimer);
      const waiting=this.remoteStateWaiting;
      if(waiting&&cloudDocumentVersion(waiting.documentData)>this.cloudVersion){
        this.remoteStateWaiting=null;
        try{
          if(this.pendingState)await this.resumePendingSnapshot(waiting.documentData,waiting.normalizedRemote);
          else await this.acceptRemote(waiting.documentData,waiting.normalizedRemote);
        }catch(error){
          console.error('De nieuwere cloudstand kon na publicatie niet worden bevestigd.',error);
          if(this.docRef===targetRef){
            this.remoteStateWaiting ||= waiting;
            this.status='Synchronisatie mislukt';
            renderCloudStatus();
          }
          return false;
        }
        return !this.conflict;
      }
      if (this.pendingState) return this.flushQueue();
      this.recoveringPending=false;
      window.dispatchEvent(new Event('finize:cloud-idle'));
      return true;
    }
    if (!this.lastFailureRetryable) return false;
    if (!this.pendingState) this.pendingState = snapshot;
    this.importSyncRequested ||= includeImports;
    this.scheduleRetry();
    return false;
  },
  scheduleRetry(){
    clearTimeout(this.retryTimer);
    const delay = Math.min(30000, 1000 * (2 ** Math.min(this.retryAttempt++, 5)));
    this.retryTimer = setTimeout(()=>this.flushQueue(), delay);
  },
  async saveNow(snapshot,{queued=false}={}){
    if(this.recordSession){
      try{
        const result=await this.recordSession.sync();this.conflict=result.outcome==='conflict';
        this.lastFailureRetryable=!this.conflict;return ['committed','idle'].includes(result.outcome);
      }catch(error){this.status='Offline wijzigingen blijven in de duurzame wachtrij';renderCloudStatus();this.lastFailureRetryable=true;return false;}
    }
    if (!this.isConnected() || !this.initialSyncComplete || this.cloudVersion === null || this.conflict) return false;
    this.lastFailureRetryable = true;
    const targetStore=DataAdapter.store(),targetRef=this.docRef,targetDb=this.db;
    const cloudStore=this.cloudStore();
    const finishPublication=profileStart('cloud.publish.wall');
    const expectedVersion = this.cloudVersion;
    const expectedSignature = this.lastCloudSignature;
    const commitId = uid();
    this.activeCommitId = commitId;
    let publishedManifest,publication;
    const source={docRef:targetRef,app:this.app};
    const validTarget=()=>publication?.detached
      ? backgroundPublications.get(publication.scope)===publication
      : this.docRef===targetRef;
    const finish=()=>{
      if(!publication)return;
      if(this.publication===publication)this.publication=null;
      if(backgroundPublications.get(publication.scope)===publication)backgroundPublications.delete(publication.scope);
      publication.resolve();
    };
    try{
      const cloudSnapshot = clone(snapshot);
      await GoalImageStore.expandStateForTransfer(cloudSnapshot);
      const validation = validateScopedBudgetState(cloudSnapshot);
      if (!validation.ok){
        this.lastFailureRetryable = false;
        this.status = 'Synchronisatie mislukt';
        renderCloudStatus();
        return false;
      }
      const {firestore} = this.modules;
      if(this.docRef!==targetRef)return false;
      const importStage=await window.FinizeImportSync?.prepareCloudSnapshot(cloudSnapshot);
      if(this.docRef!==targetRef)return false;
      // Full state equality, not the metadata-only signature. Pending import publications still commit.
      if(Array.isArray(importStage?.stages)&&this.confirmedState&&JSON.stringify(cloudSnapshot)===JSON.stringify(this.confirmedState)){
        const echoOnly=await firestore.runTransaction(targetDb,async transaction=>{
          const current=await transaction.get(targetRef);
          assertCloudBase(current.exists()?current.data():null,expectedVersion,expectedSignature);
          await importStage.readAndValidate(transaction);
          return importStage.stages.every(stage=>stage.echo);
        });
        if(echoOnly){
          if(this.docRef!==targetRef)return false;
          await importStage.acknowledge();
          await DataAdapter.confirmCloudSnapshot(snapshot,null,targetStore);
          this.status=this.pendingState?'Opslaan…':'Cloud opgeslagen';renderCloudStatus();
          return true;
        }
      }
      if(this.docRef!==targetRef)return false;
      // Importbevestigingen gebruiken nog de actieve importopslag.
      if(queued&&currentBook()&&importStage?.stages?.length===0){
        let resolve;
        const done=new Promise(finish=>{resolve=finish;});
        publication={ref:targetRef,scope:financialScope(),done,resolve,detached:false};
        this.publication=publication;
      }
      const descriptor=await cloudStore.prepare(cloudSnapshot,commitId);
      console.info('Finize cloudgeneration bevestigd: '+JSON.stringify({schema:descriptor.schema,generation:commitId,chunkCount:descriptor.chunkCount,totalByteLength:descriptor.totalByteLength,totalSha256:descriptor.totalSha256,integrity:'readback-sha256-ok',components:Object.entries(cloudSnapshot).map(([field,value])=>({field,byteLength:new TextEncoder().encode(JSON.stringify(value)).length})).sort((a,b)=>b.byteLength-a.byteLength)}));
      await firestore.runTransaction(targetDb, async transaction=>{
        if(!validTarget())throw new Error('De administratie is intussen gewisseld.');
        const currentSnapshot = await transaction.get(targetRef);
        const currentData = currentSnapshot.exists() ? currentSnapshot.data() : null;
        const currentVersion = assertCloudBase(currentData, expectedVersion, expectedSignature);
        const sealed=await transaction.get(cloudStore.generationRef(commitId));
        if(!sealed.exists() || !sealed.data().complete || sealed.data().totalSha256!==descriptor.totalSha256)throw new Error('Cloudgeneration is niet volledig bevestigd.');
        await importStage?.readAndValidate(transaction);
        importStage?.publish(transaction);
        const version = currentVersion + 1;
        if(!validTarget())throw new Error('De administratie is intussen gewisseld.');
        publishedManifest=cloudStateManifest(descriptor,{
          updatedAt:firestore.serverTimestamp(),updatedBy:cloudSnapshot.meta?.updatedBy||getDeviceId(),
          syncVersion:version,commitId
        });
        if(!publication?.detached)this.activePublication={ref:targetRef,identity:cloudManifestIdentity(publishedManifest),state:cloudSnapshot};
        transaction.set(targetRef,publishedManifest);
      });
      if(!validTarget())return false;
      await importStage?.acknowledge();
      const generationBase=await this.generationBase(publishedManifest,cloudSnapshot,source);
      if(!validTarget())return false;
      try{await DataAdapter.confirmCloudSnapshot(snapshot,generationBase,targetStore);}catch(error){console.warn('Cloud bevestigd; lokale outboxbevestiging wordt later herhaald.',error);}
      if(publication?.detached)return true;
      if(this.docRef!==targetRef)return false;
      this.useGenerationBase(publishedManifest,cloudSnapshot);
      profileCount('cloud.publish');
      this.status = this.pendingState ? 'Opslaan…' : 'Cloud opgeslagen';
      renderCloudStatus();
      return true;
    }catch(e){
      // De duurzame wachtrij blijft bij een fout intact voor het volgende contact.
      if(this.publication===publication)this.publication=null;
      if(publication?.detached||this.docRef!==targetRef)return false;
      if(e?.importConflict){
        if(dashboardPreview)await ensureFinancialBook();
        if(this.docRef!==targetRef)return false;
        await window.FinizeImportSync.preserveConflict(e.importConflict.local,e.importConflict.remote);
        const firestore=this.modules.firestore;
        const guarded=!!this.recoveringPending||!!currentBook();
        const fresh=await (guarded?firestore.getDocFromServer:firestore.getDoc)(this.docRef);
        if(fresh.exists()){
          const data=await this.cloudStore().hydrate(fresh.data());
          const remote=migrateBudgetState(data.state);
          if(guarded){
            await this.holdRecovery(data,remote,'import-recovery-conflict');
            return false;
          }
          await this.preserveImportStateConflict(this.pendingState||snapshot,remote,[{kind:'import-publication-conflict',importId:e.importConflict.local.id}]);
          await this.acceptRemote(data,remote,'lokale importkeuze bij conflict');
        }
        this.lastFailureRetryable=false;
        this.conflict=true;
        this.status='Synchronisatieconflict — lokale keuze bewaard';
        renderCloudStatus();
        return false;
      }
      if (e?.code === CLOUD_CONFLICT_CODE){
        this.lastFailureRetryable = true;
        console.warn('Cloud wijzigde tijdens opslaan; lokale wijziging wordt op de nieuwste cloudstand herhaald.', e);
        try{
          if(dashboardPreview)await ensureFinancialBook();
          if(this.docRef!==targetRef)return false;
          let latest = this.remoteStateWaiting;
          if (!latest){
            const firestore=this.modules.firestore;
            const freshSnapshot=await (firestore.getDocFromServer||firestore.getDoc)(this.docRef);
            if (!freshSnapshot.exists()) throw new Error('Het cloud-document ontbreekt.');
            const documentData = await this.cloudStore().hydrate(freshSnapshot.data());
            const normalizedRemote = migrateBudgetState(documentData.state);
            const remoteValidation = validateScopedBudgetState(normalizedRemote);
            if (!remoteValidation.ok) throw new Error(remoteValidation.errors.join(' '));
            latest = {documentData, normalizedRemote};
          }
          await this.rebasePendingOntoRemote(latest.documentData, latest.normalizedRemote, snapshot, 'lokale wijzigingen bij cloudconflict');
          return false;
        }catch(remoteError){
          if(!this.recoveringPending&&!currentBook())this.conflict=true;
          this.status=this.conflict?'Synchronisatieconflict':'Cloud tijdelijk niet bereikbaar — wijzigingen wachten';
          console.error('Nieuwste cloudstand kon na het conflict niet worden geladen.', remoteError);
        }
      }else{
        console.error('Firestore opslaan mislukt', e);
        this.status = navigator.onLine ? 'Cloud opslaan mislukt — wijzigingen wachten' : 'Offline — lokaal bewaard';
      }
      renderCloudStatus();
      return false;
    }finally{
      finish();
      finishPublication();
      if(this.activeCommitId===commitId){this.activeCommitId='';this.activePublication=null;}
    }
  },
  async restoreBackup(restoredState, backupReason){
    if(state.__finizePartialHistory)throw new Error('Herstel van een volledige back-up vereist een afzonderlijk gecontroleerde recordmigratie. De huidige administratie blijft behouden.');
    if (!this.isConnected()){
      const connected = await this.connect();
      if (!connected) throw new Error('Maak eerst verbinding met de cloud om een back-up te herstellen.');
    }
    if (!this.initialSyncComplete || this.cloudVersion === null){
      throw new Error('Wacht tot de actuele cloudstand is geladen en probeer daarna opnieuw.');
    }
    if (this.writeInFlight || this.pendingState){
      throw new Error('Wacht tot de huidige wijziging in de cloud is opgeslagen.');
    }
    const restoreBase=JSON.stringify(state), restoreVersion=this.cloudVersion, restoreRef=this.docRef;
    if(!await DataAdapter.backup(state, backupReason))throw new Error('Back-up maken mislukt; herstel is niet uitgevoerd.');
    if(this.docRef!==restoreRef || this.cloudVersion!==restoreVersion || this.writeInFlight || this.pendingState || JSON.stringify(state)!==restoreBase)throw new Error('De stand veranderde tijdens de noodback-up; herstel is niet uitgevoerd.');
    const restored = clone(restoredState);
    ensurePersistentIds(restored);
    await GoalImageStore.initializeState(restored);
    restored.meta = isPlainObject(restored.meta) ? restored.meta : {};
    restored.meta.schemaVersion = U3_SCHEMA_VERSION;
    restored.meta.revision = Math.max(
      Number(restored.meta.revision) || 0,
      Number(this.lastConfirmedRevision) || 0
    ) + 1;
    restored.meta.updatedAt = new Date().toISOString();
    restored.meta.updatedBy = getDeviceId();
    const validation = validateScopedBudgetState(restored);
    if (!validation.ok) throw new Error(validation.errors.join(' '));

    this.status = 'Opslaan…';
    this.writeInFlight = true;
    renderCloudStatus();
    try{
      const saved = await this.saveNow(restored);
      if (!saved) throw new Error('De back-up is niet naar de cloud geschreven. De bestaande cloudstand is behouden.');
      await this.acceptRemote({
        syncVersion:this.cloudVersion,
        commitId:this.lastConfirmedCommitId
      }, restored, null);
      return true;
    }finally{
      this.writeInFlight = false;
    }
  },
  async signOut({switchBook=false}={}){
    if(!switchBook)backgroundPublications.clear();
    if(switchBook&&this.canDetachPublication()){
      const publication=this.publication;
      publication.detached=true;
      backgroundPublications.set(publication.scope,publication);
    }
    this.publication=null;
    this.connectPromise=null;
    this.initializingBook=false;
    this.lastRemoteAcceptanceSnapshot=null;
    this.lastConfirmedRevision=0;
    this.lastFailureRetryable=true;
    this.retryAttempt=0;
    this.stopHousehold?.();this.stopHousehold=null;jointBudgetForAllowance=null;
    jointCloudAllowanceHash=jointAllowanceHash=null;
    jointCloudAllowanceLoaded=false;
    this.recordSession=null;this.recordAutomatic=false;this.recoveringPending=false;this.generationRecovery=null;this.pendingState=null;this.importSyncRequested=false;this.writeInFlight=false;this.confirmedState=null;clearTimeout(this.saveTimer);this.saveTimer=null;clearTimeout(this.retryTimer);
    if (this.unsubscribe){ this.unsubscribe(); this.unsubscribe = null; }
    this.app = null;
    this.db = null;
    this.docRef = null;
    this.initialSyncComplete = false;
    this.cloudVersion = null;
    this.lastCloudSignature = '';
    this.lastConfirmedCommitId = '';
    this.confirmedManifest='';this.activePublication=null;
    this.activeCommitId = '';
    this.conflict = false;
    this.remoteStateWaiting = null;
    this.status = 'Offline — lokaal bewaard';
    renderCloudStatus();
  },
  cloudStore(){return createChunkedCloudStore(this.modules.firestore,this.db,this.docRef);},
  importRef(importId){
    const path = cloudImportDocumentPath(activeAuthSession,importId);
    if (!path || !this.db || !this.modules?.firestore) return null;
    return this.modules.firestore.doc(this.db,...path);
  },
  importChunkRef(importId,chunkId){
    const path = cloudImportChunkPath(activeAuthSession,importId,chunkId);
    if (!path || !this.db || !this.modules?.firestore) return null;
    return this.modules.firestore.doc(this.db,...path);
  }
};
window.CloudAdapter = CloudAdapter;

const stateBackupStore = createStateBackupStore();
const DataAdapter = {
  commitBaseSignature(){return JSON.stringify(committedStateSnapshot);},
  loadedFromStorage:false,
  supportsAtomicImports:true,
  stores:new Map(),
  store(){
    if(!activeStorageKeys())throw new Error('De oorspronkelijke opslagcontext is niet beschikbaar.');
    const scope=CloudAdapter.importScope();
    if(!this.stores.has(scope))this.stores.set(scope,createHouseholdStore(scope,{verifySource:migration=>this.verifyLegacySource(migration)}));
    return this.stores.get(scope);
  },
  async readDurableState(){
    const store=this.store(),basis=this.verifiedBase,scope=activeStorageKeys()?.state;
    const matches=basis?.store===store&&basis.state===committedStateSnapshot&&await store.matchesVerifiedHead(basis.sha256);
    if(activeStorageKeys()?.state!==scope)throw new Error('Het huishouden wijzigde tijdens het lezen van de duurzame stand.');
    if(matches&&basis.state===committedStateSnapshot){
      profileCount('storage.workset.hit');
      return clone(basis.state);
    }
    const durable=await store.load();
    if(activeStorageKeys()?.state!==scope)throw new Error('Het huishouden wijzigde tijdens het lezen van de duurzame stand.');
    return durable;
  },
  adoptDurableState(durable){
    state=clone(durable);window.state=state;committedStateSnapshot=clone(state);
  },
  async verifyLegacySource(migration){
    if(!migration)return;
    const raw=localStorage.getItem(migration.sourceKey);
    const previous=this.legacyVerification;
    if(previous?.sourceKey===migration.sourceKey&&previous.sha256===migration.sourceSha256&&previous.raw===raw)return;
    if((raw?await backupDigest(raw):null)!==migration.sourceSha256)throw Object.assign(new Error('De beschermde oude opslag is door een oudere client gewijzigd. Beide standen blijven behouden; los dit migratieconflict eerst op.'),{code:'storage-migration-conflict'});
    this.legacyVerification={sourceKey:migration.sourceKey,sha256:migration.sourceSha256,raw};
  },
  async save(target,options={}){
    if(dashboardPreview&&!options.loadedCanonicalState)throw new Error('Open eerst de benodigde financiële werkset.');
    const store=this.store(),snapshot=options.ownedCandidate?target:clone(target),base=committedStateSnapshot,scope=activeStorageKeys().state;
    const operationId=options.operationId||crypto.randomUUID();
    const enqueue=value=>{
      if(activeStorageKeys()?.state===scope&&options.queueCloud!==false){
        try{CloudAdapter.queueSave(value,{verifiedSnapshot:true});}catch(error){console.warn('Lokaal bevestigd; de duurzame outbox bewaart de synchronisatie.',error);}
      }
    };
    try{
      const expectedHash=this.verifiedBase?.state===base&&this.verifiedBase.store===store
        ?this.verifiedBase.sha256:await backupDigest(JSON.stringify(base));
      const receipt=await store.commit(snapshot,{expectedHash,operationId,importMutation:options.importMutation,queueCloud:options.queueCloud!==false,payloadPreparation:options.payloadPreparation,generationBase:options.generationBase,generationResolution:options.generationResolution});
      if(options.ownedCandidate)options.ownedCandidate.receipt=receipt;
      enqueue(snapshot);
      return true;
    }catch(e){
      e.operationId=operationId;
      try{
        const proof=await store.inspectOperation(operationId);
        if(proof.receipt?.sha256===await backupDigest(JSON.stringify(snapshot))){
          if(JSON.stringify(proof.state)===JSON.stringify(snapshot)){enqueue(snapshot);return true;}
          enqueue(proof.state);
          e.commitOutcome='committed';e.durableState=proof.state;
        }else e.commitOutcome=JSON.stringify(proof.state)===JSON.stringify(base)?'rejected':'uncertain';
      }catch{e.commitOutcome='uncertain';}
      console.error('opslaan mislukt', e); if(options?.throwOnError)throw e; return false;
    }
  },
  async load(){
    try{
      const keys = activeStorageKeys();
      if (!keys) return null;
      const raw = localStorage.getItem(keys.state);
      const store=this.store();
      const finishRead=profileStart('startup.indexedDBRead.wall');
      const existing=await store.load({allowUnverified:true});
      finishRead();
      if(existing){
        if(currentBook()){
          const validation=validateScopedBudgetState(existing);
          if(!validation.ok)throw new Error(validation.errors.join(' '));
        }
        const {migration,verified}=store.head;
        if(raw&&migration?.sourceKey===keys.state&&await backupDigest(raw)!==migration.sourceSha256)throw new Error('De beschermde oude opslag is door een oudere client gewijzigd. Beide standen blijven behouden; los dit migratieconflict eerst op.');
        if(raw&&migration?.sourceKey!==keys.state&&JSON.stringify(migrateBudgetState(JSON.parse(raw)))!==JSON.stringify(existing))throw new Error('Voor dit account bestaan afwijkende oude offline gegevens. De oude kopie en de huishoudopslag blijven behouden; migratie vraagt eerst conflictoplossing.');
        if(raw&&!await ensureMigrationBackup(JSON.parse(raw)))throw new Error('De oorspronkelijke migratieback-up is niet betrouwbaar leesbaar.');
        const finishActivation=profileStart('startup.localActivation.wall');
        if(verified)await this.verifyLegacySource(migration);
        const active=verified?existing:await store.verifyAndActivate({verifySource:migration=>this.verifyLegacySource(migration)});
        finishActivation();
        this.loadedFromStorage=true;
        return active;
      }
      const parsed=raw?JSON.parse(raw):defaultState(),migrated=migrateBudgetState(parsed);
      if(raw&&!await ensureMigrationBackup(parsed))throw new Error('Migratieback-up ontbreekt; lokale state is behouden.');
      const validation = validateScopedBudgetState(migrated);
      if (!validation.ok){
        console.error('opgeslagen data ongeldig', validation.errors);
        throw new Error(validation.errors.join(' '));
      }
      const loaded=await store.migrate(migrated,{sourceKey:keys.state,sourceSha256:raw?await backupDigest(raw):null,sourceSchema:detectSchemaVersion(parsed),migratedAt:new Date().toISOString()},{verifySource:migration=>this.verifyLegacySource(migration)});
      this.loadedFromStorage=true;return loaded;
    }catch(e){ console.error('laden mislukt; oorspronkelijke opslag behouden', e); throw e; }
  },
  async confirmCloudSnapshot(snapshot,generationBase=null,store=this.store()){await store.acknowledgeCloud(await backupDigest(JSON.stringify(snapshot)),generationBase);},
  async backup(state, reason){
    try{
      const keys = activeStorageKeys();
      if (!keys) return false;
      const envelope={savedAt:new Date().toISOString(),label:backupLabel(),reason,state};
      const record=await stateBackupStore.persist(keys.backup,envelope,{household:financialScope(),syncVersion:CloudAdapter.cloudVersion});
      this.backupRead={scope:keys.backup,loaded:true,value:JSON.parse(record.payload)};
      console.info('Finize noodback-up bevestigd: '+JSON.stringify({type:record.type,schema:record.schema,revision:record.revision,syncVersion:record.syncVersion,byteLength:record.byteLength,sha256:record.sha256,integrity:'readback-sha256-ok'}));
      return true;
    }catch(e){ console.error('back-up maken mislukt', e); return false; }
  },
  async loadBackup(){
    const keys = activeStorageKeys();
    if (!keys) return null;
    const record=await stateBackupStore.latest(keys.backup);
    const modern=record?JSON.parse(record.payload):null;
    const legacy=readLegacyStateBackup(localStorage,keys.backup);
    return legacy && (!modern || String(legacy.savedAt||'')>String(modern.savedAt||'')) ? legacy : modern;
  },
  backupForPresentation(){
    const scope=activeStorageKeys()?.backup;
    if(!scope)return null;
    if(this.backupRead?.scope!==scope){
      this.backupRead={scope,loaded:false,value:null};
      this.loadBackup().then(value=>{
        if(this.backupRead?.scope!==scope)return;
        this.backupRead={scope,loaded:true,value};
        if(activeTab==='data')renderActiveTab();
      }).catch(error=>{
        if(this.backupRead?.scope===scope)this.backupRead={scope,loaded:true,value:null};
        console.error('Noodback-up niet leesbaar',error);
      });
    }
    return this.backupRead.value;
  }
};

installRecordSessions(window,{
  getLocalStore:()=>DataAdapter.store(),
  validateIncoming(candidate){const validation=validateScopedBudgetState(candidate);if(!validation.ok)throw new Error('De cloudadministratie is ongeldig: '+validation.errors.join(' '));},
  onAdopt(candidate,{previousState}){
    if(JSON.stringify(committedStateSnapshot)!==JSON.stringify(previousState))throw Object.assign(new Error('De cloudstand is lokaal bevestigd; herlaad om de inmiddels gewijzigde schermstand veilig te herstellen.'),{code:'storage-operation-committed',commitOutcome:'committed'});
    if(candidate.__finizePartialHistory&&!candidate.verifiedPeriods.includes(getSelectedMonth()))
      bookView.month=candidate.meta.selectedMonth;
    DataAdapter.adoptDurableState(candidate);
    renderActiveTab();
  },
  async prepareState(candidate){
    const scope=CloudAdapter.importScope();await GoalImageStore.expandStateForTransfer(candidate,{strict:true});
    if(scope!==CloudAdapter.importScope())throw new Error('Het huishouden wijzigde tijdens het voorbereiden van de cloudstand.');
    return candidate;
  },
  applicationProjection(candidate,month){
    const previous=state;
    try{state=clone(candidate);return {monthResult:getMonthFinancialResult(month),scenario:calcScenario(state,month)};}
    finally{state=previous;}
  },
  readLegacyImports:(headers,transport)=>readLegacyCloudImports(headers,transport,{assembleCloudImport:window.FinizeUpdate4Runtime.assembleCloudImport})
});

// Local state adoption is deferred until the async backup gate has completed.
// This placeholder is never persisted or rendered before that gate.
var state = migrateBudgetState(defaultState());
window.state = state;
var committedStateSnapshot = clone(state);
let activeTab = 'dashboard';
const TODAY = new Date();

let financialWriteTail=Promise.resolve();
let pendingFinancialWrites=0,localSaveFailures=0;
const coordinatedCommit=Symbol('coordinatedCommit');
const manualInputError=Symbol('manualInputError');

function coordinateFinancialWrite(operation){
  pendingFinancialWrites++;
  const next=financialWriteTail.then(operation).finally(()=>{pendingFinancialWrites--;});
  financialWriteTail=next.catch(()=>{});
  return next;
}

function revisedFinancialMeta(meta){
  return {...meta,schemaVersion:U3_SCHEMA_VERSION,revision:Math.max(0,Number(meta?.revision)||0)+1,
    updatedAt:new Date().toISOString(),updatedBy:getDeviceId()};
}

function commitChange(change, options={}){
  if(switchingBook&&!window.state)throw new Error('Wacht tot de administratie is geopend.');
  if(dashboardPreview)return withFinancialBook(()=>commitChange(change,options));
  if(options[coordinatedCommit])return commitChangeNow(change,options);
  const scope=activeStorageKeys()?.state;
  return coordinateFinancialWrite(()=>{
    if(activeStorageKeys()?.state===scope)return commitChangeNow(change,options);
    if(options.throwOnError)throw new Error('Het huishouden is intussen gewijzigd.');
    return false;
  });
}

async function commitChangeNow(change, options={}){
  const before = committedStateSnapshot||clone(state);
  const scope=activeStorageKeys()?.state;
  let savingLocally=false;
  try{
    if(change?.constructor?.name==='AsyncFunction'||change?.apply?.constructor?.name==='AsyncFunction')throw new Error('Maak de financiële kandidaat synchroon; wacht daarna op de opslagbevestiging.');
    const mutation=typeof change==='function'?change(state):typeof change?.apply==='function'?change.apply(state):null;
    if(mutation&&typeof mutation.then==='function')throw new Error('Een financiële mutatie moet synchroon een kandidaat maken; de opslag wordt daarna awaited.');
    const beforeJson=JSON.stringify(before);
    if(beforeJson===JSON.stringify(state))return true;
    assertAccountProfileMutation(before,state);
    if(before.__finizePartialHistory){
      try{assertWorkspaceMutation(before,state);}
      catch(error){
        if(!['dependency-required','full-history-required'].includes(error.code))throw error;
        const intent=clone(state),session=CloudAdapter.recordSession;
        state=clone(before);window.state=state;
        if(!session||Number(options.dependencyAttempts||0)>=3)throw error;
        const result=error.code==='full-history-required'
          ?await session.openFullHistory(getSelectedMonth(),error.message)
          :await session.openMonth(getSelectedMonth(),{additionalMonths:requiredMutationPeriods(before,intent)});
        if(activeStorageKeys()?.state!==scope)throw new Error('Het huishouden wijzigde tijdens het laden van afhankelijkheden.');
        if(result.outcome!=='committed')throw new Error('De afhankelijkheden kunnen nog niet betrouwbaar worden geladen. Beide financiële standen blijven bewaard.');
        const expanded=clone(committedStateSnapshot||state),merged=mergeWorkspaceIntent(before,intent,expanded);
        return await commitChangeNow(()=>{state=merged;window.state=state;},{...options,dependencyAttempts:Number(options.dependencyAttempts||0)+1});
      }
    }
    const finishFinancial=profileStart('commit.financialValidation');
    synchronizeChangedSavings(state,before);
    refreshWorkspaceTotals(before,state);
    assertFinancialMutationSafe(before,state);
    assertOriginalBankDataUnchanged(before.transactions,state.transactions);
    if(beforeJson===JSON.stringify(state))return true;
    ensurePersistentIds(state);
    const finishAccountNormalization=profileStart('commit.accountNormalization');
    const previousTransactions=new Map(before.transactions.map(tx=>[tx.id,tx]));
    const accountIdentity=profiles=>(profiles||[]).map(profile=>({id:profile.id,identifier:profile.identifier,iban:profile.iban,accountOwner:profile.accountOwner}));
    const sameAccountProfiles=JSON.stringify(accountIdentity(before.accountProfiles))===JSON.stringify(accountIdentity(state.accountProfiles));
    state.transactions=state.transactions.map(tx=>sameAccountProfiles&&JSON.stringify(previousTransactions.get(tx.id))===JSON.stringify(tx)?tx:normalizeDataTransaction(tx,{accountProfiles:state.accountProfiles}));
    finishAccountNormalization();
    state.meta = revisedFinancialMeta(isPlainObject(state.meta)?state.meta:{});
    const validation = validateScopedBudgetState(state);
    if (!validation.ok) throw new Error(validation.errors.join(' '));
    finishFinancial();
    const candidate=clone(state);
    // Nothing may observe a financial candidate while IndexedDB is still committing.
    state=clone(before);window.state=state;
    savingLocally=true;
    const ownedCandidate={};
    if (!await DataAdapter.save(candidate,{throwOnError:true,ownedCandidate,importMutation:options.importMutation,operationId:options.operationId,payloadPreparation:options.payloadPreparation})) throw new Error('Lokale opslag is mislukt. Probeer opnieuw; wis de Finize-sitegegevens niet.');
    if(activeStorageKeys()?.state!==scope)throw Object.assign(new Error('Het huishouden wijzigde tijdens opslag; de bevestigde wijziging blijft in het oorspronkelijke huishouden.'),{commitOutcome:'committed'});
    state=clone(candidate);window.state=state;
    committedStateSnapshot = candidate;
    if(ownedCandidate.receipt)DataAdapter.verifiedBase={state:committedStateSnapshot,store:DataAdapter.store(),sha256:ownedCandidate.receipt.sha256};
    if (options.render !== false) renderCloudStatus();
    return true;
  }catch(e){
    if(e.commitOutcome==='committed'&&e.durableState&&activeStorageKeys()?.state===scope){
      DataAdapter.adoptDurableState(e.durableState);CloudAdapter.status='Lokaal opgeslagen — actuele stand herladen';renderCloudStatus();return true;
    }
    if(activeStorageKeys()?.state===scope){state=clone(committedStateSnapshot||before);window.state=state;}
    if(e[manualInputError])throw e;
    if(savingLocally)localSaveFailures++;
    CloudAdapter.status = e.commitOutcome==='uncertain'
      ?'Opslaguitkomst onzeker — herlaad vóór opnieuw proberen'
      :e.commitOutcome==='committed'
        ?'Lokaal opgeslagen in het oorspronkelijke huishouden'
        :savingLocally?'Lokale opslag mislukt':'Wijziging niet verwerkt';
    renderCloudStatus();
    console.error('Wijziging opslaan mislukt', e);
    // Import commands must receive the cause after rollback, not only a false result.
    // Existing boolean callers retain their contract.
    if(options.throwOnError)throw describeMutationError(e);
    return false;
  }
}

function renderCloudStatus(){
  const cloud = document.getElementById('cloudStatus');
  if (cloud) cloud.textContent = CloudAdapter.statusText();
  const save = document.getElementById('saveStatus');
  const warning=window.FinizeImportSync?.conflictCount?.()>0;
  const status = warning?'Synchronisatieconflict':CloudAdapter.statusText();
  document.querySelectorAll('[data-profile-status]').forEach(label=>label.textContent=status);
  const online = CloudAdapter.isConnected()
    && status !== 'Synchronisatie mislukt'
    && !CloudAdapter.conflict;
  if (save){
    save.textContent = status;
    save.title = warning?'Synchronisatieconflict bekijken':status+' · klik voor back-up en cloud';
    save.classList.toggle('sync-warning',warning);
    if(warning)save.insertAdjacentHTML('afterbegin',iconSvg('circleAlert'));
    save.dataset.storageStatus = status;
    save.classList.toggle('offline', !online);
  }
  document.querySelectorAll('.mobile-status-pill').forEach(pill=>{
    pill.textContent = status;
    pill.classList.toggle('offline', !online);
  });
}

/* ---------- generieke input-binding ---------- */
// Elk element met data-path krijgt zijn waarde uit/naar de state via getPath/setPath.
function bindInputs(root){
  root.querySelectorAll('[data-month-income]').forEach(el=>{
    const person = el.dataset.monthIncome;
    el.value = getMonthlyIncome(person);
    const commit = async ()=>{
      const parsed = parseFloat(String(el.value).replace(',', '.'));
      const value=Number.isFinite(parsed) ? parsed : 0;
      if(round2(Number(getMonthlyIncome(person))||0)===round2(value))return;
      if(!await commitChange(()=>setMonthlyIncome(person,value),{render:false}))return;
      renderActiveTab();
    };
    el.addEventListener('change', commit);
  });
  root.querySelectorAll('[data-path]').forEach(el=>{
    const path = el.dataset.path;
    const type = el.type;
    const raw = getPath(state, path);
    if (type === 'checkbox') el.checked = !!raw;
    else if (el.dataset.percent === 'true') el.value = percentInputValue(raw);
    else el.value = raw === undefined || raw === null ? '' : raw;

    const commit = async ()=>{
      let v = el.value;
      if (type === 'number'){
        v = v === '' ? 0 : parseFloat(v.replace(',', '.'));
        if (!Number.isFinite(v)) v = 0;
        if (el.dataset.percent === 'true') v = v / 100;
      }
      if (type === 'checkbox') v = el.checked;
      if(JSON.stringify(getPath(state,path))===JSON.stringify(v))return;
      if(!await commitChange(target=>setPath(target,path,v),{render:false}))return;
      renderActiveTab();
    };
    el.addEventListener('change', commit);
  });
  root.querySelectorAll('[data-item-path][data-item-id][data-item-field]').forEach(el=>{
    const item = findItemById(el.dataset.itemPath, el.dataset.itemId);
    if (!item) return;
    const field = el.dataset.itemField;
    if (el.type === 'checkbox') el.checked = !!item[field];
    else if (el.dataset.percent === 'true') el.value = percentInputValue(item[field]);
    else el.value = item[field] ?? '';
    const save = async ()=>{
      let value = el.type === 'checkbox' ? el.checked : el.value;
      if (el.type === 'number'){
        const parsed = bankAmount(value);
        value = Number.isFinite(parsed) ? round2(parsed) : 0;
        if (el.dataset.percent === 'true') value /= 100;
      } else if (typeof value === 'string') value = value.trim();
      const current=findItemById(el.dataset.itemPath,el.dataset.itemId);
      if(!current||JSON.stringify(current[field])===JSON.stringify(value))return;
      if(!await commitChange(()=>{
        if(field==='algespaard'&&el.dataset.itemPath.startsWith('spaardoelen.'))u2SetGoalSavedAmount(current,value);
        else updateItemById(el.dataset.itemPath, el.dataset.itemId, {[field]:value});
      }, {render:false}))return;
    };
    el.addEventListener('change', save);
  });
}

/* ---------- tabel-editor voor vaste lasten / variabel ---------- */

function handleTableClicks(root){
  root.querySelectorAll('[data-addrow]').forEach(btn=>{
    btn.addEventListener('click', async ()=>{
      const path = btn.dataset.addrow;
      if(!await commitChange(()=>getPath(state, path).push({id:uid(), categorie:'', post:'', bedrag:0}), {render:false}))return;
      renderActiveTab();
    });
  });
  root.querySelectorAll('[data-remove-id][data-remove-path]').forEach(btn=>{
    btn.addEventListener('click', async ()=>{
      const path = btn.dataset.removePath;
      const label = path.includes('spaardoelen') ? 'Spaardoel verwijderd'
        : path.includes('variabel') ? 'Variabel budget verwijderd'
        : path.toLowerCase().includes('teruggaven') ? 'Teruggave verwijderd'
        : 'Vaste last verwijderd';
      if(await confirmRemoval(label.replace(' verwijderd',' verwijderen?')))await removeWithUndo(path, btn.dataset.removeId, label);
    });
  });
  root.querySelectorAll('[data-move-row-id][data-source-path]').forEach(select=>{
    select.addEventListener('change', async ()=>{
      const sourcePath = select.dataset.sourcePath;
      const targetPath = select.value;
      const id = select.dataset.moveRowId;
      if (!targetPath || targetPath === sourcePath) return;
      let movement = null;
      if (!await commitChange(()=>{ movement = moveItemById(sourcePath, targetPath, id); }, {render:false}) || !movement) return;
      renderActiveTab();
      showUndoToast('Vaste last verplaatst', async ()=>{
        if(!await commitChange(()=>moveItemById(targetPath, sourcePath, id, movement.sourceIndex), {render:false}))return;
        renderActiveTab();
      });
    });
  });
  root.querySelectorAll('[data-remove-transaction]').forEach(btn=>{
    btn.addEventListener('click', async ()=>{
      const id = btn.dataset.removeTransaction;
      const tx=state&&((state.transactions||[]).find(item=>item.id===id)||currentBankTransactions().find(item=>item.id===id));
      if(routeImportedTransactionEdit(tx))return;

      if(await confirmRemoval('Deze handmatige transactie verwijderen?'))await removeWithUndo('transactions', id, 'Transactie verwijderd');
    });
  });
}

/* ---------- alleen-lezen spaardoelen-overzicht (voor Gezamenlijk/Dion/Dara tabs) ---------- */
function renderGoalOverviewTable(doelen, spaarpotDezeMaand, owner='gezamenlijk',extraSaving=0){
  const berekend = calcGroep(doelen, spaarpotDezeMaand, TODAY,extraSaving);
  const totaalDoelbedrag = round2(berekend.reduce((s,b)=>s+(Number(b.doel.doelbedrag)||0),0));
  const totaalAlGespaard = round2(berekend.reduce((s,b)=>s+(Number(b.doel.algespaard)||0),0));
  const totaalNogTeGaan = round2(berekend.reduce((s,b)=>s+(b.nogTeGaan||0),0));
  const totaalBenodigd = round2(berekend.reduce((s,b)=>s+(b.benodigdPerMaand||0),0));
  const totaalVast = round2(berekend.reduce((s,b)=>s+(Number(b.doel.vasteInleg)||0),0));
  const totaalExtra = round2(berekend.reduce((s,b)=>s+(b.berekendeExtraInleg||0),0));
  const totaalWerkelijk = round2(berekend.reduce((s,b)=>s+(b.werkelijkeInleg||0),0));
  const rows = berekend.map((b,index)=>{
    const barPct = Math.min(100, Math.round((b.voortgang||0)*100));
    const children=Array.isArray(b.doel.subdoelen)?b.doel.subdoelen:[];
    const panelId=`goal-subgoals-${owner}-${index}`;
    const name=children.length
      ? `<button type="button" class="goal-table-subgoal-toggle" data-goal-subgoal-toggle="${panelId}" aria-expanded="false" aria-controls="${panelId}"><span>${textSafe(b.doel.naam || '(naamloos)')}</span></button>`
      : textSafe(b.doel.naam || '(naamloos)');
    const childRows=children.map((child,childIndex)=>{
      const target=Math.max(0,Number(child.doelbedrag)||0);
      const saved=Math.max(0,Number(child.gespaard)||0);
      const progress=target>0?Math.min(100,Math.round(saved/target*100)):0;
      const done=target>0&&saved>=target;
      const active=!done&&children.slice(0,childIndex).every(previous=>(Number(previous.gespaard)||0)>=(Number(previous.doelbedrag)||0));
      return `<div class="u2-accordion-child ${done?'done':active?'active':''}"><strong>${textSafe(child.naam||'Subdoel')}${window.innerWidth<768&&child.gekocht?' · Gekocht':''}</strong><span>${eur(saved)} / ${eur(target)}${saved>target?` · Extra ${eur(saved-target)}`:''}</span><div class="progress-track"><div class="progress-fill" style="width:${progress}%"></div></div></div>`;
    }).join('');
    return `<tr>
      <td>${name}</td>
      <td class="num">${eur(Number(b.doel.doelbedrag)||0)}</td>
      <td class="num">${eur(Number(b.doel.algespaard)||0)}</td>
      <td class="num">${eur(b.nogTeGaan)}</td>
      <td><div class="progress-track"><div class="progress-fill" style="width:${barPct}%"></div></div><div class="progress-label">${pct(b.voortgang)}</div></td>
      <td>${formatDateNL(b.doel.doeldatum)}</td>
      <td class="num">${b.benodigdPerMaand===null?'—':eur(b.benodigdPerMaand)}</td>
      <td class="num">${eur(Number(b.doel.vasteInleg)||0)}</td>
      <td class="num">${eur(b.berekendeExtraInleg||0)}</td>
      <td class="num">${eur(b.werkelijkeInleg)}</td>
    </tr>${children.length?`<tr id="${panelId}" class="goal-table-subgoal-detail" hidden><td colspan="10"><div class="u2-accordion-body">${childRows}</div></td></tr>`:''}`;
  }).join('');
  return `<div class="goal-table-wrap"><table class="goal-table">
    <thead><tr>
      <th class="col-name">Spaardoel</th><th class="col-money" style="text-align:right">Doelbedrag</th><th class="col-money" style="text-align:right">Al gespaard</th>
      <th class="col-money" style="text-align:right">Nog te gaan</th><th class="col-progress">Voortgang</th><th class="col-date">Doeldatum</th>
      <th class="col-money" style="text-align:right">Benodigde inleg/maand</th><th class="col-money" style="text-align:right">Vaste inleg/mnd</th>
      <th class="col-money" style="text-align:right">Extra deze maand</th><th class="col-money" style="text-align:right">Inleg deze maand</th>
    </tr></thead>
    <tbody>${rows || `<tr><td colspan="10" style="color:var(--text-faint)">Nog geen spaardoelen. Voeg ze toe op het tabblad Spaardoelen.</td></tr>`}</tbody>
    <tfoot><tr>
      <td>Totaal</td><td class="num">${eur(totaalDoelbedrag)}</td><td class="num">${eur(totaalAlGespaard)}</td>
      <td class="num">${eur(totaalNogTeGaan)}</td><td></td><td></td>
      <td class="num">${eur(totaalBenodigd)}</td><td class="num">${eur(totaalVast)}</td>
      <td class="num">${eur(totaalExtra)}</td><td class="num">${eur(totaalWerkelijk)}</td>
    </tr></tfoot>
  </table></div>`;
}


function renderGoalSubgoalEditor(basePath,goal,panelId){
  const children=Array.isArray(goal.subdoelen)?goal.subdoelen:[];
  const rows=children.map((child,index)=>{
    const target=Math.max(0,Number(child.doelbedrag)||0);
    const saved=Math.max(0,Number(child.gespaard)||0);
    const progress=target>0?Math.min(100,Math.round(saved/target*100)):0;
    return `<div class="goal-table-subgoal-edit-row" data-goal-subgoal-edit="${attrSafe(child.id)}">
      <span class="goal-table-subgoal-order">${index+1}</span>
      <label>Naam<input type="text" data-goal-subgoal-field="naam" data-goal-path="${attrSafe(basePath)}" data-goal-id="${attrSafe(goal.id)}" data-subgoal-id="${attrSafe(child.id)}" value="${attrSafe(child.naam||'')}" aria-label="Naam subdoel"></label>
      <label>Doelbedrag<input type="number" min="0" step="0.01" inputmode="decimal" data-goal-subgoal-field="doelbedrag" data-goal-path="${attrSafe(basePath)}" data-goal-id="${attrSafe(goal.id)}" data-subgoal-id="${attrSafe(child.id)}" value="${target}" aria-label="Doelbedrag subdoel"></label>
      <label>Productlink<input type="url" data-goal-subgoal-field="link" data-goal-path="${attrSafe(basePath)}" data-goal-id="${attrSafe(goal.id)}" data-subgoal-id="${attrSafe(child.id)}" value="${attrSafe(child.link||'')}" placeholder="Optionele link" aria-label="Productlink subdoel"></label>
      <div class="goal-table-subgoal-progress"><span>${eur(saved)} van ${eur(target)}</span><div class="progress-track"><div class="progress-fill" style="width:${progress}%"></div></div></div>
      <div class="goal-table-subgoal-actions"><button type="button" class="ghost small" data-move-table-subgoal="${attrSafe(basePath)}|${attrSafe(goal.id)}|${attrSafe(child.id)}|-1" ${index===0?'disabled':''} aria-label="Subdoel omhoog">&uarr;</button><button type="button" class="ghost small" data-move-table-subgoal="${attrSafe(basePath)}|${attrSafe(goal.id)}|${attrSafe(child.id)}|1" ${index===children.length-1?'disabled':''} aria-label="Subdoel omlaag">&darr;</button><button type="button" class="danger-ghost" data-remove-table-subgoal="${attrSafe(basePath)}|${attrSafe(goal.id)}|${attrSafe(child.id)}" aria-label="Subdoel verwijderen">&times;</button></div>
    </div>`;
  }).join('');
  return `<tr id="${panelId}" class="goal-table-subgoal-editor-row" hidden><td colspan="13"><div class="goal-table-subgoal-editor"><div class="goal-table-subgoal-editor-head"><div><strong>Subdoelen</strong><span>De volgorde bepaalt waar de inleg als eerste naartoe gaat.</span></div><button type="button" class="ghost small" data-add-table-subgoal="${attrSafe(basePath)}|${attrSafe(goal.id)}">+ Subdoel</button></div><div class="goal-table-subgoal-edit-list">${rows||'<p class="hint">Nog geen subdoelen. Voeg het eerste subdoel toe.</p>'}</div></div></td></tr>`;
}

function renderGoalGroup(basePath, doelen, spaarpotDezeMaand,extraSaving=0){
  const berekend = calcGroep(doelen, spaarpotDezeMaand, TODAY,extraSaving);
  const rows = berekend.map((b,i)=>{
    const barPct = Math.min(100, Math.round((b.voortgang||0)*100));
    const childCount=Array.isArray(b.doel.subdoelen)?b.doel.subdoelen.length:0;
    const panelId=`manage-subgoals-${basePath.replace(/[^a-z0-9]+/gi,'-')}-${String(b.doel.id).replace(/[^a-z0-9_-]+/gi,'-')}`;
    return `
    <tr>
      <td class="goal-favorite-cell">
        <label class="favorite-goal" title="Favoriet op dashboard">
          <input type="checkbox" data-item-path="${basePath}" data-item-id="${textSafe(b.doel.id)}" data-item-field="favoriet">
          <span>★</span>
        </label>
      </td>
      <td class="goal-order-cell">
        <div class="goal-order" aria-label="Volgorde wijzigen">
          <button class="ghost small" data-move-goal="${basePath}|${textSafe(b.doel.id)}|-1" title="Omhoog" ${i===0?'disabled':''}>▲</button>
          <button class="ghost small" data-move-goal="${basePath}|${textSafe(b.doel.id)}|1" title="Omlaag" ${i===berekend.length-1?'disabled':''}>▼</button>
        </div>
      </td>
      <td data-label="Spaardoel"><input type="text" data-item-path="${basePath}" data-item-id="${textSafe(b.doel.id)}" data-item-field="naam" placeholder="Naam spaardoel">
        <label style="display:flex;align-items:center;gap:6px;font-size:10.5px;color:var(--text-dim);margin-top:5px">
          <input type="checkbox" data-item-path="${basePath}" data-item-id="${textSafe(b.doel.id)}" data-item-field="vastBedrag"> Vast bedrag
        </label>
        <button type="button" class="goal-table-subgoal-manage-toggle" data-table-subgoal-toggle="${panelId}" data-goal-path="${attrSafe(basePath)}" data-goal-id="${attrSafe(b.doel.id)}" aria-expanded="false" aria-controls="${panelId}">${childCount?`Subdoelen (${childCount})`:'Subdoel toevoegen'}</button>
      </td>
      <td data-label="Doelbedrag" class="num"><input type="number" step="0.01" data-item-path="${basePath}" data-item-id="${textSafe(b.doel.id)}" data-item-field="doelbedrag"></td>
      <td data-label="Al gespaard" class="num"><input type="number" step="0.01" data-item-path="${basePath}" data-item-id="${textSafe(b.doel.id)}" data-item-field="algespaard"></td>
      <td data-label="Nog te gaan" class="num">${eur(b.nogTeGaan)}</td>
      <td data-label="Voortgang"><div class="progress-track"><div class="progress-fill" style="width:${barPct}%"></div></div><div class="progress-label">${pct(b.voortgang)}</div></td>
      <td data-label="Doeldatum"><input type="date" data-item-path="${basePath}" data-item-id="${textSafe(b.doel.id)}" data-item-field="doeldatum"></td>
      <td class="num">${b.benodigdPerMaand===null?'—':eur(b.benodigdPerMaand)}</td>
      <td data-label="Vaste inleg/mnd" class="num"><input type="number" step="0.01" data-item-path="${basePath}" data-item-id="${textSafe(b.doel.id)}" data-item-field="vasteInleg"></td>
      <td data-label="Verwacht rendement %" class="num">
        <input type="number" step="0.01" data-percent="true" data-item-path="${basePath}" data-item-id="${textSafe(b.doel.id)}" data-item-field="rendement">
        <select data-item-path="${basePath}" data-item-id="${textSafe(b.doel.id)}" data-item-field="rendementPeriode" style="width:100%;margin-top:5px">
          <option value="jaarlijks">Jaarlijks</option>
          <option value="maandelijks">Maandelijks</option>
        </select>
      </td>
      <td class="num">${b.verwachteWaarde===null?'—':eur(b.verwachteWaarde)}</td>
      <td class="row-actions"><button class="danger-ghost" data-remove-id="${textSafe(b.doel.id)}" data-remove-path="${basePath}" title="Verwijderen">×</button></td>
    </tr>${renderGoalSubgoalEditor(basePath,b.doel,panelId)}`;
  }).join('');
  const totBenodigd = round2(berekend.reduce((s,b)=>s+(b.benodigdPerMaand||0),0));
  const totDoelbedrag = round2(berekend.reduce((s,b)=>s+(Number(b.doel.doelbedrag)||0),0));
  const totAlGespaard = round2(berekend.reduce((s,b)=>s+(Number(b.doel.algespaard)||0),0));
  const totNogTeGaan = round2(berekend.reduce((s,b)=>s+(b.nogTeGaan||0),0));
  const totVast = round2(berekend.reduce((s,b)=>s+(Number(b.doel.vasteInleg)||0),0));
  const totVerwacht = round2(berekend.reduce((s,b)=>s+(b.verwachteWaarde||0),0));
  return `
    <div class="goal-table-wrap"><table class="goal-table">
      <thead><tr>
        <th class="col-favorite"></th><th class="col-order"></th><th class="col-name">Spaardoel</th><th class="col-money" style="text-align:right">Doelbedrag</th><th class="col-money" style="text-align:right">Al gespaard</th>
        <th class="col-money" style="text-align:right">Nog te gaan</th><th class="col-progress">Voortgang</th><th class="col-date">Doeldatum</th>
        <th class="col-money" style="text-align:right">Benodigde inleg/maand</th><th class="col-money" style="text-align:right">Vaste inleg/mnd</th>
        <th class="col-rate" style="text-align:right">Verwacht rendement %</th><th class="col-money" style="text-align:right">Verwachte waarde op datum</th><th class="col-actions"></th>
      </tr></thead>
      <tbody>${rows || `<tr><td colspan="13" style="color:var(--text-faint)">Nog geen spaardoelen.</td></tr>`}</tbody>
      <tfoot><tr>
        <td></td><td class="goal-order-cell"></td><td data-label="Spaardoel">Totaal</td><td data-label="Doelbedrag" class="num">${eur(totDoelbedrag)}</td><td data-label="Al gespaard" class="num">${eur(totAlGespaard)}</td>
        <td class="num">${eur(totNogTeGaan)}</td><td></td><td></td>
        <td class="num">${eur(totBenodigd)}</td><td class="num">${eur(totVast)}</td><td></td>
        <td class="num">${eur(totVerwacht)}</td><td></td>
      </tr></tfoot>
    </table></div>
  `;
}
function handleGoalClicks(root){
  const reopenSubgoals=(path,goalId)=>{
    renderActiveTab();
    const toggle=[...document.querySelectorAll('[data-table-subgoal-toggle]')].find(item=>item.dataset.goalPath===path&&item.dataset.goalId===goalId)
      ||[...document.querySelectorAll('[data-table-subgoal-toggle]')].find(item=>item.getAttribute('aria-controls')?.endsWith(`-${String(goalId).replace(/[^a-z0-9_-]+/gi,'-')}`));
    if(!toggle)return;
    const panel=document.getElementById(toggle.dataset.tableSubgoalToggle);
    toggle.setAttribute('aria-expanded','true');
    if(panel)panel.hidden=false;
  };
  const updateChildren=async (path,goalId,mutate)=>await commitChange(()=>{
    const goal=findItemById(path,goalId);
    if(!goal)return;
    const savedAmount=Math.max(0,Number(goal.algespaard)||0);
    goal.subdoelen=Array.isArray(goal.subdoelen)?goal.subdoelen:[];
    mutate(goal);
    u2NormalizeChildren(goal);
    const effectiveSaved=savedAmount;
    if(goal.subdoelen.length){goal.subdoelen.forEach(child=>{child.gespaard=0;child.voltooid=false;});goal.algespaard=0;u2ApplyContribution(goal,effectiveSaved);}
    else goal.algespaard=effectiveSaved;
    u2SetGoalSavedAmount(goal,effectiveSaved);
  },{render:false});
  root.querySelectorAll('[data-table-subgoal-toggle]').forEach(btn=>{
    const panel=document.getElementById(btn.dataset.tableSubgoalToggle);
    btn.addEventListener('click',()=>{
      const expanded=btn.getAttribute('aria-expanded')==='true';
      btn.setAttribute('aria-expanded',String(!expanded));
      if(panel)panel.hidden=expanded;
    });
  });
  root.querySelectorAll('[data-goal-subgoal-field]').forEach(input=>input.addEventListener('change',async()=>{
    const {goalPath:path,goalId,subgoalId,goalSubgoalField:field}=input.dataset;
    const goal=findItemById(path,goalId);
    const child=goal?.subdoelen?.find(item=>item.id===subgoalId);
    if(!child)return;
    let value=input.value.trim();
    if(field==='doelbedrag')value=Math.max(0,round2(bankAmount(value)||0));
    if(JSON.stringify(child[field])!==JSON.stringify(value))await updateChildren(path,goalId,current=>{const target=current.subdoelen.find(item=>item.id===subgoalId);if(target)target[field]=value;});
    if(field!=='link'){reopenSubgoals(path,goalId);return;}
    const url=normalizeProductUrl(value);
    if(!url){showQuickToast('Link kon niet worden gelezen. Vul naam en bedrag handmatig in.','warning');return;}
    const latest=findItemById(path,goalId)?.subdoelen?.find(item=>item.id===subgoalId);
    if(!shouldFetchProductSnapshot(latest,url)){reopenSubgoals(path,goalId);return;}
    try{
      const snapshot=await fetchProductSnapshot(url);
      await updateChildren(path,goalId,current=>{const target=current.subdoelen.find(item=>item.id===subgoalId);if(target)applyProductSnapshot(target,snapshot);});
      reopenSubgoals(path,goalId);
      if(snapshot.price===null)showQuickToast('Product gevonden, maar geen prijs. Vul het bedrag handmatig in.','warning');
    }catch(error){
      console.info('Productinformatie bij subdoel niet automatisch aangevuld.',error?.message||error);
      showQuickToast('Link kon niet worden gelezen. Vul naam en bedrag handmatig in.','warning');
    }
  }));
  root.querySelectorAll('[data-add-table-subgoal]').forEach(btn=>btn.addEventListener('click',async ()=>{
    const [path,goalId]=btn.dataset.addTableSubgoal.split('|');
    await updateChildren(path,goalId,goal=>goal.subdoelen.push({id:uid(),naam:'Nieuw subdoel',doelbedrag:0,gespaard:0,link:'',voltooid:false}));
    reopenSubgoals(path,goalId);
  }));
  root.querySelectorAll('[data-remove-table-subgoal]').forEach(btn=>btn.addEventListener('click',async ()=>{
    const [path,goalId,subgoalId]=btn.dataset.removeTableSubgoal.split('|');
    if(!await confirmRemoval('Dit subdoel verwijderen?'))return;
    await updateChildren(path,goalId,goal=>{goal.subdoelen=goal.subdoelen.filter(item=>item.id!==subgoalId);});
    reopenSubgoals(path,goalId);
  }));
  root.querySelectorAll('[data-move-table-subgoal]').forEach(btn=>btn.addEventListener('click',async ()=>{
    const [path,goalId,subgoalId,deltaText]=btn.dataset.moveTableSubgoal.split('|');
    await updateChildren(path,goalId,goal=>{const index=goal.subdoelen.findIndex(item=>item.id===subgoalId);const target=index+Number(deltaText);if(index<0||target<0||target>=goal.subdoelen.length)return;const [child]=goal.subdoelen.splice(index,1);goal.subdoelen.splice(target,0,child);});
    reopenSubgoals(path,goalId);
  }));
  root.querySelectorAll('[data-move-goal]').forEach(btn=>{
    btn.addEventListener('click', async ()=>{
      const [path,id,directionText] = btn.dataset.moveGoal.split('|');
      const direction = Number(directionText);
      const arr=dashboardPreview?.result.goalView&&path.startsWith('spaardoelen.')
        ?goalsForView(path.split('.')[1]):getPath(state,path);
      if(!Array.isArray(arr))return;
      const idx = arr.findIndex(goal=>goal.id === id);
      const next = idx + direction;
      if (idx<0 || next < 0 || next >= arr.length) return;
      if(!await commitChange(()=>moveItemById(path,path,id,next), {render:false}))return; renderActiveTab();
    });
  });
}


/* ---------- dashboard ---------- */
let p3Dashboard;
// The book determines the accessible owner. Only the local, combined view has a person picker.
let localContext;
function navigationContext(){
  const role=update6AccountContext().role;
  if(!localContext){
    const pref=readBookView(localStorage,'finize-dashboard-context');
    localContext={personal:pref.context==='persoonlijk',person:pref.person==='dara'?'dara':'dion'};
  }
  const personal=currentBook()?currentBook()==='personal':localContext.personal;
  const person=role||localContext.person;
  return {personal,person,owner:personal?person:'gezamenlijk'};
}
function rememberOwner(owner){
  if(currentBook()||isReadOnlyPersonalTab(owner))return;
  const prev=navigationContext();
  if(prev.owner===owner)return;
  localContext={personal:owner!=='gezamenlijk',person:owner==='gezamenlijk'?prev.person:owner};
  try{
    const pref=readBookView(localStorage,'finize-dashboard-context');
    localStorage.setItem('finize-dashboard-context',JSON.stringify({...pref,context:localContext.personal?'persoonlijk':'gezamenlijk',person:localContext.person}));
  }catch{}
}
function accountSelector(){
  const {personal,person}=navigationContext();
  if(currentBook()&&!activeAuthSession.assignment.householdId)return '';
  const accounts=['gezamenlijk','persoonlijk'];
  const choices=accounts.map((key,i)=>'<button type="button" data-p3-context="'+key+'" aria-pressed="'+(Boolean(i)===personal)+'">'+
    iconSvg(i?'person':'users')+(i?'Persoonlijk':'Gezamenlijk')+'</button>').join('');
  const people=window.innerWidth<768||update6AccountContext().enabled?'':'<label class="p3-person"'+(personal?'':' hidden')+'>Persoon <select data-p3-person>'+
    ['dion','dara'].map(id=>'<option value="'+id+'"'+(id===person?' selected':'')+'>'+textSafe(ownerLabel(id))+'</option>').join('')+'</select></label>';
  return '<div class="p3-toolbar"><div class="p3-context segmented" role="group" aria-label="Rekening"><span class="account-indicator" aria-hidden="true"></span>'+choices+'</div>'+people+'</div>';
}
function selectAccount(owner){
  if(owner===navigationContext().owner||isReadOnlyPersonalTab(owner))return;
  const accountPage=['gezamenlijk','dion','dara'].includes(activeTab);
  if(currentBook()){
    if(owner==='gezamenlijk'&&!activeAuthSession.assignment.householdId)return;
    const target=owner==='gezamenlijk'?'household':'personal';
    return openBook(target,accountPage?(target==='personal'?'persoonlijk':'gezamenlijk'):activeTab);
  }
  rememberOwner(owner);
  if(accountPage){activeTab=owner;mobileDestination='transactions';}
  renderActiveTab();
}


function projectionAudience(){
  if(!currentBook())return null;
  const members=(globalThis.FinizeAuth?.householdMembers||[]).map(member=>
    [member.uid,member.role,member.fromMonth,member.displayName]).sort(([a],[b])=>String(a).localeCompare(String(b)));
  return JSON.stringify([activeAuthSession?.user?.uid,activeAuthSession?.assignment?.role,members]);
}

function allowanceHouseholdStore(){
  const householdId=activeAuthSession?.assignment?.householdId;
  return currentBook()==='personal'&&householdId?createHouseholdStore('household:'+householdId):null;
}

async function verifiedHouseholdBasis(store){
  const basis=await store.projections.getBasis();
  if(!basis||(jointCloudAllowanceHash!==null&&jointCloudAllowanceHash!==basis.sha256))return null;
  await DataAdapter.verifyLegacySource(JSON.parse(basis.migrationBinding));
  return basis;
}

async function matchesDashboardHouseholdBasis(result){
  const household=allowanceHouseholdStore();
  if(!household)return !result?.householdBasis;
  if(!result?.householdBasis)return false;
  const basis=await verifiedHouseholdBasis(household);
  return !!basis&&JSON.stringify(basis)===JSON.stringify(result.householdBasis)&&
    (dashboardPreview||jointAllowanceHash===basis.sha256);
}

function dashboardProjectionVariant(owner,date,filter,custom){
  const audience=projectionAudience();
  return JSON.stringify([owner,date,filter,custom,...(audience?[audience]:[]),'open-payments-v1']);
}
const financialDialogSelector='.modal-backdrop.open > .modal, #u4ImportModalRoot.open > .u4-import-modal, dialog[open]';
let deferredFinancialRefresh=false, deferredFinancialFrame=0;
const financialRefreshObserver=new MutationObserver(scheduleDeferredFinancialRefresh);

function financialRefreshBlocker(){
  const dialogs=[...document.querySelectorAll(financialDialogSelector)];
  const dialog=dialogs.findLast(element=>element.getClientRects().length);
  if(dialog)return dialog;
  const root=document.querySelector('.wrap.active');
  if(document.getElementById('monthControl')?.classList.contains('open'))return root;
  if(root?.querySelector('[data-account-form],[data-balance-form],[data-finize-draft], [data-account-archive-confirm]:not([hidden])')||
    activeTab!=='dashboard'&&root?.contains(document.activeElement)&&
      document.activeElement.matches('input,textarea,select,[contenteditable="true"]'))return root;
  return null;
}

function setFinancialViewStatus(message,host=document.querySelector('.v4-main')){
  const status=document.getElementById('financialViewStatus');
  if(!message){status?.remove();return;}
  if(!host)return;
  const node=status||document.createElement('p');
  if(!status){
    node.id='financialViewStatus';
    node.className='hint';
    node.setAttribute('role','status');
  }
  if(node.parentNode!==host)host.prepend(node);
  if(node.textContent!==message)node.textContent=message;
}

function scheduleDeferredFinancialRefresh(){
  if(!deferredFinancialRefresh||deferredFinancialFrame)return;
  deferredFinancialFrame=requestAnimationFrame(()=>{
    deferredFinancialFrame=0;
    if(!deferredFinancialRefresh)return;
    const blocker=financialRefreshBlocker();
    if(blocker){
      setFinancialViewStatus('Gegevens gewijzigd. Bedragen in deze weergave kunnen nog afwijken.',blocker);
      return;
    }
    stopDeferredFinancialRefresh();
    refreshFinancialView();
  });
}

function stopDeferredFinancialRefresh(){
  deferredFinancialRefresh=false;
  financialRefreshObserver.disconnect();
  document.removeEventListener('focusout',scheduleDeferredFinancialRefresh);
  setFinancialViewStatus('');
}

function refreshFinancialView(previous=null){
  if(switchingBook)return;
  if(previous&&activeTab!=='dashboard'){
    const ignored=activeTab==='settings'&&bankAccountsSettingsOpen
      ? new Set(['meta','bankSyncStatus']) : new Set(['meta','bankBalanceObservations','bankSyncStatus','bankCoverage']);
    if(Object.keys({...previous,...state}).every(key=>ignored.has(key)||JSON.stringify(previous[key])===JSON.stringify(state[key])))return;
  }
  const blocker=financialRefreshBlocker();
  if(blocker){
    deferredFinancialRefresh=true;
    financialRefreshObserver.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','hidden','open','data-finize-draft']});
    document.addEventListener('focusout',scheduleDeferredFinancialRefresh);
    setFinancialViewStatus('Gegevens gewijzigd. Bedragen in deze weergave kunnen nog afwijken.',blocker);
    return;
  }
  stopDeferredFinancialRefresh();
  if(activeTab==='dashboard'){
    try{
      if(p3Dashboard?.refresh(document.getElementById('tab-dashboard')))return;
    }catch(error){
      if(error.code!=='salary-person-required')throw error;
    }
  }
  renderActiveTab();
}
let dashboardEventBasis=null;
function dashboardEventSources(){
  const revision=DataAdapter.verifiedBase,transactions=state?.transactions;
  if(!dashboardEventBasis||dashboardEventBasis.state!==state||dashboardEventBasis.revision!==revision||
    dashboardEventBasis.transactions!==transactions||dashboardEventBasis.size!==transactions?.length){
    dashboardEventBasis={state,revision,transactions,size:transactions?.length,bank:null,plans:new Map()};
  }
  return dashboardEventBasis;
}
function dashboardBankSource(sourceId){
  const basis=dashboardEventSources();
  if(!basis.bank){
    basis.bank=new Map();
    for(const row of basis.transactions||[]){
      const key=sourceRecordKey(row);
      if(!basis.bank.has(key))basis.bank.set(key,row);
    }
  }
  return basis.bank.get(sourceId);
}
function dashboardPlanningSource(event){
  const basis=dashboardEventSources(),key=event.type+':'+event.month;
  if(!basis.plans.has(key))basis.plans.set(key,event.type==='fixed'?
    resolveFixedExpensesForMonth(state,event.month):resolveIncomeSourcesForMonth(state,event.month));
  return basis.plans.get(key).find(row=>row.id===event.planningSourceId);
}

function renderDashboard(){
  rescueMonthControl();
  const root=document.getElementById('tab-dashboard');
  root.innerHTML=`${window.innerWidth<768?mobileHeader('Dashboard'):''}
    <div class="v4-dashboard-heading v4-desktop-only-block">
      <div>
        <h2>Dashboard</h2>
        <p>Welkom terug! Hier is jullie financiële overzicht voor deze maand.</p>
      </div>
    </div>
`;
  p3Dashboard??=createDashboard({
    profiles:()=>dashboardPreview?[dashboardPreview.result.profile]:state.accountProfiles||[],
    navigationContext,accountSelector,rememberOwner,updateMobileBank,
    book:currentBook,hasHousehold:()=>!!activeAuthSession?.assignment?.householdId,
    changeBook:context=>openBook(context==='gezamenlijk'?'household':'personal','dashboard'),
    budgetProposal:currentBudgetProposal,today:localTransactionToday,month:getSelectedMonth,monthLabel:()=>monthLabel(getSelectedMonth()),ownerLabel,eur,
    project:options=>window.FinizeLiquidity.project(options),
    balance:openBankAccountDetails,
    income:openIncomeOverview,
    fixed:owner=>u3OpenPlanning(owner),
    budgetStatus,
    editBudgets:owner=>openJointVariableCostsModal(false,owner),
    budgetTransactions:openBudgetTransactionsModal,
    paymentCategory:event=>{
      if(event.type!=='fixed'||!event.planningSourceId)return '';
      if(dashboardPreview)return dashboardPreview.result.display?.[event.id]?.category||'';
      return dashboardPlanningSource(event)?.categorie||'';
    },
    expenses:owner=>{mobileDestination='expenses';activeTab=owner;renderActiveTab();},
    hasPreview:()=>dashboardPreview!==null,loadBook:async()=>ensureFinancialBook(),
    readProjection:async key=>{
      const store=DataAdapter.store(),verified=DataAdapter.verifiedBase;
      if(dashboardPreview){
        if(dashboardPreview.firstPaint&&JSON.stringify(dashboardPreview.key)===JSON.stringify(key)){
          dashboardPreview.firstPaint=false;
          return dashboardPreview;
        }
      }else if(verified?.store!==store||verified.state!==committedStateSnapshot)return null;
      let result=verified?.manualExpense?await reuseDashboardWorkset(store,key):null;
      const attempted=!!verified?.manualExpense;
      result??=await store.projections.readProjection(key);
      if(!attempted&&result.status==='stale'&&result.key)result=await reuseDashboardWorkset(store,result.key)??result;
      if(!result.result?.summary||!Object.hasOwn(result.result.summary,'mobileIncome'))return null;
      if(window.innerWidth<768&&!result.result.summary.mobileBudgets)return null;
      const hasHouseholdBasis=await matchesDashboardHouseholdBasis(result.result);
      const sourceHash=previewHeadHash()??
        (DataAdapter.verifiedBase===verified?verified?.sha256:null);
      if(!hasHouseholdBasis||!sourceHash||result.basis?.sha256!==sourceHash)return null;
      if(!dashboardPreview&&verified&&!verified.manualExpense&&result.status==='verified'){
        // A confirmed view can survive a storage revision that invalidates the writer's workset.
        setTimeout(()=>void store.rememberWriteBasis(verified.state,sourceHash).catch(error=>
          console.warn('De schrijfwerkset kon niet lokaal worden voorbereid.',error)),0);
      }
      return result;
    },
    captureProjectionInput:async()=>{
      const household=allowanceHouseholdStore();
      const store=DataAdapter.store(),verified=DataAdapter.verifiedBase;
      if(verified?.store!==store||verified.state!==committedStateSnapshot)return null;
      const audience=projectionAudience();
      const [source,householdBasis]=await Promise.all([
        store.projections.readSourceImports(),household&&verifiedHouseholdBasis(household)
      ]);
      if(household&&(!householdBasis||householdBasis.sha256!==jointAllowanceHash))return null;
      return source.basis?.sha256===verified.sha256&&DataAdapter.verifiedBase===verified?
        {...source,store,audience,householdBasis}:null;
    },
    saveProjection:(key,result,{basis,importBasis,store,audience,householdBasis,imports})=>{
      const session=activeAuthSession,candidate=state,verified=DataAdapter.verifiedBase;
      setTimeout(()=>{
        if(session!==activeAuthSession||DataAdapter.store()!==store||audience!==projectionAudience()||
          candidate!==state||verified!==DataAdapter.verifiedBase||verified?.sha256!==basis.sha256||
          key.variant!==dashboardProjectionVariant(...JSON.parse(key.variant).slice(0,4))||
          householdBasis&&householdBasis.sha256!==jointAllowanceHash)return;
        const bankProfiles=state.accountProfiles||[];
        const balanceHistory=checkpointHistory(state,key.accountProfileId,{householdId:store.scope,accountProfiles:bankProfiles});
        const shell=projectedBookShell(key.month);
        const goalView={groups:withConfirmedFinancialView(goalViewGroups),history:Object.fromEntries(Object.entries(goalViewHistory())
          .filter(([,entry])=>visibleGoalOwnerKeys().includes(entry.eigenaar)))};
        const durableResult=JSON.parse(JSON.stringify({...result,...shell,householdBasis,balanceHistory,goalView}));
        const {chart,kpis}=result;
        const months=[...new Set([key.month,...chart.requiredMonths,...kpis.requiredMonths,...(key.month===localTransactionToday().slice(0,7)?budgetProposalMonths(key.month,localTransactionToday()):[])])];
        const alwaysVisibleYears=[key.month.slice(0,4),monthKey().slice(0,4)];
        const filters=[{collection:'*',standaloneExpense:{months,alwaysVisibleYears}}];
        const goals={shell,householdBasis,goalView:durableResult.goalView,month:key.month};
        void saveDashboardWorkset(store,key,durableResult,verified,{basis,importBasis,imports},filters).catch(error=>
          console.warn('De prognosewerkset kon niet lokaal worden bewaard.',error));
        const goalFilters=[{collection:'*',standaloneExpense:{months:[key.month],alwaysVisibleYears}}];
        void Promise.all([
          store.rememberWriteBasis(verified.state,basis.sha256)
            .catch(error=>console.warn('De schrijfwerkset kon lokaal niet worden voorbereid.',error))
            .then(()=>store.projections.saveProjection({key,result:durableResult,importBasis,filters},basis)),
          store.projections.saveProjection({key:goalOverviewKey(store,key.month),result:goals,importBasis,filters:goalFilters},basis),
          ...U3_ACCOUNTS.filter(eligibleAccountMonth).flatMap(owner=>[
            saveAccountMonthView(owner,key.month,verified,{basis,importBasis,imports},householdBasis),
            saveAccountTransactionPages(owner,0,verified,{basis,importBasis,imports})
          ])
        ]).catch(error=>console.warn('De financiële overzichten konden niet lokaal worden bewaard.',error));
      },0);
    },
    state:()=>state,scope:()=>CloudAdapter.importScope(),projectionVariant:dashboardProjectionVariant,
    balanceBasis:()=>dashboardPreview?.basis.sha256??JSON.stringify([
      DataAdapter.verifiedBase?.sha256,state.balanceCheckpoints,state.bankBalanceObservations,jointAllowanceHash
    ]),
    readImports:async()=>{
      const finish=profileStart('dashboard.importRead.wall');
      try{return await window.FinizeUpdate4.importStore.listImports();}
      finally{finish();}
    },
    bankSyncStatus:id=>window.FinizeBank?.syncStatus(id),
    localBalance:localBankBalance,
    latestBankObservations:id=>window.FinizeBank?.latestObservations(id),
    selectBalance:(accountProfileId,toDate,imports)=>state.__finizePartialHistory?null:profileSync('dashboard.currentBalance',()=>selectCurrentAccountBalance(state,{
      accountProfileId,toDate,imports,importsAvailable:true,scope:{householdId:CloudAdapter.importScope(),accountProfiles:state.accountProfiles||[]}
    })),
    recap:loadDashboardRecap,categoryIconName,goalIconName,
    bankMarkup:profile=>window.innerWidth<768?'':window.FinizeBank?.render(profile,{compact:true})||'',
    bindBank:(panel,profile)=>window.FinizeBank?.bind(panel,profile),
    settings:id=>withFinancialBook(()=>window.FinizeLiquidity.openSettings(id)),getMonth:getMonthFinancialResult,
    editAllowance:()=>withFinancialBook(openMonthlyAllowance),
    goalIcon:goalImageIcon,iconSvg,
    goalDetails:(owner,id,html,trigger)=>{
      const {modal}=u3AdminModal(html,'p3-favorite-detail',()=>trigger.focus({preventScroll:true}));
      const panel=modal.firstElementChild,edit=panel.querySelector('[data-edit-favorite]');
      panel.setAttribute('aria-labelledby','favoriteTitle');
      edit.hidden=!manageableGoalOwnerKeys().includes(owner);
      edit.onclick=()=>{
        modal.classList.remove('open','u3-admin-open');
        modal.innerHTML='';
        openMobileGoalEditor(owner,id);
      };
      const close=panel.querySelector('[data-u3-close]');
      panel.addEventListener('keydown',event=>{if(event.key==='Escape')close.click();});
      close.focus();
    },
    canOpenEvent:event=>dashboardPreview?.result.display?.[event.id]?.canOpen??(event.type==='bank'?Boolean(dashboardBankSource(event.sourceId)):!!event.planningSourceId&&event.month===getSelectedMonth()),
    openEvent:event=>withFinancialBook(()=>{
      document.getElementById('incomeEditModal')?.classList.remove('open','u3-admin-open');
      if(event.type==='bank'){const tx=dashboardBankSource(event.sourceId);if(tx)routeImportedTransactionEdit(tx);}
      else if(event.type==='fixed')u3OpenPlanning(state.accountProfiles.find(p=>p.id===event.accountProfileId)?.accountOwner||'gezamenlijk');
      else if(event.type==='income')u3OpenPlanning(state.accountProfiles.find(p=>p.id===event.accountProfileId)?.accountOwner||'gezamenlijk');
    }),navigate:tab=>{activeTab=tab;renderActiveTab();},
    modal:(html,onEvent,title='Vooruitblik',headerAction='')=>{const opened=u3AdminModal(`<div class="u3-admin-head"><div>${textSafe(title)}${headerAction}</div><button type="button" class="text-button" data-u3-close>Sluiten</button></div>`+html);opened.modal.querySelectorAll('[data-p3-event]').forEach(button=>button.onclick=()=>onEvent(button.dataset.p3Event,button));},
    summary:owner=>withConfirmedFinancialView(()=>{
      if(dashboardPreview)return dashboardPreview.result.summary;
      const r=calcScenario(state),month=getSelectedMonth();
      const budgets=resolveVariableBudgetsForMonth(state,month,owner);
      const budget=round2(budgets.reduce((sum,b)=>sum+(Number(b.bedrag)||0),0));
      const used=round2(budgets.reduce((sum,b)=>sum+sumTransactions(owner,b.post||b.categorie,month,b.id),0));
      const allowances=(owner==='gezamenlijk'?['dion','dara']:[owner]).map(person=>({name:ownerLabel(person),amount:r[person].zakgeld}));
      const goals=calcGroep(state.spaardoelen[owner]||[],owner==='gezamenlijk'?r.spaarpotDezeMaand:r[owner].beschikbaarVoorSparen,TODAY,owner==='gezamenlijk'?r.forecast.allowanceBasis.owners.gezamenlijk.allowance?.extraSaving:0).sort((a,b)=>Number(!!b.doel.favoriet)-Number(!!a.doel.favoriet));
      const incomeOverview=owner==='gezamenlijk'?dashboardIncomeBreakdown(month):
        canViewPersonalTab(owner)&&personalKpiVisible(owner,'income')?personalIncomeOverview(owner,r[owner].zakgeld,month):null;
      const income=incomeOverview?.total??null;
      const mobileIncome=incomeOverview?dashboardIncomeDisplay(incomeOverview,owner,month).total:null;
      const expenses=sumTransactionEffects(state,'realExpense',{month,account:owner});
      const mobileBudgets=dashboardBudgetUsage(state,month,owner,budgets);
      const division=allowanceDivision(state,month);
      const basis=r.forecast.allowanceBasis;
      const explanation=owner==='gezamenlijk' && currentBook()!=='personal' ? {
        month:monthLabel(month),division:{method:division.method,firstPercent:division.firstPercent},calculation:basis.calculation,
        editable:state.monthRecords?.[month]?.status!=='afgesloten',
        plan:basis.owners.gezamenlijk,total:basis.distributable,
        active:basis.activeMembers??2
      } : null;
      // Same active occurrences as fixedOccurrenceActuals, including manual payments.
      const paidFixed=selectTransactionProjections(state,{month,dimension:'fixed',account:owner})
        .filter(row=>row.fixedOccurrenceId)
        .map(row=>({id:row.fixedOccurrenceId,accountProfileId:row.transaction.accountProfileId}));
      return {income,mobileIncome,expenses,budget,used,mobileBudgets,allowances,explanation,paidFixed,retainedJointIncome:r.forecast.allowanceBasis.retainedJointIncome||0,allowanceDistribution:[r.dion.zakgeld,r.dara.zakgeld],goals};
    }),
    eventLabel:event=>{
      if(dashboardPreview)return dashboardPreview.result.display?.[event.id]?.label || 'Betaling';
      if(event.type==='allowance')return 'Zakgeld '+ownerLabel(event.person)+(event.amountCents>0?' ontvangen':' overboeken');
      if(event.type==='salary')return 'Salaris '+ownerLabel(event.person);
      if(event.type==='bank'){
        const mutation=dashboardBankSource(event.sourceId);
        return mutation?.bankOriginal?.description||mutation?.description||'Bankbetaling';
      }
      if(event.planningSourceId){
        const row=dashboardPlanningSource(event);
        return row?.post||row?.naam||row?.description||row?.categorie||'Geplande betaling';
      }
      return event.type==='internal-transfer'?'Interne overboeking':'Betaling';
    }
  });
  p3Dashboard.mount(root);
}
function transactionAddButton(owner, className='primary small'){
  if (owner === 'gezamenlijk') return `<button type="button" class="${className}" data-open-joint-transaction>+ Gezamenlijke uitgave</button>`;
  const name = ownerLabel(owner);
  return `<button type="button" class="${className}" data-open-personal-transaction="${attrSafe(owner)}">+ Uitgave van ${textSafe(name)}</button>`;
}
let accountTransactionPage=null;
function renderTransactionsTable(owner,transactions){
  const key=JSON.stringify([CloudAdapter.importScope(),owner,getSelectedMonth()]);
  const last=Math.max(0,Math.floor((transactions.length-1)/transactionPageSize)*transactionPageSize);
  const offset=accountTransactionPage?.key===key?Math.min(last,accountTransactionPage.offset):0;
  accountTransactionPage={key,offset};
  const rows = transactions.slice(offset,offset+transactionPageSize).map(tx=>{
    const {label,amount}=tx,index=label.indexOf(' – '),title=index<0?label:label.slice(0,index),detail=index<0?'':label.slice(index+3);
    return `<tr ${owner==='gezamenlijk'?'data-edit-joint-transaction':'data-edit-personal-transaction'}="${attrSafe(tx.id)}" data-owner="${attrSafe(owner)}" tabindex="0" aria-label="Transactie ${attrSafe(label)} bewerken">
      <td>${formatDateNL(tx.date)}</td>
      <td><span class="transaction-table-identity"><span class="transaction-overview-icon" aria-hidden="true">${iconSvg(categoryIconName(tx.category||''))}</span><span><strong>${textSafe(title)}</strong>${detail?`<small>${textSafe(detail)}</small>`:''}</span></span></td>
      <td class="num"><span class="${amount>0?'value pos':'value neg'}">${eur(amount)}</span></td>
      <td class="row-actions"><button class="danger-ghost" data-remove-transaction="${attrSafe(tx.id)}" title="${tx.source==='csv'?'Import beheren':'Verwijderen'}">×</button></td>
    </tr>`;}).join('');
  const emptyIcon = owner ? '⌘' : '▤';
  const emptyText = owner==='gezamenlijk' ? 'Gezamenlijke uitgaven verschijnen hier zodra je ze toevoegt.' : owner ? 'Je persoonlijke uitgaven verschijnen hier zodra je ze toevoegt.' : 'Toegevoegde uitgaven verschijnen hier.';
  const emptyRow = `<tr><td colspan="4" style="padding:0">${renderEmptyState(emptyIcon, 'Nog geen uitgaven deze maand', emptyText)}</td></tr>`;
  return `<div class="scroll-area large"><table>
    <thead><tr><th>Datum</th><th>Naam en omschrijving</th><th style="text-align:right">Bedrag</th><th></th></tr></thead>
    <tbody>${rows || emptyRow}</tbody>
  </table></div>
  ${last?transactionPageControls(offset,transactions.length,'data-account-month-page'):''}`;
}
function renderBudgetUsageList(owner,items){
  return `<div class="progress-list">${items.map(row=>{
    const budget = Number(row.bedrag)||0;
    const used = row.used;
    const status = budgetStatus(used, budget);
    const label=row.post || row.categorie || 'Budget';
    return `<button type="button" class="progress-item budget-usage-button" data-open-budget-transactions="${textSafe(label)}" data-budget-id="${textSafe(row.id||'')}" data-budget-owner="${owner}" aria-label="Open transacties voor ${textSafe(label)}">
      <div class="progress-top"><strong>${textSafe(row.post || row.categorie)}</strong><span><span class="neutral-amount">${eur(used)}</span> / <span class="neutral-amount">${eur(budget)}</span> <span class="status-badge ${status.cls}">${status.label}</span></span></div>
      <div class="progress-track"><div class="progress-fill ${status.cls}" style="width:${Math.max(0,Math.min(100, Math.round(status.ratio*100)))}%"></div></div>
    </button>`;
  }).join('') || '<p class="hint">Nog geen budgetten.</p>'}</div>`;
}
let projectedAccountMonth=null;
function eligibleAccountMonth(owner){
  if(owner==='gezamenlijk')return currentBook()!=='personal';
  return ['dion','dara'].includes(owner)&&canViewPersonalTab(owner)&&
    (!currentBook()||currentBook()==='personal'&&update6AccountContext().role===owner);
}
function projectedBookShell(month){
  return JSON.parse(JSON.stringify({
    ownerLabels:Object.fromEntries(U3_ACCOUNTS.map(owner=>[owner,ownerLabel(owner)])),
    knownYears:yearsWithMonthData(month),bankProfiles:state.accountProfiles||[]
  }));
}

function goalOverviewKey(store,month){
  return {scope:store.scope,accountProfileId:'',month,kind:'savings-goal',
    variant:JSON.stringify([localTransactionToday(),projectionAudience()])};
}

function accountMonthProjectionKey(store,owner,month){
  return {scope:store.scope,accountProfileId:'',month,kind:'account-month',
    variant:JSON.stringify([owner,localTransactionToday(),projectionAudience()])};
}
function accountMonthView(owner,imports){
  const month=getSelectedMonth();
  if(dashboardPreview&&projectedAccountMonth?.owner===owner&&projectedAccountMonth.month===month&&
    projectedAccountMonth.sha256===previewHeadHash())return projectedAccountMonth.view;
  const verified=DataAdapter.verifiedBase;
  const reusable=confirmedView?.verified===verified&&confirmedView?.state===state&&eligibleAccountMonth(owner);
  const sourceImports=imports??[...(window.FinizeUpdate4?.importStore?.bankReadCache?.values?.()||[])];
  const previous=reusable&&confirmedView.account;
  if(previous?.owner===owner&&previous.month===month&&previous.sha256===verified.sha256&&
     previous.imports.length===sourceImports.length&&previous.imports.every((batch,index)=>batch===sourceImports[index]))
    return previous.view;
  const joint=owner==='gezamenlijk',r=calcScenario(state,month),data=getMonthlyScenarioData()[owner];
  const {spaarpotDezeMaand,vasteLastenTotaal,overigeVasteLastenTotaal,variabelTotaal,variabelBudgetTotaal}=r;
  const scenario={spaarpotDezeMaand,allowance:joint?r.forecast.allowanceBasis.owners.gezamenlijk.allowance:undefined,vasteLastenTotaal,overigeVasteLastenTotaal,variabelTotaal,variabelBudgetTotaal,
    [owner]:r[owner],forecast:{owners:{gezamenlijk:{available:r.forecast.owners.gezamenlijk.available}}}};
  const importMap=new Map(sourceImports.map(batch=>[batch.id,batch]));
  const transactions=accountTransactionPages(owner,month,sourceImports).slice(0).map(row=>transactionRowView(row,importMap));
  const view={scenario,data,transactions,expenses:sumTransactionEffects(state,'realExpense',{month,account:owner}),
    income:joint?dashboardIncomeBreakdown(month):personalIncomeOverview(owner,r[owner].zakgeld),
    baseIncome:joint?0:getMonthlyBaseIncome(owner),refunds:joint?0:sumVasteTeruggaven(owner),
    totalIncome:joint?0:getTotalMonthlyIncome(owner),goals:state.spaardoelen[owner]||[],
    fixedPaid:fixedPaymentTotal(owner),fixedRows:fixedRowsForMonth(owner),
    mobileBudgets:mobileBudgetUsage(owner,data),desktopBudgets:(data.variabel||[]).filter(row=>row.post||row.bedrag)
      .map(row=>({...row,used:sumTransactions(owner,row.post,month,row.id)})),
    missingAllowance:currentBook()==='personal'&&Boolean(activeAuthSession.assignment.householdId)&&!jointBudgetForAllowance};
  if(reusable)confirmedView.account={owner,month,view,sha256:verified.sha256,imports:sourceImports};
  return view;
}
async function saveAccountMonthView(owner,month,verified,sourceBasis=null,householdProof=null){
  const store=DataAdapter.store(),key=accountMonthProjectionKey(store,owner,month);
  if(verified?.store!==store||verified.state!==committedStateSnapshot||state.__finizePartialHistory)return;
  const cached=await store.projections.readProjection(key);
  if(cached.status==='verified'&&cached.basis.sha256===verified.sha256&&await matchesDashboardHouseholdBasis(cached.result))return;
  const household=allowanceHouseholdStore();
  const [source,householdBasis]=await Promise.all([
    sourceBasis??store.projections.readSourceImports(),householdProof??(household&&verifiedHouseholdBasis(household))
  ]);
  if(verified!==DataAdapter.verifiedBase||DataAdapter.store()!==store||getSelectedMonth()!==month||
      !eligibleAccountMonth(owner)||source.basis?.sha256!==verified.sha256||
      household&&(!householdBasis||householdBasis.sha256!==jointAllowanceHash))return;
  const view=JSON.parse(JSON.stringify(withConfirmedFinancialView(()=>accountMonthView(owner,source.imports))));
  const shell=projectedBookShell(month);
  await store.projections.saveProjection({key,result:{owner,month,view,householdBasis,shell},importBasis:source.importBasis,
    filters:[{collection:'*',standaloneExpense:{months:[month],alwaysVisibleYears:[month.slice(0,4),monthKey().slice(0,4)]}}]},source.basis);
}
async function readAccountMonthView(owner,month){
  const preview=dashboardPreview,store=DataAdapter.store();
  if(!preview||!eligibleAccountMonth(owner))return null;
  const hash=previewHeadHash();
  const {status,basis,result}=await store.projections.readProjection(accountMonthProjectionKey(store,owner,month));
  if(status!=='verified'||basis.sha256!==hash||result.owner!==owner||result.month!==month||
      result.view.transactions.some(row=>row.pending===undefined)||!await matchesDashboardHouseholdBasis(result))return null;
  await loadGoalViewImages({groups:[{goals:result.view.goals}]}).catch(()=>{});
  return dashboardPreview===preview&&store===DataAdapter.store()&&hash===previewHeadHash()?result:null;
}

function unchangedLegacyIncome(settings,month,oldTransactions,nextTransactions){
  return U3_ACCOUNTS.every(person=>
    unmatchedMonthlyRefundTotal(settings,person,month,oldTransactions)===
      unmatchedMonthlyRefundTotal(settings,person,month,nextTransactions)&&
    representedFixedRefund(settings,person,month,oldTransactions)===
      representedFixedRefund(settings,person,month,nextTransactions));
}

function updateAccountMonthExpense(previous,result){
  return withRenderTransactionProjections(()=>updateAccountMonthView(previous,result));
}

function canAdvanceAccountMonthForExpense(month,existing,value){
  const years=new Set([month.slice(0,4),monthKey().slice(0,4)]);
  return [existing,value].every(row=>!row||years.has(getTransactionDate(row).slice(0,4)));
}

function updateAccountMonthView(previous,{settings,existing,value,receipt}){
  const {owner,month,view}=previous;
  const before={...settings,transactions:existing?[existing]:[]};
  const after={...settings,transactions:value?[value]:[]};
  const oldTransactions=selectActiveTransactions(before,{month}),nextTransactions=selectActiveTransactions(after,{month});
  if(!unchangedLegacyIncome(settings,month,oldTransactions,nextTransactions))return null;
  const entries=source=>administrativeBankTransactionPages(source,{month,account:owner}).slice(0);
  const oldRow=entries(before)[0],nextRow=entries(after)[0];
  const transactions=view.transactions.slice();
  const index=transactions.findIndex(row=>row.id===(existing||value).id);
  if(Boolean(oldRow)!==(index>=0))return null;
  if(oldRow?.date===nextRow?.date){
    if(nextRow)transactions[index]=transactionRowView(nextRow,undefined,after);
  }else{
    if(index>=0)transactions.splice(index,1);
    if(nextRow){
      // Canonical additions are appended. A moved row with ties needs the original order.
      if(existing&&transactions.some(row=>row.date===nextRow.date))return null;
      const next=transactions.findIndex(row=>row.date.localeCompare(nextRow.date)<0);
      transactions.splice(next<0?transactions.length:next,0,transactionRowView(nextRow,undefined,after));
    }
  }
  const real=source=>sumTransactionEffects(source,'realExpense',{month,account:owner});
  const used=round2(sumTransactions(owner,null,month,'',after)-sumTransactions(owner,null,month,'',before));
  const budgets=(rows,field,actual)=>rows.map(row=>{
    const amount=source=>actual(row,source);
    return {...row,[field]:round2(row[field]+amount(after)-amount(before))};
  });
  const rows=budgets(view.mobileBudgets.rows,'amount',(row,source)=>budgetActual(source,month,owner,row.label,row.id));
  const usedDelta=rows.reduce((sum,row,i)=>sum+row.amount-view.mobileBudgets.rows[i].amount,0);
  const scenario={...view.scenario};
  const variableBurden=source=>selectTransactionProjections(source,{month,owner}).reduce((sum,row)=>
    sum+forecastVariableExpense(row),0);
  const availableDelta=round2(variableBurden(before)-variableBurden(after));
  if(owner==='gezamenlijk'){
    scenario.variabelTotaal=round2(scenario.variabelTotaal+used);
    const joint=scenario.forecast.owners.gezamenlijk;
    scenario.forecast={owners:{gezamenlijk:{available:round2(joint.available+availableDelta)}}};
  }else{
    const person=scenario[owner];
    scenario[owner]={...person,variabeleUitgaven:round2(person.variabeleUitgaven+used),
      available:round2(person.available+availableDelta)};
  }
  return {...previous,sha256:receipt.sha256,view:{...view,scenario,transactions,
    expenses:round2(view.expenses+real(after)-real(before)),
    mobileBudgets:{rows,uncategorized:round2(view.mobileBudgets.uncategorized+used-usedDelta)},
    desktopBudgets:budgets(view.desktopBudgets,'used',(row,source)=>sumTransactions(owner,row.post,month,row.id,source))}};
}

function renderFixedCategoryRows(data,total,{cap=false}={}){
  const fixedByCategory = {};
  (data?.vasteLasten || []).forEach(row=>{
    const category = normalizeCategoryName(row.categorie);
    fixedByCategory[category] = round2((fixedByCategory[category] || 0) + effectiveBedrag(row));
  });

  return Object.entries(fixedByCategory)
    .sort((a,b)=>b[1]-a[1])
    .map(([category, amount])=>{
      const ratio = total > 0 ? (cap?Math.min(1,amount/total):amount/total) : 0;
      return `<div class="progress-item">
        <div class="progress-item-icon tone-green">${iconSvg(jointFixedCategoryIconName(category))}</div>
        <div class="progress-top"><strong>${textSafe(category)}</strong><span>${eur(amount)} · ${pct(ratio)}</span></div>
        <div class="progress-track"><div class="progress-fill" style="width:${Math.round(ratio*100)}%"></div></div>
      </div>`;
    }).join('');
}

function renderFixedCostsOverviewCard(owner,data,total){
  const rows=renderFixedCategoryRows(data,total,{cap:true});
  return `<div class="card span-12 u5-fixed-costs-overview">
    ${renderJointFixedCostsCardHead(owner, {planning:true})}
    <div class="u5-fixed-costs-overview-list">${rows || '<p class="hint">Nog geen vaste lasten.</p>'}</div>
  </div>`;
}


/* ---------- gezamenlijk / dion / dara ---------- */
function mobileBudgetRows(source,month,owner,items){
  const joint=owner==='gezamenlijk',budgets=new Map();
  for(const row of items||[]){
    const label=String(row.post||row.categorie||'').trim();
    if(!label&&(!joint||!Number(row.bedrag)))continue;
    const key=row.id||label.toLocaleLowerCase(),previous=budgets.get(key);
    budgets.set(key,{id:row.id,label:label||'Budget',
      budget:joint?round2((previous?.budget||0)+(Number(row.bedrag)||0)):Number(row.bedrag)||0});
  }
  return [...budgets.values()].map(row=>({...row,amount:budgetActual(source,month,owner,row.label,row.id)}));
}

function mobileBudgetUsage(owner,data){
  const rows=mobileBudgetRows(state,getSelectedMonth(),owner,data?.variabel);
  return {rows,uncategorized:round2(sumTransactions(owner)-rows.reduce((sum,row)=>sum+row.amount,0))};
}

function dashboardBudgetUsage(source,month,owner,items){
  const rows=mobileBudgetRows(source,month,owner,items);
  const category='Ongecategoriseerd',key=budgetNameKey(category);
  if(rows.some(row=>budgetNameKey(row.label)===key))return {rows};
  const matches=categoryProcessingDetails(source,month,owner,{budgetOnly:true})
    .filter(tx=>budgetNameKey(tx.category)===key&&budgetAssignmentMatches(source,month,owner,tx,category));
  return {rows,unassignedAmount:matches.length?round2(matches.reduce((sum,tx)=>sum+tx.displayImpact,0)):null};
}

function update6AccountContext(){
  const auth = globalThis.FinizeAuth;
  const role = auth?.enabled ? (currentBook()==='personal' ? (dashboardPreview?.result.profile.accountOwner || state?.meta?.personalRole || 'dion') : auth.assignment?.role) : '';
  const otherRole = role === 'dion' ? 'dara' : role === 'dara' ? 'dion' : '';
  const members = auth?.householdMembers || [];
  return {
    enabled:!!role,
    role,
    otherRole,
    profile:auth?.profile || null,
    otherProfile:members.find(member=>currentBook()?member.uid!==auth?.user?.uid:member.role===otherRole) || null
  };
}

function canViewPersonalTab(owner){
  const context = update6AccountContext();
  if (!context.enabled || owner === context.role) return true;
  return owner === context.otherRole && context.otherProfile?.sharePersonalTab === true;
}

function isReadOnlyPersonalTab(owner){
  const context = update6AccountContext();
  return context.enabled && ['dion','dara'].includes(owner) && owner !== context.role;
}

function financialPeople(){
  if(currentBook()==='personal')return [update6AccountContext().role];
  if(currentBook()==='household')return globalThis.FinizeAuth.householdMembers.map(member=>member.role);
  return ['dion','dara'];
}
function visibleGoalOwnerKeys(){
  if(currentBook()==='personal')return [update6AccountContext().role];
  if(currentBook()==='household')return ['gezamenlijk'];
  const context=update6AccountContext();
  return context.enabled ? ['gezamenlijk',context.role] : ['gezamenlijk','dion','dara'];
}

function manageableGoalOwnerKeys(){
  return visibleGoalOwnerKeys();
}

function goalViewGroups(){
  if(dashboardPreview?.result.goalView)return dashboardPreview.result.goalView.groups;
  const result=calcScenario(state);
  return visibleGoalOwnerKeys().map(owner=>({owner,label:ownerLabel(owner),
    pot:owner==='gezamenlijk'?result.spaarpotDezeMaand:result[owner].beschikbaarVoorSparen,
    allowance:owner==='gezamenlijk'?result.forecast.allowanceBasis.owners.gezamenlijk.allowance:undefined,
    goals:state.spaardoelen[owner]||[]}));
}
function goalViewHistory(){
  return dashboardPreview?.result.goalView?.history??state.spaardoelGeschiedenis??{};
}
function goalsForView(owner){
  return dashboardPreview?.result.goalView
    ?dashboardPreview.result.goalView.groups.find(group=>group.owner===owner)?.goals??[]
    :state.spaardoelen?.[owner]??[];
}
async function loadGoalViewImages(view){
  const keys=new Set(view.groups.flatMap(group=>group.goals.map(goal=>GoalImageStore.keyFromRef(goal.afbeelding))).filter(Boolean));
  await Promise.all([...keys].map(key=>GoalImageStore.get(key)));
}

function personalKpiVisible(owner,kpiId){
  const context = update6AccountContext();
  if (!context.enabled || owner === context.role) return true;
  return !((context.otherProfile?.hiddenKpis || []).includes(kpiId));
}

function configureUpdate6Navigation(){
  const context = update6AccountContext();
  document.querySelectorAll('[data-update6-nav][data-tab="settings"]').forEach(button=>button.hidden=false);
  if (!context.enabled){applyFinizeIconSystem();return;}
  document.querySelectorAll('[data-update6-nav]').forEach(button=>button.hidden=false);
  document.querySelectorAll('.v4-sidebar .tab-btn[data-tab="data"]').forEach(button=>button.hidden=true);
  document.querySelectorAll('.v4-sidebar .tab-btn[data-tab="dion"],.v4-sidebar .tab-btn[data-tab="dara"]').forEach(button=>{
    const owner=button.dataset.tab;
    button.hidden=owner!==context.role&&!canViewPersonalTab(owner);
    const label=button.querySelector('.u5-nav-label');
    if(label)label.textContent=ownerLabel(owner)+(owner===context.role?' (jij)':'');
  });
  if(currentBook()){
    const assignment=activeAuthSession.assignment;
    document.querySelectorAll('[data-tab="gezamenlijk"]').forEach(button=>button.hidden=!assignment.householdId);
    document.querySelectorAll('[data-tab="dion"],[data-tab="dara"]').forEach(button=>{
      button.hidden=button.dataset.tab!==context.role && !(button.closest('.v4-sidebar') && canViewPersonalTab(button.dataset.tab));
      if(!button.hidden){
        const label=button.querySelector('.u5-nav-label,.v4-bottom-label,span:last-child');
        if(label)label.textContent=button.dataset.tab===context.role?assignment.displayName:context.otherProfile.displayName;
      }
    });
  }
  applyFinizeIconSystem();
}

async function renderSharedPersonalTab(tab){
  const root=document.getElementById('tab-'+tab);
  const context=update6AccountContext(), month=getSelectedMonth();
  const section=document.createElement('section');
  section.className='card';section.setAttribute('aria-live','polite');
  root.replaceChildren(section);
  section.innerHTML='<p class="loading-skeleton">Gedeeld overzicht laden…</p>';
  try{
    const {view}=await globalThis.FinizeAuth.household('sharedMonth',{month});
    if(!section.isConnected)return;
    if(!view){section.textContent='Voor deze maand zijn nog geen gegevens gesynchroniseerd.';return;}
    const titles={income:'Totaal inkomen',fixed:'Vaste lasten',remaining:'Over deze maand',used:'Variabel gebruikt'};
    const numberRows=Object.entries(titles).filter(([key])=>Object.hasOwn(view,key)).map(([key,label])=>[label,eur(view[key])]);
    const detail=(title,rows)=>rows?.length?'<h3>'+title+'</h3><dl class="u6-settings-list">'+rows.map(([label,value])=>'<div><dt>'+textSafe(label)+'</dt><dd>'+textSafe(value)+'</dd></div>').join('')+'</dl>':'';
    section.innerHTML='<h2>'+textSafe(context.otherProfile.displayName)+'</h2><p>Gedeeld overzicht · alleen-lezen · '+textSafe(monthLabel(month))+'</p>'
      +detail('Maandoverzicht',numberRows)+detail('Budgetten',view.budgets?.map(r=>[r.name,eur(r.amount)]))
      +detail('Uitgaven',view.expenses?.map(r=>[r.name,eur(r.amount)]))+detail('Spaardoelen',view.goals.map(r=>[r.name,eur(r.saved)+' / '+eur(r.target)]));
  }catch(error){section.classList.add('feedback');section.dataset.tone='danger';section.setAttribute('role','alert');section.textContent=error.message;}
}

function applyReadOnlyPersonalTab(root,owner){
  if (!isReadOnlyPersonalTab(owner)) return;
  const name=ownerLabel(owner);
  root.insertAdjacentHTML('afterbegin',`<div class="u6-readonly-banner" role="status">${iconSvg('lock')}<span><strong>Gedeeld door ${textSafe(name)}</strong><small>Dit overzicht is alleen-lezen. Verborgen onderdelen worden niet getoond.</small></span></div>`);
  root.querySelectorAll('button,input,select,textarea').forEach(control=>{
    control.disabled=true;
    control.setAttribute('aria-disabled','true');
  });
}

const desktopAccountParts=new WeakMap();
function renderPersonOrJoint(tabId, key, label, sameView){
  label=textSafe(label);
  if (key !== 'gezamenlijk' && !canViewPersonalTab(key)){
    activeTab='settings';
    renderSettings();
    return;
  }
  const view=accountMonthView(key),r=view.scenario;
  const isJoint = key === 'gezamenlijk';
  const data = view.data;
  const rr = isJoint ? null : r[key];
  const basisInkomen = view.baseIncome;
  const vasteTeruggaven = view.refunds;
  const totaalInkomen = view.totalIncome;
  const personalIncome = isJoint?null:view.income;
  const pageGreeting = isJoint
    ? 'Samen houden jullie grip op deze maand.'
    : `Jouw maand, jouw keuzes — zo sta je ervoor, ${label}.`;

  const spaarpotVoorGroep = isJoint ? r.spaarpotDezeMaand : rr.beschikbaarVoorSparen;
  const doelenVoorGroep = view.goals;
  const hypotheekCard = '';
  const transactionCard = `
    <div class="card card-scroll span-7">
      <div class="card-head"><h2>${isJoint?'Gezamenlijke transacties':'Persoonlijke uitgaven'} — ${monthLabel(getSelectedMonth())}</h2>${transactionAddButton(key)}</div>
      <button type="button" class="ghost small" data-all-transactions="${attrSafe(key)}">Alle transacties bekijken</button>
      ${renderTransactionsTable(key,view.transactions)}
      <div class="card-total"><span>Totaal uitgaven</span><span class="value neg">${eur(view.expenses)}</span></div>
    </div>`;

  const variableBudget = isJoint ? r.variabelBudgetTotaal : sumBedrag(data.variabel || []);
  const variableUsed = isJoint ? r.variabelTotaal : rr.variabeleUitgaven;
  const variablePct = variableBudget > 0 ? Math.min(100, Math.round((variableUsed / variableBudget) * 100)) : 0;
  const jointIncome = isJoint?view.income:null;
  const jointVisibleIncome = isJoint ? jointIncome.total : 0;
  const remainingThisMonth = isJoint?r.forecast.owners[key].available:personalMonthRemaining({income:personalIncome.total,fixed:rr.persoonlijkeVasteLasten,usedBudget:rr.variabeleUitgaven});

  const jointKpis = isJoint ? `
    <div class="overview-kpi-row">
      ${renderIconKpi('€','green','Totaal gezamenlijk inkomen', eur(jointVisibleIncome), renderIncomeSources(jointIncome)+'<button type="button" class="ghost small" data-open-income-overview="gezamenlijk">Inkomensoverzicht</button>', {valueClass:jointVisibleIncome<0?'value neg':'value pos'})}
      ${renderIconKpi('▤','blue','Vaste lasten totaal', fixedPaymentKpi('gezamenlijk',view.fixedPaid), 'Klik om te wijzigen', {valueClass:'value neg', openFixedOwner:'gezamenlijk'})}
      ${renderIconKpi('◎','green','Over deze maand', eur(remainingThisMonth), '', {valueClass:remainingThisMonth<0?'value neg':'value pos'})}
      ${renderIconKpi('▥','blue','Variabel gebruikt', `${eur(variableUsed)} / ${eur(variableBudget)}`, `<span class="overview-budget-track" style="--used-pct:${variablePct}%"></span>`)}
    </div>` : '';
  const personalKpis = !isJoint ? `
    <div class="overview-kpi-row">
      ${personalKpiVisible(key,'income')?renderIconKpi('€','green','Totaal inkomen', eur(personalIncome.total), renderPersonalIncomeSources(personalIncome,key)+(currentBook()==='personal'?'<button type="button" class="ghost small" data-open-income-overview="'+key+'">Inkomensoverzicht</button>':''), {valueClass:personalIncome.total<0?'value neg':'value pos',kpiId:'income'}):''}
      ${personalKpiVisible(key,'fixed')?renderIconKpi('▤','blue','Vaste lasten', fixedPaymentKpi(key,view.fixedPaid), 'Klik om te wijzigen', {valueClass: rr.persoonlijkeVasteLasten>0?'value neg':'value pos', openFixedOwner:key,kpiId:'fixed'}):''}
      ${personalKpiVisible(key,'saving')?renderIconKpi('◎','green','Over deze maand', eur(remainingThisMonth), 'Inkomen en teruggaven − vaste lasten − gebruikt budget', {valueClass:remainingThisMonth<0?'value neg':'value pos',kpiId:'saving'}):''}
      ${personalKpiVisible(key,'variable')?renderIconKpi('▥','blue','Variabel gebruikt', `${eur(variableUsed)} / ${eur(variableBudget)}`, `<span class="overview-budget-track" style="--used-pct:${variablePct}%"></span>`,{kpiId:'variable'}):''}
    </div>` : '';
  const incomeManage = !isJoint ? `
    <div class="card">
      <div class="card-head"><h2>Inkomen</h2><button type="button" class="ghost small" data-income-edit="${key}" data-income-label="${textSafe(label)}">Bewerken</button></div>
      <div class="summary-list">
        <div class="summary-line"><span>Standaardsalaris</span><strong class="value pos">${eur(basisInkomen)}</strong></div>
        <div class="summary-line"><span>Standaardteruggave</span><strong class="value pos">${eur(vasteTeruggaven)}</strong></div>
        <div class="summary-line"><span>${currentBook()==='personal'?'Totaal naar persoonlijke rekening':'Totaal naar gezamenlijke rekening'}</span><strong class="value pos">${eur(totaalInkomen)}</strong></div>
      </div>
      <p class="hint">CSV-inkomsten en maandafwijkingen houden hun bestaande voorrang.</p>
    </div>` : '';
  const root=document.getElementById(tabId),template=document.createElement('template');
  template.innerHTML = isJoint ? `
    ${renderPageHeading(`Gezamenlijk overzicht — ${monthLabel(getSelectedMonth())}`, pageGreeting)}
    ${jointKpis}
    <div class="dashboard-grid u5-joint-activity-row">
      <div class="card span-5 u5-joint-budget-card"><div class="card-head"><h2>Budgetgebruik deze maand</h2><button type="button" class="ghost small" data-open-owner-variable="gezamenlijk" aria-label="Gezamenlijke maandbudgetten wijzigen">Bewerken</button></div>${renderBudgetUsageList(key,view.desktopBudgets)}</div>
      ${transactionCard}
    </div>
    <div class="dashboard-grid">
      ${renderFixedCostsOverviewCard(key, data, r.vasteLastenTotaal)}
    </div>
    <div class="dashboard-grid">
      ${renderDesktopGoalsPreview(doelenVoorGroep, spaarpotVoorGroep, key,r.allowance?.extraSaving)}
    </div>
    <div class="manage-stack">
      ${hypotheekCard ? renderManageSection('Beheer hypotheek', hypotheekCard, false) : ''}
    </div>
  ` : `
    ${renderPageHeading(`${label} overzicht — ${monthLabel(getSelectedMonth())}`, pageGreeting)}
    ${personalKpis}
    ${view.missingAllowance?'<p class="hint">Synchroniseer om het geplande zakgeld te laden.</p>':''}
    <div class="dashboard-grid u5-joint-activity-row">
      <div class="card span-5 u5-joint-budget-card"><div class="card-head"><h2>Budgetgebruik deze maand</h2><button type="button" class="ghost small" data-open-owner-variable="${key}" aria-label="Maandbudgetten van ${textSafe(label)} wijzigen">Bewerken</button></div>${renderBudgetUsageList(key,view.desktopBudgets)}</div>
      ${transactionCard}
    </div>
    <div class="dashboard-grid">
      ${renderFixedCostsOverviewCard(key, data, rr.persoonlijkeVasteLasten)}
    </div>
    <div class="dashboard-grid">
      ${renderDesktopGoalsPreview(doelenVoorGroep, spaarpotVoorGroep, key,r.allowance?.extraSaving)}
    </div>
    <div class="manage-stack">
      ${renderManageSection('Inkomen en vaste teruggaven', incomeManage, false)}
    </div>
  `;
  const nodes=[...template.content.children].flatMap(node=>
    node.matches('.u5-joint-activity-row')?[...node.children]:[node]);
  const parts=nodes.map(node=>({node,markup:node.outerHTML}));
  const previous=desktopAccountParts.get(root),readOnly=isReadOnlyPersonalTab(key);
  if(sameView&&!readOnly&&parts.length===previous?.length&&previous.every(({node})=>node.isConnected)){
    const changed=[];
    for(let i=0;i<parts.length;i++){
      const current=previous[i],incoming=parts[i];
      if(current.markup===incoming.markup){parts[i]=current;continue;}
      const scroll=current.node.querySelector('.scroll-area')?.scrollTop;
      current.node.replaceWith(incoming.node);
      if(scroll) {
        const area=incoming.node.querySelector('.scroll-area');
        if(area)area.scrollTop=scroll;
      }
      changed.push(incoming.node);
    }
    desktopAccountParts.set(root,parts);
    return changed;
  }
  root.replaceChildren(template.content);
  if(readOnly)desktopAccountParts.delete(root);
  else desktopAccountParts.set(root,parts);
  applyReadOnlyPersonalTab(root,key);
}

/* ---------- spaardoelen-tab ---------- */
function goalChildRows(goal){
  const active=u2ActiveChild(goal);
  const children=goal.subdoelen.map(child=>{
    const target=Math.max(0,Number(child.doelbedrag)||0);
    const saved=Math.min(target,Math.max(0,Number(child.gespaard)||0));
    const progress=target>0?Math.min(100,Math.round(saved/target*100)):0;
    const stateClass=child.voltooid?'done':active?.id===child.id?'active':'';
    return `<div class="u2-accordion-child ${stateClass}"><strong>${textSafe(child.naam||'Subdoel')}${window.innerWidth<768&&child.gekocht?' · Gekocht':''}</strong><span>${eur(saved)} / ${eur(target)}${saved>target?` · Extra ${eur(saved-target)}`:''}</span><div class="progress-track"><div class="progress-fill" style="width:${progress}%"></div></div></div>`;
  }).join('');
  return children;
}
function renderMobileGoalRow(item, owner){
  const goal = item.doel;
  const target = Number(goal.doelbedrag)||0;
  const saved = Number(goal.algespaard)||0;
  const progress = Math.min(100, Math.round((item.voortgang||0)*100));
  const goalImage = safeImageUrl(goalImageSource(goal));
  const imageStyle = goalImage ? ` style="background-image:url('${goalImage}')"` : '';
  const iconToneClass = goalImage ? '' : ` tone-${owner === 'gezamenlijk' ? 'green' : owner}`;
  const row = `<div class="mobile-goal-row"><span class="mobile-goal-icon${iconToneClass}${goalImage ? ' has-image' : ''}"${imageStyle}>${goalImage ? '' : goalIcon(goal)}</span><div class="mobile-goal-main"><strong>${textSafe(goal.naam || 'Spaardoel')}</strong><span>${eur(saved)} van ${eur(target)}</span><div class="progress-track"><div class="progress-fill" style="width:${progress}%"></div></div><em class="mobile-goal-needed">Nodig p/m: ${item.benodigdPerMaand === null ? '—' : eur(item.benodigdPerMaand)}</em>${goalMonthlyInlegText(item)}<em>Doel: ${goal.doeldatum ? formatDateNL(goal.doeldatum) : 'Geen einddatum'}</em></div><div class="mobile-goal-side"><b>${progress}%</b><button type="button" class="ghost small" data-open-goal-editor="${owner}:${textSafe(goal.id)}">Bekijk doel</button></div></div>`;
  if(!goal.subdoelen?.length) return row;
  const children=goalChildRows(goal);
  const body=`<div class="u2-accordion-body">${children}<button type="button" class="ghost small u2-accordion-edit" data-open-goal-editor="${owner}:${textSafe(goal.id)}">Subdoelen beheren</button></div>`;
  return `<details class="u2-goal-accordion"><summary>${row}</summary>${body}</details>`;
}
function renderMobileGoalGroup(group,useMobileDesign){
  const processed=u2IsProcessed(group.key);
  const pot=Math.max(0,Number(group.pot)||0);
  const rows=group.items.map(item=>useMobileDesign?renderMobileVisualGoal(item,group.key):renderMobileGoalRow(item,group.key)).join('');
  return `<section class="mobile-goal-section" data-goal-owner="${group.key}"><h2>${group.label}</h2><div class="u2-inline-actions"><span>Spaarpot ${monthLabel(getSelectedMonth())}: ${eur(pot)}</span><button type="button" class="ghost small" data-u2-process-owner="${group.key}" ${processed?'disabled':''}>${processed?'Maand verwerkt':'Spaarpot verwerken'}</button></div><div class="card mobile-goal-list">${rows||renderEmptyState(iconSvg('target'),'Nog geen spaardoelen.','')}</div></section>`;
}
function goalEditorGroup(owner){
  if(dashboardPreview?.result.goalView&&dashboardPreview.month===getSelectedMonth()&&
    (!dashboardPreview.accountChangeHash||dashboardPreview.goalViewVerified))
    return dashboardPreview.result.goalView.groups.find(group=>group.owner===owner);
  if(dashboardPreview){
    const previous=projectedAccountMonth;
    if(previous?.owner!==owner||previous.month!==getSelectedMonth()||previous.sha256!==previewHeadHash())return null;
    const {scenario,goals}=previous.view;
    return {goals,allowance:scenario.allowance,pot:owner==='gezamenlijk'?scenario.spaarpotDezeMaand:scenario[owner].beschikbaarVoorSparen};
  }
  return goalViewGroups().find(group=>group.owner===owner);
}

function openMobileGoalEditor(owner,id,newGoal){
  if(!manageableGoalOwnerKeys().includes(owner))return;
  const group=goalEditorGroup(owner);
  if(!group&&dashboardPreview)return withFinancialBook(()=>openMobileGoalEditor(owner,id,newGoal));
  const index=newGoal?group?.goals.length??-1:group?.goals.findIndex(goal=>goal.id===id)??-1;
  if(index<0)return;
  const goal=newGoal||group.goals[index],preview=dashboardPreview,scope=activeStorageKeys()?.state;
  const original=preview&&!newGoal&&JSON.stringify(goal);
  const verifyGoalEdit=async()=>{
    if(preview)await ensureFinancialBook();
    if(scope!==activeStorageKeys()?.state||original&&
      JSON.stringify(state.spaardoelen[owner]?.find(item=>item.id===id))!==original)
      throw new Error('Het spaardoel is intussen gewijzigd. Open het opnieuw om de actuele stand te bekijken.');
  };
  const modal = document.getElementById('incomeEditModal');
  modal.finizeGoalEdit=null;
  modal.goalDraft=null;
  const name = ownerLabel(owner);
  modal.innerHTML = `<div class="modal goal-detail-editor"><div class="joint-variable-editor-header"><div><div class="section-kicker">${name} · ${monthLabel(getSelectedMonth())}</div><h2>Spaardoel bewerken</h2></div><button type="button" class="text-button" data-close-goal-editor>Sluiten</button></div><div class="modal-grid"><label class="full">Naam<input id="goalEditName" type="text" value="${textSafe(goal.naam || '')}"></label><label>Al gespaard<span class="field-unit" data-unit="€"><input id="goalEditSaved" type="number" step="0.01" inputmode="decimal" value="${Number(goal.algespaard)||0}"></span></label><label>Doelbedrag<span class="field-unit" data-unit="€"><input id="goalEditTarget" type="number" step="0.01" inputmode="decimal" value="${Number(goal.doelbedrag)||0}"></span></label><label>Doeldatum<input id="goalEditDate" type="date" value="${textSafe(goal.doeldatum || '')}"></label><label>Vaste inleg p/m<span class="field-unit" data-unit="€"><input id="goalEditMonthly" type="number" step="0.01" inputmode="decimal" value="${Number(goal.vasteInleg)||0}"></span></label><label class="choice-card goal-editor-fixed-only"><input id="goalEditFixedOnly" type="checkbox" ${goal.vastBedrag?'checked':''}><span>Alleen vaste inleg — niet meedoen met verdeling naar rato</span></label><label>Rendement<span class="field-unit" data-unit="%"><input id="goalEditReturn" type="number" step="0.01" inputmode="decimal" value="${Math.round((Number(goal.rendement)||0)*10000)/100}"></span></label><label>Periode<select id="goalEditPeriod"><option value="jaarlijks" ${goal.rendementPeriode !== 'maandelijks'?'selected':''}>Jaarlijks</option><option value="maandelijks" ${goal.rendementPeriode === 'maandelijks'?'selected':''}>Maandelijks</option></select></label><label class="full goal-editor-favorite"><input id="goalEditFavorite" type="checkbox" ${goal.favoriet?'checked':''}> Favoriet doel</label><section class="goal-calculation-card" id="goalEditCalculation"></section></div><div class="modal-actions"><button type="button" class="danger-ghost" id="goalEditDelete">Verwijderen</button><button type="button" class="primary" id="goalEditSave">Opslaan</button></div></div>`;
  modal.classList.add('open','goal-detail-editor-open');
  let goalImageData = String(goalImageSource(goal) || '');
  const imageField = document.createElement('label');
  imageField.className = 'full goal-image-field';
  goalImageData=safeImageUrl(goalImageData);
  imageField.innerHTML = `<span>Afbeelding</span><div class="goal-image-preview" ${goalImageData ? `style="background-image:url('${goalImageData}')"` : ''}>${goalImageData ? '' : 'Geen afbeelding'}</div><input type="file" accept="image/*" id="goalEditImage"><small class="goal-image-status" id="goalEditImageStatus">Afbeeldingen worden automatisch verkleind voor betrouwbare opslag.</small><button type="button" class="danger-ghost small" id="goalEditImageRemove" ${goalImageData ? '' : 'disabled'}>Afbeelding verwijderen</button>`;
  modal.querySelector('.modal-grid').appendChild(imageField);
  const imagePreview = imageField.querySelector('.goal-image-preview');
  const imageInput = imageField.querySelector('#goalEditImage');
  const imageStatus = imageField.querySelector('#goalEditImageStatus');
  const saveButton = modal.querySelector('#goalEditSave');
  let imageProcessing = false;
  imageInput.addEventListener('change',async event=>{
    const file=event.target.files?.[0]; if(!file)return;
    imageProcessing=true; saveButton.disabled=true; imageStatus.textContent='Afbeelding verwerken…';
    try{
      goalImageData=await compressGoalImage(file);
      goalImageData=safeImageUrl(goalImageData);
      imagePreview.style.backgroundImage=goalImageData?`url('${goalImageData}')`:''; imagePreview.textContent='';
      imageField.querySelector('#goalEditImageRemove').disabled=false;
      imageStatus.textContent=`Klaar · ${Math.max(1,Math.round(dataUrlByteSize(goalImageData)/1024))} kB`;
    }catch(error){ event.target.value=''; imageStatus.textContent=''; reportFieldError(imageInput,error?.message || 'Afbeelding verwerken mislukt.'); }
    finally{ imageProcessing=false; saveButton.disabled=false; }
  });
  imageField.querySelector('#goalEditImageRemove').addEventListener('click',()=>{goalImageData='';imagePreview.style.backgroundImage='';imagePreview.textContent='Geen afbeelding';imageInput.value='';imageInput.dispatchEvent(new Event('input',{bubbles:true}));imageStatus.textContent='Afbeelding verwijderd. Sla het doel op om dit te bevestigen.';imageField.querySelector('#goalEditImageRemove').disabled=true;});
  const calculation = modal.querySelector('#goalEditCalculation');
  const draftItem=()=>{
    const draft={...goal,algespaard:round2(bankAmount(modal.querySelector('#goalEditSaved').value)||0),doelbedrag:round2(bankAmount(modal.querySelector('#goalEditTarget').value)||0),doeldatum:modal.querySelector('#goalEditDate').value,vasteInleg:round2(bankAmount(modal.querySelector('#goalEditMonthly').value)||0),rendement:(bankAmount(modal.querySelector('#goalEditReturn').value)||0)/100,rendementPeriode:modal.querySelector('#goalEditPeriod').value,vastBedrag:modal.querySelector('#goalEditFixedOnly')?.checked};
    if(modal.goalDraft){
      Object.assign(draft,modal.goalDraft());
      const destination=goalEditorGroup(draft.eigenaar)||group;
      const list=destination.goals.filter(item=>item.id!==id).map(item=>({...item}));
      const position=draft.eigenaar===owner?Math.min(index,list.length):list.length;
      list.splice(position,0,draft);
      return calcGroep(list,destination.pot,TODAY,destination.allowance?.extraSaving)[position];
    }
    const drafts=group.goals.map((item,itemIndex)=>itemIndex===index?draft:item);
    if(newGoal)drafts.push(draft);
    return calcGroep(drafts,group.pot,TODAY,group.allowance?.extraSaving)[index];
  };
  const renderCalculation=()=>{
    const item=draftItem();
    if(modal.goalDraft){
      const line=(label,amount)=>`<div><span>${label}</span><strong>${amount}</strong></div>`;
      calculation.innerHTML=line('Nodig per maand',item.benodigdPerMaand==null?'Geen einddatum':eur(item.benodigdPerMaand))+
        line('Vaste inleg',eur(item.vasteInlegWerkelijk))+line('Naar rato',eur(item.berekendeExtraInleg))+
        line('Inleg deze maand',eur(item.werkelijkeInleg))+
        (item.onvoldoendeVasteInleg?'<small>De geplande inleg is te laag voor alle vaste bedragen.</small>':'');
      return;
    }
    calculation.innerHTML=`<h3>Berekening deze maand</h3><div class="goal-calculation-total"><span>Nodig per maand</span><strong>${item.benodigdPerMaand === null ? 'Geen einddatum' : eur(item.benodigdPerMaand)}</strong></div><div class="goal-calculation-total"><span>Inleg deze maand</span><strong>${eur(item.werkelijkeInleg)}</strong></div>${goalMonthlyInlegBreakdown(item)}<p class="goal-calculation-note">Spaargeld totaal ${eur(item.spaarpotDezeMaand)} − vaste inleg ${eur(item.totaalVasteInleg)} = ${eur(item.extraPot)} voor verdeling naar rato.</p>`;};
  ['goalEditSaved','goalEditTarget','goalEditDate','goalEditMonthly','goalEditReturn','goalEditPeriod','goalEditFixedOnly'].forEach(id=>modal.querySelector('#'+id).addEventListener('input',renderCalculation));
  renderCalculation();
  const close=()=>{modal.classList.remove('open','goal-detail-editor-open');modal.innerHTML='';renderActiveTab();};
  modal.querySelector('[data-close-goal-editor]').addEventListener('click',close);
  modal.querySelector('#goalEditSave').addEventListener('click',async ()=>{
    if(imageProcessing||saveButton.disabled)return;
    const previousImage = goalImageSource(goal);
    setButtonBusy(saveButton,true);
    try{await verifyGoalEdit();}
    catch(error){alert(error.message);setButtonBusy(saveButton,false);return;}
    try{
      const imageReference = await GoalImageStore.storeOrFallback(id, goalImageData);
      const savedAmount=round2(bankAmount(modal.querySelector('#goalEditSaved').value)||0);
      const ratioControl=modal.querySelector('#u2GoalRatio');
      const fixedOnly=ratioControl?!ratioControl.checked:modal.querySelector('#goalEditFixedOnly').checked;
      const extras=modal.finizeGoalEdit?.()||{};
      const changes={naam:modal.querySelector('#goalEditName').value.trim(),doelbedrag:round2(bankAmount(modal.querySelector('#goalEditTarget').value)||0),doeldatum:modal.querySelector('#goalEditDate').value,vasteInleg:round2(bankAmount(modal.querySelector('#goalEditMonthly').value)||0),vastBedrag:fixedOnly,rendement:(bankAmount(modal.querySelector('#goalEditReturn').value)||0)/100,rendementPeriode:modal.querySelector('#goalEditPeriod').value,favoriet:modal.querySelector('#goalEditFavorite').checked,...extras,afbeelding:imageReference};
      const selectedOwner=modal.querySelector('#u2GoalOwner')?.value;
      const targetOwner=manageableGoalOwnerKeys().includes(selectedOwner)?selectedOwner:owner;
      if(!await commitChange(()=>{
        if(newGoal){
          if(!manageableGoalOwnerKeys().includes(targetOwner))throw new Error('Rekening niet beschikbaar.');
          const created={...newGoal,...changes,algespaard:0,eigenaar:targetOwner};
          state.spaardoelen[targetOwner].push(created);
          u2SetGoalSavedAmount(created,savedAmount);
          return;
        }
        const current=state.spaardoelen[owner].find(item=>item.id===id);
        if(!current)throw new Error('Dit spaardoel is intussen verplaatst of verwijderd. Heropen de actuele stand.');
        Object.assign(current,changes,{algespaard:savedAmount});u2NormalizeChildren(current);u2SetGoalSavedAmount(current,savedAmount);
        if(targetOwner!==owner){moveItemById(`spaardoelen.${owner}`,`spaardoelen.${targetOwner}`,id);}
      },{render:false})) throw new Error('Lokale opslag is mislukt.');
      if (!goalImageData){
        try{ await GoalImageStore.remove(id); }
        catch(error){ console.warn('Verwijderde spaardoelfoto kon niet uit IndexedDB worden opgeruimd.', error); }
      }
      close();
      showQuickToast('Spaardoel opgeslagen');
    }catch(error){
      try{
        if (previousImage) await GoalImageStore.put(id, previousImage);
        else await GoalImageStore.remove(id);
      }catch(ignore){}
      console.error('Spaardoel opslaan mislukt', error);
      alert('Opslaan is mislukt. De vorige gegevens zijn behouden.');
      setButtonBusy(saveButton,false);
    }
  });
  modal.querySelector('#goalEditDelete').addEventListener('click',async ()=>{
    if(!await confirmRemoval('Spaardoel “'+goal.naam+'” verwijderen?'))return;
    try{await verifyGoalEdit();}
    catch(error){alert(error.message);return;}
    close();
    await removeWithUndo(`spaardoelen.${owner}`,id,'Spaardoel verwijderd');
  });
  return goal;
}
function openMobileGoalManager(owner){
  const group=goalViewGroups().find(group=>group.owner===owner);
  if(!group)return;
  const goals=group.goals;
  const modal = document.getElementById('incomeEditModal');
  const name = ownerLabel(owner);
  const items=calcGroep(goals,group.pot,TODAY,group.allowance?.extraSaving);
  const rows = items.map((item,index)=>{const goal=item.doel;const goalImage=safeImageUrl(goalImageSource(goal));const imageStyle=goalImage?` style="background-image:url('${goalImage}')"`:'';return `<div class="goal-manager-row" data-open-manager-goal="${attrSafe(goal.id)}" role="button" tabindex="0"><span class="goal-manager-goal-icon${goalImage?' has-image':''}"${imageStyle}>${goalImage?'':goalIcon(goal)}</span><span class="goal-manager-copy"><strong>${textSafe(goal.naam || 'Spaardoel')}</strong><small>${eur(Number(goal.algespaard)||0)} / ${eur(Number(goal.doelbedrag)||0)}</small></span><span class="goal-manager-metric"><span>Nodig p/m</span><b>${item.benodigdPerMaand === null ? '—' : eur(item.benodigdPerMaand)}</b></span><span class="goal-manager-metric"><span>Deze maand</span><b>${eur(item.werkelijkeInleg)}</b></span><span class="goal-manager-moves"><button type="button" data-move-manager-goal="${attrSafe(goal.id)}:-1" ${index===0?'disabled':''} aria-label="Doel omhoog">▲</button><button type="button" data-move-manager-goal="${attrSafe(goal.id)}:1" ${index===items.length-1?'disabled':''} aria-label="Doel omlaag">▼</button></span><button type="button" class="joint-fixed-row-delete-compact" data-remove-manager-goal="${attrSafe(goal.id)}" aria-label="Doel verwijderen">×</button></div>`;}).join('');
  modal.innerHTML=`<div class="modal goal-manager-editor"><div class="joint-variable-editor-header"><div><div class="section-kicker">${name} · ${monthLabel(getSelectedMonth())}</div><h2>Spaardoelen beheren</h2><p>Tik op een doel voor alle instellingen en de berekening.</p></div><button type="button" class="ghost" data-close-goal-manager>Sluiten</button></div><div class="goal-manager-list">${rows || renderEmptyState(iconSvg('target'),'Nog geen spaardoelen.','')}</div><div class="joint-variable-editor-actions"><button type="button" class="primary" data-close-goal-manager>Klaar</button><button type="button" class="ghost" data-add-manager-goal>+ Spaardoel</button></div></div>`;
  modal.classList.add('open','goal-manager-editor-open');
  const close=()=>{modal.classList.remove('open','goal-manager-editor-open');modal.innerHTML='';renderActiveTab();};
  modal.querySelectorAll('[data-close-goal-manager]').forEach(btn=>btn.addEventListener('click',close));
  modal.querySelectorAll('[data-open-manager-goal]').forEach(btn=>{const open=()=>{modal.classList.remove('open','goal-manager-editor-open');openMobileGoalEditor(owner,btn.dataset.openManagerGoal);};btn.addEventListener('click',open);btn.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();open();}});});
  modal.querySelectorAll('[data-move-manager-goal]').forEach(btn=>btn.addEventListener('click',async event=>{event.stopPropagation();const [id,deltaText]=btn.dataset.moveManagerGoal.split(':');const index=goals.findIndex(goal=>goal.id===id);const target=index+Number(deltaText);if(index<0||target<0||target>=goals.length)return;if(!await commitChange(()=>moveItemById(`spaardoelen.${owner}`,`spaardoelen.${owner}`,id,target),{render:false}))return;openMobileGoalManager(owner);}));
  modal.querySelectorAll('[data-remove-manager-goal]').forEach(btn=>btn.addEventListener('click',async event=>{event.stopPropagation();if(!await confirmRemoval('Dit spaardoel verwijderen?'))return;modal.classList.remove('open','goal-manager-editor-open');await removeWithUndo(`spaardoelen.${owner}`,btn.dataset.removeManagerGoal,'Spaardoel verwijderd');}));
  modal.querySelector('[data-add-manager-goal]').addEventListener('click',async ()=>{
    modal.classList.remove('open','goal-manager-editor-open');
    modal.innerHTML='';
    await createGoalForOwner(owner);
  });
}
function savingsHistory(visibleOwners){
  const history=Object.values(goalViewHistory()).filter(entry=>visibleOwners.includes(entry.eigenaar)).sort((a,b)=>String(b.maand).localeCompare(String(a.maand)));
  return `<div class="u2-history-list">${history.map(entry=>`<article><strong>${textSafe(ownerLabel(entry.eigenaar))} · ${monthLabel(entry.maand)}</strong><span>Spaarpot ${eur(entry.spaarpot)} · verdeeld ${eur(entry.verdeeld)} · onverdeeld ${eur(entry.onverdeeld)}</span><small>${entry.transacties.map(tx=>`${textSafe(tx.doelNaam)} ${eur(tx.bedrag)}`).join(' · ')}</small></article>`).join('')||'<p class="hint">Nog geen maanden verwerkt.</p>'}</div>`;
}
function renderMobileSpaardoelen(){
  const useMobileDesign=window.innerWidth<768;
  const groups=goalViewGroups().filter(group=>!useMobileDesign||group.owner===navigationContext().owner).map(({owner,label,pot,goals,allowance})=>({key:owner,label:textSafe(label),pot,allowance,items:calcGroep(goals,pot,TODAY,allowance?.extraSaving)}));
  if(useMobileDesign){
    const target=document.getElementById('tab-spaardoelen');
    if(!groups.length){target.innerHTML=mobileHeader('Spaardoelen')+'<p class="hint">Geen rekening beschikbaar.</p>';return;}
    return renderSavingsScreen(target,groups[0]);
  }
  const all=groups.flatMap(group=>group.items); const saved=round2(all.reduce((sum,item)=>sum+(Number(item.doel.algespaard)||0),0)); const target=round2(all.reduce((sum,item)=>sum+(Number(item.doel.doelbedrag)||0),0)); const average=target>0?saved/target:0; const monthly=round2(all.reduce((sum,item)=>sum+(item.werkelijkeInleg||0),0));
  const groupSummary=groups.map(group=>{const goalTarget=round2(group.items.reduce((sum,item)=>sum+(Number(item.doel.doelbedrag)||0),0));const goalSaved=round2(group.items.reduce((sum,item)=>sum+(Number(item.doel.algespaard)||0),0));const ratio=target>0?goalTarget/target:0;return {label:group.label,saved:goalSaved,target:goalTarget,ratio,monthly:round2(group.items.reduce((sum,item)=>sum+(item.werkelijkeInleg||0),0))};});
  const distribution=groupSummary.map(group=>`<div class="mobile-goal-summary-line"><span>${group.label}</span><i><b style="width:${Math.round(group.ratio*100)}%"></b></i><strong>${eur(group.target)} (${pct(group.ratio)})</strong></div>`).join('');
  const monthSummary=groupSummary.map(group=>`<div class="mobile-goal-summary-line"><span>${group.label}</span><i><b style="width:${monthly>0?Math.round(group.monthly/monthly*100):0}%"></b></i><strong>${eur(group.monthly)}</strong></div>`).join('');
  const root=document.getElementById('tab-spaardoelen');
  root.innerHTML=`${renderSharedEmptyTabHeader('Spaardoelen')}<div class="mobile-savings-overview"><div class="mobile-savings-kpis"><div class="card"><span>◈</span><small>Totaal gespaard</small><strong>${eur(saved)}</strong><em>van ${eur(target)}</em></div><div class="card"><span>◎</span><small>Totaal doelbedrag</small><strong>${eur(target)}</strong><em>zichtbare doelen samen</em></div><div class="card"><span>↗</span><small>Gemiddelde voortgang</small><strong>${pct(average)}</strong><em>op basis van doelbedrag</em></div><div class="card"><span>€</span><small>Inleg deze maand</small><strong>${eur(monthly)}</strong><em>${monthLabel(getSelectedMonth())}</em></div></div>${groups.map(group=>renderMobileGoalGroup(group,useMobileDesign)).join('')}<div class="mobile-savings-summary-grid"><div class="card"><h2>Verdeling van spaardoelen</h2>${distribution}<p>Percentages gebaseerd op totaal doelbedrag per groep.</p></div><div class="card"><h2>Inleg deze maand</h2>${monthSummary}<strong class="mobile-savings-month-total">${eur(monthly)} totaal</strong></div></div><div class="manage-stack">${groups.map(group=>`<details class="manage-section" data-goal-owner="${group.key}"><summary><span class="manage-title">Spaardoelen beheren — ${group.label}</span><span class="expand-chevron"></span></summary><div class="manage-body"><button type="button" class="ghost mobile-goal-manage-open" data-open-goal-manager="${group.key}">Open full-screen beheer</button></div></details>`).join('')}</div></div>`;
  const visibleOwners=groups.map(group=>group.key);
  const historyHtml=savingsHistory(visibleOwners);
  root.insertAdjacentHTML('beforeend',`<div class="manage-stack u2-history-stack">${renderManageSection('Spaargeschiedenis',historyHtml,false)}</div>`);

  root.querySelectorAll('.u2-goal-accordion [data-open-goal-editor]').forEach(btn=>btn.addEventListener('click',event=>{
    event.preventDefault();
    event.stopPropagation();
  }));
  root.querySelectorAll('[data-u2-process-owner]').forEach(btn=>btn.addEventListener('click',()=>u2OpenProcessModal(btn.dataset.u2ProcessOwner)));
}
/* ---------- data & back-up tab ---------- */
function bindBackupHistory(panel){
  const key=activeStorageKeys()?.backup;
  const month=getSelectedMonth();
  const status=panel.querySelector('[role=status]');
  const list=panel.querySelector('[data-backup-list]');
  const format=new Intl.DateTimeFormat('nl-NL',{dateStyle:'medium',timeStyle:'medium',timeZone:'Europe/Amsterdam'});
  const current=()=>panel.isConnected && panel.open && key && activeStorageKeys()?.backup===key;
  let generation=0;

  async function read(entry){
    const copy=entry.legacy ? readLegacyStateBackup(localStorage,key) : await stateBackupStore.read(key,entry.id);
    const book=copy?.state;
    const session=normalizeAccountSession(activeAuthSession);
    if(!current() || !session || !book || !Number.isFinite(Date.parse(copy.savedAt)) ||
      (session.book && (book.meta?.book!==session.book || book.meta?.bookOwner!==session.bookOwner)) ||
      !Array.isArray(book.transactions) || (book.importSummaries!=null && !Array.isArray(book.importSummaries))){
      throw new Error('Back-up niet verifieerbaar');
    }
    if(entry.legacy && await backupDigest(JSON.stringify(copy))!==entry.digest)throw new Error('Oude kopie gewijzigd');
    return copy;
  }
  let checking=false;
  async function review(load){
    if(checking||!current())return;
    checking=true;
    status.textContent='Bankimport controleren…';
    try{
      const book=await load();
      if(!current())return;
      const result=await window.FinizeUpdate4Runtime.recoverPersonalBankImport(window,book,
        message=>current()&&window.confirm(message));
      if(key!==activeStorageKeys()?.backup)return;
      if(result)window.alert(result);
      if(current())status.textContent=result||'Herstel geannuleerd.';
    }catch(error){
      if(key!==activeStorageKeys()?.backup)return;
      const message=error.code==='bank-import-restart-blocked'||error.code==='import-conflict'
        ?'Er zijn nog verwijzingen naar de oude import of openstaande wijzigingen. Controleer de synchronisatie.'
        :error.message||'Herstel kon niet worden bevestigd. Controleer de lokale en cloudstand.';
      if(current())status.textContent=message;
      window.alert(message);
    }finally{checking=false;}
  }
  const file=panel.querySelector('[data-bank-backup-file]');
  if(file){
    panel.querySelector('[data-bank-backup-choose]').onclick=()=>file.click();
    file.onchange=()=>{
      const selected=file.files[0];
      file.value='';
      if(!selected)return;
      review(async()=>{
        const json=JSON.stringify(JSON.parse(await selected.text()));
        for(const id of await stateBackupStore.listKeys(key)){
          if(!current())return;
          let copy;
          try{copy=await read({id});}catch{continue;}
          if(JSON.stringify(copy.state)===json)return copy.state;
        }
        throw new Error('Bestand niet herkend als gecontroleerde lokale back-up van deze administratie.');
      });
    };
  }
  function show(entry,copy){
    const book=copy.state;
    const imports=(book.importSummaries||[]).filter(row=>!['deleted','withdrawn'].includes(row.lifecycle));
    const bank=imports.filter(row=>row.channel==='bank-api').length;
    const total=administrativeBankTransactionPages(book,{month:null}).length;
    const count=book.__finizePartialHistory && !book.verifiedPeriods?.includes(month) ? 'onbekend' :
      administrativeBankTransactionPages(book,{month}).length;
    const time=new Date(copy.savedAt);
    const stamp=format.format(time);
    const row=document.createElement('article');
    row.innerHTML=`<strong>${textSafe(stamp)}</strong>
      <span>Transacties: ${total} · ${textSafe(monthLabel(month))}: ${count}</span>
      <span>Bankimports: ${bank} · CSV-imports: ${imports.length-bank}</span>
      <p>${entry.legacy?'Oud formaat · geen controlesom':'Bestandscontrole geslaagd'}${book.__finizePartialHistory?' · Deelhistorie':''}</p>
      <button type="button" class="ghost">Download JSON</button>`;
    const button=row.querySelector('button');
    button.setAttribute('aria-label','Download JSON van '+stamp);
    button.onclick=async()=>{
      if(!current())return;
      button.disabled=true;
      try{
        const selected=await read(entry);
        if(!current() || !row.isConnected)return;
        downloadJson('finize-backup-'+time.toISOString().replaceAll(':','-')+'.json',selected.state);
      }catch{
        row.querySelector('p').textContent='Download gestopt. Controleer de kopie opnieuw.';
      }finally{button.disabled=false;}
    };
    if(file&&!entry.legacy&&imports.some(item=>item.channel==='bank-api'&&
      state.importDeletionProofs?.some(proof=>proof.id===item.id&&proof.version===item.version+1))){
      const recover=document.createElement('button');
      recover.className='ghost';
      recover.type='button';
      recover.textContent='Bankherstel bekijken';
      recover.onclick=()=>review(async()=>(await read(entry)).state);
      row.append(recover);
    }
    list.append(row);
  }
  panel.ontoggle=async()=>{
    const run=++generation;
    list.replaceChildren();
    if(!current())return;
    status.textContent='Back-ups controleren…';
    const entries=[];
    let errors=0;
    try{
      const ids=await stateBackupStore.listKeys(key);
      for(const id of ids)entries.push({id});
    }catch{errors++;}
    try{
      const legacy=readLegacyStateBackup(localStorage,key);
      if(legacy)entries.push({legacy:true,digest:await backupDigest(JSON.stringify(legacy))});
    }catch{errors++;}
    for(const entry of entries){
      if(!current() || generation!==run)return;
      try{
        const copy=await read(entry);
        if(!current() || generation!==run)return;
        show(entry,copy);
      }catch{
        if(!current() || generation!==run)return;
        errors++;
        const warning=document.createElement('p');
        warning.className='backup-error';
        const date=entry.id?.slice(key.length+1,key.length+25);
        warning.textContent=(Number.isFinite(Date.parse(date))?format.format(new Date(date)):'Back-up')+' · Beschadigd of niet te controleren. Download geblokkeerd.';
        list.append(warning);
      }
    }
    if(!current() || generation!==run)return;
    const available=list.querySelectorAll('article').length;
    status.textContent=errors ? `${available} beschikbaar. Niet alles kon worden gecontroleerd.` :
      available ? `${available} beschikbaar · Nederlandse tijd` : 'Geen lokale noodback-ups gevonden.';
  };
}

function renderDataTab(){
  document.getElementById('tab-data')?.classList.remove('mobile-data-page');
  const offlineInput=document.getElementById('offlinePeriodMonth'),storageScope=DataAdapter.store().scope;
  const offlineMonth=offlineInput?.dataset.storageScope===storageScope?offlineInput.value:getSelectedMonth();
  const lastBackup = DataAdapter.backupForPresentation();
  const lastBackupDate = lastBackup?.savedAt ? new Date(lastBackup.savedAt) : null;
  const isToday = lastBackupDate && lastBackupDate.toDateString() === new Date().toDateString();
  const backupDesc = lastBackupDate
    ? `${isToday ? 'Vandaag' : lastBackupDate.toLocaleDateString('nl-NL')} om ${lastBackupDate.toLocaleTimeString('nl-NL',{hour:'2-digit',minute:'2-digit'})}`
    : 'Nog geen back-up gemaakt';
  const cloudConnected = CloudAdapter.isConnected();
  const cloudTitle = cloudConnected ? 'Cloud status: verbonden' : (CloudAdapter.isConfigured() ? 'Cloud status: klaar om te verbinden' : 'Cloud status: niet gekoppeld');

  document.getElementById('tab-data').innerHTML = `
    ${renderPageHeading('Data & back-up', 'Alles veilig op één plek — lokaal én klaar voor een back-up.')}
    <div class="dashboard-grid">
      ${renderStatusCard('✓','green','Lokale opslag actief','Je data wordt lokaal in je browser opgeslagen.')}
      ${renderStatusCard('◷','green',`Laatste back-up`, backupDesc, lastBackupDate ? `<span class="status-badge">${isToday?'Actueel':'Bewaard'}</span>` : '')}
      ${renderStatusCard('☁','terracotta', cloudTitle, cloudConnected ? 'Je gegevens worden met je andere apparaten gesynchroniseerd.' : 'Verbind met de cloud om je gegevens op je andere apparaten te gebruiken (optioneel).')}
    </div>
    <div class="card">
      <div class="card-head"><h2>Back-up</h2></div>
      <p class="hint" style="margin-top:-4px">Exporteer, importeer of herstel je data. Aanbevolen: maak regelmatig een back-up.</p>
      <details class="backup-history">
        <summary>Lokale back-ups bekijken</summary>
        <p>Alleen noodback-ups van deze administratie op dit apparaat. Downloaden verandert niets. Een kopie kan onvolledig zijn en bevat privégegevens.</p>
        <p role="status"></p>
        ${normalizeAccountSession(activeAuthSession)?.book==='personal'&&state.importDeletionProofs?.some(proof=>proof.id?.startsWith('bank-api-'))?`
          <p>Een verwijderde bankimport herstellen? Kies een lokale kopie of het bijbehorende JSON-bestand. Je ziet eerst wat er terugkomt.</p>
          <button type="button" class="ghost" data-bank-backup-choose>Kies JSON voor bankherstel</button>
          <input type="file" accept=".json,application/json" hidden data-bank-backup-file>`:''}
        <div data-backup-list></div>
      </details>
      <div class="toolbar">
        <button class="ghost" id="btnExport">⬇ Exporteer back-up (JSON)</button>
        <button class="ghost" id="btnImport">⬆ Importeer back-up</button>
        <button class="ghost" id="btnRestoreBackup">◷ Herstel laatste lokale back-up</button>
        <button class="ghost" id="btnReset" style="border-color:var(--red);color:var(--red)">🗑 Alles wissen</button>
      </div>
      <input type="file" id="fileImport" accept="application/json" style="display:none">
    </div>
    <div class="card">
      <div class="card-head"><h2>Offline opslag</h2></div>
      <p class="hint">De huidige maand en de drie vorige maanden blijven beschikbaar zonder internet. Je kunt extra maanden bewaren. Beschermde gegevens blijven behouden.</p>
      <p id="periodCacheUsage" role="status">Opslag meten…</p>
      <div class="toolbar"><label>Maand <input type="month" id="offlinePeriodMonth" data-storage-scope="${attrSafe(storageScope)}" value="${attrSafe(offlineMonth)}"></label><button class="ghost small" id="btnPinOfflinePeriod">Offline bewaren</button><button class="ghost small" id="btnUnpinOfflinePeriod">Offline bescherming opheffen</button><button class="ghost small" id="btnTrimPeriodCache">Tijdelijke maandkopieën opruimen</button></div>
      <p id="offlinePeriodList" class="hint"></p>
    </div>
    <div class="card">
      <div class="card-head"><h2>Firebase / Firestore</h2><span class="hint" id="cloudStatus">${textSafe(CloudAdapter.statusText())}</span></div>
      <p class="hint" style="margin-top:-4px">Verbind met de cloud om je gegevens op je andere apparaten te gebruiken. De verbindingsinstellingen staan hieronder.</p>
      <label class="sr-only" for="firebaseConfigInput">Cloudconfiguratie (Firebase)</label><textarea id="firebaseConfigInput" spellcheck="false" placeholder="${attrSafe(firebaseConfigTemplate())}">${CloudAdapter.isConfigured() ? textSafe(JSON.stringify(CloudAdapter.config, null, 2)) : ''}</textarea>
      <div class="toolbar" style="margin-top:8px">
        <button class="ghost small" id="btnSaveFirebaseConfig">💾 Firebase-config opslaan</button>
        <button class="ghost small" id="btnConnectFirebase">☁ Verbinden met cloud</button>
        <button class="ghost small" id="btnReloadCloud">↻ Cloudstand opnieuw laden</button>
        <button class="ghost small" id="btnFirebaseSignOut">⛓ Cloud loskoppelen</button>
      </div>
      <details><summary>Technische informatie over cloudopslag</summary><pre>De actuele beveiligde regels staan in firestore.rules.
Alleen een geverifieerd account met een koppeling aan dit huishouden krijgt toegang.
Hoofdstate, imports en onveranderlijke chunks gebruiken versiecontrole.
Het oude openbare opslagpad is afgesloten.
Publiceer regels uitsluitend als afzonderlijk geautoriseerde releasestap.</pre></details>
    </div>
    <div class="info-callout">
      <span class="icon-circle">ⓘ</span>
      <div>
        <h4>Hoe werkt het?</h4>
        <p>Je data wordt standaard lokaal in je browser opgeslagen. Dit is veilig en werkt ook offline.</p>
        <p>Cloud synchronisatie via Firebase is optioneel. Alleen jij hebt toegang tot je data.</p>
      </div>
    </div>
  `;
  bindBackupHistory(document.querySelector('#tab-data .backup-history'));
  document.getElementById('btnExport').addEventListener('click', async ()=>{
    try{
      let exportState = clone(state);
      if(state.__finizePartialHistory){
        const session=CloudAdapter.recordSession;
        if(!session)throw new Error('Een volledige back-up vereist verbinding met de geverifieerde cloudhistorie.');
        const snapshot=await session.readLocal();if(snapshot.operations.length)throw new Error('Synchroniseer eerst de open lokale wijzigingen voordat je de volledige back-up exporteert.');
        exportState=(await session.cloudStore.verifyIntegrity()).state;
      }
      await GoalImageStore.expandStateForTransfer(exportState);
      downloadJson('dion-dara-budget-backup-' + new Date().toISOString().slice(0,10) + '.json', exportState);
    }catch(error){
      console.error('Back-up exporteren mislukt', error);
      alert('De back-up kon niet worden gemaakt: ' + (error?.message || String(error)));
    }
  });
  document.getElementById('btnImport').addEventListener('click', ()=> document.getElementById('fileImport').click());
  document.getElementById('fileImport').addEventListener('change', (e)=>{
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev)=>{
      try{
        const imported = JSON.parse(ev.target.result);
        const migratedImport = migrateBudgetState(imported);
        const validation = validateScopedBudgetState(migratedImport);
        if (!validation.ok){
          alert('Deze back-up is niet geimporteerd:\n\n' + validation.errors.slice(0,6).join('\n'));
          e.target.value = '';
          return;
        }
        if (!confirm('Deze import vervangt alle huidige gegevens. De huidige stand wordt eerst als lokale nood-back-up bewaard. Doorgaan?')){
          e.target.value = '';
          return;
        }
        if(!await ensureMigrationBackup(imported,'restore'))throw new Error('Migratieback-up ontbreekt; geïmporteerde state is niet toegepast.');
        await CloudAdapter.restoreBackup(migratedImport, 'voor import van ' + file.name);
        alert('Back-up hersteld en bevestigd door de cloud.');
      }catch(err){ alert('Kon dit bestand niet lezen: ' + err.message); }
      e.target.value = '';
    };
    reader.readAsText(file);
  });
  document.getElementById('btnRestoreBackup').addEventListener('click', async ()=>{
    let backup;
    try{backup=await DataAdapter.loadBackup();}catch(error){alert('Noodback-up niet leesbaar: '+error.message);return;}
    if (!backup || !backup.state){
      alert('Er is nog geen lokale nood-back-up gevonden.');
      return;
    }
    const migratedBackup = migrateBudgetState(backup.state);
    const validation = validateScopedBudgetState(migratedBackup);
    if (!validation.ok){
      alert('De lokale nood-back-up is ongeldig:\n\n' + validation.errors.slice(0,6).join('\n'));
      return;
    }
    const label = backup.label || backup.savedAt || 'onbekend moment';
    if (confirm('Laatste lokale nood-back-up herstellen van ' + label + '? De huidige stand wordt eerst opnieuw als nood-back-up bewaard.')){
      try{
        if(!await ensureMigrationBackup(backup.state,'restore'))throw new Error('Migratieback-up ontbreekt; lokale nood-back-up is niet toegepast.');
        await CloudAdapter.restoreBackup(migratedBackup, 'voor herstel lokale nood-back-up');
        alert('Lokale nood-back-up hersteld en bevestigd door de cloud.');
      }catch(error){
        alert('De lokale nood-back-up kon niet worden hersteld: ' + (error?.message || String(error)));
      }
    }
  });
  document.getElementById('btnReset').addEventListener('click', async ()=>{
    if (await confirmRemoval('Weet je zeker dat je alle gegevens wilt wissen en opnieuw wilt beginnen? De huidige stand wordt eerst als lokale nood-back-up bewaard.')){
      if(!await DataAdapter.backup(state, 'voor alles wissen')){alert('Noodback-up niet bevestigd; gegevens behouden.');return;}
      const stateBeforeReset = clone(state);
      state = normalizeBudgetState(defaultState()); window.state = state; committedStateSnapshot = stateBeforeReset;
      if (!await commitChange(()=>{}, {render:false})) return;
      renderActiveTab();
    }
  });
  document.getElementById('btnSaveFirebaseConfig').addEventListener('click', ()=>{
    try{
      CloudAdapter.config = saveFirebaseConfigFromText(document.getElementById('firebaseConfigInput').value);
      CloudAdapter.status = 'Firebase-config opgeslagen';
      renderCloudStatus();
    }catch(err){
      alert('Firebase-config niet opgeslagen: ' + err.message);
    }
  });
  document.getElementById('btnConnectFirebase').addEventListener('click', async ()=>{
    await CloudAdapter.connect();
  });
  document.getElementById('btnReloadCloud').addEventListener('click', async ()=>{
    if (!CloudAdapter.isConnected()){
      const connected = await CloudAdapter.connect();
      if (!connected) return;
    }
    if (!confirm('De actuele cloudstand opnieuw laden? De huidige lokale stand wordt eerst als nood-back-up bewaard.')) return;
    try{
      const freshSnapshot = await CloudAdapter.modules.firestore.getDoc(CloudAdapter.docRef);
      if (!freshSnapshot.exists()) throw new Error('Het cloud-document ontbreekt.');
      const documentData = await CloudAdapter.cloudStore().hydrate(freshSnapshot.data());
      const normalizedRemote = migrateBudgetState(documentData.state);
      const validation = validateScopedBudgetState(normalizedRemote);
      if (!validation.ok) throw new Error(validation.errors.join(' '));
      if(CloudAdapter.conflict && CloudAdapter.remoteStateWaiting?.recovery)throw new Error('Open Synchronisatieconflicten om beide versies te beoordelen.');
      await CloudAdapter.acceptRemote(documentData, normalizedRemote, 'voor handmatig cloudherstel');
    }catch(error){
      CloudAdapter.status = 'Synchronisatie mislukt';
      renderCloudStatus();
      alert('De cloudstand kon niet opnieuw worden geladen: ' + (error?.message || String(error)));
    }
  });
  document.getElementById('btnFirebaseSignOut').addEventListener('click', async ()=>{
    await CloudAdapter.signOut();
  });
  const cacheStore=DataAdapter.store(),cache=cacheStore.cache;
  const updateCacheUsage=async()=>{
    const usage=await cache.usage();
    if(DataAdapter.store().scope!==cacheStore.scope)return;
    const target=document.getElementById('periodCacheUsage'),list=document.getElementById('offlinePeriodList');
    if(target)target.textContent=`Tijdelijk bewaarde maanden: ${(usage.categories.replaceablePeriodCache/1048576).toFixed(2)} MiB / richtwaarde 64 MiB. Blijvend bewaarde gegevens: ${((usage.totalBytes-usage.categories.replaceablePeriodCache)/1048576).toFixed(2)} MiB. De browser kan daarnaast extra ruimte gebruiken.`;
    if(list)list.textContent='Offline bewaard: '+(usage.periods.filter(row=>row.pinned).map(row=>row.id).join(', ')||'geen extra maanden');
  };
  const cacheAction=async action=>{
    try{if(DataAdapter.store().scope!==cacheStore.scope)throw new Error('Het huishouden is gewijzigd.');await action();await updateCacheUsage();}
    catch(error){alert('Offline opslag: '+error.message);}
  };
  document.getElementById('btnPinOfflinePeriod').addEventListener('click',()=>cacheAction(async()=>{
    const month=document.getElementById('offlinePeriodMonth').value;
    if(CloudAdapter.recordSession){const result=await CloudAdapter.recordSession.openMonth(month);if(result.outcome!=='committed')throw new Error('Synchroniseer eerst open wijzigingen of los het conflict op.');}
    await cache.pin(month,true);
  }));
  document.getElementById('btnUnpinOfflinePeriod').addEventListener('click',()=>cacheAction(()=>cache.pin(document.getElementById('offlinePeriodMonth').value,false)));
  document.getElementById('btnTrimPeriodCache').addEventListener('click',()=>cacheAction(async()=>{
    const result=await cache.evict({selectedMonth:getSelectedMonth()});if(result.blocked)throw new Error('Open synchronisatie- of herstelgegevens beschermen de cache.');
  }));
  updateCacheUsage().catch(error=>{const target=document.getElementById('periodCacheUsage');if(target)target.textContent='Opslagmeting niet beschikbaar: '+error.message;});
}

function renderMobileDataTab(){
  renderDataTab();
  const root=document.getElementById('tab-data');
  if (!root) return;
  root.classList.add('mobile-data-page');
  const target=mobileDataTarget;
  mobileDataTarget='';
  root.insertAdjacentHTML('afterbegin','<button type="button" class="ghost mobile-profile-return">Terug naar Profiel</button>');
  root.querySelector('.mobile-profile-return').onclick=showMobileProfile;
  if(target){
    const focus={
      cloud:root.querySelector('#cloudStatus')?.parentElement.querySelector('h2'),
      sync:root.querySelector('#btnReloadCloud'),
      backup:root.querySelector('#btnExport')?.closest('.card').querySelector('h2')
    }[target];
    const card=focus?.closest('.card');
    if(card)root.querySelector('.dashboard-grid').before(card);
    if(focus?.matches('h2'))focus.tabIndex=-1;
    focus?.focus({preventScroll:true});
    window.scrollTo(0,0);
  }
  const heading=root.querySelector('.page-heading');
  const monthInput=root.querySelector('#offlinePeriodMonth');
  const monthLabel=monthInput.closest('label');
  monthInput.type='hidden';
  monthLabel.replaceWith(monthInput);
  const monthSlot=document.createElement('div');
  monthInput.before(monthSlot);
  bindSettingsMonthPicker(monthSlot,'Offline maand',monthInput.value,month=>{monthInput.value=month;});
  if (heading) heading.outerHTML=renderPageHeading('Data & back-up')+'<p class="mobile-data-intro">Beheer je data, maak back-ups en synchroniseer optioneel met de cloud.</p>';
  const infoParagraphs=root.querySelectorAll('.info-callout p');
  if (infoParagraphs[1]) infoParagraphs[1].textContent='Cloud synchronisatie via Firebase is optioneel. De toegang wordt bepaald door je ingestelde Firestore-beveiligingsregels.';
}

/* ---------- maandselectie en transactiemodal ---------- */
function monthPickerOptions(selected,selectedYear=Number(selected.slice(0,4))){
  const years=[...new Set([...yearsWithMonthData(selected),selectedYear-1,selectedYear,selectedYear+1])].sort((a,b)=>a-b);
  const current=monthKey();
  const names=['Jan','Feb','Mrt','Apr','Mei','Jun','Jul','Aug','Sep','Okt','Nov','Dec'];
  return `<div class="year-picker">
    ${years.map(year=>`<button type="button" data-month-year="${year}" aria-pressed="${year===selectedYear}" class="${year===selectedYear?'active':''}">${year}</button>`).join('')}
    </div><div class="month-grid">
    ${names.map((name,index)=>{
      const key=selectedYear+'-'+String(index+1).padStart(2,'0');
      const classes=[key===selected?'active':'',key===current?'current':''].filter(Boolean).join(' ');
      return `<button type="button" data-month-value="${key}" aria-pressed="${key===selected}" class="${classes}">${name}</button>`;
    }).join('')}</div>`;
}

async function ensureMonthAvailable(month,keepCurrent=false){
  if(!state?.__finizePartialHistory||state.verifiedPeriods.includes(month))return;
  if(!CloudAdapter.recordSession)throw new Error('Deze maand is niet offline beschikbaar. Maak verbinding om de vereiste financiële gegevens te laden.');
  const current=getSelectedMonth();
  const result=await (keepCurrent?CloudAdapter.recordSession.openMonth(current,{additionalMonths:[month]}):CloudAdapter.recordSession.openMonth(month));
  if(result.outcome!=='committed')throw new Error('De financiële maand kan nog niet veilig worden geopend.');
}

function bindSettingsMonthPicker(slot,label,month,onSelect){
  slot.innerHTML=`<details class="settings-month-picker">
    <summary class="ghost"><span data-settings-month-label></span>${iconSvg('next')}</summary>
    <div class="settings-month-options"></div></details><p class="hint" role="alert" data-settings-month-error hidden></p>`;
  const picker=slot.querySelector('details'),trigger=picker.querySelector('summary');
  const caption=trigger.querySelector('span'),options=picker.querySelector('.settings-month-options');
  const error=slot.querySelector('[data-settings-month-error]');
  const draw=year=>{options.innerHTML=monthPickerOptions(month,year);};
  const updateLabel=()=>{caption.textContent=label+' · '+monthLabel(month);};
  updateLabel();
  picker.ontoggle=()=>{if(picker.open)draw();};
  picker.onkeydown=event=>{
    if(event.key==='Escape'&&picker.open){event.stopPropagation();picker.open=false;trigger.focus();}
  };
  picker.onfocusout=event=>{if(event.relatedTarget&&!picker.contains(event.relatedTarget))picker.open=false;};
  let busy=false;
  options.onclick=async event=>{
    const button=event.target.closest('button');
    if(!button||busy)return;
    if(button.dataset.monthYear){
      draw(Number(button.dataset.monthYear));
      options.querySelector('[data-month-year].active').focus();
      return;
    }
    const selected=button.dataset.monthValue;
    if(!selected)return;
    busy=true;
    options.setAttribute('aria-busy','true');
    error.hidden=true;
    try{
      await onSelect(selected);
      month=selected;
      updateLabel();
      picker.open=false;
      trigger.focus({preventScroll:true});
    }catch(failure){
      error.textContent=failure.message;
      error.hidden=false;
    }finally{
      busy=false;
      options.removeAttribute('aria-busy');
    }
  };
}

function renderMonthSelect(){
  const button = document.getElementById('monthPickerButton');
  const panel = document.getElementById('monthPickerPanel');
  if (!button || !panel) return;
  const selected = getSelectedMonth();
  const label=monthLabel(selected);
  const compact=new Intl.DateTimeFormat('nl-NL',{month:'short',year:'2-digit',timeZone:'UTC'}).format(new Date(selected+'-01T12:00:00Z'));
  button.setAttribute('aria-label',label);
  const displayLabel=window.innerWidth<768&&!['settings','data'].includes(activeTab)&&!isReadOnlyPersonalTab(activeTab)?label.slice(0,-4)+selected.slice(2,4):label;
  button.innerHTML=`<span class="month-picker-label">${textSafe(displayLabel)}</span><span class="month-picker-compact-label" aria-hidden="true">${textSafe(compact)}</span>`;
  button.setAttribute('aria-expanded', document.getElementById('monthControl')?.classList.contains('open') ? 'true' : 'false');
  panel.innerHTML=monthPickerOptions(selected);
  // A period load can render the picker before its click handler finishes.
  // Replacement buttons must retain the same busy state as the old buttons.
  panel.querySelectorAll('button').forEach(item=>item.disabled=panel.dataset.saving==='true');
}
function closeMonthPicker(){
  const control = document.getElementById('monthControl');
  if (!control) return;
  control.classList.remove('open');
  document.getElementById('monthPickerButton')?.setAttribute('aria-expanded', 'false');
}
function openMonthPicker(){
  const control = document.getElementById('monthControl');
  if (!control) return;
  control.classList.add('open');
  document.getElementById('monthPickerButton')?.setAttribute('aria-expanded', 'true');
}
function bindModalBackdrop(modal,close){
  modal.__finizeBackdropClose=close;
  if(modal.dataset.finizeBackdropBound==='true')return;
  modal.dataset.finizeBackdropBound='true';
  modal.addEventListener('click',event=>{
    if(event.target===modal)modal.__finizeBackdropClose?.();
  });
}
function openTransactionModal(){
  if(U3_ACCOUNTS.includes(activeTab))openContextTransactionModal(activeTab);
  else showQuickToast('Open de rekening waarvoor je een transactie wilt toevoegen.','info');
}

function routeImportedTransactionEdit(tx,returnToList){
  if(!tx||!['csv','bank-api'].includes(getTransactionSource(tx)))return false;
  document.getElementById('transactionModal')?.classList.remove('open','joint-transaction-modal-open');
  const persisted=(state.transactions||[]).some(item=>item.id===tx.id);
  const opening=persisted?window.FinizeUpdate4?.openTransactionSource(tx.id,returnToList):window.FinizeUpdate4?.openImportDetails(tx.importBatchId,tx.importTransactionId,returnToList?{returnToList}:undefined);
  opening?.catch(error=>alert(error.message));
  return true;
}
const MANUAL_PROCESSING_TYPES=[['uitgave','Uitgave'],['vaste-last','Vaste last'],['inkomen','Inkomen'],...INCOME_TRANSACTION_TYPES.map(type=>[type,({salaris:'Salaris',vakantiegeld:'Vakantiegeld',nabetaling:'Nabetaling',vergoeding:'Vergoeding',belastingteruggave:'Belastingteruggave','overige-inkomsten':'Overige inkomsten'})[type]]),['sparen','Naar spaardoel'],['naar-spaarrekening','Naar spaarrekening'],['van-spaarrekening','Van spaarrekening'],['terugbetaling','Refund']];
function manualDefaultDate(month,today=localTransactionToday()){
  if(month>today.slice(0,7))return '';
  if(month===today.slice(0,7))return today;
  const [year,number]=month.split('-').map(Number),last=new Date(year,number,0).getDate();
  return `${month}-${String(Math.min(Number(today.slice(-2)),last)).padStart(2,'0')}`;
}
function financialProcessingFields(prefix,owner,tx={},candidate=state){
  const type=(tx.fixedExpenseId||tx.fixedOccurrenceId||tx.processing?.fixedExpenseId)?'vaste-last':getTransactionClassification(tx),goals=U3_ACCOUNTS.flatMap(key=>(candidate.spaardoelen?.[key]||[]).map(goal=>({...goal,owner:key})));
  const typeOptions=MANUAL_PROCESSING_TYPES.some(([value])=>value===type)?MANUAL_PROCESSING_TYPES:[...MANUAL_PROCESSING_TYPES,[type,'Bestaand type · '+type]];
  return `<label data-manual-distribution class="u2-checkbox"><input id="${prefix}Distribution" type="checkbox" ${(tx.processing?.meetellenVoorVerdeling??tx.meetellenVoorVerdeling)!==false?'checked':''}> Meetellen voor zakgeldverdeling</label><p data-manual-distribution class="hint">Uitgevinkt blijft dit inkomen bij gezamenlijk, bijvoorbeeld om te sparen.</p><label>Soort<select id="${prefix}Type">${typeOptions.map(([value,label])=>`<option value="${value}" ${value===type?'selected':''}>${textSafe(label)}</option>`).join('')}</select></label><label data-p4-goal>Spaardoel<select id="${prefix}Goal"><option value="">Kies spaardoel</option>${goals.map(goal=>`<option value="${attrSafe(goal.id)}" ${goal.id===(tx.savingsGoalId||tx.processing?.savingsGoalId)?'selected':''}>${textSafe(ownerLabel(goal.owner)+' · '+goal.naam)}</option>`).join('')}</select></label><label data-p4-refund>Refundcategorie<input id="${prefix}RefundCategory" value="${attrSafe(tx.refundCategory||tx.processing?.refundCategory||'')}" placeholder="Historische categorie"></label><label data-p4-refund>Refundmaand<input id="${prefix}RefundMonth" type="month" value="${attrSafe(tx.refundMonth||tx.processing?.refundMonth||'')}"></label><label data-manual-fixed>Maand vaste last<input id="${prefix}FixedMonth" type="month" value="${attrSafe(tx.fixedOccurrenceMonth||tx.processing?.fixedOccurrenceMonth||getTransactionDate(tx).slice(0,7))}"></label><label data-manual-fixed>Betaalmoment vaste last<select id="${prefix}Fixed"><option value="">Kies vast betaalmoment</option></select></label><label data-manual-salary>Salaris van<select id="${prefix}SalaryPerson"><option value="">Kies de persoon</option>${financialPeople().map(person=>`<option value="${person}" ${person===(salaryPerson(tx,candidate)||owner)?'selected':''}>${textSafe(ownerLabel(person))}</option>`).join('')}</select></label><label data-manual-income>Inkomstenbron<select id="${prefix}Income"><option value="">Geen koppeling</option></select></label>`;
}
// The existing selects remain the source of truth for validation and saving.
function mobileTransactionChoices(select,bank=false){
  if(window.innerWidth>=768||select.dataset.choicesReady)return;
  select.dataset.choicesReady='true';
  const label=select.closest('label'),host=document.createElement('div');
  host.className='tx-choices';
  label.before(host);
  label.hidden=true;
  const options=[...select.options];
  const groups=[
    ['Uitgave',bank?['uitgave']:['uitgave','vaste-last']],
    ['Inkomen',bank?['inkomen']:['inkomen',...INCOME_TRANSACTION_TYPES]],
    ['Overboeking',bank?['sparen','overboeking']:['sparen','naar-spaarrekening','van-spaarrekening']]
  ];
  groups.push(['Meer',options.map(o=>o.value).filter(v=>v!=='niet-meetellen'&&!groups.some(([,values])=>values.includes(v)))]);
  function choose(value){
    if(select.value===value)return;
    select.value=value;
    select.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function draw(){
    const active=groups.findIndex(([,values])=>values.includes(select.value));
    const values=groups[active]?.[1]||[];
    host.innerHTML=`<span>Type transactie</span><div class="segmented" role="group" aria-label="Type transactie">${groups.map(([name],i)=>`<button type="button" aria-pressed="${active===i}">${name}</button>`).join('')}</div>`;
    host.querySelectorAll('button').forEach((button,i)=>button.onclick=()=>{
      if(bank&&i===3&&active!==i){
        const menu=host.querySelector('.tx-more');
        if(menu){menu.remove();return;}
        const more=document.createElement('div');
        more.className='tx-more';
        for(const option of options.filter(o=>groups[i][1].includes(o.value))){
          const item=document.createElement('button');
          item.type='button';
          item.className='ghost';
          item.textContent=option.text;
          item.onclick=()=>choose(option.value);
          more.append(item);
        }
        button.parentElement.after(more);
      }else if(active!==i)choose(groups[i][1][0]);
    });
    if(!bank&&active===0){
      host.append(expenseChoices(select.value==='vaste-last',fixed=>choose(fixed?'vaste-last':'uitgave')));
    }else if(values.length>1){
      const sub=document.createElement('label');
      sub.textContent=['','Soort inkomen','Soort overboeking','Overig type'][active];
      const field=document.createElement('select');
      for(const option of options)if(values.includes(option.value))field.add(new Option(option.text,option.value));
      field.value=select.value;
      field.onchange=event=>{event.stopPropagation();choose(field.value);};
      sub.append(field);
      host.append(sub);
    }else if(active===3)host.insertAdjacentHTML('beforeend','<strong>'+textSafe(select.selectedOptions[0].text)+'</strong>');
  }
  select.addEventListener('change',draw);
  draw();
}
function expenseChoices(fixed,onChange){
  const block=document.createElement('div');
  block.className='tx-choices';
  block.innerHTML=`<span>Soort uitgave</span><div class="segmented" role="group" aria-label="Soort uitgave"><button type="button" aria-pressed="${fixed}">Vaste last</button><button type="button" aria-pressed="${!fixed}">Budget</button></div>`;
  block.querySelectorAll('button').forEach((button,i)=>button.onclick=()=>{if(fixed!==(i===0))onChange(i===0);});
  return block;
}
function mobileManualForm(modal,prefix,account,existing){
  const fields=modal.querySelector('.transaction-detail-fields'),processing=fields.querySelector('.transaction-processing-fields');
  const input=key=>fields.querySelector('#'+prefix+key);
  const title=input('Description'),amount=input('Amount'),note=input('Note');
  const hero=document.createElement('div');
  hero.className='tx-summary';
  hero.innerHTML=`${iconSvg('receipt')}<strong></strong><b></b><small>Handmatige transactie · ${textSafe(account)}</small>`;
  const refresh=()=>{
    hero.querySelector('strong').textContent=title.value.trim()||(existing?'Handmatige transactie':'Nieuwe transactie');
    hero.querySelector('b').textContent=eur(Number(amount.value)||0);
  };
  title.oninput=amount.oninput=refresh;
  refresh();
  fields.before(hero);
  modal.querySelector('.transaction-detail-identity')?.remove();
  fields.querySelector('.transaction-detail-account').remove();
  title.closest('label').firstChild.textContent='Naam';
  note.closest('label').firstChild.textContent='Extra omschrijving (optioneel)';
  fields.querySelector('[data-manual-category]').firstChild.textContent='Budget';
  processing.prepend(input('Type').closest('label'));
  processing.append(fields.querySelector('[data-manual-category]'));
  mobileTransactionChoices(input('Type'));
  const coverage=modal.querySelector('[data-p4-open-coverage]');
  if(coverage){
    const details=document.createElement('details');
    details.innerHTML='<summary>Geavanceerde opties</summary>';
    coverage.before(details);
    details.append(coverage);
  }
}
function bindFinancialProcessingFields(modal,prefix,owner,existing,account,candidate){
  const date=modal.querySelector(`#${prefix}Date`),type=modal.querySelector(`#${prefix}Type`),category=modal.querySelector(`#${prefix}Category`);
  const update=()=>{
    const month=String(date.value).slice(0,7),valid=/^\d{4}-(0[1-9]|1[0-2])$/.test(month),value=type.value;
    const income=value==='inkomen'||INCOME_TRANSACTION_TYPES.includes(value),savings=['sparen','naar-spaarrekening','van-spaarrekening'].includes(value),refund=['terugbetaling','refund'].includes(value);
    for(const [selector,visible] of [['[data-p4-goal]',savings],['[data-p4-refund]',refund],['[data-manual-fixed]',value==='vaste-last'],['[data-manual-income]',income],['[data-manual-distribution]',currentBook()!=='personal'&&income&&value!=='salaris'],['[data-manual-salary]',value==='salaris'],['[data-manual-category]',value==='uitgave']])modal.querySelectorAll(selector).forEach(el=>{el.hidden=!visible;el.style.display=visible?'':'none';});
    const previous=category.value,keep=existing&&getTransactionDate(existing).slice(0,7)===month?existing.category:'';
    const categories=valid?jointVariableCategoryOptions(keep,owner,month,candidate):['Overig'];
    category.innerHTML=categories.map(label=>`<option value="${attrSafe(label)}">${textSafe(label)}</option>`).join('');if(categories.includes(previous))category.value=previous;else if(categories.includes(keep))category.value=keep;
    const fixed=modal.querySelector(`#${prefix}Fixed`),oldFixed=fixed.value||existing?.fixedOccurrenceId||existing?.processing?.fixedOccurrenceId;
    // An explicit fixed link may reference a different occurrence month from its bank date.
    const fixedMonthField=modal.querySelector(`#${prefix}FixedMonth`);if(!fixedMonthField.value)fixedMonthField.value=month;const fixedMonth=fixedMonthField.value,occurrences=/^\d{4}-(0[1-9]|1[0-2])$/.test(fixedMonth)?u3FixedOccurrences(fixedMonth,null,candidate).filter(row=>row.financialFor===owner):[];
    fixed.innerHTML='<option value="">Kies vast betaalmoment</option>'+occurrences.map(row=>`<option value="${attrSafe(row.id)}">${textSafe(row.naam+' · '+row.month)} · ${eur(row.amount)}</option>`).join('');if(occurrences.some(row=>row.id===oldFixed))fixed.value=oldFixed;
    const source=modal.querySelector(`#${prefix}Income`),oldSource=source.value||existing?.incomeSourceId||existing?.processing?.incomeSourceId,rows=valid?resolveIncomeSourcesForMonth(candidate,month).filter(row=>row.rekening===account||(!row.rekening&&(row.eigenaar||row.financialFor)===owner)):[];
    source.innerHTML='<option value="">Geen koppeling</option>'+rows.map(row=>`<option value="${attrSafe(row.id)}">${textSafe(row.naam)}</option>`).join('');if(oldSource&&!rows.some(row=>row.id===oldSource))source.insertAdjacentHTML('beforeend','<option value="'+attrSafe(oldSource)+'" selected disabled>Bestaande historische inkomstenkoppeling</option>');if(oldSource)source.value=oldSource;
  };
  modal.querySelector('#'+prefix+'Income').addEventListener('change',event=>{
    const source=resolveIncomeSourcesForMonth(candidate,String(date.value).slice(0,7)).find(row=>row.id===event.target.value);
    if(type.value==='salaris'&&source?.legacyKind==='salary')modal.querySelector('#'+prefix+'SalaryPerson').value=source.eigenaar;
  });
  type.addEventListener('change',update);date.addEventListener('change',update);modal.querySelector('#'+prefix+'FixedMonth').addEventListener('change',update);update();
}
function readFinancialProcessingFields(prefix){
  const transactionType=document.getElementById(prefix+'Type').value;
  return {transactionType,...((transactionType==='inkomen'||INCOME_TRANSACTION_TYPES.includes(transactionType))&&transactionType!=='salaris'?{meetellenVoorVerdeling:document.getElementById(prefix+'Distribution').checked}:{}),savingsGoalId:['sparen','naar-spaarrekening','van-spaarrekening'].includes(transactionType)?document.getElementById(prefix+'Goal').value:'',refundCategory:['terugbetaling','refund'].includes(transactionType)?document.getElementById(prefix+'RefundCategory').value.trim():'',refundMonth:['terugbetaling','refund'].includes(transactionType)?document.getElementById(prefix+'RefundMonth').value:''};
}
function setButtonBusy(button,busy){
  button.disabled=busy;
  button.setAttribute('aria-busy',String(busy));
}

// Click-to-save editors retain their own financial validation and rounding rules.
function reportFieldError(field,message){
  field.setCustomValidity(message);
  field.reportValidity();
  field.setCustomValidity('');
}
function missingFields(container){
  const missing=[...container.querySelectorAll('[required]')].filter(field=>field.willValidate && (field.validity.valueMissing||field.validity.badInput));
  for(const field of missing)field.reportValidity();
  return missing.length>0;
}

async function openContextTransactionModal(owner,transactionId='',returnToList){
  if(!U3_ACCOUNTS.includes(owner))return;
  let workset=null;
  if(dashboardPreview){
    const preview=dashboardPreview,store=DataAdapter.store(),sourceMonth=getSelectedMonth();
    workset=await store.readManualForm(transactionId,previewHeadHash()).catch(()=>null);
    if(store!==DataAdapter.store()||getSelectedMonth()!==sourceMonth||dashboardPreview!==preview)return;
    if(!workset||transactionId&&!isStandaloneExpense(workset.existing))
      return withFinancialBook(()=>openContextTransactionModal(owner,transactionId,returnToList));
  }
  const formState=workset?.settings??state;
  const modal=document.getElementById('transactionModal'),joint=owner==='gezamenlijk',prefix=joint?'jointTx':'personalTx',suffix=joint?'JointTransaction':'PersonalTransaction',month=getSelectedMonth();
  const existing=workset?workset.existing:(state.transactions||[]).find(tx=>tx.id===transactionId)||
    (transactionId?currentBankTransactions().find(tx=>tx.id===transactionId):null);
  if(transactionId&&!existing){showQuickToast('De transactie bestaat niet meer.','warning');return;}
  if(routeImportedTransactionEdit(existing,returnToList))return;
  const today=localTransactionToday();
  if(!existing&&month>today.slice(0,7)){showQuickToast('Toekomstige maanden zijn voor planning. Kies de huidige of een eerdere maand voor een transactie.','info');return;}
  const account=existing?getTransactionAccountContext(existing,{accountProfiles:formState.accountProfiles||[]}):owner,destination=existing?getTransactionFinancialDestination(existing):owner;
  if(!account){alert('Deze legacy transactie heeft geen betrouwbare fysieke rekeningcontext. Bewerken is geblokkeerd; bestaande gegevens blijven behouden.');return;}
  const date=existing?getTransactionDate(existing):manualDefaultDate(month,today),categories=jointVariableCategoryOptions(existing?.category||'',destination,date.slice(0,7),formState),name=ownerLabel(account);
  modal.innerHTML=`<div class="modal joint-transaction-fullscreen-editor transaction-detail-editor"><div class="transaction-detail-head"><h2>Transactie ${existing?'aanpassen':'toevoegen'}</h2><button class="icon-button" id="btnClose${suffix}" aria-label="Sluiten">${iconSvg('close')}</button></div>${existing?`<div class="transaction-detail-identity"><span class="transaction-overview-icon" aria-hidden="true">${iconSvg(categoryIconName(existing.category||''))}</span><div><strong>${textSafe(compactTransactionLabel(existing))}</strong><small>${textSafe(formatDateNL(date))}</small></div></div>`:''}<div class="modal-grid transaction-detail-fields"><label class="full">Omschrijving<input id="${prefix}Description" type="text" value="${attrSafe(existing?.description||'')}"></label><label>Bedrag<span class="field-unit" data-unit="€"><input id="${prefix}Amount" type="number" required step="0.01" inputmode="decimal" value="${existing?Number(existing.amount)||'':''}"></span></label><label>Betaaldatum<input id="${prefix}Date" type="date" required max="${today}" value="${attrSafe(date)}"></label><label data-manual-category>Categorie<select id="${prefix}Category">${categories.map(category=>`<option value="${attrSafe(category)}" ${category===existing?.category?'selected':''}>${textSafe(category)}</option>`).join('')}</select></label><div class="transaction-detail-account"><span>Betaald vanuit</span><strong>${textSafe(name)}</strong></div><label class="full">Notitie<input id="${prefix}Note" value="${attrSafe(existing?.note||'')}"></label><div class="transaction-processing-fields full">${financialProcessingFields(prefix,destination,existing||{},formState)}</div></div><p class="hint" data-p4-error role="alert"></p>${existing?`<button class="ghost" data-p4-open-coverage="${attrSafe(existing.id)}">Spaardekking beheren</button>`:''}<div class="modal-actions"><button class="ghost" id="btnCancel${suffix}">Annuleren</button><button class="primary" id="btnSave${suffix}">${existing?'Wijzigingen opslaan':'Transactie opslaan'}</button></div></div>`;
  modal.classList.add('open','joint-transaction-modal-open');bindFinancialProcessingFields(modal,prefix,destination,existing,account,formState);

  const trigger=document.activeElement;
  const close=()=>{
    modal.classList.remove('open','joint-transaction-modal-open');
    if(returnToList)returnToList();
    else trigger?.focus?.({preventScroll:true});
  };
  if(window.innerWidth<768){
    mobileManualForm(modal,prefix,name,existing);
    if(existing&&getTransactionSource(existing)==='manual'){
      const remove=document.createElement('button');
      remove.type='button';
      remove.className='danger-ghost';
      remove.innerHTML=iconSvg('trash')+'Transactie verwijderen';
      modal.querySelector('.modal-actions').before(remove);
      remove.onclick=async()=>{
        if(await confirmRemoval('Deze handmatige transactie verwijderen?')&&await removeWithUndo('transactions',existing.id,'Transactie verwijderd'))close();
      };
    }
  }
  modal.querySelector('#btnClose'+suffix).onclick=close;modal.querySelector('#btnCancel'+suffix).onclick=close;bindModalBackdrop(modal,close);
  modal.querySelector('[data-p4-open-coverage]')?.addEventListener('click',()=>openSavingsCoverageModal(existing.id));
  const manualId=existing?.id||uid(),createdAt=existing?.createdAt||new Date().toISOString();
  const expectedTransaction=!workset&&existing ? JSON.stringify(existing) : undefined;
  const operationId=crypto.randomUUID();
  modal.querySelector('#btnSave'+suffix).onclick=async ()=>{
    const button=modal.querySelector('#btnSave'+suffix);if(button.disabled)return;
    modal.querySelector('[data-p4-error]').textContent='';
    if(missingFields(modal))return;
    try{
      const amount=bankAmount(document.getElementById(prefix+'Amount').value),fields=readFinancialProcessingFields(prefix),date=document.getElementById(prefix+'Date').value,type=fields.transactionType;
      const income=type==='inkomen'||INCOME_TRANSACTION_TYPES.includes(type),fixed=type==='vaste-last'?u3FixedOccurrences(document.getElementById(prefix+'FixedMonth').value,null,formState).find(row=>row.id===document.getElementById(prefix+'Fixed').value):null;
      if(type==='vaste-last'&&!fixed)throw new Error('Kies een geldig gepland betaalmoment.');
      const category=income?'Inkomen':fields.savingsGoalId?'Sparen':['terugbetaling','refund'].includes(type)?'Terugbetaling':fixed?.categorie||document.getElementById(prefix+'Category').value;
      const incomeSourceId=income?document.getElementById(prefix+'Income').value:'',incomeSource=incomeSourceId?resolveIncomeSourcesForMonth(formState,date.slice(0,7)).find(row=>row.id===incomeSourceId):null;
      // An explicitly selected salary source identifies whose salary this is, independently of its bank account.
      const explicitNewLink=!existing||incomeSourceId!==(existing.incomeSourceId||existing.processing?.incomeSourceId||'');
      const chosenSalaryPerson=document.getElementById(prefix+'SalaryPerson').value;
      if(type==='salaris'&&!['dion','dara'].includes(chosenSalaryPerson)&&incomeSource?.legacyKind!=='salary')throw new Error('Kies de persoon voor deze salarisbetaling.');
      const leavingSalary=existing&&getTransactionClassification(existing)==='salaris'&&type!=='salaris';
      const financialDestination=type==='salaris'&&['dion','dara'].includes(chosenSalaryPerson)?chosenSalaryPerson:explicitNewLink&&['salaris','inkomen'].includes(type)&&incomeSource?.legacyKind==='salary'&&['dion','dara'].includes(incomeSource.eigenaar)?incomeSource.eigenaar:leavingSalary?account:destination;
      const next={...(existing||{}),...fields,salaryPersonId:type==='salaris'?financialDestination:'',id:manualId,date,transactionDate:date,owner:financialDestination,financialFor:financialDestination,budgetOwner:financialDestination,category,amount,description:document.getElementById(prefix+'Description').value.trim(),note:document.getElementById(prefix+'Note').value.trim(),kind:income?'inkomen':'uitgave',createdAt,fixedExpenseId:fixed?.itemId||'',fixedOccurrenceId:fixed?.id||'',fixedOccurrenceMonth:fixed?.month||'',incomeSourceId};
      if(existing?.processing)next.processing={...existing.processing,...fields,processingDate:date,transactionType:type,category,budgetOwner:financialDestination,processedAmount:amount,fixedExpenseId:next.fixedExpenseId,fixedOccurrenceId:next.fixedOccurrenceId,fixedOccurrenceMonth:next.fixedOccurrenceMonth,incomeSourceId:next.incomeSourceId};
      if(type==='salaris'){
        const month=date.slice(0,7),planned=formState.monthlyIncomeOverrides?.[month]?.[financialDestination]??resolvePlannedIncomeForMonth(formState,month,financialDestination).salary;
        if(!confirm(`Salarisverwachting vervangen?\n\n${ownerLabel(financialDestination)} · ${monthLabel(month)}\nVerwacht salaris: ${eur(planned)}\nHandmatig ontvangen: ${eur(amount)}\n\nDeze ontvangst vervangt de salarisverwachting voor zakgeld én de liquiditeitsprognose (komende betalingen en Veilig te sparen). Alleen deze maand verandert. Het banksaldo blijft gebaseerd op de bankgegevens.`))return;
      }
      setButtonBusy(button,true);
      if(!await saveManualFinancialTransaction(next,account,{operationId,expectedHash:workset?.sha256,expectedTransaction,throwOnError:true}))throw new Error('Opslaan is afgebroken.');
      renderActiveTab();
      if(!button.isConnected||!modal.classList.contains('open'))return;
      close();
      if(!returnToList&&!trigger?.isConnected&&existing){
        const selector=`[data-edit-${owner==='gezamenlijk'?'joint':'personal'}-transaction="${CSS.escape(existing.id)}"]`;
        const row=[...document.querySelectorAll(selector)].find(element=>element.getClientRects().length);
        (row?.querySelector('.ux-card-primary')||row)?.focus({preventScroll:true});
      }
    }catch(error){
      button.removeAttribute('aria-busy');
      if(error.commitOutcome!=='uncertain')button.disabled=false;
      if(button.isConnected&&modal.classList.contains('open'))modal.querySelector('[data-p4-error]').textContent=error.message;
    }
  };
}
function openSavingsCoverageModal(transactionId){
  if(dashboardPreview)return withFinancialBook(()=>openSavingsCoverageModal(transactionId));
  const rows=selectDependencyProjections(state,{includeInactive:true}),anchor=rows.find(p=>p.id===transactionId),month=anchor?.calendarMonth||getSelectedMonth();
  const eligible=rows.filter(p=>p.active&&p.calendarMonth===month),withdrawals=eligible.filter(p=>p.transactionType==='van-spaarrekening'&&p.savingsGoalId),expenses=eligible.filter(p=>p.regularExpenseBase>0&&(!p.fixedOccurrenceId||p.fixedMonth===month));
  const modal=document.getElementById('transactionModal');let editing='';
  const label=p=>`${p.transaction.description||p.category} · ${ownerLabel(p.financialFor)} · ${eur(p.amount)}${p.splitId?' · split '+p.splitId:''}`;
  const render=()=>{
    const statuses=new Map(coverageAllocationStatus(state).map(row=>[row.id,row])),allocations=(state.savingsCoverageAllocations||[]).filter(a=>a.active!==false&&(!anchor||a.withdrawalTransactionId===anchor.id||a.expenseTransactionId===anchor.id));
    const current=allocations.find(a=>a.id===editing);
    modal.innerHTML=`<div class="modal joint-transaction-fullscreen-editor"><div class="card-head"><h2>Spaardekking · ${monthLabel(month)}</h2><button class="ghost" data-p4-close>Sluiten</button></div><p class="hint">Echte uitgaven blijven behouden. Dekking vermindert alleen de reguliere maandbelasting.</p><div class="modal-grid"><label>Spaaropname<select data-p4-withdrawal required><option value="">Kies opname</option>${withdrawals.map(p=>`<option value="${attrSafe(p.id)}" ${p.id===(current?.withdrawalTransactionId||anchor?.transactionType==='van-spaarrekening'&&anchor.id)?'selected':''}>${textSafe(label(p))} · ongebruikt ${eur(p.effects.unusedSavings)}</option>`).join('')}</select></label><label>Uitgave / split<select data-p4-expense required><option value="">Kies uitgave</option>${expenses.map(p=>`<option value="${attrSafe(p.id)}" ${p.id===(current?.expenseTransactionId||anchor?.effects.realExpense>0&&anchor.id)?'selected':''}>${textSafe(label(p))}</option>`).join('')}</select></label><label>Dekkingsbedrag<span class="field-unit" data-unit="€"><input data-p4-amount required type="number" step="0.01" min="0.01" value="${current?current.amountCents/100:''}"></span></label></div><p class="hint" role="alert" data-p4-error></p><div class="modal-actions"><button class="primary" data-p4-save>${editing?'Dekking wijzigen':'Dekking toevoegen'}</button></div><div class="summary-list">${allocations.map(a=>{const status=statuses.get(a.id);return `<div class="summary-line"><span>${eur(a.amountCents/100)} · ${status?.active?'Actief':textSafe(coverageMessage(status?.reason))}</span><button class="ghost small" data-p4-edit="${attrSafe(a.id)}">Wijzigen</button><button class="danger-ghost small" data-p4-remove="${attrSafe(a.id)}">Verwijderen</button></div>`;}).join('')||'<p class="hint">Nog geen dekking.</p>'}</div></div>`;
    modal.classList.add('open','joint-transaction-modal-open');modal.querySelector('[data-p4-close]').onclick=()=>modal.classList.remove('open','joint-transaction-modal-open');
    modal.querySelector('[data-p4-save]').onclick=async ()=>{try{
      modal.querySelector('[data-p4-error]').textContent='';
      if(missingFields(modal))return;
      const withdrawal=rows.find(p=>p.id===modal.querySelector('[data-p4-withdrawal]').value),expense=rows.find(p=>p.id===modal.querySelector('[data-p4-expense]').value);if(!withdrawal||!expense)throw new Error('Kies een opname en een uitgave.');
      const amount=bankAmount(modal.querySelector('[data-p4-amount]').value),amountCents=Math.round(amount*100);if(!Number.isFinite(amount)||Math.abs(amount*100-amountCents)>1e-6)throw new Error('Vul gehele eurocenten in.');
      const w=projectionLineReference(withdrawal),e=projectionLineReference(expense),allocation={id:editing||uid(),withdrawalTransactionId:w.transactionId,withdrawalSourceKey:w.sourceKey,withdrawalSplitId:w.splitId,expenseTransactionId:e.transactionId,expenseSourceKey:e.sourceKey,expenseSplitId:e.splitId,amountCents},audit={createdAt:new Date().toISOString(),updatedBy:getDeviceId()};
      setSavingsCoverageAllocation(clone(state),allocation,audit);
      if(!await commitChange(()=>setSavingsCoverageAllocation(state,allocation,audit),{render:false}))throw new Error('Dekking opslaan is afgebroken.');renderActiveTab();openSavingsCoverageModal(transactionId);
    }catch(error){modal.querySelector('[data-p4-error]').textContent=error.message;}};
    modal.querySelectorAll('[data-p4-edit]').forEach(button=>button.onclick=()=>{editing=button.dataset.p4Edit;render();});
    modal.querySelectorAll('[data-p4-remove]').forEach(button=>button.onclick=async ()=>{if(!await confirmRemoval('Deze spaardekking verwijderen?'))return;try{const audit={updatedAt:new Date().toISOString(),updatedBy:getDeviceId()};removeSavingsCoverageAllocation(clone(state),button.dataset.p4Remove,audit);if(!await commitChange(()=>removeSavingsCoverageAllocation(state,button.dataset.p4Remove,audit),{render:false}))throw new Error('Verwijderen is afgebroken.');renderActiveTab();openSavingsCoverageModal(transactionId);}catch(error){modal.querySelector('[data-p4-error]').textContent=error.message;}});
  };render();
}

function openJointTransactionModal(transactionId=''){openContextTransactionModal('gezamenlijk',transactionId);}

function openTransactionEntryMenu(owner){
  if (!['gezamenlijk','dion','dara'].includes(owner) || isReadOnlyPersonalTab(owner)) return;
  const modal=document.getElementById('transactionModal');
  const name=ownerLabel(owner);
  const contextText=owner==='gezamenlijk'?'de gezamenlijke rekening':`${name}s persoonlijke overzicht`;
  modal.innerHTML=`<div class="modal transaction-entry-menu">
    <div class="card-head"><div><h2>Uitgave toevoegen</h2><p class="hint">Kies hoe je een uitgave toevoegt aan ${textSafe(contextText)}.</p></div><button type="button" class="icon-button" data-close-transaction-entry aria-label="Sluiten">${iconSvg('close')}</button></div>
    <div class="transaction-entry-options">
      <button type="button" class="choice-card transaction-entry-option" data-entry-manual ${getSelectedMonth()>localTransactionToday().slice(0,7)?'disabled':''}><span class="icon-circle green">${iconSvg('receipt')}</span><span><strong>Handmatig invoeren</strong><small>Voeg één transactie toe met bedrag, datum en soort.</small></span><span aria-hidden="true">›</span></button>
      <button type="button" class="choice-card transaction-entry-option" data-entry-bank><span class="icon-circle blue">${iconSvg('upload')}</span><span><strong>Bankbestand importeren</strong><small>Importeer en controleer meerdere transacties uit een CSV-bestand.</small></span><span aria-hidden="true">›</span></button>
    </div>
  </div>`;
  modal.classList.add('open');
  const close=()=>{modal.classList.remove('open');modal.innerHTML='';};
  modal.querySelector('[data-close-transaction-entry]').addEventListener('click',close);
  bindModalBackdrop(modal,close);
  modal.querySelector('[data-entry-manual]').addEventListener('click',()=>{close();owner==='gezamenlijk'?openJointTransactionModal():openPersonalTransactionModal(owner);});
  modal.querySelector('[data-entry-bank]').addEventListener('click',()=>withFinancialBook(()=>{
    close();
    if(typeof window.openBankImportForOwner==='function')window.openBankImportForOwner(owner);
    else alert('Bankimport is nog niet beschikbaar. Vernieuw de app en probeer opnieuw.');
  }));
}

function showQuickToast(message, tone='success', undo=null){
  document.getElementById('quickToast')?.remove();
  const toast = document.createElement('div');
  toast.id = 'quickToast';
  toast.className = 'quick-toast feedback';
  toast.dataset.tone = tone;
  const icon = {success:'circleCheck',info:'info',warning:'warning',danger:'circleAlert'}[tone];
  toast.innerHTML = iconSvg(icon) + '<span role="status"></span>' +
    (undo ? '<button type="button" class="quick-toast-undo">Ongedaan maken</button>' : '') +
    '<button type="button" class="icon-button" aria-label="Melding sluiten">'+iconSvg('close')+'</button>';
  const host = document.querySelector('.modal-backdrop.open > .modal, #u4ImportModalRoot.open > .u4-import-modal') || document.body;
  host.append(toast);
  const label = toast.querySelector('span');
  if(tone==='danger')label.setAttribute('role','alert');
  label.textContent = message;
  let timer;
  function dismiss(){
    clearTimeout(timer);
    toast.classList.remove('show');
    toast.inert = true;
    setTimeout(()=>toast.remove(),300);
  }
  function schedule(){
    clearTimeout(timer);
    if(tone!=='danger' && !toast.inert)timer=setTimeout(dismiss,undo?6000:4000);
  }
  toast.querySelector('.icon-button').onclick = dismiss;
  if(undo)toast.querySelector('.quick-toast-undo').onclick = ()=>{dismiss();undo();};
  toast.onfocusin = ()=>clearTimeout(timer);
  toast.onfocusout = event=>{if(!toast.contains(event.relatedTarget))schedule();};
  requestAnimationFrame(()=>{if(!toast.inert)toast.classList.add('show');});
  schedule();
}

function showUndoToast(message, undo){
  showQuickToast(message,'success',undo);
}

function confirmRemoval(message,endMonth=''){
  if(document.querySelector('.remove-confirm'))return Promise.resolve(false);
  return new Promise(resolve=>{
    const dialog = document.createElement('dialog');
    dialog.className = 'remove-confirm';
    dialog.setAttribute('aria-labelledby','removeTitle');
    dialog.setAttribute('aria-describedby','removeQuestion removeHelp');
    dialog.innerHTML = '<header><h2 id="removeTitle">Verwijderen</h2><button class="icon-button" aria-label="Sluiten">'+iconSvg('close')+'</button></header>'+
      '<p id="removeQuestion"></p><p id="removeHelp">Houd Verwijderen 3 seconden ingedrukt. Gebruik de spatiebalk of Enter op je toetsenbord. Laat eerder los om te stoppen.</p>'+
      '<div><button class="ghost" autofocus>Annuleren</button><button class="danger-ghost" aria-describedby="removeHelp"><span>Verwijderen</span><progress max="3000" value="0" aria-label="Voortgang verwijderen"></progress></button></div>';
    let monthField;
    if(endMonth){
      dialog.querySelector('h2').textContent='Beëindigen';
      dialog.querySelector('.danger-ghost span').textContent='Beëindigen';
      dialog.querySelector('progress').setAttribute('aria-label','Voortgang beëindigen');
      const help=dialog.querySelector('#removeHelp');
      help.textContent=help.textContent.replace('Verwijderen','Beëindigen');
      help.insertAdjacentHTML('beforebegin','<label>Beëindigen vanaf<input type="month" required></label>');
      monthField=dialog.querySelector('input');
      monthField.value=endMonth;
      monthField.oninput=reset;
    }
    dialog.querySelector('#removeQuestion').textContent = message;
    const button = dialog.querySelector('.danger-ghost');
    const progress = button.querySelector('progress');
    const trigger = document.activeElement;
    const scope = activeStorageKeys()?.state;
    let input, frame;
    function reset(){
      cancelAnimationFrame(frame);
      input = null;
      progress.value = 0;
    }
    function start(source){
      if(input || !dialog.open || (monthField&&!monthField.reportValidity()))return;
      input = source;
      const startTime = performance.now();
      function tick(){
        if(!input)return;
        if(!dialog.open || document.hidden || !trigger?.isConnected || activeStorageKeys()?.state!==scope){
          dialog.close();
          return;
        }
        progress.value = Math.min(progress.max,performance.now()-startTime);
        if(progress.value>=progress.max)dialog.close('confirmed');
        else frame=requestAnimationFrame(tick);
      }
      frame=requestAnimationFrame(tick);
    }
    button.onpointerdown = event=>{
      if(!event.isPrimary || event.button!==0 || input)return;
      button.focus({preventScroll:true});
      button.setPointerCapture(event.pointerId);
      start(event.pointerId);
    };
    button.onpointermove = event=>{
      if(input!==event.pointerId)return;
      const box = button.getBoundingClientRect();
      if(event.clientX<box.left || event.clientX>box.right || event.clientY<box.top || event.clientY>box.bottom)reset();
    };
    button.onpointerup = button.onpointercancel = button.onlostpointercapture = event=>{
      if(input===event.pointerId)reset();
    };
    button.oncontextmenu = event=>event.preventDefault();
    button.onkeydown = event=>{
      if(event.key!==' ' && event.key!=='Enter')return;
      event.preventDefault();
      if(!event.repeat)start(event.key);
    };
    button.onkeyup = event=>{if(input===event.key)reset();};
    button.onblur = reset;
    dialog.querySelector('.ghost').onclick = dialog.querySelector('.icon-button').onclick = ()=>dialog.close();
    window.addEventListener('blur',reset);
    document.addEventListener('visibilitychange',reset);
    dialog.onclose = ()=>{
      reset();
      window.removeEventListener('blur',reset);
      document.removeEventListener('visibilitychange',reset);
      dialog.remove();
      resolve(dialog.returnValue==='confirmed'&&(monthField?.value??true));
    };
    document.body.append(dialog);
    dialog.showModal();
  });
}

async function removeWithUndo(path, id, message, rerender=true){
  if(path==='transactions'&&routeImportedTransactionEdit((state?.transactions||[]).find(tx=>tx.id===id)))return;
  let removed = null;
  let ok;
  if(path==='transactions'){
    try{
      if(dashboardPreview)removed=await changeWarmManualExpense(null,null,{removeId:id,throwOnError:true});
      if(removed!==null)ok=Boolean(removed);
      else ok=await commitManualChange(async()=>{
        if(routeImportedTransactionEdit(state.transactions.find(row=>row.id===id)))return false;
        removed=await changeManualExpense(null,null,{removeId:id,throwOnError:true});
        if(removed!==null)return Boolean(removed);
        return commitChangeNow(()=>{
          const candidate=clone(state);
          candidate.transactions=candidate.transactions.filter(tx=>tx.id!==id);
          synchronizeChangedSavings(candidate,state);
          assertManualCandidateSafe(state,candidate,id);
          removed=removeItemById(path,id);
        },{render:false,throwOnError:true});
      });
    }catch(error){alert(error.message);return false;}
  }else ok=await commitChange(()=>{removed=removeItemById(path,id);},{render:false});
  if (!ok || !removed) return false;
  if (rerender) renderActiveTab();
  showUndoToast(message, async ()=>{
    if(!await commitChange(()=>{
      const rows = getPath(state, removed.path);
      if (Array.isArray(rows) && !rows.some(item=>item?.id === removed.item.id)){
        rows.splice(Math.min(removed.index, rows.length), 0, removed.item);
      }
    }, {render:false}))return;
    if (rerender) renderActiveTab();
  });
  return true;
}


function paymentDayOptions(day){return '<option value="">Onbekend</option>'+[...Array.from({length:31},(_,i)=>i+1),'last'].map(value=>`<option value="${value}" ${String(value)===String(day)?'selected':''}>${value==='last'?'Laatste dag van de maand':'Dag '+value}</option>`).join('');}
function paymentDayLabel(item){const day=fixedPaymentDay(item);return day==='last'?'laatste dag van de maand':day?'dag '+day:'onbekend';}

function renderJointVariableBudgetEditorRows(rows){
  return (rows||[]).map(row=>{
    const label = row.post || row.categorie || '';
    return `<div class="joint-variable-editor-row">
      <span class="joint-variable-editor-icon">${iconSvg(categoryIconName(label))}</span>
      <label>Categorie<input type="text" data-variable-field="post" data-variable-id="${textSafe(row.id)}" value="${textSafe(label)}" placeholder="Categorie" aria-label="Categorie"></label>
      <label>Maandbudget<span class="field-unit" data-unit="€"><input type="number" step="0.01" inputmode="decimal" data-variable-field="bedrag" data-variable-id="${textSafe(row.id)}" value="${Number(row.bedrag)||0}" aria-label="Maandbudget"></span></label>
      <button type="button" class="joint-variable-editor-delete" data-variable-remove="${textSafe(row.id)}" aria-label="Categorie verwijderen">×</button>
    </div>`;
  }).join('');
}

function openMobileBudgets(owner){
  const month=getSelectedMonth(),scope=financialScope();
  const current=()=>month===getSelectedMonth()&&scope===financialScope();
  const account=`${textSafe(ownerLabel(owner))} · ${monthLabel(month)}`;
  const header=title=>`<div class="recurring-head">
    ${title==='Budgetten'?'':`<button type="button" class="icon-button" data-budget-back aria-label="Terug naar budgetten">${iconSvg('previous')}</button>`}
    <h2>${title}</h2><button type="button" class="icon-button" data-u3-close aria-label="Sluiten">${iconSvg('close')}</button>
  </div>`;
  function overview(){
    if(!current())return;
    const source=resolveVariableBudgetsForMonth(state,month,owner);
    const rows=mobileBudgetRows(state,month,owner,source);
    const {modal}=u3AdminModal(`${header('Budgetten')}
      <p class="budget-context">${account}</p>
      <div class="budget-list-head"><h3>Maandbudgetten</h3>
        <button type="button" class="primary small" data-variable-add>${iconSvg('plus')}Toevoegen</button>
      </div>
      <div class="p3-budgets-section">${budgetRowsHtml({rows},{eur,budgetStatus,iconSvg,categoryIconName},true)}</div>
      <div class="budget-list-total"><span>Totaal maandbudget</span><strong>${eur(round2(sumBedrag(source)))}</strong></div>
      <div class="modal-actions"><button type="button" class="ghost" data-u3-close>Sluiten</button></div>`,'budget-editor');
    modal.querySelector('[data-variable-add]').onclick=()=>edit();
    modal.querySelectorAll('[data-budget-id]').forEach(button=>{
      button.onclick=()=>{
        const row=source.find(item=>item.id===button.dataset.budgetId);
        if(row)edit(row);
      };
    });
  }

  function edit(row=null){
    const id=row?.id||uid(),name=row?.post||row?.categorie||'';
    const {modal}=u3AdminModal(`${header(row?'Budget bewerken':'Budget toevoegen')}
      <p class="budget-context">${account}</p>
      <div class="recurring-fields">
        <label>Naam<input type="text" required data-variable-field="post" data-variable-id="${attrSafe(id)}" value="${attrSafe(name)}" placeholder="Bijv. boodschappen"></label>
        <label>Maandbudget<span class="field-unit" data-unit="€"><input type="number" step="0.01" min="0" inputmode="decimal" data-variable-field="bedrag" data-variable-id="${attrSafe(id)}" value="${row?Number(row.bedrag)||0:''}" placeholder="0,00"></span></label>
        <label>${row?'Wijziging vanaf':'Ingangsmaand'}<input type="month" required data-budget-from value="${month}"></label>
        <label><input type="checkbox" data-variable-scope> Alleen deze maand</label>
        ${row?`<div class="recurring-management"><button type="button" data-budget-end>${iconSvg('calendar')}Beëindigen</button></div>`:''}
      </div>
      <div class="modal-actions"><button type="button" class="ghost" data-budget-back>Annuleren</button><button type="button" class="primary" data-variable-save>Opslaan</button></div>`,'budget-editor');
    modal.querySelectorAll('[data-budget-back]').forEach(button=>button.onclick=overview);
    const field=modal.querySelector('[data-variable-field=post]'),amount=modal.querySelector('[data-variable-field=bedrag]');
    const once=modal.querySelector('[data-variable-scope]');
    const from=modal.querySelector('[data-budget-from]');
    once.onchange=()=>{from.closest('label').hidden=once.checked;};
    async function apply(button,item,range,date,end=false){
      if(!current()||!button.isConnected||button.disabled)return;
      if(row&&!resolveVariableBudgetsForMonth(state,date,owner).some(entry=>entry.id===id)){
        showQuickToast('Dit budget is niet actief in '+monthLabel(date)+'.');
        return;
      }
      button.disabled=true;
      const saved=await commitChange(()=>{
        setBudgetItemForMonth(state,owner,date,item,{scope:range,end,add:!row});
      },{render:false});
      button.disabled=false;
      if(!saved)return alert('Het budget kon niet worden opgeslagen. Probeer het opnieuw.');
      if(!current()||!button.isConnected)return;
      overview();
      showQuickToast((end?'Budget beëindigd vanaf ':range==='once'?'Budget opgeslagen voor ':'Budget opgeslagen vanaf ')+monthLabel(date));
    }
    const end=modal.querySelector('[data-budget-end]');
    if(end)end.onclick=async()=>{
      const date=await confirmRemoval('Budget “'+name+'” beëindigen? Eerdere maanden en bestaande transacties blijven behouden.',month);
      if(date)await apply(end,row,'from',date,true);
    };
    const save=modal.querySelector('[data-variable-save]');
    save.onclick=async()=>{
      if(!field.value.trim())return reportFieldError(field,'Vul een naam in.');
      if(!amount.reportValidity()||(!once.checked&&!from.reportValidity()))return;
      const updated={...row,id,categorie:'Variabel',post:field.value.trim(),bedrag:round2(amount.valueAsNumber||0)};
      await apply(save,updated,once.checked?'once':'from',once.checked?month:from.value);
    };
  }
  overview();
}


function openJointVariableCostsModal(focusLast=false, owner='gezamenlijk'){
  if(dashboardPreview)return withFinancialBook(()=>openJointVariableCostsModal(focusLast,owner));
  if(window.innerWidth<768)return openMobileBudgets(owner);
  const modal = document.getElementById('incomeEditModal');
  const month = getSelectedMonth();
  const sourceRows = resolveVariableBudgetsForMonth(state,month,owner);
  let draftRows = clone(sourceRows).map(row=>({
    ...row,
    id: row.id || uid(),
    categorie: String(row.categorie || 'Variabel'),
    post: String(row.post || ''),
    bedrag: round2(Number(row.bedrag)||0)
  }));
  const name = ownerLabel(owner);
  const scenarioLabel = 'Planning';
  const total = ()=> round2(sumBedrag(draftRows));
  let saveScope = 'from';

  const draw = (focusNewest=false)=>{
    modal.innerHTML = `
      <div class="modal joint-variable-fullscreen-editor" role="dialog" aria-modal="true" aria-label="Variabele lasten aanpassen">
        <div class="joint-variable-editor-header">
          <div>
            <div class="section-kicker">${scenarioLabel} · ${monthLabel(month)}</div>
            <h2>${owner === 'gezamenlijk' ? 'Variabele lasten' : `${name} variabele lasten`}</h2>
            <p>Standaard gelden wijzigingen vanaf deze maand. Kies alleen deze maand voor een uitzondering.</p>
          </div>
          <button type="button" class="ghost joint-variable-editor-close" data-close-joint-variable-costs>Sluiten</button>
        </div>
        <div class="joint-variable-editor-summary"><span>Totaal maandbudget</span><strong>${eur(total())}</strong></div>
        <div class="joint-variable-editor-list">${draftRows.length ? renderJointVariableBudgetEditorRows(draftRows) : '<p class="hint" style="padding:10px;margin:0">Nog geen variabele budgetcategorieën.</p>'}</div>
        <label class="income-sheet-field">Geldigheid
          <select data-variable-scope>
            <option value="from" ${saveScope==='from'?'selected':''}>Vanaf ${monthLabel(month)}</option>
            <option value="once" ${saveScope==='once'?'selected':''}>Alleen ${monthLabel(month)}</option>
          </select>
        </label>
        <div class="joint-variable-editor-actions">
          <button type="button" class="primary" data-variable-save>Opslaan</button>
          <button type="button" class="ghost" data-variable-add>+ Categorie</button>
        </div>
      </div>`;
    modal.classList.add('open','joint-variable-editor-open');

    const syncDraftFromInputs = ()=>{
      modal.querySelectorAll('[data-variable-field]').forEach(el=>{
        const row = draftRows.find(item=>item.id === el.dataset.variableId);
        if (!row) return;
        if (el.dataset.variableField === 'bedrag'){
          const parsed = parseFloat(String(el.value).replace(',', '.'));
          row.bedrag = Number.isFinite(parsed) ? round2(parsed) : 0;
        } else {
          row.post = el.value.trim();
          row.categorie = 'Variabel';
        }
      });
      const summary = modal.querySelector('.joint-variable-editor-summary strong');
      if (summary) summary.textContent = eur(total());
    };
    const close = ()=>{
      modal.classList.remove('open','joint-variable-editor-open');
      modal.innerHTML = '';
      renderActiveTab();
    };
    modal.querySelector('[data-close-joint-variable-costs]')?.addEventListener('click', close);
    modal.querySelector('[data-variable-scope]')?.addEventListener('change', event=>{ saveScope=event.target.value; });
    modal.querySelectorAll('[data-variable-field]').forEach(el=>{
      el.addEventListener('input', syncDraftFromInputs);
      el.addEventListener('change', syncDraftFromInputs);
    });
    modal.querySelectorAll('[data-variable-remove]').forEach(btn=>btn.addEventListener('click',()=>{
      syncDraftFromInputs();
      draftRows = draftRows.filter(row=>row.id !== btn.dataset.variableRemove);
      draw(false);
    }));
    modal.querySelector('[data-variable-add]')?.addEventListener('click',()=>{
      syncDraftFromInputs();
      draftRows.push({id:uid(), categorie:'Variabel', post:'', bedrag:0});
      draw(true);
    });
    modal.querySelector('[data-variable-save]')?.addEventListener('click',async ()=>{
      syncDraftFromInputs();
      const cleaned = draftRows.map(row=>({
        ...row,
        id: row.id || uid(),
        categorie:'Variabel',
        post:String(row.post||'').trim(),
        bedrag:round2(Number(row.bedrag)||0)
      }));
      const saved = await commitChange(()=>{

        setBudgetForMonth(state,owner,month,cleaned,{scope:saveScope});
      },{render:false});
      if (!saved){
        alert('De variabele budgetten konden niet worden opgeslagen. Probeer het opnieuw.');
        return;
      }
      showQuickToast(saveScope==='once'?'Maandbudget opgeslagen':'Budgetten vanaf deze maand opgeslagen');
      close();
    });
    if (focusNewest){
      requestAnimationFrame(()=>modal.querySelector('.joint-variable-editor-row:last-child input[data-variable-field="post"]')?.focus());
    }
  };
  draw(focusLast);
}

function openMonthlyAllowance(){
  const month=getSelectedMonth(),scope=financialScope();
  const plan=monthlyFinancialForecast(month).allowanceBasis.owners.gezamenlijk.allowance;
  if(plan?.mode!=='fixed'||currentBook()==='personal')return;
  const {modal,close}=u3AdminModal(`
    <div class="u3-admin-head"><h2>Alleen ${monthLabel(month)} aanpassen</h2>
      <button type="button" class="text-button" data-u3-close>Sluiten</button></div>
    <form class="bank-account-form">
      <p>Beschikbaar voor zakgeld en sparen · ${eur(round2(plan.available+plan.baseSaving))}</p>
      <label>Gezamenlijk zakgeld<span class="field-unit" data-unit="€">
        <input name="allowance" type="number" step="0.01" min="0" required inputmode="decimal" value="${plan.total.toFixed(2)}"></span></label>
      <label>Geplande spaarinleg<span class="field-unit" data-unit="€">
        <input name="saving" type="number" step="0.01" min="0" required inputmode="decimal" value="${plan.baseSaving.toFixed(2)}"></span></label>
      <output aria-live="polite"></output>
      <button type="submit" class="primary">Alleen deze maand opslaan</button>
    </form>`);
  const form=modal.querySelector('form'),output=form.querySelector('output');
  const {allowance,saving}=form.elements;
  const save=form.querySelector('[type=submit]');
  form.oninput=()=>{
    if(!allowance.validity.valid || !saving.validity.valid){output.textContent='';return;}
    const available=round2(plan.available+plan.baseSaving-saving.valueAsNumber);
    const preview=allowanceAmountPlan(available,allowance.valueAsNumber,'fixed');
    output.textContent=preview.deficit ? 'Tekort · '+eur(preview.deficit) :
      preview.extraSaving ? 'Extra naar gezamenlijke spaardoelen · '+eur(preview.extraSaving) : 'De maandplanning sluit precies aan.';
  };
  form.oninput();
  form.onsubmit=async event=>{
    event.preventDefault();
    if(save.disabled)return;
    const amount=allowance.valueAsNumber,base=saving.valueAsNumber;
    save.disabled=true;
    try{
      await commitChange(target=>{
        if(scope!==financialScope() || month!==getSelectedMonth() ||
          JSON.stringify(monthlyFinancialForecast(month,target).allowanceBasis.owners.gezamenlijk.allowance)!==JSON.stringify(plan))
          throw new Error('De planning is gewijzigd. Open de maand opnieuw.');
        setMonthlyAllowance(target,month,amount,base===plan.baseSaving?undefined:base);
      },{render:false,throwOnError:true});
      close();
      showQuickToast('Aanpassing opgeslagen voor '+monthLabel(month));
    }catch(error){output.textContent=error.message;}
    finally{save.disabled=false;}
  };
}

function openSavingEditModal(){
  if(dashboardPreview)return withFinancialBook(openSavingEditModal);
  const modal = document.getElementById('incomeEditModal');
  const month=getSelectedMonth();
  const data = getMonthlyScenarioData();
  const allowance=monthlyFinancialForecast(month).allowanceBasis.owners.gezamenlijk.allowance;
  const savingKey='gezamenlijk';
  const monthOverrides=isPlainObject(state.monthlySavingOverrides?.[month])?state.monthlySavingOverrides[month]:{};
  const current=Object.prototype.hasOwnProperty.call(monthOverrides,savingKey)
    ? round2(Number(monthOverrides[savingKey])||0)
    : round2(Number(data.spaarpotDezeMaand)||0);
  const scenarioLabel = 'Planning';
  modal.innerHTML = `
    <div class="modal income-sheet">
      <div class="card-head"><h2>Sparen aanpassen</h2><button class="icon-button" id="btnCloseSavingEdit" aria-label="Sluiten">${iconSvg('close')}</button></div>
      <div class="income-sheet-meta">
        <span>${scenarioLabel}</span>
        <span>${monthLabel(month)}</span>
      </div>
      <div class="income-sheet-total">
        <span>${allowance?'Basisinleg deze maand':'Sparen deze maand'}</span>
        <strong id="savingEditPreviewTotal">${eur(current)}</strong>
      </div>
      <label class="income-sheet-field">Bedrag om deze maand te sparen
        <span class="field-unit" data-unit="€"><input id="savingEditInput" required type="number" step="0.01" inputmode="decimal" value="${current}"></span>
      </label>
      <div class="income-sheet-readonly">
        <span>${allowance?'Extra uit zakgeld':'Wordt meegenomen in zakgeldberekening'}</span><strong data-extra-saving>${eur(allowance?.extraSaving??current)}</strong>
      </div>
      <div class="modal-actions">
        <button class="ghost" id="btnCancelSavingEdit">Annuleren</button>
        <button class="primary" id="btnSaveSavingEdit">Opslaan</button>
      </div>
    </div>`;
  modal.classList.add('open');
  const close = ()=> modal.classList.remove('open');
  const input = document.getElementById('savingEditInput');
  const preview = document.getElementById('savingEditPreviewTotal');
  input.addEventListener('input', ()=>{
    const parsed = parseFloat(String(input.value).replace(',', '.'));
    const base=round2(Number.isFinite(parsed)?parsed:0);
    preview.textContent=eur(base);
    const extra=allowance && allowanceAmountPlan(round2(allowance.available+current-base),allowance.requested,allowance.mode);
    modal.querySelector('[data-extra-saving]').textContent=eur(extra?.extraSaving??base);
  });
  document.getElementById('btnCloseSavingEdit').addEventListener('click', close);
  document.getElementById('btnCancelSavingEdit').addEventListener('click', close);
  bindModalBackdrop(modal,close);
  document.getElementById('btnSaveSavingEdit').addEventListener('click', async ()=>{
    const parsed = parseFloat(String(input.value).replace(',', '.'));
    if(!Number.isFinite(parsed))return reportFieldError(input,'Vul een geldig spaarbedrag in.');
    const saved=await commitChange(()=>{

      setSavingsPlanForMonth(state,savingKey,month,parsed);
    },{render:false});
    if(!saved)return;
    close();
    renderActiveTab();
    showQuickToast('Spaarbedrag voor deze maand opgeslagen');
  });
}

function openPersonalSavingEditModal(owner){
  if(dashboardPreview)return withFinancialBook(()=>openPersonalSavingEditModal(owner));
  if(!['dion','dara'].includes(owner))return;
  const modal=document.getElementById('incomeEditModal');
  const month=getSelectedMonth();
  const result=calcScenario(state)[owner];
  const income=personalIncomeOverview(owner,result.zakgeld,month);
  const remaining=personalMonthRemaining({income:income.total,fixed:result.persoonlijkeVasteLasten,usedBudget:result.variabeleUitgaven});
  const suggested=Math.max(0,remaining);
  const monthOverrides=isPlainObject(state.monthlySavingOverrides?.[month])?state.monthlySavingOverrides[month]:{};
  const hasOverride=Object.prototype.hasOwnProperty.call(monthOverrides,owner);
  const current=hasOverride?round2(Number(monthOverrides[owner])||0):result.beschikbaarVoorSparen;
  const name=ownerLabel(owner);
  modal.innerHTML=`
    <div class="modal income-sheet" role="dialog" aria-modal="true" aria-label="Spaargeld van ${textSafe(name)} aanpassen">
      <div class="card-head"><h2>${textSafe(name)} sparen</h2><button class="icon-button" id="btnClosePersonalSaving" aria-label="Sluiten">${iconSvg('close')}</button></div>
      <div class="income-sheet-meta"><span>${textSafe(name)}</span><span>${monthLabel(month)}</span></div>
      <div class="income-sheet-readonly"><span>Over deze maand</span><strong>${eur(remaining)}</strong></div>
      <p class="hint">${eur(income.total)} inkomen en teruggaven − ${eur(result.persoonlijkeVasteLasten)} vaste lasten − ${eur(result.variabeleUitgaven)} gebruikt budget.</p>
      <label class="income-sheet-field">Handmatig spaarbedrag voor deze maand
        <span class="field-unit" data-unit="€"><input id="personalSavingInput" required type="number" step="0.01" inputmode="decimal" value="${current}"></span>
      </label>
      <p class="hint">Gebruik Over deze maand neemt het huidige bedrag eenmalig over voor ${monthLabel(month)}. Bij een tekort wordt dit € 0,00. Latere transacties passen het opgeslagen spaarbedrag niet automatisch aan. Inkomen en zakgeldverdeling blijven gelijk.</p>
      <div class="modal-actions">
        <button class="ghost" id="btnUseAutomaticSaving">Gebruik Over deze maand</button>
        <button class="ghost" id="btnCancelPersonalSaving">Annuleren</button>
        <button class="primary" id="btnSavePersonalSaving">Opslaan</button>
      </div>
    </div>`;
  modal.classList.add('open');
  const close=()=>{modal.classList.remove('open');modal.innerHTML='';};
  const useRemaining=async ()=>{
    const saved=await commitChange(()=>{

      setSavingsPlanForMonth(state,owner,month,suggested);
    },{render:false});
    if(!saved)return;
    close();renderActiveTab();showQuickToast('Over deze maand als spaarbedrag opgeslagen');
  };
  document.getElementById('btnClosePersonalSaving').addEventListener('click',close);
  document.getElementById('btnCancelPersonalSaving').addEventListener('click',close);
  document.getElementById('btnUseAutomaticSaving').addEventListener('click',useRemaining);
  bindModalBackdrop(modal,close);
  document.getElementById('btnSavePersonalSaving').addEventListener('click',async ()=>{
    const input=document.getElementById('personalSavingInput'),value=bankAmount(input.value);
    if(!Number.isFinite(value))return reportFieldError(input,'Vul een geldig spaarbedrag in.');
    const saved=await commitChange(()=>{

      setSavingsPlanForMonth(state,owner,month,value);
    },{render:false});
    if(!saved)return;
    close();renderActiveTab();showQuickToast('Spaarbedrag voor deze maand opgeslagen');
  });
}


function openIncomeOverview(origin,trigger){
  if(dashboardPreview)return withFinancialBook(()=>openIncomeOverview(origin,trigger));
  const personal=['dion','dara'].includes(origin);
  if(personal&&(!canViewPersonalTab(origin)||!personalKpiVisible(origin,'income')))return;
  const modal=document.getElementById('incomeEditModal');
  const month=getSelectedMonth(),owner=personal?origin:'gezamenlijk';
  let overview=personal?personalIncomeOverview(owner,calcScenario(state)[owner].zakgeld,month):dashboardIncomeBreakdown(month);
  if(trigger?.matches('[data-p3-action="income"]'))overview=dashboardIncomeDisplay(overview,owner,month);
  const title=personal?`Totaal inkomen ${ownerLabel(owner)}`:origin==='dashboard'?'Totaal gezamenlijke rekening':'Totaal gezamenlijk inkomen';
  modal.innerHTML=`<div class="modal income-sheet" role="dialog" aria-modal="true" aria-labelledby="incomeOverviewTitle">
    <div class="card-head"><h2 id="incomeOverviewTitle">${textSafe(title)}</h2><button type="button" class="ghost" data-close-income-overview>Sluiten</button></div>
    <div class="income-sheet-meta"><span>${textSafe(monthLabel(month))}</span></div>
    <div class="metric-value value ${overview.total<0?'neg':'pos'}">${eur(overview.total)}</div>
    ${renderIncomeSources(overview,owner)}
    ${personal&&!isReadOnlyPersonalTab(owner)?`<div class="modal-actions"><button type="button" class="ghost" data-edit-overview-income aria-label="Inkomen van ${attrSafe(ownerLabel(owner))} aanpassen">Inkomen aanpassen</button></div>`:''}
    ${!personal?'<div class="modal-actions"><button type="button" class="ghost" data-manage-income-sources>Vaste lasten & inkomsten beheren</button></div>':''}
  </div>`;
  const close=()=>{
    modal.classList.remove('open');
    modal.removeEventListener('keydown',onKey);
    if(trigger?.isConnected)trigger.focus();
  };
  const onKey=event=>{if(event.key==='Escape')close();};
  modal.querySelector('[data-close-income-overview]').addEventListener('click',close);
  modal.querySelector('[data-edit-overview-income]')?.addEventListener('click',()=>{close();openIncomeEditModal(owner,ownerLabel(owner));});
  modal.querySelector('[data-manage-income-sources]')?.addEventListener('click',()=>{close();u3OpenPlanning('gezamenlijk',{includeIncome:true});});
  modal.addEventListener('keydown',onKey);
  bindModalBackdrop(modal,close);
  modal.classList.add('open');
  bindIncomeSourceLinks(modal);
  modal.querySelector('[data-close-income-overview]').focus();
}
function openIncomeEditModal(person, label){
  if(dashboardPreview)return withFinancialBook(()=>openIncomeEditModal(person,label));
  label=textSafe(label);
  const modal = document.getElementById('incomeEditModal');
  const month=getSelectedMonth(),planned=resolvePlannedIncomeForMonth(state,month,person);
  const basis=planned.salary,teruggaven=planned.refund,totaal=round2(basis+teruggaven);
  modal.innerHTML = `
    <div class="modal income-sheet income-settings">
      <div class="card-head"><h2>Inkomen instellen</h2><button class="icon-button" id="btnCloseIncomeEdit" aria-label="Sluiten">${iconSvg('close')}</button></div>
      <div class="income-sheet-meta">
        <span>${label}</span>
        <span>${monthLabel(getSelectedMonth())}</span>
      </div>
      <div class="income-sheet-total">
        <span>Totaal inkomen ${label}</span>
        <strong>${eur(totaal)}</strong>
      </div>
      <label class="income-sheet-field">Standaardsalaris vanaf deze maand
        <span class="field-unit" data-unit="€"><input id="incomeEditInput" type="number" step="0.01" inputmode="decimal" value="${basis}"></span>
      </label>
      <label class="income-sheet-field">Standaardteruggave vanaf deze maand<span class="field-unit" data-unit="€"><input id="incomeRefundInput" type="number" step="0.01" inputmode="decimal" value="${teruggaven}"></span></label>
      <div class="income-sheet-readonly">
        <span>${currentBook()==='personal'?'Op je persoonlijke rekening':'Totaal naar gezamenlijke rekening'}</span><strong id="incomeEditPreviewTotal">${eur(totaal)}</strong>
      </div>
      <div class="modal-actions">
        <button class="ghost" id="btnCancelIncomeEdit">Annuleren</button>
        <button class="primary" id="btnSaveIncomeEdit">Opslaan</button>
      </div>
    </div>`;
  modal.classList.add('open');
  const close = ()=> modal.classList.remove('open');
  const input = document.getElementById('incomeEditInput');
  const refundInput=document.getElementById('incomeRefundInput');
  const preview = document.getElementById('incomeEditPreviewTotal');
  input.addEventListener('input', ()=>{
    const parsed = parseFloat(String(input.value).replace(',', '.'));
    const basisNow = Number.isFinite(parsed) ? parsed : 0;
    const refundNow=bankAmount(refundInput.value);preview.textContent=eur(round2(basisNow+(Number.isFinite(refundNow)?refundNow:0)));
  });
  refundInput.addEventListener('input',()=>input.dispatchEvent(new Event('input')));
  document.getElementById('btnCloseIncomeEdit').addEventListener('click', close);
  document.getElementById('btnCancelIncomeEdit').addEventListener('click', close);
  bindModalBackdrop(modal,close);
  document.getElementById('btnSaveIncomeEdit').addEventListener('click', async ()=>{
    const parsed = parseFloat(String(input.value).replace(',', '.'));
    const refund=bankAmount(refundInput.value);
    if(!await commitChange(()=>setIncomeDefaultsFromMonth(person,month,Number.isFinite(parsed)?parsed:0,Number.isFinite(refund)?refund:0),{render:false}))return;
    close();
    renderActiveTab();
    showQuickToast('Inkomen opgeslagen');
  });
}

function openTotalIncomeEditModal(){
  if(currentBook()==='personal'){const own=update6AccountContext().role;return openIncomeEditModal(own,ownerLabel(own));}
  const modal=document.getElementById('incomeEditModal');
  const month=getSelectedMonth();
  const dion=resolvePlannedIncomeForMonth(state,month,'dion');
  const dara=resolvePlannedIncomeForMonth(state,month,'dara');
  const actualIncomePresent=selectTransactionProjections(state,{month}).some(p=>p.effects.incomeImpact>0);
  modal.innerHTML=`
    <div class="modal income-sheet income-settings">
      <div class="card-head"><h2>Inkomen instellen</h2><button class="icon-button" id="btnCloseTotalIncomeEdit" aria-label="Sluiten">${iconSvg('close')}</button></div>
      <div class="income-sheet-meta"><span>${textSafe((currentBook()?globalThis.FinizeAuth.householdMembers.map(m=>m.displayName):['Dion','Dara']).join(' en '))}</span><span>${monthLabel(month)}</span></div>
      <p class="hint">Standaardbedragen gelden vanaf deze maand voor alle volgende maanden. CSV-inkomsten wijzigen deze standaard niet en worden alleen gekoppeld aan de rekeninghouder van het gebruikte rekeningprofiel.</p>
      ${actualIncomePresent?'<div class="status-badge status-ok">Werkelijke CSV-inkomsten zijn voor deze maand zichtbaar</div>':''}
      <label class="income-sheet-field">Standaardsalaris ${textSafe(ownerLabel('dion'))}<span class="field-unit" data-unit="€"><input id="totalIncomeDion" type="number" step="0.01" inputmode="decimal" value="${dion.salary}"></span></label>
      <label class="income-sheet-field">Standaardteruggave ${textSafe(ownerLabel('dion'))}<span class="field-unit" data-unit="€"><input id="totalRefundDion" type="number" step="0.01" inputmode="decimal" value="${dion.refund}"></span></label>
      <label class="income-sheet-field">Standaardsalaris ${textSafe(ownerLabel('dara'))}<span class="field-unit" data-unit="€"><input id="totalIncomeDara" type="number" step="0.01" inputmode="decimal" value="${dara.salary}"></span></label>
      <label class="income-sheet-field">Standaardteruggave ${textSafe(ownerLabel('dara'))}<span class="field-unit" data-unit="€"><input id="totalRefundDara" type="number" step="0.01" inputmode="decimal" value="${dara.refund}"></span></label>
      <label class="income-sheet-readonly income-month-check"><input id="incomeOnlyThisMonth" type="checkbox"><span>Alleen voor ${monthLabel(month)} aanpassen</span></label>
      <div class="income-sheet-total"><span>Verdeelbasis</span><strong id="totalIncomePreview">${eur(round2(dion.salary+dion.refund+dara.salary+dara.refund))}</strong></div>
      <div class="modal-actions"><button class="ghost" id="btnCancelTotalIncomeEdit">Annuleren</button><button class="primary" id="btnSaveTotalIncomeEdit">Opslaan</button></div>
    </div>`;
  modal.classList.add('open');
  const close=()=>{modal.classList.remove('open');modal.innerHTML='';};
  const ids=['totalIncomeDion','totalRefundDion','totalIncomeDara','totalRefundDara'];
  const inputs=ids.map(id=>document.getElementById(id));
  const amount=input=>{const parsed=bankAmount(input.value);return Number.isFinite(parsed)?round2(parsed):0;};
  const updatePreview=()=>{document.getElementById('totalIncomePreview').textContent=eur(round2(inputs.reduce((sum,input)=>sum+amount(input),0)));};
  inputs.forEach(input=>input.addEventListener('input',updatePreview));
  document.getElementById('btnCloseTotalIncomeEdit').addEventListener('click',close);
  document.getElementById('btnCancelTotalIncomeEdit').addEventListener('click',close);
  bindModalBackdrop(modal,close);
  document.getElementById('btnSaveTotalIncomeEdit').addEventListener('click',async ()=>{
    const values={dion:{salary:amount(inputs[0]),refund:amount(inputs[1])},dara:{salary:amount(inputs[2]),refund:amount(inputs[3])}};
    const onlyMonth=document.getElementById('incomeOnlyThisMonth').checked;
    const saved=await commitChange(()=>{

    if(onlyMonth){
      materializeMonthlyIncome(month);
      state.monthlyIncomeOverrides[month]=isPlainObject(state.monthlyIncomeOverrides[month])?state.monthlyIncomeOverrides[month]:{};
      state.monthlyRefundOverrides[month]=isPlainObject(state.monthlyRefundOverrides[month])?state.monthlyRefundOverrides[month]:{};
      ['dion','dara'].forEach(person=>{state.monthlyIncomeOverrides[month][person]=values[person].salary;state.monthlyRefundOverrides[month][person]=values[person].refund;state.monthlyIncome[month][person]=values[person].salary;});
    }else{
      ['dion','dara'].forEach(person=>setIncomeDefaultsFromMonth(person,month,values[person].salary,values[person].refund));
      // Standard planning edits do not erase independent dashboard month overrides.
    }
    },{render:false});
    if(!saved)return;
    close();renderActiveTab();showQuickToast(onlyMonth?'Maandinkomen opgeslagen':'Standaardinkomen opgeslagen');
  });
}


function mobileHeader(title){
  return '<header class="account-header" aria-label="'+attrSafe(title)+'">'+
    '<div class="account-month" id="mobileMonthSlot">'+
    '<button type="button" class="icon-button" aria-label="Vorige maand" data-month-step="-1">'+iconSvg('previous')+'</button>'+
    '<button type="button" class="icon-button" aria-label="Volgende maand" data-month-step="1">'+iconSvg('next')+'</button></div>'+
    accountSelector()+'<div class="account-bank"></div></header>';
}

function localBankBalance(accountProfileId,toDate,additionalObservations){
  const profiles=dashboardPreview?.result.bankProfiles||state?.accountProfiles||[];
  const calculated=selectStoredProviderBalance(dashboardPreview?{accountProfiles:profiles}:state,{
    accountProfileId,toDate,additionalObservations,scope:{householdId:CloudAdapter.importScope(),accountProfiles:profiles}
  });
  const previous=dashboardPreview?.result.kpis?.externalCurrentBalance;
  return newerProviderBalance(previous?.accountProfileId===accountProfileId?previous:null,calculated);
}

function headerBankProfile(){
  const profiles=dashboardPreview?dashboardPreview.result.bankProfiles||[dashboardPreview.result.profile].filter(Boolean):state?.accountProfiles||[];
  return primaryAccount(profiles,navigationContext().owner);
}
function showBankLoading(slot){
  delete slot.dataset.profile;
  slot.innerHTML=loadingSkeleton('amount','Bankgegevens laden');
}
function updateMobileBank(){
  const slot=document.querySelector('.wrap.active .account-bank');
  if(!slot)return;
  if(switchingBook&&slot.closest('.wrap').querySelector(':scope > .view-loading')){
    showBankLoading(slot);
    return;
  }
  const conflicts=window.FinizeImportSync?.conflictCount?.()||0;
  if(conflicts){
    delete slot.dataset.profile;
    if(slot.dataset.conflicts!==String(conflicts)||!slot.querySelector('[data-open-conflicts]')){
      slot.dataset.conflicts=String(conflicts);
      slot.innerHTML='<button type="button" class="sync-warning" data-open-conflicts>'+iconSvg('circleAlert')+
        '<span>'+(conflicts===1?'Synchronisatieconflict':conflicts+' synchronisatieconflicten')+' · Bekijken</span></button>';
      slot.querySelector('button').onclick=()=>window.FinizeUpdate4.openConflicts();
    }
    return;
  }
  delete slot.dataset.conflicts;
  const profile=headerBankProfile();
  const bank=window.FinizeBank;
  const status=profile&&bank?.syncStatus(profile.id);
  const markup=profile&&bank?.render(profile,{compact:true});
  if(!markup){
    delete slot.dataset.profile;
    const allowed=profile?.id&&profile.status!=='archived'&&window.FinizeAuth?.assignment?.bankAccess===true;
    const balance=allowed&&localBankBalance(profile.id,localTransactionToday(),bank?.latestObservations(profile.id));
    const stamp=balance?.source==='external'&&balance.accountProfileId===profile.id&&Number.isFinite(Date.parse(balance.fetchedAt))
      ?new Date(balance.fetchedAt).toLocaleString('nl-NL',{timeZone:'Europe/Amsterdam',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'';
    const message=status==='refreshing'?'Bankgegevens bijwerken…':status==='failed'?'Bankgegevens bijwerken mislukt':
      stamp?'Saldo opgehaald op '+stamp:'';
    if(message){
      const previous=stamp&&['refreshing','failed'].includes(status)?' · Saldo opgehaald op '+stamp:'';
      slot.innerHTML=iconSvg('info')+'<span role="status">'+textSafe(message+previous)+'</span>';
      return;
    }
    if(!window.state||dashboardPreview||!bank){
      if(switchingBook||!bank)showBankLoading(slot);
      else slot.innerHTML=iconSvg('info')+'<span>Bankstatus nog onbekend</span>';
      return;
    }
    slot.innerHTML=iconSvg('info')+'<span>Geen bankgegevens beschikbaar</span><button type="button" class="icon-button" disabled aria-label="Bank bijwerken niet beschikbaar">'+iconSvg('refresh-cw')+'</button>';
    return;
  }
  if(slot.dataset.profile!==profile.id){
    slot.dataset.profile=profile.id;
    slot.innerHTML=markup;
    const connection=slot.querySelector('[data-bank-connection]');
    const sync=connection.querySelector('[data-bank-sync]');
    sync.className='icon-button';
    sync.setAttribute('aria-label','Bank bijwerken');
    sync.innerHTML=iconSvg('refresh-cw');
    const details=document.createElement('details');
    details.className='p3-bank-detail';
    details.innerHTML='<summary></summary>';
    const review=connection.querySelector('[data-bank-review]');
    if(slot.parentElement.querySelector('.ledger-tools'))review.hidden=true;
    details.append(connection.querySelector('[data-bank-status]'),review);
    connection.replaceChildren(details,sync);
    window.FinizeBank.bind(slot,profile);
  }
  const record=state?.bankSyncStatus?.[profile.id];
  const date=new Date(record?.fetchedAt);
  const summary=slot.querySelector('summary');
  const sync=slot.querySelector('[data-bank-sync]');
  const refreshing=status==='refreshing';
  sync.setAttribute('aria-busy',String(refreshing));
  const valid=!!record?.fetchedAt&&Number.isFinite(date.getTime());
  const ok=valid&&record.complete&&status==='idle';
  const options={timeZone:'Europe/Amsterdam'};
  const day=d=>d.toLocaleDateString('nl-NL',options);
  const stamp=valid?(day(date)===day(new Date())?'vandaag':day(date))+' om '+
    date.toLocaleTimeString('nl-NL',{...options,hour:'2-digit',minute:'2-digit'}):'';
  const label=status==='refreshing'?'Bankgegevens bijwerken…':status==='failed'?'Bankgegevens bijwerken mislukt':
    !valid?'Bankgegevens nog niet opgehaald':(ok?'Bankgegevens van ':'Onvolledige bankgegevens van ')+stamp;
  summary.classList.toggle('complete',Boolean(ok));
  const previous=valid&&(refreshing||status==='failed')?' · Laatste update '+stamp:'';
  summary.innerHTML=iconSvg(ok?'circleCheck':'info')+textSafe(label+previous);
}
window.addEventListener('finize:bank-sync-status',updateMobileBank);
window.addEventListener('finize:conflicts-changed',()=>{
  renderCloudStatus();
  updateMobileBank();
});

let mobileDestination=null;
function positionMobilePage(){
  if(!mobileDestination)return;
  mobileDestination=null;
  if(window.innerWidth<768)window.scrollTo(0,0);
}

function renderSharedEmptyTabHeader(title){
  if(window.innerWidth<768 && activeTab!=='data'&&!isReadOnlyPersonalTab(activeTab))return mobileHeader(title);
  const header = `<div class="mobile-header-top v4-mobile-only-block">
      <div class="mobile-brand">
        <div class="mobile-brand-icon"><img src="finize-mobile-brand.webp" alt="" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';"><span class="mobile-brand-icon-fallback">F</span></div>
        <div>
          <h1 class="mobile-tab-title">${textSafe(title)}</h1>
        </div>
      </div>
      <div class="mobile-month-slot" id="mobileMonthSlot"></div>
      <button type="button" class="mobile-status-pill" data-tab-shortcut="data">Online</button>
    </div>
    `;
  return header;
}


function jointFixedCategoryIconName(categorie){
  const c = String(categorie || '').toLowerCase().trim();

  if (/water|evides|waterschap/.test(c)) return 'drop';
  if (/energie|stroom|gas|elektra|eneco/.test(c)) return 'bolt';
  if (/belasting|belastingen|gemeente|heffing|btw|riool|afval/.test(c)) return 'building';
  if (/internet|wifi|telefoon|mobiel/.test(c)) return 'phone';
  if (/entertainment|netflix|spotify|stream|streaming|abonnement|vrije tijd|hobby/.test(c)) return 'play';
  if (/boodschap|supermarkt|eten|voeding|boer|slager|bakker/.test(c)) return 'cart';
  if (/benzine|tank|brandstof/.test(c)) return 'fuel';
  if (/auto|vervoer|ov|trein|bus|parkeer|parking/.test(c)) return 'car';
  if (/hypotheek|huur|wonen|huis|woon/.test(c)) return 'house';
  if (/zorg|medisch|arts|tand|apotheek|fysio|gezond/.test(c)) return 'heart';
  if (/verzeker|verzekering/.test(c)) return 'shield';
  if (/pensioen|beleg|invest/.test(c)) return 'trend';
  if (/sparen|spaar/.test(c)) return 'piggy';
  if (/kind|opvang|school|studie/.test(c)) return 'users';
  if (/vakantie|reis|vlucht/.test(c)) return 'plane';
  if (/koffie|horeca|restaurant|cafe/.test(c)) return 'coffee';
  if (/overig|algemeen|kosten|bank|ing/.test(c)) return 'receipt';
  return categoryIconName(categorie);
}


function renderPersonalTransactionsCard(owner,{transactions,expenses}) {
    const name = ownerLabel(owner);
    const rows=transactions.slice(0,transactionPageSize);
    const rowsHtml = rows.map(tx=>renderOverviewTransactionRow(tx,owner)).join('');
    const total=expenses;
    return `<div class="card joint-two-column-card joint-transactions-card"><div class="card-head joint-transactions-card-head"><div class="card-head-title"><h2>${name} transacties <span>— ${monthLabel(getSelectedMonth())}</span></h2><button type="button" class="joint-transaction-add-btn" data-open-personal-transaction="${owner}" aria-label="Uitgave toevoegen">${iconSvg("receipt")}</button></div><button type="button" class="ghost small" data-all-transactions="${attrSafe(owner)}">Alle transacties bekijken</button></div><div class="joint-transactions-list">${rowsHtml || renderEmptyState(iconSvg('receipt'),'Nog geen uitgaven deze maand.','')}</div><div class="joint-transactions-total"><span>Totaal uitgaven</span><strong>${eur(total)}</strong></div></div>`;
  }

function openPersonalTransactionModal(owner,transactionId=''){if(['dion','dara'].includes(owner)&&!isReadOnlyPersonalTab(owner))openContextTransactionModal(owner,transactionId);}

// Mobile presentation only: the existing monthly selectors remain the source of every amount.
function renderMobileVisualGoal(item,owner,preview=false){
  const goal=item.doel,progress=Math.max(0,Math.min(100,Math.round((item.voortgang||0)*100)));
  return `<div class="mt-goal"><button type="button" class="mt-goal-open" data-open-goal-editor="${owner}:${attrSafe(goal.id)}" aria-label="${attrSafe(goal.naam||'Spaardoel')} bekijken">
    ${goalImageIcon(goal)}<span class="mt-goal-copy"><strong>${textSafe(goal.naam||'Spaardoel')} ${preview?'':`<span class="mt-star" aria-label="${goal.favoriet?'Favoriet':'Geen favoriet'}">${goal.favoriet?'★':'☆'}</span>`}</strong><span>${eur(Number(goal.algespaard)||0)} van ${eur(Number(goal.doelbedrag)||0)}</span><span class="mt-goal-progress"><span class="progress-track"><span class="progress-fill" style="width:${progress}%"></span></span>${preview?`<b>${progress}%</b>`:''}</span><span class="mt-goal-month">Inleg deze maand <b>${eur(item.werkelijkeInleg)}</b></span></span><span class="mt-chevron" aria-hidden="true">›</span></button></div>`;
}

function fixedRowsForMonth(owner){
  const rows=u3FixedOccurrences(getSelectedMonth()).filter(row=>row.financialFor===owner).map(row=>({row,date:fixedCashDate(row)||'',actual:fixedOccurrenceActuals(state,row)}));
  rows.sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999')||String(a.row.naam||'').localeCompare(String(b.row.naam||''),'nl'));
  return rows.map(({row,date,actual})=>({itemId:row.itemId,naam:row.naam,categorie:row.categorie,date,paid:actual.paid,planned:actual.planned}));
}
function savingsChart(items){
  const ranked=items.map(({doel})=>({name:doel.naam||'Spaardoel',amount:Number(doel.algespaard)||0}))
    .filter(part=>part.amount>0).sort((a,b)=>b.amount-a.amount);
  const parts=ranked.slice(0,3);
  if(ranked.length>3)parts.push({name:'Overig',amount:round2(ranked.slice(3).reduce((sum,part)=>sum+part.amount,0))});
  const total=parts.reduce((sum,part)=>sum+part.amount,0);
  if(!total)return '';
  const label=parts.map(part=>part.name+' '+eur(part.amount)).join(', ');
  return `<div class="savings-bar" role="img" aria-label="${attrSafe(label)}">${parts.map(part=>
    `<span style="flex-grow:${part.amount/total}"></span>`).join('')}</div>
    <div class="savings-legend">${parts.map(part=>`<span>${textSafe(part.name)}</span>`).join('')}</div>`;
}

function savingsGoalRow(item,owner,editable){
  const goal=item.doel,label=attrSafe(goal.naam||'Spaardoel');
  const controls=editable?goalOrderControls(label):'';
  const children=goal.subdoelen?.length?`<details class="savings-children">
    <summary>Subdoelen (${goal.subdoelen.length})${iconSvg('next')}</summary>
    ${goalChildRows(goal)}
  </details>`:'';
  return `<div class="savings-row" data-reorder-goal data-goal-owner="${owner}" data-goal-id="${attrSafe(goal.id)}">
    ${controls}${mobileGoalRow(item,{eur,goalIcon:goalImageIcon},false)}${children}
  </div>`;
}

function showSavingsAllocation(trigger,items,monthly,unallocated){
  const line=(name,value)=>`<div><dt>${textSafe(name)}</dt><dd>${value==null?'—':eur(value)}</dd></div>`;
  const warning=items.some(item=>item.onvoldoendeVasteInleg)?'Er is onvoldoende ruimte voor alle vaste inleggen.':'';
  const {modal,close}=u3AdminModal(`
    <div class="u3-admin-head"><h2>Spaarverdeling</h2><button type="button" class="icon-button" aria-label="Sluiten" data-u3-close>${iconSvg('close')}</button></div>
    <p>${monthLabel(getSelectedMonth())} · ${textSafe(ownerLabel(navigationContext().owner))}</p>
    <dl>${line('Inleg deze maand',monthly)}
      ${items.map(item=>line(item.doel.naam||'Spaardoel',item.werkelijkeInleg)).join('')}
      ${unallocated>0?line('Onverdeeld',unallocated):''}
    </dl>
    ${warning?`<p class="u2-warning">${warning}</p>`:''}
    <p class="hint">Dit is een voorstel. Je daadwerkelijke inleg komt uit transacties.</p>
    <button type="button" class="ghost" data-u3-close>Terug</button>`,'savings-allocation',()=>trigger.focus({preventScroll:true}));
  modal.firstElementChild.setAttribute('aria-label','Spaarverdeling');
  modal.firstElementChild.onkeydown=event=>{if(event.key==='Escape')close();};
}
function requiredGoalTotal(items){
  const cents = items.reduce((sum, item)=>{
    if(item.nogTeGaan <= 0) return sum;
    // F10 includes the fixed contribution for dated goals.
    const fixed = Math.max(0, Number(item.doel.vasteInleg) || 0);
    const required = item.doel.doeldatum ? item.benodigdPerMaand : Math.min(fixed, item.nogTeGaan);
    return sum + Math.round((required ?? 0) * 100);
  }, 0);
  return cents / 100;
}
function renderSavingsScreen(root,group){
  const owner=group.key,month=getSelectedMonth(),scope=financialScope();
  const editable=!switchingBook&&manageableGoalOwnerKeys().includes(owner);
  const items=group.items,planned=Math.max(0,round2(group.pot||0));
  const baseSaving=group.allowance?.baseSaving??planned;
  const unallocated=items[0]?.onverdeeld??planned;
  const saved=round2(items.reduce((sum,item)=>sum+(Number(item.doel.algespaard)||0),0));
  root.innerHTML=mobileHeader('Spaardoelen')+`
    <section class="savings-total">
      <h2>Totaal gespaard</h2><strong>${eur(saved)}</strong>
      ${savingsChart(items)}
      <form class="savings-plan">
        <label for="savingsPlan">${group.allowance?'Basisinleg deze maand':'Inleg deze maand'}</label>
        <span class="field-unit" data-unit="€"><input id="savingsPlan" type="number" inputmode="decimal" step="0.01" min="0" required value="${baseSaving.toFixed(2)}" ${editable?'':'readonly'}></span>
        <div hidden class="savings-actions"><button type="reset" class="ghost">Annuleren</button><button type="submit" class="primary">Opslaan</button></div>
      </form>
      ${group.allowance?.extraSaving?`<p class="hint">Extra uit zakgeld · ${eur(group.allowance.extraSaving)}<br>Totaal gepland · ${eur(planned)}</p>`:''}
      <div class="savings-month" role="status">${iconSvg('piggy')}Veilig te sparen<strong>${loadingSkeleton('amount','Spaarbedrag laden')}</strong></div>
      ${unallocated>0?`<div class="savings-free" role="status">${iconSvg('info')}<span>${eur(unallocated)} onverdeeld spaargeld</span></div>`:''}
    </section>
    <section class="p3-goals savings-goals" data-goal-owner="${owner}">
      <div class="savings-heading"><h2>${iconSvg('piggy')}Mijn spaardoelen</h2>
      ${editable?`<button type="button" class="primary small" data-add-goal="${owner}">${iconSvg('plus')}Toevoegen</button>`:''}</div>
      <div class="p3-goal-list">${items.map(item=>savingsGoalRow(item,owner,editable)).join('')||'<p class="hint">Nog geen spaardoelen.</p>'}</div>
      <div class="savings-required">Totaal inleg nodig voor doelen: <strong>${eur(requiredGoalTotal(items))} / maand</strong></div>
      <button type="button" class="savings-link" data-allocation>Spaarverdeling bekijken${iconSvg('next')}</button>
    </section><details class="savings-history"><summary>Spaargeschiedenis${iconSvg('next')}</summary>${savingsHistory([owner])}</details>`;
  const total=root.querySelector('.savings-total');
  const current=()=>total.isConnected&&activeTab==='spaardoelen'&&month===getSelectedMonth()&&scope===financialScope()&&owner===navigationContext().owner;
  root.querySelectorAll('.p3-favorite').forEach(button=>{
    button.onclick=()=>{if(current()&&editable)openMobileGoalEditor(owner,button.dataset.goalId);};
  });
  const form=root.querySelector('.savings-plan'),input=form.querySelector('input');
  const actions=form.querySelector('.savings-actions'),save=actions.querySelector('[type=submit]');
  input.oninput=()=>{actions.hidden=input.valueAsNumber===baseSaving;};
  form.onreset=()=>{actions.hidden=true;};
  form.onsubmit=async event=>{
    event.preventDefault();
    if(!editable||!current()||save.disabled)return;
    const value=input.valueAsNumber;
    if(!Number.isFinite(value)||value<0)return reportFieldError(input,'Vul een geldig spaarbedrag in.');
    setButtonBusy(save,true);
    try{
      if(dashboardPreview)await ensureFinancialBook();
      if(!current())return;
      if(!await commitChange(()=>setSavingsPlanForMonth(state,owner,month,value),{render:false}))return;
      if(current())renderActiveTab();
      showQuickToast('Spaarbedrag voor deze maand opgeslagen');
    }finally{setButtonBusy(save,false);}
  };
  const link=root.querySelector('[data-allocation]');
  link.onclick=()=>showSavingsAllocation(link,items,planned,unallocated);
  async function loadSavings(){
    if(dashboardPreview?.month===month&&dashboardPreview.result.profile?.accountOwner===owner&&dashboardPreview.result.kpis?.monthEndSavings)
      return dashboardPreview.result.kpis.monthEndSavings;
    if(dashboardPreview)await ensureFinancialBook();
    if(!current())return;
    const profile=primaryAccount(state.accountProfiles||[],owner);
    if(!profile)return;
    const projection=await window.FinizeLiquidity.project({accountProfileId:profile.id,asOfDate:localTransactionToday(),incomeKpis:true,monthEndSavingsMonth:month});
    return projection.monthEndSavings;
  }
  loadSavings().catch(()=>null).then(saving=>{
    if(!current())return;
    const cents=saving?.safeCents??saving?.indicativeCents;
    const monthly=cents==null?null:cents/100;
    const indicative=saving?.status==='provisional';
    const amount=total.querySelector('.savings-month strong');
    amount.textContent=monthly==null?'—':eur(monthly);
    if(indicative)amount.insertAdjacentHTML('beforebegin','<small>Indicatie</small>');
    if(monthly==null)total.querySelector('.savings-month').insertAdjacentHTML('afterend','<small role="status">Veilig te sparen is voor deze maand niet bekend.</small>');
  });
}

// The transaction tab and the account overview share the same owner and month.
let mobileLedger=null,ledgerObserver=null;
const ledgerDate=new Intl.DateTimeFormat('nl-NL',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
const ledgerDefaults=()=>({period:'month',from:getSelectedMonth(),to:getSelectedMonth(),kind:'',account:'',budget:'',order:'newest'});
function ledgerDay(value){
  const day=new Date(value+'T12:00:00Z');
  return Number.isNaN(day.getTime())?'Datum onbekend':ledgerDate.format(day);
}
const ledgerKinds=[['','Alle transacties'],['expense','Uitgaven'],['income','Inkomsten'],['transfer','Overboekingen']];
const ledgerOrders=[['newest','Nieuwste eerst'],['oldest','Oudste eerst'],['high','Hoogste bedrag'],['low','Laagste bedrag']];
function ledgerPeriodLabel(filters){
  return filters.period==='all'?(state.__finizePartialHistory?'Geladen maanden':'Alle maanden'):
    monthLabel(filters.from)+' – '+monthLabel(filters.to);
}
function ledgerFiltersActive(filters){
  return filters.period!=='month'||filters.kind||filters.account||filters.budget||filters.order!=='newest';
}
function ledgerRow(row,flat){
  const title=row.label.split(' – ')[0],amount=eur(row.amount);
  const category=row.pending?'Nog te beoordelen':row.category||'Ongecategoriseerd';
  return `<button type="button" class="ledger-row" data-ledger-id="${attrSafe(row.id)}">
    <span class="ledger-icon" aria-hidden="true">${iconSvg('receipt')}</span>
    <span class="ledger-copy"><span>${textSafe(title)}</span><small>${textSafe(category)}${flat?` · ${ledgerDay(row.date)}`:''}</small></span>
    <strong class="${row.amount>0?'ledger-credit':''}">${amount}</strong></button>`;
}
function ledgerRows(owner,view,filters){
  if(filters.period==='month'&&!filters.budget&&!filters.kind&&!filters.account)return view.transactions;
  const months=new Map();
  const rows=accountTransactionPages(owner,filters.period==='month'?getSelectedMonth():null).slice(0);
  return rows.filter(row=>filters.period!=='range'||(row.date.slice(0,7)>=filters.from&&row.date.slice(0,7)<=filters.to))
    .map(tx=>{
      const row=transactionRowView(tx);
      const transfer=['naar-spaarrekening','van-spaarrekening','interne-overboeking','maandelijkse-bijdrage','extra-bijdrage','sparen'].includes(getTransactionClassification(tx));
      row.kind=transfer?'transfer':row.amount>0?'income':'expense';
      row.accountId=tx.accountProfileId;
      if(filters.budget){
        const month=row.date.slice(0,7);
        if(!months.has(month))months.set(month,resolveVariableBudgetsForMonth(state,month,owner));
        const assigned=resolveBudgetAssignment(state,month,owner,{category:row.category,budgetItemId:tx.processing?.budgetItemId||tx.budgetItemId},months.get(month));
        row.budget=budgetNameKey(assigned?.post||assigned?.categorie);
      }
      return row;
    });
}
function ledgerMatches(row,filters,query){
  if(filters.kind&&filters.kind!==row.kind)return false;
  if(filters.account&&row.accountId!==filters.account)return false;
  if(filters.budget&&filters.budget!==(row.budget||'-'))return false;
  if(!query)return true;
  return [row.label,row.category,row.date,formatDateNL(row.date),eur(row.amount),String(row.amount).replace('.',',')]
    .some(value=>String(value||'').toLocaleLowerCase('nl-NL').includes(query));
}
function incompleteReviewHistory(){
  return state.__finizePartialHistory&&!state.__finizePeriodContext?.explicitFullHistory;
}

function renderMobileLedger(el,owner,view,screen){
  const reviewMode=screen.review;
  const filters=reviewMode?{...ledgerDefaults(),period:'all'}:screen.filters;
  const rows=reviewMode?accountTransactionPages(owner,null).pendingRows().map(tx=>transactionRowView(tx)):
    ledgerRows(owner,view,filters);
  // A monthly preview cannot rule out open items in another month.
  const pending=!reviewMode&&(dashboardPreview||incompleteReviewHistory()||
    view.transactions.some(row=>row.pending)||accountTransactionPages(owner,null).hasPending());
  const title=reviewMode?'Onverwerkte transacties':'Transacties';
  const reviewHeader=`<header class="ledger-review-header"><button type="button" class="icon-button" data-ledger-review-back aria-label="Terug naar transacties">${iconSvg('previous')}</button><h1 tabindex="-1">${title}</h1></header>`;
  el.innerHTML=(reviewMode?reviewHeader:mobileHeader(title))+`<section class="ledger-list" aria-label="${title}"></section>`;
  const header=el.querySelector('header');
  const defaults=ledgerDefaults();
  const chips=reviewMode?[]:[
    ['period',filters.period!==defaults.period&&ledgerPeriodLabel(filters)],
    ['kind',filters.kind&&ledgerKinds.find(([value])=>value===filters.kind)?.[1]],
    ['account',filters.account&&(state.accountProfiles||[]).find(row=>row.id===filters.account)?.name||filters.account],
    ['budget',filters.budget&&(screen.budgetLabel||filters.budget)],
    ['order',filters.order!==defaults.order&&ledgerOrders.find(([value])=>value===filters.order)?.[1]]
  ].filter(([,label])=>label);
  if(!reviewMode)header.insertAdjacentHTML('beforeend',`<div class="ledger-tools">
    <div class="ledger-search">
      <label>${iconSvg('search')}<input type="search" aria-label="Zoek transactie" placeholder="Zoek transactie" autocomplete="off" value="${attrSafe(screen.query)}"></label>
      <button type="button" class="icon-button" aria-label="Filters" data-ledger-filter aria-pressed="${!!ledgerFiltersActive(filters)}">${iconSvg('filter')}</button>
    </div>
    ${chips.length?`<div class="ledger-chips" aria-label="Actieve filters">${chips.map(([key,label])=>
      `<button type="button" class="ghost" data-ledger-clear="${key}" ${key==='period'?'data-ledger-period':''} aria-label="Wis filter: ${attrSafe(label)}">${textSafe(label)}${iconSvg('close')}</button>`).join('')}</div>`:''}
    <div class="ledger-actions">
      <button type="button" class="text-button" data-ledger-import>${iconSvg('download')}CSV importeren</button>
      <button type="button" class="primary small" data-ledger-add>${iconSvg('plus')}Toevoegen</button>
    </div>
    ${pending?`<button type="button" class="text-button" data-ledger-review>Transacties nakijken</button>`:''}
  </div>`);
  const list=el.querySelector('.ledger-list'),search=header.querySelector('input[type=search]');
  const current=()=>mobileLedger===screen&&list.isConnected&&activeTab===owner&&screen.month===getSelectedMonth()&&screen.scope===financialScope();
  function draw(){
    const limitKey=reviewMode?'reviewLimit':'limit';
    const query=reviewMode?'':screen.query.trim().toLocaleLowerCase('nl-NL');
    const matches=reviewMode?rows:rows.filter(row=>ledgerMatches(row,filters,query));
    if(filters.order==='oldest')matches.sort((a,b)=>a.date.localeCompare(b.date));
    const flat=['high','low'].includes(filters.order);
    if(flat)matches.sort((a,b)=>Number(a.amount>=0)-Number(b.amount>=0)||
      (filters.order==='high'?-1:1)*(Math.abs(a.amount)-Math.abs(b.amount)));
    ledgerObserver?.disconnect();
    list.innerHTML=matches.length?'':`<p class="hint" role="status">${reviewMode?'Geen onverwerkte transacties meer.':'Geen transacties gevonden.'}</p>`;
    if(reviewMode&&incompleteReviewHistory()){
      list.innerHTML='<p class="hint" role="status">Alleen geladen maanden zichtbaar. Open deze lijst opnieuw zodra je verbinding hebt om alle maanden te controleren.</p>';
    }
    let lastDate='',start=0;
    function append(){
      const batch=matches.slice(start,screen[limitKey]);
      list.insertAdjacentHTML('beforeend',batch.map(row=>{
        const heading=!flat&&row.date!==lastDate?`<h2>${ledgerDay(row.date)}</h2>`:'';
        lastDate=row.date;
        return heading+ledgerRow(row,flat);
      }).join(''));
      start+=batch.length;
      if(start>=matches.length)return;
      list.insertAdjacentHTML('beforeend','<button type="button" class="ghost" data-ledger-more>Meer transacties</button>');
      const more=list.lastElementChild;
      more.onclick=()=>{
        if(!current()||!more.isConnected)return;
        ledgerObserver?.disconnect();
        more.remove();
        screen[limitKey]+=transactionPageSize;
        append();
      };
      if(window.IntersectionObserver){
        ledgerObserver=new IntersectionObserver(entries=>{
          if(entries.some(entry=>entry.isIntersecting))more.click();
        },{rootMargin:'400px'});
        ledgerObserver.observe(more);
      }
    }
    append();
  }
  function resetList(){screen.limit=transactionPageSize;window.scrollTo(0,0);draw();}
  if(reviewMode){
    const close=()=>{
      if(!current())return;
      screen.review=false;
      renderActiveTab();
      window.scrollTo(0,screen.returnScroll);
      (el.querySelector('[data-ledger-review]')||el.querySelector('input[type=search]'))?.focus({preventScroll:true});
    };
    header.querySelector('[data-ledger-review-back]').onclick=close;
    el.onkeydown=event=>{
      if(event.key==='Escape'&&!financialRefreshBlocker())close();
    };
  }else{
    el.onkeydown=null;
    search.oninput=()=>{screen.query=search.value;resetList();};
    header.querySelector('[data-ledger-add]').onclick=()=>openContextTransactionModal(owner);
    header.querySelector('[data-ledger-import]').onclick=()=>withFinancialBook(()=>{
      if(current())window.openBankImportForOwner(owner);
    });
    const filter=header.querySelector('[data-ledger-filter]');
    filter.onclick=()=>withFinancialBook(()=>{if(current())openLedgerFilters(owner,screen,filter);});
    header.querySelectorAll('[data-ledger-clear]').forEach(button=>{
      button.onclick=()=>{
        filters[button.dataset.ledgerClear]=defaults[button.dataset.ledgerClear];
        screen.limit=transactionPageSize;
        renderActiveTab();
        (el.querySelector('[data-ledger-clear]')||el.querySelector('[data-ledger-filter]')).focus({preventScroll:true});
        window.scrollTo(0,0);
      };
    });
    const review=header.querySelector('[data-ledger-review]');
    if(review)review.onclick=async()=>{
      const stillHere=()=>mobileLedger===screen&&activeTab===owner&&screen.month===getSelectedMonth()&&screen.scope===financialScope();
      screen.returnScroll=window.scrollY;
      review.disabled=true;
      try{
        if(dashboardPreview)await ensureFinancialBook();
        if(!stillHere())return;
        if(incompleteReviewHistory()&&CloudAdapter.recordSession){
          await CloudAdapter.recordSession.openFullHistory(screen.month,'Onverwerkte transacties in alle maanden controleren');
        }
      }catch(error){
        if(!stillHere())return;
        if(dashboardPreview||!incompleteReviewHistory()){
          setFinancialViewStatus('Transacties laden mislukt. Probeer het opnieuw.');
          return;
        }
      }finally{
        review.disabled=false;
      }
      if(!stillHere())return;
      screen.reviewLimit=transactionPageSize;
      screen.review=true;
      renderActiveTab();
      window.scrollTo(0,0);
      el.querySelector('.ledger-review-header h1')?.focus({preventScroll:true});
    };
  }
  list.onclick=event=>{
    const button=event.target.closest('[data-ledger-id]');
    if(!button||!current())return;
    const id=button.dataset.ledgerId;
    const returnToReview=reviewMode?()=>requestAnimationFrame(()=>{
      if(mobileLedger!==screen||!screen.review||activeTab!==owner)return;
      const row=el.querySelector(`[data-ledger-id="${CSS.escape(id)}"]`);
      (row||el.querySelector('.ledger-review-header h1'))?.focus({preventScroll:true});
    }):undefined;
    openContextTransactionModal(owner,id,returnToReview);
  };
  draw();
}

function openLedgerFilters(owner,screen,trigger){
  const filters=screen.filters;
  const accounts=(state.accountProfiles||[]).filter(row=>row.accountOwner===owner);
  const budgets=new Map();
  const months=new Set([screen.month,...accountTransactionPages(owner,null).slice(0).map(row=>row.date.slice(0,7))]);
  for(const month of months){
    for(const row of resolveVariableBudgetsForMonth(state,month,owner)){
      const name=row.post||row.categorie;
      if(name)budgets.set(budgetNameKey(name),name);
    }
  }
  const select=(key,label,options)=>`<label>${label}<select name="${key}">${options.map(([value,name])=>
    `<option value="${attrSafe(value)}" ${filters[key]===value?'selected':''}>${textSafe(name)}</option>`).join('')}</select></label>`;
  const {modal,close}=u3AdminModal(`
    <div class="u3-admin-head"><h2>Filters</h2><button type="button" class="icon-button" data-u3-close aria-label="Sluiten">${iconSvg('close')}</button></div>
    <form>
      ${select('period','Periode',[['month','Geselecteerde maand'],['all',state.__finizePartialHistory?'Geladen maanden':'Alle maanden'],['range','Eigen bereik']])}
      <div data-ledger-range>
        <label>Van maand<input type="month" name="from" required value="${filters.from}"></label>
        <label>Tot en met maand<input type="month" name="to" required value="${filters.to}"></label>
      </div>
      ${select('kind','Transactietype',ledgerKinds)}
      ${select('account','Bankrekening',[['','Alle rekeningen'],...accounts.map(row=>[row.id,row.name||row.id])])}
      ${select('budget','Budget',[['','Alle budgetten'],...budgets,['-','Geen budget']])}
      ${select('order','Sorteren',ledgerOrders)}
      <div class="modal-actions"><button type="button" class="ghost" data-ledger-reset>Resetten</button><button type="submit" class="primary">Toepassen</button></div>
    </form>`,'ledger-filter-dialog',()=>trigger.focus({preventScroll:true}));
  const form=modal.querySelector('form'),fields=form.elements;
  function updateRange(){
    const hidden=fields.period.value!=='range';
    form.querySelector('[data-ledger-range]').hidden=hidden;
    fields.from.disabled=fields.to.disabled=hidden;
    fields.to.min=fields.from.value;
  }
  form.onchange=updateRange;
  updateRange();
  function apply(next){
    close();
    if(screen!==mobileLedger||activeTab!==owner||screen.scope!==financialScope())return;
    Object.assign(screen,{filters:next,limit:transactionPageSize,budgetLabel:next.budget==='-'?'Geen budget':budgets.get(next.budget)});
    renderActiveTab();
    window.scrollTo(0,0);
  }
  form.querySelector('[data-ledger-reset]').onclick=()=>{screen.query='';apply(ledgerDefaults());};
  form.onsubmit=event=>{
    event.preventDefault();
    const values=Object.fromEntries(new FormData(form));
    if(values.period==='range'&&(!/^\d{4}-(0[1-9]|1[012])$/.test(values.from)||!/^\d{4}-(0[1-9]|1[012])$/.test(values.to)||values.from>values.to)){
      showQuickToast('Kies een geldig maandbereik.','warning');return;
    }
    apply({...ledgerDefaults(),...values});
  };
}

function renderMobileTransactions(tabId,owner){
  const el=document.getElementById(tabId);
  if(!el)return;
  const scope=financialScope(),month=getSelectedMonth();
  const expenses=mobileDestination==='expenses';
  if(expenses||mobileLedger?.scope!==scope||mobileLedger.owner!==owner||mobileLedger.month!==month){
    const filters=ledgerDefaults();
    if(expenses)filters.kind='expense';
    mobileLedger={scope,owner,month,filters,query:'',review:false,limit:transactionPageSize};
  }
  if(mobileDestination)mobileLedger.review=false;
  renderMobileLedger(el,owner,accountMonthView(owner),mobileLedger);
  applyReadOnlyPersonalTab(el,owner);
}


/* ---------- routing / init ---------- */
function updateV4SidebarMeta(){
  const monthEl = document.getElementById('v4SidebarMonth');
  const scenarioEl = document.getElementById('v4SidebarScenario');
  if (monthEl) monthEl.textContent = monthLabel(getSelectedMonth());
  if (scenarioEl) scenarioEl.textContent = '';
}


function parkMonthControlBeforeRender(){
  const control = document.getElementById('monthControl');
  const home = document.getElementById('topActionsHome');
  if (control && home && control.parentNode !== home){
    home.insertBefore(control, home.firstChild);
  }
}

function transactionPageKey(store,owner,offset){
  return {scope:store.scope,accountProfileId:'',month:monthKey(),kind:'transactions',
    variant:JSON.stringify([owner,offset,projectionAudience()])};
}
const transactionPageWrites=new Map();
async function saveAccountTransactionPages(owner,offset,verified,sourceBasis=null){
  const store=DataAdapter.store(),key=transactionPageKey(store,owner,offset);
  if(verified?.store!==store||verified.state!==committedStateSnapshot||state.__finizePartialHistory)return;
  const firstOnly=sourceBasis!==null;
  const job=JSON.stringify([store.scope,verified.sha256,owner,key.month,projectionAudience(),firstOnly]);
  if(transactionPageWrites.has(job))return transactionPageWrites.get(job);
  const write=(async()=>{
    const known=await store.projections.readProjection(key);
    const alreadyStored=known.status==='verified'&&known.basis.sha256===verified.sha256;
    if(alreadyStored){
      if(firstOnly||known.result.count<=transactionPageSize)return;
      const last=Math.floor((known.result.count-1)/transactionPageSize)*transactionPageSize;
      const finalPage=last===offset?known:await store.projections.readProjection(transactionPageKey(store,owner,last));
      if(finalPage.status==='verified'&&finalPage.basis.sha256===verified.sha256)return;
    }
    const source=sourceBasis??await store.projections.readSourceImports();
    const current=()=>verified===DataAdapter.verifiedBase&&store===DataAdapter.store()&&
      key.month===monthKey()&&key.variant===transactionPageKey(store,owner,offset).variant;
    if(!current()||!eligibleAccountMonth(owner)||source.basis?.sha256!==verified.sha256)return;
    const rows=accountTransactionPages(owner,null,source.imports);
    const imports=new Map(source.imports.map(batch=>[batch.id,batch]));
    const filters=[{collection:'*',standaloneExpense:{physicalAccount:owner}}];
    // Prepare pages from the same ordered source selection. Readback keeps
    // using the standard verified projection path for each requested page.
    const page=(start)=>({
      key:transactionPageKey(store,owner,start),filters,
      result:{owner,offset:start,count:rows.length,
        entries:rows.slice(start,start+transactionPageSize).map(row=>transactionRowView(row,imports))}
    });
    if(!alreadyStored&&await store.projections.saveProjections([page(offset)],source.basis,source.importBasis)!=='stored')return;
    if(firstOnly)return;
    const group=[];
    for(let start=0;start<rows.length;start+=transactionPageSize){
      if(start===offset)continue;
      if(!current())return;
      group.push(page(start));
      if(group.length===12&&await store.projections.saveProjections(group.splice(0),source.basis,source.importBasis)!=='stored')
        return;
    }
    if(group.length&&current())await store.projections.saveProjections(group,source.basis,source.importBasis);
  })();
  transactionPageWrites.set(job,write);
  try{await write;}
  finally{transactionPageWrites.delete(job);}
}

async function openAccountTransactions(owner,trigger,{scrollTop=0,focusId,offset=0}={}){
  if(owner!=='gezamenlijk'&&(!canViewPersonalTab(owner)||isReadOnlyPersonalTab(owner)))return;
  const modal=document.getElementById('transactionModal'),screen=modal.firstElementChild,wasOpen=modal.classList.contains('open');
  const tab=activeTab,month=getSelectedMonth(),scope=financialScope();
  const current=()=>activeTab===tab&&getSelectedMonth()===month&&financialScope()===scope&&
    modal.firstElementChild===screen&&modal.classList.contains('open')===wasOpen;
  if(dashboardPreview&&eligibleAccountMonth(owner)){
    const preview=dashboardPreview,store=DataAdapter.store();
    const projection=await store.projections.readProjection(transactionPageKey(store,owner,offset)).catch(()=>null);
    if(!current())return;
    if(dashboardPreview===preview&&store===DataAdapter.store()&&projection?.status==='verified'&&
       projection.basis.sha256===previewHeadHash()&&projection.result.owner===owner&&projection.result.offset===offset&&
       (!focusId||projection.result.entries.some(row=>row.id===focusId))){
      const {entries,count}=projection.result;
      return renderAccountTransactions(owner,trigger,{scrollTop,focusId,offset,entries,count,
        navigate:next=>openAccountTransactions(owner,trigger,{offset:next})});
    }
  }
  if(dashboardPreview)return withFinancialBook(()=>{
    if(current())return openAccountTransactions(owner,trigger,{scrollTop,focusId,offset});
  });
  const rows=accountTransactionPages(owner,null),position=focusId?rows.indexOf(focusId):-1;
  const last=Math.max(0,Math.floor((rows.length-1)/transactionPageSize)*transactionPageSize);
  const page=position>=0?Math.floor(position/transactionPageSize)*transactionPageSize:Math.min(offset,last);
  const verified=DataAdapter.verifiedBase;
  const show=(next,options={})=>{
    setTimeout(()=>void saveAccountTransactionPages(owner,next,verified).catch(error=>
      console.warn('Transactiepagina lokaal bewaren mislukt',error)),0);
    return renderAccountTransactions(owner,trigger,{...options,offset:next,count:rows.length,navigate:show,
      entries:rows.slice(next,next+transactionPageSize).map(row=>transactionRowView(row))});
  };
  return show(page,{scrollTop,focusId});
}
function transactionPageControls(offset,count,attribute='data-transaction-pages'){
  const end=Math.min(offset+transactionPageSize,count);
  return `<div class="modal-actions" ${attribute} aria-label="Transactiepagina’s" ${count<=transactionPageSize?'hidden':''}>
    <button type="button" class="ghost" data-transaction-previous ${offset?'':'disabled'}>Vorige</button>
    <span class="hint" data-transaction-range aria-live="polite">${offset+1}–${end} van ${count}</span>
    <button type="button" class="ghost" data-transaction-next ${end>=count?'disabled':''}>Volgende</button>
  </div>`;
}

function renderAccountTransactions(owner,trigger,{scrollTop=0,focusId,offset,entries,count,navigate}){
  const modal=document.getElementById('transactionModal');
  modal.innerHTML=`<div class="modal budget-transactions-modal" role="dialog" aria-modal="true" aria-labelledby="accountTransactionsTitle">
    <div class="modal-head"><div><h2 id="accountTransactionsTitle">Alle transacties</h2><p>${textSafe(ownerLabel(owner))} · ${state?.__finizePartialHistory?'Geladen maanden':'Alle maanden'}</p></div><button type="button" class="ghost" data-close-account-transactions>Sluiten</button></div>
    <div class="budget-transactions-list"></div>
    ${transactionPageControls(offset,count)}
  </div>`;
  modal.classList.add('open');
  const close=()=>{
    modal.classList.remove('open');
    modal.innerHTML='';
    const opener=trigger.isConnected?trigger:[...document.querySelectorAll(`[data-all-transactions="${owner}"]`)].find(element=>element.getClientRects().length);
    opener?.focus({preventScroll:true});
  };
  const button=modal.querySelector('[data-close-account-transactions]');
  const list=modal.querySelector('.budget-transactions-list');
  const pages=modal.querySelector('[data-transaction-pages]');
  const previous=pages.querySelector('[data-transaction-previous]');
  const next=pages.querySelector('[data-transaction-next]');
  list.innerHTML=entries.map(tx=>renderOverviewTransactionRow(tx,owner)).join('')||
    '<p class="muted-empty">Geen transacties beschikbaar.</p>';
  const move=async(direction)=>{
    previous.disabled=true;next.disabled=true;
    await navigate(offset+direction*transactionPageSize);
    const controls=modal.classList.contains('open')&&modal.querySelector('[data-transaction-pages]');
    const after=controls?.querySelector(direction>0?'[data-transaction-next]:enabled':'[data-transaction-previous]:enabled');
    (after||controls?.querySelector('button:enabled'))?.focus({preventScroll:true});
  };
  previous.onclick=()=>void move(-1);
  next.onclick=()=>void move(1);
  button.onclick=close;
  list.scrollTop=scrollTop;
  button.focus({preventScroll:true});
  bindModalBackdrop(modal,close);
  const focusIndex=focusId?entries.findIndex(row=>row.id===focusId):-1;
  if(focusIndex>=0)list.children[focusIndex]?.querySelector('button')?.focus({preventScroll:true});
  list.onclick=event=>{
    const row=event.target.closest('.transaction-overview-row');
    if(!row)return;
    const id=row.dataset.editJointTransaction||row.dataset.editPersonalTransaction;
    const navigation={scrollTop:list.scrollTop,focusId:id,offset};
    close();
    openContextTransactionModal(owner,id,()=>openAccountTransactions(owner,trigger,navigation));
  };
}

function openBudgetTransactionsModal(category,owner='gezamenlijk',budgetItemId=''){
  if(dashboardPreview)return withFinancialBook(()=>openBudgetTransactionsModal(category,owner,budgetItemId));
  const modal=document.getElementById('transactionModal');
  const month=getSelectedMonth();
  const rows=categoryProcessingDetails(state,month,owner,{budgetOnly:true}).filter(tx=>budgetCategoryMatches(tx,category,owner,month,budgetItemId)).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
  const total=round2(rows.reduce((sum,tx)=>sum+tx.displayImpact,0));
  modal.innerHTML=`<div class="modal budget-transactions-modal"><div class="modal-head"><div><h2>${textSafe(category)}</h2><p>${monthLabel(month)} · ${rows.length} transactie${rows.length===1?'':'s'} · ${eur(total)}</p></div><button type="button" class="ghost" data-close-budget-transactions>Sluiten</button></div><div class="budget-transactions-list">${rows.length?rows.map(tx=>`<button type="button" class="budget-transaction-row" data-open-budget-transaction-id="${textSafe(tx.id)}"><span><strong>${textSafe(tx.description||tx.category||'Transactie')}</strong><small>${formatDateNL(tx.date)} · ${textSafe(tx.category||'Overig')}${tx.savingsFunded?' · gedekt '+eur(tx.savingsFunded):''}${tx.categoryOnlyRefundCorrection?' · aparte categoriecorrectie':tx.refundCorrection?' · refundcorrectie':''}</small></span><b class="${tx.displayImpact<0?'value pos':'value neg'}">${eur(tx.displayImpact)}</b></button>`).join(''):'<p class="muted-empty">Geen budgettransacties in deze categorie.</p>'}</div></div>`;
  modal.classList.add('open');
  const close=()=>{modal.classList.remove('open');modal.innerHTML='';};
  modal.querySelector('[data-close-budget-transactions]')?.addEventListener('click',close);
  bindModalBackdrop(modal,close);
  modal.querySelectorAll('[data-open-budget-transaction-id]').forEach(button=>button.addEventListener('click',()=>{const id=button.dataset.openBudgetTransactionId;close();owner==='gezamenlijk'?openJointTransactionModal(id):openPersonalTransactionModal(owner,id);}));
}

let bankAccountsSettingsOpen=false;
function projectedBankAccount(id){
  const result=dashboardPreview?.result;
  if(!id||result?.profile.id!==id||!result.balanceHistory||result.kpis?.asOfDate!==localTransactionToday())return null;
  const current=result.kpis.externalCurrentBalance||result.kpis.currentBalance;
  if(!current||current.source!=='external'&&!current.quality)return null;
  return {profile:result.profile,current,history:result.balanceHistory};
}

function openBankAccountDetails(id=''){
  if(dashboardPreview&&id&&!projectedBankAccount(id))return withFinancialBook(()=>openBankAccountDetails(id));
  bankAccountsSettingsOpen=true;activeTab='settings';
  document.getElementById('u4ImportModalRoot')?.classList.remove('open');
  window.FinizeAccounts.open(id);
}
let mobileProfilePage='';
let householdSettingsMonth=null;
let mobileDataTarget='';
let profileReturn=null;

function restoreProfilePosition(){
  if(!profileReturn)return;
  const {action,top}=profileReturn;
  profileReturn=null;
  document.querySelector(`#tab-settings [data-profile-open="${action}"]`)?.focus({preventScroll:true});
  window.scrollTo(0,top);
}

function showMobileProfile(){
  mobileProfilePage='';
  householdSettingsMonth=null;
  bankAccountsSettingsOpen=false;
  activeTab='settings';
  mobileDestination='settings';
  renderActiveTab();
  restoreProfilePosition();
}

function renderMobileProfile(root){
  const grid=root.querySelector('.u6-settings-grid');
  const pages=grid?[
    ['account','Account','person',grid.querySelector('[data-profile-section="account"]')],
    ['household','Huishouden','users',grid.querySelector('[data-profile-section="household"]')],
    ['sharing','Deelinstellingen','lock',grid.querySelector('.u6-sharing-card')]
  ].filter(([, , ,card])=>card):[];
  const row=(action,label,icon)=>`<button type="button" class="profile-link" data-profile-open="${action}" ${action==='banks'?'data-open-bank-accounts':''}>${iconSvg(icon)}<span>${label}</span>${iconSvg('next')}</button>`;
  grid?.querySelector('[data-open-bank-accounts]')?.closest('section').remove();
  const signout=root.querySelector('[data-u6-signout]');
  const back='<button type="button" class="ghost" data-profile-back>Terug naar Profiel</button>';
  const items=pages.map(([action,label,icon])=>row(action,label,icon));
  items.splice(2,0,row('banks','Bankrekeningen','wallet'));
  items.push(row('cloud','Cloudverbinding','cloud'),row('sync','Synchronisatie','refresh-cw'),row('backup','Data & back-up','download'));
  root.querySelector('.page-heading').outerHTML=renderPageHeading('Profiel');
  root.insertAdjacentHTML('beforeend',`<nav class="profile-menu" aria-label="Profiel">${items.join('')}</nav><div class="profile-back" hidden>${back}</div>`);
  const heading=root.querySelector('.page-heading h2');
  const menu=root.querySelector('.profile-menu');
  const backRow=root.querySelector('.profile-back');
  if(signout)menu.after(signout);
  grid?.querySelectorAll(':scope > section').forEach(section=>{section.hidden=true;});
  const show=action=>{
    const current=pages.find(([id])=>id===action);
    mobileProfilePage=current?action:'';
    menu.hidden=Boolean(current);
    backRow.hidden=!current;
    if(signout)signout.hidden=Boolean(current);
    if(grid)grid.hidden=!current;
    heading.textContent=current?.[1]||'Profiel';
    for(const [, , , card] of pages)card.hidden=card!==current?.[3];
    if(current)heading.tabIndex=-1;
  };
  if(grid)grid.before(backRow);
  show(mobileProfilePage);
  root.querySelector('[data-profile-back]').onclick=()=>{
    show('');
    restoreProfilePosition();
  };
  menu.addEventListener('click',event=>{
    const button=event.target.closest('[data-profile-open]');
    if(!button)return;
    const action=button.dataset.profileOpen;
    profileReturn={action,top:window.scrollY};
    if(action==='banks'){openBankAccountDetails();window.scrollTo(0,0);return;}
    if(['cloud','sync','backup'].includes(action)){
      mobileDataTarget=action;
      activeTab='data';
      renderActiveTab();
      return;
    }
    show(action);
    heading.focus({preventScroll:true});
    window.scrollTo(0,0);
  });
}

function renderSettings(){
  const root=document.getElementById('tab-settings');
  const context=update6AccountContext();
  if(!root)return;
  if(bankAccountsSettingsOpen){
    root.innerHTML=`${renderPageHeading('Bankrekeningen','Beheer rekeninggegevens en banksaldo’s.')}<div data-bank-accounts-root>${window.FinizeAccounts.render()}</div>`;
    const panel=root.querySelector('[data-bank-accounts]');
    window.FinizeAccounts.bind(root).catch(error=>{
      if(panel?.isConnected)panel.textContent='Bankrekeningen konden niet worden geladen. Open dit overzicht opnieuw. '+error.message;
    });
    return;
  }
  const bankAccountsCard=`<section class="card u6-settings-card"><div class="card-head"><h2>Bankrekeningen</h2></div><p>Bekijk en beheer je bankrekeningen, rekeninggegevens en banksaldo’s.</p><button type="button" class="ghost" data-open-bank-accounts>Bankrekeningen openen</button></section>`;
  if(!context.enabled){
    if(window.innerWidth<768){
      root.innerHTML=renderPageHeading('Profiel')+'<p class="hint" data-profile-status>'+textSafe(CloudAdapter.statusText())+'</p>';
      renderMobileProfile(root);
      return;
    }
    root.innerHTML=`${renderPageHeading('Instellingen','Beheer je bankrekeningen, gegevens en back-ups.')}<section class="card"><div class="card-head"><h2>Data & back-up</h2></div><p class="hint v4-mobile-only-block" data-profile-status></p><p class="hint">Bewaar een back-up of beheer de verbinding met je andere apparaten.</p><button type="button" class="ghost" data-tab-shortcut="data">Open Data & back-up</button></section>`;
    root.insertAdjacentHTML('beforeend',bankAccountsCard);
    root.querySelector('[data-open-bank-accounts]').onclick=()=>openBankAccountDetails();
    return;
  }
  const email=globalThis.FinizeAuth?.user?.email || '';
  const ownName=ownerLabel(context.role);
  const otherName=context.otherProfile?.displayName || ownerLabel(context.otherRole);
  const profile=context.profile || {};
  const hidden=new Set(profile.hiddenKpis || []);
  const share=profile.sharePersonalTab === true;
  const otherShared=context.otherProfile?.sharePersonalTab === true;
  const kpis=[
    ['income','Totaal inkomen'],
    ['fixed','Vaste lasten'],
    ['saving','Over deze maand'],
    ['variable','Variabel gebruikt']
  ];
  root.innerHTML=`
    ${renderPageHeading(window.innerWidth<768?'Profiel':'Instellingen','Beheer je account, huishouden, delen en back-ups op één plek.')}
    <div class="u6-settings-grid">
      <section class="card u6-settings-card" data-profile-section="account">
        <div class="card-head"><div class="card-head-title">${iconBadge('person','green','card-head-icon')}<h2>Account</h2></div></div>
        <dl class="u6-settings-list"><div><dt>Naam</dt><dd>${textSafe(ownName)}</dd></div><div><dt>E-mailadres</dt><dd>${textSafe(email)}</dd></div><div><dt>Status</dt><dd><span class="u6-status-dot"></span>Geverifieerd</dd></div></dl>
        <button type="button" class="ghost" data-u6-signout>Uitloggen</button>
      </section>
      <section class="card u6-settings-card" data-profile-section="household">
        <div class="card-head"><div class="card-head-title">${iconBadge('users','blue','card-head-icon')}<h2>Huishouden</h2></div></div>
        <div class="bank-account-form" data-house-panel></div>
        ${currentBook()?'':`
        <div class="u6-household-members"><span><b>${textSafe(ownName)}</b><small>Jij · ${textSafe(context.role)}</small></span><span><b>${textSafe(otherName)}</b><small>${context.otherProfile?'Gekoppeld':'Nog niet aangemeld'}</small></span></div>
        ${otherShared?`<button type="button" class="ghost" data-u6-open-shared="${context.otherRole}">Open gedeeld overzicht van ${textSafe(otherName)}</button>`:`<p class="u6-inline-note">Het persoonlijke overzicht van ${textSafe(otherName)} is niet gedeeld.</p>`}`}
      </section>
      <section class="card u6-settings-card u6-sharing-card">
        <div class="card-head"><div class="card-head-title">${iconBadge('lock','green','card-head-icon')}<h2>Delen</h2></div></div>
        <label class="u6-master-switch"><span><strong>Mijn persoonlijke tab delen</strong><small>${textSafe(otherName)} kan deze dan alleen bekijken.</small></span><input type="checkbox" role="switch" data-u6-share-master ${share?'checked':''}></label>
        <fieldset class="u6-kpi-sharing" ${share?'':'disabled'}><legend>Kaarten die zichtbaar zijn</legend>${kpis.map(([id,label])=>`<label class="choice-card"><input type="checkbox" data-u6-share-kpi="${id}" ${hidden.has(id)?'':'checked'}><span>${label}</span></label>`).join('')}</fieldset>
        <button type="button" class="primary" data-u6-save-sharing>Deelvoorkeuren opslaan</button>
        <div class="feedback" data-u6-sharing-feedback role="status" aria-live="polite" hidden></div>
      </section>
      <section class="card u6-settings-card">
        <div class="card-head"><div class="card-head-title">${iconBadge('cloud','blue','card-head-icon')}<h2>Cloud</h2></div></div>
        <p class="hint">Status: <strong data-profile-status>${textSafe(CloudAdapter.statusText())}</strong></p>
        <p>Via de cloud kun je deze administratie op je andere apparaten gebruiken.</p>
        <button type="button" class="ghost" data-tab-shortcut="data">Cloudverbinding openen</button>
      </section>
      <section class="card u6-settings-card u6-data-card">
        <div class="card-head"><div class="card-head-title">${iconBadge('download','green','card-head-icon')}<h2>Data & back-up</h2></div></div>
        <p>Bewaar een back-up van je gegevens, zet een back-up terug of herstel de lokale kopie.</p>
        <button type="button" class="ghost" data-tab-shortcut="data">Data & back-up beheren</button>
      </section>
    </div>`;

  root.querySelector('.u6-settings-grid').insertAdjacentHTML('afterbegin',bankAccountsCard);
  root.querySelector('[data-open-bank-accounts]').onclick=()=>openBankAccountDetails();

  const auth=globalThis.FinizeAuth, assignment=auth.assignment;
  const panel=root.querySelector('[data-house-panel]');
  const linked=!!assignment?.householdId;
  const members=auth.householdMembers || [];
  const editable=linked && currentBook()!=='personal';
  if(currentBook()){
    const roster=document.createElement('p');
    roster.textContent=linked?members.map(member=>member.displayName).join(' en '):'Je gebruikt Finize persoonlijk.';
    panel.before(roster);
    if(otherShared){
      const button=document.createElement('button');
      button.type='button';button.className='ghost';button.textContent='Open gedeeld overzicht van '+otherName;
      button.onclick=()=>{activeTab=context.otherRole;renderActiveTab();};
      panel.before(button);
    }
    if(linked && currentBook()==='personal'){
      const configure=document.createElement('button');
      configure.type='button';configure.className='ghost';configure.textContent='Huishoudadministratie openen';
      configure.onclick=()=>openBook('household','settings');panel.before(configure);
    }
  }
  function renderDivisionControls(host,month){
    const controls=document.createElement('div');
    controls.innerHTML=householdControls({linked,full:!currentBook() || members.length>=2,editable,division:allowanceDivision(state,month)});
    if(editable && window.innerWidth>=768){
      const label=document.createElement('p');
      label.className='hint';
      label.textContent='Ingangsmaand · '+monthLabel(month);
      controls.prepend(label);
    }
    host.replaceChildren(controls);
    bindHouseholdControls(controls,{auth,month,names:['dion','dara'].map(ownerLabel),
      saveDivision:(month,method,first,mode,amount)=>commitChange(target=>setAllowanceDivision(target,month,method,first,mode,amount),{render:false,throwOnError:true}),
      onJoined:()=>{history.replaceState(null,'',location.pathname+location.search);reloadAfterJoining('household','gezamenlijk');}
    });
  }
  if(editable&&window.innerWidth<768){
    const scope=financialScope();
    const month=householdSettingsMonth?.scope===scope?householdSettingsMonth.month:getSelectedMonth();
    const slot=document.createElement('div'),fields=document.createElement('div');
    panel.replaceChildren(slot,fields);
    bindSettingsMonthPicker(slot,'Ingangsmaand',month,async selected=>{
      if(!fields.isConnected)return;
      const previous=householdSettingsMonth;
      householdSettingsMonth={scope,month:selected};
      try{await ensureMonthAvailable(selected,true);}
      catch(error){householdSettingsMonth=previous;throw error;}
      if(fields.isConnected&&scope===financialScope())renderDivisionControls(fields,selected);
    });
    renderDivisionControls(fields,month);
  }else renderDivisionControls(panel,getSelectedMonth());
  if(currentBook() && (!linked || !context.otherProfile))root.querySelector('.u6-sharing-card').remove();
  const master=root.querySelector('[data-u6-share-master]');
  const fieldset=root.querySelector('.u6-kpi-sharing');
  master?.addEventListener('change',()=>{fieldset.disabled=!master.checked;});
  root.querySelector('[data-u6-save-sharing]')?.addEventListener('click',async event=>{
    const button=event.currentTarget;
    const feedback=root.querySelector('[data-u6-sharing-feedback]');
    const hiddenKpis=[...root.querySelectorAll('[data-u6-share-kpi]')].filter(input=>!input.checked).map(input=>input.dataset.u6ShareKpi);
    setButtonBusy(button,true);
    feedback.hidden=false;
    feedback.dataset.tone='info';
    feedback.textContent='Opslaan…';
    try{
      await globalThis.FinizeAuth.updateSharingPreferences({sharePersonalTab:master.checked,hiddenKpis});
      feedback.dataset.tone='success';
      feedback.textContent='Deelvoorkeuren opgeslagen.';
    }catch(error){
      feedback.dataset.tone='danger';
      feedback.textContent=String(error?.message||'Opslaan is niet gelukt.');
    }finally{setButtonBusy(button,false);}
  });
  root.querySelector('[data-u6-open-shared]')?.addEventListener('click',event=>{activeTab=event.currentTarget.dataset.u6OpenShared;renderActiveTab();});
  root.querySelector('[data-u6-signout]')?.addEventListener('click',async()=>{await CloudAdapter.signOut();await globalThis.FinizeAuth.signOut();});
  if(window.innerWidth<768)renderMobileProfile(root);
}

let dashboardNavigation=0;
function viewSkeleton(tab){
  if(['gezamenlijk','dion','dara','persoonlijk'].includes(tab)){
    return loadingSkeleton('tools','Transacties laden',2)+loadingSkeleton('rows','Transactielijst laden',6);
  }
  if(tab==='spaardoelen'){
    return loadingSkeleton('amount','Spaarsaldo laden')+loadingSkeleton('tools','Inleg laden',2)+loadingSkeleton('rows','Spaardoelen laden',4);
  }
  if(tab==='settings'||tab==='data')return loadingSkeleton('rows','Instellingen laden',5);
  return loadingSkeleton('amount','Saldo laden')+loadingSkeleton('chart','Prognose laden')+loadingSkeleton('rows','Maandoverzicht laden',4);
}

function showViewLoading(tab,bookSwitch=false){
  const root=document.querySelector('.wrap.active');
  if(!root||!bookSwitch&&(window.innerWidth>=768||!root.querySelector(':scope > .account-header')))return false;
  const transactions=['gezamenlijk','dion','dara','persoonlijk'].includes(tab);
  if(!transactions&&tab!=='spaardoelen'&&tab!=='dashboard'&&!(bookSwitch&&tab==='settings'))return false;
  const panel=document.createElement('div');
  panel.className='view-loading';
  panel.innerHTML=viewSkeleton(tab);
  root.append(panel);
  markMobileDestination();
  window.scrollTo(0,0);
  return true;
}

let renderedFinancialView;
function renderActiveTab(){
  if(switchingBook)return;
  document.querySelector('.wrap.active > .view-loading')?.remove();
  const navigation=++dashboardNavigation;
  const view=[activeTab,getSelectedMonth(),financialScope(),window.innerWidth>=768];
  const sameView=renderedFinancialView?.every((value,index)=>value===view[index]);
  const projectedAccount=!dashboardPreview?.accountChangeHash&&activeTab==='settings'&&bankAccountsSettingsOpen&&
    getSelectedMonth()===dashboardPreview?.month&&
    (!window.FinizeAccounts?.selectedId()||projectedBankAccount(window.FinizeAccounts.selectedId()));
  const projectedGoals=activeTab==='spaardoelen'&&getSelectedMonth()===dashboardPreview?.month&&
    dashboardPreview.goalImagesReady&&(!dashboardPreview.accountChangeHash||dashboardPreview.goalViewVerified);
  // Het uitgavenfilter gebruikt de brontransacties, die ontbreken in de maandpreview.
  const needsTransactions=window.innerWidth<768&&mobileDestination==='expenses';
  const cachedAccount=!needsTransactions&&dashboardPreview&&projectedAccountMonth?.owner===activeTab&&
    projectedAccountMonth.month===getSelectedMonth()&&projectedAccountMonth.sha256===previewHeadHash();
  if(dashboardPreview&&!projectedAccount&&!projectedGoals&&!cachedAccount&&
    (activeTab!=='dashboard'||getSelectedMonth()!==dashboardPreview.month||dashboardPreview.accountChangeHash)){
    const [tab,month,scope]=view;
    const current=()=>navigation===dashboardNavigation&&activeTab===tab&&getSelectedMonth()===month&&financialScope()===scope;
    const loading=setTimeout(()=>{
      if(!current())return;
      if(!sameView&&showViewLoading(tab))return;
      setFinancialViewStatus('Gegevens worden geladen. De vorige weergave blijft intussen zichtbaar.');
    },150);
    const update=async()=>{
      if(!needsTransactions&&eligibleAccountMonth(tab)){
        const account=await readAccountMonthView(tab,month);
        if(!current())return;
        if(account){
          projectedAccountMonth={...account,sha256:previewHeadHash()};
          return renderActiveTab();
        }
      }
      if(tab==='dashboard'||tab==='spaardoelen'){
        const next=tab==='spaardoelen'
          ? await readWarmGoals(activeAuthSession,month)??await readWarmDashboard(activeAuthSession,month)
          : await readWarmDashboard(activeAuthSession,month);
        if(!current())return;
        if(next&&dashboardPreview&&(tab==='dashboard'||next.result.goalView)){
          if(tab==='spaardoelen'){
            await loadGoalViewImages(next.result.goalView).catch(()=>{});
            next.goalImagesReady=true;
          }
          if(!current())return;
          dashboardPreview=next;
          return renderActiveTab();
        }
      }
      await ensureFinancialBook();
      if(current())renderActiveTab();
    };
    void update().catch(()=>{
      if(!current())return;
      const panel=document.querySelector('.wrap.active > .view-loading');
      if(panel){
        panel.textContent='Weergave niet geladen. Kies het tabblad of de maand opnieuw.';
        panel.setAttribute('role','alert');
      }else setFinancialViewStatus('Weergave niet geladen. Je ziet nog de vorige stand. Kies het tabblad of de maand opnieuw.');
    }).finally(()=>clearTimeout(loading));
    return;
  }
  if(!sameView||!deferredFinancialRefresh||!financialRefreshBlocker())stopDeferredFinancialRefresh();
  const scroll=sameView&&!mobileDestination?document.scrollingElement?.scrollTop:null;
  const result=profileSync('ui.activeTabRender',()=>withConfirmedFinancialView(()=>renderActiveTabMeasured(sameView)));
  renderedFinancialView=[activeTab,getSelectedMonth(),financialScope(),window.innerWidth>=768];
  if(scroll!==null&&document.scrollingElement?.scrollTop!==scroll)document.scrollingElement.scrollTop=scroll;
  if(!dashboardPreview&&eligibleAccountMonth(activeTab)){
    const owner=activeTab,month=getSelectedMonth(),verified=DataAdapter.verifiedBase;
    setTimeout(()=>void saveAccountMonthView(owner,month,verified).catch(error=>
      console.warn('Maandoverzicht lokaal bewaren mislukt',error)),0);
  }
  return result;
}
function renderActiveTabMeasured(sameView){
  if(currentBook()){
    const assignment=activeAuthSession.assignment;
    if(activeTab==='gezamenlijk' && !assignment.householdId)activeTab='dion';
    if(activeTab==='gezamenlijk' && currentBook()==='personal')return openBook('household',activeTab);
    if(activeTab===update6AccountContext().role && currentBook()==='household')return openBook('personal','persoonlijk');
  }
  ledgerObserver?.disconnect();
  ledgerObserver=null;
  if(window.innerWidth>=768||mobileLedger?.owner!==activeTab)mobileLedger=null;
  if(activeTab!=='dashboard')p3Dashboard?.unmount();
  if(['gezamenlijk','dion','dara'].includes(activeTab))rememberOwner(activeTab);
  if (['dion','dara'].includes(activeTab) && !canViewPersonalTab(activeTab)) activeTab='settings';
  saveBookView();
  renderMonthSelect();
  updateV4SidebarMeta();
  document.body.dataset.activeTab = activeTab;
  document.querySelectorAll('.tab-btn').forEach(b=> {
    b.classList.toggle('active', b.dataset.tab===activeTab);
    const label=b.querySelector('.u5-nav-label')?.textContent || b.querySelector('span:last-child')?.textContent;
    if(label)b.setAttribute('aria-label',label.trim());
    b.querySelector('.u5-nav-icon,.bn-icon')?.setAttribute('aria-hidden','true');
  });
  document.querySelectorAll('.wrap').forEach(w=> w.classList.toggle('active', w.id === 'tab-'+activeTab));

  parkMonthControlBeforeRender();

  let changedParts;
  try {
  if(currentBook() && ['dion','dara'].includes(activeTab) && activeTab!==update6AccountContext().role)renderSharedPersonalTab(activeTab);
  else if (activeTab==='dashboard'){
    const root=document.getElementById('tab-dashboard');
    if(sameView&&p3Dashboard?.refresh(root))changedParts=[];
    else renderDashboard();
  }
  else if (['gezamenlijk','dion','dara'].includes(activeTab)){
    const title=activeTab==='gezamenlijk'?'Gezamenlijk':ownerLabel(activeTab),tabId='tab-'+activeTab;
    if(window.innerWidth>=768)changedParts=renderPersonOrJoint(tabId,activeTab,title,sameView);
      else renderMobileTransactions(tabId,activeTab);
  }
  else if (activeTab==='spaardoelen') window.innerWidth >= 768 && window.FinizeUpdate5?.renderGoals ? window.FinizeUpdate5.renderGoals() : renderMobileSpaardoelen();
  else if (activeTab==='data') window.innerWidth >= 768 && window.FinizeUpdate5?.renderData ? window.FinizeUpdate5.renderData() : renderMobileDataTab();
  else if (activeTab==='settings') renderSettings();
  }catch(error){
    if(error.code!=='salary-person-required')throw error;
    const root=document.getElementById('tab-'+activeTab);
    const rows=selectTransactionProjections(state,{month:error.salaryReviewMonth||getSelectedMonth()}).filter(p=>p.transactionType==='salaris'&&p.effects.incomeImpact>0&&!salaryPerson(p.transaction,state));
    root.innerHTML=`<section class="card" role="alert"><h2>Salaris koppelen</h2><p>${textSafe(error.message)} Inkomsten, zakgeld en prognoses zijn tijdelijk niet beschikbaar. De oorspronkelijke betalingen blijven behouden.</p>${rows.map(p=>`<button type="button" class="ghost" data-salary-review="${attrSafe(p.transaction.id)}">${textSafe(p.transaction.description||'Salarisbetaling')} · ${eur(p.amount)}</button>`).join('')}<button type="button" class="ghost" data-tab-shortcut="data">Open Data &amp; back-up</button></section>`;
    root.querySelectorAll('[data-salary-review]').forEach(button=>button.onclick=()=>{const tx=rows.find(p=>p.transaction.id===button.dataset.salaryReview)?.transaction;if(tx)getTransactionSource(tx)==='csv'?routeImportedTransactionEdit(tx):openContextTransactionModal(getTransactionAccountContext(tx)||'gezamenlijk',tx.id);});
  }


  if (['gezamenlijk','dion','dara','spaardoelen','data','settings'].includes(activeTab)){
    document.body.dataset.activeTab = 'dashboard';
    document.body.dataset.realActiveTab = ['gezamenlijk','dion','dara'].includes(activeTab) ? 'gezamenlijk' : activeTab;
  } else {
    document.body.dataset.realActiveTab = activeTab;
  }


  const root = document.getElementById('tab-'+activeTab);
  if(window.innerWidth<768){
    if(['gezamenlijk','dion','dara','spaardoelen'].includes(activeTab)&&!isReadOnlyPersonalTab(activeTab)){
      const selector=root.querySelector('.account-header .p3-toolbar');
      selector?.querySelectorAll('[data-p3-context]').forEach(button=>button.onclick=()=>{
        selectAccount(button.dataset.p3Context==='gezamenlijk'?'gezamenlijk':navigationContext().person);
      });
    }
  }
  if(accountMotion?.playState==='running'){
    const pill=root.querySelector('.account-indicator');
    if(pill)accountMotion.effect.target=pill;
  }
  const changed=changedParts??[root];
  for(const part of changed)bindActiveTabControls(part);
  renderCloudStatus();
  placeMonthControl();
  placeDesktopPageHeading(root);
  for(const inactive of document.querySelectorAll('.wrap:not(.active) .account-header'))inactive.remove();
  if(window.innerWidth<768)updateMobileBank();
  markMobileDestination();
  positionMobilePage();
  for(const part of changed){
    window.FinizeUpdate5?.markNegativeValues(part);
    part.querySelectorAll('button[aria-label]:not(#monthPickerButton)').forEach(button=>{
      const text=button.innerText.replace(/\s+/g,' ').trim(),name=button.getAttribute('aria-label');
      if(text&&!name.includes(text))button.setAttribute('aria-label',text+' · '+name);
    });
  }
}

function markMobileDestination(requested){
  const destination=requested||(isReadOnlyPersonalTab(activeTab)||activeTab==='data'?'settings':
    ['gezamenlijk','dion','dara'].includes(activeTab)?'transactions':activeTab);
  for(const button of document.querySelectorAll('#bottomNav button')){
    const selected=button.dataset.tab===destination;
    button.classList.toggle('active',selected);
    if(selected)button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  }
}

function bindActiveTabControls(root){
  bindInputs(root);
  handleTableClicks(root);
  root.querySelector('[data-account-month-page]')?.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button||!accountTransactionPage)return;
    const next=button.hasAttribute('data-transaction-next');
    accountTransactionPage.offset+=(next?1:-1)*transactionPageSize;
    renderActiveTab();
    const controls=document.querySelector('.wrap.active [data-account-month-page]');
    (controls?.querySelector(next?'[data-transaction-next]:enabled':'[data-transaction-previous]:enabled')||
      controls?.querySelector('button:enabled'))?.focus({preventScroll:true});
  });
  handleGoalClicks(root);
  bindU3Admin(root);
  if (activeTab === 'dashboard') bindDashboardAccordionKeyboard(root);
  root.querySelectorAll('[data-tab-shortcut]').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      activeTab = btn.dataset.tabShortcut;
      renderActiveTab();
    });
  });
  root.querySelectorAll('[data-income-edit]').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      openIncomeEditModal(btn.dataset.incomeEdit, btn.dataset.incomeLabel);
    });
    btn.addEventListener('keydown',event=>{
      if(event.target===btn&&btn.tagName!=='BUTTON'&&['Enter',' '].includes(event.key)){event.preventDefault();btn.click();}
    });
  });
  bindIncomeSourceLinks(root);
  root.querySelectorAll('[data-open-income-overview]').forEach(btn=>{
    btn.addEventListener('click',event=>openIncomeOverview(btn.dataset.openIncomeOverview,event.target.closest('button')||btn));
    btn.addEventListener('keydown',event=>{
      if(event.target===btn&&btn.tagName!=='BUTTON'&&['Enter',' '].includes(event.key)){event.preventDefault();btn.click();}
    });
  });
  root.querySelectorAll('[data-open-total-income]').forEach(btn=>{
    btn.addEventListener('click', openTotalIncomeEditModal);
  });
  root.querySelectorAll('[data-open-budget-transactions]').forEach(btn=>{
    btn.addEventListener('click',()=>openBudgetTransactionsModal(btn.dataset.openBudgetTransactions,btn.dataset.budgetOwner||'gezamenlijk',btn.dataset.budgetId||''));
  });
  root.querySelectorAll('[data-open-goal-editor]').forEach(btn=>{
    btn.addEventListener('click',()=>{ const [owner,id]=btn.dataset.openGoalEditor.split(':'); openMobileGoalEditor(owner,id); });
  });
  root.querySelectorAll('[data-open-goal-manager]').forEach(btn=>{
    btn.addEventListener('click',()=>openMobileGoalManager(btn.dataset.openGoalManager));
  });
  bindDirectGoalOrdering(root);
  root.querySelectorAll('[data-add-goal]').forEach(btn=>{
    btn.addEventListener('click',async ()=>await createGoalForOwner(btn.dataset.addGoal));
  });
  root.querySelectorAll('.mobile-savings-overview .manage-section').forEach(section=>{
    section.querySelector('summary')?.addEventListener('click',event=>{
      event.preventDefault();
      openMobileGoalManager(section.dataset.goalOwner);
    });
  });
  root.querySelectorAll('[data-saving-edit]').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      openSavingEditModal();
    });
  });
  root.querySelectorAll('[data-personal-saving-edit]').forEach(btn=>{
    btn.addEventListener('click', ()=>openPersonalSavingEditModal(btn.dataset.personalSavingEdit));
  });
  root.querySelectorAll('[data-open-owner-variable]').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      openJointVariableCostsModal(false, btn.dataset.openOwnerVariable);
    });
  });
  root.querySelectorAll('[data-all-transactions]').forEach(button=>{
    button.addEventListener('click',()=>openAccountTransactions(button.dataset.allTransactions,button));
  });
  root.querySelectorAll('[data-open-joint-transaction]').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      openTransactionEntryMenu('gezamenlijk');
    });
  });
  root.querySelectorAll('[data-goal-subgoal-toggle]').forEach(button=>{
    button.addEventListener('click',()=>{
      const panel=document.getElementById(button.dataset.goalSubgoalToggle);
      if(!panel)return;
      const expanded=button.getAttribute('aria-expanded')==='true';
      button.setAttribute('aria-expanded',String(!expanded));
      panel.hidden=expanded;
    });
  });
  root.querySelectorAll('[data-open-personal-transaction]').forEach(btn=>{
    btn.addEventListener('click', ()=>openTransactionEntryMenu(btn.dataset.openPersonalTransaction));
  });
  root.querySelectorAll('[data-edit-personal-transaction]').forEach(row=>{
    const openEditor = event=>{ if (!event?.target.closest('button:not(.ux-card-primary)')) openPersonalTransactionModal(row.dataset.owner, row.dataset.editPersonalTransaction); };
    row.addEventListener('click', openEditor);
    row.addEventListener('keydown', event=>{ if (event.target === row && (event.key === 'Enter' || event.key === ' ')){ event.preventDefault(); openEditor(event); } });
  });
  root.querySelectorAll('[data-edit-joint-transaction]').forEach(row=>{
    const openEditor = event=>{
      if (event?.target.closest('button:not(.ux-card-primary)')) return;
      openJointTransactionModal(row.dataset.editJointTransaction);
    };
    row.addEventListener('click', openEditor);
    row.addEventListener('keydown', event=>{
      if (event.target === row && (event.key === 'Enter' || event.key === ' ')){
        event.preventDefault();
        openEditor(event);
      }
    });
  });
}

function placeMonthControl(){
  const control = document.getElementById('monthControl');
  const home = document.getElementById('topActionsHome');
  if (!control || !home) return;

  const activeRoot = document.getElementById('tab-' + activeTab);
  const slot = activeRoot ? activeRoot.querySelector('#mobileMonthSlot') : null;
  const wantMobile = slot && window.innerWidth <= 767;
  document.getElementById('monthPickerButton').className=wantMobile&&slot.matches('.account-month')?'account-month-label':'month-picker-btn';

  if (wantMobile && control.parentNode !== slot){
    slot.insertBefore(control,slot.querySelector('[data-month-step="1"]'));
  } else if (!wantMobile && control.parentNode !== home){
    home.insertBefore(control, home.firstChild);
  }
}
function placeDesktopPageHeading(root=document.getElementById('tab-' + activeTab)){
  const topbar = document.querySelector('.v4-main-topbar');
  if (!topbar) return;
  const parkedHeadings = [...topbar.querySelectorAll(':scope > .v4-dashboard-heading, :scope > .page-heading')];
  const activeRoot = root?.id === 'tab-' + activeTab ? root : document.getElementById('tab-' + activeTab);
  const rootHeading = activeRoot?.querySelector(':scope > .v4-dashboard-heading, :scope > .page-heading');
  const matchingParked = parkedHeadings.find(heading=>heading.dataset.headingOwner === activeTab);
  const heading = rootHeading || matchingParked;
  if (!heading || !activeRoot){
    parkedHeadings.forEach(item=>item.remove());
    return;
  }
  if (window.innerWidth >= 1024){
    parkedHeadings.forEach(item=>{ if(item !== heading)item.remove(); });
    heading.dataset.headingOwner = activeTab;
    if (heading.parentNode !== topbar) topbar.insertBefore(heading, topbar.firstChild);
  }else if (heading.parentNode !== activeRoot){
    const firstDesktopContent = activeRoot.querySelector('.u5-primary-kpis, .overview-kpi-row, .dashboard-grid, .u5-data-sections');
    activeRoot.insertBefore(heading, firstDesktopContent || activeRoot.firstChild);
    delete heading.dataset.headingOwner;
  }
}
function rescueMonthControl(){
  const control = document.getElementById('monthControl');
  const home = document.getElementById('topActionsHome');
  if (!control || !home) return;
  if (window.innerWidth > 767 && control.parentNode !== home){
    home.insertBefore(control, home.firstChild);
  }
}
window.matchMedia('(min-width:768px)').addEventListener('change',()=>{
  if(['gezamenlijk','dion','dara','spaardoelen'].includes(activeTab))renderActiveTab();
});
// Keep the loaded dashboard and chart intact when crossing the mobile breakpoint.
window.addEventListener('resize', ()=>{
  const root=document.querySelector('#tab-dashboard.active');
  const surface=root?.querySelector('.p3-surface');
  const header=root?.querySelector('.account-header');
  const mobile=window.innerWidth<768;
  if(surface&&mobile!==Boolean(header)){
    parkMonthControlBeforeRender();
    if(mobile){
      surface.querySelector('.p3-toolbar')?.remove();
      surface.querySelector('.p3-bank-detail')?.remove();
      root.insertAdjacentHTML('afterbegin',mobileHeader('Dashboard'));
      updateMobileBank();
    }else{
      header.remove();
      surface.insertAdjacentHTML('afterbegin',accountSelector());
      const balance=surface.querySelector('.p3-savings-balance');
      const profile=headerBankProfile();
      const markup=profile&&window.FinizeBank?.render(profile,{compact:true});
      if(balance&&markup){
        balance.insertAdjacentHTML('beforeend','<details class="p3-bank-detail"><summary>Bankstatus</summary>'+markup+'</details>');
        window.FinizeBank.bind(balance,profile);
      }
    }
    renderMonthSelect();
  }
  placeMonthControl();
  placeDesktopPageHeading();
});

window.addEventListener('finize:sharing-updated',()=>{
  configureUpdate6Navigation();
  if(activeTab==='settings')renderActiveTab();
});

document.getElementById('bottomNav').addEventListener('click', (e)=>{
  const btn=e.target.closest('.bottom-nav-btn');
  if(!btn)return;
  profileReturn=null;
  mobileDestination=btn.dataset.tab;
  if(mobileDestination==='settings'){
    mobileProfilePage='';
    bankAccountsSettingsOpen=false;
  }
  activeTab=mobileDestination==='transactions'?navigationContext().owner:mobileDestination;
  renderActiveTab();
});

document.getElementById('tabs').addEventListener('click', (e)=>{
  const btn = e.target.closest('.tab-btn');
  if (!btn) return;
  activeTab = btn.dataset.tab;
  renderActiveTab();
});
const saveStatusControl=document.getElementById('saveStatus');
saveStatusControl.setAttribute('role','button');
saveStatusControl.tabIndex=0;
saveStatusControl.addEventListener('keydown',event=>{
  if(event.key==='Enter'||event.key===' '){
    event.preventDefault();
    saveStatusControl.click();
  }
});
saveStatusControl.addEventListener('click', ()=>{
  if(window.FinizeImportSync?.conflictCount?.())return window.FinizeUpdate4.openConflicts();
  activeTab = 'data';
  renderActiveTab();
});
document.getElementById('monthPickerButton').addEventListener('click', (e)=>{
  e.stopPropagation();
  const control = document.getElementById('monthControl');
  if (control.classList.contains('open')) closeMonthPicker();
  else openMonthPicker();
});
document.addEventListener('click', async e=>{
  if(!e.target.closest('#monthPickerPanel,[data-month-step]'))return;
  const panel=document.getElementById('monthPickerPanel');
  if(panel.dataset.saving==='true')return;
  const yearBtn = e.target.closest('[data-month-year]');
  const monthBtn = e.target.closest('[data-month-value]');
  const step = e.target.closest('[data-month-step]');
  if(!yearBtn&&!monthBtn&&!step)return;
  panel.dataset.saving='true';panel.querySelectorAll('button').forEach(button=>button.disabled=true);
  try{
    const [year,month]=getSelectedMonth().split('-').map(Number);
    const selected=step?monthKey(new Date(year,month-1+Number(step.dataset.monthStep),1)):
      yearBtn?yearBtn.dataset.monthYear+'-'+getSelectedMonth().slice(5,7):monthBtn.dataset.monthValue;
    try{await ensureMonthAvailable(selected);}catch(error){alert(error.message);return;}
    bookView.month=selected;
    if(!yearBtn)closeMonthPicker();
    renderActiveTab();
    if(yearBtn)openMonthPicker();
  }finally{
    delete panel.dataset.saving;panel.querySelectorAll('button').forEach(button=>button.disabled=false);
  }
});
document.addEventListener('click', (e)=>{
  if (!e.target.closest('#monthControl,[data-month-year],[data-month-value]')) closeMonthPicker();
});
document.addEventListener('keydown', (e)=>{
  if (e.key === 'Escape') closeMonthPicker();
});
/* ---------- Update 2: slimme spaardoelenplanner ---------- */
const U2_SCHEMA_VERSION = 4;

// The manual base includes bought items. Subtract them once, after applying the minimum.
function goalAmounts(children,base){
  let total=0,bought=0;
  for(const child of children){
    const cents=Math.max(0,Math.round((Number(child.doelbedrag)||0)*100));
    total+=cents;
    if(child.gekocht)bought+=cents;
  }
  const free=Math.max(0,Math.round((Number(base)||0)*100)-total);
  return {target:(total+free-bought)/100,free:free/100,bought:bought/100};
}
function u2GoalTarget(goal){
  const children=goal?.subdoelen;
  return Array.isArray(children)&&children.length
    ? goalAmounts(children,goal.handmatigDoelbedrag).target
    : round2(Math.max(0,Number(goal?.doelbedrag)||0));
}
function u2GoalSaved(goal){return round2(Math.max(Number(goal?.algespaard)||0,(goal?.subdoelen||[]).reduce((sum,child)=>sum+Math.max(0,Number(child.gespaard)||0),0)));}
function u2NormalizeChildren(goal){
  const children = Array.isArray(goal.subdoelen) ? goal.subdoelen.filter(isPlainObject) : [];
  let remaining = Math.max(0, Number(goal.algespaard)||0);
  goal.subdoelen = children.map((child, index)=>{
    const target = Math.max(0, Number(child.doelbedrag)||0);
    const existing = Number(child.gespaard);
    const saved = Number.isFinite(existing) ? Math.min(target, Math.max(0, existing)) : Math.min(target, remaining);
    remaining = Math.max(0, remaining - saved);
    return {
      ...child,
      id: child.id || stableId(`subgoals:${goal.id}`,index),
      naam: String(child.naam || `Subdoel ${index+1}`),
      doelbedrag: round2(target),
      gespaard: round2(saved),
      link: String(child.link || ''),
      productInfo: normalizeProductSnapshot(child.productInfo),
      volgorde: index,
      voltooid: saved >= target && target > 0
    };
  });
  if (goal.subdoelen.length){
    goal.doelbedrag = u2GoalTarget(goal);
    goal.algespaard = u2GoalSaved(goal);
  }
}
function u2MonthHistory(owner){
  return Object.values(state.spaardoelGeschiedenis || {})
    .filter(entry=>entry?.eigenaar === owner && Array.isArray(entry.transacties))
    .sort((a,b)=>String(b.maand).localeCompare(String(a.maand)));
}
function u2AverageContribution(goal){
  const rows = u2MonthHistory(goal.eigenaar).slice(0,6);
  if (!rows.length) return null;
  const total = rows.reduce((sum, entry)=>{
    const transaction = entry.transacties.find(tx=>tx.doelId === goal.id);
    return sum + (Number(transaction?.bedrag)||0);
  },0);
  return round2(total / rows.length);
}
function u2ExpectedDate(goal, monthly, reference=getCalculationDateForSelectedMonth(getSelectedMonth(),goal.eigenaar||'gezamenlijk')){
  const target = u2GoalTarget(goal);
  let balance = u2GoalSaved(goal);
  if (target <= balance) return new Date();
  if (!(monthly > 0)) return null;
  const rate = monthlyRateFromGoal(goal);
  const date = new Date(reference.getFullYear(), reference.getMonth(), 1);
  for (let month=1; month<=1200; month++){
    balance = balance * (1 + rate) + monthly;
    date.setMonth(date.getMonth()+1);
    if (balance + .005 >= target) return new Date(date);
  }
  return null;
}
function u2Status(item){
  if (item.nogTeGaan <= 0) return {key:'voltooid', label:'Voltooid'};
  if (!(item.benodigdPerMaand > 0)) return {key:'geen-datum', label:'Doeldatum nodig'};
  const ratio = (Number(item.gemiddeldeInleg)||0) / item.benodigdPerMaand;
  if (ratio >= 1) return {key:'op-schema',label:'Op schema'};
  if (ratio >= .8) return {key:'bijna',label:'Bijna op schema'};
  return {key:'achter',label:'Achter op schema'};
}

calcDoel = function(doel, today, recapReference){
  today=recapReference??getCalculationDateForSelectedMonth(getSelectedMonth(),doel.eigenaar||'gezamenlijk');
  const doelbedrag = u2GoalTarget(doel);
  const algespaard = u2GoalSaved(doel);
  const vasteInleg = Math.max(0, Number(doel.vasteInleg)||0);
  const rendement = monthlyRateFromGoal(doel);
  const nogTeGaan = Math.max(0, round2(doelbedrag - algespaard));
  const purchased=doel.subdoelen?.some(child=>child.gekocht);
  const voortgang = doelbedrag>0 ? Math.min(1, algespaard/doelbedrag) : purchased?1:0;
  const months = monthsRemaining(doel.doeldatum, today);
  let benodigdeExtraInleg = null;
  let benodigdPerMaand = null;
  let verwachteWaarde = null;
  if (months !== null && months > 0 && doelbedrag > 0){
    const fv = futureValue(algespaard, vasteInleg, rendement, months);
    verwachteWaarde = round2(fv);
    const tekort = doelbedrag - fv;
    if (!rendement) benodigdeExtraInleg = round2(Math.max(0, tekort/months));
    else{
      const annuiteit = (Math.pow(1+rendement,months)-1)/rendement;
      benodigdeExtraInleg = round2(Math.max(0, tekort/annuiteit));
    }
    benodigdPerMaand = round2(vasteInleg + benodigdeExtraInleg);
  }else if(months===0){benodigdeExtraInleg=0;benodigdPerMaand=0;verwachteWaarde=round2(algespaard);}
  if(purchased&&nogTeGaan===0&&months!==null)benodigdPerMaand=0;
  const historieGemiddelde = u2AverageContribution(doel);
  const gemiddeldeInleg = historieGemiddelde === null ? vasteInleg : historieGemiddelde;
  const verwachteEinddatum = u2ExpectedDate(doel, gemiddeldeInleg);
  const result = {nogTeGaan,voortgang,benodigdPerMaand,benodigdeExtraInleg,verwachteWaarde,months,gemiddeldeInleg,verwachteEinddatum,historieGemiddelde};
  result.status = u2Status(result);
  return result;
};

function u2DistributeCents(totalCents, candidates, capacities){
  const output = new Map(candidates.map(item=>[item.index,0]));
  let remaining = Math.max(0,totalCents);
  let active = candidates.filter(item=>item.weight>0 && capacities[item.index]>0);
  while (remaining>0 && active.length){
    const totalWeight = active.reduce((sum,item)=>sum+item.weight,0);
    if (!(totalWeight>0)) break;
    const capped = active.filter(item=>remaining*(item.weight/totalWeight)>=capacities[item.index]-output.get(item.index));
    if (capped.length){
      const cappedIds = new Set();
      capped.forEach(item=>{
        const room = capacities[item.index]-output.get(item.index);
        output.set(item.index,output.get(item.index)+room);
        remaining -= room;
        cappedIds.add(item.index);
      });
      active = active.filter(item=>!cappedIds.has(item.index));
      continue;
    }
    const shares = active.map(item=>{
      const raw=remaining*(item.weight/totalWeight);
      return {...item,cents:Math.floor(raw),fraction:raw-Math.floor(raw)};
    });
    let assigned=shares.reduce((sum,item)=>sum+item.cents,0);
    shares.sort((a,b)=>b.fraction-a.fraction||a.index-b.index);
    for(let cent=0;cent<remaining-assigned;cent++) shares[cent%shares.length].cents++;
    shares.forEach(item=>output.set(item.index,output.get(item.index)+item.cents));
    remaining=0;
  }
  return {output,remaining};
}
calcGroep = function(doelen, spaarpotDezeMaand, today,extraSaving=0,remainingNeeds){
  const berekend = doelen.map(d=>{
    if (Array.isArray(d.subdoelen) && d.subdoelen.length){
      d.doelbedrag=u2GoalTarget(d); d.algespaard=u2GoalSaved(d);
    }
    return {doel:d,...calcDoel(d,today)};
  });
  const potCents=Math.max(0,Math.round((Number(spaarpotDezeMaand)||0)*100));
  const capacities=berekend.map(b=>Math.max(0,Math.round(b.nogTeGaan*100)));
  const vasteCents=berekend.map((b,index)=>Math.min(capacities[index],Math.max(0,Math.round((Number(b.doel.vasteInleg)||0)*100))));
  const totaalVasteCents=vasteCents.reduce((sum,value)=>sum+value,0);
  const onvoldoende=potCents<totaalVasteCents;
  const extraCents=berekend.map(()=>0);
  let resterendePotCents=onvoldoende ? potCents : Math.max(0,potCents-totaalVasteCents);
  if (!onvoldoende){
    // Eerst de maandelijkse tekorten aanvullen, daarna alleen doelen zonder einddatum.
    const dated=[],undated=[];
    const limits=berekend.map((item,index)=>{
      const room=capacities[index]-vasteCents[index];
      if(!item.doel.ratoVerdeling||room<=0)return 0;
      if(!item.doel.doeldatum){
        undated.push({index,weight:room});
        return room;
      }
      const needed=Math.min(room,remainingNeeds?.[index]??Math.round((item.benodigdeExtraInleg??0)*100));
      if(needed>0)dated.push({index,weight:needed});
      return needed;
    });
    for(const candidates of [dated,undated]){
      if(!resterendePotCents)break;
      const distributed=u2DistributeCents(resterendePotCents,candidates,limits);
      distributed.output.forEach((value,index)=>extraCents[index]=value);
      resterendePotCents=distributed.remaining;
    }
    // Only the allowance surplus may accelerate dated goals beyond this month's need.
    const surplus=Math.min(resterendePotCents,Math.round(extraSaving*100));
    if(surplus>0){
      const room=capacities.map((capacity,index)=>berekend[index].doel.ratoVerdeling
        ? capacity-vasteCents[index]-extraCents[index] : 0);
      const candidates=room.map((weight,index)=>({index,weight}));
      const distributed=u2DistributeCents(surplus,candidates,room);
      distributed.output.forEach((value,index)=>extraCents[index]+=value);
      resterendePotCents-=surplus-distributed.remaining;
    }
  }
  const totalNeeded=round2(berekend.reduce((sum,b)=>sum+(b.benodigdPerMaand||0),0));
  return berekend.map((b,index)=>{
    const result={
      ...b,
      vasteInlegWerkelijk: onvoldoende ? 0 : round2(vasteCents[index]/100),
      berekendeExtraInleg: onvoldoende ? 0 : round2(extraCents[index]/100),
      werkelijkeInleg: onvoldoende ? 0 : round2((vasteCents[index]+extraCents[index])/100),
      totaalVasteInleg:round2(totaalVasteCents/100),
      totaalBenodigd:totalNeeded,
      totaalExtraBenodigd:round2(Math.max(0,totalNeeded-totaalVasteCents/100)),
      spaarpotDezeMaand:round2(potCents/100),
      extraPot:round2(Math.max(0,potCents-totaalVasteCents)/100),
      onverdeeld:round2(resterendePotCents/100),
      onvoldoendeVasteInleg:onvoldoende
    };
    if (result.historieGemiddelde===null){
      result.gemiddeldeInleg=result.werkelijkeInleg;
      result.verwachteEinddatum=u2ExpectedDate(result.doel,result.gemiddeldeInleg);
      result.status=u2Status(result);
    }
    return result;
  });
};

function u2ActiveChild(goal){
  return (goal.subdoelen||[]).find(child=>!child.voltooid && Number(child.gespaard)<Number(child.doelbedrag)) || null;
}
function u2ApplyContribution(goal, amount){
  const fullBalance=round2(u2GoalSaved(goal)+amount);
  let cents=Math.max(0,Math.round(amount*100));
  if (goal.subdoelen?.length){
    goal.subdoelen.forEach(child=>{
      if (cents<=0) return;
      const room=Math.max(0,Math.round((Number(child.doelbedrag)||0)*100)-Math.round((Number(child.gespaard)||0)*100));
      const applied=Math.min(room,cents);
      child.gespaard=round2((Math.round((Number(child.gespaard)||0)*100)+applied)/100);
      child.voltooid=Number(child.doelbedrag)>0 && child.gespaard>=Number(child.doelbedrag);
      cents-=applied;
    });
    goal.doelbedrag=u2GoalTarget(goal);
    goal.algespaard=fullBalance;
  }else{
    goal.algespaard=round2((Number(goal.algespaard)||0)+amount);
  }
  return round2(cents/100);
}
function u2ReconcileSavingsGoals(goalIds=null){
  const runtime=window.FinizeUpdate4Runtime;
  if(runtime?.reconcileGoalSavedAmounts)runtime.reconcileGoalSavedAmounts(state,goalIds);
}
function u2SetGoalSavedAmount(goal,amount,source='manual-correction'){
  correctGoalBalance(state,goal.id,amount,{id:`saving-correction-${goal.id}-${uid()}`,createdAt:new Date().toISOString(),updatedBy:getDeviceId(),month:getSelectedMonth(),note:'Handmatige saldocorrectie'});
}
function u2HistoryKey(owner,month=getSelectedMonth()){ return `${owner}:${month}`; }
function u2IsProcessed(owner,month=getSelectedMonth()){ return !!goalViewHistory()[u2HistoryKey(owner,month)]; }
function getCalculationDateForSelectedMonth(selectedMonth=getSelectedMonth(),owner='gezamenlijk'){
  const match=String(selectedMonth||'').match(/^(\d{4})-(\d{2})$/);
  if(!match)return new Date(TODAY.getFullYear(),TODAY.getMonth(),1);
  const processed=u2IsProcessed(owner,selectedMonth);
  return new Date(Number(match[1]),Number(match[2])-1+(processed?1:0),1,12);
}
function u2FixedFallback(items,pot){
  const cents=Math.round(pot*100);
  const candidates=items.map((item,index)=>({index,weight:Math.max(0,Number(item.doel.vasteInleg)||0)})).filter(item=>item.weight>0);
  const capacities=items.map(item=>Math.max(0,Math.round(item.nogTeGaan*100)));
  const result=u2DistributeCents(cents,candidates,capacities);
  return items.map((item,index)=>round2((result.output.get(index)||0)/100));
}
function u2OpenProcessModal(owner){
  if(dashboardPreview)return withFinancialBook(()=>u2OpenProcessModal(owner));
  const month=getSelectedMonth();

  if (u2IsProcessed(owner,month)){ alert(`${monthLabel(month)} is voor ${ownerLabel(owner)} al verwerkt.`); return; }
  const goals=state.spaardoelen[owner]||[];
  const group=goalViewGroups().find(item=>item.owner===owner);
  if(!group)return;
  const pot=Math.max(0,round2(group.pot));
  const items=calcGroep(goals,pot,TODAY,group.allowance?.extraSaving);
  if (!goals.length){ alert('Voeg eerst minimaal één spaardoel toe.'); return; }
  let amounts=items.map(item=>item.werkelijkeInleg);
  const insufficient=items.some(item=>item.onvoldoendeVasteInleg);
  const modal=document.getElementById('transactionModal');
  const render=()=>{
    const total=round2(amounts.reduce((sum,value)=>sum+(Number(value)||0),0));
    const rows=items.map((item,index)=>`<label class="u2-process-row"><span><strong>${textSafe(item.doel.naam)}</strong><small>Vast ${eur(Number(item.doel.vasteInleg)||0)} · nodig ${item.benodigdPerMaand===null?'—':eur(item.benodigdPerMaand)}</small></span><input type="number" min="0" max="${item.nogTeGaan}" step="0.01" data-u2-process="${index}" value="${Number(amounts[index]).toFixed(2)}"></label>`).join('');
    modal.innerHTML=`<div class="modal u2-process-modal"><div class="u2-modal-head"><div><div class="section-kicker">${textSafe(ownerLabel(owner))}</div><h2>Spaarpot ${monthLabel(month)}</h2></div><button class="ghost" data-u2-close>Sluiten</button></div>
      ${insufficient?`<div class="u2-warning"><strong>Onvoldoende spaargeld om alle vaste inleggen uit te voeren.</strong><span>Kies automatische ratoverdeling over de vaste inleggen of pas de bedragen zelf aan.</span><button class="ghost small" data-u2-fixed-ratio>Automatisch naar rato</button></div>`:''}
      <div class="u2-process-list">${rows}</div>
      <div class="u2-process-total"><span>Spaarpot ${eur(pot)}</span><strong data-u2-total>${eur(total)}</strong></div>
      <p class="hint" data-u2-error></p>
      <div class="modal-actions"><button class="ghost" data-u2-close>Annuleren</button><button class="primary" data-u2-confirm>Spaarpot verwerken</button></div></div>`;
    modal.classList.add('open','u2-process-open');
    const refresh=()=>{
      const total=round2(amounts.reduce((sum,value)=>sum+(Number(value)||0),0));
      modal.querySelector('[data-u2-total]').textContent=eur(total);
      const error=modal.querySelector('[data-u2-error]');
      error.textContent=total>pot+.005?'De verdeling is hoger dan de beschikbare spaarpot.':'';
    };
    modal.querySelectorAll('[data-u2-process]').forEach(input=>input.addEventListener('input',()=>{
      amounts[Number(input.dataset.u2Process)]=Math.max(0,round2(bankAmount(input.value)||0)); refresh();
    }));
    modal.querySelectorAll('[data-u2-close]').forEach(btn=>btn.addEventListener('click',()=>{modal.classList.remove('open','u2-process-open');modal.innerHTML='';}));
    modal.querySelector('[data-u2-fixed-ratio]')?.addEventListener('click',()=>{amounts=u2FixedFallback(items,pot);render();});
    modal.querySelector('[data-u2-confirm]').addEventListener('click',async ()=>{
      const total=round2(amounts.reduce((sum,value)=>sum+(Number(value)||0),0));
      const invalid=amounts.some((value,index)=>value<0 || value>items[index].nogTeGaan+.005);
      if(invalid){modal.querySelector('[data-u2-error]').textContent='Een bedrag is ongeldig of hoger dan de resterende doelruimte.';return;}
      if(total>pot+.005){modal.querySelector('[data-u2-error]').textContent='De verdeling is hoger dan de beschikbare spaarpot.';return;}
      const proposed=items.map(item=>item.werkelijkeInleg);
      const ok=await commitChange(()=>{
        if (state.spaardoelGeschiedenis[u2HistoryKey(owner,month)]) throw new Error('Deze maand is al verwerkt.');
        const transactions=goals.map((goal,index)=>{
          const amount=round2(amounts[index]||0);
          const contributionId=`saving-planned-${owner}-${month}-${goal.id}`;
          state.savingsGoalLedger=Array.isArray(state.savingsGoalLedger)?state.savingsGoalLedger:[];
          if(!state.savingsGoalLedger.some(entry=>entry.id===contributionId))state.savingsGoalLedger.push({
            id:contributionId,goalId:goal.id,month,plannedAmount:amount,actualAmount:null,effectiveAmount:amount,
            status:'gepland',source:'planned',transactionId:'',active:true,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()
          });
          return {id:uid(),contributionId,type:'spaardoelInleg',doelId:goal.id,doelNaam:goal.naam,bedrag:amount,vasteInleg:Math.min(amount,Number(goal.vasteInleg)||0),ratoInleg:Math.max(0,round2(amount-(Number(goal.vasteInleg)||0))),handmatigeCorrectie:round2(amount-(proposed[index]||0))};
        });
        u2ReconcileSavingsGoals(goals.map(goal=>goal.id));
        state.spaardoelGeschiedenis[u2HistoryKey(owner,month)]={id:u2HistoryKey(owner,month),maand:month,eigenaar:owner,spaarpot:pot,verdeeld:total,onverdeeld:round2(pot-total),transacties:transactions,verwerktOp:new Date().toISOString(),updatedBy:getDeviceId()};
      },{render:false});
      if(!ok){modal.querySelector('[data-u2-error]').textContent='Verwerken is mislukt; de vorige gegevens zijn behouden.';return;}
      modal.classList.remove('open','u2-process-open');modal.innerHTML='';showQuickToast('Spaarpot verwerkt');renderActiveTab();
    });
    refresh();
  };
  render();
}


function editMobileSubgoal(parent,original,stored,apply){
  const child=original?clone(original):{id:uid(),naam:'',gespaard:0,link:''};
  const dialog=document.createElement('dialog');
  dialog.className='form-sheet goal-product';
  dialog.setAttribute('aria-labelledby','productTitle');
  dialog.innerHTML=`<form class="recurring-fields">
    <h2 id="productTitle">Subdoel ${original?'bewerken':'toevoegen'}</h2>
    <label>Naam<input name="title" data-u2-child-name value="${attrSafe(child.naam)}" placeholder="Bijv. hotel"></label>
    <label>Bedrag<span class="field-unit" data-unit="€"><input name="amount" data-u2-child-target type="number" step="0.01" min="0" inputmode="decimal" value="${child.doelbedrag??''}" placeholder="0,00"></span></label>
    <label>Productlink (optioneel)<input name="link" data-u2-child-link type="url" value="${attrSafe(child.link||'')}" placeholder="https://…"></label>
    <small role="status" hidden></small>
    <label><input type="checkbox" name="purchased" ${child.gekocht?'checked':''}> Gekocht</label>
    ${original?`<button type="button" class="danger-ghost" data-u2-child-remove>${iconSvg('trash')}Subdoel verwijderen</button>`:''}
    <div class="modal-actions"><button type="button" class="ghost">Annuleren</button><button type="submit" class="primary">Opslaan</button></div>
  </form>`;
  document.body.append(dialog);
  const form=dialog.querySelector('form'),{title,amount,link,purchased}=form.elements;
  const status=form.querySelector('small');
  let pending;
  link.onchange=()=>{
    pending=null;
    status.hidden=true;
    const url=normalizeProductUrl(link.value);
    if(!shouldFetchProductSnapshot(child,url))return;
    status.hidden=false;
    status.textContent='Productgegevens ophalen…';
    const before=amount.value;
    pending=fetchProductSnapshot(url).then(snapshot=>{
      if(!dialog.open||normalizeProductUrl(link.value)!==url)return;
      child.naam=title.value;
      applyProductSnapshot(child,snapshot);
      title.value=child.naam;
      if(amount.value===before&&snapshot.price!==null&&child.doelbedrag!=null)amount.value=child.doelbedrag;
      status.textContent=snapshot.price===null?'Product gevonden, maar geen prijs. Controleer het bedrag.':'Controleer de productgegevens.';
    }).catch(()=>{
      if(normalizeProductUrl(link.value)===url)status.textContent='Vul naam en bedrag handmatig in. De link kon niet worden gelezen.';
    });
  };
  dialog.onclose=()=>dialog.remove();
  form.querySelector('.ghost').onclick=()=>dialog.close();
  const remove=form.querySelector('[data-u2-child-remove]');
  if(remove)remove.onclick=async()=>{
    if(stored&&!await confirmRemoval('Dit subdoel verwijderen?'))return;
    if(parent.isConnected&&dialog.open){dialog.close();apply(null);}
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    const save=form.querySelector('[type=submit]');
    if(save.disabled)return;
    save.disabled=true;
    const request=pending;
    await request;
    save.disabled=false;
    if(!parent.isConnected||!dialog.open||request!==pending||!form.reportValidity())return;
    if(!title.value.trim())return reportFieldError(title,'Vul een naam in.');
    Object.assign(child,{naam:title.value.trim(),doelbedrag:round2(amount.valueAsNumber||0),link:link.value.trim(),gekocht:purchased.checked});
    dialog.close();
    apply(child);
  };
  dialog.showModal();
}
function setupMobileGoal(modal,goal,creating,drafts){
  const grid=modal.querySelector('.modal-grid'),panel=grid.parentElement;
  grid.className='goal-form';
  const field=key=>modal.querySelector('#goalEdit'+key);
  const title=field('Name'),date=field('Date'),target=field('Target'),saved=field('Saved');
  const save=field('Save'),remove=field('Delete'),monthly=field('Monthly');
  const image=field('Image').closest('label'),calculation=field('Calculation');
  const head=panel.firstElementChild,close=head.querySelector('[data-close-goal-editor]');
  head.className='recurring-head';
  head.firstElementChild.remove();
  close.className='icon-button';
  close.setAttribute('aria-label','Sluiten');
  close.innerHTML=iconSvg('close');
  head.insertAdjacentHTML('afterbegin',`<h2>Spaardoel ${creating?'toevoegen':'bewerken'}</h2>`);
  const caption=(input,label)=>{input.closest('label').firstChild.textContent=label;};
  caption(title,'Naam spaardoel');
  caption(monthly,'Vaste maandelijkse inleg (optioneel)');
  caption(saved,creating?'Beginsaldo':'Gespaard saldo');
  title.placeholder='Bijv. vakantie';
  title.required=true;
  saved.min=target.min=monthly.min='0';
  if(creating){monthly.value=target.value='';monthly.placeholder=target.placeholder='0,00';}
  caption(date,'Einddatum (optioneel)');
  const nodes=keys=>keys.map(key=>field(key).closest('label'));
  const [nameField,amountField,dateField,monthlyField,savedField,favorite,rate,period]=nodes(['Name','Target','Date','Monthly','Saved','Favorite','Return','Period']);
  const pages=Array.from({length:4},()=>Object.assign(document.createElement('section'),{className:'recurring-fields'}));
  const [identity,plan,strategy,review]=pages;
  if(creating)grid.classList.add('goal-steps');
  identity.innerHTML=`<label>Rekening<select id="u2GoalOwner">${manageableGoalOwnerKeys().map(key=>`<option value="${key}" ${key===goal.eigenaar?'selected':''}>${textSafe(ownerLabel(key))}</option>`).join('')}</select></label>`;
  identity.prepend(nameField,image);
  identity.append(favorite);
  const preview=image.querySelector('.goal-image-preview');
  image.querySelector('span').textContent='Afbeelding kiezen';
  image.querySelector('input').setAttribute('aria-label','Afbeelding kiezen');
  const placeholder=()=>{if(!preview.style.backgroundImage)preview.innerHTML=goalIcon({naam:title.value});};
  title.addEventListener('input',placeholder);
  image.querySelector('#goalEditImageRemove').addEventListener('click',placeholder);
  placeholder();
  const children=document.createElement('section');
  children.className='goal-children';
  plan.append(amountField,dateField.closest('.goal-date-row'),children);
  strategy.innerHTML=`<label><input id="u2GoalRatio" type="checkbox" ${goal.ratoVerdeling?'checked':''}> Automatische verdeling naar rato</label>
    <details class="u2-editor-details"><summary>Rendement</summary><div class="recurring-fields"></div></details>`;
  strategy.prepend(monthlyField);
  strategy.querySelector('details div').append(rate,period);
  strategy.append(calculation);
  review.append(savedField);
  remove.innerHTML=iconSvg('trash')+'Spaardoel verwijderen';
  if(creating)remove.remove();else review.append(remove);
  grid.replaceChildren(...pages);
  const owner=identity.querySelector('select'),ratio=strategy.querySelector('input[type=checkbox]');
  let base=drafts.length?goal.handmatigDoelbedrag??null:Number(target.value)||null;
  const amounts=()=>goalAmounts(drafts,base);
  const info=document.createElement('small');
  info.id='goalTargetInfo';
  info.dataset.goalFree='';
  amountField.append(info);
  target.setAttribute('aria-describedby',info.id);
  function showTarget(updateField=true){
    const {target:value,free,bought}=amounts();
    if(updateField)target.value=drafts.length||base!==null?value:'';
    info.textContent=!drafts.length?'Laat leeg om de bedragen van je subdoelen te gebruiken.':
      base===null?'Automatisch berekend uit je openstaande subdoelen.':
      eur(free)+' vrij in te vullen'+(value+bought>base?' · Basis '+eur(base):'');
  }
  target.addEventListener('input',()=>{
    base=target.value===''?null:round2(target.valueAsNumber+amounts().bought);
    showTarget(false);
  },true);
  target.addEventListener('blur',()=>{if(target.validity.valid)showTarget();});
  modal.goalDraft=()=>({eigenaar:owner.value,ratoVerdeling:ratio.checked,vastBedrag:!ratio.checked,
    handmatigDoelbedrag:base,doelbedrag:amounts().target,subdoelen:drafts.map((item,volgorde)=>({...item,volgorde}))});
  modal.finizeGoalEdit=modal.goalDraft;
  const refresh=()=>monthly.dispatchEvent(new Event('input'));
  owner.onchange=ratio.onchange=refresh;
  const marker=document.createElement('input');
  marker.type='hidden';
  children.before(marker);
  function renderChildren(changed=false){
    showTarget();
    children.innerHTML=`<div class="budget-list-head"><h3>Subdoelen</h3><button type="button" class="primary small" data-u2-add-child>${iconSvg('plus')}Toevoegen</button></div>
      ${drafts.length?'<small>Je spaart van boven naar beneden. Gekochte subdoelen tellen niet mee voor het doelbedrag.</small>':''}
      ${drafts.map((child,i)=>`<div class="goal-child" data-u2-child="${i}">
        <div><button type="button" class="icon-button" data-u2-child-up aria-label="Subdoel omhoog" ${i?'':'disabled'}>${iconSvg('previous')}</button>
        <button type="button" class="icon-button" data-u2-child-down aria-label="Subdoel omlaag" ${i===drafts.length-1?'disabled':''}>${iconSvg('next')}</button></div>
        <div><button type="button" class="goal-child-edit" data-edit-child><strong>${textSafe(child.naam)}</strong>${iconSvg('edit')}</button>
        <small>${eur(child.gespaard||0)} / ${eur(child.doelbedrag||0)}</small>
        <label><input type="checkbox" ${child.gekocht?'checked':''}> Gekocht</label></div></div>`).join('')}`;
    const edit=index=>{
      const child=drafts[index];
      editMobileSubgoal(grid,child,child&&goal.subdoelen?.some(item=>item.id===child.id),updated=>{
        drafts.splice(index,child?1:0,...(updated?[updated]:[]));
        renderChildren(true);
      });
    };
    children.querySelector('[data-u2-add-child]').onclick=()=>edit(drafts.length);
    children.querySelectorAll('[data-u2-child]').forEach((row,i)=>{
      row.querySelector('[data-edit-child]').onclick=()=>edit(i);
      row.querySelector('input').onchange=event=>{
        drafts[i].gekocht=event.target.checked;
        showTarget();
        refresh();
      };
      row.querySelectorAll('.icon-button').forEach((button,j)=>button.onclick=()=>{
        drafts.splice(i+(j?1:-1),0,...drafts.splice(i,1));
        renderChildren(true);
      });
    });
    if(changed){
      marker.value=String(Number(marker.value)+1);
      marker.dispatchEvent(new Event('input',{bubbles:true}));
    }
    refresh();
  }
  renderChildren();
  function validate(page){
    if(page===identity&&!title.value.trim()){reportFieldError(title,'Vul een naam in.');return false;}
    for(const input of page.querySelectorAll('input')){
      if(!input.validity.valid){
        const details=input.closest('details');
        if(details)details.open=true;
        input.reportValidity();
        return false;
      }
    }
    return true;
  }
  save.addEventListener('click',event=>{
    if(!pages.every(validate)){event.preventDefault();event.stopImmediatePropagation();}
  },true);
  if(!creating){
    save.insertAdjacentHTML('beforebegin','<button type="button" class="ghost">Annuleren</button>');
    save.previousElementSibling.onclick=()=>close.click();
    return;
  }
  const titles=['Personaliseer je spaardoel','Bepaal je spaardoel','Spaarstrategie','Controleer je spaardoel'];
  head.insertAdjacentHTML('afterbegin',`<button type="button" class="icon-button" aria-label="Vorige stap">${iconSvg('previous')}</button>`);
  const back=head.firstElementChild;
  const heading=document.createElement('header');
  grid.prepend(heading);
  const summary=document.createElement('dl');
  review.append(summary);
  save.insertAdjacentHTML('beforebegin','<button type="button" class="primary" data-goal-next>Volgende</button>');
  const next=save.previousElementSibling;
  save.parentElement.classList.add('goal-steps-actions');
  let step=0;
  function show(index){
    step=index;
    heading.innerHTML=`<small>Stap ${step+1} van 4</small><span class="progress-track"><span class="progress-fill" style="width:${(step+1)*25}%"></span></span><h3>${titles[step]}</h3>`;
    pages.forEach((page,i)=>page.hidden=i!==step);
    next.hidden=step===3;
    save.hidden=step!==3;
    back.hidden=step===0;
    if(step===3){
      const rows=[['Naam',title.value],['Rekening',owner.selectedOptions[0].text],['Doelbedrag',eur(amounts().target)],['Einddatum',date.value?formatDateNL(date.value):'Geen'],['Vaste inleg',eur(monthly.value||0)],['Automatische verdeling',ratio.checked?'Aan':'Uit']];
      summary.innerHTML=rows.map(([key,value])=>`<div><dt>${key}</dt><dd>${textSafe(value)}</dd></div>`).join('');
    }
    const body=grid.closest('.overlay-content');
    if(body){body.scrollTop=0;heading.tabIndex=-1;heading.focus({preventScroll:true});}
  }
  back.onclick=()=>show(step-1);
  next.onclick=()=>{if(validate(pages[step]))show(step+1);};
  show(0);
}

const u2BaseGoalEditor=openMobileGoalEditor;
openMobileGoalEditor=function(owner,id,newGoal){
  const goal=u2BaseGoalEditor(owner,id,newGoal);
  if(!goal||typeof goal.then==='function')return goal;
  const modal=document.getElementById('incomeEditModal');
  const grid=modal.querySelector('.modal-grid');
  const dateInput=modal.querySelector('#goalEditDate');
  const dateLabel=dateInput.closest('label');
  const dateRow=document.createElement('div');
  dateRow.className='goal-date-row';
  dateLabel.replaceWith(dateRow);
  const clearDate=document.createElement('button');
  clearDate.type='button';
  clearDate.className='icon-button';
  clearDate.setAttribute('aria-label','Einddatum wissen');
  clearDate.innerHTML=iconSvg('close');
  dateRow.append(dateLabel,clearDate);
  clearDate.hidden=!dateInput.value;
  dateInput.addEventListener('input',()=>{clearDate.hidden=!dateInput.value;});
  clearDate.onclick=()=>{
    dateInput.value='';
    dateInput.dispatchEvent(new Event('input',{bubbles:true}));
    dateInput.focus({preventScroll:true});
  };
  const targetInput=modal.querySelector('#goalEditTarget');
  let drafts=clone(goal.subdoelen||[]);
  if(window.innerWidth<768){
    setupMobileGoal(modal,goal,Boolean(newGoal),drafts);
    return;
  }
  const productLookups=new Map();
  const ownerField=document.createElement('label');
  ownerField.innerHTML=`Eigenaar<select id="u2GoalOwner">${manageableGoalOwnerKeys().map(value=>`<option value="${value}" ${value===owner?'selected':''}>${textSafe(ownerLabel(value))}</option>`).join('')}</select>`;
  const ratioField=document.createElement('label');
  ratioField.className='u2-checkbox';
  ratioField.innerHTML=`<input id="u2GoalRatio" type="checkbox" ${goal.ratoVerdeling?'checked':''}> Meedoen aan automatische ratoverdeling`;
  const section=document.createElement('section');
  section.className='full u2-subgoal-editor';
  const renderChildren=()=>{
    section.innerHTML=`<div class="u2-subgoal-head"><div><h3>Subdoelen</h3><p>Er wordt altijd van boven naar beneden gespaard.</p></div><button type="button" class="ghost small" data-u2-add-child>+ Subdoel</button></div><div class="u2-subgoal-list">${drafts.map((child,index)=>`<div class="u2-subgoal-row" draggable="true" data-u2-child="${index}"><span class="u2-drag" title="Sleep om te verplaatsen">⋮⋮</span><label>Naam<input aria-label="Naam subdoel" data-u2-child-name="${index}" value="${textSafe(child.naam||'')}"></label><label>Doelbedrag<span class="field-unit" data-unit="€"><input aria-label="Doelbedrag subdoel" type="number" min="0" step="0.01" data-u2-child-target="${index}" value="${Number(child.doelbedrag)||0}"></span></label><label>Link (optioneel)<input aria-label="Link subdoel" type="url" data-u2-child-link="${index}" value="${textSafe(child.link||'')}" placeholder="Optionele link"></label><span>${eur(Number(child.gespaard)||0)}</span><button type="button" class="ghost small" data-u2-child-up="${index}" ${index===0?'disabled':''}>↑</button><button type="button" class="ghost small" data-u2-child-down="${index}" ${index===drafts.length-1?'disabled':''}>↓</button><button type="button" class="danger-ghost small" aria-label="Subdoel verwijderen" data-u2-child-remove="${index}">×</button></div>`).join('')||'<p class="hint">Nog geen subdoelen. Het hoofddoelbedrag blijft handmatig instelbaar.</p>'}</div>`;
    targetInput.disabled=drafts.length>0;
    if(drafts.length) targetInput.value=u2GoalTarget({...goal,subdoelen:drafts});
    const sync=()=>{
      section.querySelectorAll('[data-u2-child-name]').forEach(input=>drafts[Number(input.dataset.u2ChildName)].naam=input.value);
      section.querySelectorAll('[data-u2-child-target]').forEach(input=>drafts[Number(input.dataset.u2ChildTarget)].doelbedrag=Math.max(0,round2(bankAmount(input.value)||0)));
      section.querySelectorAll('[data-u2-child-link]').forEach(input=>drafts[Number(input.dataset.u2ChildLink)].link=input.value);
      if(drafts.length) targetInput.value=u2GoalTarget({...goal,subdoelen:drafts});
    };
    const lookupProduct=async input=>{
      sync();
      const index=Number(input.dataset.u2ChildLink);
      const child=drafts[index];
      const url=normalizeProductUrl(input.value);
      if(!child||!shouldFetchProductSnapshot(child,url))return;
      const lookupKey=child.id||String(index);
      const promise=fetchProductSnapshot(url).then(snapshot=>{
        const current=drafts.find(item=>(item.id||'')===(child.id||''))||drafts[index];
        if(!current||normalizeProductUrl(current.link)!==url)return;
        applyProductSnapshot(current,snapshot);
        const row=section.querySelector(`[data-u2-child="${drafts.indexOf(current)}"]`);
        const nameInput=row?.querySelector('[data-u2-child-name]');
        const target=row?.querySelector('[data-u2-child-target]');
        if(nameInput)nameInput.value=current.naam||'';
        if(target)target.value=Number(current.doelbedrag)||0;
        if(drafts.length)targetInput.value=u2GoalTarget({...goal,subdoelen:drafts});
        if(snapshot.price===null)showQuickToast('Product gevonden, maar geen prijs. Vul het bedrag handmatig in.','warning');
      }).catch(error=>{
        console.info('Productinformatie bij subdoel niet automatisch aangevuld.',error?.message||error);
        showQuickToast('Link kon niet worden gelezen. Vul naam en bedrag handmatig in.','warning');
      }).finally(()=>productLookups.delete(lookupKey));
      productLookups.set(lookupKey,promise);
      return promise;
    };
    section.querySelector('[data-u2-add-child]')?.addEventListener('click',()=>{sync();drafts.push({id:uid(),naam:'Nieuw subdoel',doelbedrag:0,gespaard:0,link:'',voltooid:false});renderChildren();});
    section.querySelectorAll('[data-u2-child-remove]').forEach(btn=>btn.addEventListener('click',()=>{sync();drafts.splice(Number(btn.dataset.u2ChildRemove),1);renderChildren();}));
    const move=(from,to)=>{sync();if(to<0||to>=drafts.length)return;const [child]=drafts.splice(from,1);drafts.splice(to,0,child);renderChildren();};
    section.querySelectorAll('[data-u2-child-up]').forEach(btn=>btn.addEventListener('click',async ()=>await move(Number(btn.dataset.u2ChildUp),Number(btn.dataset.u2ChildUp)-1)));
    section.querySelectorAll('[data-u2-child-down]').forEach(btn=>btn.addEventListener('click',async ()=>await move(Number(btn.dataset.u2ChildDown),Number(btn.dataset.u2ChildDown)+1)));
    let dragIndex=null;
    section.querySelectorAll('[data-u2-child]').forEach(row=>{
      row.addEventListener('dragstart',()=>{sync();dragIndex=Number(row.dataset.u2Child);row.classList.add('dragging');});
      row.addEventListener('dragend',()=>row.classList.remove('dragging'));
      row.addEventListener('dragover',event=>event.preventDefault());
      row.addEventListener('drop',async event=>{event.preventDefault();const target=Number(row.dataset.u2Child);if(dragIndex!==null&&dragIndex!==target)await move(dragIndex,target);});
    });
    section.querySelectorAll('input').forEach(input=>input.addEventListener('input',sync));
    section.querySelectorAll('[data-u2-child-link]').forEach(input=>input.addEventListener('change',()=>lookupProduct(input)));
  };
  grid.insertBefore(ownerField,grid.firstChild);
  grid.insertBefore(ratioField,grid.querySelector('.goal-calculation-card'));
  grid.insertBefore(section,grid.querySelector('.goal-calculation-card'));
  renderChildren();
  modal.querySelector('#goalEditSave').addEventListener('click',async event=>{
    if(!productLookups.size)return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const button=event.currentTarget;
    button.disabled=true;
    await Promise.allSettled([...productLookups.values()]);
    button.disabled=false;
    button.click();
  },{capture:true});
  const u2CloseButton=modal.querySelector('[data-close-goal-editor]');
  const u2CloseEditor=event=>{
    event.preventDefault();
    event.stopImmediatePropagation();
    modal.classList.remove('open','goal-detail-editor-open');
    modal.innerHTML='';
    renderActiveTab();
  };
  if(u2CloseButton){
    u2CloseButton.onclick=u2CloseEditor;
    u2CloseButton.addEventListener('pointerup',u2CloseEditor,{once:true});
  }
  modal.finizeGoalEdit=()=>{
    section.querySelectorAll('input').forEach(input=>input.dispatchEvent(new Event('input')));
    const newOwner=modal.querySelector('#u2GoalOwner').value;
    if(!manageableGoalOwnerKeys().includes(newOwner))return;
    const extras={
      naam:modal.querySelector('#goalEditName').value.trim(),
      doelbedrag:round2(bankAmount(modal.querySelector('#goalEditTarget').value)||0),
      doeldatum:modal.querySelector('#goalEditDate').value,
      vasteInleg:Math.max(0,round2(bankAmount(modal.querySelector('#goalEditMonthly').value)||0)),
      rendement:(bankAmount(modal.querySelector('#goalEditReturn').value)||0)/100,
      rendementPeriode:modal.querySelector('#goalEditPeriod').value,
      favoriet:modal.querySelector('#goalEditFavorite').checked,
      eigenaar:newOwner,
      ratoVerdeling:modal.querySelector('#u2GoalRatio').checked,
      vastBedrag:!modal.querySelector('#u2GoalRatio').checked,
      handmatigDoelbedrag:drafts.length?goal.handmatigDoelbedrag??null:Number(targetInput.value)||null,
      subdoelen:drafts.map((child,index)=>({...child,volgorde:index}))
    };
    u2NormalizeChildren(extras);
    return extras;
  };
  const calculation=grid.querySelector('.goal-calculation-card');
  const settingsDetails=document.createElement('details');
  settingsDetails.className='full u2-editor-details';
  settingsDetails.innerHTML='<summary>Verdeling en eigenaar</summary><div class="manage-body u2-editor-settings"></div>';
  grid.insertBefore(settingsDetails,ownerField);
  settingsDetails.querySelector('.manage-body').append(ownerField,ratioField);
  const subgoalDetails=document.createElement('details');
  subgoalDetails.className='full u2-editor-details';
  subgoalDetails.innerHTML=`<summary>Subdoelen${drafts.length?` (${drafts.length})`:''}</summary><div class="manage-body"></div>`;
  grid.insertBefore(subgoalDetails,section);
  subgoalDetails.querySelector('.manage-body').appendChild(section);
  if(calculation){
    const calculationDetails=document.createElement('details');
    calculationDetails.className='full u2-editor-details';
    calculationDetails.innerHTML='<summary>Prognose en maandberekening</summary><div class="manage-body"></div>';
    grid.insertBefore(calculationDetails,calculation);
    calculationDetails.querySelector('.manage-body').appendChild(calculation);
  }
};

/* ---------- Update 3: rekenlaag en administratieve acties ---------- */
function u3IncomeOccurrences(month=getSelectedMonth()){
  return u3PlannedOccurrences(resolveIncomeSourcesForMonth(state,month),month).map(row=>{
    const source=row.source;
    return {...row,source,type:source?.type||'overig',owner:source?.eigenaar||'gezamenlijk',meetellenVoorVerdeling:!!source?.meetellenVoorVerdeling};
  });
}
function u3FixedOccurrences(month=getSelectedMonth(),scenario=null,candidate=state){
  return u3PlannedOccurrences(resolveFixedExpensesForMonth(candidate,month),month);
}
function resolveMonthlyIncome(owner,month=getSelectedMonth()){
  const result=actualIncomeForMonth(state,month,owner==='total'?null:owner);
  return {amount:result.amount,source:result.source};
}
function u3ActualIncome(month=getSelectedMonth(),financialFor=null){
  return resolveMonthlyIncome(financialFor||'total',month).amount;
}
function u3ActualExpenses(month=getSelectedMonth(),financialFor=null){return sumTransactionEffects(state,'realExpense',{month,owner:financialFor});}
function u3ExpectedIncome(month=getSelectedMonth(),financialFor=null){
  return round2(u3IncomeOccurrences(month).filter(row=>!financialFor||row.financialFor===financialFor).reduce((sum,row)=>sum+Number(row.amount||0),0));
}
function u3PlannedFixedTotal(month=getSelectedMonth(),financialFor=null){
  return round2(u3FixedOccurrences(month).filter(row=>!financialFor||row.financialFor===financialFor).reduce((sum,row)=>sum+Number(row.amount||0),0));
}
function u3VariableBudgets(owner,month=getSelectedMonth()){
  return resolveVariableBudgetsForMonth(state,month,owner);
}
function u3BudgetSummary(owner,month=getSelectedMonth(),scenario=null){
  const budgets=u3VariableBudgets(owner,month,scenario);
  const map=new Map();
  const ensure=(label,budget=null)=>{
    label=String(label||'Overig').trim()||'Overig';
    const key=label.toLocaleLowerCase();
    if(!map.has(key))map.set(key,{category:label,budget,actual:0});
    else if(budget!==null&&map.get(key).budget===null)map.get(key).budget=0;
    return map.get(key);
  };
  budgets.forEach(row=>{
    const label=String(row.post||row.categorie||'Overig').trim()||'Overig';
    const target=ensure(label,0);
    target.budget=round2((target.budget||0)+(Number(row.bedrag)||0));
  });
  u3FixedOccurrences(month).filter(row=>row.financialFor===owner).forEach(occurrence=>{
    const target=ensure(occurrence.categorie||'Vaste lasten',0);target.budget=round2((target.budget||0)+Number(occurrence.amount||0));
  });
  categoryFinancialActuals(state,month,owner).forEach(p=>{const target=ensure(p.category,null);target.actual=round2(target.actual+p.budgetImpact);target.realExpense=p.realExpense;target.savingsFunded=p.savingsFunded;target.refundCorrection=p.refundCorrection;target.categoryOnlyRefundCorrection=p.categoryOnlyRefundCorrection;});
  return [...map.values()].map(row=>({...row,difference:round2((row.budget??0)-row.actual),status:row.budget===null?'geen-budget':row.actual>row.budget?'overschreden':'resterend'}));
}
function u3ReserveDelta(owner,month=getSelectedMonth(),scenario=null){
  return round2(u3BudgetSummary(owner,month,scenario).reduce((sum,row)=>sum+row.difference,0));
}
function u3ReserveBalance(owner,throughMonth='9999-12'){
  return round2((state.reserveLedger||[]).filter(row=>row.owner===owner&&String(row.month||'')<=throughMonth&&row.status!=='vervallen').reduce((sum,row)=>sum+(Number(row.amount)||0),0));
}
function u3OpeningBalance(account,month){
  const setting=state.accountSettings?.[account]||{openingBalance:0,effectiveMonth:month};
  const history=setting.historicalBalances || historicalAccountBalances(state,account);
  const previous=history.find(record=>record.month<month);
  return round2(Number(previous?.administrativeEnd ?? setting.openingBalance)||0);
}
function u3ConfirmedTransfersInCalendarMonth(account,month){
  const banks=currentBankTransactions({month}),keys=new Set(banks.map(tx=>tx.bankSourceId||tx.id));
  const actualIds=new Set([...banks.map(tx=>tx.id),...(state.transactions||[]).filter(tx=>keys.has(tx.bankSourceId||tx.id)).map(tx=>tx.id)]);
  return (state.internalTransfers||[]).filter(row=>row.status==='uitgevoerd'&&String(row.date||'').slice(0,7)===month&&!actualIds.has(row.actualTransactionId)&&!(row.transactionIds||[]).some(id=>actualIds.has(id))).reduce((sum,row)=>{
    const amount=Number(row.actualAmount??row.calculatedAmount)||0;
    if(row.sourceAccount===account) return sum-amount;
    if(row.targetAccount===account) return sum+amount;
    return sum;
  },0);
}
function u3AccountControl(month=getSelectedMonth()){
  const result={};
  U3_ACCOUNTS.forEach(account=>{
    const opening=u3OpeningBalance(account,month);
    const transactionDelta=currentBankTransactions({month,account}).reduce((sum,tx)=>sum+tx.bankAmount,0);
    const transferDelta=u3ConfirmedTransfersInCalendarMonth(account,month);
    const corrections=(state.monthCorrections||[]).filter(row=>row.account===account&&row.effectiveMonth===month&&row.status!=='vervallen').reduce((sum,row)=>sum+(Number(row.amount)||0),0);
    result[account]={opening,transactionDelta:round2(transactionDelta),transferDelta:round2(transferDelta),corrections:round2(corrections),calculatedEnd:round2(opening+transactionDelta+transferDelta+corrections)};
  });
  return result;
}
function u3CreateAdvanceForTransaction(tx){
  const account=getTransactionAccountContext(tx,{accountProfiles:state.accountProfiles||[]})||tx.account||tx.owner;
  const financialFor=getTransactionFinancialDestination(tx);
  if(account===financialFor||!U3_ACCOUNTS.includes(account)||!U3_ACCOUNTS.includes(financialFor))return null;
  const existing=(state.advanceLedger||[]).find(row=>row.transactionId===tx.id);
  if(existing)return existing;
  const incoming=tx.kind==='inkomen';
  const debtor=incoming?account:financialFor;
  const creditor=incoming?financialFor:account;
  const amount=round2(Math.abs(Number(tx.amount)||0));
  const row={id:`advance-${tx.id}`,transactionId:tx.id,month:transactionMonth(tx),debtor,creditor,originalAmount:amount,outstandingAmount:amount,status:amount?'open':'voldaan',createdAt:new Date().toISOString(),settlementTransferIds:[]};
  state.advanceLedger.push(row);
  return row;
}
function u3OpenAdvances(month=null){
  return (state.advanceLedger||[]).filter(row=>row.active!==false&&row.status!=='voldaan'&&Number(row.outstandingAmount)>0&&(!month||row.month<=month));
}
function u3NetAdvances(month=getSelectedMonth()){
  const pairs=new Map();
  u3OpenAdvances(month).forEach(row=>{
    const forward=`${row.debtor}|${row.creditor}`;
    const amount=Number(row.outstandingAmount)||0;
    pairs.set(forward,(pairs.get(forward)||0)+amount);
  });
  const result=[];
  pairs.forEach((amount,key)=>{
    let [debtor,creditor]=key.split('|');
    if(amount>.004)result.push({debtor,creditor,amount:round2(amount)});
  });
  return result;
}
function u3MonthSummary(month=getSelectedMonth()){
  const scenarioResult=calcScenario(state,month);
  const actualIncome=u3ActualIncome(month);
  const actualExpenses=u3ActualExpenses(month);
  return {
    month,expectedIncome:u3ExpectedIncome(month),actualIncome,
    plannedFixed:u3PlannedFixedTotal(month),actualExpenses,monthResult:round2(actualIncome-actualExpenses),
    allowanceDion:round2(scenarioResult.dion.zakgeld),allowanceDara:round2(scenarioResult.dara.zakgeld),
    jointSaving:round2(scenarioResult.spaarpotDezeMaand),
    reserve:{gezamenlijk:u3ReserveDelta('gezamenlijk',month),dion:u3ReserveDelta('dion',month),dara:u3ReserveDelta('dara',month)}
  };
}
function u3LiveFinancialSnapshot(month=getSelectedMonth()){
  const forecast=monthlyFinancialForecast(month),owners=forecast.owners;
  const income={dion:owners.dion.income,dara:owners.dara.income,joint:owners.gezamenlijk.income,total:forecast.household.income,sources:{dion:owners.dion.salarySource,dara:owners.dara.salarySource,joint:'transactions',total:'forecast'}};
  const variableExpenses={dion:owners.dion.variableBurden,dara:owners.dara.variableBurden,joint:owners.gezamenlijk.variableBurden};variableExpenses.total=round2(variableExpenses.dion+variableExpenses.dara+variableExpenses.joint);
  const fixedExpenses=round2(U3_ACCOUNTS.reduce((sum,owner)=>sum+owners[owner].fixedBurden,0)),savings=round2(U3_ACCOUNTS.reduce((sum,owner)=>sum+owners[owner].savingsDeposit,0));
  const contributions={dion:0,dara:0,joint:0,total:0};
  (state.savingsGoalLedger||[]).filter(entry=>entry.active!==false&&entry.month===month&&entry.source!=='planned'&&!['geannuleerd','teruggedraaid'].includes(entry.status)).forEach(entry=>{const owner=U3_ACCOUNTS.find(owner=>(state.spaardoelen?.[owner]||[]).some(goal=>goal.id===entry.goalId))||'gezamenlijk';const key=owner==='gezamenlijk'?'joint':owner;contributions[key]=round2(contributions[key]+Number(entry.effectiveAmount||0));});contributions.total=round2(contributions.dion+contributions.dara+contributions.joint);
  return {month,version:3,income,actualIncome:forecast.household.actualIncome,fixedExpenses,variableExpenses,refunds:forecast.household.refundCashflow,savings,unusedSavings:forecast.household.unusedSavings,savingsFunded:forecast.household.savingsFunded,realExpense:forecast.household.realExpense,allowance:{dion:owners.dion.allowance,dara:owners.dara.allowance},contributions,remaining:forecast.household.available,goalAllocations:(state.savingsGoalLedger||[]).filter(entry=>entry.month===month&&entry.active!==false).map(entry=>({id:entry.id,goalId:entry.goalId,amount:round2(Number(entry.effectiveAmount)||0),status:entry.status}))};
}
function getMonthFinancialResult(month=getSelectedMonth()){
  if(state.__finizePartialHistory&&!state.verifiedPeriods.includes(month)){
    const result=state.__finizePeriodContext?.summaries?.[month]?.application?.monthResult;
    if(!result)throw Object.assign(new Error('De geverifieerde financiële maandprojectie ontbreekt.'),{code:'period-incomplete'});
    return clone(result);
  }
  return u3LiveFinancialSnapshot(month);
}
function u3ApplyTransferToAdvances(transfer,amount){
  if(!String(transfer.type||'').includes('voorschot'))return;
  let remaining=round2(amount);
  u3OpenAdvances(transfer.month).filter(row=>row.debtor===transfer.sourceAccount&&row.creditor===transfer.targetAccount).sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt))).forEach(row=>{
    if(remaining<=0)return;
    const applied=Math.min(remaining,Number(row.outstandingAmount)||0);
    row.outstandingAmount=round2((Number(row.outstandingAmount)||0)-applied);
    if(row.outstandingAmount<=.004){row.outstandingAmount=0;row.status='voldaan';}
    row.settlementTransferIds=Array.isArray(row.settlementTransferIds)?row.settlementTransferIds:[];
    if(!row.settlementTransferIds.includes(transfer.id))row.settlementTransferIds.push(transfer.id);
    remaining=round2(remaining-applied);
  });
}
function u3ConfirmTransfer(id,actualAmount,date,status='uitgevoerd'){
  const transfer=(state.internalTransfers||[]).find(row=>row.id===id);
  if(!transfer)return false;

  if(transfer.status==='uitgevoerd'&&status==='uitgevoerd')return true;
  transfer.actualAmount=round2(Math.max(0,Number(actualAmount)||0));transfer.date=date||u3IsoDate(new Date());transfer.status=status;
  transfer.correction=round2(transfer.actualAmount-(Number(transfer.calculatedAmount)||0));
  if(status==='uitgevoerd'){
    u3ApplyTransferToAdvances(transfer,transfer.actualAmount);
    if(Math.abs(transfer.correction)>.004){
      const [year,month]=transfer.month.split('-').map(Number);
      const nextMonth=monthKey(new Date(year,month,1));
      const id=`transfer-correction-${transfer.id}`;
      if(!state.monthCorrections.some(row=>row.id===id))state.monthCorrections.push({id,month:transfer.month,account:transfer.sourceAccount,effectiveMonth:nextMonth,amount:round2(-transfer.correction),reason:'Afwijkend uitgevoerde interne overboeking',transferId:transfer.id,status:'actief',createdAt:new Date().toISOString()});
    }
  }
  return true;
}
function u3SuggestedRecognition(description,account,amount){
  const text=bankText(description);
  return (state.recognitionRules||[]).map(rule=>{
    let score=0;
    if(rule.text&&text.includes(bankText(rule.text)))score+=5;
    if(rule.counterparty&&text.includes(bankText(rule.counterparty)))score+=3;
    if(rule.account&&rule.account===account)score+=2;
    if(Number.isFinite(Number(rule.amount))&&Math.abs(Math.abs(Number(amount))-Math.abs(Number(rule.amount)))<=Number(rule.tolerance||5))score+=2;
    return {rule,score};
  }).filter(row=>row.score>0).sort((a,b)=>b.score-a.score)[0]?.rule||null;
}
function u3RememberRecognition(tx){
  const text=bankText(tx.description);
  if(!text)return;
  const id=`recognition-${tx.account}-${text}`.replace(/[^a-z0-9_-]/g,'-').slice(0,180);
  const next={id,text,counterparty:'',account:tx.account,category:tx.category||'Overig',fixedExpenseId:tx.fixedExpenseId||'',incomeSourceId:tx.incomeSourceId||'',financialFor:tx.financialFor||tx.account,amount:round2(Math.abs(Number(tx.amount)||0)),tolerance:Math.max(5,round2(Math.abs(Number(tx.amount)||0)*.15)),updatedAt:new Date().toISOString()};
  const index=state.recognitionRules.findIndex(row=>row.id===id);
  if(index>=0)state.recognitionRules[index]=next;else state.recognitionRules.unshift(next);
  state.recognitionRules=state.recognitionRules.slice(0,300);
}

function u3PendingReviews(month=getSelectedMonth()){
  return (state.transactionReviewQueue||[]).filter(row=>(row.reviewStatus||'te-controleren')==='te-controleren'&&String(row.date||'').slice(0,7)===month);
}
function u3AccountLabel(value){return ownerLabel(value||'gezamenlijk');}
function u3AdminModal(html,extraClass='',onClose=renderActiveTab){
  const modal=document.getElementById('incomeEditModal');
  modal.innerHTML=`<div class="modal u3-admin-modal ${extraClass}" role="dialog" aria-modal="true">${html}</div>`;
  modal.classList.add('open','u3-admin-open');
  const close=()=>{modal.classList.remove('open','u3-admin-open');modal.innerHTML='';onClose();};
  modal.querySelectorAll('[data-u3-close]').forEach(button=>button.addEventListener('click',close));
  return {modal,close};
}
function bindU3Admin(root){
  root.querySelectorAll('[data-u3-open]').forEach(button=>button.addEventListener('click',async ()=>{
    const view=button.dataset.u3Open;
    if(view==='planning')u3OpenPlanning(button.dataset.u3PlanningOwner||'');
    else if(view==='review')u3OpenReview();
    else if(view==='actual-income'){
      const month=getSelectedMonth();
      if(month>localTransactionToday().slice(0,7)){showQuickToast('Een toekomstige maand bevat alleen planning, geen werkelijke inkomenscorrectie.','info');return;}
      const current=state.actualIncomeOverrides?.[month]?.total;
      const value=prompt(`Werkelijk inkomen voor ${month}. Laat leeg om de handmatige correctie te verwijderen.`,Number.isFinite(Number(current))?String(current):String(u3ActualIncome(month)));
      if(value===null)return;
      const ok=await commitChange(()=>{
        state.actualIncomeOverrides=isPlainObject(state.actualIncomeOverrides)?state.actualIncomeOverrides:{};
        if(!String(value).trim())delete state.actualIncomeOverrides[month];
        else{
          const amount=round2(bankAmount(value));
          if(!Number.isFinite(amount)||amount<0)throw new Error('Vul een geldig positief bedrag in.');
          state.actualIncomeOverrides[month]={total:amount,updatedAt:new Date().toISOString()};
        }
      });
      if(!ok)alert('Werkelijk inkomen aanpassen is niet opgeslagen.');
    }
    else if(view==='transfers')u3OpenTransfers();
  }));
  root.querySelectorAll('[data-u3-add-recurring]').forEach(button=>button.addEventListener('click',()=>{
    u3OpenRecurringEditor(button.dataset.u3AddRecurring, '', {owner:button.dataset.u3RecurringOwner});
  }));
  root.querySelectorAll('[data-u3-edit-recurring]').forEach(button=>button.addEventListener('click',()=>{
    const [kind,id]=button.dataset.u3EditRecurring.split(':');
    u3OpenRecurringEditor(kind,id);
  }));
}
function u3RecurringRows(kind){
  if(kind==='income')return state.recurringIncomeSources||[];
  return state.recurringFixedExpenses||[];
}
function incomeRatioLabel(){
  const division=allowanceDivision(state,getSelectedMonth());
  if(division.method==='percent')return 'Naar rato';
  if(division.calculationVersion===2)return 'Naar rato na 50/50-lasten';
  const minimum=state.planning?.verdeling?.minimumDion ?? .4;
  return minimum>0?'Naar rato · '+ownerLabel('dion')+' minimaal '+Math.round(minimum*100)+'%':'Naar rato';
}
function u3FixedDistributionLabel(item,financialFor=item?.financialFor||item?.rekening||'gezamenlijk'){
  if(financialFor!=='gezamenlijk')return `Persoonlijk · ${u3AccountLabel(financialFor)}`;
  if(u3FixedDistributionMode(item,financialFor)==='equal')return '50/50';
  return incomeRatioLabel();
}
function u3FixedDistributionMode(item,financialFor=item?.financialFor||item?.rekening||'gezamenlijk'){
  if(financialFor!=='gezamenlijk')return 'personal';
  if(['income-ratio','equal'].includes(item?.distributionMode))return item.distributionMode;
  return 'income-ratio';
}
function fixedRealizationLabel(item){const rows=u3FixedOccurrences(getSelectedMonth()).filter(row=>row.itemId===item.id).map(row=>fixedOccurrenceActuals(state,row));const actual=round2(rows.reduce((sum,row)=>sum+row.actual,0)),planned=round2(rows.reduce((sum,row)=>sum+row.planned,0));return ` · ${rows.some(row=>row.paid)?'Betaald':'Niet betaald'} · werkelijk ${eur(actual)} · verschil ${eur(actual-planned)}`;}
function u3OpenFixedOverview(fixed,owner){
  const month=getSelectedMonth();
  const ownerName=u3AccountLabel(owner);
  const occurrences=u3FixedOccurrences(month).filter(row=>row.financialFor===owner);
  const entries=fixed.map(item=>{
    const planned=occurrences.filter(row=>row.itemId===item.id);
    const actuals=planned.map(row=>fixedOccurrenceActuals(state,row));
    const amount=round2(actuals.reduce((sum,row)=>sum+row.planned,0));
    const actual=round2(actuals.reduce((sum,row)=>sum+row.actual,0));
    const dates=planned.map(fixedCashDate).filter(Boolean).sort();
    return {item,planned,amount,actual,paid:actuals.some(row=>row.paid),date:dates[0]||''};
  });
  const scheduled=entries.filter(row=>row.planned.length);
  const plannedTotal=round2(scheduled.reduce((sum,row)=>sum+row.amount,0));
  const paidTotal=round2(scheduled.reduce((sum,row)=>sum+row.actual,0));
  const sort=(a,b)=>(a.date||'9999').localeCompare(b.date||'9999')||String(a.item.naam||'').localeCompare(String(b.item.naam||''),'nl');
  const rowHtml=row=>{
    const item=row.item, date=row.date?row.date.slice(8,10)+'-'+row.date.slice(5,7):'—';
    const n=Number(item.frequentieAantal)||1, unit=item.frequentieEenheid;
    const frequency=n===1?({maanden:'Maandelijks',weken:'Wekelijks',jaren:'Jaarlijks'}[unit]||`Elke ${textSafe(unit)}`):`Elke ${n} ${textSafe(unit)}`;
    const amount=row.planned.length?row.amount:u3AmountAt(item,month);
    return `<button type="button" class="u3-admin-row joint-fixed-row" data-joint-fixed-id="${attrSafe(item.id)}" aria-label="${attrSafe(item.naam||'Zonder naam')} bewerken"><span class="joint-fixed-date">${date}</span><span class="joint-fixed-icon" aria-hidden="true">${iconSvg(categoryIconName(`${item.naam||''} ${item.categorie||''}`))}</span><span class="joint-fixed-main"><strong class="joint-fixed-name">${textSafe(item.naam||'Zonder naam')}</strong><small>${frequency}${row.planned.length&&!row.paid?' · <span class="joint-fixed-unpaid">Nog niet betaald</span>':''}</small></span><span class="joint-fixed-desktop-frequency">${frequency}</span><span class="joint-fixed-side"><strong>${eur(amount)}</strong></span><span class="joint-fixed-desktop-status ${row.paid?'is-paid':''}">${row.planned.length?(row.paid?'✓ Betaald':'Nog niet betaald'):'Niet gepland'}</span><span class="joint-fixed-desktop-chevron" aria-hidden="true">›</span></button>`;
  };
  const section=(title,rows,empty)=>`<section class="joint-fixed-section"><h3>${title} <span>(${rows.length})</span></h3><div class="joint-fixed-desktop-head" aria-hidden="true"><span>Datum</span><span></span><span>Naam en omschrijving</span><span>Herhaling</span><span>Bedrag</span><span>Status</span><span></span></div><div class="joint-fixed-list">${rows.sort(sort).map(rowHtml).join('')||`<p class="u3-empty">${empty}</p>`}</div></section>`;
  const unpaid=scheduled.filter(row=>!row.paid),paid=scheduled.filter(row=>row.paid),unscheduled=entries.filter(row=>!row.planned.length);
  const {modal}=u3AdminModal(`<div class="u3-admin-head joint-fixed-head"><div><div class="section-kicker">${monthLabel(month)} · Planning</div><h2>${textSafe(ownerName)} vaste lasten</h2><p>${owner==='gezamenlijk'?'Gezamenlijke rekening':'Persoonlijke rekening'}</p></div><button type="button" class="text-button" data-u3-close>Sluiten</button></div>
    <div class="joint-fixed-summary"><div><span>Nog te betalen</span><strong>${eur(round2(plannedTotal-paidTotal))}</strong></div><div><span>Betaald</span><strong>${eur(paidTotal)}</strong></div><div class="joint-fixed-total"><span>Totaal gepland deze maand</span><strong>${eur(plannedTotal)}</strong></div></div>
    ${section('Nog te betalen',unpaid,'Geen openstaande vaste lasten in deze maand.')}
    ${section('Betaald',paid,'Nog geen gekoppelde betalingen in deze maand.')}
    ${unscheduled.length?`<details class="joint-fixed-other"><summary>Overige vaste lasten (${unscheduled.length})</summary><p>Niet gepland deze maand</p><div class="joint-fixed-list">${unscheduled.sort(sort).map(rowHtml).join('')}</div></details>`:''}
    <button type="button" class="primary joint-fixed-add" data-u3-add-recurring="fixed">${iconSvg('plus')} Vaste last toevoegen</button>`, 'joint-fixed-overview');
  modal.querySelector('[data-u3-add-recurring]').addEventListener('click',()=>u3OpenRecurringEditor('fixed','',{owner,planningOwner:owner}));
  modal.querySelectorAll('[data-joint-fixed-id]').forEach(row=>row.addEventListener('click',()=>u3OpenRecurringEditor('fixed',row.dataset.jointFixedId,{planningOwner:owner})));
}
function u3OpenPlanning(owner='',{includeIncome=false}={}){
  if(dashboardPreview)return withFinancialBook(()=>u3OpenPlanning(owner,{includeIncome}));
  const planningOwner=U3_ACCOUNTS.includes(owner)?owner:'';
  const fixed=resolveFixedExpensesForMonth(state,getSelectedMonth()).filter(item=>(!planningOwner||(item.financialFor||item.rekening||'gezamenlijk')===planningOwner));
  if(planningOwner&&!includeIncome)return u3OpenFixedOverview(fixed,planningOwner);
  const incomes=resolveIncomeSourcesForMonth(state,getSelectedMonth(),null,{planningOnly:true}).filter(item=>!planningOwner||(planningOwner==='gezamenlijk'?(item.financialFor||item.rekening)===planningOwner:item.eigenaar===planningOwner));
  const ownerName=planningOwner?u3AccountLabel(planningOwner):'';
  const rows=(items,kind)=>items.map(item=>`<article class="u3-admin-row"><div class="u3-row-head"><div><strong>${textSafe(item.naam||'Zonder naam')}</strong><br><small>${textSafe(u3AccountLabel(item.rekening))} → ${textSafe(u3AccountLabel(item.financialFor||item.rekening))} · elke ${textSafe(item.frequentieAantal)} ${textSafe(item.frequentieEenheid)}${kind==='fixed'?` · ${textSafe(u3FixedDistributionLabel(item))}`:''}</small></div><div><span class="u3-status ${item.actief!==false?'ok':''}">${item.actief!==false?'Actief':'Gestopt'}</span> <button class="ghost small" data-u3-edit-recurring="${attrSafe(kind+':'+item.id)}">Bewerken</button></div></div><div>${eur(u3AmountAt(item,getSelectedMonth()))} <small>· gemiddeld ${eur(u3MonthlyAverage(item))} p/m${kind==='fixed'?` · afschrijving ${paymentDayLabel(item)}`:''}${kind==='fixed'?fixedRealizationLabel(item):''}</small></div></article>`).join('');
  const {modal}=u3AdminModal(`<div class="u3-admin-head"><div><div class="section-kicker">${monthLabel(getSelectedMonth())} · Planning</div><h2>${planningOwner?`${textSafe(ownerName)} vaste lasten & inkomsten`:'Planning beheren'}</h2><p>${planningOwner?`Alleen posten die financieel voor ${textSafe(ownerName)} zijn.`:'Bedragen kunnen voor één maand of vanaf deze maand wijzigen.'}</p></div><button class="text-button" data-u3-close>Sluiten</button></div>
    <div class="u3-steps">
      <section class="u3-step"><div class="u3-step-head"><div><h3>Vaste lasten</h3><p>${fixed.length} terugkerende posten${planningOwner?` voor ${textSafe(ownerName)}`:' in deze maand'}</p></div><button class="primary small" data-u3-add-recurring="fixed">+ Vaste last</button></div><div class="u3-admin-list">${rows(fixed,'fixed')||'<div class="u3-empty">Nog geen vaste lasten.</div>'}</div></section>
      ${`<section class="u3-step"><div class="u3-step-head"><div><h3>Inkomstenbronnen</h3><p>${incomes.length} terugkerende bronnen</p></div><button class="primary small" data-u3-add-recurring="income">+ Inkomstenbron</button></div><div class="u3-admin-list">${rows(incomes,'income')||'<div class="u3-empty">Nog geen inkomstenbronnen.</div>'}</div></section>`}
    </div>`);
  modal.querySelectorAll('[data-u3-add-recurring]').forEach(button=>button.addEventListener('click',()=>u3OpenRecurringEditor(button.dataset.u3AddRecurring,'',{owner:planningOwner||'gezamenlijk',planningOwner})));
  modal.querySelectorAll('[data-u3-edit-recurring]').forEach(button=>button.addEventListener('click',()=>{const [kind,id]=button.dataset.u3EditRecurring.split(':');u3OpenRecurringEditor(kind,id,{planningOwner});}));
}
const recurringIntervals=[
  ['monthly','Maandelijks',1,'maanden'],
  ['four-weeks','Iedere vier weken',4,'weken'],
  ['quarterly','Per kwartaal',3,'maanden'],
  ['yearly','Jaarlijks',1,'jaren']
];

function mobileRecurringForm({income,existing,fields}){
  const title=income?'Inkomen':'Vaste last';
  const preset=recurringIntervals.find(([, ,count,unit])=>
    count===Number(existing?.frequentieAantal||1)&&unit===(existing?.frequentieEenheid||'maanden'));
  const options=recurringIntervals.map(([key,label])=>`<option value="${key}" ${key===preset?.[0]?'selected':''}>${label}</option>`).join('');
  return `<div class="recurring-head">
    <button type="button" class="icon-button" data-u3-back-planning aria-label="Terug naar ${income?'inkomsten':'vaste lasten'}">${iconSvg('previous')}</button>
    <h2>${title} ${existing?'bewerken':'toevoegen'}</h2>
    <button type="button" class="icon-button" data-u3-close aria-label="Sluiten">${iconSvg('close')}</button>
  </div>
  <div class="recurring-fields">
    ${fields.name}
    ${fields.amount}
    ${income?fields.owner:fields.category}
    ${fields.account}
    ${fields.accountNote}
    <label>Frequentie<select id="u3RecPreset">${options}<option value="custom" ${preset?'':'selected'}>Anders</option></select></label>
    <div class="recurring-custom" ${preset?'hidden':''}>${fields.count}${fields.unit}</div>
    ${fields.debit}
    ${fields.start}
    ${fields.scope}
    <label><input id="u3RecHasEnd" type="checkbox" ${existing?.einddatum?'checked':''}> Heeft een einddatum</label>
    ${fields.end}
    <details class="fixed-editor-extra">
      <summary>Extra instellingen</summary>
      <div class="recurring-fields fixed-editor-extra-fields">
        ${income?fields.category+fields.financialFor:''}
        ${fields.distribution}
        ${fields.active}
      </div>
    </details>
    ${existing?`<div class="recurring-management">
      ${existing.actief!==false?`<button type="button" id="u3RecStop">${iconSvg('calendar')}Stoppen na deze maand</button>`:''}
      <button type="button" id="u3RecDelete">${iconSvg('trash')}${title} verwijderen</button>
    </div>`:''}
  </div>
  <div class="modal-actions"><button type="button" class="ghost" data-u3-back-planning>Annuleren</button><button type="button" class="primary" id="u3RecSave">Opslaan</button></div>`;
}

function bindRecurringTiming(modal){
  const preset=modal.querySelector('#u3RecPreset'),custom=modal.querySelector('.recurring-custom');
  const unit=modal.querySelector('#u3RecUnit'),count=modal.querySelector('#u3RecFrequency');
  const end=modal.querySelector('#u3RecEnd'),hasEnd=modal.querySelector('#u3RecHasEnd');
  let own=[count.value,unit.value];
  function updatePreset(){
    const match=recurringIntervals.find(([key])=>key===preset.value);
    if(!custom.hidden)own=[count.value,unit.value];
    custom.hidden=!!match;
    [count.value,unit.value]=match?match.slice(2):own;
  }
  function updateEnd(){
    end.disabled=!hasEnd.checked;
    end.closest('label').hidden=end.disabled;
  }
  updatePreset();
  updateEnd();
  preset.addEventListener('change',updatePreset);
  hasEnd.addEventListener('change',updateEnd);
}

function u3OpenRecurringEditor(kind,id='',defaults={}){
  if(dashboardPreview)return withFinancialBook(()=>u3OpenRecurringEditor(kind,id,defaults));
  const record=u3RecurringRows(kind).find(item=>item.id===id);
  const income=kind==='income';
  const current=getSelectedMonth();
  const existing=record?(income?resolveIncomeSourcesForMonth(state,current,null,{planningOnly:true}).find(item=>item.id===id)||resolveRecurringConfig(record,current,{includeInactive:true}):resolveRecurringConfig(record,current,{includeInactive:true})):null;
  const value=existing?u3AmountAt(existing,current):0;
  const defaultOwner=U3_ACCOUNTS.includes(defaults.owner)?defaults.owner:'gezamenlijk';
  const planningOwner=U3_ACCOUNTS.includes(defaults.planningOwner)?defaults.planningOwner:'';
  const mobile=window.innerWidth<768;
  const accounts=income?(currentBook()==='personal'?financialPeople():U3_ACCOUNTS):(currentBook()?manageableGoalOwnerKeys():U3_ACCOUNTS);
  const accountField=(label,key,selected,hint='')=>`<label>${label}<select id="u3Rec${key}">${accounts.map(owner=>
    `<option value="${owner}" ${owner===selected?'selected':''}>${textSafe(u3AccountLabel(owner))}</option>`).join('')}</select>${hint}</label>`;
  const financialFor=existing?.financialFor||existing?.rekening||defaultOwner;
  const limitedToMonth=mobile&&existing?.validFrom===current&&existing.validUntil===nextPlanningMonth(current);
  const fields={
    name:`<label class="full">Naam<input id="u3RecName" required value="${attrSafe(existing?.naam||'')}" ${mobile?`placeholder="Bijv. ${income?'salaris':'hypotheek'}"`:''}></label>`,
    amount:`<label>${income||mobile?'Bedrag':'Bedrag per afschrijving'}<span class="field-unit" data-unit="€"><input id="u3RecAmount" required type="number" step="0.01" inputmode="decimal" value="${existing&&mobile?value:Number(value)||''}" ${mobile?'placeholder="0,00"':''}></span></label>`,
    category:income?`<label>Type<select id="u3RecCategory">${['loon','toeslag','vergoeding/teruggave','overig'].map(type=>`<option ${existing?.type===type?'selected':''}>${type}</option>`).join('')}</select></label>`
      :`<label>Categorie<input id="u3RecCategory" value="${attrSafe(existing?.categorie||'Overig')}"></label>`,
    owner:income?accountField(mobile?'Ontvanger':'Eigenaar','Owner',existing?.eigenaar||defaultOwner):'',
    account:income?accountField(mobile?'Bankrekening':'Fysieke rekening','Account',existing?.rekening||defaultOwner)
      :accountField(mobile?'Bankrekening':'Voor wie','For',financialFor,mobile?'':'<small>De geplande afschrijving gebruikt na opslaan dezelfde rekening.</small>'),
    accountNote:!income&&existing?.rekening&&financialFor!==existing.rekening?`<p class="fixed-editor-note">Huidige afschrijfrekening: ${textSafe(u3AccountLabel(existing.rekening))}. Na opslaan wordt dit de rekening van de gekozen persoon of Gezamenlijk.</p>`:'',
    financialFor:income?accountField('Financieel voor','For',financialFor):'',
    count:`<label>Elke<input id="u3RecFrequency" type="number" min="1" step="1" value="${attrSafe(existing?.frequentieAantal||1)}"></label>`,
    unit:`<label>${mobile?'Eenheid':'Frequentie'}<select id="u3RecUnit">${U3_FREQUENCY_UNITS.map(unit=>`<option value="${unit}" ${(existing?.frequentieEenheid||(income&&!mobile?'weken':'maanden'))===unit?'selected':''}>${unit}</option>`).join('')}</select></label>`,
    debit:income?'':`<label>${mobile?'Betaaldag':'Afschrijfdag'}<select id="u3RecDebitDay">${paymentDayOptions(fixedPaymentDay(existing||{}))}</select><small id="u3RecDebitHint"></small></label>`,
    scope:`<label>Geldigheid<select id="u3RecScope">${limitedToMonth?'':`<option value="from">Vanaf ${monthLabel(current)}</option>`}<option value="once">Alleen ${monthLabel(current)}</option></select></label>`,
    start:`<label>${mobile&&income?'Eerste ontvangstdatum':'Ingangsdatum'}<input id="u3RecStart" required type="date" value="${attrSafe(existing?.begindatum||current+'-01')}"></label>`,
    end:`<label>Einddatum<input id="u3RecEnd" type="date" value="${attrSafe(existing?.einddatum||'')}"></label>`,
    distribution:income?`<label class="u2-checkbox"><input id="u3RecDistribution" type="checkbox" ${existing?.meetellenVoorVerdeling!==false?'checked':''}> Meetellen voor verdeling</label>`
      :`<label id="u3RecDistributionField">Verdeling<select id="u3RecDistribution"><option value="income-ratio" ${u3FixedDistributionMode(existing||{},financialFor)==='income-ratio'?'selected':''}>${textSafe(incomeRatioLabel())}</option><option value="equal" ${u3FixedDistributionMode(existing||{},financialFor)==='equal'?'selected':''}>50/50</option></select><small id="u3RecDistributionHint"></small></label>`,
    active:`<label class="u2-checkbox"><input id="u3RecActive" type="checkbox" ${existing?.actief!==false?'checked':''}> Actief</label>`
  };
  const editor=mobile?mobileRecurringForm({income,existing,fields}):!income?`<div class="fixed-editor-head"><button type="button" class="icon-button fixed-editor-back" data-u3-back-planning aria-label="Terug naar vaste lasten">${iconSvg('undo')}</button><h2>Vaste last ${existing?'aanpassen':'toevoegen'}</h2><button type="button" class="icon-button fixed-editor-close" data-u3-close aria-label="Sluiten">${iconSvg('close')}</button></div>
    ${existing?`<div class="fixed-editor-identity"><span class="joint-fixed-icon">${iconSvg(categoryIconName(`${existing.naam||''} ${existing.categorie||''}`))}</span><div><strong>${textSafe(existing.naam||'Zonder naam')}</strong><span>${textSafe(u3AccountLabel(existing.financialFor||existing.rekening||defaultOwner))}</span></div></div>`:''}
    <div class="fixed-editor-fields">
      ${fields.name}${fields.category}${fields.amount}
      <fieldset class="fixed-editor-repeat"><legend>Herhaling</legend><div>${fields.count}${fields.unit}</div></fieldset>
      ${fields.debit}${fields.scope}
      <p class="fixed-editor-note">De gekozen geldigheid bepaalt vanaf wanneer de wijziging geldt. Eerdere maanden blijven ongewijzigd.</p>
      ${fields.account}
      ${fields.accountNote}
      <details class="fixed-editor-extra"><summary>Extra instellingen</summary><div class="fixed-editor-extra-fields">
        ${fields.start}${fields.end}${fields.distribution}${fields.active}
        ${existing&&existing.actief!==false?'<button type="button" class="ghost" id="u3RecStop">Stoppen na deze maand</button>':''}
      </div></details>
    </div><div class="fixed-editor-actions"><button type="button" class="primary" id="u3RecSave">${existing?'Wijzigingen opslaan':'Vaste last toevoegen'}</button><button type="button" class="ghost" data-u3-back-planning>Annuleren</button>${existing?'<button type="button" class="danger-ghost" id="u3RecDelete">Vaste last verwijderen</button>':''}</div>`:
  `<div class="u3-admin-head"><div><div class="section-kicker">${income?'Inkomstenbron':'Vaste last'}</div><h2>${existing?'Bewerken':'Toevoegen'}</h2></div><button class="text-button" data-u3-close>Sluiten</button></div>
    <div class="u3-grid">
      ${fields.name}${fields.amount}${fields.category}${fields.account}${fields.financialFor}
      ${fields.owner}${fields.distribution}${fields.count}${fields.unit}
      ${fields.start}${fields.end}${fields.scope}${fields.active}
    </div>
    <div class="modal-actions">${existing?`${existing.actief!==false?'<button class="ghost" id="u3RecStop">Stoppen na deze maand</button>':''}<button class="danger-ghost" id="u3RecDelete">Verwijderen</button>`:''}<button class="ghost" data-u3-back-planning>Terug</button><button class="primary" id="u3RecSave">Opslaan</button></div>`;
  const {modal}=u3AdminModal(editor,mobile?'recurring-editor':income?'':'fixed-editor');
  if(mobile)bindRecurringTiming(modal);
  modal.querySelectorAll('[data-u3-back-planning]').forEach(button=>button.addEventListener('click',()=>u3OpenPlanning(planningOwner,{includeIncome:income})));
  const updateDebitDay=()=>{
    const day=modal.querySelector('#u3RecDebitDay');
    if(!day)return;
    const weekly=modal.querySelector('#u3RecUnit').value==='weken';
    day.disabled=weekly;
    if(mobile)day.closest('label').hidden=weekly;
    modal.querySelector('#u3RecDebitHint').textContent=weekly
      ?'Bij een weekfrequentie volgen betaalmomenten de bestaande ingangsdatum en weekplanning.'
      :mobile?'Bij een kortere maand geldt de laatste dag.':'Elke actieve maand; een te hoge dag wordt de laatste kalenderdag.';
  };
  modal.querySelector('#u3RecUnit').addEventListener('change',updateDebitDay);
  modal.querySelector('#u3RecPreset')?.addEventListener('change',updateDebitDay);
  updateDebitDay();
  const updateDistributionField=()=>{
    const financialFor=modal.querySelector('#u3RecFor')?.value||defaultOwner;
    const field=modal.querySelector('#u3RecDistributionField');
    const select=modal.querySelector('#u3RecDistribution');
    const hint=modal.querySelector('#u3RecDistributionHint');
    if(!select)return;
    const isJoint=financialFor==='gezamenlijk';
    if(field)field.hidden=!isJoint;
    select.disabled=!isJoint;
    if(hint)hint.textContent='Kies hoe de huishoudleden deze gezamenlijke vaste last verdelen.';
  };
  modal.querySelector('#u3RecFor')?.addEventListener('change',updateDistributionField);
  updateDistributionField();
  modal.querySelector('#u3RecStop')?.addEventListener('click',async ()=>{
    try{if(!await commitChange(()=>income?endIncomeSourceFromMonth(state,record,nextPlanningMonth(current)):endRecurringFromMonth(record,nextPlanningMonth(current)),{render:false}))return;u3OpenPlanning(planningOwner,{includeIncome:income});}catch(error){alert(error.message);}
  });
  modal.querySelector('#u3RecDelete')?.addEventListener('click',async ()=>{
    const label=existing?.naam||`${income?'inkomstenbron':'vaste last'}`;
    if(!await confirmRemoval(`“${label}” verwijderen vanaf ${monthLabel(current)}? Eerdere maanden en bestaande transacties blijven bewaard.`))return;
    try{

      if(!await commitChange(()=>income?endIncomeSourceFromMonth(state,record,current):endRecurringFromMonth(record,current),{render:false}))return;
      u3OpenPlanning(planningOwner,{includeIncome:income});
      showQuickToast(`${income?'Inkomstenbron':'Vaste last'} verwijderd vanaf ${monthLabel(current)}`);
    }catch(error){alert(error.message);}
  });
  modal.querySelector('#u3RecSave').addEventListener('click',async event=>{
    const button=event.currentTarget;
    try{
      const nameField=modal.querySelector('#u3RecName'),amountField=modal.querySelector('#u3RecAmount'),startField=modal.querySelector('#u3RecStart');
      const name=nameField.value.trim(),amount=round2(bankAmount(amountField.value));
      const scope=modal.querySelector('#u3RecScope').value;
      const singleMonth=mobile&&!record&&scope==='once';
      if((singleMonth||limitedToMonth)&&startField.value&&startField.value.slice(0,7)!==current)
        return reportFieldError(startField,`Kies een datum in ${monthLabel(current)}.`);
      const endField=modal.querySelector('#u3RecEnd');
      if(mobile&&!endField.disabled&&!u3ParseDate(endField.value))return reportFieldError(endField,'Vul een geldige einddatum in.');
      const validAmount=Number.isFinite(amount)&&amount>=0,validDate=u3ParseDate(startField.value);
      if(!name)reportFieldError(nameField,'Vul een naam in.');
      if(!validAmount)reportFieldError(amountField,'Vul een bedrag van 0 of hoger in.');
      if(!validDate)reportFieldError(startField,'Vul een geldige ingangsdatum in.');
      if(!name||!validAmount||!validDate)return;
      setButtonBusy(button,true);
      if(!await commitChange(()=>{
        const item=record||{id:uid(),amountHistory:[],monthOverrides:{},recognition:{text:'',counterparty:'',amountTolerance:5}};
        const financialFor=modal.querySelector('#u3RecFor').value;
        const changes={naam:name,rekening:income?modal.querySelector('#u3RecAccount').value:financialFor,financialFor,
          frequentieAantal:Math.max(1,Math.floor(Number(modal.querySelector('#u3RecFrequency').value)||1)),frequentieEenheid:modal.querySelector('#u3RecUnit').value,
          begindatum:modal.querySelector('#u3RecStart').value,einddatum:modal.querySelector('#u3RecEnd').disabled?'':modal.querySelector('#u3RecEnd').value,actief:modal.querySelector('#u3RecActive').checked};
        if(income)Object.assign(changes,{type:modal.querySelector('#u3RecCategory').value,eigenaar:modal.querySelector('#u3RecOwner').value,meetellenVoorVerdeling:modal.querySelector('#u3RecDistribution').checked,verwachtBedrag:amount});
        else Object.assign(changes,{categorie:modal.querySelector('#u3RecCategory').value.trim()||'Overig',bedrag:amount,afschrijfdag:modal.querySelector('#u3RecDebitDay').value==='last'?'last':Number(modal.querySelector('#u3RecDebitDay').value)||'',distributionMode:changes.financialFor==='gezamenlijk'?modal.querySelector('#u3RecDistribution').value:''});
        if(!income&&changes.frequentieEenheid==='weken')delete changes.afschrijfdag;
        // Een nieuwe post heeft nog geen bestaande reeks voor een maanduitzondering.
        if(singleMonth)endRecurringFromMonth(item,nextPlanningMonth(current));
        if(income)setIncomeSourceForMonth(state,item,current,changes,{scope,isNew:!record});
        else{setRecurringFromMonth(item,current,changes,{scope,isNew:!record});if(!record)u3RecurringRows(kind).push(item);}
      },{render:false}))return;
      u3OpenPlanning(planningOwner,{includeIncome:income});
    }catch(error){alert(error.message);}
    finally{setButtonBusy(button,false);}
  });
}
function u3ReviewOccurrenceOptions(row){
  const month=String(row.date||'').slice(0,7)||getSelectedMonth();
  const fixed=u3FixedOccurrences(month).map(item=>`<option value="${attrSafe('fixed|'+item.id)}">Vaste last · ${textSafe(item.naam)} · ${eur(item.amount)}</option>`);
  const incomes=u3IncomeOccurrences(month).map(item=>`<option value="${attrSafe('income|'+item.id)}">Inkomen · ${textSafe(item.naam)} · ${eur(item.amount)}</option>`);
  return '<option value="">Geen koppeling</option>'+fixed.concat(incomes).join('');
}
function u3OpenReview(){
  const rows=u3PendingReviews();
  const rowHtml=rows.map(row=>{
    const suggestion=u3SuggestedRecognition(row.description,row.account,Math.abs(Number(row.amount)||0));
    const financialFor=suggestion?.financialFor||row.financialFor||row.account||'gezamenlijk';
    const category=suggestion?.category||row.category||'Overig';
    return `<article class="u3-admin-row" data-u3-review-row="${attrSafe(row.id)}">
      <div class="u3-row-head"><div><strong>${textSafe(row.description||'Zonder omschrijving')}</strong><br><small>${textSafe(row.date)} · ${textSafe(u3AccountLabel(row.account))} · ${row.kind==='inkomen'?'bijschrijving':'afschrijving'}</small></div><strong class="${row.kind==='inkomen'?'value pos':'value neg'}">${eur(Math.abs(Number(row.amount)||0))}</strong></div>
      <div class="u3-review-fields">
        <label>Financieel voor<select data-u3-review-for>${(currentBook()==='personal'?financialPeople():U3_ACCOUNTS).map(value=>`<option value="${value}" ${financialFor===value?'selected':''}>${textSafe(u3AccountLabel(value))}</option>`).join('')}</select></label>
        <label>Categorie<input data-u3-review-category value="${textSafe(category)}"></label>
        <label class="full">Koppeling<select data-u3-review-link>${u3ReviewOccurrenceOptions(row)}</select></label>
        <label class="u2-checkbox"><input type="checkbox" data-u3-review-advance ${(row.account||'gezamenlijk')!==financialFor?'checked':''}> Voorschot/schuld bij afwijkende rekening</label>
      </div>
      <div class="u3-admin-actions"><button class="ghost small" data-u3-ignore-review="${attrSafe(row.id)}">Negeren</button><button class="primary small" data-u3-confirm-review="${attrSafe(row.id)}">Bevestigen</button></div>
    </article>`;
  }).join('');
  const {modal}=u3AdminModal(`<div class="u3-admin-head"><div><div class="section-kicker">${monthLabel(getSelectedMonth())}</div><h2>Transacties controleren</h2><p>Suggesties worden nooit automatisch bevestigd.</p></div><button class="text-button" data-u3-close>Sluiten</button></div><div class="u3-admin-list">${rowHtml||'<div class="u3-empty">Alles is gecontroleerd.</div>'}</div>`);
  modal.querySelectorAll('[data-u3-ignore-review]').forEach(button=>button.addEventListener('click',async ()=>{
    if(!await commitChange(()=>{const row=state.transactionReviewQueue.find(item=>item.id===button.dataset.u3IgnoreReview);if(row)row.reviewStatus='genegeerd';},{render:false}))return;u3OpenReview();
  }));
  modal.querySelectorAll('[data-u3-confirm-review]').forEach(button=>button.addEventListener('click',async ()=>{
    try{

      const source=state.transactionReviewQueue.find(item=>item.id===button.dataset.u3ConfirmReview);
      const editor=button.closest('[data-u3-review-row]');
      if(!source||!editor)return;
      const account=getTransactionAccountContext(source,{accountProfiles:state.accountProfiles||[]});
      if(!account||!getTransactionFinancialMonth(source))throw new Error('De originele rekening of transactiedatum van deze legacy bron is niet betrouwbaar vastgesteld. De bron blijft behouden.');
      const financialFor=editor.querySelector('[data-u3-review-for]').value;
      const link=editor.querySelector('[data-u3-review-link]').value;
      const tx={...source,id:source.transactionId||uid(),reviewStatus:'bevestigd',owner:financialFor,account,budgetOwner:financialFor,financialFor,category:editor.querySelector('[data-u3-review-category]').value.trim()||'Overig'};
      delete tx.transactionId;
      tx.source='csv';tx.accountContext=account;tx.accountContextEvidence='legacy-import-entry';
      tx.approvalSource='manual';tx.certainty='goedgekeurd';tx.processingStatus='goedgekeurd';tx.approvedAt=new Date().toISOString();
      tx.fixedExpenseId='';tx.fixedOccurrenceId='';tx.incomeSourceId='';tx.incomeOccurrenceId='';
      if(link){const separator=link.indexOf('|');const type=link.slice(0,separator);const occurrenceId=link.slice(separator+1);const occurrence=(type==='fixed'?u3FixedOccurrences(transactionMonth(tx)):u3IncomeOccurrences(transactionMonth(tx))).find(item=>item.id===occurrenceId);if(!occurrence)throw new Error('Het gekozen geplande betaalmoment bestaat niet meer.');if(type==='fixed'){tx.transactionType='vaste-last';tx.fixedOccurrenceId=occurrenceId;tx.fixedOccurrenceMonth=occurrence?.month;tx.fixedExpenseId=occurrence?.itemId||'';tx.kind='vaste-last';}else{tx.transactionType='inkomen';tx.incomeOccurrenceId=occurrenceId;tx.incomeSourceId=occurrence?.itemId||'';tx.kind='inkomen';}}
      if(!await commitChange(()=>{
        state.transactions.push(tx);
        source.reviewStatus='bevestigd';source.confirmedTransactionId=tx.id;
        u3RememberRecognition(tx);
        if(editor.querySelector('[data-u3-review-advance]').checked)u3CreateAdvanceForTransaction(tx);
      },{render:false}))return;
      u3OpenReview();
    }catch(error){alert(error.message);}
  }));
}
function u3OpenTransfers(){
  const month=getSelectedMonth();
  const rows=(state.internalTransfers||[]).filter(row=>row.month===month);
  const html=rows.map(row=>`<article class="u3-admin-row"><div class="u3-transfer-row"><div><strong>${textSafe(row.destination||row.type)}</strong><br><small>${textSafe(u3AccountLabel(row.sourceAccount))}${row.targetAccount?` → ${textSafe(u3AccountLabel(row.targetAccount))}`:''} · ${textSafe(row.status)}</small></div><label>Bedrag<span class="field-unit" data-unit="€"><input required data-u3-transfer-amount="${attrSafe(row.id)}" type="number" step="0.01" value="${Number(row.actualAmount??row.calculatedAmount)||0}" ${row.status==='uitgevoerd'?'disabled':''}></span></label><button class="${row.status==='uitgevoerd'?'ghost':'primary'} small" data-u3-confirm-transfer="${attrSafe(row.id)}" ${row.status==='uitgevoerd'?'disabled':''}>${row.status==='uitgevoerd'?'Uitgevoerd':'Bevestig'}</button></div></article>`).join('');
  const {modal}=u3AdminModal(`<div class="u3-admin-head"><div><div class="section-kicker">${monthLabel(month)}</div><h2>Interne overboekingen</h2><p>Uitvoering is handmatig; bevestigde aflossingen tellen niet als inkomen of uitgave.</p></div><button class="text-button" data-u3-close>Sluiten</button></div><div class="u3-admin-list">${html||'<div class="u3-empty">Nog geen voorstellen. Sluit de maand eerst af.</div>'}</div>`);
  modal.querySelectorAll('[data-u3-confirm-transfer]').forEach(button=>button.addEventListener('click',async ()=>{
    const id=button.dataset.u3ConfirmTransfer,input=modal.querySelector(`[data-u3-transfer-amount="${id}"]`),amount=bankAmount(input.value);
    if(!Number.isFinite(amount)||amount<0)return reportFieldError(input,'Vul een bedrag van 0 of hoger in.');
    if(!await commitChange(()=>u3ConfirmTransfer(id,amount,u3IsoDate(new Date())),{render:false}))return;u3OpenTransfers();
  }));
}

window.FinizePlanning=Object.freeze({
  fixed:(month,owner=null)=>resolveFixedExpensesForMonth(state,month,owner),
  budgets:(month,owner)=>resolveVariableBudgetsForMonth(state,month,owner),
  income:(month,owner)=>resolvePlannedIncomeForMonth(state,month,owner)
});
function isStandaloneExpense(tx){
  if(!tx||getTransactionClassification(tx)!=='uitgave'||tx.kind==='inkomen'||tx.recordRole||
     tx.source&&tx.source!=='manual'||getTransactionSource(tx)==='csv'||getTransactionSource(tx)==='bank-api')return false;
  const keys=['sourceTransactionId','bankSourceId','importTransactionId','splitId','fixedExpenseId','fixedOccurrenceId',
    'fixedOccurrenceMonth','incomeSourceId','incomeOccurrenceId','savingsGoalId','savingsContributionId',
    'refundCategory','refundMonth','salaryPersonId'];
  return [tx,tx.processing].every(row=>!row||
    !row.splits?.length&&!row.directBudgetAllocations?.length&&keys.every(key=>!row[key]));
}

function commitManualChange(change){
  if(dashboardPreview)return withFinancialBook(()=>commitManualChange(change));
  const scope=activeStorageKeys()?.state;
  return coordinateFinancialWrite(()=>{
    if(activeStorageKeys()?.state!==scope)throw new Error('Het huishouden is intussen gewijzigd.');
    return change();
  });
}

function prepareStandaloneExpense(base,id,existing,intent,account){
    const removeId=!intent;
    const scope=normalizeAccountSession(activeAuthSession);
    if(scope?.book&&(base.meta.book!==scope.book||base.meta.bookOwner!==scope.bookOwner))return null;
    if(existing&&!isStandaloneExpense(existing)||removeId&&!existing||intent&&!isStandaloneExpense(intent))return null;
    account??=getTransactionAccountContext(existing,{accountProfiles:base.accountProfiles});
    const profiles=(base.accountProfiles||[]).filter(row=>row.accountOwner===account&&row.accountType==='payment'&&row.status==='active');
    const profileId=intent?.accountProfileId||existing?.accountProfileId;
    if(profileId?!profiles.some(row=>row.id===profileId):profiles.length!==1&&!primaryAccount(profiles,account))return null;
    if((base.savingsCoverageAllocations||[]).length||
       (base.savingsGoalLedger||[]).some(row=>row.transactionId===id||row.sourceTransactionId===id)||
       (base.advanceLedger||[]).some(row=>row.transactionId===id)||
       (base.advanceRepayments||[]).some(row=>row.transactionId===id)||
       (base.manualTransactionReplacements||[]).some(row=>(row.manualTransactionId||row.manualTransaction?.id)===id)||
       (base.internalTransferPairs||[]).some(row=>row.transactionIds?.includes(id)))return null;
    let value=null;
    if(intent){
      value=profileSync('commit.manualTransactionValidation',()=>normalizeDataTransaction(
        prepareManualFinancialTransaction(base,intent,account,{existing}),{accountProfiles:base.accountProfiles}));
      if(!isStandaloneExpense(value)||getTransactionAccountContext(value,{accountProfiles:base.accountProfiles})!==account)return null;
      if(JSON.stringify(existing)===JSON.stringify(value))return {unchanged:true};
    }
    return {value,meta:revisedFinancialMeta(base.meta)};
}

async function changeManualExpense(intent,account,{removeId=null,throwOnError=false,command=null}={}){
    const scope=activeStorageKeys()?.state;
    const store=DataAdapter.store(),base=committedStateSnapshot,verified=DataAdapter.verifiedBase;
    if(command?.replay&&!command.receiptChecked&&await store.readManualReceipt(command.operationId,command.intentFingerprint))return {unchanged:true};
    if(command?.formHash&&verified?.sha256!==command.formHash)
      throw new Error('De financiële stand is intussen gewijzigd. Je invoer blijft behouden. Open de actuele transactie opnieuw.');
    if(!base||base.__finizePartialHistory||verified?.state!==base||verified.store!==store)return null;
    const id=removeId||intent.id;
    if(typeof id!=='string'||!id)return null;
    const requiresFullBook=store.requiresFullBookForManualExpense(id,verified.sha256)??
      manualExpenseDependencies(base.transactions,id).requiresFullBook;
    if(requiresFullBook)return null;
    const existing=base.transactions.find(row=>row.id===id);
    const prepared=prepareStandaloneExpense(base,id,existing,intent,account);
    if(!prepared||prepared.unchanged)return prepared;
    const {value,meta}=prepared;
    command??=await manualExpenseCommand(store.scope,removeId,intent,account);
    let result;
    try{
      result=await store.commitTransaction(base,{id,value,meta},{expectedHash:verified.sha256,...command});
    }catch(error){
      if(throwOnError)throw describeMutationError(error);
      renderCloudStatus();
      console.error('Wijziging opslaan mislukt',error);
      return false;
    }
    if(!result)return null;
    if(activeStorageKeys()?.state!==scope)throw Object.assign(new Error('Het huishouden wijzigde tijdens opslag; de wijziging is in het oorspronkelijke huishouden bevestigd.'),{commitOutcome:'committed'});
    const index=state.transactions.findIndex(row=>row.id===id);
    if(!value){
      if(index>=0)state.transactions.splice(index,1);
    }
    else if(index===-1)state.transactions.push(clone(value));
    else state.transactions[index]=clone(value);
    state.meta=clone(meta);
    committedStateSnapshot=result.candidate;
    DataAdapter.verifiedBase={state:committedStateSnapshot,store,sha256:result.receipt.sha256,manualExpense:true};
    if(confirmedView?.verified===verified&&confirmedView.state===state){
      const previous=confirmedView.account;
      if(previous){
        const change={settings:base,existing,value,receipt:result.receipt};
        try{
          confirmedView.account=updateAccountMonthExpense(previous,change);
          const {owner,month}=previous;
          if(confirmedView.account&&canAdvanceAccountMonthForExpense(month,existing,value)){
            void store.projections.advanceProjection(accountMonthProjectionKey(store,owner,month),saved=>{
              if(saved?.owner!==owner||saved.month!==month)return null;
              const next=updateAccountMonthExpense(saved,change);
              return next&&{...saved,view:next.view};
            },verified.sha256,result.receipt.sha256).catch(error=>
              console.warn('Maandoverzicht lokaal bewaren mislukt',error));
          }
        }
        catch(error){confirmedView.account=null;console.warn('Het bevestigde maandoverzicht wordt opnieuw opgebouwd.',error);}
      }
      updateStandaloneExpenseProjection(confirmedView.projections,state,id,value);
      confirmedView.liquidity=null;
      if(confirmedView.administrativeSelections){
        confirmedView.administrativeSelections.delete(null);
        for(const row of [existing,value])if(row)confirmedView.administrativeSelections.delete(getTransactionFinancialMonth(row));
      }
      for(const row of [existing,value])if(row)confirmedView.forecasts.delete(getTransactionFinancialMonth(row));
      confirmedView.verified=DataAdapter.verifiedBase;
    }
    try{CloudAdapter.queueSave(committedStateSnapshot,{verifiedSnapshot:true});}
    catch(error){console.warn('Lokaal bevestigd; de duurzame outbox bewaart de synchronisatie.',error);}
    return removeId?{item:clone(existing),index:result.index,path:'transactions'}:{};
}

async function manualExpenseCommand(scope,removeId,intent,account,operationId){
  return {operationId:operationId||crypto.randomUUID(),replay:Boolean(operationId),
    intentFingerprint:await backupDigest(JSON.stringify([scope,removeId,intent,account]))};
}

async function queueDirectedPublication(store,sha256){
  if(store!==DataAdapter.store()||!navigator.onLine||!cloudConnectionAllowed())return;
  if(!CloudAdapter.isConnected()||!CloudAdapter.initialSyncComplete||CloudAdapter.recordSession)
    return ensureFinancialBook();
  if(!await store.matchesVerifiedHead(sha256)||store!==DataAdapter.store())return;
  const snapshot=profileSync('cloud.directedSnapshot',()=>store.readDirectedPublication(sha256));
  if(snapshot)CloudAdapter.queueSave(snapshot,{verifiedSnapshot:true});
  else await ensureFinancialBook();
}

async function changeWarmManualExpense(intent,account,{removeId=null,throwOnError=false,command=null}={}){
  const id=removeId??intent?.id;
  if(typeof id!=='string'||!id||intent&&!isStandaloneExpense(intent))return null;
  const preview=dashboardPreview,scope=activeStorageKeys()?.state,store=DataAdapter.store();
  try{
    const written=await coordinateFinancialWrite(async()=>{
      if(activeStorageKeys()?.state!==scope)throw new Error('Het huishouden is intussen gewijzigd.');
      if(dashboardPreview!==preview)return null;
      command??=await manualExpenseCommand(store.scope,removeId,intent,account);
      if(command.replay&&!command.receiptChecked&&await store.readManualReceipt(command.operationId,command.intentFingerprint))return {unchanged:true};
      const expectedHash=previewHeadHash();
      if(command.formHash&&expectedHash!==command.formHash)
        throw new Error('De financiële stand is intussen gewijzigd. Je invoer blijft behouden. Open de actuele transactie opnieuw.');
      const result=await store.commitTransactionFromBytes(id,
        (basis,existing)=>prepareStandaloneExpense(basis,id,existing,intent,account),{
          expectedHash,...command
        });
      if(result?.receipt&&dashboardPreview===preview){
        const previous=projectedAccountMonth;
        let next=null;
        if(previous?.sha256===expectedHash&&canAdvanceAccountMonthForExpense(previous.month,result.existing,result.value)){
          try{
            if(await matchesDashboardHouseholdBasis(previous))next=updateAccountMonthExpense(previous,result);
          }catch(error){console.warn('Het bevestigde maandoverzicht wordt opnieuw opgebouwd.',error);}
        }
        if(dashboardPreview!==preview)return result;
        projectedAccountMonth=next;
        dashboardPreview={...preview,firstPaint:false,accountChangeHash:result.receipt.sha256};
        if(next){
          const {owner,month,householdBasis,shell,view}=next;
          setTimeout(()=>{
            if(store!==DataAdapter.store())return;
            void store.projections.advanceProjection(accountMonthProjectionKey(store,owner,month),
              {owner,month,householdBasis,shell,view},expectedHash,result.receipt.sha256).catch(error=>
              console.warn('Maandoverzicht lokaal bewaren mislukt',error));
          },0);
        }
      }
      return result;
    });
    if(!written)return null;
    if(written.receipt)setTimeout(()=>{
      void queueDirectedPublication(store,written.receipt.sha256).catch(error=>
        console.warn('De lokale outbox wacht op cloudpublicatie.',error));
    },0);
    return removeId?{item:written.existing,index:written.index,path:'transactions'}:written;
  }catch(error){
    if(throwOnError||!error.storageFailure)throw describeMutationError(error);
    console.error('Wijziging opslaan mislukt',error);
    return false;
  }
}

async function saveManualFinancialTransaction(tx,account,{operationId,expectedHash,expectedTransaction,throwOnError=false}={}){
  const intent=structuredClone(tx);
  const store=DataAdapter.store();
  const command=await manualExpenseCommand(store.scope,null,intent,account,operationId);
  command.formHash=expectedHash;
  if((expectedHash||expectedTransaction)&&command.replay){
    if(await store.readManualReceipt(command.operationId,command.intentFingerprint))return true;
    command.receiptChecked=true;
  }
  if(store!==DataAdapter.store())throw new Error('Het huishouden is intussen gewijzigd.');
  if(dashboardPreview){
    const warm=await changeWarmManualExpense(intent,account,{throwOnError,command});
    if(warm!==null)return Boolean(warm);
  }
  if(expectedHash&&!await store.matchesVerifiedHead(expectedHash))
    throw new Error('De financiële stand is intussen gewijzigd. Je invoer blijft behouden. Open de actuele transactie opnieuw.');
  if(store!==DataAdapter.store())throw new Error('Het huishouden is intussen gewijzigd.');
  return commitManualChange(async()=>{
    if(expectedTransaction&&JSON.stringify(committedStateSnapshot.transactions.find(row=>row.id===intent.id))!==expectedTransaction)
      throw new Error('Deze transactie is intussen gewijzigd. Je invoer blijft behouden. Open de actuele transactie opnieuw.');
    const directed=await changeManualExpense(intent,account,{throwOnError,command});
    if(directed!==null)return Boolean(directed);
    return commitChangeNow(()=>{
      try{
        profileSync('commit.manualTransactionValidation',()=>upsertManualFinancialTransaction(state,intent,account));
      }catch(error){
        throw Object.assign(error,{[manualInputError]:true});
      }
    },{render:false,throwOnError});
  });
}
window.FinizeManual=Object.freeze({open:(owner,id='')=>openContextTransactionModal(owner,id),
  categories:(owner,month)=>expenseCategoriesForMonth(state,month,owner),save:saveManualFinancialTransaction});
window.FinizeBalances=createAccountBalanceUI({getState:()=>state,getScope:()=>({householdId:CloudAdapter.importScope(),accountProfiles:dashboardPreview?.result.bankProfiles||state.accountProfiles||[]}),getImports:()=>window.FinizeUpdate4.importStore.listImports(),loadBook:ensureFinancialBook,commit:(change,options)=>commitChange(change,options),today:localTransactionToday,actor:()=>globalThis.FinizeAuth?.user?.uid||null});
window.FinizeBank=installBankConnection(window,{refresh:refreshFinancialView,
  projectedProfiles:()=>dashboardPreview?.result.bankProfiles||[],loadBook:ensureFinancialBook});
window.addEventListener('finize:cloud-idle',()=>{void window.FinizeBank.resumeCatchUp();});
for(const event of ['finize:cloud-ready','online']){
  window.addEventListener(event,()=>{
    if(event==='online'&&dashboardPreview&&!CloudAdapter.isConnected()&&cloudConnectionAllowed()){
      void CloudAdapter.connect();
      return;
    }
    void window.FinizeBank.catchUpBook();
  });
}
async function readBankAccountOverview(){
  const session=activeAuthSession, store=DataAdapter.store(), audience=projectionAudience();
  const toDate=localTransactionToday();
  const key={scope:store.scope,accountProfileId:'',month:toDate.slice(0,7),
    kind:'account-overview',variant:JSON.stringify([toDate,audience])};
  const isCurrent=()=>session===activeAuthSession&&store===DataAdapter.store()&&
    audience===projectionAudience()&&toDate===localTransactionToday();
  const cached=await store.projections.readProjection(key).catch(()=>null);
  if(!isCurrent())throw new Error('De rekeningcontext is gewijzigd. Open Bankrekeningen opnieuw.');
  if(cached?.status==='verified'&&
    cached.basis.sha256===(previewHeadHash()??DataAdapter.verifiedBase?.sha256))return cached.result;

  await ensureFinancialBook();
  if(!isCurrent())throw new Error('De rekeningcontext is gewijzigd. Open Bankrekeningen opnieuw.');
  const candidate=state, verified=DataAdapter.verifiedBase;
  let source;
  try{source=await store.projections.readSourceImports();}catch{}
  if(!isCurrent()||candidate!==state||verified!==DataAdapter.verifiedBase)
    throw new Error('De rekeningcontext is gewijzigd. Open Bankrekeningen opnieuw.');
  const profiles=candidate.accountProfiles||[];
  const result={profiles,balances:Object.fromEntries(profiles.map(profile=>{
    const {balanceCents,status,checkpoint}=window.FinizeBalances.project({
      accountProfileId:profile.id,imports:source?.imports||[],importsAvailable:!!source
    });
    return [profile.id,{balanceCents,status,checkpoint:!!checkpoint}];
  }))};
  if(source?.basis?.sha256===verified?.sha256&&verified?.state===committedStateSnapshot&&source?.basis){
    const snapshot=structuredClone(result);
    const filters=['accountProfiles','balanceCheckpoints','bankBalanceObservations','bankCoverage','bankSyncStatus',
      'transactions','internalTransfers','manualTransactionReplacements','importSummaries','importDeletionProofs']
      .map(collection=>({collection}));
    void store.projections.saveProjection({key,result:snapshot,importBasis:source.importBasis,filters},source.basis)
      .catch(error=>console.warn('Rekeningoverzicht lokaal bewaren mislukt',error));
  }
  return result;
}

function currentBudgetProposal(profile,month) {
  if(dashboardPreview)return null;
  try{return withRenderTransactionProjections(()=>budgetBeforeIncomeProposal(state,profile,month,localTransactionToday(),{householdId:CloudAdapter.importScope(),accountProfiles:state.accountProfiles||[]}));}
  catch{return null;}
}
async function readBudgetProposal(profile,month) {
  const scope=CloudAdapter.importScope(),book=currentBook(),viewMonth=getSelectedMonth();
  const valid=()=>scope===CloudAdapter.importScope()&&book===currentBook()&&viewMonth===getSelectedMonth();
  await ensureFinancialBook();
  if(!valid())return null;
  const months=[month,...budgetProposalMonths(month,localTransactionToday()),nextPlanningMonth(month)];
  if(state.__finizePartialHistory&&CloudAdapter.recordSession&&months.some(m=>!state.verifiedPeriods?.includes(m))){
    const result=await CloudAdapter.recordSession.openMonth(viewMonth,{additionalMonths:months});
    if(result.outcome!=='committed'||!valid())return null;
  }
  const current=state.accountProfiles.find(p=>p.id===profile.id);
  return current&&valid()?currentBudgetProposal(current,month):null;
}
window.FinizeAccounts=createBankAccountsUI({iconSvg,bindSettingsMonthPicker,ensureMonthAvailable,getState:()=>state,getProjection:projectedBankAccount,readOverview:readBankAccountOverview,readBudgetProposal,getScope:()=>CloudAdapter.importScope(),getSelectedMonth,balances:window.FinizeBalances,
  ownerLabel,activeOwner:()=>navigationContext().owner,ownerKeys:()=>currentBook()?manageableGoalOwnerKeys():U3_ACCOUNTS,onOpen:destination=>{
    if(destination==='settings'&&profileReturn?.action==='banks')return showMobileProfile();
    if(destination==='settings'){bankAccountsSettingsOpen=false;mobileProfilePage='';}
    activeTab='settings';
    renderActiveTab();
    if(destination==='navigate'&&window.innerWidth<768)window.scrollTo(0,0);
  },
  save:saveBankAccount,hasConflict:()=>CloudAdapter.conflict,openConflicts:()=>window.FinizeUpdate4.openConflicts()});
async function saveBankAccount(command){
    await ensureFinancialBook();
    if(currentBook() && command.values?.accountOwner && !manageableGoalOwnerKeys().includes(command.values.accountOwner))throw new Error('Kies een eigenaar uit de geopende administratie.');
    const scope=CloudAdapter.importScope();
    if(command.type==='liquidity-settings'&&command.values.budgetBeforeIncomeCents>0&&state.__finizePartialHistory&&CloudAdapter.recordSession){
      const nextMonth=nextPlanningMonth(command.month);
      const needed=[command.month,nextMonth].filter(month=>!state.verifiedPeriods?.includes(month));
      if(needed.length){
        const result=await CloudAdapter.recordSession.openMonth(getSelectedMonth(),{additionalMonths:needed});
        if(result.outcome!=='committed')throw new Error('De benodigde planningsmaanden konden niet veilig worden geopend.');
      }
    }
    if(command.type==='update' && state.__finizePartialHistory && !state.__finizePeriodContext?.explicitFullHistory){
      const old=state.accountProfiles.find(row=>row.id===command.id);
      if(old && (command.values.identifier!==old.identifier || command.values.accountOwner!==old.accountOwner)){
        const session=CloudAdapter.recordSession;
        if(!session)throw new Error('De volledige rekeninghistorie is nog niet beschikbaar. Open de rekening opnieuw nadat de historie is geladen.');
        const result=await session.openFullHistory(getSelectedMonth(),'IBAN of eigenaar controleren');
        if(result.outcome!=='committed')throw new Error('De volledige rekeninghistorie kon niet betrouwbaar worden geladen.');
      }
    }
    const imports=await window.FinizeUpdate4.importStore.listImports();
    if(scope!==CloudAdapter.importScope())throw new Error('Het huishouden is gewijzigd. Open de rekening opnieuw.');
    const saved=await commitChange(target=>{if(scope!==CloudAdapter.importScope())throw new Error('Het huishouden is gewijzigd.');applyAccountProfileCommand(target,command,{imports});},{operationId:command.operationId,render:false,throwOnError:true});
    if(!saved)throw new Error('Rekening opslaan is afgebroken. Probeer opnieuw.');
    return state.accountProfiles.find(row=>row.id===command.id);
  }
window.FinizeAccountsSave=saveBankAccount;
window.FinizeAccountView={ownerLabel,financialPeople,book:currentBook,owners:()=>currentBook()?manageableGoalOwnerKeys():U3_ACCOUNTS,
  transferOwners:()=>{
    if(!currentBook())return U3_ACCOUNTS;
    const members=globalThis.FinizeAuth?.householdMembers||[];
    return members.length?['gezamenlijk',...new Set(members.map(member=>member.role).filter(role=>['dion','dara'].includes(role)))]:financialPeople();
  }};
window.openBankAccountDetails=openBankAccountDetails;
async function loadDashboardRecap(profile,month,now,{readOnly=false}={}){
  const householdId=CloudAdapter.importScope();
  const book=currentBook();
  if(!recapAvailable(month,now))throw new Error('De maandrecap is nog niet beschikbaar.');
  const store=DataAdapter.store(),today=recapDate(now),audience=projectionAudience();
  const projectionKey={scope:householdId,accountProfileId:profile.id,month,kind:'month-recap',
    variant:JSON.stringify(['booked-income-and-goals-v4',today.slice(0,7)===month?today:'historical',audience])};
  const cached=await store.projections.readProjection(projectionKey).catch(()=>null);
  if(activeTab!=='dashboard'||book!==currentBook()||householdId!==CloudAdapter.importScope()||month!==getSelectedMonth())
    throw new Error('De maand of rekening is gewijzigd. Open de maandrecap opnieuw.');
  const currentHash=previewHeadHash()??
    (DataAdapter.verifiedBase?.state===committedStateSnapshot?DataAdapter.verifiedBase?.sha256:null);
  if(cached?.status==='verified'&&cached.basis.sha256===currentHash&&audience===projectionAudience()&&
      (cached.result?.current||cached.result?.historicalSavings&&!cached.result.remainingPlan?.reconstructed))return cached.result;
  await ensureFinancialBook();
  const ensureContext=()=>{
    if(activeTab!=='dashboard'||book!==currentBook()||householdId!==CloudAdapter.importScope()||
      month!==getSelectedMonth()||!state.accountProfiles.some(row=>row.id===profile.id&&row.accountOwner===profile.accountOwner))
      throw new Error('De maand of rekening is gewijzigd. Open de maandrecap opnieuw.');
  };
  ensureContext();
  const scope=()=>({householdId,accountProfiles:state.accountProfiles||[]});
  const asOfDate=monthEnd(month);
  if(state.__finizePartialHistory && CloudAdapter.recordSession){
    const months=[...recapMonths(month),...liquidityRequiredMonths(state,{
      accountProfileId:profile.id,asOfDate,monthEndSavingsMonth:month,scope:scope()
    })];
    const bankAnchor=providerBalanceAnchor(state,profile.id,asOfDate,scope());
    if(bankAnchor?.asOfDate<asOfDate)months.push(...balanceRequiredMonths(bankAnchor.asOfDate,asOfDate));
    if(months.some(period=>!state.verifiedPeriods?.includes(period))){
      try{await CloudAdapter.recordSession.openMonth(month,{additionalMonths:[...new Set(months)]});}
      catch(error){if(!error.storageFailure&&!['cloud-conflict','cloud-offline','firestore-error','cloud-pending'].includes(error.code))throw error;}
    }
  }
  const originalState=state,verifiedBase=DataAdapter.verifiedBase;
  let imports=[],importsAvailable=true,source=null;
  try{
    if(!state.__finizePartialHistory&&!(currentBook()==='personal'&&activeAuthSession?.assignment?.householdId)){
      source=await store.projections.readSourceImports();
      imports=source.imports;
    }else imports=await window.FinizeUpdate4.importStore.listImports();
  }catch{importsAvailable=false;}
  ensureContext();
  const owner=profile.accountOwner;
  const knownGoals=new Map((state.spaardoelen?.[owner]||[]).map(goal=>[goal.id,goal]));
  const historicalGoals=new Map();
  for(const entry of state.spaardoelGeschiedenis?.[u2HistoryKey(owner,month)]?.transacties||[])
    historicalGoals.set(entry.doelId,{id:entry.doelId,naam:entry.doelNaam});
  for(const entry of state.savingsGoalLedger||[]){
    if(entry.month===month&&entry.transactionId&&knownGoals.has(entry.goalId)&&!historicalGoals.has(entry.goalId))
      historicalGoals.set(entry.goalId,knownGoals.get(entry.goalId));
  }
  const reference=new Date(month+'-01T12:00:00');
  const recapOptions={month,now,accountProfileId:profile.id,scope:scope(),imports,importsAvailable,
    primary:profile.liquidity?.primaryForOwner===true,
    monthlyForecast:(candidate,period)=>monthlyFinancialForecast(period,candidate),
    allocate:(goals,pot,rows,targets)=>{
      // Compute each dated goal's need before this month's deposits. The
      // remaining fixed portion is already reserved by calcGroep.
      const needs=rows?.map(({paid,saved,fixed},index)=>{
        if(!goals[index].doeldatum)return 0;
        const before={...goals[index],algespaard:Math.max(0,saved-paid)/100,vasteInleg:targets[index].vasteInleg};
        const monthly=calcDoel(before,reference,reference).benodigdPerMaand;
        return Math.max(0,Math.round((monthly??0)*100)-paid-fixed);
      });
      return calcGroep(goals,pot,reference,0,needs);
    },
    goalTarget:u2GoalTarget,goalSaved:u2GoalSaved,
    expectedDate:(goal,monthly)=>u2ExpectedDate(goal,monthly,reference),
    distribute:u2DistributeCents,historicalGoals:[...historicalGoals.values()]};
  const closure=state.monthRecords?.[month];
  const savedClosure=closure?.closureHistory?.find(entry=>entry.id===closure.activeClosureId);
  const proof=closure?.historicalPlanBases?.[profile.id]??savedClosure?.financialSnapshot?.historicalPlanBasis??
    (month<today.slice(0,7)?importedPlanBasis(state,imports,month,profile.id,recapOptions.scope):null);
  const existingClose=readHistoricalSavings(state,month,profile.id,recapOptions.scope);
  if(month<today.slice(0,7)&&proof?.manifest&&CloudAdapter.isConnected()&&(!existingClose||!readOnly)){
    try{
      const original=await CloudAdapter.cloudStore().hydrate(proof.manifest);
      ensureContext();
      if(original.activeGeneration!==proof.generation)throw new Error('Afsluitgeneratie wijkt af van het planbewijs.');
      let householdState=null;
      if(proof.household){
        if(currentBook()!=='personal'||activeAuthSession?.assignment?.householdId!==proof.household.id)
          throw new Error('Het oorspronkelijke huishoudboek is niet toegankelijk.');
        const firestore=CloudAdapter.modules.firestore;
        const ref=firestore.doc(CloudAdapter.db,'householdBooks',proof.household.id,'budgetState','current');
        householdState=(await createChunkedCloudStore(firestore,CloudAdapter.db,ref).hydrate(proof.household.manifest)).state;
        ensureContext();
      }
      const sealed=await prepareHistoricalSavings(state,{month,accountProfileId:profile.id,scope:recapOptions.scope,
        planState:original.state,householdState,source:proof,options:{...recapOptions,imports:[],importsAvailable:false}});
      ensureContext();
      if(sealed&&(!existingClose||existingClose.plan.canonicalSha256===sealed.plan.canonicalSha256)){
        recapOptions.closingGoals=original.state.spaardoelen?.[owner];
      }
      if(existingClose)return selectMonthRecap(state,recapOptions);
      // Only a fully verified original plan can supply a historical value.
      // Dashboard reads and partial books never write it back.
      if(sealed&&(readOnly||state.__finizePartialHistory)){
        const copy={...state,monthRecords:{...state.monthRecords,[month]:{...closure,
          historicalSavings:{...closure?.historicalSavings}}}};
        if(recordHistoricalSavings(copy,sealed))return selectMonthRecap(copy,recapOptions);
      }else if(sealed)await commitChange(()=>{ensureContext();recordHistoricalSavings(state,sealed);},{render:false});
    }catch(error){
      console.warn('Oorspronkelijke planbasis voor de maandrecap niet bevestigd',error);
    }
  }
  ensureContext();
  const result=selectMonthRecap(state,recapOptions);
  if(importsAvailable&&originalState===state&&verifiedBase?.state===committedStateSnapshot&&
    verifiedBase===DataAdapter.verifiedBase&&source?.basis?.sha256===verifiedBase?.sha256&&source?.basis&&audience===projectionAudience()){
    const held=JSON.parse(JSON.stringify(result));
    setTimeout(()=>void store.projections.saveProjection({key:projectionKey,result:held,
      importBasis:source.importBasis,filters:[{collection:'*'}]},source.basis).catch(error=>
        console.warn('Maandrecap lokaal bewaren mislukt',error)),0);
  }
  return result;
}

window.FinizeLiquidity=Object.freeze({
  select:options=>selectDailyLiquidity(state,{importsAvailable:Array.isArray(options.imports),...options,monthlyForecast:(_,month)=>monthlyFinancialForecast(month),scope:{householdId:CloudAdapter.importScope(),accountProfiles:state.accountProfiles||[]}}),
  requiredMonths:options=>liquidityRequiredMonths(state,{...options,scope:{householdId:CloudAdapter.importScope(),accountProfiles:state.accountProfiles||[]}}),
  project:async options=>{
    const scope=CloudAdapter.importScope();
    if(state.__finizePartialHistory && CloudAdapter.recordSession){
      const months=liquidityRequiredMonths(state,{...options,scope:{householdId:scope,accountProfiles:state.accountProfiles||[]}});
      if(months.some(month=>!state.verifiedPeriods?.includes(month)))await CloudAdapter.recordSession.openMonth(getSelectedMonth(),{additionalMonths:months});
    }
    const imports=options.dashboardImports?.state===state&&!state.__finizePartialHistory
      ?options.dashboardImports.imports
      :await window.FinizeUpdate4.importStore.listImports();
    if(scope!==CloudAdapter.importScope())throw new Error('Het huishouden is gewijzigd. Open de prognose opnieuw.');
    const select=()=>{
      const basis=options.dashboardImports;
      const shared=basis?.state===state&&basis.accountProfileId===options.accountProfileId&&basis.asOfDate===options.asOfDate;
      const balance=shared&&options.coverage===undefined&&options.importsAvailable===undefined?basis.balance:null;
      const monthlyForecast=(_,month)=>{
        if(!shared)return monthlyFinancialForecast(month);
        if(!basis.forecasts.has(month))basis.forecasts.set(month,monthlyFinancialForecast(month));
        return basis.forecasts.get(month);
      };
      const inputs={...options,imports,scope:{householdId:scope,accountProfiles:state.accountProfiles||[]}};
      const revision=DataAdapter.verifiedBase;
      if(shared&&basis.liquidityRevision!==revision){
        basis.liquidity=null;
        basis.forecasts.clear();
      }
      const result=profileSync(options.chartOnly?'dashboard.graph':'liquidity.projection',()=>withConfirmedFinancialView(()=>{
        const confirmed=confirmedView?.verified===revision&&confirmedView?.state===state?confirmedView:null;
        if(confirmed&&confirmed.liquidity?.imports!==imports)confirmed.liquidity={imports,select:createLiquiditySelector(state,imports)};
        const calculate=confirmed?.liquidity.select??
          (shared?(basis.liquidity??=createLiquiditySelector(state,imports)):createLiquiditySelector(state,imports));
        if(shared)basis.liquidityRevision=revision;
        return calculate({...inputs,monthlyForecast,currentObservation:balance?{date:options.asOfDate,balance}:null});
      }));
      const view=options.chartOnly?result:attachCurrentBalance(state,inputs,result,balance);
      return options.withFinancialBasis?{...view,financialBasis:DataAdapter.store().head?.sha256}:view;
    };
    let result=select();
    if(state.__finizePartialHistory && CloudAdapter.recordSession && result.requiredMonths.some(month=>!state.verifiedPeriods?.includes(month))){
      await CloudAdapter.recordSession.openMonth(getSelectedMonth(),{additionalMonths:result.requiredMonths});
      if(scope!==CloudAdapter.importScope())throw new Error('Het huishouden is gewijzigd. Open de prognose opnieuw.');
      result=select();
    }
    return result;
  },
  openSettings:openBankAccountDetails
});
window.FinizeTransactions=Object.freeze({bankSources:options=>currentBankTransactions(options),bankTotal:options=>round2(currentBankTransactions(options).reduce((sum,tx)=>sum+tx.bankAmount,0)),project:tx=>projectTransaction(tx,{state}),effects:options=>selectTransactionProjections(state,options),total:(dimension,options)=>sumTransactionEffects(state,dimension,options),fixedActual:occurrence=>fixedOccurrenceActuals(state,occurrence),income:(month,owner)=>actualIncomeForMonth(state,month,owner),forecast:month=>monthlyFinancialForecast(month),coverage:()=>coverageAllocationStatus(state),openCoverage:id=>openSavingsCoverageModal(id),confirmPair:async id=>await commitChange(()=>confirmInternalTransferPair(state,id))});
window.FinizeUpdate3=Object.freeze({
  schemaVersion:U3_SCHEMA_VERSION,
  occurrenceDates:(item,month)=>u3OccurrenceDates(clone(item),month),
  plannedOccurrences:(items,month)=>u3PlannedOccurrences(clone(items),month),
  amountAt:(item,dateOrMonth)=>u3AmountAt(clone(item),dateOrMonth),
  monthlyAverage:item=>u3MonthlyAverage(clone(item)),
  budgetSummary:(owner,month,scenario)=>u3BudgetSummary(owner,month,scenario),
  monthSummary:month=>u3MonthSummary(month),
  accountControl:month=>u3AccountControl(month),
  expectedIncome:(month,financialFor)=>u3ExpectedIncome(month,financialFor),
  actualIncome:(month,financialFor)=>u3ActualIncome(month,financialFor),
  actualExpenses:(month,financialFor)=>u3ActualExpenses(month,financialFor),
  fixedActuals:(month)=>u3FixedOccurrences(month).map(row=>({id:row.id,...fixedOccurrenceActuals(state,row)})),
  scenarioResult:()=>clone(calcScenario(state)),
  reserveDelta:(owner,month,scenario)=>u3ReserveDelta(owner,month,scenario),
  reserveBalance:(owner,throughMonth)=>u3ReserveBalance(owner,throughMonth),
  netAdvances:month=>u3NetAdvances(month),
  confirmTransfer:(id,amount,date,status)=>u3ConfirmTransfer(id,amount,date,status),
  suggestRecognition:(description,account,amount)=>clone(u3SuggestedRecognition(description,account,amount)),
  normalize:candidate=>migrateBudgetState(candidate)
});

window.FinizeUpdate2=Object.freeze({
  schemaVersion:U2_SCHEMA_VERSION,
  calculateGroup:(goals,pot,today)=>calcGroep(clone(goals),pot,new Date(today)),
  normalizeSubgoals:goal=>{const copy=clone(goal);u2NormalizeChildren(copy);return copy;},
  historyKey:u2HistoryKey
});

// Full state was migrated once before bootstrap. Read initialization cannot adjust goal balances.
ensurePersistentIds(state);
// Initial persistence is performed by DataAdapter.load after verified backup.
committedStateSnapshot=clone(state);

window.__finizeBootstrap={
  coreReady:false,
  update4Ready:false,
  update5Ready:false,
  rendered:false,
  initialRenderCount:0
};
let resolveDataReady;
window.__finizeDataReady=new Promise(resolve=>{resolveDataReady=resolve;});
window.addEventListener('finize:members-changed',()=>{
  if(window.__finizeBootstrap.rendered){configureUpdate6Navigation();refreshFinancialView();}
});
window.addEventListener('finize:auth-session',event=>{
  if(!window.__finizeBootstrap.authReady)return;
  const previous=activeAuthSession,next=event.detail;
  if(previous?.status===next?.status&&previous?.user?.uid===next?.user?.uid&&previous?.assignment?.householdId===next?.assignment?.householdId)return;
  // A fresh runtime prevents editors, callbacks and in-memory queues crossing accounts.
  document.body.classList.add('auth-pending');
  location.reload();
});
async function openLegacyReview(session){
  const {householdId,bankAccess}=session?.assignment||{};
  if(!householdId||!bankAccess)return;
  try{
    const pending=await createHouseholdStore(householdId).readLegacyPending();
    const items=await reviewLegacyChanges(pending,imports=>window.FinizeAuth.household('legacyLocalProof',{imports}));
    if(activeAuthSession===session)await showLegacyReview(items,session);
  }catch(error){
    console.warn('Oude lokale wijzigingen konden niet worden gelezen. De oorspronkelijke gegevens blijven behouden.',error);
  }
}

async function loadFinancialBook(session,allowanceBasis=null){
  const household=allowanceHouseholdStore();
  if(household&&!jointCloudAllowanceLoaded){
    // Hergebruik uitsluitend de bevestigde stand van het huishouden dat zojuist open was.
    const reuse=allowanceBasis&&allowanceBasis.store.scope===household.scope&&
      allowanceBasis.state.meta.book==='household'&&allowanceBasis.state.meta.bookOwner===session.assignment.householdId&&
      await backupDigest(JSON.stringify(allowanceBasis.state))===allowanceBasis.sha256&&
      await household.matchesVerifiedHead(allowanceBasis.sha256);
    const allowance=reuse?allowanceBasis.state:await household.load();
    if(session!==activeAuthSession)throw new Error('De rekening is tijdens het laden van het zakgeld gewijzigd.');
    if(allowance&&(allowance.meta?.book!=='household'||allowance.meta.bookOwner!==session.assignment.householdId))
      throw new Error('De lokale zakgeldbasis hoort bij een ander huishouden.');
    if(!jointCloudAllowanceLoaded){
      jointBudgetForAllowance=allowance;
      jointAllowanceHash=reuse?allowanceBasis.sha256:household.head?.sha256||null;
    }
  }
  const scopedState = await DataAdapter.load();
  if(session!==activeAuthSession)throw new Error('De accountcontext wijzigde tijdens het lezen van de administratie.');
  if (scopedState){
    if(switchingBook){
      dashboardPreview=null;
      projectedAccountMonth=null;
    }
    state=scopedState;
    window.state=state;
    committedStateSnapshot=clone(state);
    const sourceKey=DataAdapter.store().head.migration?.sourceKey;
    const legacySource=sourceKey?JSON.parse(localStorage.getItem(sourceKey)||'null'):null;
    const imagesChanged=await GoalImageStore.initializeState(state,{legacySource});
    if(imagesChanged){
      await DataAdapter.save(state,{queueCloud:false,throwOnError:true,loadedCanonicalState:true});
      committedStateSnapshot=clone(state);
    }else{
      const store=DataAdapter.store(),head=store.head;
      DataAdapter.verifiedBase={state:committedStateSnapshot,store,sha256:head.sha256};
      void store.rememberWriteBasis(committedStateSnapshot,head.sha256).catch(error=>
        console.warn('De schrijfwerkset kon lokaal niet worden voorbereid.',error));
    }
    const pending=await DataAdapter.store().pendingCloud();
    if(pending)CloudAdapter.queueSave(committedStateSnapshot,{verifiedSnapshot:true});
    if(session.assignment?.bankAccess&&!state.meta.revision&&!pending){
      if(!await CloudAdapter.connect({initialBook:true}))
        throw new Error('Open Finize met internet om je gemigreerde administratie op te halen.');
    }
  }
}

function liquidityWorksetKey(key){return {...key,kind:'liquidity'};}

function projectStoredDashboard(workset,key,profile,{captureAllowances=false}={}){
  const [,asOfDate,filter,custom]=JSON.parse(key.variant);
  const period=dashboardPeriod({month:key.month,today:asOfDate,filter,custom});
  const forecasts=new Map(),personal=currentBook()==='personal';
  const allowances=personal?(workset.householdAllowances??={}):null;
  const monthlyForecast=(candidate,month)=>{
    if(!forecasts.has(month)){
      if(allowances&&!Object.hasOwn(allowances,month)){
        if(!captureAllowances)throw new Error('Het bewezen zakgeld voor deze prognosemaand ontbreekt.');
        allowances[month]=inheritedMonthlyAllowance(month,globalThis.FinizeAuth?.householdMembers||[]);
      }
      forecasts.set(month,monthlyFinancialForecast(month,candidate,allowances?.[month]));
    }
    return forecasts.get(month);
  };
  return projectDashboardWorkset(workset,{month:key.month,asOfDate,period,profile,scope:key.scope,monthlyForecast});
}

function dashboardProjectionContent(projection){
  const {financialBasis,...content}=projection;
  return JSON.stringify(content);
}

async function saveDashboardWorkset(store,key,result,verified,source,filters){
  if(!result.profile?.id||state.__finizePartialHistory||allowanceHouseholdStore()&&!result.householdBasis)return;
  if(!result.kpis?.externalCurrentBalance){profileCount('dashboard.workset.noVerifiedAnchor');return;}
  const worksetKey=liquidityWorksetKey(key),known=await store.projections.readProjection(worksetKey);
  if(known.status==='verified'&&known.basis.sha256===source.basis.sha256)return;
  if(store!==DataAdapter.store()||verified!==DataAdapter.verifiedBase||getSelectedMonth()!==key.month||
    key.variant!==dashboardProjectionVariant(...JSON.parse(key.variant).slice(0,4)))return;

  const workset=dashboardWorkset(state,source.imports,key.month,result.chart,result.kpis);
  if(!workset)return;
  const reference=projectStoredDashboard(workset,key,result.profile,{captureAllowances:true});
  if(dashboardProjectionContent(reference.kpis)!==dashboardProjectionContent(result.kpis)||
      dashboardProjectionContent(reference.chart)!==dashboardProjectionContent(result.chart)){
    for(const kind of ['kpis','chart'])for(const key of Object.keys(result[kind])){
      if(key!=='financialBasis'&&JSON.stringify(reference[kind][key])!==JSON.stringify(result[kind][key]))
        profileCount('dashboard.workset.difference.'+kind+'.'+key);
    }
    return;
  }

  const {kpis,chart,...display}=result;
  if(await store.projections.saveProjection({key:worksetKey,result:{workset,display},importBasis:source.importBasis,filters},source.basis)==='stored')
    profileCount('dashboard.workset.saved');
}

let rebuildingDashboard=null;
function reuseDashboardWorkset(store,key){
  const revision=previewHeadHash(),identity=JSON.stringify(key);
  if(rebuildingDashboard?.store===store&&rebuildingDashboard.revision===revision&&rebuildingDashboard.identity===identity)
    return rebuildingDashboard.promise;
  const entry={store,revision,identity,promise:null};
  entry.promise=rebuildWarmDashboard(store,key).finally(()=>{
    if(rebuildingDashboard===entry)rebuildingDashboard=null;
  });
  rebuildingDashboard=entry;
  return entry.promise;
}

async function rebuildWarmDashboard(store,key){
  const finishRead=profileStart('dashboard.workset.read.wall');
  const recorded=await store.projections.readProjection(liquidityWorksetKey(key),{repairLiquidity:true}).finally(finishRead);
  if(recorded.status!=='rebuildable'){
    profileCount('dashboard.workset.base.'+recorded.status);
    return null;
  }
  const {workset,display}=recorded.result;
  // A change in the proposal history requires the complete verified period basis,
  // not the smaller dashboard/saldo workset.
  if(key.month===localTransactionToday().slice(0,7)&&recorded.changes.some(change=>change.touched.some(month=>budgetProposalMonths(key.month,localTransactionToday()).includes(month))))return null;
  if(allowanceHouseholdStore()&&!await verifyWarmScreen(activeAuthSession,store,{basis:recorded.basis,result:display}))return null;
  if(currentBook()==='personal'&&!workset.householdAllowances)return null;
  const stableYears=new Set([key.month.slice(0,4),monthKey().slice(0,4)]);
  const settings=workset.state,rows=new Map(settings.transactions.map(row=>[row.id,row]));
  for(const change of recorded.changes){
    if(!change.touched.length||change.touched.some(month=>!stableYears.has(month.slice(0,4)))){
      profileCount('dashboard.workset.yearSelectionChanged');return null;
    }
    const id=JSON.parse(change.id)[1],before=rows.get(id),value=change.value;
    if([before,value].some(row=>row&&!isStandaloneExpense(row)))return null;
    for(const month of new Set(change.touched)){
      const oldRows=before&&getTransactionFinancialMonth(before)===month?[before]:[];
      const newRows=value&&getTransactionFinancialMonth(value)===month?[value]:[];
      if(!unchangedLegacyIncome(settings,month,oldRows,newRows))return null;
    }
    if(value&&change.periods.some(month=>workset.months.includes(month))){
      if(!before&&!change.inserted)return null;
      rows.set(id,value);
    }else rows.delete(id);
  }
  const transactions=[...rows.values()];
  const next={...workset,state:{...settings,transactions}};
  const {kpis,chart}=profileSync('dashboard.workset.rebuild',()=>projectStoredDashboard(next,key,display.profile));
  // A changed receipt or opening anchor needs a wider proven selection.
  if([...kpis.requiredMonths,...chart.requiredMonths].some(month=>!workset.months.includes(month)))return null;
  const owner=display.profile.accountOwner;
  const budgetSummary=withRenderTransactionProjections(()=>{
    const budgets=resolveVariableBudgetsForMonth(next.state,key.month,owner);
    const used=round2(budgets.reduce((sum,row)=>sum+budgetActual(next.state,key.month,owner,row.post||row.categorie,row.id),0));
    return {used,mobileBudgets:dashboardBudgetUsage(next.state,key.month,owner,budgets)};
  });
  const result={...display,kpis:{...kpis,financialBasis:recorded.basis.sha256},
    chart:{...chart,financialBasis:recorded.basis.sha256},summary:{...display.summary,...budgetSummary,expenses:sumTransactionEffects(next.state,'realExpense',{month:key.month,account:owner})}};
  if(!await store.matchesVerifiedHead(recorded.basis.sha256))return null;
  const {fromHash,basis}=recorded;
  setTimeout(()=>void Promise.all([
    store.projections.advanceProjection(key,result,fromHash,basis.sha256),
    store.projections.advanceProjection(liquidityWorksetKey(key),{workset:next,display:{...display,summary:result.summary}},fromHash,basis.sha256)
  ]).catch(error=>console.warn('De herbouwde prognose kon niet lokaal worden bewaard.',error)),0);
  return {...recorded,key,result,status:'verified'};
}

async function readWarmDashboard(session, selectedMonth=null){
  // A personal book that inherits household allowances needs two proven book bases.
  const view=requestedBookView(session);
  const tab=selectedMonth?'dashboard':view.tab;
  if(selectedMonth)view.month=selectedMonth;
  if(!['dashboard','spaardoelen','gezamenlijk','dion','dara','persoonlijk'].includes(tab)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(view.month)||
    /^#uitnodiging=/.test(location.hash)){
    profileCount('startup.dashboardProjection.viewUnavailable');return null;
  }
  const preference=readBookView(localStorage,'finize-dashboard-context');
  const scope=normalizeAccountSession(session);
  const owner=scope?.book==='personal'?scope.role||'dion':scope?.book==='household'?'gezamenlijk':
    preference.context==='persoonlijk'?(scope?.role||(['dion','dara'].includes(preference.person)?preference.person:'dion')):'gezamenlijk';
  const filter=window.innerWidth>=768&&preference.month===view.month&&['7','14','custom','salary'].includes(preference.filter)?preference.filter:'month';
  const custom=window.innerWidth>=768&&preference.month===view.month?preference.custom||'':'';
  try{
    const store=DataAdapter.store(),audience=projectionAudience();
    const variant=dashboardProjectionVariant(owner,localTransactionToday(),filter,custom);
    const known=dashboardPreview?.key;
    let recorded=tab==='dashboard'&&dashboardPreview?.accountChangeHash&&known?.kind==='dashboard'&&
      known.month===view.month&&known.variant===variant?await reuseDashboardWorkset(store,known):null;
    recorded??=await store.projections.readPrimaryDashboard(view.month,variant);
    if(recorded.status==='stale'&&recorded.key&&tab==='dashboard'&&(!known||known.month!==view.month||known.variant!==variant||
      !dashboardPreview?.accountChangeHash)){
      profileCount('dashboard.workset.tryRebuild');
      recorded=await reuseDashboardWorkset(store,recorded.key)??recorded;
    }
    if(recorded.status!=='verified'||!recorded.result?.profile||recorded.result.profile.accountOwner!==owner||
      !recorded.result?.display){
      profileCount('startup.dashboardProjection.'+recorded.status);
      return null;
    }
    if(tab==='dashboard'&&(!recorded.result.summary||!Object.hasOwn(recorded.result.summary,'mobileIncome')))return null;
    if(tab==='dashboard'&&window.innerWidth<768&&!recorded.result.summary.mobileBudgets)return null;
    // Old dashboard snapshots predate F02 and must be refreshed once.
    if(tab==='dashboard'&&view.month===localTransactionToday().slice(0,7)&&!Object.hasOwn(recorded.result,'budgetProposal'))return null;
    if(tab==='spaardoelen'){
      if(!recorded.result.goalView)return null;
      await loadGoalViewImages(recorded.result.goalView).catch(()=>{});
    }
    const keys=activeStorageKeys(),migration=JSON.parse(recorded.basis.migrationBinding);
    if(!keys||!migration||migration.sourceKey!==keys.state){
      profileCount('startup.dashboardProjection.scopeChanged');return null;
    }
    const household=allowanceHouseholdStore();
    const [householdBasis]=await Promise.all([
      household&&verifiedHouseholdBasis(household),DataAdapter.verifyLegacySource(migration)
    ]);
    if(household&&(!householdBasis||JSON.stringify(householdBasis)!==JSON.stringify(recorded.result.householdBasis))){
      profileCount('startup.dashboardProjection.householdChanged');return null;
    }
    if(activeAuthSession!==session||store!==DataAdapter.store()||audience!==projectionAudience()){
      profileCount('startup.dashboardProjection.sessionChanged');return null;
    }
    profileCount('startup.dashboardProjection.accepted');
    return {...recorded,month:view.month,firstPaint:true,goalImagesReady:tab==='spaardoelen'};
  }catch(error){profileCount('startup.dashboardProjection.error');console.warn('Dashboardprojectie lokaal openen mislukt',error);return null;}
}

async function verifyWarmScreen(session,store,recorded){
  const migration=JSON.parse(recorded.basis.migrationBinding),household=allowanceHouseholdStore();
  if(migration?.sourceKey!==activeStorageKeys()?.state)return false;
  const [basis]=await Promise.all([household&&verifiedHouseholdBasis(household),DataAdapter.verifyLegacySource(migration)]);
  return activeAuthSession===session&&store===DataAdapter.store()&&
    (!household||!!basis&&JSON.stringify(basis)===JSON.stringify(recorded.result.householdBasis));
}

async function readWarmGoals(session,selectedMonth){
  const view=requestedBookView(session);
  const tab=view.tab;
  const month=selectedMonth??view.month;
  if((!selectedMonth&&tab!=='spaardoelen')||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||
    /^#uitnodiging=/.test(location.hash))return null;
  try{
    const store=DataAdapter.store(),key=goalOverviewKey(store,month);
    const recorded=await store.projections.readProjection(key);
    if(recorded.status!=='verified'||recorded.result?.month!==month||!recorded.result.goalView||
      !await verifyWarmScreen(session,store,recorded))return null;
    await loadGoalViewImages(recorded.result.goalView).catch(()=>{});
    if(activeAuthSession!==session||store!==DataAdapter.store()||goalOverviewKey(store,month).variant!==key.variant)return null;
    const {shell,goalView,householdBasis}=recorded.result;
    const profile={accountOwner:normalizeAccountSession(session)?.role||'gezamenlijk'};
    return {basis:recorded.basis,month,accountChangeHash:recorded.basis.sha256,goalImagesReady:true,goalViewVerified:true,
      result:{...shell,profile,goalView,householdBasis}};
  }catch{return null;}
}

async function readWarmAccount(session,view=requestedBookView(session)){
  const tab=view.tab;
  const owner=tab==='persoonlijk'&&currentBook()==='personal'?normalizeAccountSession(session)?.role:tab;
  if(!eligibleAccountMonth(owner)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(view.month)||
    /^#uitnodiging=/.test(location.hash))return null;
  try{
    const store=DataAdapter.store();
    const recorded=await store.projections.readProjection(accountMonthProjectionKey(store,owner,view.month));
    if(recorded.status!=='verified'||recorded.result?.owner!==owner||recorded.result?.month!==view.month||
      !recorded.result.shell)return null;
    if(!await verifyWarmScreen(session,store,recorded))return null;
    await loadGoalViewImages({groups:[{goals:recorded.result.view.goals}]}).catch(()=>{});
    if(activeAuthSession!==session||store!==DataAdapter.store())return null;
    const householdBasis=recorded.result.householdBasis;
    const profile=recorded.result.shell.bankProfiles.find(row=>row.accountOwner===owner&&row.liquidity?.primaryForOwner);
    if(view.current&&!view.current())return null;
    projectedAccountMonth={...recorded.result,sha256:recorded.basis.sha256};
    return {basis:recorded.basis,month:view.month,accountChangeHash:recorded.basis.sha256,
      result:{...recorded.result.shell,profile:profile||{accountOwner:owner},householdBasis}};
  }catch{return null;}
}

async function ensureFinancialBook(){
  if(!dashboardPreview)return;
  openingFinancialBook??=loadFinancialBook(activeAuthSession).then(()=>{
    dashboardPreview=null;
    if(window.innerWidth<768)updateMobileBank();
    resolveDataReady();
    if(cloudConnectionAllowed()&&navigator.onLine)void CloudAdapter.connect();
  }).finally(()=>{openingFinancialBook=null;});
  await openingFinancialBook;
}

function withFinancialBook(action){
  if(!dashboardPreview)return action();
  return ensureFinancialBook().then(action).catch(error=>{
    const status=document.querySelector('[data-p3-projection-error]');
    if(status)status.textContent=error.message;
    throw error;
  });
}

function observeDashboardBasis(){
  const controller=new AbortController(),{signal}=controller;
  const refresh=async()=>{
    const initial=dashboardPreview;
    if(!initial||document.hidden)return;
    const store=DataAdapter.store(),navigation=dashboardNavigation;
    const currentView=()=>dashboardPreview===initial&&store===DataAdapter.store()&&navigation===dashboardNavigation;
    const confirmedAccount=activeTab===projectedAccountMonth?.owner&&getSelectedMonth()===projectedAccountMonth.month;
    const confirmedGoals=activeTab==='spaardoelen'&&initial.goalViewVerified&&getSelectedMonth()===initial.month;
    if(initial.accountChangeHash&&(confirmedAccount||confirmedGoals)){
      const [current,household]=await Promise.all([store.matchesVerifiedHead(initial.accountChangeHash),
        matchesDashboardHouseholdBasis(confirmedAccount?projectedAccountMonth:initial.result)]);
      if(!currentView()||current&&household)return;
    }
    const next=await readWarmDashboard(activeAuthSession,initial.month);
    if(!currentView()||!['dashboard','spaardoelen','gezamenlijk','dion','dara'].includes(activeTab))return;
    if(next?.basis?.sha256===initial.basis.sha256&&
      JSON.stringify(next.result.householdBasis)===JSON.stringify(initial.result.householdBasis))return;
    if(next&&(activeTab!=='spaardoelen'||next.result.goalView)){
      if(activeTab==='spaardoelen'){
        await loadGoalViewImages(next.result.goalView).catch(()=>{});
        if(!currentView())return;
        next.goalImagesReady=true;
      }
      dashboardPreview=next;
      renderActiveTab();
      return;
    }
    setFinancialViewStatus('Gegevens worden bijgewerkt. De getoonde bedragen kunnen nog afwijken.');
    await ensureFinancialBook();
    controller.abort();
    if(navigation===dashboardNavigation)refreshFinancialView();
  };
  const report=()=>{
    const navigation=dashboardNavigation;
    void refresh().catch(()=>{
      if(navigation===dashboardNavigation)
        setFinancialViewStatus('Gegevens konden niet worden bijgewerkt. De getoonde bedragen kunnen afwijken. Open de weergave opnieuw.');
    });
  };
  document.addEventListener('visibilitychange',report,{signal});
  window.addEventListener('focus',report,{signal});
  if(globalThis.BroadcastChannel){
    const channel=new BroadcastChannel(FINANCIAL_CHANGE_CHANNEL);
    channel.addEventListener('message',event=>{
      if(!dashboardPreview){controller.abort();return;}
      if(event.data?.scope===CloudAdapter.importScope()||event.data?.scope===allowanceHouseholdStore()?.scope)report();
    },{signal});
    signal.addEventListener('abort',()=>channel.close(),{once:true});
  }
}

window.__finizeMaybeFinishBootstrap=function(){
  const bootstrap=window.__finizeBootstrap;
  if(bootstrap.rendered||!bootstrap.coreReady)return false;
  if(!bootstrap.authReady){
    if(!bootstrap.waitingForAuth){
      bootstrap.waitingForAuth=true;
      Promise.resolve(window.__finizeAuthGate).then(async session=>{
        activeAuthSession=session;
        if (session?.status === 'ready' || session?.status === 'disabled'){
          // De opgeslagen bestemming is pas na de accountcontrole betrouwbaar.
          const destination=requestedBookView(session).tab;
          const startup=document.querySelector('#startupView .view-loading');
          if(startup)startup.innerHTML=viewSkeleton(destination);
          applyFinizeIconSystem(document.getElementById('bottomNav'));
          dashboardPreview=await readWarmDashboard(session)??await readWarmAccount(session)??await readWarmGoals(session);
          if(!dashboardPreview)await loadFinancialBook(session);
          else delete window.state;
        }
        if(!dashboardPreview)window.FinizeImportSync?.setScope?.();
        const view=requestedBookView(session);
        if(/^\d{4}-(0[1-9]|1[0-2])$/.test(view.month) &&
          (!state?.__finizePartialHistory||state.verifiedPeriods.includes(view.month)))bookView.month=view.month;
        const entryKey=session?.user?.uid && 'finize-view:'+session.user.uid;
        const entry=readBookView(sessionStorage,entryKey);
        const tab=view.tab;
        if(entry.book===currentBook()&&window.innerWidth<768&&['persoonlijk','gezamenlijk'].includes(tab))mobileDestination='transactions';
        if(tab==='persoonlijk' && currentBook()==='personal')activeTab=update6AccountContext().role;
        else if(['gezamenlijk','dion','dara','dashboard','settings','spaardoelen','data'].includes(tab))activeTab=tab;
        if(entryKey&&entry.tab)sessionStorage.setItem(entryKey,JSON.stringify({book:entry.book}));
        if(currentBook()&&/^#uitnodiging=[\w-]{43}$/.test(location.hash))activeTab='settings';
        configureUpdate6Navigation();
        bootstrap.authReady=true;
        bootstrap.authSession=session;
        if(!dashboardPreview)resolveDataReady();
        window.__finizeMaybeFinishBootstrap();
      }).catch(error=>{
        window.__finizeInitError={message:String(error?.message||error),stack:String(error?.stack||'')};
        state=null;delete window.state;
        console.error('Finize initialisatie mislukt; oorspronkelijke opslag behouden',error);
        document.getElementById('startupView')?.remove();
        const panel=document.createElement('section');panel.className='card';panel.setAttribute('role','alert');panel.id='finizeStorageError';
        const title=document.createElement('h2');title.textContent='Finize kan de opgeslagen administratie niet veilig openen.';
        const message=document.createElement('p');message.textContent=String(error?.message||error)+' De bestaande gegevens blijven behouden. Wis de Finize-sitegegevens niet.';
        const retry=document.createElement('button');retry.className='primary';retry.textContent='Opnieuw openen';retry.onclick=()=>location.reload();
        panel.append(title,message,retry);document.querySelector('.v4-main')?.prepend(panel);
        document.querySelectorAll('.v4-sidebar,.v4-bottom-nav,.v4-main-topbar').forEach(node=>{node.inert=true;});
      });
    }
    return false;
  }
  if((!dashboardPreview&&!bootstrap.update4Ready)||!bootstrap.update5Ready)return false;
  bootstrap.rendered=true;
  bootstrap.initialRenderCount+=1;
  renderActiveTab();
  document.getElementById('startupView')?.remove();
  document.getElementById('bottomNav').inert=false;
  document.body.classList.remove('finize-book-loading');
  if(!window.FinizeAuth?.assignmentPending)void openLegacyReview(bootstrap.authSession);
  if(CloudAdapter.initialSyncComplete)void window.FinizeBank?.catchUpBook();
  if (navigator.onLine&&cloudConnectionAllowed()) void CloudAdapter.connect();
  if(dashboardPreview){
    observeDashboardBasis();
    const store=DataAdapter.store();
    void store.needsProjectionRecovery().then(recovery=>{
      if(recovery&&dashboardPreview&&store===DataAdapter.store())return ensureFinancialBook();
    }).catch(error=>console.warn('Lokaal importherstel vereist aandacht.',error));
  }
  return true;
};
window.addEventListener('finize:assignment-verified',()=>{
  if(window.__finizeBootstrap.rendered){
    void openLegacyReview(window.__finizeBootstrap.authSession);
    if(navigator.onLine&&cloudConnectionAllowed())void CloudAdapter.connect();
  }
});
async function initializeApp(){
  try{
    const imagesMigrated = await GoalImageStore.initializeState(state);
    if (imagesMigrated) await localSave(state);
  }catch(error){
    console.warn('Lokale spaardoelfoto-opslag kon niet worden voorbereid.', error);
  }
  window.__finizeBootstrap.coreReady=true;
  window.__finizeMaybeFinishBootstrap();
}
initializeApp();

Object.assign(window,{
  bankOwnerCategories,
  confirmRemoval,
  mobileTransactionChoices,expenseChoices,
  iconSvg,
  commitChange,
  coordinateImportCommit:operation=>{
    const scope=activeStorageKeys()?.state;
    return coordinateFinancialWrite(()=>{
      if(activeStorageKeys()?.state!==scope)throw new Error('Het huishouden is intussen gewijzigd.');
      return operation((change,options)=>window.commitChange(change,{...options,[coordinatedCommit]:true}));
    });
  },
  DataAdapter,
  downloadJson,
  getSelectedMonth,
  localSave,
  migrateBudgetState,
  openTransactionModal,
  renderActiveTab,
  renderTransactionsTable,
  safeImageUrl,
  __finizeLoadFinancialBook:ensureFinancialBook
});

export {
  TODAY,
  state,
  calcDoel,
  calcGroep,
  calcScenario,
  CloudAdapter,
  DataAdapter,
  eur,
  formatDateNL,
  getCalculationDateForSelectedMonth,
  getSelectedMonth,
  getMonthFinancialResult,
  getTransactionExpenseImpact,
  goalIcon,
  goalImageSource,
  goalViewGroups,
  goalViewHistory,
  GoalImageStore,
  iconSvg,
  localSave,
  manageableGoalOwnerKeys,
  migrateBudgetState,
  monthLabel,
  normalizeBudgetState,
  ensureMigrationBackup,
  openTransactionModal,
  pct,
  renderActiveTab,
  renderDataTab,
  renderGoalGroup,
  renderIconKpi,
  renderPageHeading,
  resolveMonthlyIncome,
  safeImageUrl,
  textSafe,
  u2IsProcessed,
  u2OpenProcessModal,
  validateBudgetState,
  visibleGoalOwnerKeys,
  ownerLabel
};
