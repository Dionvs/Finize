import { selectCurrentAccountBalance } from './current-account-balance.mjs';
import { selectAccountBalance, balanceRequiredMonths, checkpointHistory, prepareBalanceSources } from './balance-checkpoints.mjs';
import { providerBalanceHistory } from './provider-balances.mjs';
import { validCalendarDate } from '../import/import-identity.mjs';
import { decimalAmountToCents, normalizeBankInput } from '../import/bank-input-contract.mjs';
import { selectDependencyProjections, createBudgetActuals, financialForecastForMonth, withRenderTransactionProjections } from './transaction-engine.mjs';
import { resolveFixedExpensesForMonth, resolveIncomeSourcesForMonth, resolveVariableBudgetsForMonth, resolvePlannedIncomeForMonth, nextPlanningMonth, accountVariableBudgetCents } from './planning-timeline.mjs';
import { plannedOccurrences } from './recurring-occurrences.mjs';
import { salaryPerson, salarySourceId } from './salary-assignment.mjs';
import { sourceRecordKey, isBankSource, bankSourceActive } from './bank-sources.mjs';
import { liquidityBuffer, monthlyPaymentDate, fixedCashDate, budgetBeforeIncome } from './liquidity-settings.mjs';
import { getTransactionDate, getTransactionProcessingStatus } from './transaction-model.mjs';

const owners = ['gezamenlijk','dion','dara'];
const cents = value => decimalAmountToCents(value);
const sum = values => values.reduce((a,b) => safe(a+b),0);
const safe = value => { if (!Number.isSafeInteger(value)) throw new Error('Prognosebedrag valt buiten het exacte centbereik.'); return value; };
export const shiftLiquidityDay = (date, offset) => {
  const parsed = new Date(date+'T12:00:00Z'); parsed.setUTCDate(parsed.getUTCDate()+offset); return parsed.toISOString().slice(0,10);
};
export const monthEnd = month => shiftLiquidityDay(nextPlanningMonth(month)+'-01',-1);
const salaryDate = monthlyPaymentDate;
const event = values => ({id:'',accountProfileId:null,date:null,amountCents:0,type:'other',status:'planned',dateQuality:'unknown',sourceId:null,occurrenceId:null,replacedBy:[],warnings:[],...values});
const issue = (code, eventId='', severity='incomplete') => ({code,eventId,severity});
export function liquidityReasonMessage(reason) {
  return ({
    'recap-open-payment':'Deze maand bevat nog geplande of ongekoppelde betalingen. Controleer of die al in de bankstand zitten.',
    'intraday-provider-balance':'Het beginsaldo is een geboekte bankstand op het vermelde tijdstip; de bankdag is nog niet afgesloten.',
    'provider-sync-incomplete':'De laatste banksynchronisatie is onvolledig. Eerdere gegevens blijven behouden.',
    'missing-checkpoint':'Er is nog geen bruikbaar saldo-ijkpunt voor deze rekening.',
    'missing-period-opening':'Een beginsaldo vóór deze periode ontbreekt. De saldolijn begint bij het eerste bruikbare saldo-ijkpunt; eerdere saldi worden niet verzonnen.',
    'planning-basis':'Deze saldolijn is berekend uit de planning en beschikbare bankboekingen; dit is geen door de bank bevestigd historisch saldo.',
    'possible-planning-overlap':'Een geboekte mutatie kan bij een geplande post horen. Bevestig de koppeling; de mogelijke tweede kasmutatie staat niet op de saldolijn.',
    'missing-period':'Een benodigde opslagmaand ontbreekt.',
    'missing-reliable-horizon':'Een betrouwbare volgende ontvangst ontbreekt. Kies een einddatum.',
    'unknown-bank-coverage':'Niet bevestigd dat alle bankmutaties sinds het ijkpunt aanwezig zijn.',
    'partial-bank-coverage':'De bankgegevens dekken slechts een deel van de periode.',
    'awaiting-review':'Geboekte bankmutaties bij Nakijken tellen voorlopig mee.',
    'overdue-fixed-reserved':'Een nog niet gekoppelde vaste last met een verstreken betaaldatum is vanaf nu volledig gereserveerd; dit is geen bankafschrijving.',
    'unknown-cash-date':'Een kasdatum is onbekend of een gepland bedrag staat nog open na de betaaldag.',
    'unresolved-account-profile':'Een gebeurtenis heeft nog geen betrouwbare fysieke rekening.',
    'unresolved-budget-account':'Een budget heeft nog geen aangewezen fysieke betaalrekening.',
    'unconfirmed-transfer-plan':'Een overboeking mist een bevestigde datum of twee fysieke rekeningen en telt niet als kasbeweging.',
    'joint-primary-account-not-selected':'Kies de primaire gezamenlijke betaalrekening voor de planning en veiligheidsbuffer.',
    'replacement-bank-source-unusable':'Een expliciet gekoppelde betaling mist een bruikbare bankbron in deze periode.',
    'ambiguous-income-occurrence':'Een ontvangst is aan een bron gekoppeld, maar niet aan een bewezen betaalmoment. Extra geplande ontvangst blijft buiten de kaslijn.',
    'ambiguous-fixed-occurrence':'Een betaling heeft een vaste-lastlink zonder bewezen occurrence; de resterende verplichting is onzeker.',
    'ambiguous-allowance-occurrence':'Een geboekte overboeking kan bij het geplande zakgeld horen. Bevestig eerst de verwerking; de extra ontvangst blijft buiten de kaslijn.',
    'planning-dependencies-unavailable':'De financiële afhankelijkheidsgegevens zijn niet volledig beschikbaar.',
    'financial-planning-unavailable':'Een deel van de bestaande financiële planning kan niet betrouwbaar worden berekend.',
    'conflicting-event':'Dezelfde gebeurtenis bevat tegenstrijdige gegevens.',
    'duplicate-reservation':'Een reservering kwam meer dan eenmaal voor en is slechts eenmaal opgenomen.',
    'imports-unavailable':'Importdetails zijn niet beschikbaar voor broncontrole.'
  })[reason.code] || 'De bankbron of saldo-uitgangspositie is niet volledig controleerbaar ('+reason.code+').';
}

