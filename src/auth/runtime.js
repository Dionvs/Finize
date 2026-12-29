import { accountAssignmentForView } from '../storage/account-scope.mjs';
/*
THESIS: Inloggen is een rustige drempel voor dezelfde vertrouwde Finize-app, geen nieuwe productwereld.
OWN-WORLD: Bestaande lichte blauwtinten, afgeronde Finize-kaarten, heldere velden en één blauwe hoofdactie.
STORY: De gebruiker kiest een inlogroute, bevestigt zo nodig het adres en ziet daarna pas de financiële app.
FIRST VIEWPORT: Logo en korte belofte links, compact inlogformulier rechts; mobiel wordt dit één directe kolom.
FORM: Geërfde Operate-interface; lokaal uitgebreid zonder wijziging van het bestaande dashboard.
*/

import { AUTH_RELEASE_ENABLED, DEFAULT_FIREBASE_CONFIG, FIREBASE_SDK_VERSION } from '../config/firebase.js';
import { accountLinkDocumentId, authAccessState, memberProfileSeed, normalizeAssignment, persistenceMode } from './contracts.mjs';

const localPreview = ['localhost','127.0.0.1'].includes(location.hostname)
  && new URLSearchParams(location.search).get('auth-preview') === '1';
const automatedLegacyTest = ['localhost','127.0.0.1'].includes(location.hostname)
  && navigator.webdriver === true
  && globalThis.__FINIZE_AUTH_ENABLED__ !== true;
const enabled = !automatedLegacyTest && (globalThis.__FINIZE_AUTH_ENABLED__ === true || localPreview || AUTH_RELEASE_ENABLED);
const root = document.getElementById('authRoot');
let resolveGate;
let currentUser = null;
let currentAssignment = null;
let currentMemberProfile = null;
let currentHouseholdMembers = [];
let mode = 'login';
let busy = false;
let driver = null;
let assignmentPending=false;

const gate = new Promise(resolve=>{ resolveGate = resolve; });
globalThis.__finizeAuthGate = gate;

function escapeHtml(value){
  return String(value ?? '')
    .replaceAll('&','&amp;')
    .replaceAll('<','&lt;')
    .replaceAll('>','&gt;')
    .replaceAll('"','&quot;')
    .replaceAll("'",'&#039;');
}

function authErrorMessage(error){
  const code = String(error?.code || '');
  if (code.includes('invalid-credential') || code.includes('wrong-password')) return 'Het e-mailadres of wachtwoord klopt niet. Eerste keer? Kies Nieuw account aanmaken.';
  if (code.includes('email-already-in-use')) return 'Voor dit e-mailadres bestaat al een account. Log in of herstel je wachtwoord.';
  if (code.includes('weak-password')) return 'Kies een wachtwoord van minimaal zes tekens.';
  if (code.includes('invalid-email')) return 'Vul een geldig e-mailadres in.';
  if (code.includes('popup-closed')) return 'Google-inloggen is gesloten voordat het klaar was.';
  if (code.includes('popup-blocked')) return 'De Google-pop-up is geblokkeerd. Sta pop-ups voor Finize toe en probeer opnieuw.';
  if (code.includes('network-request-failed')) return 'Er is geen verbinding. Controleer je internet en probeer opnieuw.';
  if (code.includes('too-many-requests')) return 'Er zijn te veel pogingen gedaan. Wacht even en probeer daarna opnieuw.';
  if (code.includes('permission-denied')) return 'Je e-mailadres is bevestigd, maar de toegang kon nog niet worden vernieuwd. Probeer opnieuw of log opnieuw in.';
  return String(error?.message || 'Inloggen is niet gelukt. Probeer het opnieuw.');
}

async function activateCredential(credential){
  const user = credential?.user;
  if (!user) return;
  currentUser = user;
  currentAssignment = user.emailVerified ? normalizeAssignment(await driver.loadAssignment(user)) : null;
  currentMemberProfile = driver.getProfile?.() || currentMemberProfile;
  currentHouseholdMembers = driver.getHouseholdMembers?.() || currentHouseholdMembers;
  render();
}

