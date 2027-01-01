import { stageProviderSnapshots, providerBatchId, providerCoverageId, normalizeProviderBalances, isUsableProviderBalance, applyProviderObservations } from '../import/enable-banking-adapter.mjs';
import { recordHistoricalPlanBasis } from '../core/historical-savings.mjs';
import { bankAuthorizationUrl } from '../import/bank-authorization-url.mjs';
import { nextProviderBatchId, assertProviderRestartState, assertProviderRestartParent } from '../import/bank-import-generation.mjs';

export const BANK_BACKEND_URL = 'https://europe-west4-financien-7dd43.cloudfunctions.net/enableBanking';
export const BANK_API_ENABLED = true; // Backend independently restricts access to the configured user and account.
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const messages = {
  'provider-batch-conflict': 'De bankimport hoort niet bij de verwachte actieve bundel. Bestaande gegevens blijven behouden.',
  'bank-import-deleted': 'De eerdere bankimport is verwijderd. Controleer eerst je lokale back-ups bij Profiel → Data & back-up.',
  'bank-import-restart-cancelled': 'Geen nieuwe importbundel gestart. Het verwijderbewijs blijft behouden.',
  'bank-import-restart-blocked': 'Een nieuwe importbundel kan nog niet veilig starten. Synchroniseer eerst de administratie en laat bestaande verwijzingen controleren.',
  'backend-not-configured': 'De bankkoppeling is nog niet geactiveerd.',
  'reauthorization-required': 'Banktoegang is verlopen. Autoriseer de rekening opnieuw.',
  'forbidden-user': 'Deze bankkoppeling is niet beschikbaar voor jouw aanmelding. Gebruik de geverifieerde aanmelding van de toegestane rekeninghouder.',
  'forbidden-account': 'Deze rekening is niet toegestaan.',
  'unauthenticated': 'Log opnieuw in bij Finize en probeer het nog eens.',
  'invalid-token': 'Je aanmelding is verlopen. Log opnieuw in bij Finize.',
  'scope-changed': 'Het huishouden is gewijzigd. Open deze rekening opnieuw.',
  'no-bank-transactions': 'Nog geen banktransacties opgehaald. Bestaande CSV-imports blijven beschikbaar bij Importeren.',
  'synchronization-busy': 'Deze rekening wordt al bijgewerkt. Probeer het straks opnieuw.',
  'provider-identity-conflict': 'Afwijkende gegevens voor dezelfde bankidentiteit. Bestaande gegevens blijven behouden.',
  'import-conflict': 'De import is intussen gewijzigd. Synchroniseer eerst de administratie en open daarna de actuele import. Bestaande keuzes blijven behouden.',
  'cloud-missing': 'De bestaande bankimport ontbreekt in de cloud. Er zijn geen nieuwe bankgegevens verwerkt. Laat de opslag controleren.',
  'provider-unavailable': 'De bank is tijdelijk niet bereikbaar. Bestaande gegevens blijven behouden.',
  'provider-access-blocked': 'Deze rekening is nog niet vrijgegeven voor deze Enable Banking-app. Voor een andere rekeninghouder zijn eigen toestemming en passende providertoegang vereist.',
  'bank-registry-migration-required': 'De bestaande bankverbinding moet eerst veilig door de beheerder worden overgezet. Autoriseer niet opnieuw.',
  'account-identity-changed': 'De rekeningbinding wijkt af. De verbinding is uit voorzorg geblokkeerd; laat de beheerder dit controleren.',
  'session-owner-missing': 'De bestaande banksessie kan niet veilig aan deze rekening worden gekoppeld. Laat de beheerder de overgang controleren.',
  'wrong-provider-account': 'Het bankantwoord hoort bij een andere rekening. Er zijn geen gegevens verwerkt.',
  'bootstrap-busy': 'Er staat al een toestemmingsaanvraag open. Rond die eerst af of probeer het na tien minuten opnieuw.',
  'bootstrap-session-protected': 'De ontvangen banksessie hoort bij een bestaande verbinding. Die is beschermd; laat de beheerder dit controleren.',
  'bootstrap-candidate-exists': 'Er is al banktoestemming ontvangen. Laat deze eerst controleren en activeren.',
  'bootstrap-candidate-unavailable': 'Er is nog geen bruikbare nieuwe banktoestemming. Laat de beheerder dit controleren.',
  'bootstrap-provider-session-invalid': 'De nieuwe banktoestemming kon niet worden bevestigd. Laat de beheerder dit controleren.',
  'bootstrap-review-required': 'De uitkomst van de toestemmingsaanvraag moet eerst door de beheerder worden gecontroleerd. Start nog geen nieuwe aanvraag.'
};