function physicalAccount(state, explicit, owner) {
  const profiles = state.accountProfiles || [];
  if (explicit && profiles.some(p => p.id === explicit)) return explicit;
  if (explicit && !owners.includes(explicit)) return null;
  const matches = profiles.filter(p => p.accountOwner === owner && p.status !== 'archived' && p.liquidity?.primaryForOwner);
  return matches.length === 1 ? matches[0].id : null;
}
// Advisory only: never writes settings or changes the safe-to-save calculation.
export function budgetProposalMonths(month,today) {
  const reference=month<today.slice(0,7)?month:today.slice(0,7);
  const months=[];let date=reference+'-01';
  for(let i=0;i<3;i++){date=shiftLiquidityDay(date,-1).slice(0,7)+'-01';months.unshift(date.slice(0,7));}
  return months;
}
export function budgetBeforeIncomeProposal(state,profile,month,today,scope) {
  if(profile.accountType!=='payment'||profile.status==='archived')return null;
  const months=budgetProposalMonths(month,today), required=[...months,nextPlanningMonth(month)];
  if(state.__finizePartialHistory&&required.some(m=>!state.verifiedPeriods?.includes(m)||!state.__finizePeriodContext?.periods?.some(p=>p.month===m)))return null;
  const rows=selectDependencyProjections(state,{includeInactive:true});
  const dateOf=tx=>tx.bankOriginal?.bankDate||getTransactionDate(tx);
  const accountOf=p=>physicalAccount(state,p.transaction.accountProfileId,p.accountContext);
  const relevant=rows.filter(p=>accountOf(p)===profile.id);
  const coverage=(state.bankCoverage||[]).map(row=>normalizeBankInput(row,scope)).filter(r=>r.ok&&r.record.recordType==='coverage'&&r.record.accountProfileId===profile.id&&r.record.facts.completeness==='complete').map(r=>r.record.facts).sort((a,b)=>a.fromDate.localeCompare(b.fromDate));
  const history=[];
  for(const period of months){
    const from=period+'-01';
    const receipt=relevant.filter(p=>p.active&&dateOf(p.transaction).slice(0,7)===period&&(
      p.transactionType==='salaris'&&p.effects.incomeImpact>0 ||
      p.transactionType==='maandelijkse-bijdrage'&&p.financialFor===profile.accountOwner&&Number(p.transaction.bankOriginal?.amount??p.effects.accountCashflow)>0
    )).map(p=>dateOf(p.transaction)).filter(validCalendarDate).sort()[0];
    if(!receipt)return null;
    const early=tx=>dateOf(tx)>=from&&dateOf(tx)<receipt;
    const pending=tx=>!['goedgekeurd','niet-meetellen'].includes(getTransactionProcessingStatus(tx));
    if((state.transactions||[]).some(tx=>isBankSource(tx)&&bankSourceActive(state,tx)&&tx.accountProfileId===profile.id&&early(tx)&&pending(tx))||
      relevant.some(p=>!['withdrawn','deleted'].includes(p.transaction.batchLifecycle)&&early(p.transaction)&&pending(p.transaction)))return null;
    const expenses=resolveVariableBudgetsForMonth(state,period,profile.accountOwner);
    const actual=createBudgetActuals(state,period,profile.accountOwner,{resolvedRows:expenses,acceptProjection:p=>
      accountOf(p)===profile.id&&early(p.transaction)&&p.transactionType==='uitgave'&&p.effects.budgetImpact>0});
    const total=sum(expenses.map(b=>Math.max(0,cents(actual(b.post,b.id)))));
    // A genuinely empty early window is zero; an empty unverified bank history is not.
    let cursor=from;
    for(const range of coverage){if(range.fromDate>cursor)break;if(range.toDate>=cursor)cursor=shiftLiquidityDay(range.toDate,1);}
    if(total===0&&cursor<receipt)return null;
    history.push({month:period,receiptDate:receipt,amountCents:total});
  }
  const averageCents=Math.round(sum(history.map(row=>row.amountCents))/3);
  const limitCents=accountVariableBudgetCents(state,profile,nextPlanningMonth(month));
  const proposedCents=Math.min(averageCents,limitCents),currentCents=budgetBeforeIncome(profile,month);
  return {history,averageCents,proposedCents,currentCents,significant:Math.abs(proposedCents-currentCents)>=2500};
}
function replacementKeys(p, state) {
  const keys = [];
  if (p.fixedOccurrenceId) keys.push('fixed:'+p.fixedOccurrenceId);
  if (p.incomeOccurrenceId) keys.push('income:'+p.incomeOccurrenceId);
  if (p.transactionType === 'salaris') {
    const person = salaryPerson(p.transaction,state);
    if (person) keys.push('salary:'+salarySourceId(person)+':'+p.calendarMonth);
  }
  return keys;
}
function salaryPlans(state, month, manualSalaryReceipts) {
  return ['dion','dara'].map(person => {
    const amount = state.monthlyIncomeOverrides?.[month]?.[person] ?? resolvePlannedIncomeForMonth(state,month,person).salary;
    const profiles = (state.accountProfiles || []).filter(p => p.status !== 'archived' && p.liquidity?.salaryDays?.[person]);
    const profile = profiles.length === 1 ? profiles[0] : null;
    return event({id:'salary:'+salarySourceId(person)+':'+month,occurrenceId:salarySourceId(person)+':'+month,
      accountProfileId:profile?.id || null,date:profile ? salaryDate(month,profile.liquidity.salaryDays[person]) : null,
      amountCents:cents(amount),type:'salary',person,month,dateQuality:profile?'explicitly-planned':'unknown',horizonReceipt:true});
  }).filter(row => row.amountCents > 0 && !manualSalaryReceipts.has(row.id));
}
function isLinkedBankProjection(p,state,sources) {
  if(p.active)return true;
  const tx=p.transaction;
  if(tx.approvalSource!=='manual'||p.status!=='goedgekeurd')return false;
  const source=sources.get(tx.bankSourceId);
  return Boolean(source&&bankSourceActive(state,source));
}
function replacementIndex(projections,state,sources,keysFor) {
  const map = new Map();
  for (const p of projections) {
    // A retained, manually confirmed link remains evidence while the booked source
    // awaits review again. New recognition suggestions are never replacement proof.
    if(!p.transaction.bankOriginal||!isLinkedBankProjection(p,state,sources))continue;
    for (const key of keysFor.get(p)) {
      if (!map.has(key)) map.set(key,new Set());
      map.get(key).add(sourceRecordKey(p.transaction));
    }
  }
  return map;
}
function transferPlans(state) {
  const result=[];
  for (const row of state.internalTransfers || []) {
    if (!['gepland','planned','concept','nog-te-verwerken'].includes(row.status)) continue;
    const source = physicalAccount(state,row.sourceAccountProfileId || row.sourceAccount,null);
    const target = physicalAccount(state,row.targetAccountProfileId || row.targetAccount,null);
    const amount = cents(row.plannedAmount ?? row.calculatedAmount ?? row.amount ?? 0);
    if (amount <= 0) continue;
    // Owner labels alone never establish the two physical transfer endpoints.
    const resolved = source && target && source !== target;
    const date = validCalendarDate(row.plannedDate || row.date) ? row.plannedDate || row.date : null;
    const sourceProfile=(state.accountProfiles || []).find(p=>p.id===source),targetProfile=(state.accountProfiles || []).find(p=>p.id===target);
    const isSavingsPlan=['gezamenlijk-sparen','dion-sparen','dara-sparen','sparen','naar-spaarrekening'].includes(row.type) || !!(sourceProfile&&targetProfile?.accountType==='savings'&&sourceProfile.accountOwner===targetProfile.accountOwner);
    for (const [accountProfileId,sign] of [[source,-1],[target,1]]) result.push(event({id:'transfer:'+row.id+':'+(sign<0?'out':'in'),
      accountProfileId:resolved?accountProfileId:null,date,amountCents:sign*amount,type:'internal-transfer',transferId:row.id,isSavingsPlan,
      dateQuality:date?'explicitly-planned':'unknown',month:row.month || date?.slice(0,7),horizonReceipt:sign>0,
      actualTransactionIds:[row.actualTransactionId,...(row.transactionIds || [])].filter(Boolean),
      warnings:resolved?[]:['unresolved-transfer-accounts']}));
  }
  return result;
}

// Timing for the existing monthly allowance calculation, with one identity per side.
function allowancePlans(state,month,forecast,projections,sources) {
  const result=[];
  for (const person of ['dion','dara']) {
    const shared=state.meta?.book==='household';
    const profiles=(state.accountProfiles || []).filter(p=>p.status!=='archived'&&p.accountType==='payment'&&p.accountOwner===(shared?'gezamenlijk':person)&&p.liquidity?.allowanceDays?.[person]);
    if (!profiles.length) continue;
    const target=profiles.length===1?profiles[0]:null, joint=shared?target?.id:physicalAccount(state,null,'gezamenlijk');
    const amount=cents(forecast.owners[person].allowance);
    const date=target?monthlyPaymentDate(month,target.liquidity.allowanceDays[person]):null;
    const transferRows=(state.internalTransfers || []).filter(r=>r.month===month&&[ 'zakgeld-'+person,'zakgeld-'+person+'-terug'].includes(r.type)&&!['vervallen','cancelled'].includes(r.status));
    for (const [side,accountProfileId,amountCents] of [['out',joint,-amount],['in',target?.id,amount]]) {
      const actualIds=transferRows.flatMap(r=>[r.actualTransactionId,...(r.transactionIds || [])]).filter(Boolean);
      const replacedBy=projections.filter(p=>{
        const tx=p.transaction;
        return tx.bankOriginal&&tx.accountProfileId===accountProfileId&&
          (actualIds.includes(tx.id)||actualIds.includes(tx.sourceTransactionId)||p.transactionType==='maandelijkse-bijdrage'&&p.financialFor===person&&p.calendarMonth===month)&&
          Math.sign(Number(tx.bankOriginal.amount))===Math.sign(amountCents)&&isLinkedBankProjection(p,state,sources);
      }).map(p=>sourceRecordKey(p.transaction));
      const ambiguous=!replacedBy.length&&projections.some(p=>p.transaction.bankOriginal&&p.transaction.accountProfileId===accountProfileId&&p.transactionType==='maandelijkse-bijdrage'&&p.financialFor===person&&p.calendarMonth===month&&Math.sign(Number(p.transaction.bankOriginal.amount))===Math.sign(amountCents));
      if(shared && side==='in' || state.meta?.book==='personal' && side==='out')continue;
      if(amountCents)result.push(event({id:`allowance:${person}:${month}:${side}`,transferId:`allowance:${person}:${month}`,accountProfileId:target && (joint || state.meta?.book==='personal')?accountProfileId:null,
        date:ambiguous?null:date,amountCents,type:'allowance',person,month,dateQuality:!ambiguous&&date?'explicitly-planned':'unknown',replacedBy,warnings:ambiguous?['ambiguous-allowance-occurrence']:[]}));
    }
  }
  return result;
}

/** Required periods are explicit. The caller can load these through the existing period session. */
export function liquidityRequiredMonths(state,{accountProfileId,asOfDate,endDate,startDate,horizonLimitDate,scope,monthEndSavingsMonth}={}) {
  if(monthEndSavingsMonth&&/^\d{4}-(0[1-9]|1[0-2])$/.test(monthEndSavingsMonth))endDate=monthEnd(nextPlanningMonth(monthEndSavingsMonth));
  if (!validCalendarDate(asOfDate)) return [];
  const periodEnd=endDate || horizonLimitDate;
  const cutoff=periodEnd&&periodEnd<asOfDate?periodEnd:asOfDate;
  const checkpoint = startDate ? planningAnchor(state,{accountProfileId,asOfDate:cutoff,startDate,scope}) : checkpointHistory(state,accountProfileId,scope).active.find(row => row.asOfDate <= asOfDate);
  const planningReference=startDate&&startDate>asOfDate?startDate:asOfDate;
  const end = validCalendarDate(periodEnd) ? periodEnd : monthEnd(nextPlanningMonth(planningReference.slice(0,7)));
  return balanceRequiredMonths(startDate&&checkpoint?shiftLiquidityDay(checkpoint.asOfDate,1):checkpoint?.asOfDate || startDate || asOfDate,end);
}

