# Finize ontwikkelstatus

Bijgewerkt op 9 december 2026.

| Onderdeel | Stand |
| --- | --- |
| Release | V119.3 met P6. Zie het [P6-eindrapport](FINIZE-V119-P6-EINDRAPPORT.md) en Git-tag `v119.3`. V119.2 is het terugrolpunt. |
| V119-P1 | Beoordeeld en door de eigenaar goedgekeurd. De audit, nulmeting, architectuurbesluiten en het implementatieplan staan in de lokale P1-auditmap. |
| V119-P2 | Afzonderlijk goedgekeurd. Uitvoering in geïsoleerde worktree op codex/finize-v119-p2. Lokaal opgeleverd voor beoordeling. Runtimekandidaat 0b0bc894382bb7b805eb435f398953e5784c430e. |
| V119-P2.1 | Geaccepteerd als technische tussenstap. Lokaal opgeleverd op `codex/finize-v119-p2-1` met runtimekandidaat `5f2cdd49bdf7dc9974b3c84889eb242ebb22e5f2`. Zie het [V119-P2.1-eindrapport](FINIZE-V119-P2.1-EINDRAPPORT.md). |
| V119-P3 | Geaccepteerd. Lokaal opgeleverd op `codex/finize-v119-p3`. Zie het [V119-P3-eindrapport](FINIZE-V119-P3-EINDRAPPORT.md). |
| V119.0 | Gepubliceerd op 7 december 2026 vanaf `codex/finize-v119-release`. Zie het [releaseverslag](FINIZE-V119.0-RELEASEVERSLAG.md). |
| V119-P4.1 en P4.2 | Gezamenlijk afgerond in V119.1. Zie het [gecombineerde technische rapport](FINIZE-V119-P4.1-P4.2-RAPPORT.md). |
| V119-P4.3 | Uitgesteld. Zie de [V119-roadmap](FINIZE-V119-ROADMAP.md). |
| V119-P5 | Opgenomen in V119.2 vanaf ontwikkelbranch `codex/finize-v119-p5`, runtimecommit `0420fb1`. |
| V119-P6 | Opgenomen in V119.3 vanaf ontwikkelbranch `codex/finize-v119-p6`. Zie het [P6-eindrapport](FINIZE-V119-P6-EINDRAPPORT.md) voor runtimecommit, testresultaten en prestaties. |
| V119-P7 | Technisch gevalideerd op `codex/finize-v119-p7`, runtime `3945576`. Gereed voor publicatie met expliciete aandachtspunten. De productierelease is V119.3. Zie het [P7-eindrapport](FINIZE-V119-P7-EINDRAPPORT.md) voor de acceptatiematrix, terugrol en open mobiele controles. |

## P5-eindrapport

Uitgangspunt is GitHub-`main` op de V119.1-releasecommit `224cf66`. Runtime en regressieproeven staan op commit `0420fb1` van `codex/finize-v119-p5`.

V119.2 gebruikt appmarker `119.2` en cache `finize-v119.2`. De bestaande financiële projecties behouden dezelfde rekenversie. Het terugrolpunt voor de frontend is tag `v119.1` op `224cf66`. Laat bij terugrol de lokale administratie, outbox en ontvangstbewijzen intact.

| Probleem in V119.1 | Gedrag in P5 |
| --- | --- |
| De synchronisatieroute sloeg een schermupdate over als een invoerveld actief was. Een open rekeningformulier verloor bij een herbouw zijn invoer. | Uitgestelde updates blijven gekoppeld aan de geopende weergave. Finize markeert bedragen die nog kunnen afwijken en werkt de weergave bij zodra de gebruiker klaar is met het formulier of venster. Een transactie die op een ander apparaat gewijzigd is, geeft bij opslaan een melding in het open formulier. |
| Het dashboard meldde een herberekening pas na de projectieleesactie. Bij een mislukte herberekening verdween de voorlopige aanduiding. | Bij een herberekening van dezelfde rekening en maand blijft de laatst bevestigde prognose zichtbaar met status. Een mislukte berekening houdt de waarschuwing zichtbaar en geeft aan hoe de gebruiker kan herstellen. |
| De desktoprekening herbouwde ook ongewijzigde kaarten. Asynchrone leesacties konden na een navigatiewissel een verouderde weergave toepassen. | Dezelfde desktoprekening vervangt de gewijzigde onderdelen. De app bewaart de scrollpositie bij een update binnen dezelfde maand en rekeningcontext. Vertraagde projecties en transactievensters controleren of de navigatie nog overeenkomt. |
| Tijdens de cloudcontrole werd de eerder bevestigde ledenlijst tijdelijk leeggemaakt. Een geldige warme projectie kon daardoor terugvallen op volledige boeklezing. Een doorlopende dashboardprojectie kon ook geldig blijven terwijl de lokale revisie van de schrijfwerkset was verlopen. | De geverifieerde ledenlijst blijft tijdens de controle beschikbaar. Bij hergebruik van een geverifieerd dashboard met een geladen boek bereidt Finize de schrijfwerkset zo nodig opnieuw voor via de bestaande revisie- en hashcontrole. |

