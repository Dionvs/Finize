import { isAllowanceReceipt, personalIncomeAmount } from './personal-month-summary.mjs';
import { readHistoricalSavings } from './historical-savings.mjs';
import { selectAccountBalance } from './balance-checkpoints.mjs';
import { selectCurrentAccountBalance, selectMonthBoundaryBalance } from './current-account-balance.mjs';
import { contributionAmount } from './data-normalization.mjs';
import { liquidityReasonMessage, monthEnd, selectRecapSavings, shiftLiquidityDay } from './daily-liquidity.mjs';
import { resolveVariableBudgetsForMonth } from './planning-timeline.mjs';
import { budgetActual, selectTransactionProjections, sumProjectionEffects } from './transaction-engine.mjs';

const dutchClock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Amsterdam', dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23'
});
const cents = value => Math.round(value * 100);
const total = values => values.reduce((sum, value) => sum + value, 0);
export const recapDate = now => dutchClock.format(now).slice(0, 10);
export function recapMonths(month) {
  return Array.from({length: 3}, () => {
    month = shiftLiquidityDay(month + '-01', -1).slice(0, 7);
    return month;
  });
}

export function recapAvailable(month, now = new Date()) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return false;
  const local = dutchClock.format(now);
  return local >= monthEnd(month) + ' 00:01';
}

function bookedIncome(rows, owner) {
  if (owner === 'gezamenlijk') return cents(sumProjectionEffects(rows, 'incomeImpact'));
  // An allowance uses the single cashflow of the source. Never add a planned amount.
  return total(rows.map(row => cents(isAllowanceReceipt(row, owner)
    ? row.effects.accountCashflow : personalIncomeAmount(row))));
}

function groupSavings(rows, goals, historicalGoals) {
  const names = new Map(goals.map(goal => [goal.id, goal.naam]));
  for (const goal of historicalGoals) if (goal.naam) names.set(goal.id, goal.naam);
  const groups = new Map();
  for (const row of rows) {
    const deposited = cents(row.effects.savingsDeposit);
    const withdrawn = cents(row.effects.savingsWithdrawal);
    if (!deposited && !withdrawn) continue;
    const id = row.savingsGoalId || null;
    if (!groups.has(id)) {
      const name = id ? names.get(id) || 'Voormalig spaardoel' : 'Niet gekoppeld';
      groups.set(id, {id, name, deposited: 0, withdrawn: 0, net: 0});
    }
    const group = groups.get(id);
    group.deposited += deposited;
    group.withdrawn += withdrawn;
    group.net = group.deposited - group.withdrawn;
  }
  return [...groups.values()].sort((a,b) => Number(a.id === null) - Number(b.id === null));
}