function setFeedback(message='', tone='neutral'){
  const target = root?.querySelector('[data-auth-feedback]');
  if (!target) return;
  target.textContent = message;
  target.dataset.tone = tone==='error'?'danger':tone==='neutral'?'info':tone;
  target.hidden = !message;
}

function setBusy(nextBusy){
  busy = !!nextBusy;
  root?.querySelectorAll('button,input').forEach(element=>{
    if (element.matches('[data-auth-stay]')) return;
    element.disabled = busy;
  });
  root?.setAttribute('aria-busy', String(busy));
}

function signInMarkup(){
  const creating = mode === 'register';
  return `
    <section class="auth-layout" aria-labelledby="authTitle">
      <div class="auth-intro">
        <img src="finize-logo.webp" alt="Finize" class="auth-logo">
        <div>
          <p class="auth-kicker">Jullie financiën, vertrouwd bij elkaar</p>
          <h1 id="authTitle">${creating ? 'Maak je persoonlijke account' : 'Welkom terug'}</h1>
          <p>Log in om je financiële administratie te openen.</p>
        </div>
        <ul class="auth-assurances" aria-label="Wat je kunt verwachten">
          <li><span aria-hidden="true">✓</span> Dezelfde bedragen en verdelingen</li>
          <li><span aria-hidden="true">✓</span> Je persoonlijke tab blijft van jou</li>
          <li><span aria-hidden="true">✓</span> Veilig synchroniseren tussen apparaten</li>
        </ul>
      </div>
      <div class="auth-panel">
        <div class="auth-panel-head">
          <h2>${creating ? 'Account aanmaken' : 'Inloggen'}</h2>
          <p>${creating ? 'Gebruik je eigen e-mailadres.' : 'Ga verder met Google of je e-mailadres.'}</p>
        </div>
        <button type="button" class="auth-google" data-auth-google>
          <span class="auth-google-mark" aria-hidden="true">G</span>
          Doorgaan met Google
        </button>
        <div class="auth-divider"><span>of met e-mail</span></div>
        <form data-auth-form novalidate>
          <label>E-mailadres
            <input name="email" type="email" inputmode="email" autocomplete="email" required>
          </label>
          <label>Wachtwoord
            <input name="password" type="password" autocomplete="${creating ? 'new-password' : 'current-password'}" minlength="6" required>
          </label>
          <label class="auth-stay">
            <input data-auth-stay name="staySignedIn" type="checkbox" checked>
            <span><strong>Ingelogd blijven</strong><small>Handig op je eigen telefoon of computer.</small></span>
          </label>
          <div class="feedback" data-auth-feedback role="status" aria-live="polite" hidden></div>
          <button type="submit" class="primary auth-submit">${creating ? 'Account aanmaken' : 'Inloggen'}</button>
        </form>
        <div class="auth-secondary-actions">
          ${creating ? '' : '<button type="button" class="text-button auth-text-button" data-auth-reset>Wachtwoord vergeten?</button>'}
          <button type="button" class="text-button auth-text-button" data-auth-toggle>${creating ? 'Ik heb al een account' : 'Nieuw account aanmaken'}</button>
        </div>
      </div>
    </section>`;
}

function verificationMarkup(){
  return `
    <section class="auth-state-card" aria-labelledby="authTitle">
      <div class="auth-state-icon" aria-hidden="true">@</div>
      <p class="auth-kicker">Nog één stap</p>
      <h1 id="authTitle">Bevestig je e-mailadres</h1>
      <p>We hebben een bevestigingslink gestuurd naar <strong>${escapeHtml(currentUser?.email)}</strong>. Open de link en controleer daarna opnieuw.</p>
      <div class="feedback" data-auth-feedback role="status" aria-live="polite" hidden></div>
      <div class="auth-state-actions">
        <button type="button" class="primary" data-auth-check>Ik heb mijn e-mail bevestigd</button>
        <button type="button" class="ghost" data-auth-resend>Link opnieuw sturen</button>
        <button type="button" class="text-button auth-text-button" data-auth-signout>Met een ander account inloggen</button>
      </div>
    </section>`;
}