/** Adds physical cash timing to the existing financial selectors. Never persists or changes state. */
const budgetSources = Symbol('budgetSources');
const movementSources = Symbol('movementSources');

function prepareLiquidityMovements(state){
  let projections=[],available=true;
  try{projections=selectDependencyProjections(state,{includeInactive:true});}
  catch{available=false;}
  const sources=new Map(),txById=new Map(),projectedBySource=new Map(),keysFor=new Map();
  const planCandidates=new Map(),ambiguousFixed=new Set(),ambiguousIncome=new Set(),manualSalaryReceipts=new Set();
  for(const tx of state.transactions||[]){
    txById.set(tx.id,tx);
    if(isBankSource(tx)&&!sources.has(tx.bankSourceId))sources.set(tx.bankSourceId,tx);
  }
  const add=(map,key,row)=>{
    if(!map.has(key))map.set(key,[]);
    map.get(key).push(row);
  };
  for(const p of projections){
    add(projectedBySource,sourceRecordKey(p.transaction),p);
    const keys=replacementKeys(p,state);
    keysFor.set(p,keys);
    // Administrative receipt settles the monthly salary plan, not the bank balance.
    if(p.active&&p.source==='manual'&&p.transactionType==='salaris'&&p.effects.incomeImpact>0){
      for(const key of keys)if(key.startsWith('salary:'))manualSalaryReceipts.add(key);
    }
    const bank=p.transaction.bankOriginal;
    if(bank?.valid&&bank.currency==='EUR'&&(bank.bankStatus??'booked')==='booked'&&validCalendarDate(bank.bankDate)){
      for(const key of keys)add(planCandidates,key,p);
      if(p.fixedExpenseId)add(planCandidates,'fixed-source:'+JSON.stringify([p.fixedExpenseId,p.calendarMonth]),p);
    }
    if(p.active&&p.fixedExpenseId&&!p.fixedOccurrenceId)ambiguousFixed.add(p.fixedExpenseId);
    if(p.active&&p.incomeSourceId&&!p.incomeOccurrenceId&&p.effects.incomeImpact>0)
      ambiguousIncome.add(JSON.stringify([p.incomeSourceId,p.calendarMonth]));
  }
  const replaced=replacementIndex(projections,state,sources,keysFor);
  // A real linked bank receipt still supplies the proven receipt date.
  for(const key of replaced.keys())manualSalaryReceipts.delete(key);
  return {projections,available,sources,txById,projectedBySource,keysFor,planCandidates,ambiguousFixed,ambiguousIncome,manualSalaryReceipts,replaced};
}

export function buildLiquidityInput(state,options={}) {
  return withRenderTransactionProjections(()=>buildLiquidityInputForBasis(state,options));
}