// A closing balance already reflects the deposits. They reduce the goal's
// outstanding commitment, never the available cash a second time.
function remainingGoalPlan(state, options, owner, space, movements) {
  const {month, closingGoals, goalTarget, goalSaved, allocate, distribute} = options;
  if (!Number.isSafeInteger(space) || !allocate || !goalTarget || !goalSaved || !distribute) return null;
  const byId = new Map(movements.map(row => [row.id, row]));
  const available = state.spaardoelen?.[owner] || [];
  const active = new Set(available.map(goal => goal.id));
  const sources = closingGoals ?? available;
  const targets = sources.filter(goal => active.has(goal.id) && (!goal.eigenaar || goal.eigenaar === owner) &&
    (!goal.accountProfileId || goal.accountProfileId === options.accountProfileId) &&
    (typeof goal.createdAt !== 'string' || goal.createdAt.slice(0,7) <= month));
  if (!targets.length) return null;
  const later = new Map();
  if (!closingGoals) for (const entry of state.savingsGoalLedger || []) {
    if (entry.month > month) later.set(entry.goalId,(later.get(entry.goalId) || 0) + cents(contributionAmount(entry)));
  }
  const rows = targets.map(goal => {
    const paid = byId.get(goal.id)?.deposited ?? 0;
    const saved = Math.max(0,cents(goalSaved(goal)) - (later.get(goal.id) || 0));
    const capacity = Math.max(0,cents(goalTarget(goal)) - saved);
    const fixed = Math.min(capacity,Math.max(0,cents(Number(goal.vasteInleg) || 0) - paid));
    return {id:goal.id, name:byId.get(goal.id)?.name || goal.naam, paid, saved, capacity, fixed};
  });
  const short = total(rows.map(row => row.fixed)) > space;
  if (short) {
    const weights = rows.map((row,index) => ({index,weight:row.fixed}));
    const {output} = distribute(space,weights,rows.map(row => row.fixed));
    rows.forEach((row,index) => { row.next = output.get(index) ?? 0; });
  } else {
    const input = targets.map((goal,index) => ({
      ...structuredClone(goal), algespaard:rows[index].saved/100, vasteInleg:rows[index].fixed/100,
      subdoelen:(goal.subdoelen || []).map(child => ({...child,gespaard:0}))
    }));
    const plan = allocate(input,space/100,rows,targets);
    rows.forEach((row,index) => {
      row.next = Math.min(row.capacity,Math.max(0,cents(plan[index].werkelijkeInleg)));
    });
  }
  const proposed = total(rows.map(row => row.next));
  if (!Number.isSafeInteger(proposed) || proposed > space) return null;
  return {rows, proposed, unassigned:space-proposed, short, reconstructed:!closingGoals};
}

