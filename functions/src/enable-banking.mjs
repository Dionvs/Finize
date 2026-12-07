import { createHash, randomBytes, randomUUID, sign } from 'node:crypto';
import { isUsableProviderBalance, normalizeProviderBalances, providerBalanceTime, providerBankDay } from '../shared/shared-month.mjs';
import { bankAuthorizationUrl } from '../shared/bank-authorization-url.mjs';
import { DAY, validSlot } from './bank-auto-sync.mjs';
import { parseBankRegistry, createAccountMetadataStore, assertRegistryAdopted } from './bank-registry.mjs';

export const failure = (code, status = 400) => Object.assign(new Error(code), { code, status });
const hash = value => createHash('sha256').update(value).digest('hex');
const iban = value => String(value || '').replace(/\s/g, '').toUpperCase();
const date = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value;
export function providerJwt(applicationId, pem, now = Date.now()) {
  if (!applicationId || !pem) throw failure('backend-not-configured', 503);
  const iat = Math.floor(now / 1000);
  const header = Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'RS256', kid: applicationId })).toString('base64url');
  const body = Buffer.from(JSON.stringify({ iss: 'enablebanking.com', aud: 'api.enablebanking.com', iat, exp: iat + 300 })).toString('base64url');
  return header + '.' + body + '.' + sign('RSA-SHA256', Buffer.from(header + '.' + body), pem).toString('base64url');
}

// Read-only startup validation; never opens a session or retrieves account data.
export async function checkProviderConfiguration({ config, provider }) {
  if (!config.applicationId || !config.redirectUrl || !config.aspspName) throw failure('backend-not-configured', 503);
  const application = await provider('GET', '/application');
  if (application.kid !== config.applicationId || application.environment !== 'PRODUCTION' || application.active !== true ||
      !application.redirect_urls?.includes(config.redirectUrl) || !application.countries?.includes('NL') ||
      application.services?.length !== 1 || application.services[0] !== 'AIS') throw failure('provider-application-mismatch', 503);
  const banks = await provider('GET', '/aspsps?country=NL');
  const bank = banks.aspsps?.find(row => row.name === config.aspspName && row.country === 'NL' && row.psu_types?.includes('personal'));
  if (!bank || !Number.isFinite(bank.maximum_consent_validity) || bank.maximum_consent_validity <= 0) throw failure('unsupported-ing-connector', 503);
  return { applicationVerified: true, production: true, accountInformationOnly: true, redirectVerified: true,
    connector: bank.name, country: 'NL', personal: true, maximumConsentSeconds: bank.maximum_consent_validity };
}

