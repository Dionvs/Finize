import { householdAction } from './household.mjs';
import { onRequest } from 'firebase-functions/v2/https';
import { onInit } from 'firebase-functions/v2/core';
import { defineSecret, defineString, defineBoolean } from 'firebase-functions/params';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp, FieldPath } from 'firebase-admin/firestore';
import { readBankProfile, readClosingPlanBasis } from './bank-profile.mjs';
import { createBankService, createProviderClient, checkProviderConfiguration, failure } from './enable-banking.mjs';
import { createBankMetadataStore } from './bank-retention.mjs';
import { parseBankRegistry } from './bank-registry.mjs';
import { digest } from './bank-registry.mjs';
import { automaticBankSlot, BANK_SCHEDULER_JOB, runAutomaticBankSync } from './bank-auto-sync.mjs';
import { createJointBootstrapService, parseBootstrap } from './bank-bootstrap.mjs';

initializeApp();
const db = getFirestore(), auth = getAuth();
const privateKey = defineSecret('ENABLE_BANKING_PRIVATE_KEY');
// Fixed runtime identity: an environment parameter must not select a broader account.
const serviceAccount = 'finize-bank@financien-7dd43.iam.gserviceaccount.com';
const enabled = defineBoolean('ENABLE_BANKING_ENABLED', { default: false });
const autoEnabled = defineBoolean('FINIZE_AUTO_BANK_SYNC_ENABLED', { default: false });
const schedulerAccount = 'finize-bank-scheduler@financien-7dd43.iam.gserviceaccount.com';
const verifyProvider = defineBoolean('ENABLE_BANKING_VERIFY_CONFIGURATION', { default: false });
const accounts = defineString('ENABLE_BANKING_ACCOUNTS', { default: '' });
const bootstrap = defineString('ENABLE_BANKING_BOOTSTRAP', { default: '' });
const parameters = Object.fromEntries(['APP_ID', 'UID', 'EMAIL', 'HOUSEHOLD_ID', 'ACCOUNT_PROFILE_ID', 'IBAN', 'ACCOUNT_HASH', 'ASPSP_NAME', 'REDIRECT_URL']
  .map(name => [name, defineString('ENABLE_BANKING_' + name, { default: '' })]));
const origin = 'https://dionvs.github.io';
const returnUrl = 'https://dionvs.github.io/Finize/?banklink=complete';
function bankConfiguration() {
  const values = Object.fromEntries(Object.entries(parameters).map(([name, parameter]) => [name, parameter.value()]));
  return { enabled: enabled.value(), applicationId: values.APP_ID, uid: values.UID, email: values.EMAIL,
    householdId: values.HOUSEHOLD_ID, accountProfileId: values.ACCOUNT_PROFILE_ID, iban: values.IBAN,
    accountHash: values.ACCOUNT_HASH, aspspName: values.ASPSP_NAME, redirectUrl: values.REDIRECT_URL, registry: accounts.value(), bootstrap: bootstrap.value() };
}
onInit(async () => {
  if(['finizeHousehold','scheduledBankSync'].includes(process.env.FUNCTION_TARGET))return;
  const config = bankConfiguration();
  parseBankRegistry(config);
  parseBootstrap(config);
  if (!verifyProvider.value()) return;
  try {
    const provider = createProviderClient({ applicationId: config.applicationId, privateKey: () => privateKey.value() });
    const result = await checkProviderConfiguration({ config, provider });
    console.info(JSON.stringify({ event: 'finize-bank-provider-configuration', ...result }));
  } catch {
    console.error(JSON.stringify({ event: 'finize-bank-provider-configuration', applicationVerified: false }));
    throw new Error('bank-provider-configuration-unavailable');
  }
});
const store = createBankMetadataStore({ db, Timestamp, FieldPath });
async function readProfile(householdId, profileId, book) {
  return readBankProfile(db,householdId,profileId,book);
}

