# Finize V119-P4.1 en P4.2 — technische voorbereiding

Dit voorstel ligt voor afzonderlijke beoordeling. P3 levert herbruikbare bankbronrecords op via `selectStoredProviderBalance` en `selectMonthBoundaryBalance`. Actuele selecties geven bedrag in centen, brontype, observatie-ID, rekening en ophaaltijd terug. Historische selecties vereisen ook het geplande slot en de fysieke rekeningbinding. Een uitsluitend in de UI getoonde saldo-observatie voldoet pas als bron op het moment dat de bankbundel duurzaam is opgeslagen. P4 gebruikt de canonieke state en de bestaande berekeningen.

## P4.1 — Duurzame resultaten en werksets

Hergebruik `household-store.mjs`, `period-cache.mjs` en `period-workspace.mjs` waar hun bewijs de gevraagde bronset volledig afdekt. Neem in een ontwerpreview de volgende interfaces als uitgangspunt. De namen hieronder zijn voorstellen voor de nieuwe interfaces.

```ts
type ProjectionKey = {
  scope: BookScope
  accountProfileId: string
  month: Month
  kind: 'dashboard' | 'actuals' | 'liquidity' | 'month-recap' | 'savings-goal'
  variant: string // parameters zoals horizon, peildag of spaardoel-ID
}
type BookBasis = {
  schema: number
  storageRevision: number
  financialRevision: number
  canonicalSha256: string
  operationId: string
  migrationBinding: string
  financialEpoch?: string
}
type Dependency = {
  collection: CanonicalCollection
  filter: ScopedRecordKey | ScopedMonthRange | ScopedTimelineRange
  completenessProof: string
  records: Array<{ id: string, sha256: string }>
}
type Projection<Result> = {
  key: ProjectionKey
  basis: BookBasis
  projectionVersion: number
  calculationVersion: string
  dependencies: Dependency[]
  effectiveDay?: BankDay
  result: Result
  quality: 'verified' | 'provisional' | 'incomplete'
}
readProjection(key: ProjectionKey): Promise<ProjectionRead>
readWorkset(request: ScopedWorksetRequest, expectedBasis?: BookBasis): Promise<VerifiedWorkset>
saveProjection(projection: Projection<unknown>, expectedBasis: BookBasis): Promise<'stored' | 'retry'>
```

- Lees de geautoriseerde boekhead samen met de projectie in één readonly-transactie. Vergelijk scope, schema, migratiebinding, epoch, operatie-ID, versies en bewijs van de relevante records. Een lege maar geverifieerde periode is te onderscheiden van een ontbrekende periode. Ook gewijzigde selectiecriteria en nieuwe records in een eerder lege set moeten via bewijs van de volledige selectie zichtbaar worden.
- Bij een update schrijven financiële commit en getroffen projectiemarkeringen atomair binnen dezelfde database. Als iedere nieuwe head automatisch alle projecties ongeldig maakt, gaat het ontwerpdoel verloren. Bewijs per geraakte verzameling en bereik dat ongewijzigde projecties hun bronbasis nog dekken. P4.1 kan conservatief vallen op de headvergelijking bij onbekende legacy-wijzigingen en transities, met een gerichte rebuild waar de bronset aantoonbaar beschikbaar is. Bij corruptie, ontbrekende indexdekking of onbewezen migratiebasis volgt de bestaande gecontroleerde volledige route.
- Een zichtbare waarde kan bij een gewijzigde bronbasis als laatst berekend worden getoond, met bijbehorende actualisatiestatus. Financiële acties gebruiken bewezen gegevens. Een leeswerkset en een projectieresultaat kunnen nooit als volledige bankadministratie dienen voor normalisatie, cloudpublicatie, migratie of export. Houd die typen en entrypoints gescheiden.
- Geef de gekozen maand, boek en rekening de hoogste leesprioriteit na gebruikersacties. Geef verzoeken een context-ID en annuleer ze bij navigatie. Hergebruik voltooide resultaten bij gelijke sleutel en bewijs. Een verouderd resultaat mag geen nieuwe UI-stand schrijven. Laat onafhankelijke reads parallel lopen. Deel het achtergrondwerk op per rekening en maand en laat na een begrensd aantal voorgrondtaken een achtergrondtaak aan bod komen. Bewaar voortgang afleidbaar uit de bronrevisie, de bestaande outboxstukken en de projectiemarkeringen. Laat de bestaande financiële schrijver eigenaar van chronologische, afhankelijke commits.

