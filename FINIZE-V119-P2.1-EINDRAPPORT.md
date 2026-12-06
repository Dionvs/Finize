# Finize V119-P2.1 — Eindrapport

Uitgangspunt is runtimecommit `0b0bc894382bb7b805eb435f398953e5784c430e` uit het [P2-eindrapport](FINIZE-V119-P2-EINDRAPPORT.md). De lokale P2.1-kandidaat staat op `codex/finize-v119-p2-1` met runtimecommit `5f2cdd49bdf7dc9974b3c84889eb242ebb22e5f2`. De reguliere autorisatie, Firestore-writer, banksemantiek en financiële regels gebruiken hetzelfde contract als P2.

## Wat de code bewijst

| Onderdeel | Oorzaak en gevolg |
| --- | --- |
| Heropening | `DataAdapter.load()` opent na de bestaande Auth-gate via `createHouseholdStore.load()`. `financialSnapshot()` leest de head en alle financiële records op de reguliere route. `createPayloadDecoder()` haalt en verifieert de inhoudsgeadresseerde onderdelen. Daarna volgen reconstructie, SHA-256 van het gehele resultaat en voorbereiding van de in-memory basis. Een korte headvergelijking werkt pas wanneer de runtime al over het exact bevestigde snapshot beschikt. |
| Opslag | `commitChangeNow()` accepteert vrije synchrone mutaties op de volledige state. Gewijzigde transacties zijn daardoor pas na vergelijking met de basis kenbaar. Er zijn boekbrede controles voor effecten, spaarregels en oorspronkelijke bankgegevens. De normalisatie vergelijkt transacties, `encodeHouseholdState()` bepaalt recordwijzigingen en `commit()` maakt de canonieke SHA van de volledige kandidaat. Dezelfde SHA wordt gekoppeld aan head, receipt en outbox. Een klein recordverschil beperkt de duurzame writes, terwijl het kandidaatwerk de totale administratie volgt. |
| Dashboard | `renderDashboard()` kan een lokale saldo-observatie gebruiken zodra de werkset er is. De reguliere grafiek wacht ook op `ImportStore.listImports()`, dat volledige imports hydrateert voor het bestaande dekkings- en prognosepad. In `FinizeLiquidity.project()` volgt de grafiekberekening en daarna de DOM-update. De tijd tot een gereed gemarkeerde grafiek omvat de voorafgaande laadgang. |
| Recordhashes | De payloadhashes in `payload-parts.mjs` bewijzen exact welke fysieke inhoud bij een verwijzing hoort. Ze bewijzen geen volledigheid van maandafhankelijkheden, canonieke boekvolgorde of financiële invarianten over records heen. De experimentele perioderoute heeft apart revisie- en afhankelijkheidsbewijs in `period-workspace.mjs`. Het reguliere boek krijgt dat bewijs niet door een lokaal maandfilter toe te voegen. |

## Kleine wijzigingen binnen P2

- `household-store.mjs` bouwt de geladen stand uit de al onafhankelijk gematerialiseerde IndexedDB-waarden op. De loader was de tweede diepe kopie per record aan het maken. De gedeelde decoder houdt standaard zijn kopieergedrag. De financiële SHA, verificatie en cachevoorbereiding blijven onderdeel van de bestaande laadgang.
- `runtime.js` gebruikt dezelfde basisserialisatie voor beide controles op een ongewijzigde kandidaat. Beide controles blijven aanwezig omdat de financiële afleiding een mutatie kan terugbrengen naar de oorspronkelijke stand. Opstart maakt alleen opnieuw een basissnapshot als een spaardoelfoto daadwerkelijk is gemigreerd en duurzaam opgeslagen.
- De bestaande performancehook onderscheidt nu het ophalen en hydrateren, samenstellen, canoniek verifiëren en voorbereiden van de geverifieerde basis. Opslagformaat, schemaversie, receipts, autorisatie, strikte transactie en synchronisatieprotocol zijn gelijk aan P2.

