const {test}=require('node:test'),assert=require('node:assert/strict');
const {state,row,materialize,copy}=require('./helpers/package5-fixture.cjs');
const {selectDailyLiquidity,buildLiquidityInput,projectDailyLiquidity,liquidityRequiredMonths}=require('../src/core/daily-liquidity.mjs');
const {prepareBalanceCheckpoint,applyBalanceCheckpoint}=require('../src/core/balance-checkpoints.mjs');
const {applyAccountProfileCommand}=require('../src/core/account-profiles.mjs');
const {liquidityBuffer,budgetBeforeIncome}=require('../src/core/liquidity-settings.mjs');
const {financialForecastForMonth}=require('../src/core/transaction-engine.mjs');
const {encodeCloudState,decodeCloudState,cloudStateManifest}=require('../src/storage/cloud-chunks.mjs');
const {rebaseLocalChanges}=require('../src/storage/sync-protocol.mjs');
const {workspaceNeedsFullHistory}=require('../src/storage/period-workspace.mjs');
const scope=s=>({householdId:'legacy',accountProfiles:s.accountProfiles});
let seq=0;
function checkpoint(s,amountCents=50000,date='2026-10-10',accountProfileId='joint'){
 const options={scope:scope(s),today:'2027-12-31'},command={operationId:'cp-'+(++seq),createdAt:'2026-10-14T12:00:00Z',accountProfileId,amountCents,asOfDate:date,note:''};
 const preview=prepareBalanceCheckpoint(s,command,options);applyBalanceCheckpoint(s,{...command,confirmed:true,previewSignature:preview.previewSignature},options);
}
function setup(){const s=state();s.budgetDefaultsHistory.gezamenlijk=[];s.incomeDefaultsHistory={dion:[{effectiveFrom:'0000-01',salary:0}],dara:[{effectiveFrom:'0000-01',salary:0}]};s.accountProfiles[0].name='Gezamenlijk';s.accountProfiles[0].accountType='payment';s.accountProfiles[0].liquidity={version:1,primaryForOwner:true,bufferCents:0,salaryDays:{}};checkpoint(s);return s;}
function source(s,{id='tx-'+(++seq),date='2026-10-11',amount=-100,type='uitgave',extra={},account={}}={}){
 const r=row(id,type,amount,extra);r.bankOriginal.currency='EUR';r.bankOriginal.bankDate=date;r.processing.processingDate=date;
 const batch=materialize(s,[r],id+'-batch',account);return {batch,header:s.transactions.find(tx=>tx.recordRole==='bank-source'&&tx.importBatchId===batch.id)};
}
const project=(s,options={})=>selectDailyLiquidity(s,{accountProfileId:'joint',asOfDate:'2026-10-10',endDate:'2026-10-20',scope:scope(s),...options});
function salary(s,person='dion',amount=2500,day=25){s.incomeDefaultsHistory[person]=[{effectiveFrom:'0000-01',salary:amount}];if(day)s.accountProfiles[0].liquidity.salaryDays[person]=day;}
function fixed(s,extra={}){s.recurringFixedExpenses=[{id:'fixed',naam:'Vaste last',categorie:'Wonen',bedrag:100,financialFor:'gezamenlijk',rekening:'gezamenlijk',begindatum:'2026-01-01',afschrijfdatum:'2026-01-15',actief:true,frequentieAantal:1,frequentieEenheid:'maanden',...extra}];}
function budget(s,amount=500){s.budgetDefaultsHistory.gezamenlijk=[{effectiveFrom:'0000-01',rows:[{id:'food',post:'Kleding',bedrag:amount}]}];}
test('budget before income saves month history atomically and validates the account next-month budget',async()=>{
 const s=setup();budget(s,500);let seq=0;
 const save=(month,amount)=>applyAccountProfileCommand(s,{type:'liquidity-settings',id:'joint',expectedProfile:copy(s.accountProfiles[0]),operationId:'early-'+(++seq),createdAt:'2026-11-13T12:00:00Z',month,values:{...s.accountProfiles[0].liquidity,budgetBeforeIncomeCents:amount}});
 assert.equal(budgetBeforeIncome(s.accountProfiles[0],'2026-10'),0);
 save('2026-10',10001);save('2026-11',30000);
 assert.equal(budgetBeforeIncome(s.accountProfiles[0],'2026-10'),10001);
 assert.equal(budgetBeforeIncome(s.accountProfiles[0],'2026-11'),30000);
 assert.equal(budgetBeforeIncome(s.accountProfiles[0],'2027-01'),30000);
 const encoded=await encodeCloudState(s,'early-budget');encoded.descriptor.complete=true;
 const restored=await decodeCloudState(cloudStateManifest(encoded.descriptor,{syncVersion:1,commitId:'early-budget'}),encoded.descriptor,encoded.chunks);
 assert.deepEqual(restored.accountProfiles,s.accountProfiles);
 const before=copy(s);
 for(const amount of [-1,1.5,50001]){assert.throws(()=>save('2026-11',amount),{code:'invalid-budget-before-income'});assert.deepEqual(s,before);}
 s.monthlyBudgets={'2026-12':{gezamenlijkVariabel:[{id:'food',post:'Kleding',bedrag:200}]}};
 assert.throws(()=>save('2026-11',30000),/hoger dan.*200,00/);
 save('2026-11',0);assert.equal(budgetBeforeIncome(s.accountProfiles[0],'2026-10'),10001);assert.equal(budgetBeforeIncome(s.accountProfiles[0],'2027-01'),0);
});
const banks=p=>p.events.filter(e=>e.type==='bank');
const activePlans=p=>p.events.filter(e=>e.status==='planned');
test('P2 01 saldo 500 min afschrijving 400 plus latere ontvangst 200 geeft minimum 100',()=>{
 const s=setup();source(s,{amount:-400});source(s,{amount:200,type:'overige-inkomsten',date:'2026-10-15'});const p=project(s);
 assert.equal(p.minimumBalanceCents,10000);assert.equal(p.minimumDate,'2026-10-11');assert.equal(p.days.at(-1).expectedBalanceCents,30000);assert.equal(p.freeAfterObligationsCents,10000);
});
test('P2 02 P1 stand op berekendatum telt eerdere mutaties niet opnieuw en houdt gekozen ijkpunt vast',()=>{
 const s=setup();source(s,{amount:-100,date:'2026-10-10'});source(s,{amount:-50,date:'2026-10-11'});checkpoint(s,99900,'2026-10-18');const p=project(s,{asOfDate:'2026-10-12'});
 assert.equal(p.opening.balanceCents,45000);assert.equal(p.days.at(-1).expectedBalanceCents,45000);assert.equal(banks(p).length,0);
});
test('P2 03 bron met meerdere splits telt eenmaal',()=>{
 const s=setup();source(s,{amount:-300,extra:{splits:[1,2,3].map(n=>({id:'s'+n,amount:100,category:'Kleding',budgetOwner:'gezamenlijk',transactionType:'uitgave',include:true}))}});const p=project(s);assert.equal(banks(p).length,1);assert.equal(p.minimumBalanceCents,20000);
});
test('P2 04/05 Nakijken telt voorlopig en latere goedkeuring verandert bedrag niet',()=>{
 const s=setup(),{header}=source(s);header.processingStatus='nakijken';header.approvalSource='';const a=project(s);header.processingStatus='goedgekeurd';header.approvalSource='manual';const b=project(s);
 assert.equal(a.minimumBalanceCents,b.minimumBalanceCents);assert.equal(a.status,'provisional');assert.equal(a.freeAfterObligationsCents,null);assert.equal(b.status,'projected');
});
test('P2 06 geen ijkpunt betekent onbekend zonder fictieve nul',()=>{const s=setup();delete s.balanceCheckpoints;const p=project(s);assert.equal(p.minimumBalanceCents,null);assert.equal(p.indicativeFreeAfterObligationsCents,null);assert.deepEqual(p.days,[]);});
test('P2 07 salaris 2500 en werkelijke ontvangst 2530 is één fysieke ontvangst',()=>{
 const s=setup();salary(s);source(s,{type:'salaris',amount:2530,date:'2026-10-16',extra:{salaryPersonId:'dion',budgetOwner:'dion'}});const p=project(s,{endDate:'2026-10-30'});
 assert.equal(p.days.at(-1).expectedBalanceCents,303000);assert.equal(p.events.find(e=>e.type==='salary').status,'replaced');assert.equal(banks(p).length,1);
});
test('P2 08 bonus blijft apart van salaris',()=>{const s=setup();salary(s);source(s,{type:'vakantiegeld',amount:200,date:'2026-10-16',extra:{budgetOwner:'dion'}});const p=project(s,{endDate:'2026-10-30'});assert.equal(p.days.at(-1).expectedBalanceCents,320000);assert.equal(activePlans(p).filter(e=>e.type==='salary').length,1);});
test('P2 09 daadwerkelijke ontvangst vóór ijkpunt onderdrukt toekomstplan',()=>{const s=setup();salary(s);source(s,{type:'salaris',amount:2530,date:'2026-10-09',extra:{salaryPersonId:'dion',budgetOwner:'dion'}});const p=project(s,{endDate:'2026-10-30'});assert.equal(p.days.at(-1).expectedBalanceCents,50000);assert.equal(p.events.find(e=>e.type==='salary').status,'replaced');});
test('P2 10 vaste last 100 werkelijk 105 wordt niet dubbel afgetrokken',()=>{const s=setup();fixed(s);source(s,{type:'vaste-last',amount:-105,extra:{fixedExpenseId:'fixed',fixedOccurrenceId:'fixed:2026-10-01',fixedOccurrenceMonth:'2026-10'}});const p=project(s);assert.equal(p.days.at(-1).expectedBalanceCents,39500);assert.equal(p.events.find(e=>e.type==='fixed').status,'replaced');});
test('P2 11 meerdere actuals vervangen één vaste occurrence',()=>{const s=setup();fixed(s);for(const amount of [-60,-45])source(s,{type:'vaste-last',amount,extra:{fixedExpenseId:'fixed',fixedOccurrenceId:'fixed:2026-10-01',fixedOccurrenceMonth:'2026-10'}});const p=project(s);assert.equal(p.minimumBalanceCents,39500);assert.equal(p.events.find(e=>e.type==='fixed').replacedBy.length,2);});
test('P2 12 historie salaris en expliciete nul',()=>{const s=setup();salary(s);s.incomeDefaultsHistory.dion.push({effectiveFrom:'2026-11',salary:2600});let p=project(s,{endDate:'2026-11-30'});assert.deepEqual(p.events.filter(e=>e.type==='salary').map(e=>e.amountCents),[250000,260000]);s.monthlyIncomeOverrides={'2026-10':{dion:0}};p=project(s,{endDate:'2026-10-30'});assert.equal(p.events.filter(e=>e.type==='salary').length,0);});
test('P2 13 onbekende betaaldagen niet gegokt; legacy beginsalarisdatum geen betaaldag',()=>{const s=setup();salary(s,'dion',2500,null);s.recurringIncomeSources=[{id:'old',legacyKind:'salary',eigenaar:'dion',begindatum:'2026-01-01',bedrag:2500}];const p=project(s);const e=p.events.find(e=>e.type==='salary');assert.equal(e.date,null);assert.equal(p.days.at(-1).expectedBalanceCents,50000);assert.equal(p.freeAfterObligationsCents,null);});
test('P2 14 refund volgt bankdatum ongeacht historische correctiemaand',()=>{const s=setup();budget(s,0);source(s,{type:'terugbetaling',amount:50,date:'2026-10-15',extra:{refundMonth:'2026-09',refundCategory:'Kleding'}});const p=project(s);assert.equal(banks(p).length,1);assert.equal(p.days.at(-1).expectedBalanceCents,55000);});
test('P2 15/16 budget 500 besteed 150 reserveert eenmaal 350',()=>{const s=setup();budget(s);source(s,{amount:-150,date:'2026-10-09'});const p=project(s,{endDate:'2026-10-31'});assert.equal(p.reservedCents,35000);assert.equal(p.days.at(-1).expectedBalanceCents,15000);assert.equal(p.freeAfterObligationsCents,15000);});
test('P2 17 exacte centverdeling blijft gelijk aan reservering',()=>{const s=setup();budget(s,350.03);const p=project(s,{endDate:'2026-10-31'});assert.equal(p.days.reduce((n,d)=>n+d.estimatedBudgetCents,0),35003);assert.equal(p.reservedCents,35003);assert.equal(p.events.filter(e=>e.type==='bank').length,0);});
test('P2 18 concrete bankbetaling consumeert budget, geen tweede reservering',()=>{const s=setup();budget(s);source(s,{amount:-150,date:'2026-10-15'});const p=project(s,{endDate:'2026-10-31'});assert.equal(p.reservedCents,35000);assert.equal(p.days.at(-1).expectedBalanceCents,0);assert.equal(p.freeAfterObligationsCents,0);});
test('P2 18b concrete planning met expliciete budgetreserveringslink telt eenmaal',()=>{const s=setup();budget(s);const input=buildLiquidityInput(s,{accountProfileId:'joint',asOfDate:'2026-10-10',endDate:'2026-10-31',scope:scope(s)});input.events.push({id:'concrete',accountProfileId:'joint',date:'2026-10-15',amountCents:-15000,type:'expense',status:'planned',reservationId:input.reservations[0].id});const p=projectDailyLiquidity(input);assert.equal(p.reservedCents,35000);assert.equal(p.days.at(-1).expectedBalanceCents,0);});
test('P2 19 spaarstreven is alleen informatie',()=>{const s=setup();const a=project(s);s.planning.spaarpotDezeMaand=400;const b=project(s);assert.equal(a.savingsGoalCents,25000);assert.equal(b.savingsGoalCents,40000);assert.equal(a.freeAfterObligationsCents,b.freeAfterObligationsCents);assert.equal(b.minimumBalanceCents,50000);});
test('P2 20 werkelijke spaaroverboeking en ledger tellen niet dubbel',()=>{const s=setup();source(s,{type:'naar-spaarrekening',amount:-200,extra:{savingsGoalId:'goal'}});const p=project(s);assert.equal(p.minimumBalanceCents,30000);assert.equal(banks(p).length,1);});
test('P2 21/34/36 geen mutaties en dezelfde maanduitkomsten en zakgeld',()=>{const s=setup();salary(s);fixed(s);budget(s);source(s,{type:'naar-spaarrekening',amount:-20,extra:{savingsGoalId:'goal'}});const before=copy(s),monthly=financialForecastForMonth(s,'2026-10');project(s);assert.deepEqual(s,before);assert.deepEqual(financialForecastForMonth(s,'2026-10'),monthly);});
test('P2 22/23 horizon vóór eerste van twee salarissen en ontvangst uitgesloten',()=>{const s=setup();salary(s,'dion',2500,25);salary(s,'dara',2000,22);const p=project(s,{endDate:undefined});assert.equal(p.horizon.endDate,'2026-10-21');assert.equal(p.horizon.receiptDate,'2026-10-22');assert.equal(p.minimumBalanceCents,50000);assert.equal(p.days.at(-1).cashBalanceCents,50000);});
test('P2 24 persoonlijke rekening kiest geplande fysieke ontvangst',()=>{const s=setup();s.accountProfiles.push({id:'personal',accountOwner:'dion',accountType:'payment'});checkpoint(s,10000,'2026-10-10','personal');s.internalTransfers=[{id:'allowance',status:'gepland',sourceAccountProfileId:'joint',targetAccountProfileId:'personal',plannedAmount:300,plannedDate:'2026-10-18'}];const p=project(s,{accountProfileId:'personal',endDate:undefined});assert.equal(p.horizon.endDate,'2026-10-17');assert.equal(p.bufferCents,0);});
test('P2 25 handmatige horizon neemt ontvangst op gekozen einddag mee',()=>{const s=setup();salary(s);const p=project(s,{endDate:'2026-10-25'});assert.equal(p.days.at(-1).cashBalanceCents,300000);assert.equal(p.horizon.kind,'manual');});
test('P2 26/27 buffer wordt eenmaal toegepast en persoonlijk standaard nul',()=>{const s=setup();delete s.accountProfiles[0].liquidity.bufferCents;const p=project(s);assert.equal(p.bufferCents,20000);assert.equal(p.freeAfterObligationsCents,30000);assert.equal(liquidityBuffer({accountOwner:'dion'}),0);assert.equal(liquidityBuffer({accountOwner:'gezamenlijk'}),0);});
test('P2 28 negatieve voorspelling en tekortdatum blijven naast vrij nul bestaan',()=>{const s=setup();source(s,{amount:-600});const p=project(s);assert.equal(p.minimumBalanceCents,-10000);assert.equal(p.firstShortfallDate,'2026-10-11');assert.equal(p.shortfallCents,10000);assert.equal(p.freeAfterObligationsCents,0);});
test('P2 29 ontbrekende essentiële datum reserveert last maar geeft geen definitieve vrijwaarde',()=>{const s=setup();fixed(s,{afschrijfdatum:''});const p=project(s);assert.equal(p.reservedCents,10000);assert.equal(p.freeAfterObligationsCents,null);assert.equal(p.indicativeFreeAfterObligationsCents,40000);assert.equal(p.status,'incomplete');});
test('P2 30 jaarwisseling en schrikkeldag en maandbudgetidentiteiten',()=>{const s=setup();s.balanceCheckpoints=[];checkpoint(s,100000,'2024-02-27');salary(s,'dion',1000,31);let p=project(s,{asOfDate:'2024-02-27',endDate:undefined});assert.equal(p.horizon.receiptDate,'2024-02-29');assert.equal(p.horizon.endDate,'2024-02-28');budget(s,100);p=project(s,{asOfDate:'2026-12-30',endDate:'2027-01-02'});assert.deepEqual(p.reservations.map(r=>r.month),['2026-12','2027-01']);assert.equal(new Set(p.reservations.map(r=>r.id)).size,2);assert.equal(p.days.length,4);});
test('P2 29b onbekende horizon geeft geen fictieve stand of definitieve vrijwaarde',()=>{const s=setup();const p=project(s,{endDate:undefined});assert.equal(p.horizon.endDate,null);assert.equal(p.minimumBalanceCents,null);assert.equal(p.freeAfterObligationsCents,null);});
test('P2 29c ontbrekende opslagperiode maakt start onbekend',()=>{const s=setup();s.__finizePartialHistory=true;s.verifiedPeriods=[];s.__finizePeriodContext={periods:[]};const p=project(s,{asOfDate:'2026-10-11'});assert.equal(p.opening.balanceCents,null);assert.equal(p.minimumBalanceCents,null);});
test('P2 33 buffers en betaaldagen via profielcommand behouden ijkpunten en financiële data',()=>{const s=setup(),before=copy(s);applyAccountProfileCommand(s,{type:'liquidity-settings',id:'joint',expectedProfile:copy(s.accountProfiles[0]),operationId:'settings',createdAt:'2026-10-14T12:00:00Z',values:{primaryForOwner:true,bufferCents:20000,salaryDays:{dion:25,dara:27}}});assert.deepEqual(s.balanceCheckpoints,before.balanceCheckpoints);assert.deepEqual(s.transactions,before.transactions);assert.equal(s.accountProfiles[0].liquidity.salaryDays.dara,27);assert.equal(workspaceNeedsFullHistory(before,s),false);});
test('P2 31 instellingen overleven cloudcodec en rebase',async()=>{const s=setup(),local=copy(s),remote=copy(s);local.accountProfiles[0].liquidity.salaryDays={dion:25};remote.planning.spaarpotDezeMaand=100;const encoded=await encodeCloudState(local,'p2');const descriptor={...encoded.descriptor,complete:true};const decoded=await decodeCloudState(cloudStateManifest(descriptor,{syncVersion:1,commitId:'p2'}),descriptor,encoded.chunks);assert.deepEqual(decoded.accountProfiles,local.accountProfiles);const result=rebaseLocalChanges(s,local,remote);assert.deepEqual(result.accountProfiles[0].liquidity.salaryDays,{dion:25});});
test('P2 32 ongeldige of verouderde instellingen veroorzaken geen gedeeltelijke mutatie',()=>{const s=setup(),before=copy(s),command={type:'liquidity-settings',id:'joint',expectedProfile:copy(s.accountProfiles[0]),operationId:'bad',createdAt:'2026-10-14T12:00:00Z',values:{primaryForOwner:true,bufferCents:1.5,salaryDays:{dion:25}}};assert.throws(()=>applyAccountProfileCommand(s,command),{code:'invalid-liquidity-settings'});assert.deepEqual(s,before);command.values.bufferCents=20000;command.expectedProfile.name='stale';assert.throws(()=>applyAccountProfileCommand(s,command),{code:'account-profile-conflict'});assert.deepEqual(s,before);});
test('P2 extra twee fysieke overboekingszijden netto nul en geen huishoudinkomen',()=>{const s=setup();s.accountProfiles.push({id:'saving',accountOwner:'gezamenlijk',accountType:'savings'});checkpoint(s,0,'2026-10-10','saving');s.internalTransfers=[{id:'save',status:'gepland',sourceAccountProfileId:'joint',targetAccountProfileId:'saving',plannedDate:'2026-10-15',plannedAmount:100}];const a=project(s),b=project(s,{accountProfileId:'saving'});assert.equal(a.days.at(-1).cashBalanceCents,40000);assert.equal(b.days.at(-1).cashBalanceCents,10000);assert.equal(financialForecastForMonth(s,'2026-10').household.income,0);});
test('P2 extra eigenaarlabels en ongedateerd spaarstreven zijn geen geplande afschrijving',()=>{const s=setup();s.internalTransfers=[{id:'save',type:'gezamenlijk-sparen',status:'nog-te-verwerken',sourceAccount:'gezamenlijk',targetAccount:'',calculatedAmount:250,month:'2026-10',date:''}];const p=project(s);assert.equal(p.minimumBalanceCents,50000);assert.equal(p.reservedCents,0);assert(p.events.some(e=>e.status==='unresolved'));});
test('P2 extra Niet meetellen behoudt kasimpact',()=>{const s=setup();source(s,{type:'niet-meetellen',extra:{include:false}});const p=project(s);assert.equal(p.minimumBalanceCents,40000);});
test('P2 extra geen gok op gelijk bedrag of beschrijving',()=>{const s=setup();fixed(s);source(s,{amount:-100});const p=project(s);assert.equal(p.minimumBalanceCents,30000);assert.equal(p.events.find(e=>e.type==='fixed').status,'planned');});
test('P2 extra vereiste maanden omvatten P1 en horizon',()=>{const s=setup();assert.deepEqual(liquidityRequiredMonths(s,{accountProfileId:'joint',asOfDate:'2026-11-01',endDate:'2027-01-01',scope:scope(s)}),['2026-10','2026-11','2026-12','2027-01']);});
test('P2 budget wordt volledig gereserveerd vóór een latere ontvangst',()=>{const s=setup();budget(s,400);source(s,{type:'overige-inkomsten',amount:500,date:'2026-10-12'});const p=project(s);assert.equal(p.minimumAfterReservationsCents,10000);assert.equal(p.freeAfterObligationsCents,10000);assert.equal(p.minimumBalanceCents,48095);assert.equal(p.reservedCents,40000);});
test('P2 bron met toekomstige concrete uitgave buiten horizon verlaagt reservering niet',()=>{const s=setup();budget(s);source(s,{amount:-150,date:'2026-10-25'});const p=project(s);assert.equal(p.reservedCents,50000);assert.equal(banks(p).length,0);});
test('P2 bestaande primaire rekening is expliciete koppeling; nooit eerste profiel kiezen',()=>{const s=setup();fixed(s);budget(s);s.accountProfiles.push({id:'second',accountOwner:'gezamenlijk',accountType:'payment'});s.accountProfiles.reverse();const p=project(s);assert.equal(p.events.find(e=>e.type==='fixed').accountProfileId,'joint');assert.equal(p.reservations[0].accountProfileId,'joint');delete s.accountProfiles.find(p=>p.id==='joint').liquidity;const unknown=project(s);assert.equal(unknown.freeAfterObligationsCents,null);assert(unknown.reasons.some(r=>r.code==='unresolved-budget-account'));});
test('P2 dubbele primaire rekening of salarisontvangst blokkeert atomair',()=>{const s=setup();salary(s);s.accountProfiles.push({id:'second',name:'Tweede',accountOwner:'gezamenlijk',accountType:'payment',identifier:'legacy-second'});const before=copy(s),command={type:'liquidity-settings',id:'second',expectedProfile:copy(s.accountProfiles[1]),operationId:'duplicate',createdAt:'2026-10-14T12:00:00Z',values:{primaryForOwner:true,bufferCents:20000,salaryDays:{}}};assert.throws(()=>applyAccountProfileCommand(s,command),{code:'invalid-liquidity-settings'});command.values={primaryForOwner:false,bufferCents:0,salaryDays:{dion:27}};assert.throws(()=>applyAccountProfileCommand(s,command),{code:'invalid-liquidity-settings'});assert.deepEqual(s,before);});
test('P2 gelijktijdige salarisinstelling op twee verschillende profielen geeft syncconflict',()=>{const s=setup();s.accountProfiles.push({id:'second',name:'Tweede',accountOwner:'dion',accountType:'payment',identifier:'legacy-second'});const local=copy(s),remote=copy(s);local.accountProfiles[0].liquidity.salaryDays.dion=25;remote.accountProfiles[1].liquidity={version:1,primaryForOwner:false,bufferCents:0,salaryDays:{dion:25}};assert.throws(()=>rebaseLocalChanges(s,local,remote),{code:'finize/cloud-conflict'});});
test('P2 overige expliciete inkomensoccurrence wordt door bankontvangst vervangen',()=>{const s=setup();s.recurringIncomeSources=[{id:'rent',naam:'Huur',bedrag:200,begindatum:'2026-01-15',rekening:'gezamenlijk',planningProvenance:'versioned-properties',frequentieEenheid:'maanden'}];source(s,{type:'inkomen',amount:205,date:'2026-10-12',extra:{incomeSourceId:'rent',incomeOccurrenceId:'rent:2026-10-15'}});const p=project(s);assert.equal(p.days.at(-1).cashBalanceCents,70500);assert.equal(p.events.find(e=>e.type==='income').status,'replaced');});
test('P2 bronlink zonder inkomensoccurrence levert geen tweede onbewezen ontvangst',()=>{const s=setup();s.recurringIncomeSources=[{id:'rent',naam:'Huur',bedrag:200,begindatum:'2026-01-15',rekening:'gezamenlijk',planningProvenance:'versioned-properties',frequentieEenheid:'maanden'}];source(s,{type:'inkomen',amount:205,date:'2026-10-12',extra:{incomeSourceId:'rent'}});const p=project(s);assert.equal(p.days.at(-1).cashBalanceCents,70500);assert.equal(p.freeAfterObligationsCents,null);assert(p.reasons.some(r=>r.code==='ambiguous-income-occurrence'));});
test('P2 onbekende overige inkomensdatum verhoogt kaslijn niet',()=>{const s=setup();s.recurringIncomeSources=[{id:'rent',naam:'Huur',bedrag:200,begindatum:'2026-01-15',rekening:'gezamenlijk',frequentieEenheid:'maanden'}];const p=project(s);assert.equal(p.days.at(-1).cashBalanceCents,50000);assert.equal(p.events.find(e=>e.type==='income').date,null);});
test('P2 vaste actual vóór ijkpunt onderdrukt latere afschrijfdatum',()=>{const s=setup();fixed(s);source(s,{type:'vaste-last',amount:-105,date:'2026-10-09',extra:{fixedExpenseId:'fixed',fixedOccurrenceId:'fixed:2026-10-01',fixedOccurrenceMonth:'2026-10'}});const p=project(s);assert.equal(p.minimumBalanceCents,50000);assert.equal(p.events.find(e=>e.type==='fixed').status,'replaced');});
test('P2 afschrijfdatum behoudt maand en occurrence-identiteit',()=>{const s=setup();fixed(s,{begindatum:'2026-01-03',afschrijfdatum:'2026-01-18'});const p=project(s),e=p.events.find(e=>e.type==='fixed');assert.equal(e.occurrenceId,'fixed:2026-10-03');assert.equal(e.date,'2026-10-18');assert.equal(e.month,'2026-10');});
test('P2 dagelijkse reservering en verplichting gebruiken veilige gehele centen',()=>{const s=setup();const input=buildLiquidityInput(s,{accountProfileId:'joint',asOfDate:'2026-10-10',endDate:'2026-10-20',scope:scope(s)});input.events.push({id:'bad',amountCents:-1.5,date:'2026-10-12'});assert.throws(()=>projectDailyLiquidity(input),/centbedrag/);assert.throws(()=>project(s,{endDate:'2026-02-30'}),/geldige prognosedatums/);});
test('P2 spaarambitie gebruikt geïnjecteerde bestaande runtime-maandselector',()=>{const s=setup();s.planning.spaarpotDezeMaand=0;s.accountProfiles[0].accountOwner='dion';const p=project(s,{monthlyForecast:(state,month)=>{const result=financialForecastForMonth(state,month,{compatibilityIncome:{dion:200}});return result;}});assert.equal(p.savingsGoalCents,20000);});
test('P2 gezamenlijke horizon kiest salaris en geen eerdere interne ontvangst',()=>{const s=setup();salary(s);s.accountProfiles.push({id:'other',accountOwner:'dion',accountType:'payment'});s.internalTransfers=[{id:'back',status:'gepland',sourceAccountProfileId:'other',targetAccountProfileId:'joint',plannedAmount:300,plannedDate:'2026-10-18'}];assert.equal(project(s,{endDate:undefined}).horizon.endDate,'2026-10-24');});
test('P2 behouden handmatige salarislink voorkomt dubbel plan bij opnieuw Nakijken',()=>{const s=setup();salary(s);const {header}=source(s,{type:'salaris',amount:2530,date:'2026-10-16',extra:{salaryPersonId:'dion',budgetOwner:'dion'}});header.processingStatus='nakijken';header.approvalSource='';const a=project(s,{endDate:'2026-10-30'});assert.equal(a.days.at(-1).cashBalanceCents,303000);assert.equal(a.status,'provisional');header.processingStatus='goedgekeurd';header.approvalSource='manual';const b=project(s,{endDate:'2026-10-30'});assert.equal(a.days.at(-1).cashBalanceCents,b.days.at(-1).cashBalanceCents);});
test('P2 historische berekendatum gebruikt bewezen latere salarisdatum als horizon',()=>{const s=setup();salary(s);source(s,{type:'salaris',amount:2530,date:'2026-10-16',extra:{salaryPersonId:'dion',budgetOwner:'dion'}});const p=project(s,{endDate:undefined});assert.equal(p.horizon.receiptDate,'2026-10-16');assert.equal(p.horizon.endDate,'2026-10-15');assert.equal(p.minimumBalanceCents,50000);});
test('P2 bufferonderschrijding in verwachte daglijn en conservatieve reservering blijven onderscheiden',()=>{const s=setup();budget(s,400);s.accountProfiles[0].liquidity.bufferCents=20000;const p=project(s,{endDate:'2026-10-31'});assert.equal(p.firstBufferBreachDate,'2026-10-26');assert.equal(p.firstReservedBufferBreachDate,'2026-10-10');assert.equal(p.minimumBalanceCents,10000);assert.equal(p.freeAfterObligationsCents,0);});