function buildLiquidityInputForBasis(state,{accountProfileId,asOfDate,endDate,scope,imports=[],importsAvailable=true,coverage=[],monthlyForecast=financialForecastForMonth,salaryOnly=false,planningBasis=false,incomeOnly=false,includeReceipt=false,recapOpening=null,currentObservation=null,bankSources=prepareBalanceSources(state,imports),[budgetSources]:budgetBooks=new Map(),[movementSources]:prepared=null}={}) {
  if (!validCalendarDate(asOfDate) || endDate !== undefined && (!validCalendarDate(endDate) || endDate < asOfDate)) throw new Error('Kies geldige prognosedatums; de einddatum mag niet vóór de berekendatum liggen.');
  if (!planningBasis && endDate && balanceRequiredMonths(asOfDate,endDate).length > 24) throw new Error('Kies een prognose van maximaal 24 kalendermaanden.');
  const reasons=[],events=[],reservations=[],savingsPlans=[];
  const profile = (state.accountProfiles || []).find(p => p.id === accountProfileId);
  const current = planningBasis || recapOpening ? null : currentObservation?.date===asOfDate
    ? currentObservation.balance
    : selectCurrentAccountBalance(state,{accountProfileId,toDate:asOfDate,scope,imports,importsAvailable,coverage,bankSources});
  const opening = recapOpening || (current?.source==='external' ? {...current,toDate:asOfDate,openingCents:current.balanceCents,
    checkpoint:null,confirmedCents:0,provisionalCents:0,mutations:[],reasons:[],status:'observed',
    quality:{bankSources:'not-applied',coverage:'unknown',storage:'verified'}}
    : current || selectAccountBalance(state,{accountProfileId,toDate:asOfDate,scope,imports,importsAvailable,coverage,bankSources}));
  // Rolling an older observation forward through available bank rows does not
  // confirm that today's bank day has closed. Unmatched plans for today remain
  // on today's expected cash line; an explicit end-of-day observation does not.
  const includeAsOfPlans=opening.source==='external'&&opening.boundary==='timestamp'||!!opening.checkpoint&&(opening.boundary==='timestamp'||opening.checkpoint.asOfDate<asOfDate);
  opening.reasons.forEach(row => reasons.push(issue(row.code,row.sourceId,opening.status==='incomplete'||opening.status==='unknown'?'incomplete':'provisional')));
  const {projections,available,sources,txById,projectedBySource,keysFor,planCandidates,ambiguousFixed,ambiguousIncome,manualSalaryReceipts,replaced}=
    prepared??prepareLiquidityMovements(state);
  if(!available)reasons.push(issue('planning-dependencies-unavailable'));
  const transfers = transferPlans(state);
  for (const transfer of transfers) transfer.replacedBy = [...new Set(transfer.actualTransactionIds.map(id=>txById.get(id)).filter(tx=>tx?.bankOriginal).map(sourceRecordKey))];
  let receipt=null;
  if (!endDate) {
    let month=asOfDate.slice(0,7);
    for (let i=0;i<13&&!receipt;i++,month=nextPlanningMonth(month)) {
      let allowances=[];
      if(incomeOnly&&profile?.accountOwner!=='gezamenlijk'){
        try{allowances=allowancePlans(state,month,monthlyForecast(state,month),projections,sources);}
        catch{reasons.push(issue('financial-planning-unavailable',month));}
      }
      const salaries=[...salaryPlans(state,month,manualSalaryReceipts),...allowances].flatMap(row=>{
        const keys=new Set([...(replaced.get(row.id)||[]),...row.replacedBy]);
        if(!keys.size)return [row];
        // Historical as-of projections may already contain a later real receipt.
        // Its proven bank date replaces the planned date as the horizon boundary.
        return [...keys].flatMap(key=>projectedBySource.get(key)||[]).filter(p=>p.transaction.accountProfileId===accountProfileId)
          .filter(p=>p.transaction.bankOriginal?.valid&&p.transaction.bankOriginal.currency==='EUR'&&(p.transaction.bankOriginal.bankStatus??'booked')==='booked'&&validCalendarDate(p.transaction.bankOriginal.bankDate))
          .map(p=>({...row,accountProfileId,date:p.transaction.bankOriginal.bankDate,dateQuality:'confirmed',replacedBy:[]}));
      });
      receipt=[...salaries,...transfers.filter(row=>!incomeOnly&&!salaryOnly&&profile?.accountOwner!=='gezamenlijk'&&row.amountCents>0&&row.date?.slice(0,7)===month&&!(state.internalTransfers || []).some(t=>t.id===row.transferId&&t.type?.startsWith('zakgeld-')&&profile?.liquidity?.allowanceDays?.[profile.accountOwner]))]
        .filter(row=>row.amountCents>0&&row.accountProfileId===accountProfileId&&row.date>asOfDate&&!row.replacedBy.length)
        .sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id))[0] || null;
    }
  }
  const allowanceDay=!incomeOnly&&!salaryOnly&&profile?.accountOwner!=='gezamenlijk'&&profile?.liquidity?.allowanceDays?.[profile.accountOwner];
  const allowanceWindow=allowanceDay ? monthEnd(monthlyPaymentDate(asOfDate.slice(0,7),allowanceDay)>asOfDate?asOfDate.slice(0,7):nextPlanningMonth(asOfDate.slice(0,7))) : null;
  const horizonEnd=endDate || (receipt ? includeReceipt?receipt.date:shiftLiquidityDay(receipt.date,-1) : allowanceWindow);
  const horizon={kind:endDate?'manual':receipt?'next-receipt':allowanceWindow?'allowance-window':'next-receipt',endDate:horizonEnd,receiptDate:receipt?.date || null,receiptId:receipt?.id || null,boundary:endDate||includeReceipt||!receipt?'end-of-day':'end-of-previous-day'};
  if (!horizonEnd) reasons.push(issue('missing-reliable-horizon'));
  const requiredMonths=liquidityRequiredMonths(state,{accountProfileId,asOfDate,endDate:horizonEnd || asOfDate,scope}).filter(month=>!planningBasis||month>=shiftLiquidityDay(asOfDate,1).slice(0,7));
  for (const month of requiredMonths) if(state.__finizePartialHistory&&!state.verifiedPeriods?.includes(month)) reasons.push(issue('missing-period',month));
  const last=horizonEnd || asOfDate;
  // Keep the starting checkpoint fixed even if a later observation is present.
  // External balance is the whole current cash basis. Imported bookings only affect administration.
  const future=recapOpening||opening.source==='external'?{mutations:[],reasons:[]}:selectAccountBalance(state,{accountProfileId,toDate:last,scope,imports,importsAvailable,coverage,checkpointId:opening.checkpoint?.id,bankSources});
  const usableMovements=new Set(future.mutations.map(row=>row.sourceId));
  future.reasons.filter(row=>!['unknown-bank-coverage','partial-bank-coverage'].includes(row.code)).forEach(row=>reasons.push(issue(row.code,row.sourceId,['awaiting-review','intraday-provider-balance'].includes(row.code)?'provisional':'incomplete')));
  for (const row of future.mutations.filter(row=>row.date>asOfDate)) {
    const linked=projectedBySource.get(row.sourceId)||[];
    events.push(event({id:'bank:'+row.sourceId,accountProfileId,date:row.date,amountCents:row.amountCents,type:'bank',status:row.status==='confirmed'?'actual':'provisional',dateQuality:'confirmed',sourceId:row.sourceId,
      financialTypes:[...new Set(linked.map(p=>p.transactionType))],replaces:[...new Set(linked.filter(p=>p.active).flatMap(p=>keysFor.get(p)))]}));
  }
  const relevant = row => row.accountProfileId===accountProfileId || !row.accountProfileId;
  const addPlan = row => {
    row.replacedBy=[...new Set([...row.replacedBy,...(replaced.get(row.id)||[])])];
    row.replacedBy=row.replacedBy.filter(key=>projectedBySource.get(key)?.some(p=>p.transaction.accountProfileId===row.accountProfileId&&Math.sign(Number(p.transaction.bankOriginal?.amount))===Math.sign(row.amountCents)));
    if (!relevant(row)) return;
    if(row.warnings.includes('ambiguous-allowance-occurrence')) reasons.push(issue('ambiguous-allowance-occurrence',row.id));
    if (row.type==='fixed' && ambiguousFixed.has(row.planningSourceId)) { row.warnings.push('ambiguous-fixed-occurrence'); reasons.push(issue('ambiguous-fixed-occurrence',row.id)); }
    if (row.type==='income' && ambiguousIncome.has(JSON.stringify([row.planningSourceId,row.month]))) {
      row.date=null;row.dateQuality='unknown';row.warnings.push('ambiguous-income-occurrence');reasons.push(issue('ambiguous-income-occurrence',row.id));
    }
    if (row.replacedBy.length) {
      row.status='replaced';events.push(row);
      // A replacement outside P1's usable sources must remain visible as uncertainty.
      for (const sourceId of row.replacedBy) {
        const p=projectedBySource.get(sourceId)?.[0];
        const bankDate=p?.transaction.bankOriginal?.bankDate;
        const bank=p?.transaction.bankOriginal;
        if (!bank?.valid || bank.currency!=='EUR' || (bank.bankStatus??'booked')!=='booked' || !validCalendarDate(bankDate) || opening.source!=='external' && bankDate>asOfDate && bankDate<=last && !usableMovements.has(sourceId)) reasons.push(issue('replacement-bank-source-unusable',row.id));
      }
      return;
    }
    const overlaps=p=>(opening.source!=='external'||p.active)&&p.transaction.accountProfileId===row.accountProfileId&&
      Math.sign(Number(p.transaction.bankOriginal.amount))===Math.sign(row.amountCents);
    const overlap=planCandidates.get(row.id)?.some(overlaps)||row.type==='fixed'&&
      planCandidates.get('fixed-source:'+JSON.stringify([row.planningSourceId,row.month]))?.some(overlaps);
    if(overlap){row.plannedDate=row.date;row.date=null;row.dateQuality='unknown';row.warnings.push('possible-planning-overlap');reasons.push(issue('possible-planning-overlap',row.id));}
    if (row.date && row.date>last) return;
    if(planningBasis&&row.date&&row.date<=asOfDate)return;
    if (row.type==='internal-transfer' && (!row.accountProfileId || !row.date)) {
      row.status='unresolved';row.warnings.push('unconfirmed-transfer-plan');events.push(row);
      reasons.push(issue('unconfirmed-transfer-plan',row.id));return;
    }
    if (!row.accountProfileId) { row.warnings.push('unresolved-account-profile'); reasons.push(issue('unresolved-account-profile',row.id)); }
    if (row.date && (row.date<asOfDate||row.date===asOfDate&&!includeAsOfPlans)) { row.warnings.push('overdue-unmatched-plan'); row.plannedDate=row.date;row.date=null;
      if(!planningBasis&&row.type==='fixed'&&row.amountCents<0&&row.accountProfileId&&!row.warnings.includes('ambiguous-fixed-occurrence')){row.status='reservation';row.warnings.push('overdue-fixed-reserved');reservations.push({...row,id:'undated:'+row.id,amountCents:-row.amountCents,type:'undated-obligation',reserveFromDate:asOfDate});reasons.push(issue('overdue-fixed-reserved',row.id,'provisional'));events.push(row);return;}
    }
    if (!row.date) {
      row.warnings.push('unknown-cash-date');reasons.push(issue('unknown-cash-date',row.id,row.amountCents>0?'provisional':'incomplete'));
      // Positive undated income never increases spending capacity. Debits remain reserved.
      if (row.amountCents<0) { row.status='reservation';reservations.push({...row,id:'undated:'+row.id,amountCents:-row.amountCents,type:'undated-obligation'}); }
    }
    events.push(row);
  };
  for (const month of balanceRequiredMonths(planningBasis?shiftLiquidityDay(asOfDate,1):asOfDate,last)) {
    if (state.__finizePartialHistory&&!state.verifiedPeriods?.includes(month)) continue;
    for (const row of salaryPlans(state,month,manualSalaryReceipts)) addPlan(row);
    try {
      for (const occurrence of plannedOccurrences(resolveFixedExpensesForMonth(state,month),month)) {
        const source=occurrence.source;
        const cashDate=fixedCashDate(occurrence);
        const date=validCalendarDate(cashDate)?cashDate:null;
        addPlan(event({id:'fixed:'+occurrence.id,occurrenceId:occurrence.id,planningSourceId:source.id,month,accountProfileId:physicalAccount(state,source.accountProfileId || occurrence.account,occurrence.account),
          amountCents:-cents(occurrence.amount),date,type:'fixed',
          // An explicit occurrence deadline is a bound, never a bank cash date.
          deadlineDate:validCalendarDate(source.paymentDeadlines?.[occurrence.id])?source.paymentDeadlines[occurrence.id]:null,
          dateQuality:date?'explicitly-planned':'unknown'}));
      }
      for (const occurrence of plannedOccurrences(resolveIncomeSourcesForMonth(state,month).filter(row=>row.legacyKind!=='salary'),month)) {
        const source=occurrence.source, explicit=source.cashDates?.[occurrence.id] || source.paymentDate;
        const date=validCalendarDate(explicit)?explicit:source.planningProvenance==='versioned-properties'?occurrence.date:null;
        addPlan(event({id:'income:'+occurrence.id,occurrenceId:occurrence.id,planningSourceId:source.id,month,date,type:'income',dateQuality:date?'explicitly-planned':'unknown',amountCents:cents(occurrence.amount),
          accountProfileId:physicalAccount(state,source.accountProfileId || occurrence.account,occurrence.account)}));
      }
      // Read the existing financial meaning, including historical budget/refund/savings contracts.
      // Future bank rows after the horizon must not consume this horizon's budget reservation.
      if(!budgetBooks.has(last)){
        if(budgetBooks.size>=8)budgetBooks.delete(budgetBooks.keys().next().value);
        const transactions=(state.transactions||[]).filter(tx=>String(tx.bankOriginal?.bankDate||tx.date||'')<=last);
        budgetBooks.set(last,!state.__finizePartialHistory&&transactions.length===state.transactions?.length
          ?state:{...state,__finizePartialHistory:false,transactions});
      }
      const budgetState=budgetBooks.get(last);
      const budgetPots=new Map();
      for(const owner of owners){
        const budgets=resolveVariableBudgetsForMonth(state,month,owner),actuals=new Map();
        for(const budget of budgets){
          const account=physicalAccount(state,budget.accountProfileId,owner);
          if(account&&account!==accountProfileId)continue;
          if(!actuals.has(account))actuals.set(account,createBudgetActuals(budgetState,month,owner,{
            resolvedRows:budgets,
            acceptProjection:p=>physicalAccount(state,p.transaction.accountProfileId||p.accountContext,p.accountContext)===account
          }));
          const plannedCents=cents(Number(budget.bedrag||0));
          const usedCents=cents(actuals.get(account)(budget.post||budget.categorie,budget.id));
          const id='budget:'+owner+':'+month+':'+(account || 'unresolved');
          if (!account) reasons.push(issue('unresolved-budget-account',id));
          const pot=budgetPots.get(id) || {id,accountProfileId:account,type:'budget',month,budgetItemIds:[],owner,plannedCents:0,usedCents:0,
            fromDate:month===asOfDate.slice(0,7)?shiftLiquidityDay(asOfDate,1):month+'-01',toDate:planningBasis&&last<monthEnd(month)?last:monthEnd(month),dateQuality:'estimated'};
          pot.plannedCents=safe(pot.plannedCents+plannedCents);pot.usedCents=safe(pot.usedCents+usedCents);pot.budgetItemIds.push(budget.id);
          budgetPots.set(id,pot);
        }
      }
      for(const pot of budgetPots.values())reservations.push({...pot,amountCents:Math.max(0,safe(pot.plannedCents-pot.usedCents))});
      const forecast=monthlyForecast(state.__finizePartialHistory?{...state,__finizePartialHistory:false}:state,month);
      for(const row of allowancePlans(state,month,forecast,projections,sources)) addPlan(row);
      for(const owner of owners) if(physicalAccount(state,null,owner)===accountProfileId) {
        const realizedCents=sum(projections.filter(p=>p.active&&p.financialFor===owner&&p.calendarMonth===month&&String(p.transaction.bankOriginal?.bankDate || p.transaction.transactionDate || p.transaction.date || '')<=last).map(p=>safe(cents(p.effects.savingsDeposit || 0)-cents(p.effects.savingsWithdrawal || 0))));
        savingsPlans.push({month,owner,amountCents:cents(forecast.allowanceBasis.owners[owner].savingsReserve),realizedCents,monthlyRoomCents:cents(forecast.owners[owner].available)});
      }
    } catch (error) { reasons.push({...issue('financial-planning-unavailable',month),message:error.message}); }
  }
  for (const row of transfers.filter(row=>!row.month || row.month>=asOfDate.slice(0,7)&&row.month<=last.slice(0,7))) {
    const source=(state.internalTransfers || []).find(r=>r.id===row.transferId);
    if(events.some(e=>e.type==='allowance'&&e.month===source?.month&&['zakgeld-'+e.person,'zakgeld-'+e.person+'-terug'].includes(source?.type)))continue;
    addPlan(row);
  }
  if (profile?.accountOwner==='gezamenlijk'&&!physicalAccount(state,null,'gezamenlijk')) reasons.push(issue('joint-primary-account-not-selected'));
  return {accountProfileId,asOfDate,opening,includeAsOfPlans,horizon,events,reservations,savingsPlans,bufferCents:liquidityBuffer(profile),requiredMonths,reasons};
}