function unassignedMarkup(){
  return `
    <section class="auth-state-card" aria-labelledby="authTitle">
      <div class="auth-state-icon" aria-hidden="true">⌛</div>
      <p class="auth-kicker">Account bevestigd</p>
      <h1 id="authTitle">Je administratie kon niet worden geopend</h1>
      <p><strong>${escapeHtml(currentUser?.email)}</strong> is ingelogd. Controleer je verbinding en probeer het opnieuw.</p>
      <div class="feedback" data-auth-feedback role="status" aria-live="polite" hidden></div>
      <div class="auth-state-actions">
        <button type="button" class="ghost" data-auth-check>Opnieuw controleren</button>
        <button type="button" class="text-button auth-text-button" data-auth-signout>Uitloggen</button>
      </div>
    </section>`;
}

function bindCommonActions(){
  root.querySelector('[data-auth-signout]')?.addEventListener('click', ()=>runAction(()=>driver.signOut()));
  root.querySelector('[data-auth-check]')?.addEventListener('click', ()=>runAction(async()=>{
    currentUser = await driver.reloadUser(currentUser);
    currentAssignment = currentUser?.emailVerified ? normalizeAssignment(await driver.loadAssignment(currentUser)) : null;
    render();
  }));
  root.querySelector('[data-auth-resend]')?.addEventListener('click', ()=>runAction(async()=>{
    await driver.sendVerification(currentUser);
    setFeedback('Een nieuwe bevestigingslink is verstuurd.', 'success');
  }));
}

function bindSignInActions(){
  root.querySelector('[data-auth-toggle]')?.addEventListener('click', ()=>{
    mode = mode === 'login' ? 'register' : 'login';
    render();
  });
  root.querySelector('[data-auth-google]')?.addEventListener('click', ()=>runAction(async()=>{
    const stay = root.querySelector('[data-auth-stay]')?.checked !== false;
    await driver.setPersistence(persistenceMode(stay));
    await activateCredential(await driver.signInGoogle());
  }));
  root.querySelector('[data-auth-reset]')?.addEventListener('click', ()=>{
    const email = root.querySelector('input[name="email"]')?.value.trim();
    if (!email){ setFeedback('Vul eerst je e-mailadres in.', 'error'); return; }
    runAction(async()=>{
      await driver.sendPasswordReset(email);
      setFeedback('Als dit adres bekend is, ontvang je een herstelmail.', 'success');
    });
  });
  root.querySelector('[data-auth-form]')?.addEventListener('submit', event=>{
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    runAction(async()=>{
      const email = form.elements.email.value.trim();
      const password = form.elements.password.value;
      await driver.setPersistence(persistenceMode(form.elements.staySignedIn.checked));
      if (mode === 'register'){
        const credential = await driver.registerEmail(email, password);
        await activateCredential(credential);
        await driver.sendVerification(credential.user);
      }else{
        await activateCredential(await driver.signInEmail(email, password));
      }
    });
  });
}

function render(){
  if (!root) return;
  const access = authAccessState(currentUser, currentAssignment);
  globalThis.dispatchEvent(new CustomEvent('finize:auth-session',{detail:{status:access,user:currentUser,assignment:currentAssignment}}));
  const previous=globalThis.__finizeBootstrap?.authSession;
  if(previous?.status==='ready' && (previous.user.uid!==currentUser?.uid || access!=='ready' || previous.assignment.householdId!==currentAssignment?.householdId))return;
  if (access === 'ready'){
    root.hidden = true;
    document.body.classList.remove('auth-pending');
    document.body.dataset.authRole = currentAssignment.role;
    globalThis.dispatchEvent(new CustomEvent('finize:auth-ready',{detail:{user:currentUser,assignment:currentAssignment}}));
    resolveGate?.({status:'ready',user:currentUser,assignment:currentAssignment});
    resolveGate = null;
    return;
  }
  document.body.classList.add('auth-pending');
  root.hidden = false;
  root.innerHTML = access === 'unverified' ? verificationMarkup() : access === 'unassigned' ? unassignedMarkup() : signInMarkup();
  bindCommonActions();
  if (access === 'signed-out') bindSignInActions();
}

