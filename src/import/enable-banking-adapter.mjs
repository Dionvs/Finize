import { normalizeBankInput, compareBankInputs, normalizeCsvBankInput } from './bank-input-contract.mjs';
import { csvFileDigest, validCalendarDate } from './import-identity.mjs';
import { providerImportIdentity } from './bank-import-generation.mjs';

const copy = value => structuredClone(value);
const fail = code => { throw Object.assign(new Error(code), { code }); };
const bankCalendar = new Intl.DateTimeFormat('sv-SE', { timeZone:'Europe/Amsterdam', dateStyle:'short' });
export const providerBankDay = value => Number.isFinite(Date.parse(value)) ? bankCalendar.format(Date.parse(value)) : null;
const authority = 'enablebanking:ING:NL';
const planningTypes = {XPCD:'expected', ITAV:'available', ITBD:'booked', CLBD:'booked'};

export function isUsableProviderBalance(row) {
  const {facts, provenance} = row;
  if (row.unusable || !row.identity?.id || !provenance?.accountHash ||
      !Object.hasOwn(planningTypes, provenance.providerType) ||
      planningTypes[provenance.providerType] !== facts?.balanceType || facts.currency !== 'EUR') return false;
  const fetched = Date.parse(provenance.fetchedAt);
  return Number.isFinite(fetched) && facts.asOfDate <= providerBankDay(provenance.fetchedAt) &&
    (!facts.observedAt || Date.parse(facts.observedAt) <= fetched);
}

export function providerBalanceTime({facts}) {
  return Date.parse(facts.observedAt || facts.asOfDate + 'T12:00:00Z');
}

export const providerCoverageId = runId => 'provider-coverage-' + runId;
const iban = value => String(value || '').replace(/\s/g, '').toUpperCase();
const canonical = value => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
export function providerAmountCents(value) {
  if (typeof value !== 'string' || !/^-?\d+(?:\.\d{1,2})?$/.test(value)) fail('invalid-provider-amount');
  const negative = value.startsWith('-'), [integer, fraction = ''] = value.replace(/^-/, '').split('.');
  const cents = Number(integer) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) fail('unsafe-provider-amount');
  return negative ? -cents : cents;
}
export const providerBatchId = (profileId, accountHash) => 'bank-api-' + csvFileDigest(JSON.stringify([profileId, accountHash])).slice(0, 32);

export function normalizeProviderTransaction(raw, snapshot, scope) {
  const cents = providerAmountCents(raw.transaction_amount?.amount);
  if (!['CRDT', 'DBIT'].includes(raw.credit_debit_indicator) || cents < 0) fail('invalid-credit-debit-indicator');
  const amountCents = raw.credit_debit_indicator === 'DBIT' ? -cents : cents;
  const booked = raw.status === 'BOOK';
  const description = (raw.remittance_information || []).filter(value => typeof value === 'string').join(' ').trim() ||
    raw.creditor?.name || raw.debtor?.name || 'Banktransactie';
  return normalizeBankInput({
    version: 1, recordType: 'bank-transaction', householdId: snapshot.householdId, accountProfileId: snapshot.accountProfileId,
    channel: 'bank-api', authority,
    identity: typeof raw.entry_reference === 'string' && raw.entry_reference.trim()
      ? { kind: 'bank-id', authority, id: JSON.stringify([snapshot.account.identificationHash, raw.entry_reference]) } : null,
    facts: { amountCents, currency: raw.transaction_amount?.currency, transactionDate: raw.booking_date || raw.value_date,
      bookingDate: raw.booking_date || null, valueDate: raw.value_date || null, bankStatus: booked ? 'booked' : raw.status === 'PDNG' ? 'pending' : null,
      description, counterpartyAccount: raw.credit_debit_indicator === 'DBIT' ? raw.creditor_account?.iban || null : raw.debtor_account?.iban || null,
      reference: raw.reference_number || raw.end_to_end_id || null },
    provenance: { payload: copy(raw), fetchedAt: snapshot.fetchedAt, accountHash: snapshot.account.identificationHash }
  }, scope);
}