export const finizeHousehold = onRequest({region:'europe-west1', invoker:'public', cors:[origin]}, async (req,res) => {
  res.set('Cache-Control','no-store');
  if (req.method !== 'POST' || !req.is('application/json')) return res.sendStatus(405);
  const token = /^Bearer (.+)$/.exec(req.get('Authorization') || '')?.[1];
  if (!token) return res.sendStatus(401);
  try {
    const user = await auth.verifyIdToken(token,true).catch(()=>null);
    if (!user) return res.sendStatus(401);
    return res.json(await householdAction(db,auth,user,req.body || {}));
  } catch (error) {
    return res.status(error.status || 500).json({error:error.status ? error.message : 'De huishoudactie is niet gelukt.'});
  }
});

async function bankDependencies() {
  const config = bankConfiguration();
  if (config.householdId) {
    const migration = (await db.collection('bookMigrations').doc(config.householdId).get()).data();
    if (migration && migration.phase !== 'active') throw failure('household-migration-paused', 503);
  }
  const provider = createProviderClient({applicationId:config.applicationId, privateKey:() => privateKey.value()});
  return {config, store, provider, readProfile,
    closingPlanBasis:(entry,slot,instant)=>Number.isFinite(instant)
      ?readClosingPlanBasis(db,Timestamp.fromMillis(instant),entry,slot):null,
    verifyToken: token => auth.verifyIdToken(token, true).catch(() => { throw failure('invalid-token', 401); }),
    verifyIdentity: async (uid, email) => {
      const user = await auth.getUser(uid).catch(error => {
        if (error.code === 'auth/user-not-found') return null;
        throw error;
      });
      return !!user && !user.disabled && user.emailVerified && user.email?.toLowerCase() === email.toLowerCase();
    },
    readAssignment: async email => {
      if (!email) return null;
      const link = (await db.doc('accountLinks/' + email.trim().toLowerCase()).get()).data();
      if (!link?.bookUid) return link;
      const profile = (await db.collection('accounts').doc(link.bookUid).get()).data();
      return profile?.bankAccess && profile.householdId === link.householdId && profile.role === link.role ? link : null;
    }
  };
}

export const scheduledBankSync = onRequest({
  invoker: [schedulerAccount], serviceAccount, region:'europe-west4',
  minInstances:0, maxInstances:1, concurrency:1, memory:'256MiB', timeoutSeconds:540, secrets:[privateKey]
}, async (req,res) => {
  res.set('Cache-Control','no-store');
  if (req.method !== 'POST') return res.sendStatus(405);
  if (req.get('X-CloudScheduler-JobName') !== BANK_SCHEDULER_JOB) return res.sendStatus(403);
  if (!autoEnabled.value()) return res.sendStatus(204);
  const slot = automaticBankSlot(req.get('X-CloudScheduler-ScheduleTime'), Date.now());
  if (!slot) return res.sendStatus(204);
  try {
    const result = await runAutomaticBankSync(createBankService(await bankDependencies()), slot);
    console.info(JSON.stringify({event:'finize-automatic-bank-sync', slot:slot.id, ...result}));
    return res.status(200).json(result);
  } catch {
    console.warn(JSON.stringify({event:'finize-automatic-bank-sync-failed', slot:slot.id}));
    return res.sendStatus(503);
  }
});