## Voorstel voor een duurzame werkset

Voer dit uit na een afzonderlijk akkoord over het lokale projectie- en schrijfcontract. Hergebruik het huidige IndexedDB-boek, de inhoudsgeadresseerde records en de gebonden periodebewijzen uit `period-cache.mjs` en `period-workspace.mjs`. Begin met een leesbare projectie voor de gekozen maand per boek en rekening. Die verwijst naar de noodzakelijke bronrecords en bevat complete versiegebonden afleidingen die de eerste indruk nodig heeft.

- Bewaar scope, maand, rekening, lokaal schema, projectie- en rekenversie, `storageRevision`, financiële revisie, canonieke SHA, operatie-ID, migratiebinding en zo nodig cloud-epoch. Leg de benodigde record-ID's en hun hashes vast, met het bewijs dat de set volledig is voor de gevraagde berekening. Bewaar afgeleide bedragen met bronbewijs en herkomst. Het bestaande financiële boek blijft gezaghebbend.
- Koppel publiceren of ongeldig maken aan de atomaire financiële transactie. Lees de huidige head en de verwijzingen in één readonly-transactie. Controleer scope via de huidige Auth-gate, verifieer de migratiebron en vergelijk de volledige basisidentiteit. Controleer de hashes van de gebruikte records. Een projectie met ontbrekende verwijzingen, een corrupte inhoud, een afwijkende versie of een verouderde revisie kan geen financiële actie dragen.
- Voor het eerste dashboard zijn de gekozen maand en rekeningcontext, saldo met waarnemingsbewijs, maandoversichten, planningsinstellingen, budgetten, open vaste lasten en spaarruimte nodig. Prognose en recap vereisen ook periodevoorgangers, overlopende budgetten, buffers, spaardoelen, dekkingsperioden en gekoppelde transacties waar toepasselijk. Oude CSV-payloads en alle historische kaarten horen niet in de eerste render als het bewijs voor de relevante uitkomst compleet is.
- Voor lokale bediening is meer nodig dan een dashboardprojectie. Een transactie vereist haar identiteit, gekoppelde bronnen/effecten, rekeningregels en relevante periodes. Een budget of vaste last vereist de bestaande tijdlijnregels en eventuele meermaandafhankelijkheid. Laat de huidige commitroute doorwerken waar de complete schrijfwerkset nog niet is bewezen. Een geverifieerde leesprojectie mag nooit als volledige kandidaat in normalisatie, cloudpublicatie of migratie belanden.
- Een head gewijzigd door r56 of een andere tab maakt de afgeleide projectie ongeldig, ook wanneer de oudere client zelf geen projectiemetadata schrijft. Een nieuwere eigen schrijver moet head en ontvangstbewijs atomair vastleggen. Bij versiewisseling, conflictherstel, importherstart, migratieconflict, ontbrekend bewijs of een operatie met onbekende afhankelijkheden blijft de bestaande volledige verificatie en herstelroute beschikbaar. Een verdwenen projectie wordt opnieuw opgebouwd uit de normale financiële opslag.

## Voorstel voor gerichte integriteitscontrole