export function normalizeProviderBalances(snapshot, scope) {
  const bankDay = providerBankDay(snapshot.fetchedAt);
  const slot = snapshot.scheduledSlot;
  const scheduledSlot = typeof slot === 'string' && /^\d{4}-\d{2}-\d{2}T0001$/.test(slot) &&
    validCalendarDate(slot.slice(0,10)) && slot.slice(0,10) === bankDay ? slot : null;
  return (snapshot.balances || []).map((raw, index) => {
    let amountCents;
    try { amountCents = providerAmountCents(raw?.balance_amount?.amount); }
    catch { return {id:'unusable-balance-' + index, unusable:true, raw:copy(raw), errors:[{code:'invalid-provider-amount'}]}; }
    // CLBD is closing booked; ITBD interim booked. Available balances never seed P1.
    const type = ['CLBD', 'ITBD', 'OPBD'].includes(raw.balance_type) ? 'booked' :
      ['CLAV', 'ITAV', 'OPAV', 'PRAV', 'FWAV'].includes(raw.balance_type) ? 'available' : raw.balance_type === 'XPCD' ? 'expected' : null;
    const fromFetch = raw.balance_type === 'XPCD' && !raw.last_change_date_time && bankDay;
    const timestamp = raw.last_change_date_time || (fromFetch ? snapshot.fetchedAt : null);
    const boundary = raw.balance_type === 'CLBD' && validCalendarDate(raw.reference_date) ? 'end-of-bank-day' : 'timestamp';
    const asOfDate = boundary === 'end-of-bank-day' || fromFetch && raw.reference_date
      ? raw.reference_date : providerBankDay(timestamp) || raw.reference_date;
    const input = { version: 1, recordType: 'balance-observation', householdId: snapshot.householdId, accountProfileId: snapshot.accountProfileId,
      channel: 'bank-api', authority, identity: { kind: 'observation-id', id: 'provider-balance-' + csvFileDigest(canonical([snapshot.account.identificationHash, raw, snapshot.fetchedAt, ...(scheduledSlot ? [scheduledSlot] : [])])) },
      facts: { amountCents, currency: raw.balance_amount?.currency,
        balanceType: type, boundary, asOfDate, observedAt: timestamp || null },
      provenance: { payload: copy(raw), fetchedAt: snapshot.fetchedAt, providerType: raw.balance_type, accountHash: snapshot.account.identificationHash,
        ...(fromFetch ? { observationTimeBasis: 'retrieval' } : {}),
        ...(scheduledSlot ? { scheduledSlot, ...(snapshot.runId ? {snapshotRunId:snapshot.runId} : {}) } : {}) } };
    const normalized = normalizeBankInput(input, scope);
    return normalized.ok ? { id: input.identity.id, ...normalized.record } :
      { id: 'unusable-balance-' + index, unusable: true, raw: copy(raw), errors: normalized.errors };
  });
}

/** Stages original provider records for the existing editor; never approves or posts. */
export function stageProviderSnapshot(snapshot, state, previous, imports, classify, restartFrom = null) {
  return stageProviderSnapshots([snapshot], state, previous, imports, classify, restartFrom);
}