// Store operations must be atomic. Only this service may read its private collection.
export function createSingleBankService({ config, store, verifyToken, readAssignment, readProfile, provider, closingPlanBasis, verifyIdentity = async () => false, now = () => Date.now() }) {
  function settings() {
    if (!config.enabled || !config.applicationId || !config.uid || !config.householdId || !config.accountProfileId ||
        !/^NL\d{2}INGB\d{10}$/.test(iban(config.iban)) || !config.redirectUrl?.startsWith('https://') ||
        !config.email || !config.aspspName) throw failure('backend-not-configured', 503);
  }
  async function authorize(token, profileId) {
    settings();
    const user = await verifyToken(token);
    if (!user || user.uid !== config.uid || user.email_verified !== true || user.email?.toLowerCase() !== config.email.toLowerCase()) throw failure('forbidden-user', 403);
    const profile = await authorizeConfigured(profileId);
    return {...user,profile};
  }
  async function authorizeConfigured(profileId) {
    settings();
    if (!await verifyIdentity(config.uid, config.email)) throw failure('forbidden-user', 403);
    const assignment = await readAssignment(config.email);
    if (assignment?.householdId !== config.householdId) throw failure('forbidden-household', 403);
    if (config.actorRole && assignment?.role !== config.actorRole) throw failure('forbidden-user', 403);
    if (profileId !== config.accountProfileId) throw failure('forbidden-account', 403);
    const profile = await readProfile(config.householdId, config.accountProfileId,{bookUid:assignment.bookUid,owner:config.accountOwner});
    if (!profile || profile.status === 'archived' || config.accountOwner && profile.accountOwner !== config.accountOwner ||
        iban(profile.identifier || profile.iban) !== iban(config.iban)) throw failure('account-profile-mismatch', 403);
    return profile;
  }
  const accountMatches = account => typeof account.identification_hash === 'string' && account.identification_hash.length > 0 &&
    (!config.accountHash || (account.identification_hashes || [account.identification_hash]).includes(config.accountHash)) &&
    iban(account.account_id?.iban) === iban(config.iban) && !!account.uid;
  const scope = value => value?.uid === config.uid && value.householdId === config.householdId && value.accountProfileId === config.accountProfileId;
  function bindingIdentity(binding, legacy) {
    if (legacy && (!scope(legacy) || !legacy.accountHash)) throw failure('account-identity-changed', 403);
    if (binding && (!scope(binding) || !binding.accountHash || binding.ibanHash !== hash(iban(config.iban)))) throw failure('account-identity-changed', 403);
    if (!binding && legacy?.retentionVersion === 1) throw failure('account-binding-missing', 403);
    const accountHash = binding?.accountHash || legacy?.accountHash || config.accountHash;
    if ((accountHash && config.accountHash && accountHash !== config.accountHash) || (binding && legacy && binding.accountHash !== legacy.accountHash)) throw failure('account-identity-changed', 403);
    return accountHash || null;
  }
  const bindingRecord = accountHash => ({ version: 1, uid: config.uid, householdId: config.householdId,
    accountProfileId: config.accountProfileId, ibanHash: hash(iban(config.iban)), accountHash, establishedAt: now() });
  function generation(control) {
    if (!control) return 0;
    if (!scope(control) || !Number.isSafeInteger(control.generation) || control.generation < 0) throw failure('account-identity-changed', 403);
    return control.generation;
  }
  const retiredKey = sessionId => 'retired-' + hash(sessionId);
  const retirement = session => ({ sessionId: session.sessionId, validUntil: session.validUntil || null, revokePending: true });
  async function revokeRetired(key, session) {
    try {
      await store.assertSession?.(session);
      if (!Number.isFinite(Date.parse(session.validUntil)) || Date.parse(session.validUntil) > now()) {
        try { await provider('DELETE', '/sessions/' + encodeURIComponent(session.sessionId)); }
        catch (error) { if (error.code !== 'reauthorization-required') throw error; }
      }
      await store.update(key, old => old?.sessionId === session.sessionId ? null : old);
      return true;
    } catch { return false; }
  }
  async function retireRejected(session) {
    if (!session.sessionId) return;
    // A failed reauthorization must not revoke the already working consent,
    // even if a provider unexpectedly returns that very same session ID.
    const active = await store.get('connection');
    if (active?.sessionId === session.sessionId && !active.disabled) return;
    const key = retiredKey(session.sessionId);
    // Persist before the remote request; a crash must not lose the revoke retry.
    await store.set(key, retirement(session));
    await revokeRetired(key, session);
  }
  async function storedConnection() {
    return store.transaction(async tx => {
      const existing = await tx.get('connection'), binding = await tx.get('account-binding'), control = await tx.get('connection-control');
      if (existing && (!scope(existing) || !existing.accountHash)) throw failure('account-identity-changed', 403);
      if (!existing || existing.disabled || !scope(existing) || !existing.accountHash ||
          !Number.isFinite(Date.parse(existing.validUntil)) || Date.parse(existing.validUntil) <= now() ||
          (existing.revocationVersion || 0) !== generation(control)) throw failure('reauthorization-required', 409);
      bindingIdentity(binding, existing);
      if (!binding) tx.set('account-binding', bindingRecord(existing.accountHash));
      if (existing.retentionVersion !== 1) tx.set('connection', { ...existing, retentionVersion: 1 });
      return existing;
    });
  }
  async function current() {
    const session = await storedConnection();
    await store.assertSession?.(session);
    const status = await provider('GET', '/sessions/' + encodeURIComponent(session.sessionId));
    if (status.status !== 'AUTHORIZED' || !Number.isFinite(Date.parse(status.access?.valid_until)) || Date.parse(status.access.valid_until) <= now() ||
        !status.accounts?.includes(session.accountUid)) throw failure('reauthorization-required', 409);
    const account = status.accounts_data?.find(row => row.uid === session.accountUid);
    if (!account || !(account.identification_hashes || [account.identification_hash]).includes(session.accountHash)) throw failure('account-identity-changed', 403);
    return { ...session, validUntil: new Date(Math.min(Date.parse(session.validUntil), Date.parse(status.access.valid_until))).toISOString() };
  }
  async function syncAccount({ accountProfileId, fromDate, toDate }, recheck, psuHeaders, slot, instant) {
    const timestamp = new Date(now()).toISOString();
    const latestDate = slot ? providerBankDay(timestamp) : timestamp.slice(0, 10);
    if (!date(fromDate) || !date(toDate) || fromDate > toDate || toDate > latestDate ||
        Date.parse(toDate) - Date.parse(fromDate) > 90 * 86400000) throw failure('invalid-period');
    const lockId = randomUUID();
    const started = await store.transaction(async tx => {
      const lock = await tx.get('sync-lock'), status = await tx.get('sync-status');
      if (slot && status?.lastAutomaticAttempt?.slot >= slot) return false;
      if (status?.retryAt > now()) {
        if (slot) return false;
        throw failure('ASPSP_RATE_LIMIT_EXCEEDED', 429);
      }
      if (lock?.until > now()) throw failure('synchronization-busy', 409);
      tx.set('sync-lock', { id: lockId, until: now() + 180000, expiresAt: now() + 180000 });
      if (slot) tx.set('sync-status', { ...status, lastAutomaticAttempt: { slot, at: new Date(now()).toISOString(), issue: 'in-progress' } });
      return true;
    });
    if (!started) return {state:'skipped'};
    try {
      const planBasisRead=slot?.slice(8,10)==='01'&&closingPlanBasis
        ?Promise.resolve().then(()=>closingPlanBasis(config,slot,instant)).catch(()=>null):null;
      const session = await current();
      const prefix = '/accounts/' + encodeURIComponent(session.accountUid);
      const required = session.requiredPsuHeaders || [];
      const headers = required.length && required.every(key => typeof psuHeaders[key] === 'string' && psuHeaders[key])
        ? Object.fromEntries(required.map(key => [key, psuHeaders[key]])) : {};
      // ASPSPs require either their complete online-header set, or no PSU headers.
      const transactions = [], seen = new Set();
      let continuation = null, complete = true, issue = null;
      try {
        do {
          const query = new URLSearchParams({ date_from: fromDate, date_to: toDate, transaction_status: 'BOOK', strategy: 'default' });
          if (continuation) query.set('continuation_key', continuation);
          const page = await provider('GET', prefix + '/transactions?' + query, undefined, headers);
          if (!Array.isArray(page.transactions)) throw failure('invalid-provider-page', 502);
          transactions.push(...page.transactions);
          continuation = page.continuation_key || null;
          if (continuation && (seen.has(continuation) || seen.size >= (slot ? 2 : 99))) throw failure('pagination-incomplete', 502);
          if (continuation) seen.add(continuation);
        } while (continuation);
      } catch (error) {
        if (['EXPIRED_SESSION', 'EXPIREDSESSION', 'INVALID_SESSION', 'INVALIDSESSION'].includes(error.code)) throw failure('reauthorization-required', 409);
        if (error.status === 429) throw error;
        complete = false; issue = 'transactions-incomplete';
      }
      let balances;
      try { balances = await provider('GET', prefix + '/balances', undefined, headers); }
      catch (error) {
        if (!slot || error.status === 429 || error.code === 'reauthorization-required') throw error;
        balances = {balances:[]};
        complete = false;
        issue ||= 'balance-incomplete';
      }
      const fetchedAt = new Date(now()).toISOString();
      // Recheck membership and connection before exposing financial information.
      const profile = await recheck();
      const active = await store.get('connection');
      if (active?.disabled || active?.sessionId !== session.sessionId) throw failure('connection-changed', 409);
      const planBasis=await planBasisRead;
      const snapshot = { version: 1, runId: lockId, householdId: config.householdId, accountProfileId,
        account: { iban: iban(config.iban), identificationHash: session.accountHash }, fetchedAt,
        fromDate, toDate, complete, issue, ...(slot ? {scheduledSlot:slot} : {}),
        ...(planBasis?{historicalPlanBasis:{...planBasis,accountHash:session.accountHash,fetchedAt,runId:lockId}}:{}),
        balances: Array.isArray(balances.balances) ? balances.balances : [], transactions };
      // Reuse the frontend bank contract to recognize usable observations.
      const scope = {householdId:config.householdId, accountProfiles:[profile || {id:accountProfileId}]};
      const rawBal = normalizeProviderBalances(snapshot,scope).filter(isUsableProviderBalance);
      const observationTime = Math.max(...rawBal.map(providerBalanceTime));
      if (slot && !rawBal.length) {
        snapshot.complete = false;
        snapshot.issue ||= 'balance-incomplete';
      }
      const monthSlot = slot?.slice(8,10) === '01' ? slot : null;
      const proofKey = rawBal.length ? 'bank-balance-' + rawBal.map(row=>row.facts.asOfDate).sort().at(-1) + '-' +
        hash(JSON.stringify(rawBal.map(row => JSON.stringify([row.facts, row.provenance.providerType, row.provenance.accountHash,
          row.facts.boundary === 'end-of-bank-day' && providerBankDay(fetchedAt) > row.facts.asOfDate,
          row.provenance.payload.last_committed_transaction || null, monthSlot])).sort())) : null;
      const balanceSnapshot = {...snapshot, transactions:[], complete:false, issue:null,
        balances:rawBal.map(({provenance:{payload:raw}}) => ({
          balance_type:raw.balance_type, balance_amount:raw.balance_amount,
          reference_date:raw.reference_date, last_change_date_time:raw.last_change_date_time,
          last_committed_transaction:raw.last_committed_transaction
        }))};
      await store.transaction(async tx => {
        const status = await tx.get('sync-status'), connection = await tx.get('connection');
        const priorProof = proofKey && await tx.get(proofKey);
        const latestKey = status?.latestBalanceKey;
        const latest = latestKey && (latestKey === proofKey ? priorProof : await tx.get(latestKey));
        const latestRows = latest?.payload ? normalizeProviderBalances(JSON.parse(latest.payload),scope) : [];
        const latestTime = Math.max(...latestRows.filter(isUsableProviderBalance).map(providerBalanceTime));
        if (connection?.disabled || connection?.sessionId !== session.sessionId || connection?.revocationVersion !== active.revocationVersion)
          throw failure('connection-changed', 409);
        if (slot) {
          const payload = JSON.stringify(snapshot);
          if (Buffer.byteLength(payload) > 600 * 1024) throw failure('automatic-snapshot-too-large', 503);
          tx.set('auto-snapshot-' + slot, { pending: true, payload, proofKey, expiresAt: now() + 45 * DAY });
        }
        if (proofKey && (!priorProof || !monthSlot)) {
          tx.set(proofKey, {pending:true, payload:JSON.stringify(balanceSnapshot)});
        }
        const result = { ...status, lastAttemptAt: fetchedAt, complete: snapshot.complete, issue: snapshot.issue,
          lastSuccessfulSync: snapshot.complete ? { fetchedAt } : status?.lastSuccessfulSync || null,
          ...(proofKey && observationTime >= latestTime ? {latestBalanceKey:proofKey} : {}) };
        if (slot) result.lastAutomaticAttempt = { slot, at: fetchedAt, issue: snapshot.issue };
        tx.set('sync-status', result);
      });
      return slot ? {state:snapshot.complete ? 'complete' : 'partial'} : snapshot;
    } catch (error) {
      if (slot || error.status === 429) {
        const issue = error.status === 429 ? 'rate-limited' :
          error.code === 'reauthorization-required' ? error.code : 'automatic-sync-failed';
        await store.update('sync-status', old => ({ ...old, lastAttemptAt: new Date(now()).toISOString(),
          ...(slot ? { lastAutomaticAttempt: { slot, at: new Date(now()).toISOString(), issue } } : {}),
          ...(error.status === 429 ? { retryAt: Math.max(old?.retryAt || 0, error.retryAt || now() + 6 * 3600000) } : {}) }));
      }
      throw error;
    } finally {
      await store.update('sync-lock', old => old?.id === lockId ? { ...old, until: 0 } : old);
    }
  }
  const publicStatus = session => ({
    connected: !!session, accountProfileId: config.accountProfileId,
    validUntil: session?.validUntil || null, backendReady: true
  });
  return {
    authorizeAccess: authorize,
    async start(token, profileId) {
      if (profileId !== config.accountProfileId) throw failure('forbidden-account', 403);
      const user = await authorize(token, profileId);
      const banks = await provider('GET', '/aspsps?country=NL');
      const bank = banks.aspsps?.find(row => row.name === config.aspspName && row.country === 'NL' && row.psu_types?.includes('personal'));
      if (!bank || !Number.isFinite(bank.maximum_consent_validity) || bank.maximum_consent_validity <= 0) throw failure('unsupported-ing-connector', 409);
      const state = randomBytes(32).toString('base64url');
      const revocationVersion = generation(await store.get('connection-control'));
      await store.set('state-' + hash(state), { uid: user.uid, householdId: config.householdId, accountProfileId: profileId,
        purpose: config.authorizationPurpose || 'bank-connection', ibanHash: hash(iban(config.iban)),
        revocationVersion, requiredPsuHeaders: bank.required_psu_headers || [], expiresAt: now() + 600000, used: false });
      const result = await provider('POST', '/auth', {
        access: { valid_until: new Date(now() + Math.min(bank.maximum_consent_validity, 180 * 86400) * 1000).toISOString(), accounts: [{ iban: iban(config.iban) }], balances: true, transactions: true },
        aspsp: { name: bank.name, country: 'NL' }, psu_type: 'personal', language: 'nl',
        psu_id: hash(user.uid), state, redirect_url: config.redirectUrl
      });
      const url = bankAuthorizationUrl(result.url);
      if (!url) throw failure('invalid-authorization-url', 502);
      return { url };
    },
    async callback({ state, code, error }) {
      settings();
      if (typeof state !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(state)) throw failure('invalid-state', 403);
      // Claim before exchange; retries never reuse a code after an uncertain response.
      const pending = await store.update('state-' + hash(state), value => {
        if (!value || value.used || value.expiresAt <= now() || value.uid !== config.uid ||
            (value.purpose || 'bank-connection') !== (config.authorizationPurpose || 'bank-connection') ||
            value.ibanHash && value.ibanHash !== hash(iban(config.iban)) ||
            value.householdId !== config.householdId || value.accountProfileId !== config.accountProfileId) throw failure('invalid-state', 403);
        return { ...value, used: true };
      });
      if (error || typeof code !== 'string' || !code || code.length > 4096) throw failure('authorization-cancelled', 409);
      await authorizeAfterCallback(pending);
      if ((pending.revocationVersion || 0) !== generation(await store.get('connection-control'))) throw failure('authorization-changed', 403);
      const result = await provider('POST', '/sessions', { code });
      // A provider session may expose several accounts. Never adopt or revoke a
      // session already owned by another Finize connection, even on a rejected callback.
      const accounts = (result.accounts || []).filter(accountMatches);
      await store.claimSession?.({ sessionId: result.session_id, validUntil: result.access?.valid_until,
        accountHashes: accounts.length === 1 ? [accounts[0].identification_hash, ...(accounts[0].identification_hashes || [])] : [] });
      if (accounts.length !== 1 || !result.session_id || !Number.isFinite(Date.parse(result.access?.valid_until)) ||
          Date.parse(result.access.valid_until) <= now()) {
        await retireRejected({ sessionId: result.session_id, validUntil: result.access?.valid_until });
        throw failure('allowed-account-not-returned', 403);
      }
      try { await store.verifyProviderSession?.(result, accounts[0]); }
      catch (error) { await retireRejected({ sessionId: result.session_id, validUntil: result.access.valid_until }); throw error; }
      let previous;
      try {
        previous = await store.transaction(async tx => {
          const old = await tx.get('connection'), binding = await tx.get('account-binding'), control = await tx.get('connection-control');
          const retired = await tx.get(retiredKey(result.session_id));
          const owner = await tx.getSessionOwner?.(result.session_id, accounts[0].identification_hash);
          if (tx.getSessionOwner && !scope(owner)) throw failure('session-account-conflict', 403);
          if ((pending.revocationVersion || 0) !== generation(control)) throw failure('authorization-changed', 403);
          const accountHash = bindingIdentity(binding, old) || accounts[0].identification_hash;
          if (retired?.revokePending || !(accounts[0].identification_hashes || [accounts[0].identification_hash]).includes(accountHash)) throw failure('account-identity-changed', 403);
          if (!binding) tx.set('account-binding', bindingRecord(accountHash));
          if (old?.sessionId && old.sessionId !== result.session_id) tx.set(retiredKey(old.sessionId), retirement(old));
          tx.setSessionOwner?.({ sessionId: result.session_id, validUntil: result.access.valid_until });
          tx.set('connection', { uid: pending.uid, householdId: pending.householdId, accountProfileId: pending.accountProfileId,
            sessionId: result.session_id, accountUid: accounts[0].uid, accountHash, revocationVersion: pending.revocationVersion || 0,
            retentionVersion: 1, requiredPsuHeaders: pending.requiredPsuHeaders || [], validUntil: result.access.valid_until });
          return old;
        });
      } catch (error) {
        await retireRejected({ sessionId: result.session_id, validUntil: result.access.valid_until });
        throw error;
      }
      if (previous?.sessionId && previous.sessionId !== result.session_id) await revokeRetired(retiredKey(previous.sessionId), previous);
      return { connected: true };
    },
    async status(token, profileId) {
      await authorize(token, profileId);
      let result;
      try { result = publicStatus(await current()); }
      catch (error) { if (['reauthorization-required', 'EXPIRED_SESSION', 'EXPIREDSESSION'].includes(error.code)) result = { ...publicStatus(null), reauthorize: true }; else throw error; }
      const active = await store.get('connection');
      const status = await store.get('sync-status');
      result.lastSuccessfulSync = status?.lastSuccessfulSync || null;
      if (status?.lastAutomaticAttempt) result.lastAutomaticAttempt = status.lastAutomaticAttempt;
      result.revocationPending = !!(active?.disabled && active.sessionId) || (await store.listRetired(1)).length > 0;
      return result;
    },
    async sync(token, body, psuHeaders = {}) {
      await authorize(token, body.accountProfileId);
      return syncAccount(body, async () => (await authorize(token, body.accountProfileId)).profile, psuHeaders);
    },
    async syncAutomatically(slot, toDate, profileId, instant) {
      await authorizeConfigured(config.accountProfileId);
      const connection = await store.get('connection');
      if (!connection || connection.disabled) return {state:'skipped'};
      const status = await store.get('sync-status');
      const previous = Date.parse(status?.lastSuccessfulSync?.fetchedAt);
      const lookback = Number.isFinite(previous) ? Math.min(30, Math.max(7, Math.ceil((Date.parse(toDate) - previous) / DAY) + 1)) : 30;
      const fromDate = new Date(Date.parse(toDate) - lookback * DAY).toISOString().slice(0, 10);
      return syncAccount({accountProfileId:config.accountProfileId, fromDate, toDate},
        () => authorizeConfigured(config.accountProfileId), {}, slot, instant);
    },
    async readAutomatic(token, profileId, mode) {
      const {profile} = await authorize(token, profileId);
      const start = providerBankDay(new Date(now() - 45 * DAY).toISOString());
      let rows;
      if (mode === 'latest') {
        const status = await store.get('sync-status');
        const latestKey = status?.latestBalanceKey;
        const latest = latestKey && await store.get(latestKey);
        rows = latest ? [{key:latestKey,value:latest}] : [];
        if (!latest) {
          const slot = status?.lastAutomaticAttempt?.slot;
          const recent = validSlot(slot) && await store.get('auto-snapshot-' + slot);
          if (recent?.payload) rows.push({key:'auto-snapshot-' + slot,value:recent});
          const lastSync = Date.parse(status?.lastSuccessfulSync?.fetchedAt);
          const recentStart = providerBankDay(new Date((Number.isFinite(lastSync) ? lastSync : now()) - 7 * DAY).toISOString());
          const proofs = await store.listAutomatic?.(12,'bank-balance-',{start:recentStart,includeAcknowledged:true});
          rows.push(...(proofs || []));
        }
      } else {
        const pending = await store.listAutomatic?.(10,'auto-snapshot-',{start}) || [];
        rows = pending.filter(row => row.value.expiresAt > now()).slice(0,8);
        if (!rows.length) rows = await store.listAutomatic?.(8,'bank-balance-') || [];
      }
      if (!rows.length) return mode === 'latest' ? {balance:null} : {snapshots:[]};
      const session = await storedConnection();
      await store.assertSession?.(session);
      const active = await store.get('connection');
      if (active?.disabled || active?.sessionId !== session.sessionId) throw failure('connection-changed', 409);
      const snapshots = [];
      let bytes = 0;
      for (const row of rows) {
        bytes += Buffer.byteLength(row.value.payload);
        if (mode === 'batch' && snapshots.length && bytes > 2 * 1024 * 1024) break;
        const snapshot = JSON.parse(row.value.payload);
        if (snapshot.account.identificationHash !== session.accountHash || snapshot.accountProfileId !== profileId ||
            snapshot.householdId !== config.householdId) throw failure('connection-changed', 409);
        const balanceOnly = row.key.startsWith('bank-balance-');
        const slot = balanceOnly ? row.key : row.key.slice('auto-snapshot-'.length);
        if (!balanceOnly) snapshot.scheduledSlot = slot;
        snapshots.push({snapshot,slot,balanceOnly});
      }
      if (mode === 'batch') return {snapshots};
      // Legacy accounts may have a queued run but no pointer yet.
      const scope = {householdId:config.householdId,accountProfiles:[profile || {id:profileId}]};
      const newest = snapshots.map(({snapshot}) => ({snapshot,
        observed:Math.max(...normalizeProviderBalances(snapshot,scope).filter(isUsableProviderBalance).map(providerBalanceTime))}))
        .sort((a,b) => b.observed-a.observed || Date.parse(b.snapshot.fetchedAt)-Date.parse(a.snapshot.fetchedAt));
      const latest = newest.find(row => Number.isFinite(row.observed));
      return {balance:latest ? {...latest.snapshot,transactions:[]} : null};
    },
    async automaticSnapshot(token, profileId, acknowledgement) {
      await authorize(token, profileId);
      let row;
      if (acknowledgement === undefined) {
        row = (await store.listAutomatic?.(8))?.find(item => item.value.expiresAt > now()) ||
          (await store.listAutomatic?.(1,'bank-balance-'))?.[0];
        if (!row) return {snapshot:null};
      }
      const session = await storedConnection();
      await store.assertSession?.(session);
      if (acknowledgement !== undefined) {
        const {slot, runId} = acknowledgement || {};
        const proofOnly = /^bank-balance-\d{4}-\d{2}-\d{2}-[a-f0-9]{64}$/.test(slot || '');
        if ((!validSlot(slot) && !proofOnly) || typeof runId !== 'string' || !/^[a-f0-9-]{36}$/.test(runId))
          throw failure('invalid-automatic-slot');
        const key = proofOnly ? slot : 'auto-snapshot-' + slot;
        await store.transaction(async tx => {
          const value = await tx.get(key), active = await tx.get('connection');
          const proof = value?.proofKey && await tx.get(value.proofKey);
          if (active?.disabled || active?.sessionId !== session.sessionId) throw failure('connection-changed', 409);
          if (!value?.pending) return;
          const snapshot = JSON.parse(value.payload);
          if (snapshot.runId !== runId || snapshot.account.identificationHash !== session.accountHash)
            throw failure('connection-changed', 409);
          if (proofOnly) tx.set(key, {...value, pending:false});
          else {
            tx.set(key, {pending:false, expiresAt:value.expiresAt});
            if (proof?.pending && JSON.parse(proof.payload).runId === runId) tx.set(value.proofKey, {...proof, pending:false});
          }
        });
        return { acknowledged:true };
      }
      const snapshot = JSON.parse(row.value.payload);
      if (snapshot.account.identificationHash !== session.accountHash || snapshot.accountProfileId !== profileId ||
          snapshot.householdId !== config.householdId) throw failure('connection-changed', 409);
      const active = await store.get('connection');
      if (active?.disabled || active?.sessionId !== session.sessionId) throw failure('connection-changed', 409);
      const balanceOnly = row.key.startsWith('bank-balance-');
      return {snapshot, slot:balanceOnly ? row.key : row.key.slice('auto-snapshot-'.length), balanceOnly};
    },
    async disconnect(token, profileId) {
      await authorize(token, profileId);
      const old = await store.transaction(async tx => {
        const existing = await tx.get('connection'), binding = await tx.get('account-binding'), control = await tx.get('connection-control');
        const version = generation(control);
        if (version >= Number.MAX_SAFE_INTEGER) throw failure('storage-unavailable', 503);
        if (existing) {
          const accountHash = bindingIdentity(binding, existing);
          if (!binding) tx.set('account-binding', bindingRecord(accountHash));
        }
        tx.set('connection-control', { uid: config.uid, householdId: config.householdId, accountProfileId: config.accountProfileId, generation: version + 1 });
        tx.set('connection', existing ? { ...existing, retentionVersion: 1, disabled: true } : null);
        if (existing?.sessionId) tx.set(retiredKey(existing.sessionId), retirement(existing));
        return existing;
      });
      const pending = await store.listRetired(6);
      let failed = pending.length > 5;
      for (const { key, value } of pending.slice(0, 5)) if (!await revokeRetired(key, value)) failed = true;
      // Keep a failed active reference for retry; do not erase a concurrent new consent.
      await store.update('connection', value => value?.sessionId === old?.sessionId && value?.disabled && !failed ? null : value);
      if (failed || (await store.listRetired(1)).length) throw failure('revocation-pending', 503);
      const active = await store.get('connection');
      if (active && !active.disabled) throw failure('connection-changed', 409);
      return { connected: false };
    }
  };
  async function authorizeAfterCallback(pending) {
    const assignment = await readAssignment(config.email);
    const profile = await readProfile(config.householdId, config.accountProfileId,{bookUid:assignment?.bookUid,owner:config.accountOwner});
    if (!await verifyIdentity(pending.uid, config.email) || pending.uid !== config.uid || assignment?.householdId !== config.householdId ||
        config.actorRole && assignment?.role !== config.actorRole || config.accountOwner && profile?.accountOwner !== config.accountOwner ||
        !profile || profile.status === 'archived' || iban(profile.identifier || profile.iban) !== iban(config.iban)) throw failure('authorization-changed', 403);
  }
}