Koude opening zonder bewezen projectie, koude navigatie bij grote boeken en de dubbele melding bij herhaalde salarisimport blijven bekende aandachtspunten. De eerdere salarisproef bevestigde de financiële uitkomst. P5 gebruikt de bestaande financiële rekenregels, maandhistorie, projecties, opslag en outbox.

### Functionele toets

- 96 browsergevallen gedekt met fictieve gegevens. Van 90 gevallen in de gerichte eindreeks slaagden er 86 direct. De vier overige slaagden in de hertest na een nauwkeuriger kopselectie en een controle dat het geopende bankstatuspaneel open blijft. De aanvullende reeks bevestigde zes aanmeldgevallen en herhaalde de rechtstreeks geraakte projectieproeven.
- De browserproeven omvatten tab- en maandwissels, rondgang langs verschillende rekeningen, transacties toevoegen, wijzigen en verwijderen, historische budgetten en vaste lasten, spaardoelen, bankimport en offlinegebruik. De nieuwe gevallen toetsen conceptbehoud, behoud van een ongewijzigde kaart, en de tijdelijke status bij bevestigde prognosebedragen.
- Drie Firebase Auth- en Firestore-emulatorproeven slaagden elk tweemaal. Ze toetsen een wijziging vanuit een tweede account, herstel na netwerkverlies en warme cloudverificatie met een bewust vertraagde ledenlezing. V119.1 faalde de controle op ledenbehoud tijdens die vertraging. P5 behield de twee leden en publiceerde de daaropvolgende lokale uitgave via de gerichte schrijver. Daarnaast slaagden 41 gerichte Node-proeven en de controles op syntax en reproduceerbare build. De CSS-controle meldt de bestaande waarschuwing voor `--line`.

### Prestatiemeting

Twee meetrondes per warme handeling in Chromium met 10.000 fictieve bankbronnen, 1× CPU en gecontroleerde lokale projecties. De tijden voor schrijven lopen tot de bijgewerkte financiële weergave.

| Handeling | V119.1-referentie | P5 | Grens |
| --- | ---: | ---: | ---: |
| Warme opstart | 491–538 ms | 453–457 ms | 1.000 ms |
| Tabwisseling | 124–129 ms | 113–130 ms | 300 ms |
| Maandwisseling | 61–72 ms | 56–60 ms | 500 ms |
| Transacties openen | 64–94 ms | 78–94 ms | 500 ms |
| Handmatige uitgave toevoegen, wijzigen of verwijderen | maximaal 920 ms | 660–741 ms | 1.000 ms |
| Dashboard herberekenen na een warme wijziging | 266–371 ms | 273–299 ms | 1.000 ms |

De eerste schaalrun op de tussenkandidaat liep tegelijk met andere tests. Daarin duurde warme opstart 1.081–1.594 ms en bereikten enkele schrijfacties de financiële weergave na 1.020–1.050 ms. De tweede meting viel binnen alle grenzen. De proef toont geen merkbare regressie in normale lokale bediening ten opzichte van de V119.1-referentie. Metingen op fysieke apparaten en integrale validatie horen bij P7. De koude opening kostte in de tweede run circa 23 seconden.