### Bereik van invalidatie

| Bronwijziging | Gerichte invloed en stopvoorwaarde |
| --- | --- |
| Budgettijdlijn | Vergelijk de effectieve versies per eigenaar, rekening en categorie vanaf de wijzigingsmaand, tot de eerstvolgende afwijkende override of gelijk resultaat. Actuals blijven transactiegedreven. Herbereken maandbudget, budget-pot en eventuele uitgaande prognose die dat interval gebruikt. |
| Vaste last, betaaldag of herhaling | Huidige en toekomstige geraakte occurrences vanaf de effectieve ingangsmaand, inclusief bankkoppeling, verschoven betaaldatum of beëindiging. Eerdere occurrences behouden hun bronhistorie. |
| Salarismoment, zakgeld en verdeling | Per persoon of huishouden, fysieke rekening en dag. Invalideer zowel uitgaande als ontvangende werksets voor gekoppelde overboekingen, de horizon tot volgend inkomen en Budget vóór inkomen waar de eerste betaaldag wijzigt. Dagen buiten de werkelijke horizon slaan over. |
| Beginsaldo, bankwaarneming, dekking | Gebruik bron-ID, scope, bankdatum, ophaaltijd, saldo- en boundarytype, en het bereik vanaf het ijkpunt. Stop wanneer een onafhankelijk later ijkpunt de betreffende kasstroom opnieuw verankert. Nieuwe actuele waarneming raakt de actuele stand en vooruitblik, nooit het afzonderlijke maandgrensrecord. Bankdekking en verwerkingsstatus blijven afzonderlijke bronnen. |
| Transactie, interne overboeking of correctie | Oude én nieuwe boekingsmaand en administratieve maand, beide fysieke rekeningen van een overboeking, bron-ID en financiële effecten. Volg vaste-lastoccurrence, refundperiode, voorschot en doelkoppeling waar geraakt. Een record voor Nakijken kan de voorlopig getoonde kasstroom of overlap beïnvloeden zonder budgetverbruik of gerealiseerde inleg te verhogen. |
| Veilig te sparen, buffer en overlopende verplichting | Volg `selectMonthEndSavings`: huidige kasbasis, benodigde volgende maand, buffer, eerste inkomen, ongedateerde verplichtingen met deadline, budget-potten en bestaande spaarplanning. Gerichte ongeldigmaking aan beide zijden van een geraakte planningsgrens. |
| Spaardoel | Volg doel-ID, eventueel subdoel, spaarledger, brontransactie, bestaande verdeling en de inputperiode van de prognose. Betrokken prognoses worden herberekend zolang de gewijzigde aanname door hun horizon loopt. Gerealiseerde inleg blijft herleidbaar tot bestaande effecten. |
| Historische maandrecap | Gebruik de gekozen maand, voorafgaande drie vergelijkingsmaanden, doelhistorie, het duurzame bankgrensbewijs en de volgende maand voor benodigde ruimte. Houd feitelijke maandtotalen, bankgrensstand en vooruitblik afzonderlijk versiegebonden. |
| Meermaandse saldo- en liquiditeitsprognose | Gebruik expliciete begin- en einddatum, gecontroleerde opening, relevante tijdlijnsegmenten, periode-overloop, saldo-reset en beide zijden van interne betalingen. Bij tijdlijnwijziging invalideren uitsluitend horizons die gewijzigde bronnen kruisen. Een afhankelijk vervolg stopt zodra het grensresultaat en de resterende invoer gelijk zijn. |

