# Finize V119-P4.2 — implementatieplan

Uitvoeringsstatus op 7 december 2026. De eerste operatie is uitgewerkt voor beoordeling. De V119.0-code blijft productie. De implementatie van P4.2 begint na afzonderlijk akkoord.

## Eerste operatie

Een nieuwe handmatige uitgave in een bewezen maand op één actieve betaalrekening. Eén bedrag in gehele eurocenten en één bestaande categorie. Splitsingen, broncorrecties, overboekingen, refunds, voorschotten en salaris- of spaardoelkoppelingen vallen buiten deze eerste operatie. Bewerkingen en verwijderingen van bestaande uitgaven volgen nadat herhaling, interoperabiliteit en terugrol zijn getest.

### Invoer en uitkomst

```ts
type AddManualExpense = {
  kind: 'add-manual-expense'
  operationId: string
  transactionId: string
  scope: BookScope
  expectedBasis: BookBasis
  accountProfileId: string
  date: BankDay
  description: string
  expenseCents: number
  categoryId: string
}

type PreparedManualExpense = {
  command: AddManualExpense
  intentFingerprint: string
  financialRecord: CanonicalRecordMutation
  metaRecord: CanonicalRecordMutation
  sourceReads: ReadEvidence[]
  affectedProjections: DependencySignal[]
}
```

De fysieke rekening en het boek bepalen de toegestane financiële eigenaar. De maand volgt de bestaande datum- en transactieselectors. De operatie neemt het bestaande bedragteken en het bestaande recordformaat over via de huidige normalisatie. De operatie valideert datum, centbereik, categorie en rekening voordat zij een duurzame transactie opent.

## Records, indexen en bewijs

| Bron | Lezing en functie |
| --- | --- |
| Geautoriseerde gebruiker en boek | Gebruik de bestaande accountscope en migratiebinding. Laat scope van scherm, operatie, IndexedDB en cloudpad overeenkomen. |
| Financiële head en boekmetadata | Lees de kleine velden uit de head en het canonieke metarecord. Vergelijk schema, revisie, SHA, operatie-ID en migratiebinding met de bewezen basis. |
| Fysieke rekening | Lees exact het canonieke rekeningrecord en controleer profiel, eigenaar, type, status en unieke identiteit. |
| Categorie en budgettijdlijn | Lees effectieve categorie en budgetregels voor de boekingsmaand via de bestaande planningsselectors. Bewaar volledigheidsbewijs voor de bronselectie. |
| Nieuwe transactie-ID | Gebruik de primaire sleutel van financialRecords. Bij herhaling komt het intentiebewijs uit operationReceipts. De afwezigheid van de primaire sleutel hoort binnen dezelfde schrijfactie bewezen te zijn. |
| Relevante periode | Gebruik de bestaande index periods en de exacte recordadressen uit readWorkset waar deze geverifieerd zijn. Oude boekingen blijven buiten de werkset voor deze eerste operatie. |

Begin bij FinizeManual.save en volg upsertManualFinancialTransaction, markManualTransaction, normalizeDataTransaction, resolveVariableBudgetsForMonth en de bestaande relevante validaties. Trek daaruit alleen de lokale, invoergebonden controles die voor één nieuw record dezelfde uitkomst geven. Hergebruik het bestaande import- en transactiemodel voor bronidentiteit. Test het volledige record en de afgeleide effecten tegen de oude route, inclusief de precieze volgorde in de canonieke serialisatie.

Voor deze beperkte operatie zijn de verwachte canonieke wijzigingen één nieuw transactierecord en het bestaande metarecord met revisie en auditinformatie. De layout krijgt één extra lid op precies de positie van de bestaande route. Het opslagcontract bepaalt daarnaast de bestaande ontvangstbevestiging, head, outboxwijzer en de getroffen projectiemarkeringen. Laat een aangetroffen extra financieel effect naar de bestaande gecontroleerde route gaan.

## Opslag en synchronisatie

1. Bereid de twee records vanuit de gerichte werkset en expliciete bronbewijzen voor. Neem een stabiel intentiebewijs op, inclusief scope, operatie-ID, record-ID, datum, categorie en centbedrag.
2. Gebruik coordinateFinancialWrite voor dezelfde chronologische volgorde als huidige transacties, imports en externe ontvangsten. Houd het bestaande revisie- en hashcontract aan voor compare-and-set. Een conflict behoudt de invoer en vraagt herlezing van de geraakte bronbasis.
3. Sla de records, nieuwe head, projectiesignalen, operatiebevestiging en bestaande outbox atomair op. Herhaal hetzelfde operatie-ID alleen voor dezelfde intentie. Geef een al bevestigd bewijs terug zonder de uitgave opnieuw toe te voegen. Een afwijkende intentie wordt afgewezen.
4. Houd cloudgeneraties, chunks, oudere readers, deduplicatie en het bestaande ontvangstprotocol aan. Reguliere cloudpublicatie kan de volledige canonieke stand nog nodig hebben. Verwerk die als uitgesteld, daadwerkelijk noodzakelijk werk buiten de lokale gebruikersbevestiging.
5. Heropen na een fout vóór en na de atomaire commit. De bestaande operationReceipts en outbox bepalen of het resultaat al duurzaam is. Verifieer dezelfde uitkomst bij een andere tab, een oudere compatibele frontend, offline gebruik en gelijktijdige cloudontvangst. Zet bij terugrol de code terug naar de bestaande schrijver en behoud de bestaande opslag en alle ontvangstbewijzen.

## Projectieafhankelijkheden

Raak de afzonderlijke maanduitgaven, rekeningcontext, toepasselijke budgetcategorie en de netto kasstroom in het financiële bereik vanaf de transactiedag. Volg bestaande afhankelijkheden van actuele prognoses en spaardoelen. Stop bij bewezen latere onafhankelijke saldo-ankers en bij afgesloten prognosehorizons. Historische maandgrensstanden en oorspronkelijke spaarruimte hebben eigen bronbewijzen. De werkset levert aan een renderer uitsluitend de afgeleide waarden en bronadressen op.

## Canonieke SHA en beslismoment

SHA-256 behoudt de bestaande semantiek over exact dezelfde canonieke bytes. Een volledig herbruikbare SHA-opbouw uit onafhankelijke recordhashes is daarmee onverenigbaar. Probeer eerst de benodigde records gericht te valideren en de bestaande canonieke volgorde uit bewezen, herbruikbare recordbytes te schrijven. Meet afzonderlijk het lezen, de partiële financiële validatie, het opbouwen van de canonieke bytes, de hash, de duurzame opslag en de cloudpublicatie. Test gepaard met 100, 1.000, 5.000 en 10.000 bronnen. Voer de eerste operatie ook direct na heropening uit. De bestaande volledige route blijft beschikbaar voor onbekende wijzigingen, integriteitsherstel, oude databases en bewerkingen buiten de toegestane set.

Wanneer de canonieke bytegang of hash aantoonbaar lineair blijft en 300 ms blokkeert, rapporteer de metingen en compatibiliteitskosten apart. Eventuele aanpassingen aan integriteitsroot, lokaal formaat of migratie vallen onder P4.3 en vragen een afzonderlijk besluit.