export function stageProviderSnapshots(snapshots, state, previous, imports, classify, restartFrom = null) {
  const [snapshot] = snapshots;
  const scope = { householdId: snapshot.householdId, accountProfiles: state.accountProfiles || [] };
  const profiles = scope.accountProfiles.filter(row => row.id === snapshot.accountProfileId);
  if (profiles.length !== 1 || profiles[0].status === 'archived' || !snapshot.account?.identificationHash ||
      snapshots.some(row => row.version !== 1 || row.householdId !== scope.householdId || row.accountProfileId !== snapshot.accountProfileId ||
        row.account?.identificationHash !== snapshot.account.identificationHash ||
        iban(profiles[0].identifier || profiles[0].iban) !== iban(row.account.iban) ||
        !Array.isArray(row.transactions) || !validCalendarDate(row.fromDate) || !validCalendarDate(row.toDate) ||
        !Number.isFinite(Date.parse(row.fetchedAt)))) fail('invalid-provider-snapshot');
  const profile = profiles[0], identity = providerImportIdentity(providerBatchId(profile.id, snapshot.account.identificationHash), previous, restartFrom), id = identity.id;
  if (previous && (previous.id !== id || previous.channel !== 'bank-api' || ['deleted', 'withdrawn'].includes(previous.lifecycle))) fail('provider-batch-conflict');
  const batch = previous ? copy(previous) : {
    ...identity, channel: 'bank-api', provider: 'enablebanking', fileName: 'ING-bankkoppeling', format: 'bank-api', bank: 'ING',
    householdId: scope.householdId, accountProfileId: profile.id, accountOwner: profile.accountOwner,
    lifecycle: 'active', version: 0, status: 'concept', rows: [], createdAt: snapshot.fetchedAt
  };
  const rows = new Map(batch.rows.map(row => [row.id, row]));
  const priorIds = new Set(rows.keys());
  const otherImports = imports.filter(item => item.id !== id && !['deleted', 'withdrawn'].includes(item.lifecycle));
  const coverageRecords = [];
  batch.balanceObservations = [];
  delete batch.historicalPlanBases;
  for (const snapshot of snapshots) {
    const seen = new Map();
    for (const raw of snapshot.transactions) {
      const normalized = normalizeProviderTransaction(raw, snapshot, scope);
      if (!normalized.ok) fail('invalid-provider-transaction');
      const input = normalized.record;
      // Provider BOOK results must contain actual booking dates, never invent one from fetch time.
      if (normalized.disposition !== 'ready') continue;
      if (!input.facts.bookingDate) fail('missing-provider-booking-date');
      const key = input.identity?.id || canonical(raw);
      const occurrence = (seen.get(key) || 0) + 1; seen.set(key, occurrence);
      const rowId = 'api-row-' + csvFileDigest(key + (input.identity ? '' : ':' + occurrence));
      const old = rows.get(rowId);
      if (old) {
        if (canonical(old.providerInput.facts) !== canonical(input.facts)) fail('provider-identity-conflict');
        continue; // Preserve editor choices, explicit approvals, and duplicate decisions.
      }
      const f = input.facts;
      const original = { valid: true, provider: 'enablebanking', bankDate: f.bookingDate, bookingDate: f.bookingDate, valueDate: f.valueDate,
        amount: f.amountCents / 100, currency: f.currency, bankStatus: f.bankStatus, description: f.description, rawDescription: f.description,
        accountIdentifier: snapshot.account.iban, counterpartyAccount: f.counterpartyAccount, reference: f.reference,
        importBatchId: id, importTransactionId: rowId };
      const proposal = classify(original, profile, state.recognitionRules || [], scope.accountProfiles, state.recurringFixedExpenses || [], state.transactions || [], state);
      const row = { ...proposal, id: rowId, source: 'bank-api', accountProfileId: profile.id, accountOwner: profile.accountOwner,
        bankOriginal: original, providerInput: input, sourceIdentityProof: input.identity, processingStatus: 'nakijken',
        certainty: 'nakijken', approvalSource: '', approvedAt: '', duplicate: false };
      if (!input.identity) row.importError = { code: 'unproven-provider-identity', message: 'Bankidentiteit ontbreekt; niet verwerken.' };
      for (const existing of otherImports) {
        for (const other of existing.rows || []) {
          if (other.importError || other.duplicate || (other.accountProfileId || existing.accountProfileId) !== profile.id) continue;
          const result = other.providerInput ? { ok: true, record: other.providerInput } : normalizeCsvBankInput(other, existing, scope);
          const sameBasicFacts = other.bankOriginal?.bankDate === original.bankDate && other.bankOriginal?.amount === original.amount;
          const comparison = result.ok ? compareBankInputs(input, result.record, scope) : null;
          if (comparison?.status === 'identity-conflict') fail('provider-identity-conflict');
          if (comparison?.status === 'same-source') {
            row.duplicate = true; row.duplicateSource = { batchId: existing.id, rowId: other.id }; break;
          }
          // An exact date/amount only raises a question; it never establishes identity.
          if (sameBasicFacts && comparison?.reason !== 'different-bank-ids') row.possibleDuplicate = { batchId: existing.id, rowId: other.id };
        }
        if (row.duplicate) break;
      }
      rows.set(row.id, row);
    }
    batch.balanceObservations.push(...normalizeProviderBalances(snapshot, scope));
    const basis=snapshot.historicalPlanBasis;
    if(basis?.scope===scope.householdId&&basis.accountProfileId===profile.id&&basis.runId===snapshot.runId&&
       basis.scheduledSlot===snapshot.scheduledSlot&&basis.accountHash===snapshot.account.identificationHash&&
       basis.fetchedAt===snapshot.fetchedAt)(batch.historicalPlanBases??=[]).push(copy(basis));
    const coverage = normalizeBankInput({
      version: 1, recordType: 'coverage', channel: 'bank-api', authority, householdId: scope.householdId, accountProfileId: profile.id,
      identity: { kind: 'observation-id', id: providerCoverageId(snapshot.runId) },
      facts: { fromDate: snapshot.fromDate, toDate: snapshot.toDate, completeness: 'partial', basis: 'provider-assertion' },
      provenance: { payload: { allPagesFetched: snapshot.complete === true, issue: snapshot.issue || null }, fetchedAt: snapshot.fetchedAt }
    }, scope);
    if (!coverage.ok) fail('invalid-provider-coverage');
    // Exhausting pagination alone is not proof of the bank's full historical coverage.
    coverageRecords.push({ id: coverage.record.identity.id, ...coverage.record });
  }
  const added = [...rows.values()].filter(row => !priorIds.has(row.id))
    .sort((a,b) => a.bankOriginal.bankDate.localeCompare(b.bankOriginal.bankDate));
  batch.rows.push(...added);
  const dates = batch.rows.map(row => row.bankOriginal.bankDate).sort();
  batch.periodFrom = dates[0] || snapshots.map(row => row.fromDate).sort()[0];
  batch.periodTo = dates.at(-1) || snapshots.map(row => row.toDate).sort().at(-1);
  batch.updatedAt = snapshots.at(-1).fetchedAt;
  const latest = snapshots.findLast(row => !row.balanceOnly);
  if (latest || !previous) batch.status = 'concept';
  if (latest || !previous?.providerSync) {
    const sync = latest || snapshots.at(-1);
    batch.providerSync = {fetchedAt:sync.fetchedAt, complete:sync.complete === true, issue:sync.issue || null,
      ...(sync.balanceOnly ? {balanceOnly:true} : {})};
  }
  batch.providerCoverage = coverageRecords.at(-1);
  if (coverageRecords.length > 1) batch.providerCoverageBatch = coverageRecords;
  else delete batch.providerCoverageBatch;
  return batch;
}