De werkzaamheden duurden circa 31 minuten. De sessieteller registreerde circa 23,3 miljoen tokens inclusief hergebruikte context. Daarvan waren circa 23,0 miljoen invoertokens uit de cache, 246.000 overige invoertokens en 57.000 uitvoertokens.

## Ontwikkelhistorie P4.1 en P4.2

- De actuele schrijver verwerkt een begrensde handmatige uitgave via de bestaande atomaire commit. Vanuit een bewezen lokale basis leest hij de betrokken financiële records en gebruikt hij herbruikbare UTF-8-bytes voor de volledige canonieke SHA-256. Afhankelijkheden zoals spaardekking, importkoppelingen, gedeeltelijke historie en ontbrekend bewijs volgen de bestaande bredere controle.
- Gevalideerde leesresultaten dekken het dashboard, rekeningoverzicht, de primaire rekeningdetails, spaardoelen, maandinformatie per eigenaar en eerder opgebouwde transactiepagina’s. Een nieuwe, verouderde of niet bewezen projectie gebruikt een gecontroleerde herberekening. Uitgaven buiten de rekenmaanden bewaren de toepasselijke dashboardprojectie wanneer het overgangsbewijs dat toelaat.
- Herstelpunten op de ontwikkelbranch zijn `7db6497` voor gerichte opslag en financiële leesroutes en `67368f2` voor directe herberekening van het bevestigde rekeningoverzicht. Een rekeningoverzicht kan na een gerichte uitgave zelfstandig heropenen. De maandtabel en het volledige transactieoverzicht beperken de DOM per pagina.
- Bij 10.000 fictieve bankbronnen bleven de drie metingen met geldige projecties binnen 254 ms voor warme start, 57 ms voor de tab, 51 ms voor transacties en 31 ms voor een maandwisseling. De losse vervolgmeting gaf 398/314/334 ms voor de warme toevoeging, aanpassing en verwijdering tot de financiële UI gereed was. Koude opening en herbouw van het dashboard vragen nog om optimalisatie. De volgende meetreeksen documenteren de latere stand.
- Een dashboardprojectie kan na een afgebakende handmatige uitgave opnieuw worden opgebouwd uit de eerder bevestigde financiële perioden. De overgangsbewijzen controleren alleen de gewijzigde transactierecords. De browsertest bevestigt dit over meerdere lokale commits zonder het boek te laden. Een meetproef bij 10.000 fictieve bankbronnen leverde 267–320 ms voor de opnieuw opgebouwde dashboardweergave op, tegenover ruim 10 seconden via de volledige leesroute. De gerichte berekening gebruikte in de vergelijkingsproef 834 van de 20.000 transactie- en effectrecords en gaf dezelfde uitkomsten vóór en na de wijziging.
- De gerichte vervolgmeting bij 10.000 fictieve bankbronnen mat 140–155 ms vanaf de klik tot de herbouwde financiële dashboardweergave. Duurzame toevoeging, aanpassing en verwijdering vanuit een vers geopende werkset kostten 331, 304 en 315 ms. De financiële rekeningweergave was na respectievelijk 366, 338 en 342 ms gereed. Deze ene meetreeks is nog geen eindacceptatie. De lokaal bewezen bytes blijven bij volgende handelingen in hetzelfde tabblad herbruikbaar.
- De herhaalde reeks op alle vier schalen op `12b3406` mat bij 10.000 fictieve bankbronnen 491–538 ms voor warme start, 124–129 ms voor de tab, 64–94 ms voor transacties en 61–72 ms voor een maandwisseling. De warme schrijfacties kwamen tot een bijgewerkt rekeningscherm op medianen van 727, 670 en 706 ms. Eén aanpassing duurde 920 ms. Bij een koude opening zonder bewezen projectie nam de bronlezing 14,6 seconde van de 26,2 seconde in beslag. De tijd op de canonieke bytegang wordt afzonderlijk nagegaan.
- Een gecontroleerde volledige boeklezing levert meteen de bewezen bytes en afhankelijkheden voor de gerichte schrijver. De eerste wijziging vanuit een geladen boek kan die basis hergebruiken. De warme route controleert de revisie bij de eigen bronlezing en de atomaire commit. Een andere revisie of ontbrekend bewijs volgt de bestaande gecontroleerde terugval.
- Op basis van deze hergebruikte werkset en een gericht opgeslagen rekeningoverzicht mat de vervolgproef bij 10.000 bronnen 268–368 ms tot de duurzame lokale opslag, 378–477 ms tot het bijgewerkte rekeningscherm en 320–371 ms tot het daarna opnieuw opgebouwde dashboard. Dit waren twee metingen per handeling met het boek al geladen. De bestaande SHA-256-controle blijft van toepassing. De geteste parallelle variant gaf in de volledige handeling geen betrouwbare tijdwinst en zit buiten de kandidaat.
- Een synthetische vergelijking van de voorbereiding van cloudrecords leverde bij vier schalen dezelfde records, hashbewijzen en Unicode-inhoud op. Voor 10.000 records kostte de voorbereiding eenmaal 1,53 seconde tegenover 11,56 seconden op de beginkandidaat. Deze tijden betreffen de voorbereiding vóór het netwerk.
- Twee gerichte Firestore-SDK-proeven bevestigen publicatie van een lokaal geschreven uitgave zonder het financiële boek in het actieve tabblad te laden, en herstel van een gelijktijdige wijziging na netwerkverlies. De duurzame outbox blijft de bron voor herstel en publicatiecontrole.
- De gezamenlijke browserreeks op `3e1fec4` gaf 629 geslaagde, 70 mislukte en 6 overgeslagen proeven. Daarna zijn 69 afwijkingen en alle zes eerder overgeslagen oude upgrade- en terugrolproeven gericht geslaagd. De geïsoleerde 5.400-bronnenproef bevestigde de financiële uitkomsten over drie rondes. De afhankelijke periodecontrole op 500 en 5.400 bronnen slaagde ook. De salarisimportproef met de melding voor exact herhaalde CSV faalt ook op `b24c085`.
- De maandgrensroute vraagt de cloudgeneratie en ledensamenstelling op met de exacte geplande leestijd. De native Firestore-SDK levert in de emulator de generatie en ledensamenstelling van dat eerdere tijdstip terug nadat beide documenten zijn gewijzigd. De bankwaarneming en het planbewijs worden afzonderlijk bewaard. Een ontbrekend of afwijkend bewijs laat de historische spaarruimte onbekend. Deze route is onderdeel van V119.1.
- Het herstelpunt vóór deze wijzigingen is `checkpoint/v119-p41-p42-finalization-start` op `b24c085`. Deze code-terugrol vereist geen verwijdering van financiële opslag, outbox, import- of ontvangstbewijzen.
- Gemeten warme handmatige wijzigingen op 10.000 bronnen vallen binnen de V119.1-acceptatiegrens. De gemeten aanpassingen bereikten het financiële scherm incidenteel pas na 882–920 ms. De schrijver leest gericht en moet bij een heropening zowel de oude als de nieuwe canonieke bytes volledig controleren. P4.3 blijft uitgesteld totdat een aantoonbare technische noodzaak ontstaat.