1. Introduceer uitsluitend na goedkeuring getypeerde lokale operaties voor een begrensde startset, bijvoorbeeld een handmatige uitgave zonder koppelingen. Iedere operatie beschrijft de geraakte records en de noodzakelijke globale of temporele afhankelijkheden. Import, rekeningstructurele wijzigingen, oudere clients en onbekende bewerkingen behouden de bestaande volledige route.
2. Verifieer de hoofdrevisie, verifieer de geraakte bestaande records en indexen, valideer de bijgewerkte records en alle geraakte financiële invarianten. Gebruik de bestaande inhoudshashes en het bestaande operatie-ID/receiptcontract. Schrijf wijziging, head en receipt atomair. Vergelijk in synthetische proeven de operatie-uitkomst met de bestaande volledige validatie, inclusief overboekingen, splitsingen, ontdubbeling, chronologie en herstel na afgebroken commits.
3. De volledige canonieke SHA-256 kan uitsluitend uit dezelfde canonieke bytevolgorde worden berekend. Een samengestelde recordhash heeft een andere betekenis. Onderzoek eerst hergebruik van bewezen canonieke recordbytes als compatibele tussenstap. Dat kan serialisatie besparen, terwijl het doorlopen van de hele hashinput blijft bestaan. Meet deze variant met dezelfde fixtures voordat een opslagversie wijzigt.
4. Wanneer volledige verwerking op het lokale bevestigingspad daarna nog te duur is, is een versiegebonden lokaal integriteitscontract nodig, bijvoorbeeld een geordend recordmanifest met incrementeel controleerbare root. Specificeer dan CAS, scope, schema, volledigheid, recordordening, bewijs van iedere operatie, migratie, mixed-client gedrag en verificatie bij terugrol. De bestaande generation-writer houdt het volledige cloudformaat en berekent de oude canonieke SHA bij publicatie. Een oudere tab mag nooit een nieuwere onherkende basis openen of overschrijven. Beslis eerst hoe compatibele terugrol zonder verlies van uitstaande operaties aantoonbaar werkt.

## Gepaarde performanceproef

Windows op AMD Ryzen 5 5500U, Chromium 140.0.7339.186, CPU-vertraging 4×, mobiele viewport 390 × 844, touch en Europe/Amsterdam. Beide referenties draaiden na elkaar zonder gelijktijdige zware testbelasting. Per runtime is opnieuw dezelfde synthetische fixture gebruikt met 1.000 bankbronnen, 2.000 transactierecords, 24 maanden, tien importbatches, twee rekeningen en 52 saldo-observaties. De runner controleerde dat de geselecteerde maand november 2026 was. Twee warme navigaties per runtime zonder gebruikerswijziging vóór het meetpunt. De laatste navigatie meet daarna één lokale transactie en verifieert de duurzame aanwezigheid via een onafhankelijke IndexedDB-read. Verzoeken buiten de lokale testserver zijn geblokkeerd.

De eerdere 34,69 seconden voor P2 is herhaald met 34,05 en 34,50 seconden. De r56-controle in dezelfde reeks komt op 32,90 en 37,85 seconden. De reeksen overlappen. De oude r56-mediaan van 11,25 seconden kwam uit een andere meetsessie. Daar duurden de lokale laadgang circa 4,73 seconden, het ophalen van imports 2,38 seconden en de grafiekberekening 1,25 seconden. Opnieuw meten van r56 gaf circa 16,92, 7,98 en 3,24 seconden voor dezelfde stappen. De warme start deed circa 18.000 IndexedDB-reads per versie en zowel r56 als P2 telden 42 financiële projectieaanroepen. De afwijking zit in de wandtijd van meerdere fasen. De exacte invloed van onderliggende hostcondities of instrumentatie is met deze meting niet geïsoleerd.

| Meetpunt | r56 | P2 | P2.1 |
| --- | ---: | ---: | ---: |
| Eerste saldo, mediaan | 22,16 s | 20,54 s | 20,17 s |
| Volledige lokale laadgang | 16,92 s | 15,20 s | 15,27 s |
| IndexedDB get + getAll bij opstart | 18.022 | 18.023 | 18.023 |
| Verificatie van fysieke payloadonderdelen, opgetelde CPU-spans | 5,53 s | 5,27 s | 5,34 s |
| Payloadmaterialisatie, opgetelde CPU-spans | 0,29 s | 0,30 s | 0,31 s |
| `structuredClone` bij opstart, aantal | 2.119 | 2.120 | 22 |
| JSON-parse van boekkopieën bij opstart, aantal | 2 | 2 | 1 |
| Opstart-render van actieve tab | 3,33 s | 3,42 s | 3,15 s |
| Importpayloads lezen voor dashboard | 7,98 s | 8,35 s | 7,83 s |
| Grafiekberekening | 3,24 s | 3,51 s | 3,33 s |
| Grafiek gereed, mediaan en spreiding | 35,38 s [32,90–37,85] | 34,27 s [34,05–34,50] | 33,45 s [33,30–33,59] |
| Eén wijziging duurzaam opgeslagen | 24,29 s | 9,42 s | 9,95 s |
| IndexedDB gets bij wijziging | 17.501 | 3.503 | 3.503 |
| Grote JSON-state-serialisaties bij wijziging, aantal | 18 | 13 | 12 |
| Financiële kandidaatvalidatie, inclusief normalisatie | 1,05 s | 1,02 s | 1,17 s |
| Canonieke kandidaat-SHA inclusief serialisatie | 0,20 s | 0,20 s | 0,21 s |
| Strikte IndexedDB-transactie inclusief payloadwerk | 18,00 s | 3,71 s | 3,79 s |