/** Pure cent arithmetic. Reservations have one identity and one deduction, with a separate estimated day distribution. */
export function projectDailyLiquidity(input) {
  const {opening,horizon,asOfDate,bufferCents}=input;
  const reasons=[...input.reasons],events=[],seen=new Map();
  for(const row of input.events) {
    if(!row.id || !Number.isSafeInteger(row.amountCents) || row.date && !validCalendarDate(row.date)) throw new Error('Een prognosegebeurtenis mist een geldig ID, kasdatum of exact centbedrag.');
    if(seen.has(row.id)) { if(JSON.stringify(seen.get(row.id))!==JSON.stringify(row)) reasons.push(issue('conflicting-event',row.id)); continue; }
    seen.set(row.id,row);events.push(row);
  }
  const reservations=[],reservationIds=new Set();
  for(const row of input.reservations) {
    if(!row.id || !Number.isSafeInteger(row.amountCents) || row.amountCents<0) throw new Error('Een prognosereservering mist een geldig ID of niet-negatief centbedrag.');
    if(reservationIds.has(row.id)) {reasons.push(issue('duplicate-reservation',row.id));continue;}
    reservationIds.add(row.id);
    const covered=sum(events.filter(e=>e.status==='planned'&&(e.date>asOfDate||e.date===asOfDate&&(input.includeAsOfPlans||opening.boundary==='timestamp'))&&e.date<=horizon.endDate&&e.amountCents<0&&e.reservationId===row.id).map(e=>-e.amountCents));
    reservations.push({...row,coveredByConcreteCents:Math.min(row.amountCents,covered),amountCents:Math.max(0,row.amountCents-covered)});
  }
  const reserveCents=sum(reservations.filter(row=>row.reserveForDisplay!==false).map(row=>row.amountCents));
  const dated=events.filter(row=>['actual','provisional','planned'].includes(row.status)&&row.accountProfileId===input.accountProfileId&&(row.date>asOfDate||row.date===asOfDate&&row.status==='planned'&&(input.includeAsOfPlans||opening.boundary==='timestamp'))&&row.date<=horizon.endDate);
  const estimated=new Map(),allocations=new Map();
  const distribute=(row,fromDate=row.fromDate)=>{
    const previous=allocations.get(row.id) || new Map();
    for(const [date,amount] of previous)if(date>=fromDate){estimated.set(date,safe((estimated.get(date)||0)-amount));previous.delete(date);}
    const dates=[];for(let date=fromDate;date<=row.toDate;date=shiftLiquidityDay(date,1))dates.push(date);
    dates.forEach((date,index)=>{const amount=Math.floor(row.amountCents/dates.length)+(index<row.amountCents%dates.length?1:0);previous.set(date,amount);estimated.set(date,safe((estimated.get(date)||0)+amount));});
    allocations.set(row.id,previous);
  };
  for(const row of reservations.filter(row=>row.type==='budget'))distribute(row);
  const observations=new Map((input.observations || []).map(row=>[row.asOfDate,row]));
  const days=[];
  if(opening.balanceCents!==null&&horizon.endDate) {
    let bank=opening.balanceCents,spent=0,earlierEstimated=0,lastObservationMonth=null,reserveAppliedCents=0;
    for(let date=asOfDate;date<=horizon.endDate;date=shiftLiquidityDay(date,1)) {
      const rows=dated.filter(row=>row.date===date);
      const reservedObligationCents=sum(reservations.filter(row=>row.reserveFromDate&&row.reserveFromDate<=date).map(row=>row.amountCents));
      const openingBalanceCents=safe(bank-spent-reserveAppliedCents);
      let mutationCents=safe(sum(rows.map(row=>row.amountCents))-(estimated.get(date)||0)-(reservedObligationCents-reserveAppliedCents));reserveAppliedCents=reservedObligationCents;
      bank=safe(bank+sum(rows.map(row=>row.amountCents)));spent=safe(spent+(estimated.get(date)||0));
      if(input.displayStartDate&&date<input.displayStartDate.slice(0,7)+'-01')earlierEstimated=safe(earlierEstimated+(estimated.get(date)||0));
      const observation=observations.get(date);
      if(observation){
        // A timestamp observation is not an end-of-day observation: retain today's
        // still-planned cash events rather than swallowing them into the bank stand.
        const remainingPlans=observation.boundary==='timestamp'?sum(rows.filter(row=>row.status==='planned').map(row=>row.amountCents)):0;
        const modeledCents=safe(bank-spent-remainingPlans),amountCents=safe(observation.amountCents-modeledCents);
        const adjustment=event({id:'checkpoint:'+observation.id,accountProfileId:input.accountProfileId,date,amountCents,type:'checkpoint',status:'observed',dateQuality:'confirmed',observedBalanceCents:observation.amountCents,modeledBalanceCents:modeledCents});
        events.push(adjustment);rows.push(adjustment);mutationCents=safe(mutationCents+amountCents);
        bank=safe(observation.amountCents+remainingPlans);spent=0;earlierEstimated=0;lastObservationMonth=date.slice(0,7);
        // An observation confirms cash, not budget spending. Reuse the existing
        // unspent budget reservation after this end-of-day anchor.
        for(const row of reservations.filter(row=>row.type==='budget'&&row.fromDate<=date&&row.toDate>date))distribute(row,shiftLiquidityDay(date,1));
      }
      if(input.displayStartDate&&date<input.displayStartDate)continue;
      days.push({date,openingBalanceCents,mutationCents,cashBalanceCents:bank,estimatedBudgetCents:estimated.get(date)||0,reservedObligationCents,expectedBalanceCents:safe(bank-spent-reservedObligationCents),
        afterReservationsCents:safe(bank-earlierEstimated-sum(reservations.filter(row=>row.reserveForDisplay!==false&&(!lastObservationMonth||row.type!=='budget'||row.month>=lastObservationMonth)).map(row=>row.amountCents))),eventIds:rows.map(row=>row.id)});
    }
  }
  const availabilityFromDate=input.availabilityFromDate || asOfDate;
  const availabilityDays=days.filter(row=>row.date>=availabilityFromDate);
  const min = (field,rows=days) => rows.reduce((best,row)=>!best||row[field]<best[field]?row:best,null);
  const expected=min('expectedBalanceCents'),conservative=min('afterReservationsCents',availabilityDays);
  const distinct=[...new Map(reasons.map(row=>[row.code+':'+row.eventId,{...row,message:row.message || liquidityReasonMessage(row)}])).values()];
  const status=opening.balanceCents===null||!horizon.endDate?'unknown':distinct.some(row=>row.severity==='incomplete')?'incomplete':distinct.length?'provisional':'projected';
  const indicative=conservative?Math.max(0,safe(conservative.afterReservationsCents-bufferCents)):null;
  return {...input,events,reservations,reasons:distinct,status,days,reservedCents:reserveCents,
    availability:{fromDate:availabilityFromDate,toDate:horizon.endDate,minimumCents:conservative?.afterReservationsCents??null,minimumDate:conservative?.date??null,status},
    savingsGoalCents:sum(input.savingsPlans.map(row=>row.amountCents)),
    minimumBalanceCents:expected?.expectedBalanceCents??null,minimumDate:expected?.date??null,
    minimumAfterReservationsCents:conservative?.afterReservationsCents??null,minimumAfterReservationsDate:conservative?.date??null,
    firstShortfallDate:days.find(row=>row.expectedBalanceCents<0)?.date??null,
    firstBufferBreachDate:days.find(row=>row.expectedBalanceCents<bufferCents)?.date??null,
    firstReservedBufferBreachDate:availabilityDays.find(row=>row.afterReservationsCents<bufferCents)?.date??null,
    shortfallCents:expected?Math.max(0,-expected.expectedBalanceCents):null,
    reservedShortfallCents:conservative?Math.max(0,-conservative.afterReservationsCents):null,
    freeAfterObligationsCents:status==='projected'?indicative:null,indicativeFreeAfterObligationsCents:indicative,
    quality:{...opening.quality,forecast:status,budgetTiming:reservations.some(row=>row.type==='budget')?'estimated':'not-applicable'}};
}

