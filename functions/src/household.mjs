import {readBudgetSnapshot} from './bank-profile.mjs';
import {financialForecastForMonth,sharedPersonalMonth} from '../shared/shared-month.mjs';
import { createHash, randomBytes } from 'node:crypto';

const week = 7 * 24 * 60 * 60 * 1000;
const digest = token => createHash('sha256').update(token).digest('hex');
const reject = (message, status = 409) => { throw Object.assign(new Error(message), {status}); };

export async function householdAction(db, auth, user, input, now = new Date()) {
  if (!user?.uid || !user.email_verified || !user.email) reject('Bevestig eerst je e-mailadres.', 403);
  const account = db.collection('accounts').doc(user.uid);
  const legacy = db.collection('accountLinks').doc(user.email.toLowerCase());
  const name = (String(user.name || '').trim() || user.email.split('@')[0]).slice(0, 80);
  const {action} = input;
  let recipient;
  if (action === 'invite' && input.email !== undefined) {
    const email = String(input.email).trim().toLowerCase();
    if (!email || email.length > 254 || !email.includes('@')) reject('Vul een geldig e-mailadres in.', 400);
    try { recipient = await auth.getUserByEmail(email); }
    catch (error) { if (error.code !== 'auth/user-not-found') throw error; }
  }
  const newHouse = db.collection('households').doc();
  const token = randomBytes(32).toString('base64url');
  return db.runTransaction(async tx => {
    const [accountDoc, oldLink] = await Promise.all([tx.get(account), tx.get(legacy)]);
    const profile = accountDoc.data() || {displayName:name, householdId:null};
    if (oldLink.exists && !accountDoc.exists) reject('Dit account heeft al een huishoudkoppeling.');
    if (action === 'legacyLocalProof') {
      const id=profile.householdId, link=oldLink.data();
      if(!id||!profile.bankAccess||link?.householdId!==id||link.bookUid!==user.uid||link.role!==profile.role)
        reject('De oude administratie is niet beschikbaar voor dit account.',403);
      const requested=input.imports;
      if(!Array.isArray(requested)||requested.length>40||requested.some(row=>
        !row||typeof row.id!=='string'||!/^[\w-]{1,180}$/.test(row.id)))
        reject('Ongeldig lokaal importbewijs.',400);
      const migration=(await tx.get(db.collection('bookMigrations').doc(id))).data();
      if(migration?.phase!=='active'||migration.uids?.[profile.role]!==user.uid)
        reject('De boekovergang is niet actief.',409);
      const home=db.collection('households').doc(id);
      const source=(await tx.get(home.collection('budgetState').doc('current'))).data();
      if(!source?.totalSha256)reject('De oude cloudstand kan niet worden bevestigd.',409);
      const matches=await Promise.all(requested.map(async (row,index)=>{
        const [personal,shared]=await Promise.all([
          tx.get(account.collection('imports').doc(row.id)),
          tx.get(db.collection('householdBooks').doc(id).collection('imports').doc(row.id))
        ]);
        const current=personal.data()||shared.data();
        return current && (current.lifecycle==='deleted'||(Number.isSafeInteger(row.version)&&
          current.version===row.version&&typeof row.operationId==='string'&&row.operationId&&current.operationId===row.operationId))?index:null;
      }));
      return {financialHash:source.totalSha256,matchedImports:matches.filter(index=>index!==null)};
    }
    if (action === 'sharedMonth') {
      const month=input.month;
      if(typeof month!=='string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !profile.householdId)reject('Maand of huishouden ontbreekt.',400);
      const home=db.collection('households').doc(profile.householdId);
      const uids=(await tx.get(home)).data()?.members || [];
      const other=uids.find(uid=>uid!==user.uid);
      if(!other || !uids.includes(user.uid))reject('Geen gedeeld overzicht.',403);
      const members=await Promise.all(uids.map(async uid=>(await tx.get(home.collection('members').doc(uid))).data()));
      const partner=members.find(member=>member?.uid===other);
      const ownerAccount=(await tx.get(db.collection('accounts').doc(other))).data();
      if(!partner?.sharePersonalTab || ownerAccount?.householdId!==home.id)reject('Dit overzicht is privé.',403);
      const [joint,personal]=await Promise.all([readBudgetSnapshot(db.collection('householdBooks').doc(home.id).collection('budgetState').doc('current')),
        readBudgetSnapshot(db.collection('accounts').doc(other).collection('budgetState').doc('current'))]);
      const allowance=joint?financialForecastForMonth(joint,month,{members}).owners[partner.role].allowance:0;
      return {view:sharedPersonalMonth(personal,month,{hiddenKpis:partner.hiddenKpis || [],personalAllowance:allowance})};
    }
    if (action === 'profile') {
      if (!accountDoc.exists) tx.create(account, profile);
      return profile;
    }
    const month = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit'}).format(now);
    const member = (role,householdId) => ({uid:user.uid, role, email:user.email.toLowerCase(), householdId, displayName:profile.displayName, fromMonth:month, sharePersonalTab:false, hiddenKpis:[]});
    if (action === 'create') {
      if (profile.householdId) reject('Je bent al lid van een huishouden.');
      tx.create(newHouse, {members:[user.uid], fromMonth:month});
      tx.create(newHouse.collection('members').doc(user.uid), member('dion',newHouse.id));
      tx.set(account, {...profile, householdId:newHouse.id, role:'dion'});
      return {householdId:newHouse.id};
    }
    if (action === 'invite') {
      if (!profile.householdId) reject('Maak eerst een huishouden aan.');
      const house = db.collection('households').doc(profile.householdId);
      const members = (await tx.get(house)).data()?.members;
      if (members?.length !== 1 || members[0] !== user.uid) reject('Er is geen vrije plek.');
      if (input.email !== undefined && (!recipient || recipient.disabled || recipient.uid === user.uid)) return {};
      const id = digest(token);
      const invite = {householdId:house.id, sender:user.uid, recipient:recipient?.uid || null, expires:now.getTime()+week};
      tx.create(db.collection('householdInvites').doc(id), invite);
      if (recipient) tx.set(db.collection('accounts').doc(recipient.uid).collection('invitations').doc(house.id),
        {id, senderName:profile.displayName, expires:invite.expires});
      return recipient ? {} : {token};
    }
    if (action !== 'accept') reject('Onbekende actie.', 400);
    const byLink = typeof input.token === 'string' && /^[\w-]{43}$/.test(input.token);
    const id = byLink ? digest(input.token) : input.id;
    if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) reject('Deze uitnodiging is ongeldig.', 400);
    const ref = db.collection('householdInvites').doc(id);
    const invite = (await tx.get(ref)).data();
    if (!invite || invite.expires <= now.getTime() || (invite.recipient ? invite.recipient !== user.uid : !byLink))
      reject('Deze uitnodiging is verlopen of niet beschikbaar.', 403);
    if (profile.householdId) reject('Je bent al lid van een huishouden.');
    const house = db.collection('households').doc(invite.householdId);
    const members = (await tx.get(house)).data()?.members;
    if (members?.length !== 1 || members[0] !== invite.sender || members[0] === user.uid) reject('Deze plek is niet beschikbaar.');
    tx.update(house, {members:[...members,user.uid]});
    tx.create(house.collection('members').doc(user.uid), member('dara',house.id));
    tx.set(account, {...profile, householdId:house.id, role:'dara'});
    tx.delete(ref);
    if (invite.recipient) tx.delete(account.collection('invitations').doc(house.id));
    return {householdId:house.id};
  });
}