export function selectMonthRecap(state, options) {
  const { month, now, accountProfileId, allocate, goalTarget, goalSaved, expectedDate, distribute, historicalGoals = [] } = options;
  if (!recapAvailable(month, now)) throw new Error('De maandrecap is nog niet beschikbaar.');
  const profile = state.accountProfiles.find(row => row.id === accountProfileId);
  if (!profile || profile.status === 'archived') throw new Error('De betaalrekening is niet beschikbaar.');
  const owner = profile.accountOwner;
  const current = month === recapDate(now).slice(0, 7);
  const toDate = monthEnd(month);
  const onAccount = row => row.transaction.accountProfileId
    ? row.transaction.accountProfileId === accountProfileId
    : row.accountContext === owner && options.primary;
  const forMonth = period => {
    if (state.__finizePartialHistory && (!state.verifiedPeriods?.includes(period) || !state.__finizePeriodContext?.periods?.some(item => item.month === period))) return null;
    const rows = selectTransactionProjections(state, {month: period, includeInactive: true}).filter(onAccount);
    const active = rows.filter(row => row.active);
    // An empty generated period is not evidence of a real zero.
    const known = active.length > 0 || rows.some(row => row.status === 'niet-meetellen');
    const pending = rows.some(row => ['nakijken', 'onbekend'].includes(row.status));
    if (!known && !pending) return null;
    return {
      income: known ? bookedIncome(active, owner) : null,
      expense: known ? cents(sumProjectionEffects(active, 'realExpense')) : null,
      pending
    };
  };
  const actual = forMonth(month);
  const actualRows = actual ? selectTransactionProjections(state, {month}).filter(onAccount) : [];
  const transactionIds = new Set(actualRows.flatMap(row => [row.id, row.transaction.id]));
  // Only actual classified savings movements; goal-ledger corrections and planned amounts
  // are not deposits. A linked contribution receipt is not a second deposit.
  const savingActivity = actual?.income == null ? null : {
    deposited: cents(sumProjectionEffects(actualRows, 'savingsDeposit')),
    withdrawn: cents(sumProjectionEffects(actualRows, 'savingsWithdrawal'))
  };
  if (savingActivity) savingActivity.net = savingActivity.deposited - savingActivity.withdrawn;
  const savingsByGoal = savingActivity ? groupSavings(actualRows, state.spaardoelen?.[owner] || [], historicalGoals) : [];
  const earlier = recapMonths(month).map(forMonth).filter(value => value && !value.pending);
  const average = dimension => earlier.length ? Math.round(total(earlier.map(row => row[dimension])) / earlier.length) : null;
  const budgets = resolveVariableBudgetsForMonth(state, month, owner)
    .filter(row => row.accountProfileId ? row.accountProfileId === accountProfileId : options.primary).map(row => {
    const name = row.post || row.categorie;
    return { name, limit: cents(row.bedrag), used: actual?.expense != null ? cents(budgetActual(state, month, owner, name, row.id, {acceptProjection: onAccount})) : null };
  });
  const sync = state.bankSyncStatus?.[accountProfileId];
  const nextDate = shiftLiquidityDay(toDate,1);
  const monthlyObservation = current ? null : selectMonthBoundaryBalance(state, {
    accountProfileId,scope:options.scope,toDate,scheduledSlot:nextDate + 'T0001'
  });
  const linkedHistory = !current && (sync || (state.bankBalanceObservations || []).some(row =>
    row.accountProfileId === accountProfileId && row.householdId === options.scope?.householdId &&
    row.authority === 'enablebanking:ING:NL'));
  const balance = current
    ? selectCurrentAccountBalance(state, {...options,toDate})
    : monthlyObservation || selectAccountBalance(state, {...options,toDate,historicalClosing:true});
  const reliable = Number.isSafeInteger(balance.balanceCents) && (current
    ? (balance.source === 'external' ? balance.asOfDate === toDate : ['confirmed','provisional'].includes(balance.status))
    : !!monthlyObservation || !linkedHistory && balance.quality.coverage === 'complete' && balance.quality.storage === 'verified' &&
      ['confirmed','provisional'].includes(balance.status) && balance.checkpoint?.boundary === 'end-of-bank-day');
  const frozen = current ? null : readHistoricalSavings(state,month,accountProfileId,options.scope);
  const view = current
    ? selectRecapSavings(state, {...options,toDate,balance:reliable ? balance : null,historical:false})
    : frozen ? {balance:frozen.balanceCents,required:frozen.requiredCents,space:Math.max(0,frozen.spaceCents),
        shortage:Math.max(0,-frozen.spaceCents),reasons:[]}
      : {balance:reliable ? balance.balanceCents : null,required:null,space:null,shortage:null,reasons:[]};
  // The estimate never becomes a closing record. The original observation
  // anchors it and only plans applicable to the following month are projected.
  let savingsEstimate = null;
  const nextMonth = nextDate.slice(0,7);
  const periodsReady = !state.__finizePartialHistory || [month,nextMonth].every(period =>
    state.verifiedPeriods?.includes(period) && state.__finizePeriodContext?.periods?.some(item=>item.month===period));
  if (!frozen && monthlyObservation && reliable && periodsReady) {
    const estimate = selectRecapSavings(state,{...options,toDate,balance:monthlyObservation,historical:true,
      imports:[],importsAvailable:false});
    if (Number.isSafeInteger(estimate.required)) savingsEstimate = estimate;
    else view.reasons = estimate.reasons;
  }
  const provisionalClose = !current && !reliable && (Number.isSafeInteger(balance.balanceCents) ||
    (state.bankBalanceObservations || []).some(row => row.accountProfileId === accountProfileId &&
      row.householdId === options.scope?.householdId && row.facts?.asOfDate === toDate));
  const balanceStatus = frozen ? (frozen.bank.providerType==='XPCD'?'planning':'confirmed') : monthlyObservation && monthlyObservation.boundary !== 'end-of-bank-day' ? 'planning'
    : reliable ? 'confirmed' : provisionalClose ? 'provisional' : 'unknown';
  const messages = [...new Set([
    ...(linkedHistory && !monthlyObservation ? ['Maandgrensstand ontbreekt. De bankstand van de geplande ophaling om 00:01 is niet beschikbaar.'] :
      provisionalClose ? ['Het maandeindsaldo is voorlopig. Wacht op betrouwbaar bankbewijs.'] :
      !reliable ? ['Voor deze maand is geen betrouwbaar rekeningsaldo beschikbaar.'] : []),
    ...(savingsEstimate ? ['Indicatie op basis van de bankstand om 00:01 en de beschikbare planning voor de volgende maand. Latere wijzigingen kunnen het bedrag beïnvloeden.'] :
      !current && reliable && !frozen ? ['De oorspronkelijke planbasis kon niet worden bevestigd.'] : []),
    ...(balance.source === 'external' && balance.balanceType === 'expected' ? ['De bank geeft een verwachte stand. Hierin kunnen betalingen zitten die nog niet zijn geboekt.'] : []),
    ...(current && sync?.complete === false ? ['De laatste banksynchronisatie is onvolledig.'] : []),
    ...(balance.reasons || []).map(liquidityReasonMessage),
    ...view.reasons.map(liquidityReasonMessage)
  ])];
  const remainingPlan = !current && savingActivity && options.primary
    ? remainingGoalPlan(state,options,owner,(savingsEstimate ?? view).space,savingsByGoal) : null;
  const goalRows = current ? state.spaardoelen?.[owner] || [] : historicalGoals;
  const recorded = state.savingsGoalLedger || [];
  const goals = goalRows.map(goal => {
    const paid = !state.__finizePartialHistory || state.verifiedPeriods?.includes(month) ? total(recorded
      .filter(entry => entry.goalId === goal.id && entry.month === month && transactionIds.has(entry.transactionId) && entry.source !== 'manual-correction')
      .map(entry => Math.max(0, cents(contributionAmount(entry))))) : null;
    return {goal, paid, next: view.space === null || !current ? null : 0, impact: null};
  });
  if (current && view.space !== null && goals.length && goals.every(row => row.paid !== null)) {
    const gross = view.space + total(goals.map(row => row.paid));
    const before = goals.map(({goal, paid}) => ({
      ...structuredClone(goal), algespaard: Math.max(0, cents(goalSaved(goal)) - paid) / 100,
      subdoelen: (goal.subdoelen || []).map(child => ({...child, gespaard: 0}))
    }));
    const plan = allocate(before, gross / 100);
    const remaining = goals.map(({goal, paid}, index) =>
      Math.max(0, Math.min(cents(goalTarget(goal) - goalSaved(goal)), cents(plan[index].werkelijkeInleg) - paid)));
    // Use the same cent distributor if actual deposits went to different goals than the proposal.
    const amounts = total(remaining) <= view.space ? remaining :
      [...distribute(view.space, remaining.map((weight, index) => ({index, weight})), remaining).output.values()];
    goals.forEach((row, index) => { row.next = amounts[index]; });
  }
  if (current) for (const row of goals) {
    const {goal, paid, next} = row;
    const target = goalTarget(goal);
    const saved = goalSaved(goal);
    const monthly = paid === null || next === null ? null : paid + next;
    if (target > 0 && saved >= target) row.impact = {reached: true};
    else if (monthly > 0 && /^\d{4}-\d{2}-\d{2}$/.test(goal.doeldatum || '')) {
      const after = {...goal, algespaard: saved + next / 100};
      const expected = after.algespaard >= target ? new Date(toDate + 'T12:00:00') : expectedDate(after, monthly / 100);
      if (expected && target > 0) {
        const [year, goalMonth] = goal.doeldatum.split('-').map(Number);
        const monthsEarlier = (year - expected.getFullYear()) * 12 + goalMonth - 1 - expected.getMonth();
        const prediction = String(expected.getFullYear()).padStart(4, '0') + '-' + String(expected.getMonth() + 1).padStart(2, '0');
        row.impact = {monthly, targetMonth: goal.doeldatum.slice(0, 7), prediction, monthsEarlier};
      }
    }
  }
  return {
    month, owner, current, actual, averageIncome: average('income'), averageExpense: average('expense'),
    comparisonCount: earlier.length, budgets, goals, remainingPlan, savingActivity, savingsByGoal, savings: view, savingsEstimate, balanceStatus, messages,
    balanceObservation: monthlyObservation, historicalSavings: frozen,
    syncedAt: current ? balance.fetchedAt || sync?.fetchedAt || null : null
  };
}