export function applyProviderObservations(state, batch) {
  if (batch.channel !== 'bank-api') return;
  const observations = new Map((state.bankBalanceObservations || []).map(row => [row.id, row]));
  // A repeated retrieval and a replay of the same retrieval carry different evidence.
  const key = row => canonical([row.accountProfileId, row.facts, row.provenance?.accountHash,
    row.provenance?.providerType,
    row.provenance?.scheduledSlot?.slice(8,10) === '01' ? row.provenance.scheduledSlot : null,
    row.provenance?.fetchedAt,
    row.provenance?.payload?.last_committed_transaction]);
  const facts = new Set([...observations.values()].map(key));
  for (const row of batch.balanceObservations || []) {
    if (row.unusable) continue;
    const signature = key(row);
    if (facts.has(signature)) continue;
    observations.set(row.id, copy(row));
    facts.add(signature);
  }
  state.bankBalanceObservations = [...observations.values()];
  if (batch.providerCoverage) {
    const coverage = new Map((state.bankCoverage || []).map(row => [row.id,row]));
    for (const row of batch.providerCoverageBatch || [batch.providerCoverage]) coverage.set(row.id,copy(row));
    state.bankCoverage = [...coverage.values()];
  }
  const previous = state.bankSyncStatus?.[batch.accountProfileId];
  if (batch.providerSync && !batch.providerSync.balanceOnly && (!previous?.fetchedAt || Date.parse(batch.providerSync.fetchedAt) >= Date.parse(previous.fetchedAt)))
    state.bankSyncStatus = { ...(state.bankSyncStatus || {}), [batch.accountProfileId]: copy(batch.providerSync) };
}

function requireMatch(ok, message = 'De back-up past niet bij deze persoonlijke administratie.') {
  if (!ok) throw new Error(message);
}