test('F02 uses exactly three completed calendar months and regular budget expenses before first income',()=>{
 const {budgetBeforeIncomeProposal,budgetProposalMonths}=require('../src/core/daily-liquidity.mjs');
 const s=setup();budget(s,500);fixed(s);
 for(const [month,amount,day] of [['2026-09',50,5],['2026-10',100,10],['2026-11',150,15]]){
  source(s,{date:month+'-02',amount:-amount});
  source(s,{date:month+'-'+String(day).padStart(2,'0'),amount:2000,type:'salaris',extra:{salaryPersonId:'dion',budgetOwner:'dion'}});
  source(s,{date:month+'-20',amount:-300});
  source(s,{date:month+'-03',amount:-75,type:'vaste-last',extra:{fixedExpenseId:'fixed',fixedOccurrenceId:'fixed:'+month+'-01',fixedOccurrenceMonth:month}});
  source(s,{date:month+'-03',amount:-30,type:'naar-spaarrekening',extra:{savingsGoalId:'goal'}});
  source(s,{date:month+'-03',amount:-50,extra:{category:'Niet begroot'}});
 }
 source(s,{date:'2026-12-01',amount:-400});
 const p=s.accountProfiles[0],before=copy(s);
 const propose=()=>budgetBeforeIncomeProposal(s,p,'2026-12','2026-12-20',scope(s));
 assert.deepEqual(budgetProposalMonths('2026-12','2026-12-20'),['2026-09','2026-10','2026-11']);
 assert.deepEqual(budgetProposalMonths('2027-01','2026-12-20'),['2026-09','2026-10','2026-11']);
 assert.deepEqual(budgetProposalMonths('2026-01','2026-12-20'),['2025-10','2025-11','2025-12']);
 const result=propose();assert(result);assert.deepEqual(result.history.map(row=>row.amountCents),[5000,10000,15000]);assert.equal(result.averageCents,10000);assert.equal(result.proposedCents,10000);assert.equal(result.significant,true);assert.deepEqual(s,before);
 p.liquidity.budgetBeforeIncomeHistory=[{effectiveFrom:'2026-12',amountCents:7501}];assert.equal(propose().significant,false);
 p.liquidity.budgetBeforeIncomeHistory[0].amountCents=7500;assert.equal(propose().significant,true);
 p.liquidity.budgetBeforeIncomeHistory[0].amountCents=12500;assert.equal(propose().significant,true);
 s.monthlyBudgets={'2027-01':{gezamenlijkVariabel:[{id:'food',post:'Kleding',bedrag:80}]}};
 assert.equal(propose().proposedCents,8000);assert.equal(propose().averageCents,10000);
 s.__finizePartialHistory=true;s.verifiedPeriods=['2026-09','2026-11','2027-01'];assert.equal(propose(),null);
});
test('F02 does not invent a missing receipt or zero-spend history',()=>{
 const {budgetBeforeIncomeProposal}=require('../src/core/daily-liquidity.mjs');
 const s=setup();budget(s);
 for(const month of ['2026-09','2026-10','2026-11']){
  source(s,{date:month+'-05',amount:2000,type:'salaris',extra:{salaryPersonId:'dion',budgetOwner:'dion'}});
 }
 const propose=()=>budgetBeforeIncomeProposal(s,s.accountProfiles[0],'2026-12','2026-12-20',scope(s));
 assert.equal(propose(),null);
 for(const month of ['2026-09','2026-10','2026-11'])source(s,{date:month+'-02',amount:-100});
 assert.equal(propose().proposedCents,10000);
 const {header}=source(s,{date:'2026-11-03',amount:-20});header.processingStatus='nakijken';header.approvalSource='';
 assert.equal(propose(),null);
});
test('F02 personal allowance stops before first receipt; other accounts and receipt-day expenses are excluded',()=>{
 const {budgetBeforeIncomeProposal}=require('../src/core/daily-liquidity.mjs');
 const {markManualTransaction}=require('../src/core/transaction-model.mjs');
 const s=setup();const p={id:'personal',name:'Dion',accountType:'payment',accountOwner:'dion',liquidity:{version:1,primaryForOwner:true,bufferCents:0,salaryDays:{},allowanceDays:{dion:5}}};
 s.accountProfiles.push(p);s.budgetDefaultsHistory.dion=[{effectiveFrom:'0000-01',rows:[{id:'p-food',post:'Kleding',bedrag:300}]}];
 const add=(date,amount,type='uitgave',account=p,extra={})=>s.transactions.push(markManualTransaction({id:'manual-'+(++seq),date,amount,transactionType:type,accountProfileId:account.id,budgetOwner:'dion',category:'Kleding',...extra},account.accountOwner));
 for(const month of ['2026-09','2026-10','2026-11']){
  const day=month==='2026-09'?'01':'05';
  add(month+'-'+day,400,'maandelijkse-bijdrage',p,{accountDelta:400});
  add(month+'-'+day,200);
  add(month+'-20',2000,'salaris',p,{salaryPersonId:'dion'});
  if(day!=='01')add(month+'-02',90);
  add(month+'-02',200,'uitgave',s.accountProfiles[0]);
 }
 const result=budgetBeforeIncomeProposal(s,p,'2026-12','2026-12-20',scope(s));assert(result);
 assert.deepEqual(result.history.map(row=>row.amountCents),[0,9000,9000]);assert.equal(result.proposedCents,6000);
});