export const enableBanking = onRequest({
  invoker: 'public', serviceAccount, region: 'europe-west4', minInstances: 0, maxInstances: 1, concurrency: 8,
  memory: '256MiB', timeoutSeconds: 180, secrets: [privateKey]
}, async (req, res) => {
  res.set('Cache-Control', 'no-store').set('Referrer-Policy', 'no-referrer').set('X-Content-Type-Options', 'nosniff');
  const callback = req.path === '/callback';
  if (!callback) {
    if (req.get('Origin') !== origin) return res.status(403).json({ error: 'forbidden-origin' });
    res.set('Access-Control-Allow-Origin', origin).set('Vary', 'Origin');
    if (req.method === 'OPTIONS') return res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type')
      .set('Access-Control-Allow-Methods', 'POST, OPTIONS').status(204).end();
    if (req.method !== 'POST' || !req.is('application/json')) return res.status(405).json({ error: 'unsupported-request' });
  } else if (req.method !== 'GET') return res.status(405).end();
  try {
    if (JSON.stringify(req.body || {}).length > 16384) throw failure('request-too-large', 413);
    const dependencies = await bankDependencies();
    const service = createBankService(dependencies), jointBootstrap = createJointBootstrapService(dependencies);
    if (callback) {
      const state = req.query.state;
      const pending = typeof state === 'string' && /^[A-Za-z0-9_-]{43}$/.test(state) ? await store.get('state-' + digest(state)) : null;
      await (pending?.purpose === 'joint-bootstrap' ? jointBootstrap : service).callback({ state, code: req.query.code, error: req.query.error });
      return res.redirect(303, returnUrl);
    }
    const token = /^Bearer (.+)$/.exec(req.get('Authorization') || '')?.[1];
    if (!token) throw failure('unauthenticated', 401);
    const body = req.body || {};
    const routes = {
      '/auto/next': () => ['latest','batch'].includes(body.mode)
        ? service.readAutomatic(token, body.accountProfileId, body.mode)
        : service.automaticSnapshot(token, body.accountProfileId),
      '/auto/ack': async () => {
        if (body.receipts === undefined)
          return service.automaticSnapshot(token, body.accountProfileId, {slot:body.slot, runId:body.runId});
        if (!Array.isArray(body.receipts) || !body.receipts.length || body.receipts.length > 8)
          throw failure('invalid-automatic-slot');
        for (const receipt of body.receipts)
          await service.automaticSnapshot(token, body.accountProfileId, receipt || {});
        return {acknowledged:true};
      },
      '/auth/start': () => service.start(token, body.accountProfileId),
      '/status': async () => {
        if(jointBootstrap.isTarget(body.accountProfileId)) {
          const pendingStatus=await jointBootstrap.status(token,body.accountProfileId);
          if(!pendingStatus.activeConnectionExists)return pendingStatus;
        }
        return service.status(token,body.accountProfileId);
      },
      '/bootstrap/start': () => jointBootstrap.available ? jointBootstrap.start(token,body.accountProfileId) : Promise.reject(failure('bootstrap-disabled',403)),
      '/bootstrap/verify': () => jointBootstrap.available ? jointBootstrap.verify(token,body.accountProfileId) : Promise.reject(failure('bootstrap-disabled',403)),
      '/bootstrap/disconnect': () => jointBootstrap.available ? jointBootstrap.disconnect(token,body.accountProfileId) : Promise.reject(failure('bootstrap-disabled',403)),
      '/sync': () => service.sync(token, body, { 'Psu-Ip-Address': req.ip, 'Psu-User-Agent': req.get('User-Agent') || '', 'Psu-Referer': req.get('Referer') || '',
        'Psu-Accept': req.get('Accept') || '', 'Psu-Accept-Charset': req.get('Accept-Charset') || '',
        'Psu-Accept-Encoding': req.get('Accept-Encoding') || '', 'Psu-Accept-language': req.get('Accept-Language') || '', 'Psu-Accept-Language': req.get('Accept-Language') || '' }),
      '/disconnect': () => service.disconnect(token, body.accountProfileId)
    };
    if (!routes[req.path]) throw failure('route-not-found', 404);
    return res.json(await routes[req.path]());
  } catch (error) {
    // No request URL, body, bank response, authorization code or token in application logs.
    const route = ['/auto/next', '/auto/ack', '/auth/start', '/status', '/sync', '/disconnect', '/callback', '/bootstrap/start', '/bootstrap/verify', '/bootstrap/disconnect'].includes(req.path) ? req.path : 'unknown';
    const errorCode = typeof error.code === 'string' && /^[A-Za-z_-]{1,80}$/.test(error.code) ? error.code : 'bank-unavailable';
    console.warn(JSON.stringify({ event: 'finize-bank-request-failed', route, errorCode, status: error.status || 503 }));
    return res.status(error.status || 503).json({ error: error.code || 'bank-unavailable' });
  }
});