Bij € 400 → € 450 in december blijft de wijziging beperkt tot de tijdlijn vanaf december. November en eerdere gerealiseerde bedragen, budgetlimieten en bankgrensstanden blijven gelijk. Januari krijgt voorrang zodra de gebruiker die maand opent. Een berekening waarvan de horizon november én december bevat kan afhankelijk zijn van de decemberbuffer of -begroting. Leg vóór implementatie vast of een gesloten novemberrecap het destijds opgeslagen decemberplan behoudt wanneer de huidige selector voor benodigde spaarruimte anders een latere wijziging aan december zou zien. Behoud de formule en leg die bronrevisie expliciet vast. Laat historiek zonder bewezen planbasis herkenbaar onvolledig.

De precieze gebruikersflow achter 4xT blijft open. De naam is ook bij P3 niet als afzonderlijke functie aangetroffen in de actuele bron- of productteksten. Leg bij de P4-beoordeling het bestaande scherm, de invoer, het rekenpad en de referentie-uitkomst vast voordat de bijbehorende selecties of schrijfroutes wijzigen. Neem dezelfde referentie op in grens- en tijdlijntests.

## P4.2 — Gerichte financiële operaties

Begin met één handmatige uitgave op een actieve rekening in een geverifieerde maand, zonder splitsing, overboeking, import, refund, voorschot, salaris- of doelkoppeling. Neem een gewone opgave met centen en bestaande categorie. Categorie en context worden door de gedeelde financiële selectors gevalideerd. Ga daarna pas naar wijzigingen met dubbele maand- of rekeningafhankelijkheden en naar budget- en vaste-lasttijdlijnen.

```ts
type FinancialCommand = {
  type: 'add-manual-expense'
  operationId: string
  scope: BookScope
  expectedBasis: BookBasis
  input: { transactionId: string, accountProfileId: string, date: BankDay, amountCents: number, categoryId: string }
}
type PreparedFinancialChange = {
  command: FinancialCommand
  readSet: Dependency[]
  writes: CanonicalRecordMutation[]
  invalidations: ProjectionKey[]
}
prepareFinancialChange(command: FinancialCommand): Promise<PreparedFinancialChange>
commitFinancialChange(change: PreparedFinancialChange): Promise<ExistingOperationReceipt>
```

1. Hergebruik de normalisatie en regels van de actieve schrijfroutes. Bepaal de oude en nieuwe bronset en leg vast welke invarianten per record, bronidentiteit en rekening gelden. Onverifieerbare of niet-ondersteunde bewerkingen gebruiken de bestaande volledige schrijfroute.
2. Gebruik de bestaande lokale volgorde, durable operatie-ID en CAS binnen één IndexedDB-transactie. Valideer head, recordhashes, indexdekking, unieke bronidentiteit en de geraakte financiële invarianten. Leg canonical records, head, ontvangstbewijs, projectiemarkeringen en bestaande financiële outbox atomair vast. Een herhaald operatie-ID retourneert hetzelfde bewijs bij dezelfde intentie. Hergebruik met afwijkende intentie wordt afgewezen.
3. Behoud de bestaande SHA-256 over exact dezelfde canonieke bytes. Test eerst of hergebruik van geverifieerde recordbytes de volledige reconstructie voorkomt. Als de canonieke hash nog proportioneel mee blijft groeien, meet het resterende werk en leg P4.3 apart ter beoordeling voor. De bestaande cloudgeneratie, chunks en sync-basis blijven leidend voor publicatie en conflictbehandeling.
4. Vergelijk het resultaat en relevante projecties cent voor cent met de volledige route. Test ontbrekende afhankelijkheden, een gewijzigde head door een oudere tab, een onderbroken local commit vóór en na receipt, offline herstart, cloudconflict, rollback en herhaalde bevestiging. Sla schaalmetingen en uitkomsten voor oude clients op vóór uitbreiding van de operatievorm.