async function runAction(action){
  if (busy) return;
  setBusy(true);
  setFeedback('Even bezig…');
  try{ await action(); }
  catch(error){ setFeedback(authErrorMessage(error), 'error'); }
  finally{ setBusy(false); }
}

async function createFirebaseDriver(){
  const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
  const [appModule, authModule, firestoreModule] = await Promise.all([
    import(`${base}/firebase-app.js`),
    import(`${base}/firebase-auth.js`),
    import(`${base}/firebase-firestore.js`)
  ]);
  const app = appModule.getApps().length ? appModule.getApps()[0] : appModule.initializeApp(DEFAULT_FIREBASE_CONFIG);
  const auth = authModule.getAuth(app);
  const database = firestoreModule.getFirestore(app);
  let stopMembers=null;

  async function household(action,values={}) {
    const user=auth.currentUser;
    if (!user?.emailVerified) throw new Error('Bevestig eerst je e-mailadres.');
    const result=await fetch('https://europe-west1-'+DEFAULT_FIREBASE_CONFIG.projectId+'.cloudfunctions.net/finizeHousehold',{
      method:'POST',headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},
      body:JSON.stringify({action,...values})
    });
    const data=await result.json();
    if (!result.ok) throw new Error(data.error || 'De huishoudactie is niet gelukt.');
    return data;
  }

  function accountView(profile,uid){
    const view=JSON.parse(sessionStorage.getItem('finize-view:'+uid)||'null');
    return accountAssignmentForView(profile,view?.book);
  }
  async function ensureMemberProfile(user, assignment){
    const seed = memberProfileSeed(user, assignment);
    if (!seed) return null;
    const reference = firestoreModule.doc(database,'households',seed.householdId,'members',seed.uid);
    const snapshot = await firestoreModule.getDoc(reference);
    if (snapshot.exists()) return snapshot.data();
    const now = firestoreModule.serverTimestamp();
    await firestoreModule.setDoc(reference,{...seed,joinedAt:now,updatedAt:now});
    return seed;
  }

  async function loadHouseholdMembers(assignment){
    const snapshot = await firestoreModule.getDocs(
      firestoreModule.collection(database,'households',assignment.householdId,'members')
    );
    return snapshot.docs.map(item=>item.data());
  }

  return {
    household,
    async invitations(){
      const uid=auth.currentUser.uid;
      const snapshot=await firestoreModule.getDocs(firestoreModule.collection(database,'accounts',uid,'invitations'));
      return snapshot.docs.map(doc=>doc.data()).filter(row=>row.expires>Date.now());
    },
    initialize(onUser){
      let verification=0,retry;
      return authModule.onAuthStateChanged(auth,async user=>{
        const request=++verification;
        clearTimeout(retry);
        assignmentPending=false;
        if(currentUser?.uid!==user?.uid){
          stopMembers?.();
          currentMemberProfile=null;
          currentHouseholdMembers=[];
          currentAssignment=null;
        }
        currentUser=user;
        const key=user?.emailVerified?'finize-verified-account:'+user.uid:null;
        let cached;
        try{cached=key&&JSON.parse(localStorage.getItem(key)||'null');}catch{/* Fall back to the server. */}
        const cacheMatches=key&&cached?.profile&&(!cached.uid||cached.uid===user.uid)
          &&(!cached.profile.uid||cached.profile.uid===user.uid);
        const local=normalizeAssignment(cacheMatches?accountView(cached.profile,user.uid):null);
        if(!local){
          try{currentAssignment=user?.emailVerified?normalizeAssignment(await this.loadAssignment(user)):null;}
          catch(error){console.error('Huishoudkoppeling laden mislukt',error);currentAssignment=null;}
          if(request===verification)onUser();
          return;
        }

        // Firebase has restored this identity. Only its previously verified local book may open.
        assignmentPending=true;
        currentAssignment=local;
        currentHouseholdMembers=cached.members||[];
        currentMemberProfile=currentHouseholdMembers.find(member=>member.uid===user.uid)||cached.profile;
        onUser();
        const basis=assignment=>JSON.stringify(assignment&&[assignment.kind,assignment.householdId,assignment.role,assignment.bankAccess===true]);
        const validate=async()=>{
          try{
            const verified=normalizeAssignment(await this.loadAssignment(user,{serverOnly:true}));
            if(request!==verification||auth.currentUser?.uid!==user.uid)return;
            if(basis(verified)!==basis(local)){
              if(!verified||verified.kind!=='account')localStorage.removeItem(key);
              location.reload();
              return;
            }
            currentAssignment=verified?.kind==='account'
              ? normalizeAssignment(accountAssignmentForView(verified,currentAssignment.book))
              : verified;
            assignmentPending=false;
            onUser();
            globalThis.dispatchEvent(new Event('finize:assignment-verified'));
          }catch(error){
            if(request!==verification)return;
            if(error.code==='permission-denied'){
              localStorage.removeItem(key);
              location.reload();
              return;
            }
            retry=setTimeout(validate,15000);
          }
        };
        void validate();
      });
    },
    setPersistence(modeName){ return authModule.setPersistence(auth, modeName === 'local' ? authModule.browserLocalPersistence : authModule.browserSessionPersistence); },
    signInEmail(email,password){ return authModule.signInWithEmailAndPassword(auth,email,password); },
    registerEmail(email,password){ return authModule.createUserWithEmailAndPassword(auth,email,password); },
    async signInGoogle(){
      const provider = new authModule.GoogleAuthProvider();
      provider.setCustomParameters({prompt:'select_account'});
      return authModule.signInWithPopup(auth,provider);
    },
    sendPasswordReset(email){ return authModule.sendPasswordResetEmail(auth,email); },
    sendVerification(user){
      const continueUrl = new URL(location.href);
      continueUrl.search = '';
      continueUrl.hash = /^#uitnodiging=[\w-]{43}$/.test(location.hash) ? location.hash : '';
      return authModule.sendEmailVerification(user,{url:continueUrl.toString(),handleCodeInApp:false});
    },
    async reloadUser(user){
      await authModule.reload(user);
      if (auth.currentUser) await authModule.getIdToken(auth.currentUser,true);
      return auth.currentUser;
    },
    signOut(){
      stopMembers?.();stopMembers=null;currentMemberProfile=null;currentHouseholdMembers=[];
      if(auth.currentUser)localStorage.removeItem('finize-verified-account:'+auth.currentUser.uid);
      return authModule.signOut(auth);
    },
    async loadAssignment(user,{serverOnly=false}={}){
      const documentId = accountLinkDocumentId(user?.email);
      if (!user?.emailVerified || !documentId) return null;
      const key='finize-verified-account:'+user.uid;
      const cached=JSON.parse(localStorage.getItem(key)||'null');
      stopMembers?.();stopMembers=null;
      let saved,snapshot;
      try{
        const read=serverOnly?firestoreModule.getDocFromServer:firestoreModule.getDoc;
        saved=await read(firestoreModule.doc(database,'accounts',user.uid));
        if(!saved.exists())snapshot=await read(firestoreModule.doc(database,'accountLinks',documentId));
      }catch(error){
        if(serverOnly||!cached||!['unavailable','auth/network-request-failed'].includes(error.code))throw error;
        currentHouseholdMembers=cached.members || [];
        currentMemberProfile=currentHouseholdMembers.find(m=>m.uid===user.uid) || cached.profile;
        return accountView(cached.profile,user.uid);
      }
      if (saved.exists() || !snapshot.exists()) {
        const profile=saved.exists() ? saved.data() : await household('profile');
        let members=[];
        if(profile.householdId){
          try{members=await loadHouseholdMembers(profile);}
          catch(error){
            if(error.code!=='unavailable' || cached?.profile?.householdId!==profile.householdId)throw error;
            members=cached.members || [];
          }
        }
        // The verified local audience stays available while the server read is pending.
        currentHouseholdMembers=members;
        localStorage.setItem(key,JSON.stringify({uid:user.uid,profile,members:currentHouseholdMembers}));
        currentMemberProfile=currentHouseholdMembers.find(member=>member.uid===user.uid) || profile;
        if(profile.householdId){
          stopMembers=firestoreModule.onSnapshot(firestoreModule.collection(database,'households',profile.householdId,'members'),snapshot=>{
            if(auth.currentUser?.uid!==user.uid || snapshot.metadata.fromCache && snapshot.empty)return;
            const members=snapshot.docs.map(doc=>doc.data());
            if(JSON.stringify(members)===JSON.stringify(currentHouseholdMembers))return;
            currentHouseholdMembers=members;
            localStorage.setItem(key,JSON.stringify({uid:user.uid,profile,members}));
            currentMemberProfile=members.find(member=>member.uid===user.uid) || profile;
            globalThis.dispatchEvent(new Event('finize:members-changed'));
          },()=>{currentHouseholdMembers=[];globalThis.dispatchEvent(new Event('finize:members-changed'));});
        }
        return accountView(profile,user.uid);
      }
      const assignment = normalizeAssignment(snapshot.data());
      if (!assignment) return null;
      currentMemberProfile = await ensureMemberProfile(user,assignment);
      currentHouseholdMembers = await loadHouseholdMembers(assignment);
      return assignment;
    },
    async updateSharingPreferences({sharePersonalTab,hiddenKpis}){
      const seed = memberProfileSeed(auth.currentUser,currentAssignment);
      if (!seed) throw new Error('De huishoudkoppeling ontbreekt.');
      const preferences = {
        sharePersonalTab:sharePersonalTab === true,
        hiddenKpis:[...new Set((hiddenKpis || []).filter(value=>['income','fixed','saving','variable'].includes(value)))],
        updatedAt:firestoreModule.serverTimestamp()
      };
      const reference = firestoreModule.doc(database,'households',seed.householdId,'members',seed.uid);
      await firestoreModule.updateDoc(reference,preferences);
      currentMemberProfile = {...currentMemberProfile,...preferences};
      currentHouseholdMembers = currentHouseholdMembers.map(member=>member.uid===seed.uid ? {...member,...preferences} : member);
      return currentMemberProfile;
    },
    getProfile(){ return currentMemberProfile; },
    getHouseholdMembers(){ return currentHouseholdMembers.slice(); }
  };
}