export function createBankService(dependencies) {
  const { config, store } = dependencies, registry = parseBankRegistry(config);
  if (!registry) {
    const service = createSingleBankService(dependencies);
    return {...service, automaticAccounts: config.enabled ? [config.accountProfileId] : []};
  }
  const entries = new Map(registry.accounts.map(entry => [entry.accountProfileId, entry]));
  const services = new Map(registry.accounts.map(entry => [entry.accountProfileId, createSingleBankService({ ...dependencies,
    config: { ...config, ...entry, enabled: config.enabled, accountOwner: entry.owner },
    store: createAccountMetadataStore(store, entry, config.accountProfileId) })]));
  const blocked = entry => !entry.enabled || !entry.providerLinked || registry.providerMode === 'restricted' && entry.uid !== registry.controlPanelUid;
  async function admitted(entry) {
    const identity = await assertRegistryAdopted(store, config);
    if (entry.accountProfileId !== config.accountProfileId && entry.accountHash === identity.accountHash) throw failure('duplicate-bank-registry-identity', 403);
  }
  async function selected(token, profileId, permitBlocked = false) {
    const entry = entries.get(profileId), service = services.get(profileId);
    if (!service) { await dependencies.verifyToken(token); throw failure('forbidden-account', 403); }
    await service.authorizeAccess(token, profileId);
    await admitted(entry);
    if (!permitBlocked && blocked(entry)) throw failure('provider-access-blocked', 403);
    return { entry, service };
  }
  return {
    automaticAccounts: config.enabled ? [...entries.values()].filter(entry => !blocked(entry)).map(entry => entry.accountProfileId) : [],
    async syncAutomatically(slot, toDate, profileId, instant) {
      const entry = entries.get(profileId);
      if (!entry || blocked(entry)) throw failure('provider-access-blocked', 403);
      await admitted(entry);
      return services.get(profileId).syncAutomatically(slot, toDate, profileId, instant);
    },
    async automaticSnapshot(token, profileId, acknowledgement) {
      return (await selected(token, profileId)).service.automaticSnapshot(token, profileId, acknowledgement);
    },
    async readAutomatic(token, profileId, mode) {
      return (await selected(token, profileId)).service.readAutomatic(token, profileId, mode);
    },
    async start(token, profileId) { return (await selected(token, profileId)).service.start(token, profileId); },
    async sync(token, body, headers) { return (await selected(token, body.accountProfileId)).service.sync(token, body, headers); },
    async status(token, profileId) {
      const { entry, service } = await selected(token, profileId, true);
      if (blocked(entry)) return { connected: false, accountProfileId: profileId, backendReady: true, activationBlocked: true, blockedReason: 'provider-access-blocked' };
      return service.status(token, profileId);
    },
    async disconnect(token, profileId) { return (await selected(token, profileId, true)).service.disconnect(token, profileId); },
    async callback(input) {
      if (typeof input.state !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(input.state)) throw failure('invalid-state', 403);
      const pending = await store.get('state-' + hash(input.state)), entry = entries.get(pending?.accountProfileId);
      if (!entry || pending.uid !== entry.uid || pending.householdId !== entry.householdId) throw failure('invalid-state', 403);
      await admitted(entry);
      if (blocked(entry)) throw failure('provider-access-blocked', 403);
      return services.get(entry.accountProfileId).callback(input);
    }
  };
}