- P4.1 lokaal. Herstelpunt projectiecontract f945049, eerste werkende gerichte opstart 6663eed. Herstelpunt voor financiële invalidatie en historische vastlegging 8d5b497. De gevalideerde rekeningroute staat op a34ed97. De route volgt een lokale geldige dashboardprojectie en kan een identiek cloudmanifest bevestigen zonder historische reconstructie. Bij 10.000 bankbronnen daalt het aantal IndexedDB-reads in de opstartproef van 175.103 naar 118. De primaire rekeningdetails gebruiken ook de geldige dashboardprojectie. Een volledige laadgang volgt pas voor een broncontrole zonder beschikbaar resultaat, een nog niet ondersteunde weergave of een financiële wijziging. Verschillende eerste tab- en transactiehandelingen gebruiken de oude leesroute nog. Op de bijgewerkte rekeningroute slaagden 1.421 Node-tests, 53 browsertests, de gerichte Firestore-SDK-proef en twee offline starts.
- De [oorspronkelijke P4.1-mijlpaal](FINIZE-V119-P4.1-EINDRAPPORT.md) en het [P4.2-implementatieplan](FINIZE-V119-P4.2-IMPLEMENTATIEPLAN.md) leveren het vergelijkingspunt en het goedgekeurde ontwerp. De lokale herstelpunten voor deze tussenstand staan in het gecombineerde rapport.