P2.1 haalt en hydrateert de financiële snapshot in circa 14,75 s, assembleert de stand in 23 ms, verifieert de canonieke SHA inclusief serialisatie in 198 ms en bouwt de in-memory basis in circa 301 ms. De browser verwerkt IndexedDB-aanvragen en hydratatie verweven. De tabel scheidt de duur van de hele lokale laadgang, het aantal reads en de synchrone payloadstappen. Een zuivere schijf-I/O-tijd valt uit deze instrumentatie niet af te leiden. Spans kunnen overlappen. Het grafiekmeetpunt volgt het verdwijnen van de laadstatus in de DOM. De render-span omvat synchroon werk van de tabcontroller. Afzonderlijke browser-schildertijd is niet gemeten.

De reductie van 2.098 kopieeraanroepen en één volledige serialisatie per edit is direct zichtbaar in de tellers. Het aantal opstartreads, de 18.015 geverifieerde payloadonderdelen en de 2.099 recordvergelijkingen bij een edit blijven gelijk aan P2. Slechts twee records veranderen. De twee opstartsamples per runtime en één edit per runtime geven geen robuuste snelheidswinst in wandtijd. Bij P2.1 duurde de edit in deze proef circa een halve seconde langer dan bij P2. Het doel van 300 ms is op deze schaal buiten bereik. Deze reeks meet desktopemulatie en levert geen p95 op een fysieke telefoon.

Gebruik `benchmark-p21.cjs` met het pad naar elk checkout, `AUDIT_MODES=warm`, `AUDIT_CPU=4`, `AUDIT_COUNTS=1000`, `AUDIT_REPEATS=2` en `AUDIT_DETAIL=1`. Stel per versie `AUDIT_REVISION` en `AUDIT_OUTPUT` in. De runner gebruikt de bestaande P2-maand- en duurzaamheidsmeting en telt daarnaast volledige state-serialisaties, boekkopieën en de WebCrypto-spans. [Meetinstrument](C:/Users/dionv/Documents/Codex/audits/finize-v119-p2/benchmark-p21.cjs) · [Ruwe r56-run](C:/Users/dionv/Documents/Codex/audits/finize-v119-p2/p21-r56-1000.json) · [Ruwe P2-run](C:/Users/dionv/Documents/Codex/audits/finize-v119-p2/p21-p2-1000.json) · [Ruwe P2.1-run](C:/Users/dionv/Documents/Codex/audits/finize-v119-p2/p21-kandidaat-1000.json)

## Financiële integriteit en regressies