/** Goal context comes from the existing month motor; cash capacity comes from P2,
 * never from subtracting a goal from the minimum spending-capacity value. */
export function savingsGuidance(projection, spendingLimitCents=projection.indicativeFreeAfterObligationsCents) {
  const from=projection.availability.fromDate,end=projection.horizon.endDate;
  const plans=projection.savingsPlans.filter(row=>row.month>=from.slice(0,7));
  const goalCents=sum(plans.map(row=>row.amountCents));
  const remainingGoalCents=sum(plans.map(row=>Math.max(0,safe(row.amountCents-(row.realizedCents || 0)))));
  const base={goalCents,remainingGoalCents,status:goalCents>0?'unknown':'none',headroomCents:null,expectedSavingsCapacityCents:null,warning:false,shortfallCents:null,assessmentEndDate:end};
  if(!goalCents)return base;
  if(projection.availability.status!=='projected'||!end||end!==monthEnd(end.slice(0,7))||!plans.length)return base;
  let cumulative=0,headroom=null,capacity=null;
  for(const plan of plans){
    const day=projection.days.find(row=>row.date===monthEnd(plan.month));if(!day)return base;
    cumulative=safe(cumulative+Math.max(0,safe(plan.amountCents-(plan.realizedCents || 0))));
    const room=safe(day.afterReservationsCents-projection.bufferCents),surplus=safe(room-cumulative);
    if(headroom===null||surplus<headroom){headroom=surplus;capacity=Math.max(0,room);}
  }
  const hard=spendingLimitCents;
  return {...base,status:'known',headroomCents:Math.max(0,Math.min(hard,headroom)),expectedSavingsCapacityCents:capacity,
    warning:remainingGoalCents>0&&(headroom<0||headroom<hard),shortfallCents:Math.max(0,-headroom)};
}
function hardAvailability(projection,input,fromDate) {
  const softIds=new Set(input.events.filter(row=>row.isSavingsPlan&&row.status!=='replaced').map(row=>row.id));
  const currentAnchor=projection.currentBalance?.checkpoint || projection.opening.checkpoint;
  const hardReasons=input.reasons.filter(row=>row.code!=='missing-period-opening'&&
    !(row.code==='missing-period'&&row.eventId<fromDate.slice(0,7)&&currentAnchor?.asOfDate>=fromDate.slice(0,7)+'-01')&&
    (!softIds.has(row.eventId)||!['unknown-cash-date','unconfirmed-transfer-plan','unresolved-account-profile'].includes(row.code)));
  const hard=softIds.size||hardReasons.length!==input.reasons.length?projectDailyLiquidity({...input,availabilityFromDate:fromDate,
    events:input.events.filter(row=>!softIds.has(row.id)),
    reservations:input.reservations.filter(row=>!softIds.has(row.id.replace(/^undated:/,''))),
    reasons:hardReasons}):projection;
  return {hard,softIds};
}
function withAvailability(projection,input,fromDate,goalInputFor) {
  let {hard,softIds}=hardAvailability(projection,input,fromDate);
  const bufferWarning=bufferWarningFor(hard,input,fromDate,softIds);
  if(input.incomeKpis){
    const opening=hard.opening.balanceCents;
    const points=opening===null||!hard.horizon.endDate?[]:[{date:fromDate,expectedBalanceCents:opening},...hard.days.filter(row=>row.date>=fromDate)];
    const minimum=points.reduce((best,row)=>!best||row.expectedBalanceCents<best.expectedBalanceCents?row:best,null);
    const value=minimum?.expectedBalanceCents??null,free=value===null?null:Math.max(0,safe(value-hard.bufferCents));
    hard={...hard,minimumBalanceCents:value,minimumDate:minimum?.date??null,
      freeAfterObligationsCents:hard.status==='projected'?free:null,indicativeFreeAfterObligationsCents:free,
      availability:{...hard.availability,minimumCents:value,minimumDate:minimum?.date??null}};
  }
  let goalProjection=hard;
  const end=hard.horizon.endDate;
  // A monthly goal needs its month-end cash outlook, even when the graph and
  // hard spending limit cover only seven days. Reuse P2 with the same inputs.
  if(end&&end!==monthEnd(end.slice(0,7))&&hard.savingsPlans.some(row=>row.amountCents>0)&&goalInputFor){
    const goalInput=goalInputFor(monthEnd(end.slice(0,7)));
    goalProjection=hardAvailability({...projectDailyLiquidity(goalInput),currentBalance:projection.currentBalance},goalInput,fromDate).hard;
  }
  const guidance=savingsGuidance(goalProjection,hard.indicativeFreeAfterObligationsCents);
  return {...projection,...(input.incomeKpis?{minimumBalanceCents:hard.minimumBalanceCents,minimumDate:hard.minimumDate}:{}),freeAfterObligationsCents:hard.freeAfterObligationsCents,indicativeFreeAfterObligationsCents:hard.indicativeFreeAfterObligationsCents,
    availability:{...hard.availability,excludedSavingsPlanIds:[...softIds]},softSavings:guidance,bufferWarning};
}

// Read-only comparison using P2 itself. Removing only estimated budget pots
// preserves cash events, observations, period boundaries and uncertain reserves.
function bufferWarningFor(inclusive,input,fromDate,softIds) {
  const certain=projectDailyLiquidity({...input,
    events:input.events.filter(e=>!softIds.has(e.id)),
    reservations:input.reservations.filter(r=>r.type!=='budget'&&!softIds.has(r.id.replace(/^undated:/,''))),
    reasons:inclusive.reasons});
  const points=p=>[...(p.opening.balanceCents===null?[]:[{date:fromDate,expectedBalanceCents:p.opening.balanceCents}]),...p.days.filter(d=>d.date>=fromDate)];
  const minimum=rows=>rows.reduce((best,d)=>!best||d.expectedBalanceCents<best.expectedBalanceCents?d:best,null);
  const hard=minimum(points(certain)),all=minimum(points(inclusive));
  const uncertainties=certain.reservations.filter(r=>r.type==='undated-obligation'&&r.amountCents>0);
  const uncertain=uncertainties.length>0||certain.reasons.some(r=>r.severity==='incomplete');
  if(!hard||!all)return {kind:'unknown',uncertain:true};
  const hardShortfallCents=Math.max(0,input.bufferCents-hard.expectedBalanceCents);
  const inclusiveShortfallCents=Math.max(0,input.bufferCents-all.expectedBalanceCents);
  const atInclusive=points(certain).find(d=>d.date===all.date);
  const budgetEffectCents=Math.max(0,(atInclusive?.expectedBalanceCents??all.expectedBalanceCents)-all.expectedBalanceCents);
  const kind=hardShortfallCents>0?'hard':inclusiveShortfallCents>0?'soft':uncertain?'uncertain':'none';
  return {kind,uncertain,bufferCents:input.bufferCents,
    hard:{date:hard.date,balanceCents:hard.expectedBalanceCents,shortfallCents:hardShortfallCents},
    inclusive:{date:all.date,balanceCents:all.expectedBalanceCents,shortfallCents:inclusiveShortfallCents},
    budgetEffectCents,hardBalanceAtInclusiveCents:atInclusive?.expectedBalanceCents??null,
    additionalShortfallCents:Math.max(0,inclusiveShortfallCents-Math.max(0,input.bufferCents-(atInclusive?.expectedBalanceCents??all.expectedBalanceCents))),
    obligations:inclusive.events.filter(e=>e.amountCents<0&&e.status==='planned'&&!e.isSavingsPlan&&e.date>=fromDate&&e.date<=[hard.date,all.date].sort().at(-1)),
    uncertainties,reasons:certain.reasons.filter(r=>r.severity==='incomplete')};
}
function liquidityObservations(state,accountProfileId,toDate,scope) {
  const rows=new Map(checkpointHistory(state,accountProfileId,scope).active.filter(row=>row.asOfDate<=toDate).map(row=>[row.asOfDate,row]));
  for(const row of providerBalanceHistory(state,accountProfileId,toDate,scope))rows.set(row.asOfDate,row);
  return [...rows.values()].sort((a,b)=>b.asOfDate.localeCompare(a.asOfDate));
}
function planningAnchor(state,{accountProfileId,asOfDate,startDate,scope}) {
  const history=liquidityObservations(state,accountProfileId,asOfDate,scope);
  return history.find(row=>row.asOfDate<startDate) || history.filter(row=>row.asOfDate>=startDate&&row.asOfDate<=asOfDate).at(-1) || null;
}
export function createLiquiditySelector(state,imports){
  const banks=prepareBalanceSources(state,imports), budgets=new Map();
  let movements;
  return options=>withRenderTransactionProjections(()=>{
    movements??=prepareLiquidityMovements(state);
    return selectDailyLiquidityForBasis(state,{
      ...options,imports,bankSources:banks,[budgetSources]:budgets,[movementSources]:movements
    });
  });
}