function recoverSourceRows(state,sources,oldId,identity,profile,householdId,classify){
  const existing = new Set(state.transactions.filter(tx=>identity.id!==oldId||tx.importBatchId!==oldId).map(tx => tx.sourceIdentityProof?.id).filter(Boolean));
  const links = new Map();
  const scope = { householdId, accountProfiles: state.accountProfiles };
  const rows = sources.map(source => {
    const original = source.bankOriginal, key = source.sourceIdentityProof;
    requireMatch(key?.kind === 'bank-id' && key.authority === authority && original?.valid &&
      original.bankStatus === 'booked' && original.bookingDate === original.bankDate &&
      iban(original.accountIdentifier) === iban(profile.identifier));
    const [accountHash, reference] = JSON.parse(key.id);
    const rowId = 'api-row-' + csvFileDigest(key.id);
    requireMatch(reference && providerBatchId(profile.id, accountHash) === oldId &&
      rowId === source.importTransactionId && source.importReferences?.length === 1 &&
      source.importReferences[0].batchId === oldId && source.importReferences[0].rowId === rowId);
    requireMatch(!existing.has(key.id) && !links.has(source.bankSourceId),
      'Een banktransactie is al aanwezig. Dubbel herstel geblokkeerd.');
    existing.add(key.id);
    const bankSourceId = 'bank-' + identity.id + ':' + rowId;
    links.set(source.bankSourceId, {bankSourceId, rowId});
    source.id = 'source-' + bankSourceId;
    source.importReferences[0].batchId = identity.id;
    const input = normalizeBankInput({
      version:1, recordType:'bank-transaction', householdId, accountProfileId:profile.id,
      channel:'bank-api', authority, identity:key,
      facts:{amountCents:Math.round(original.amount * 100), currency:original.currency,
        transactionDate:original.bookingDate, bookingDate:original.bookingDate, valueDate:original.valueDate,
        bankStatus:original.bankStatus, description:original.description,
        counterpartyAccount:original.counterpartyAccount, reference:original.reference},
      provenance:{payload:{bankOriginal:copy(original)}, accountHash}
    }, scope);
    requireMatch(input.ok && input.disposition === 'ready');
    const proposal = classify(original, profile, state.recognitionRules, state.accountProfiles,
      state.recurringFixedExpenses, state.transactions, state);
    return {...proposal, id:rowId, source:'bank-api', bankSourceId, bankOriginal:original,
      accountProfileId:profile.id, accountOwner:profile.accountOwner, providerInput:input.record,
      sourceIdentityProof:key, duplicate:false, processing:source.approvedProcessing || proposal.processing,
      processingStatus:source.processingStatus, certainty:source.certainty || source.processingStatus,
      approvalSource:source.approvalSource || '', approvedAt:source.approvedAt || '',
      approvalHistory:source.approvalHistory || []};
  });
  return {rows,links};
}

// A restored financial snapshot may be one revision ahead of both active detail copies.
// Keep every existing bank original and draft. Never replay financial postings.
export function reconcileActiveBankRows(book,summary,local,scope,classify){
  const profile=book.accountProfiles.find(item=>item.id===summary.accountProfileId);
  requireMatch(profile?.status==='active'&&profile.identifier&&profile.accountOwner===summary.accountOwner&&
    profile.accountOwner===(book.meta.personalRole||'dion')&&!summary.duplicateCount&&
    !(book.importDeletionProofs||[]).some(item=>item.id===summary.id));
  const sources=book.transactions.filter(tx=>tx.recordRole==='bank-source'&&tx.importBatchId===summary.id);
  requireMatch(sources.every(source=>source.accountProfileId===profile.id&&source.accountOwner===profile.accountOwner&&
    source.bankOriginal?.importBatchId===summary.id&&source.bankSourceId==='bank-'+summary.id+':'+source.importTransactionId),
    'Een bankregel hoort niet bij deze rekening of import.');
  const {rows}=recoverSourceRows(book,copy(sources),summary.id,summary,profile,scope,classify);
  const pending=new Map(rows.map(row=>[row.id,row]));
  const merged=local.rows.map(previous=>{
    const row=pending.get(previous.id);
    requireMatch(row&&row.bankSourceId===previous.bankSourceId);
    pending.delete(previous.id);
    const approved=['goedgekeurd','niet-meetellen'].includes(row.processingStatus);
    const result=copy(previous);
    if(approved){
      requireMatch(row.approvalSource==='manual'&&row.approvedAt);
      result.processing=row.processing;
    }
    if(approved||previous.processingStatus!==row.processingStatus){
      result.processingStatus=row.processingStatus;
      result.approvalSource=row.approvalSource;
      result.approvedAt=row.approvedAt;
      result.certainty=row.certainty;
      if(row.approvalHistory.length)result.approvalHistory=row.approvalHistory;
    }
    return result;
  });
  for(const row of pending.values()){
    requireMatch(!row.approvalSource&&!row.approvedAt&&row.processingStatus==='nakijken',
      'Een ontbrekende bankregel is al verwerkt. Controleer de import afzonderlijk.');
    merged.push(row);
  }
  return merged;
}