async function initialize(){
  if (!enabled){
    root?.setAttribute('hidden','');
    document.body.classList.remove('auth-pending');
    resolveGate?.({status:'disabled'});
    resolveGate = null;
    return;
  }
  try{
    driver = globalThis.__FINIZE_AUTH_TEST_DRIVER__ || await createFirebaseDriver();
    driver.initialize(async user=>{
      try{
        if (user !== undefined){
          currentUser=user;
          currentAssignment=user?.emailVerified ? normalizeAssignment(await driver.loadAssignment(user)) : null;
        }
        currentMemberProfile=driver.getProfile?.() || currentMemberProfile;
        currentHouseholdMembers=driver.getHouseholdMembers?.() || currentHouseholdMembers;
        render();
      }catch(error){
        console.error('Huishoudkoppeling laden mislukt',error);
        currentAssignment=null;
        render();
      }
    });
  }catch(error){
    document.body.classList.add('auth-pending');
    root.hidden = false;
    root.innerHTML = `<section class="auth-state-card"><div class="auth-state-icon" aria-hidden="true">!</div><h1>Inloggen kon niet worden gestart</h1><p>${escapeHtml(authErrorMessage(error))}</p><button type="button" class="ghost" onclick="location.reload()">Opnieuw proberen</button></section>`;
  }
}

globalThis.FinizeAuth = {
  get enabled(){ return enabled; },
  get user(){ return currentUser; },
  get assignment(){ return currentAssignment; },
  selectBook(book){
    if(currentAssignment?.kind!=='account'||!currentAssignment.householdId||
       !['personal','household'].includes(book))throw new Error('Rekening niet beschikbaar.');
    currentAssignment=normalizeAssignment(accountAssignmentForView(currentAssignment,book));
    return currentAssignment;
  },
  get assignmentPending(){ return assignmentPending; },
  get profile(){ return currentMemberProfile; },
  get householdMembers(){ return currentHouseholdMembers.slice(); },
  household:(action,values)=>driver.household(action,values),
  invitations:()=>driver.invitations(),
  updateSharingPreferences:preferences=>driver?.updateSharingPreferences(preferences),
  signOut:()=>driver?.signOut()
};

initialize();