export function selectDailyLiquidity(state, options) {
  return createLiquiditySelector(state,options.imports??[])(options);
}

function attachReplacedPlans(events){
  const plans=new Map();
  for(const plan of events){
    if(plan.status!=='replaced')continue;
    const {id,type,amountCents,date,planningSourceId,person}=plan;
    for(const source of new Set(plan.replacedBy)){
      if(!plans.has(source))plans.set(source,[]);
      plans.get(source).push({id,type,amountCents,date,planningSourceId,person});
    }
  }
  for(const row of events)if(row.type==='bank')row.replacedPlans=plans.get(row.sourceId)??[];
}

function selectDailyLiquidityForBasis(state,options){
  if(options.monthEndSavingsMonth){
    const {monthEndSavingsMonth,...base}=options;
    const result=selectDailyLiquidityForBasis(state,base),monthEndSavings=selectMonthEndSavings(state,{...base,month:monthEndSavingsMonth});
    return {...result,monthEndSavings,requiredMonths:[...new Set([...result.requiredMonths,...monthEndSavings.requiredMonths])].sort()};
  }
  if(options.incomeKpis){
    const input=buildLiquidityInput(state,{...options,endDate:undefined,incomeOnly:true,salaryOnly:false,includeReceipt:false});
    input.incomeKpis=true;
    return withAvailability(projectDailyLiquidity(input),input,options.asOfDate,endDate=>buildLiquidityInput(state,{...options,endDate,incomeOnly:true,salaryOnly:false,includeReceipt:false}));
  }
  if(!options.startDate){const input=buildLiquidityInput(state,options);return withAvailability(projectDailyLiquidity(input),input,options.asOfDate,endDate=>buildLiquidityInput(state,{...options,endDate,salaryOnly:false}));}
  const {startDate,asOfDate}=options;
  if(!validCalendarDate(startDate)||!validCalendarDate(asOfDate)||options.endDate!==undefined&&(!validCalendarDate(options.endDate)||options.endDate<startDate))throw new Error('Kies een geldige begin- en einddatum voor de prognose.');
  if(options.horizonLimitDate!==undefined&&(!validCalendarDate(options.horizonLimitDate)||options.horizonLimitDate<startDate))throw new Error('Kies een geldige maandgrens voor de prognose.');
  if(balanceRequiredMonths(startDate,options.endDate || asOfDate).length>24)throw new Error('Kies een prognose van maximaal 24 kalendermaanden.');
  // Observation cutoff and visible calendar range are separate: future months
  // roll forward from known cash; historical months never borrow later anchors.
  const periodEnd=options.endDate || options.horizonLimitDate;
  const referenceCutoff=periodEnd&&periodEnd<asOfDate?periodEnd:asOfDate;
  const horizon={...buildLiquidityInput(state,{...options,asOfDate:options.horizonReferenceDate || referenceCutoff}).horizon};
  if(options.horizonLimitDate&&horizon.endDate>options.horizonLimitDate){horizon.endDate=options.horizonLimitDate;horizon.kind='month-limit';horizon.boundary='end-of-day';}
  const cutoff=horizon.endDate&&horizon.endDate<referenceCutoff?horizon.endDate:referenceCutoff;
  const current=buildLiquidityInput(state,{...options,asOfDate:cutoff,endDate:cutoff,salaryOnly:false});
  const anchor=planningAnchor(state,{...options,asOfDate:cutoff});
  const availabilityFromDate=asOfDate>=startDate&&asOfDate<=horizon.endDate?asOfDate:startDate;
  const origin=anchor?.asOfDate || shiftLiquidityDay(startDate,-1);
  const inputFor=endDate=>{
  const input=buildLiquidityInput(state,{...options,asOfDate:origin,endDate,salaryOnly:false,planningBasis:true});
  input.displayStartDate=startDate;input.availabilityFromDate=availabilityFromDate;
  input.observations=liquidityObservations(state,options.accountProfileId,cutoff,options.scope).filter(row=>row.asOfDate>origin&&row.asOfDate<=endDate);
  for(const row of current.opening.reasons)input.reasons.push(issue(row.code,row.sourceId,current.opening.status==='incomplete'||current.opening.status==='unknown'?'incomplete':'provisional'));
  if(!anchor||origin>=startDate)input.reasons.push(issue('missing-period-opening'));
  input.reservations=input.reservations.map(row=>({...row,reserveForDisplay:row.type!=='budget'||row.month>=startDate.slice(0,7)}));
  input.savingsPlans=input.savingsPlans.filter(row=>row.month>=startDate.slice(0,7));
  return input;
  };
  const input=inputFor(horizon.endDate || options.horizonLimitDate || (startDate>cutoff?startDate:cutoff));
  input.horizon=horizon;
  if(!horizon.endDate)input.reasons.push(issue('missing-reliable-horizon'));
  const result=projectDailyLiquidity(input);
  attachReplacedPlans(result.events);
  if(origin>=startDate&&result.days[0]?.date===origin)result.days[0]={...result.days[0],openingBalanceCents:null,checkpointId:anchor.id,observedBalanceCents:anchor.amountCents};
  const reconciliations=result.events.filter(row=>row.type==='checkpoint'&&row.date>=startDate&&row.date<=horizon.endDate).map(row=>{
    return {checkpointId:row.id.slice('checkpoint:'.length),date:row.date,observedCents:row.observedBalanceCents,modeledCents:row.modeledBalanceCents,differenceCents:row.amountCents};
  });
  const history=withAvailability({...result,asOfDate,calculationStartDate:origin,currentBalance:current.opening,displayStartDate:startDate,historyComplete:!!anchor&&origin<startDate,reconciliations},input,availabilityFromDate,inputFor);
  if((!options.currentCashBasis&&current.opening.source!=='external')||!horizon.endDate||horizon.endDate<asOfDate)return history;
  // History may contain reconstructed plans. It must never seed tomorrow's cash.
  // Future days use the same selected current balance and forward calculation as the KPIs.
  const forwardInputFor=endDate=>{
    const next=buildLiquidityInput(state,{...options,asOfDate,endDate,salaryOnly:false});
    next.availabilityFromDate=availabilityFromDate;
    next.reservations=next.reservations.map(row=>({...row,reserveForDisplay:row.type!=='budget'||row.month>=startDate.slice(0,7)}));
    next.savingsPlans=next.savingsPlans.filter(row=>row.month>=startDate.slice(0,7));
    return next;
  };
  const forwardInput=forwardInputFor(horizon.endDate);forwardInput.horizon=horizon;
  const forward=withAvailability(projectDailyLiquidity(forwardInput),forwardInput,availabilityFromDate,forwardInputFor);
  attachReplacedPlans(forward.events);
  const days=[...history.days.filter(row=>row.date<asOfDate),...forward.days.filter(row=>row.date>=startDate)];
  // Presentation only: explain the join from historical model to current cash.
  // This object never enters the input, financial events, checkpoints or storage.
  const previous=days.filter(row=>row.date<asOfDate).at(-1),todayIndex=days.findIndex(row=>row.date===asOfDate),basisEvents=[];
  if(previous&&todayIndex>=0&&Number.isSafeInteger(previous.expectedBalanceCents)&&Number.isSafeInteger(forward.opening.balanceCents)){
    const delta=forward.opening.balanceCents-previous.expectedBalanceCents;
    if(delta){
      const id='view-balance-basis:'+options.accountProfileId+':'+asOfDate;
      basisEvents.push({id,type:'balance-basis',status:'presentation',date:asOfDate,accountProfileId:options.accountProfileId,amountCents:delta});
      const day=days[todayIndex];
      days[todayIndex]={...day,openingBalanceCents:previous.expectedBalanceCents,mutationCents:day.mutationCents+delta,eventIds:[id,...day.eventIds]};
    }
  }
  const minimum=days.reduce((best,row)=>!best||row.expectedBalanceCents<best.expectedBalanceCents?row:best,null);
  return {...forward,asOfDate,calculationStartDate:asOfDate,currentBalance:forward.opening,displayStartDate:startDate,historyComplete:history.historyComplete,
    days,events:[...history.events.filter(row=>row.date&&row.date<asOfDate),...basisEvents,...forward.events.filter(row=>!row.date||row.date>=asOfDate)],
    requiredMonths:[...new Set([...history.requiredMonths,...forward.requiredMonths])].sort(),reconciliations:history.reconciliations.filter(row=>row.date<asOfDate),
    minimumBalanceCents:minimum?.expectedBalanceCents??null,minimumDate:minimum?.date??null,
    firstShortfallDate:days.find(row=>row.expectedBalanceCents<0)?.date??null,firstBufferBreachDate:days.find(row=>row.expectedBalanceCents<forward.bufferCents)?.date??null};
}

