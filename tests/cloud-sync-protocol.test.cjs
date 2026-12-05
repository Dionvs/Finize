const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

(async()=>{
  const protocol = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'storage', 'sync-protocol.mjs')).href);
  const state = {meta:{revision:4175,updatedAt:'2026-08-11T18:56:02.952Z',updatedBy:'mobile'}};
  const documentData = {syncVersion:7,state};

  assert.equal(protocol.cloudDocumentVersion({}),0,'oude documenten starten veilig op cloudversie 0');
  assert.equal(protocol.cloudDocumentVersion(documentData),7);
  assert.equal(protocol.cloudStateSignature(state),'4175|2026-08-11T18:56:02.952Z|mobile');
  assert.equal(protocol.assertCloudBase(documentData,7,protocol.cloudStateSignature(state)),7);
  assert.equal(protocol.isStaleCloudSnapshot({...documentData,syncVersion:6},7,protocol.cloudStateSignature(state)),true,'een vertraagde lagere cloudversie moet worden genegeerd');
  assert.equal(protocol.isStaleCloudSnapshot(documentData,7,protocol.cloudStateSignature(state)),false,'de bevestigde snapshot blijft geldig');
  assert.equal(protocol.isStaleCloudSnapshot({...documentData,state:{meta:{...state.meta,updatedBy:'oud'}}},7,protocol.cloudStateSignature(state)),true,'dezelfde versie met andere inhoud mag niet terugrollen');
  assert.equal(protocol.isStaleCloudSnapshot({...documentData,syncVersion:8},7,protocol.cloudStateSignature(state)),false,'een werkelijk nieuwere cloudversie blijft geldig');

  assert.throws(
    ()=>protocol.assertCloudBase({...documentData,syncVersion:8},7,protocol.cloudStateSignature(state)),
    error=>error.code===protocol.CLOUD_CONFLICT_CODE,
    'een nieuwere serverversie moet de lokale write blokkeren'
  );

  const base = {
    meta:{revision:10,updatedAt:'oud',updatedBy:'mobiel'},
    incomeDefaultsHistory:{dion:[{id:'loon-dion',salary:2953}],dara:[{id:'loon-dara',salary:3250}]},
    voorkeur:{thema:'licht'}
  };
  const local = structuredClone(base);
  local.meta={revision:11,updatedAt:'lokaal',updatedBy:'laptop'};
  local.incomeDefaultsHistory.dion[0].salary=2344;
  const remote = structuredClone(base);
  remote.meta={revision:12,updatedAt:'cloud',updatedBy:'mobiel'};
  remote.voorkeur.thema='donker';
  const rebased = protocol.rebaseLocalChanges(base,local,remote);
  assert.equal(rebased.incomeDefaultsHistory.dion[0].salary,2344,'de zojuist gewijzigde lokale waarde mag niet terugvallen');
  assert.equal(rebased.incomeDefaultsHistory.dara[0].salary,3250,'onaangeraakte waarden blijven uit de cloud komen');
  assert.equal(rebased.voorkeur.thema,'donker','een gelijktijdige wijziging op een ander cloudveld blijft behouden');

  const financialBase={meta:{revision:1,updatedBy:'basis'},transactions:[{id:'one',amount:10}]};
  const financialLocal={meta:{revision:2,updatedBy:'lokaal'},transactions:[{id:'one',amount:20},{id:'two',amount:35}]};
  const financialRemote={meta:{revision:2,updatedBy:'cloud'},transactions:[...financialBase.transactions,{id:'three',amount:45}]};
  assert.deepEqual(protocol.rebaseLocalChanges(financialBase,financialLocal,financialRemote,true).transactions,
    [{id:'one',amount:20},{id:'three',amount:45},{id:'two',amount:35}]);
  for(const transactions of [[{id:'one',amount:30}],[],[{id:'one',amount:10},{id:'two',amount:50}]]){
    assert.throws(()=>protocol.rebaseLocalChanges(financialBase,financialLocal,{...financialRemote,transactions},true),
      {code:protocol.CLOUD_CONFLICT_CODE});
  }

  const fixedBase = {
    recurringFixedExpenses:{voor:[{id:'huur',distributionMode:'income-ratio',amountHistory:[{id:'huur-2026',effectiveFrom:'2026-01-01',amount:900}],monthOverrides:{}}]}
  };
  const fixedLocal = structuredClone(fixedBase);
  fixedLocal.recurringFixedExpenses.voor[0].distributionMode='equal';
  const fixedRemote = structuredClone(fixedBase);
  fixedRemote.recurringFixedExpenses.voor[0].monthOverrides['2026-09']=925;
  const fixedRebased = protocol.rebaseLocalChanges(fixedBase,fixedLocal,fixedRemote);
  assert.equal(fixedRebased.recurringFixedExpenses.voor[0].distributionMode,'equal','de mobiele verdelingskeuze blijft bij conflictherstel behouden');
  assert.equal(fixedRebased.recurringFixedExpenses.voor[0].monthOverrides['2026-09'],925,'een gelijktijdige maanduitzondering uit de cloud blijft behouden');
  assert.deepEqual(fixedRebased.recurringFixedExpenses.voor[0].amountHistory,fixedBase.recurringFixedExpenses.voor[0].amountHistory,'bedragshistorie blijft intact');

  const goalsBase = {
    spaardoelen:{gezamenlijk:[
      {id:'goal-a',naam:'Buffer',afbeelding:'goal-image:goal-a',subdoelen:[{id:'child-a',naam:'Laptop',doelbedrag:1000}]},
      {id:'goal-b',naam:'Vakantie',subdoelen:[]}
    ]},
    spaardoelGeschiedenis:{'gezamenlijk:2026-08':{id:'gezamenlijk:2026-08',eigenaar:'gezamenlijk',transacties:[{id:'saving-a',doelId:'goal-a',bedrag:50}]}}
  };
  const goalsLocal = structuredClone(goalsBase);
  goalsLocal.spaardoelen.gezamenlijk.reverse();
  goalsLocal.spaardoelen.gezamenlijk[1].subdoelen[0].naam='Nieuwe laptop';
  const goalsRemote = structuredClone(goalsBase);
  goalsRemote.spaardoelen.gezamenlijk[0].naam='Noodbuffer';
  goalsRemote.spaardoelGeschiedenis['gezamenlijk:2026-08'].transacties[0].bedrag=75;
  const goalsRebased = protocol.rebaseLocalChanges(goalsBase,goalsLocal,goalsRemote);
  assert.deepEqual(goalsRebased.spaardoelen.gezamenlijk.map(goal=>goal.id),['goal-b','goal-a'],'een lokale doelvolgorde blijft behouden tijdens conflictherstel');
  assert.equal(goalsRebased.spaardoelen.gezamenlijk[1].naam,'Noodbuffer','een gelijktijdig gewijzigd doelveld uit de cloud blijft behouden');
  assert.equal(goalsRebased.spaardoelen.gezamenlijk[1].afbeelding,'goal-image:goal-a','afbeeldingsreferenties blijven intact');
  assert.equal(goalsRebased.spaardoelen.gezamenlijk[1].subdoelen[0].naam,'Nieuwe laptop','lokale subdoelwijzigingen blijven per ID behouden');
  assert.equal(goalsRebased.spaardoelGeschiedenis['gezamenlijk:2026-08'].transacties[0].bedrag,75,'gelijktijdige spaargeschiedenis blijft per transactie-ID behouden');

  const inconsistentIncome = {
    incomeDefaultsHistory:{dion:[{effectiveFrom:'2026-08',salary:2020}],dara:[]},
    monthlyIncome:{'2026-08':{dion:2020}},
    monthlyIncomeOverrides:{'2026-08':{dion:2629,dara:3250}}
  };
  assert.equal(protocol.removeStaleIncomeOverrides(inconsistentIncome),true);
  assert.equal(Object.prototype.hasOwnProperty.call(inconsistentIncome.monthlyIncomeOverrides['2026-08'],'dion'),false,'oude maandafwijking mag een nieuw standaardinkomen niet overschrijven');
  assert.equal(inconsistentIncome.monthlyIncomeOverrides['2026-08'].dara,3250,'niet-aantoonbaar verouderde afwijkingen blijven behouden');
  assert.throws(
    ()=>protocol.assertCloudBase({...documentData,state:{meta:{...state.meta,updatedBy:'laptop'}}},7,protocol.cloudStateSignature(state)),
    error=>error.code===protocol.CLOUD_CONFLICT_CODE,
    'ook een write van een oude app zonder versieverhoging moet worden herkend'
  );

  const runtime = fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'runtime.js'),'utf8');
  const rules = fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'),'utf8');
  assert.match(runtime,/firestore\.runTransaction/,'cloudwrites moeten via een servertransactie lopen');
  assert.match(runtime,/assertCloudBase\(currentData, expectedVersion, expectedSignature\)/);
  assert.doesNotMatch(runtime,/transaction\.set\([\s\S]*?\{merge\s*:\s*true\}/,'het volledige state-document moet worden vervangen zodat verwijderde velden ook echt uit Firestore verdwijnen');
  assert.doesNotMatch(runtime,/remoteRevision\s*<=\s*localRevision/,'apparaat-lokale revisions mogen clouddata niet meer blokkeren');
  assert.doesNotMatch(runtime,/btnUploadCloud|Lokale stand naar cloud zetten/,'een lokale stand mag niet handmatig over de cloud worden gezet');
  assert.match(runtime,/Cloudstand opnieuw laden/);
  assert.match(runtime,/rebasePendingOntoRemote\(documentData, normalizedRemote\)/);
  assert.match(runtime,/rebaseLocalChanges\(base,localSnapshot,normalizedRemote,recovery\)/);
  assert.match(runtime,/async restoreBackup\(restoredState, backupReason\)/);
  assert.match(runtime,/const saved = await this\.saveNow\(restored\)/,'een back-up moet eerst door Firestore worden bevestigd');
  assert.match(runtime,/this\.writeInFlight = true;[\s\S]*const saved = await this\.saveNow\(restored\)/,'tijdens herstel mag een tussentijdse snapshot de schermstand niet vervangen');
  assert.match(runtime,/isStaleCloudSnapshot/,'vertraagde lagere snapshots moeten worden geweigerd');
  assert.match(runtime,/await this\.acceptRemote\(\{/,'pas daarna mag de herstelde back-up de schermstand worden');
  assert.match(runtime,/await CloudAdapter\.restoreBackup\(migratedImport/);
  assert.match(rules,/request\.resource\.data\.syncVersion\s*==\s*resource\.data\.syncVersion\s*\+\s*1/);

  console.log('Cloud-sync protocol blokkeert verouderde writes.');
})().catch(error=>{
  console.error(error);
  process.exit(1);
});