- De V119.0-releasevalidatie vond dat het bankrekeningformulier de oude financiële maand gebruikte. Het formulier en de import volgen nu de actieve maandvoorkeur. Het zichtbare rekeningpaneel volgt de actuele bankwaarneming via de bestaande bankstatusmelding.
- De regressieproef vanaf r56 behield IndexedDB, openstaande operatie, ontvangstbewijs en offline heropening. Git-herstelpunt en bronartefacten voor beide actieve Functions zijn beschikbaar. Publicatie en productiecontrole zijn afgerond. P4.1 start vanaf de getagde release.

- Hergebruikt uit P1: actuele brontopologie, r56-meetprofiel, transactiefixtures en SDK-proeven. De P1-resultaten dienen als nulmeting.
- Maand/tab zijn voorkeuren per gebruiker en boek. De maandkiezer opent een reeds beschikbare maand rechtstreeks. Financiële inkomenoverrides materialiseren pas bij de betreffende opslagactie.
- Basiscontrole van de standaardcommit leest kleine headvelden binnen de bestaande IndexedDB-transactie. Een passende geverifieerde werkset kan zonder reconstructie worden hergebruikt. Lokale en cloud-SHA, compare-and-set, importjournalen en individuele receipts blijven gehandhaafd.
- De reguliere publicatie controleert de bestaande outbox en accepteert herhaling van exact dezelfde generatiepointer zonder nieuwe hydratatie. De P3-importvolgorde blijft behouden.
- Bewijs: 1.416 Node-regressies, 88 reguliere browsergevallen en 29 integrale browser- en SDK-proeven op de vastgelegde runtime. De A/B-vergelijking tegen r56 is financieel gelijk in drie maanden en drie rekeningcontexten. De lokale terugrol P2 → r56 → P2 behoudt beide uitstaande operaties en hun ontvangstbewijzen.
- Novembermeting bij 5.000 bronnen over 24 maanden en twee rekeningen, 1× desktopemulatie: de lokale opslagactie ging van 16,26 naar 6,03 s. De IndexedDB-get-aanroepen daalden van 84.270 naar 15.761. De warme grafiek was in beide versies rond 18,6 s afgehandeld.
- Open acceptatiepunten: lokale opslag in de schaalproeven blijft boven 300 ms. Fysieke p95-acceptatie volgt uiterlijk in P7. Een volledige heropening bouwt de bestaande historische financiële stand opnieuw op.
- P2.1 bouwt de geladen stand zonder een tweede kopie per gedecodeerd record op en verwijdert twee overbodige basisbewerkingen in de runtime. Volledige SHA, validatie, scope, outbox, migratie en herstel blijven van kracht.
- Gepaarde herhaling bij 1.000 bankbronnen op dezelfde host en 4× CPU-vertraging. Grafiekgereedheid lag bij r56 op 32,90–37,85 s en bij P2 op 34,05–34,50 s. De eerdere vergelijking met 11,25 s uit P1 was geen reproduceerbare versieafwijking.
- P2.1 vermindert de gemeten diepe kopieeraanroepen bij opstart van 2.120 naar 22 en de grote JSON-serialisaties bij één edit van 13 naar 12. De volledige opstartread blijft nodig en de duurzame edit lag bij één waarneming op 9,95 s tegenover 9,42 s bij P2. De bestaande opstart- en opslagdoelen zijn nog open.
- Validatie op de vastgelegde P2.1-runtime. Reproduceerbare build, syntax, 48 Node-tests, 48 browsertests en 12 SDK-emulatortests geslaagd. De financiële A/B-vergelijking met r56 levert gelijke uitkomsten op. Lokale terugrol via r56 behoudt beide operaties en hun ontvangstbewijzen.
- P3 haalt actuele bankobservaties voor de actieve rekeningen op vóór de importverwerking. Per rekening worden achterstallige snapshots gebundeld. Bronidentiteit, bestaande gebruikerskeuzes, transactiebeoordeling, duurzame outbox en afzonderlijke bronbewijzen blijven behouden.
- In de gepaarde browserproef met 14 snapshots daalden de duurzame importcommits van 14 naar 2 en de IndexedDB-reads van 6.459 naar 1.256. De bestaande opstart- en schrijfdoelen blijven open. Zie het P3-eindrapport voor condities en schaalgrenzen.
- De alleen-lezen novembercontrole vond voor beide gekoppelde rekeningen het directe XPCD-planningsbewijs. Beide oorspronkelijke waarnemingen zijn append-only hersteld. Cloudrevisies 5825 en 5879 bleven bij herhaling gelijk. De oorspronkelijke decemberplanbasis is onvoldoende aangetoond.