/** Uses P2's concrete cash, with each remaining budget pot deducted at month-end.
 * Only the complete next calendar month determines the required opening balance.
 * A deadline protects an undated debit without inventing a bank payment day. */
export function selectMonthEndSavings(state,options){
  return monthEndSavings(state,options);
}

export function selectRecapSavings(state,{toDate,balance,historical,...options}){
  const month=toDate.slice(0,7);
  const result={balance:balance?.balanceCents??null, required:null, space:null, shortage:null, reasons:[]};
  if(!balance)return result;
  if(historical)state={...state,
    transactions:(state.transactions||[]).filter(row=>String(row.bankOriginal?.bankDate||row.transactionDate||row.date||'')<=toDate)};
  const recapOpening={...balance, status:balance.source==='external'?'observed':balance.status,
    toDate, openingCents:balance.balanceCents, quality:balance.quality || {storage:'verified',coverage:'unknown'},
    reasons:[], mutations:[], confirmedCents:0, provisionalCents:0};
  const calculation=monthEndSavings(state,{...options,month,asOfDate:toDate},recapOpening);
  result.reasons=calculation.reasons;
  result.required=calculation.requiredOpeningCents;
  if(result.required===null)return result;
  const difference=safe(result.balance-result.required);
  return {...result,space:Math.max(0,difference),shortage:Math.max(0,-difference)};
}

function monthEndSavings(state,options,recapOpening=null){
  const {month,asOfDate,accountProfileId}=options;
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||!validCalendarDate(asOfDate))throw new Error('Kies een geldige maand voor de spaarprognose.');
  const transferDate=monthEnd(month),nextMonth=nextPlanningMonth(month),nextMonthEnd=monthEnd(nextMonth);
  const empty={month,transferDate,nextMonth,assessmentEndDate:nextMonthEnd,status:'unknown',safeCents:null,indicativeCents:null,expectedEndBalanceCents:null,requiredOpeningCents:null,minimumCumulativeCents:null,plannedCents:null,extraCents:null,requiredMonths:[],reasons:[]};
  if(transferDate<asOfDate)return {...empty,reasons:[issue('past-saving-date')]};
  const assessmentEndDate=nextMonthEnd;
  const input=buildLiquidityInput(state,{...options,endDate:assessmentEndDate,salaryOnly:false,recapOpening});
  // The selected month's proposed saving is the amount being solved for. Actual
  // bank movements remain intact; explicitly dated later savings still count.
  const profile=(state.accountProfiles||[]).find(p=>p.id===accountProfileId);
  const monthlyTransfers=(state.internalTransfers||[]).filter(t=>t.month===month&&t.type===profile?.accountOwner+'-sparen'&&(t.sourceClosingId||t.closureId)&&['gepland','planned','concept','nog-te-verwerken'].includes(t.status));
  const candidateTransferId=options.savingsTransferId||(monthlyTransfers.length===1?monthlyTransfers[0].id:null);
  const candidateIds=new Set(input.events.filter(e=>e.isSavingsPlan&&e.status!=='replaced'&&e.transferId===candidateTransferId&&e.month===month&&e.amountCents<0).map(e=>e.id));
  const boundedIds=new Set(input.reservations.filter(r=>r.type==='undated-obligation'&&validCalendarDate(r.deadlineDate)).map(r=>r.id.replace(/^undated:/,'')));
  const normalized={...input,bufferCents:20000,
    events:input.events.filter(e=>!candidateIds.has(e.id)),reservations:input.reservations.filter(r=>!candidateIds.has(r.id.replace(/^undated:/,''))),
    reasons:input.reasons.filter(r=>!candidateIds.has(r.eventId)&&!(r.code==='unknown-cash-date'&&boundedIds.has(r.eventId)))};
  const projection=projectDailyLiquidity(normalized);
  const reasons=[...projection.reasons];
  // A confirmed closing balance already contains the whole bank day. Unspent
  // budget from that closed month remains cash; it is not a future payment.
  const closedOpeningMonth=recapOpening?month:input.opening.boundary==='end-of-bank-day'&&input.opening.checkpoint?.asOfDate===asOfDate&&asOfDate===monthEnd(asOfDate.slice(0,7))?asOfDate.slice(0,7):null;
  const budgetBeforeIncomeCents=budgetBeforeIncome(profile,month);
  const firstIncomeDate=[...Object.values(profile?.liquidity?.salaryDays || {}),...Object.values(profile?.liquidity?.allowanceDays || {})]
    .map(day=>monthlyPaymentDate(nextMonth,day)).filter(Boolean).sort()[0] ?? null;
  const nextBudgetPots=projection.reservations.filter(r=>r.type==='budget'&&r.month===nextMonth);
  const appliedBudgetBeforeIncomeCents=Math.min(budgetBeforeIncomeCents,Math.max(0,sum(nextBudgetPots.map(r=>r.plannedCents))));
  let earlyBudgetCents=0;
  if(appliedBudgetBeforeIncomeCents>0&&firstIncomeDate!==nextMonth+'-01'){
    // Concrete spending before income already supplies part of this budget room.
    const cutoff=firstIncomeDate?shiftLiquidityDay(firstIncomeDate,-1):nextMonthEnd;
    const earlyState={...state,__finizePartialHistory:false,transactions:(state.transactions || []).filter(tx=>String(tx.bankOriginal?.bankDate || tx.date || '')<=cutoff)};
    const earlyUsedCents=sum(owners.flatMap(owner=>{
      const budgets=resolveVariableBudgetsForMonth(state,nextMonth,owner);
      const included=budgets.filter(row=>nextBudgetPots.some(pot=>pot.owner===owner&&pot.budgetItemIds.includes(row.id)));
      if(!included.length)return [];
      const actual=createBudgetActuals(earlyState,nextMonth,owner,{resolvedRows:budgets,
        acceptProjection:p=>physicalAccount(state,p.transaction.accountProfileId||p.accountContext,p.accountContext)===accountProfileId});
      return included.map(row=>cents(actual(row.post||row.categorie,row.id)));
    }));
    earlyBudgetCents=Math.min(sum(nextBudgetPots.map(r=>r.amountCents)),Math.max(0,appliedBudgetBeforeIncomeCents-earlyUsedCents));
  }
  const protectionDays=projection.days.map(day=>{
    // Concrete budget payments already affect cash and reduce these remaining
    // pots in P2. Deduct each remainder once, on its last calendar day only.
    const budgetReservedCents=safe(sum(projection.reservations.filter(r=>r.type==='budget'&&r.month!==closedOpeningMonth&&monthEnd(r.month)<=day.date).map(r=>r.amountCents))
      +(day.date>=nextMonth+'-01'&&day.date<nextMonthEnd?earlyBudgetCents:0));
    const undatedReservedCents=sum(projection.reservations.filter(r=>r.type==='undated-obligation'&&(!r.month||r.month<=day.date.slice(0,7)||r.deadlineDate<=day.date)).map(r=>r.amountCents));
    return {date:day.date,cashBalanceCents:day.cashBalanceCents,budgetReservedCents,undatedReservedCents,
      protectedBalanceCents:safe(day.cashBalanceCents-budgetReservedCents-undatedReservedCents)};
  });
  const selected=protectionDays.find(d=>d.date===transferDate);
  const plannedCents=sum(input.savingsPlans.filter(p=>p.month===month&&p.owner===profile?.accountOwner).map(p=>p.amountCents));
  if(monthlyTransfers.length>1&&!options.savingsTransferId)reasons.push(issue('ambiguous-saving-plan'));
  if(recapOpening && input.events.some(row=>row.month===month&&row.amountCents<0&&row.status!=='replaced'&&!candidateIds.has(row.id)))
    reasons.push(issue('recap-open-payment','','provisional'));
  const base={...empty,assessmentEndDate,bufferCents:normalized.bufferCents,plannedCents,budgetBeforeIncomeCents,appliedBudgetBeforeIncomeCents,earlyBudgetCents,firstIncomeDate,requiredMonths:input.requiredMonths,reasons,protectionDays};
  // Coverage is advisory: the user updates the bank at month-end. Calculate
  // from the available balance/transactions without claiming complete coverage.
  const coverageAdvisories=new Set(['partial-bank-coverage','unknown-bank-coverage']);
  const blocked=!selected||projection.opening.balanceCents===null||reasons.some(r=>!coverageAdvisories.has(r.code)&&(r.severity==='incomplete'||['unknown-cash-date','missing-checkpoint'].includes(r.code)));
  if(blocked)return {...base,status:selected?'incomplete':'unknown'};
  const end=selected.protectedBalanceCents;
  const future=protectionDays.filter(d=>d.date>transferDate);
  // Rebase next month's cashflow at zero, including the zero starting point.
  // The fixed 200-euro buffer is added once, after finding the daily minimum.
  const minimumCumulativeCents=Math.min(0,...future.map(d=>safe(d.protectedBalanceCents-end)));
  const requiredOpeningCents=safe(normalized.bufferCents-minimumCumulativeCents);
  const amount=Math.max(0,safe(end-requiredOpeningCents));
  const status=reasons.length?'provisional':'projected';
  return {...base,status,expectedEndBalanceCents:end,minimumCumulativeCents,requiredOpeningCents,safeCents:status==='projected'?amount:null,indicativeCents:amount,extraCents:Math.max(0,safe(amount-plannedCents))};
}