- De synthetische A/B-proef tegen r56 vergelijkt september, oktober en november in drie rekeningcontexten. Prognoses, maandsamenvattingen, categorie-uitgaven, budgetten, vaste lasten en spaargegevens waren identiek. Vanaf oktober waren hetzelfde budget en dezelfde vaste last actief. De fictieve transactie van € 18,47 is één keer duurzaam aanwezig. [Financiële A/B-uitkomsten](C:/Users/dionv/Documents/Codex/audits/finize-v119-p2/p21-financiele-pariteit.json)
- De lokale terugrol P2.1 → r56 → P2.1 gebruikt één en dezelfde database. Beide geordende wijzigingen en duurzame ontvangstbewijzen zijn behouden. Het hergebruikte meetinstrument labelt P2.1 in dit bewijs als P2. [Terugrolbewijs](C:/Users/dionv/Documents/Codex/audits/finize-v119-p2/p21-r56-terugrol.json)
- De reproduceerbare build en syntaxcontrole zijn geslaagd. Alle 48 gerichte Node-tests en 48 gerichte browsertests zijn geslaagd, inclusief heropening, afgebroken migratie, scope-isolatie, ontbrekende payloadbewijzen, verouderde tabs, onzekere ontvangst, maandselectie, uitgestelde outbox en dubbele cloudecho's. [Node-log](C:/Users/dionv/Documents/Codex/audits/finize-v119-p2/p21-node.log) · [Browserlog](C:/Users/dionv/Documents/Codex/audits/finize-v119-p2/p21-browser.log)
- Alle 12 Firebase SDK-proeven zijn geslaagd met geïsoleerde Auth- en Firestore-emulators. Ze dekken netwerkinhaalwerk na heropening, onafhankelijke en conflicterende wijzigingen, autorisatie, uitgestelde cloudcontrole en herstel van importschrijfacties. [SDK-log](C:/Users/dionv/Documents/Codex/audits/finize-v119-p2/p21-sdk.log)

De kandidaat is lokaal opgeleverd voor beoordeling. In deze fase zijn geen productiegegevens of productie-instellingen gewijzigd en is niets gemergd of gepubliceerd.

## Roadmap en beslismoment

| Verantwoordelijkheid | Volgende stap |
| --- | --- |
| Lokaal P2.1 | Beoordeel de kleine kandidaat met de bestaande opslag- en herstelcontracten. |
| P3 | Volg het afgesproken bankplan na afzonderlijk akkoord. De huidige grafiek wacht ook op importdekking. Splits prestaties van saldo, dekkingsbewijs en importgegevens in de metingen en behoud de bestaande financiële selectie tot het bankakkoord. |
| P4 | Leg eerst de versiegebonden maandprojectie, recordafhankelijkheden en invalidering vast. Meet vervolgens een geverifieerd lokaal leespunt voor de eerste dashboardweergave en leg de latere getypeerde lokale schrijfproef afzonderlijk ter goedkeuring voor. |
| P5 | Meet gericht DOM en schildertijd nadat een geldige maandprojectie beschikbaar is. |
| P6 | Verwijder verenigbare overgangspaden pas zodra oudere clients en terugrol aantoonbaar beheersbaar zijn. |
| P7 | Valideer p95 op de fysieke referentietelefoon, inclusief heropening, lokale opslag, offline, oudere clients, scope en onderbroken writes. |

Een gewijzigde lokale integriteitsroot en bijbehorende migratie vereisen een afzonderlijk gebruikersbesluit met meetbewijs en een terugrolproef.

De eerste acceptatieproef voor de projectie opent hetzelfde synthetische boek opnieuw, ook offline, en vergelijkt bedragen met een volledige reconstructie. Bij een geldige projectie zijn er vóór het eerste dashboard nul volledige historische reads. Een corrupte projectie, een wijziging uit r56 of een wijziging in een andere tab moet terugvallen op de bestaande verificatie. De aansluitende schrijfproef vergelijkt één getypeerde transactie met r56, dwingt een afgebroken commit en verloren bevestiging af en controleert één duurzame receipt, één transactie en dezelfde financiële effecten. Meet het aantal geraakte records en de duurzame bevestiging bij 100, 1.000 en 5.000 bronnen. Een voorstel voor een nieuwe opslagversie moet vóór implementatie aantonen hoe één actieve opslagstand uitstaande operaties behoudt en hoe een oudere client na gecontroleerde terugrol weer veilig kan schrijven.