## Historische r55-overdracht

## Gewijzigde bestanden

- `src/core/runtime.js` beslist bij de eerste serversnapshot of Finize kan hervatten, samenvoegen of een voorlopige lokale stand moet tonen.
- `src/storage/household-store.mjs` bewaart het bewijs van de cloudbasis, koppelt cloudbevestiging aan lokale operaties en legt een gekozen conflictuitkomst atomair vast met de nieuwe lokale stand.
- `src/storage/sync-protocol.mjs` gebruikt de bestaande driewegsmerge ook voor herstel en detecteert daarbij incompatibele wijzigingen.
- `src/import/runtime.js` gebruikt het bestaande conflictjournaal en biedt de herstelkeuze en export van beide versies.
- `app.js`, `index.html` en `service-worker.js` leveren de kandidaat met PWA-marker r55.
- `firebase.emulator.json`, `tests/browser/r55-sdk-recovery.spec.cjs`, `tests/browser/sync-hotfix-3.spec.cjs`, `tests/browser/personal-household.spec.cjs`, `tests/cloud-sync-protocol.test.cjs` en `tests/package5-sync.test.cjs` bevatten de geïsoleerde tests en testinstellingen. `PRODUCT.md`, `README.md` en `docs/FINIZE-TESTEN.md` beschrijven werking en uitvoering.

## Tests en fixtures

Syntax, CSS-controle, reproduceerbare build, 1.413 Node-tests, één backendtest, 42 Firestore-opslagproeven en vijf lokale bankretentieproeven zijn geslaagd. De brede browserreeks telde 673 geslaagde, drie mislukte en twee overgeslagen gevallen. De twee migratiegevallen slaagden na correctie van de SDK-testfixture. Beide overgeslagen V117-gevallen slaagden afzonderlijk met de historische shell. Alle acht nieuwe SDK-herstelproeven zijn geslaagd. De bekende salarisimportmelding blijft open. De financiële diagnose telt vijf bankbronnen en vijf financiële effecten, met dezelfde stand op de tweede client.

De SDK-tests gebruiken synthetische Auth-accounts, twee browserprofielen, een modern huishouden en de bestaande generatie- en chunkroute. De vaste Firebase 11.10.0-modules staan lokaal onder `.cache/r55-sdk/`. De testinstructies staan in [Finize lokaal en in CI testen](docs/FINIZE-TESTEN.md). De oudere r23-, r36-, r39- en r40-shells staan in `.cache/*-previous-shell`. De oorspronkelijke V117-shell staat in de eerdere auditcheckout onder `.cache/r54-release-restore/production-v117`. Testlogs en het browserresultaat in JSON staan onder `.cache/r55-sdk/`.

## Bekende beperkingen en vervolg

- Openstaande wijzigingen uit r54 kunnen een betrouwbare cloudbasis missen. In dat geval houdt r55 de lokale stand voorlopig en bewaart het de ontvangen cloudstand als herstelbewijs. Een exacte overeenkomst met een lokaal operatiebewijs kan wel aantonen dat de server de handeling al publiceerde.
- V118-r55 richt zich op koude heropening via de reguliere generatie- en chunkroute. De bestaande experimentele recordsynchronisatie valt buiten deze wijziging.
- De r54-aandachtspunten voor schaalbaarheid, de CSS-token `--line` en de soms ontbrekende salarisimportmelding blijven op de V119-roadmap staan.
- Volg het [afzonderlijke releaseadvies](docs/FINIZE-R55-RELEASEADVIES.md) voor de eerstvolgende stap.