export function installBankConnection(root, { enabled = BANK_API_ENABLED, baseUrl = BANK_BACKEND_URL, refresh = () => root.renderActiveTab?.(), projectedProfiles = () => [], loadBook = async () => {} } = {}) {
  const production = new URL(BANK_BACKEND_URL), target = new URL(baseUrl);
  const local = ['127.0.0.1', 'localhost'].includes(root.location?.hostname) && target.hostname === '127.0.0.1' && target.protocol === 'http:';
  if (!local && (target.origin !== production.origin || target.pathname !== production.pathname || target.protocol !== 'https:')) throw new Error('Ongeldige bankbackend.');
  const busyAccounts = new Set();
  const panels = new Map();
  const automaticReads = new Map(), latestBalances = new Map();
  const retries=new Map(),failedAccounts=new Map(),deferredScopes=new Set(),manualPulls=new Set();
  let lastFailure = null;
  const profiles=()=>root.state?.accountProfiles || projectedProfiles();
  const accountKey=id=>JSON.stringify([root.CloudAdapter.importScope(),root.FinizeAuth?.user?.uid,id]);
  function notifySync(){
    refreshControls();
    root.dispatchEvent?.(new Event('finize:bank-sync-status'));
  }
  function retry(profile,key,scope){
    if(retries.has(key))return;
    const timer=setTimeout(()=>{
      retries.delete(key);
      if(root.CloudAdapter.importScope()===scope&&accountKey(profile.id)===key)void catchUp(profile);
      if(!automaticReads.has(key))notifySync();
    },15000);
    timer.unref?.();
    retries.set(key,timer);
  }
  const phaseNames = { authorization: 'Aanmelding controleren', request: 'Bankgegevens ophalen', response: 'Bankantwoord lezen',
    'import-read': 'Bestaande import lezen', staging: 'Bankgegevens vergelijken', storage: 'Import opslaan' };
  const inPhase = async (phase, action) => {
    try { return await action(); }
    catch (error) { throw Object.assign(error instanceof Error ? error : new Error('bank-unavailable'), { bankPhase: phase }); }
  };
  function refreshControls() {
    for (const [element, update] of panels) {
      if (!element.isConnected) panels.delete(element); else update();
    }
  }
  async function request(route, payload) {
    if (!enabled) throw new Error('backend-not-configured');
    const user = root.FinizeAuth?.user;
    if (!user?.getIdToken) throw new Error('forbidden-user');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), route === '/sync' ? 190000 : 65000);
    try {
    const token = await inPhase('authorization', () => user.getIdToken());
    const response = await inPhase('request', () => root.fetch(baseUrl + route, {
      method: 'POST', cache: 'no-store', redirect: 'error',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(payload)
    }));
    const data = await inPhase('response', () => response.json());
    if (!response.ok) throw Object.assign(new Error('bank-unavailable'), { code: data.error, bankPhase: 'request', httpStatus: response.status });
    return data;
    } finally { clearTimeout(timer); }
  }
  function lastSync(profile) {
    const sync = root.state?.bankSyncStatus?.[profile.id];
    const at = new Date(sync?.fetchedAt);
    return sync && Number.isFinite(at.getTime()) ? ' Laatst opgehaald: ' + new Intl.DateTimeFormat('nl-NL', { dateStyle: 'short', timeStyle: 'short' }).format(at) + (sync.complete ? '.' : ' · onvolledig.') : '';
  }
  function render(profile, { compact = false } = {}) {
    if(root.FinizeAuth?.assignment?.kind==='account' && !root.FinizeAuth.assignment.bankAccess)return '';
    if (compact) {
      if (!enabled || profile.status === 'archived' || !root.state?.bankSyncStatus?.[profile.id]) return '';
      return '<span class="p3-bank-update" data-bank-connection="' + escape(profile.id) + '" data-bank-compact>' +
        '<span class="p3-bank-actions"><button type="button" class="ghost small" data-bank-sync disabled>Bank bijwerken</button>' +
        '<button type="button" class="ghost small" data-bank-review>Nakijken</button></span>' +
        '<small role="status" aria-live="polite" data-bank-status>Verbinding controleren…</small></span>';
    }
    const disabled = !enabled || profile.status === 'archived' ? 'disabled' : '';
    const status = !enabled ? 'Nog niet geactiveerd. De bestaande administratie blijft beschikbaar.' :
      profile.status === 'archived' ? 'Deze rekening is gearchiveerd. De historie blijft beschikbaar.' : 'Verbinding controleren…';
    return '<section class="balance-panel" data-bank-connection="' + escape(profile.id) + '" aria-label="ING-bankkoppeling">' +
      '<h3>ING-bankkoppeling</h3><p>Geboekte bankmutaties tellen direct mee voor de rekeningstand. Financiële verwerking bevestig je bij Nakijken.</p>' +
      '<p role="status" aria-live="polite" data-bank-status>' + status + '</p><div class="balance-actions">' +
      '<button type="button" class="ghost" data-bank-authorize ' + disabled + '>Banktoegang autoriseren</button>' +
      '<button type="button" class="ghost" data-bank-sync disabled>Bank bijwerken</button>' +
      '<button type="button" class="ghost" data-bank-review>Nakijken</button>' +
      '<button type="button" class="ghost" data-bank-disconnect ' + disabled + '>Banktoegang intrekken</button></div></section>';
  }
  async function ingestSnapshots(snapshots, householdId, expectedProfileId, {confirmRestart = null, syncCloud = true} = {}) {
    const [snapshot] = snapshots;
    if (snapshots.some(row => row.accountProfileId !== expectedProfileId)) throw Object.assign(new Error('wrong-provider-account'), {code:'wrong-provider-account'});
    const runtime = root.FinizeUpdate4Runtime;
    const assignment=root.FinizeAuth?.assignment;
    const providerHousehold=assignment?.bankAccess ? assignment.householdId : householdId;
    if (root.CloudAdapter.importScope() !== householdId || snapshots.some(row => row.householdId !== providerHousehold)) throw new Error('Het huishouden is gewijzigd.');
    const id = providerBatchId(snapshot.accountProfileId, snapshot.account.identificationHash);
    const resolve = async () => {
      let previous = await runtime.resolveProviderImportBase(root, id), restartFrom = null;
      for (let depth = 0; previous?.lifecycle === 'deleted'; depth++) {
        if (depth >= 16) throw Object.assign(new Error('bank-import-restart-blocked'), { code: 'bank-import-restart-blocked' });
        if (!root.CloudAdapter?.isConnected?.() || root.CloudAdapter.conflict || root.CloudAdapter.initialSyncComplete === false || !root.DataAdapter?.supportsAtomicImports || root.state.__finizePartialHistory) throw Object.assign(new Error('bank-import-restart-blocked'), { code: 'bank-import-restart-blocked' });
        assertProviderRestartState(root.state, previous);
        // A local tombstone or an offline fallback cannot authorize a new generation.
        assertProviderRestartParent(previous, await runtime.fetchImportFromCloud(root, previous.id));
        restartFrom = previous;
        previous = await runtime.resolveProviderImportBase(root, nextProviderBatchId(id, previous));
      }
      if (previous) restartFrom = null;
      return { previous, restartFrom };
    };
    let base = await inPhase('import-read', resolve);
    if (base.restartFrom) {
      if (!confirmRestart) throw Object.assign(new Error('bank-import-deleted'), { code: 'bank-import-deleted', bankPhase: 'staging' });
      const proof = JSON.stringify(base.restartFrom), basis = root.DataAdapter.commitBaseSignature();
      if (await confirmRestart() !== true) throw Object.assign(new Error('bank-import-restart-cancelled'), { code: 'bank-import-restart-cancelled', bankPhase: 'staging' });
      if (root.CloudAdapter.importScope() !== householdId || root.DataAdapter.commitBaseSignature() !== basis) throw Object.assign(new Error('import-conflict'), { code: 'import-conflict' });
      base = await inPhase('import-read', resolve);
      if (!base.restartFrom || JSON.stringify(base.restartFrom) !== proof) throw Object.assign(new Error('import-conflict'), { code: 'import-conflict' });
    }
    const imports = await inPhase('import-read', () => runtime.ImportStore.listImports());
    if(root.CloudAdapter.importScope()!==householdId)throw Object.assign(new Error('scope-changed'),{code:'scope-changed'});
    const batch = await inPhase('staging', () => stageProviderSnapshots(snapshots.map(row => ({...row,householdId})),
      root.state, base.previous, imports, runtime.classifyOriginal, base.restartFrom));
    await inPhase('storage', () => runtime.persistImportDraft(root, batch, {syncCloud}));
    return batch;
  }
  function ingest(snapshot, householdId, expectedProfileId = snapshot.accountProfileId, options) {
    return ingestSnapshots([snapshot], householdId, expectedProfileId, options);
  }
  function showLatest(snapshot, profile, householdId) {
    const assignment = root.FinizeAuth?.assignment;
    const providerHousehold = assignment?.bankAccess ? assignment.householdId : householdId;
    const accountNumber = value => String(value || '').replace(/\s/g,'').toUpperCase();
    if (!snapshot || snapshot.version !== 1 || snapshot.householdId !== providerHousehold ||
        snapshot.accountProfileId !== profile.id || !snapshot.account?.identificationHash ||
        accountNumber(snapshot.account.iban) !== accountNumber(profile.identifier || profile.iban)) return;
    const scope = {householdId, accountProfiles:[profile]};
    const rows = normalizeProviderBalances({...snapshot,householdId},scope).filter(isUsableProviderBalance);
    if (rows.length) {
      latestBalances.set(accountKey(profile.id),rows);
      notifySync();
    }
  }
  async function saveBalanceAfterImportFailure(profile, key, householdId) {
    const cloud = root.CloudAdapter;
    const rows = latestBalances.get(key);
    const sameScope = () => cloud.importScope() === householdId && accountKey(profile.id) === key && !cloud.conflict;
    if (!sameScope() || !root.commitChange || !rows?.some(row => !(root.state.bankBalanceObservations || [])
      .some(stored => stored.id === row.id))) return;
    // Keep independently verified balance evidence without recording any transaction receipt.
    await root.commitChange(() => {
      if (sameScope()) applyProviderObservations(root.state,{channel:'bank-api',balanceObservations:rows});
    },{render:false});
  }
  function catchUp(profile) {
    const cloud = root.CloudAdapter;
    const householdId = cloud.importScope();
    const key=accountKey(profile.id);
    if (automaticReads.has(key)) return automaticReads.get(key);
    if (!enabled || profile.status === 'archived' || !cloud.isConnected?.() || cloud.conflict ||
        cloud.initialSyncComplete === false || busyAccounts.has(key)) return Promise.resolve(false);
    let changed = false;
    clearTimeout(retries.get(key));
    retries.delete(key);
    const operation = (async () => {
      const sameScope = () => cloud.importScope() === householdId && accountKey(profile.id) === key && !cloud.conflict;
      const runtime = root.FinizeUpdate4Runtime;
      const payload = {accountProfileId:profile.id};
      const current = await request('/auto/next',{...payload, mode:'latest'});
      if (!sameScope()) return false;
      showLatest(current.balance,profile,householdId);
      failedAccounts.delete(key);
      // An older backend returns the normal queue item even when sent a mode.
      const legacy = !Object.hasOwn(current,'balance');
      const proved = ({snapshot,slot,balanceOnly}) => {
        if (!root.state.bankCoverage?.some(row => row.id === providerCoverageId(snapshot.runId) &&
          row.accountProfileId === profile.id && row.householdId === householdId && row.authority === 'enablebanking:ING:NL')) return false;
        const scheduledSlot = balanceOnly ? snapshot.scheduledSlot : slot;
        if (scheduledSlot?.slice(8,10) !== '01') return true;
        const scope = {householdId, accountProfiles:[profile]};
        const rows = normalizeProviderBalances({...snapshot,householdId,scheduledSlot},scope);
        return rows.filter(row => row.provenance?.scheduledSlot).every(row => root.state.bankBalanceObservations?.some(
          stored => stored.id === row.id || stored.accountProfileId === profile.id && stored.householdId === householdId &&
          stored.provenance?.scheduledSlot === scheduledSlot && stored.provenance?.fetchedAt === row.provenance.fetchedAt &&
          stored.provenance?.accountHash === row.provenance.accountHash && stored.provenance?.providerType === row.provenance.providerType &&
          JSON.stringify(stored.facts) === JSON.stringify(row.facts)));
      };
      for (let count = 0; count < 2 && sameScope(); count++) {
        const response = legacy && count === 0 ? current : await request('/auto/next',{...payload, mode:'batch'});
        if (!sameScope()) break;
        const page = response.snapshots || (response.snapshot ? [response] : []);
        if (!page.length) break;
        if(!root.state)await loadBook();
        if(!sameScope()||!root.state)break;
        // A prior import may have committed the balance before the planning
        // evidence arrived. Repair only that link, without replaying transactions.
        const scope={householdId,accountProfiles:[profile]};
        const repairs=[];
        for(const item of page){
          const {snapshot,slot,balanceOnly}=item;
          const proof=snapshot.historicalPlanBasis;
          if(!proof||!proved(item)||proof.accountProfileId!==profile.id||proof.runId!==snapshot.runId||
             proof.scheduledSlot!==(balanceOnly?snapshot.scheduledSlot:slot)||
             proof.accountHash!==snapshot.account?.identificationHash||proof.fetchedAt!==snapshot.fetchedAt||
             root.state.monthRecords?.[proof.referenceMonth]?.historicalPlanBases?.[profile.id])continue;
          if(recordHistoricalPlanBasis({...root.state,monthRecords:{}},proof,scope))repairs.push(proof);
        }
        if(repairs.length){
          const previous=root.state;
          const saved=await root.commitChange(()=>{
            if(!sameScope())throw new Error('scope-changed');
            for(const proof of repairs)recordHistoricalPlanBasis(root.state,proof,scope);
          },{render:false,throwOnError:true});
          if(!sameScope())break;
          if(!saved||repairs.some(proof=>!root.state.monthRecords?.[proof.referenceMonth]?.historicalPlanBases?.[profile.id])){
            retry(profile,key,householdId);
            break;
          }
          changed=true;
          refresh(previous);
        }
        const snapshots = page.filter(item => !proved(item)).map(({snapshot, slot, balanceOnly}) => ({
          ...snapshot,balanceOnly,...(!balanceOnly ? {scheduledSlot:slot} : {})
        }));
        if (snapshots.length) {
          const previous = root.state;
          await ingestSnapshots(snapshots, householdId, profile.id, {syncCloud:false});
          changed = true;
          if (!sameScope()) break;
          refresh(previous);
        }
        // A journal intent or balance preview never discharges a server run.
        if (!await runtime.flushImportSync(root)) {
          if (sameScope()) retry(profile,key,householdId);
          break;
        }
        if (!sameScope()) break;
        const queued = await runtime.ImportStore.listSync();
        const batchId = providerBatchId(profile.id,page[0].snapshot.account.identificationHash);
        if (!sameScope()) break;
        if (queued.some(item => item.importId === batchId ||
          root.state.importSummaries?.some(summary => summary.id === item.importId && summary.accountProfileId === profile.id && summary.channel === 'bank-api')) ||
          !page.every(proved)) {
          retry(profile,key,householdId);
          break;
        }
        const receipts = page.map(({slot,snapshot}) => ({slot,runId:snapshot.runId}));
        await request('/auto/ack',legacy ? {...payload,...receipts[0]} : {...payload,receipts});
        if (count === 1 && sameScope()) retry(profile,key,householdId);
      }
      return changed;
    })().catch(async error=>{
      failedAccounts.set(key,messages[error.code] || 'De opgehaalde gegevens konden niet volledig worden verwerkt. Probeer opnieuw.');
      if (['import-read','staging','storage'].includes(error.bankPhase))
        await saveBalanceAfterImportFailure(profile,key,householdId).catch(()=>{});
      lastFailure={
        phase:Object.hasOwn(phaseNames,error.bankPhase)?error.bankPhase:'request',
        code:Object.hasOwn(messages,error.code)?error.code:'bank-unavailable',
        httpStatus:Number.isInteger(error.httpStatus)&&error.httpStatus>=400&&error.httpStatus<=599?error.httpStatus:null
      };
      if(!['bank-import-deleted','bank-import-restart-blocked','import-conflict'].includes(error.code)&&![400,401,403,404].includes(error.httpStatus)&&root.CloudAdapter.importScope()===householdId&&!cloud.conflict)retry(profile,key,householdId);
      return changed;
    }).finally(()=>{
      automaticReads.delete(key);
      busyAccounts.delete(key);
      if (root.CloudAdapter.importScope() !== householdId) latestBalances.delete(key);
      notifySync();
    });
    automaticReads.set(key,operation);
    busyAccounts.add(key);
    notifySync();
    return operation;
  }
  async function catchUpBook() {
    const scope = root.CloudAdapter.importScope();
    if(root.FinizeAuth?.assignment?.bankAccess!==true || root.CloudAdapter.initialSyncComplete === false)return;
    if(root.CloudAdapter.conflict){deferredScopes.add(scope);return;}
    deferredScopes.delete(scope);
    const results = await Promise.all(profiles().map(catchUp));
    return results.some(Boolean);
  }
  function resumeCatchUp(){
    const scope=root.CloudAdapter.importScope();
    if(deferredScopes.has(scope)||profiles().some(profile=>retries.has(accountKey(profile.id))))return catchUpBook();
  }
  function automaticStatus(result) {
    const attempt = result.lastAutomaticAttempt;
    if (!attempt?.at) return '';
    const when = new Date(attempt.at);
    if (!Number.isFinite(when.getTime())) return '';
    const shown = new Intl.DateTimeFormat('nl-NL',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Amsterdam'}).format(when);
    const detail = ({
      'reauthorization-required':'Opnieuw toestemming nodig.',
      'rate-limited':'De bank beperkt tijdelijk het ophalen.',
      'transactions-incomplete':'Bankgegevens deels opgehaald.',
      'balance-incomplete':'De bank gaf geen bruikbaar saldo.',
      'automatic-sync-failed':'Automatisch bijwerken is niet gelukt.',
      'in-progress':'Een volledige automatische update is nog niet bevestigd.'
    })[attempt.issue] || 'Automatisch opgehaald.';
    const last = Date.parse(result.lastSuccessfulSync?.fetchedAt);
    const freshness = !Number.isFinite(last) ? '' : Date.now() - last > 36 * 3600000
      ? ' Bankgegevens zijn ouder dan 36 uur.' : ' Bankgegevens zijn in de afgelopen 36 uur opgehaald.';
    return ' Laatste automatische poging ' + shown + '. ' + detail + freshness;
  }
  function bind(panel, profile) {
    const element = panel.querySelector('[data-bank-connection]');
    if (!element || element.dataset.bound) return;
    element.dataset.bound = 'true';
    const householdId = root.CloudAdapter.importScope(), status = element.querySelector('[data-bank-status]');
    const actionKey = accountKey(profile.id);
    if(panels.has(element))return;
    const compact = element.hasAttribute('data-bank-compact');
    let connected = false, checking = false, activationBlocked = false, bootstrapAvailable = false, bootstrapCandidate = false;
    const eligible = enabled && profile.status !== 'archived';
    const sameScope = () => { if (accountKey(profile.id) !== actionKey) throw Object.assign(new Error('scope-changed'), { code: 'scope-changed' }); };
    const controls = () => element.querySelectorAll('button').forEach(item => {
      item.disabled = busyAccounts.has(actionKey) || (checking && !item.hasAttribute('data-bank-review')) || (!eligible && !item.hasAttribute('data-bank-review')) ||
        (activationBlocked && (item.hasAttribute('data-bank-authorize') || item.hasAttribute('data-bank-sync'))) || (item.hasAttribute('data-bank-sync') && (!connected || automaticReads.has(actionKey)));
    });
    panels.set(element, () => {
      controls();
      if(failedAccounts.has(actionKey)&&!busyAccounts.has(actionKey))status.textContent=failedAccounts.get(actionKey)+lastSync(profile);
    });
    const failureMessage = error => {
      const rawCode = error.code || error.message;
      const code = Object.hasOwn(messages, rawCode) ? rawCode : 'bank-unavailable';
      const phase = Object.hasOwn(phaseNames, error.bankPhase) ? error.bankPhase : null;
      // Deliberately retain only allowlisted diagnostics, never bank payloads or raw errors.
      lastFailure = { phase, code, httpStatus: Number.isInteger(error.httpStatus) && error.httpStatus >= 400 && error.httpStatus <= 599 ? error.httpStatus : null };
      const message = messages[code] || (error.name === 'AbortError' ? 'De bank reageert niet op tijd. Probeer het opnieuw.' : 'De actie is niet afgerond. Controleer je verbinding en probeer opnieuw.');
      return message + (phase ? ' Stap: ' + phaseNames[phase] + '.' : '');
    };
    async function checkConnection() {
      if (!eligible) return;
      checking = true; controls();
      try {
        const result = await request('/status', { accountProfileId: profile.id });
        sameScope();
        connected = result.connected === true;
        bootstrapAvailable = result.bootstrapAvailable === true && !connected;
        bootstrapCandidate = bootstrapAvailable && result.candidateVerified === true;
        activationBlocked = result.activationBlocked === true || bootstrapAvailable && (result.bootstrapBusy || result.revocationPending || result.bootstrapReviewRequired);
        const authorizeButton=element.querySelector('[data-bank-authorize]');
        if(authorizeButton)authorizeButton.textContent=bootstrapCandidate?'Banktoegang controleren':'Banktoegang autoriseren';
        const consent = new Date(result.validUntil), lastSuccessful = new Date(result.lastSuccessfulSync?.fetchedAt);
        const sameSuccessfulFetch = !compact && Number.isFinite(lastSuccessful.getTime()) &&
          result.lastSuccessfulSync.fetchedAt === root.state?.bankSyncStatus?.[profile.id]?.fetchedAt;
        status.textContent = (result.bootstrapReviewRequired ? messages['bootstrap-review-required'] : bootstrapCandidate ? 'Toestemming ontvangen. Deze rekening wacht nog op activering. Je kunt de banktoegang alvast controleren.' :
          bootstrapAvailable ? 'Je kunt voor deze gezamenlijke rekening afzonderlijk toestemming geven bij ING.' :
          activationBlocked ? messages['provider-access-blocked'] : connected ? (compact ? '' : 'Verbonden. Je kunt de bank handmatig bijwerken.') : 'Geen geldige bankverbinding. Geef toestemming bij ING om deze rekening te koppelen.') +
          (!compact && result.validUntil && Number.isFinite(consent.getTime()) ? ' Toestemming geldig tot ' + new Intl.DateTimeFormat('nl-NL', {dateStyle:'short'}).format(consent) + '.' : '') +
          (!compact && Number.isFinite(lastSuccessful.getTime()) ? ' Laatste volledige synchronisatie: ' + new Intl.DateTimeFormat('nl-NL', {dateStyle:'short',timeStyle:'short'}).format(lastSuccessful) + '.' : '') +
          (result.revocationPending ? ' Eerdere banktoegang is nog niet volledig ingetrokken. Kies Banktoegang intrekken om het opnieuw te proberen.' : '') + (sameSuccessfulFetch ? '' : lastSync(profile)) + automaticStatus(result);
        if(connected&&failedAccounts.has(actionKey))status.textContent=failedAccounts.get(actionKey)+lastSync(profile);
      } catch (error) {
        connected = false;
        activationBlocked = ['forbidden-user','forbidden-account','provider-access-blocked','bank-registry-migration-required','account-identity-changed','session-owner-missing'].includes(error.code);
        status.textContent = failureMessage(error) + lastSync(profile);
      } finally { checking = false; refreshControls(); }
    }
    void checkConnection();
    element.addEventListener('click', async event => {
      const button = event.target.closest('button');
      if (!button || button.disabled || busyAccounts.has(actionKey) || (checking && !button.hasAttribute('data-bank-review'))) return;
      const updating=button.hasAttribute('data-bank-sync');
      busyAccounts.add(actionKey);
      const resumeAutomatic=updating&&retries.has(actionKey);
      if(updating){
        clearTimeout(retries.get(actionKey));
        retries.delete(actionKey);
        manualPulls.add(actionKey);
      }
      notifySync();
      try {
        sameScope();
        if(!root.state)await loadBook();
        sameScope();
        if(updating&&root.CloudAdapter.conflict)throw Object.assign(new Error('import-conflict'),{code:'import-conflict'});
        if (button.hasAttribute('data-bank-review')) {
          const imports = await root.FinizeUpdate4Runtime.ImportStore.listImports();
          sameScope();
          const batch = imports.find(item => item.channel === 'bank-api' && item.accountProfileId === profile.id && !['deleted', 'withdrawn'].includes(item.lifecycle));
          if(!batch){
            const deleted=imports.some(item=>item.lifecycle==='deleted'&&item.id?.startsWith('bank-api-')&&
              root.state.bankBalanceObservations?.some(row=>row.accountProfileId===profile.id&&row.provenance?.accountHash&&
                providerBatchId(profile.id,row.provenance.accountHash)===item.id));
            const code=deleted?'bank-import-deleted':'no-bank-transactions';
            throw Object.assign(new Error(code),{code});
          }
          await root.FinizeUpdate4.openImportDetails(batch.id);
        } else if (button.hasAttribute('data-bank-authorize')) {
          if(bootstrapCandidate){
            status.textContent='Nieuwe banktoegang controleren…';
            await request('/bootstrap/verify',{accountProfileId:profile.id});sameScope();await checkConnection();return;
          }
          status.textContent = 'Toestemmingspagina van ING openen via Enable Banking…';
          const result = await request(bootstrapAvailable?'/bootstrap/start':'/auth/start', { accountProfileId: profile.id });
          sameScope();
          const url = bankAuthorizationUrl(result.url);
          if (!url) throw new Error('Ongeldige autorisatielink.');
          root.location.assign(url);
        } else if (button.hasAttribute('data-bank-disconnect')) {
          status.textContent = 'Banktoegang intrekken…';
          await request(bootstrapAvailable?'/bootstrap/disconnect':'/disconnect', { accountProfileId: profile.id });
          sameScope(); connected = false; latestBalances.delete(actionKey); status.textContent = 'Banktoegang ingetrokken. Je financiële historie blijft behouden.';
        } else if(updating){
          lastFailure = null;
          status.textContent = 'Bankgegevens ophalen…';
          const toDate = new Date().toISOString().slice(0, 10);
          const fromDate = new Date(Date.parse(toDate) - 30 * 86400000).toISOString().slice(0, 10);
          const snapshot = await request('/sync', { accountProfileId: profile.id, fromDate, toDate });
          sameScope();
          showLatest(snapshot,profile,householdId);
          const previous=root.state;
          await ingest(snapshot, householdId, profile.id, { confirmRestart: () => root.confirm('De eerdere bankimport is verwijderd. Wil je een nieuwe importbundel starten zonder de oude verwerkingen te herstellen? Controleer bij twijfel eerst je lokale back-ups. Het oude verwijderbewijs blijft bewaard. Nieuwe transacties staan opnieuw bij Nakijken en zijn niet goedgekeurd.') });
          status.textContent = snapshot.complete ? 'Bank bijgewerkt. Financiële verwerking staat klaar bij Nakijken.' : 'Gedeeltelijk opgehaald. Eerdere transacties blijven behouden; probeer later opnieuw.';
          failedAccounts.delete(actionKey);
          latestBalances.delete(actionKey);
          refresh(previous);
        }
      } catch (error) {
        if (updating) {
          failedAccounts.set(actionKey,failureMessage(error));
          if (['import-read','staging','storage'].includes(error.bankPhase))
            await saveBalanceAfterImportFailure(profile,actionKey,householdId).catch(()=>{});
        }
        if (error.code === 'reauthorization-required' || button.hasAttribute('data-bank-disconnect')) connected = false;
        status.textContent = button.hasAttribute('data-bank-disconnect') ? 'Het intrekken is nog niet bevestigd. Probeer Banktoegang intrekken opnieuw. Je financiële historie blijft behouden.' : failureMessage(error);
      } finally {
        busyAccounts.delete(actionKey);
        manualPulls.delete(actionKey);
        if(resumeAutomatic&&accountKey(profile.id)===actionKey&&!root.CloudAdapter.conflict)retry(profile,actionKey,householdId);
        notifySync();
      }
    });
  }
  return { render, bind, ingest, catchUpBook, resumeCatchUp,
    onImportRecovered(id){
      failedAccounts.delete(accountKey(id));
      notifySync();
    },
    latestObservations: id => root.FinizeAuth?.assignment?.bankAccess === true ? latestBalances.get(accountKey(id)) : null,
    syncStatus:id=>automaticReads.has(accountKey(id))||manualPulls.has(accountKey(id))?'refreshing':
      failedAccounts.has(accountKey(id))?'failed':retries.has(accountKey(id))?'refreshing':'idle', get lastFailure() { return lastFailure && { ...lastFailure }; } };
}