export function createProviderClient({ applicationId, privateKey, fetchImpl = fetch, now = () => Date.now() }) {
  return async (method, path, body, headers = {}) => {
    if (!/^(?:\/application$|\/aspsps(?:\?|$)|\/auth$|\/sessions(?:\/[^/?]+)?$|\/accounts\/[^/?]+\/(?:balances|transactions)(?:\?|$))/.test(path) ||
        path === '/application' && method !== 'GET' ||
        !['GET', 'POST', 'DELETE'].includes(method)) throw failure('unsupported-provider-operation', 403);
    const allowed = Object.fromEntries(Object.entries(headers).filter(([key]) => ['Psu-Ip-Address','Psu-User-Agent','Psu-Referer','Psu-Accept','Psu-Accept-Charset','Psu-Accept-Encoding','Psu-Accept-Language','Psu-Accept-language'].includes(key)));
    const response = await fetchImpl('https://api.enablebanking.com' + path, {
      method, redirect: 'error', signal: AbortSignal.timeout(20000),
      headers: { ...allowed, Accept: 'application/json', 'Content-Type': 'application/json', Authorization: 'Bearer ' + providerJwt(applicationId, privateKey(), now()) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const result = await response.json().catch(error => { if (!response.ok) return {}; throw error; });
    if (!response.ok) {
      if (['EXPIRED_SESSION','EXPIREDSESSION','INVALID_SESSION','INVALIDSESSION','SESSION_EXPIRED','SESSION_NOT_FOUND'].includes(result.error)) throw failure('reauthorization-required',409);
      const error = failure(/^[A-Z_]{1,80}$/.test(result.error || '') ? result.error : 'provider-unavailable', response.status === 429 ? 429 : 502);
      if (response.status === 429) {
        const value = response.headers?.get('Retry-After');
        const duration = value && /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - now();
        if (Number.isSafeInteger(duration) && duration > 0) error.retryAt = now() + duration;
      }
      throw error;
    }
    return result;
  };
}