// A deleted import stays deleted. Only its direct successor may receive the verified
// source rows. Preserve financial row IDs so existing ledger and pair links still work.
export function planPersonalBankRecovery(state, backup, householdId, classify) {
  requireMatch(householdId && state.meta?.book === 'personal' && state.meta.bookOwner &&
    backup.meta?.book === 'personal' && backup.meta.bookOwner === state.meta.bookOwner &&
    !state.__finizePartialHistory && !backup.__finizePartialHistory);
  const matches = backup.importSummaries.filter(item => item.channel === 'bank-api' && item.lifecycle === 'active' &&
    state.importDeletionProofs?.some(proof => proof.id === item.id && proof.version === item.version + 1));
  requireMatch(matches.length === 1, 'Geen eenduidige bankimport van direct vóór de verwijdering gevonden.');
  const summary = matches[0], oldId = summary.id;
  const proof = state.importDeletionProofs.find(item => item.id === oldId);
  const identity = providerImportIdentity(oldId, null, proof);
  const profile = state.accountProfiles.find(item => item.id === summary.accountProfileId);
  requireMatch(profile?.status === 'active' && profile.accountOwner === summary.accountOwner &&
    profile.accountOwner === (state.meta.personalRole || 'dion') && profile.identifier &&
    !state.importSummaries.some(item => item.id === oldId || item.id === identity.id ||
      (item.channel === 'bank-api' && item.accountProfileId === profile.id)) &&
    !state.importDeletionProofs.some(item => item.id === identity.id),
    'De rekening is gewijzigd of er bestaat al een opvolgende import. Herstel gestopt.');
  const transactions = copy(backup.transactions.filter(tx => tx.importBatchId === oldId));
  const sources = transactions.filter(tx => tx.recordRole === 'bank-source');
  requireMatch(sources.length && sources.length === summary.newCount && !summary.duplicateCount,
    'De back-up bevat niet alle afzonderlijke bankbronnen.');
  const ids = new Set(transactions.map(tx => tx.id));
  const {rows,links}=recoverSourceRows(state,sources,oldId,identity,profile,householdId,classify);
  for (const tx of transactions) {
    const link = links.get(tx.bankSourceId);
    requireMatch(link && tx.accountProfileId === profile.id && tx.accountOwner === profile.accountOwner &&
      tx.importTransactionId === link.rowId && tx.bankOriginal?.importBatchId === oldId);
    tx.bankSourceId = link.bankSourceId;
    tx.importBatchId = identity.id;
    tx.bankOriginal.importBatchId = identity.id;
  }
  const savingsGoalLedger = copy(backup.savingsGoalLedger.filter(item => item.importBatchId === oldId || ids.has(item.transactionId)));
  for (const entry of savingsGoalLedger) {
    requireMatch(ids.has(entry.transactionId) && entry.source === 'bank-import' &&
      (entry.active === false || Object.values(state.spaardoelen).some(goals => goals.some(goal => goal.id === entry.goalId))),
      'Een gekoppeld spaardoel of een spaarboeking is gewijzigd.');
    entry.importBatchId = identity.id;
  }
  const internalTransferPairs = copy(backup.internalTransferPairs.filter(pair => pair.transactionIds.some(id => ids.has(id))));
  requireMatch(internalTransferPairs.every(pair => pair.transactionIds.every(id => ids.has(id))));
  for (const key of ['advanceLedger','advanceRepayments','manualTransactionReplacements','savingsCoverageAllocations']) {
    requireMatch(!backup[key]?.some(entry => entry.importBatchId === oldId || Object.values(entry).some(id => ids.has(id))),
      'Deze import heeft aanvullende koppelingen die afzonderlijke controle vereisen.');
  }
  const additions = {transactions, savingsGoalLedger, internalTransferPairs};
  for (const [key, items] of Object.entries(additions)) {
    const used = new Set(state[key].map(item => item.id));
    for (const item of items) {
      requireMatch(item.id && !used.has(item.id), 'Een koppeling bestaat al. Herstel gestopt.');
      used.add(item.id);
    }
  }
  const dates = rows.map(row => row.bankOriginal.bankDate).sort();
  const batch = {...identity, channel:'bank-api', provider:'enablebanking', format:'bank-api',
    bank:summary.bank, fileName:summary.fileName, householdId, accountProfileId:profile.id,
    accountOwner:profile.accountOwner, lifecycle:'active', version:0, status:'concept',
    createdAt:summary.importDate, periodFrom:dates[0], periodTo:dates.at(-1), rows};
  return {batch, additions};
}
