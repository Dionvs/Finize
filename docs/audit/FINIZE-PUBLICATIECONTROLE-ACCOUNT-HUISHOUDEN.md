# Finize · afsluitende publicatiecontrole

**Publicatiebesluit: blokkeren.** `cd39693` bevat testregressies ten opzichte van `c7af21e`. De migratie weigert een werkelijke lokale reservekopie van Dion en Dara. De bestaande bron werd uitsluitend lokaal gelezen. De code, Firebase-productiegegevens en gepubliceerde webapp zijn tijdens deze controle ongemoeid gelaten.

## 1. Codekwaliteit

| Onderdeel | Bestanden | Toegevoegd | Verwijderd |
| --- | ---: | ---: | ---: |
| Broncode, regels en build | 29 | 776 | 223 |
| Migratie en repetitie | 2 | 272 | 0 |
| Tests en testrunner | 6 | 280 | 2 |
| Documentatie | 2 | 47 | 5 |
| Gegenereerde app en inline kopie | 3 | 1.518 | 512 |
| **Totaal** | **42** | **2.893** | **742** |

Netto 2.151 regels, waarvan 1.145 buiten de gegenereerde bestanden. De wijziging hergebruikt Firebase Auth, de chunkopslag, de rekenmotor en de bestaande UI. Er zijn geen nieuwe afhankelijkheden. `git diff --check` slaagt.

| Prioriteit | Bevinding en concrete verbetering |
| --- | --- |
| Blokkerend | `validateBudgetState` kreeg een afhankelijkheid van de actieve sessie, terwijl dezelfde validator deel uitmaakt van de pure migratie. Houd schemavalidatie puur en controleer `book` en `bookOwner` bij de bestaande lokale en cloudopslaggrenzen. Maak bij `u3TransferDrafts` het boek en de rollen expliciete gegevens uit de administratie. Dit adresseert de falende bestaande tests zonder de accountcontrole te verzwakken. |
| Hoog | In de bestaande compacte cloudsynchronisatie blijft bij een reproduceerbare P5-proef een goedgekeurde bronboeking lokaal. Onderzoek de importversie en de lokale wachtrij op het moment dat het conflict wordt geregistreerd. Herstel het bestaande atomaire pad voor importheader en financiële stand. |
| Hoog | Dezelfde boekkeuze verschijnt in `accountView`, `normalizeAccountSession`, `currentBook` en `financialScope`. Laat de bestaande opslagmodule één scope voor opslagpaden en permissiecontext bepalen. Houd de verschillen tussen cloudpaden en lokale sleutels expliciet. |
| Hoog | De partnerweergave berekent deels eigen totalen in `shared-month.mjs`, terwijl de eigen tab `personalIncomeOverview` gebruikt. Hergebruik een pure maandprojectie voor beide en filter de uitkomst uitsluitend op de server. Houd de bestaande rekenmotor als bron voor bedragen. |
| Hoog | De migratierepetitie implementeert een tweede, zwakkere importcontrole. Deel de bestaande chunkdecoder met de repetitie. Controleer generatie, reeks, aantal rijen, controlesom en originele CSV-bytes vóór activering. |
| Normaal | De nieuwe instellingsactie voor verdeelmethode gaat direct naar `commitChange` en omzeilt de bestaande maandbeveiliging. Gebruik dezelfde `assertMonthMutationAllowed` als voor andere financiële instellingen en leg het effect op afgesloten maanden vast in een regressietest. |
| Normaal | `shared-month.mjs` wordt ook gebruikt om de rekenmotor opnieuw te exporteren. Laat de backend-build beide functies rechtstreeks uit hun eigenaarsmodule betrekken. De afzonderlijke Cloud Function en Firestore-regels blijven nodig voor autorisatie. De bestaande regels voor chunks zijn terecht hergebruikt. |
| Normaal | Analyseer de volledige boeklezing per gedeelde maand. De Cloud Function leest zowel het persoonlijke als het gezamenlijke document, inclusief hun chunks. Hergebruik de geverifieerde snapshotlezer en voorkom nieuwe caches of opslagformaten zolang metingen geen aanleiding geven. |

## 2. Bestaande testsuite

De bestaande testcommando’s zijn onafhankelijk gestart. Daardoor liepen de browser- en backendcontroles door na de rode Node-run. De Git-versies draaiden in aparte worktrees met gescheiden browserpoorten en resultaatmappen. De browsergevallen die Firestore nodig hebben, gebruiken dezelfde lokale demo-emulator met de kandidaatregels. De afzonderlijke emulatortest controleert de Firestore-contracten van de kandidaat. Bij de baseline is de aanvullende dubbele schaalmeting gestopt nadat de lokale 500-bronnenmeting bleef hangen. De kandidaat had beide schaalgevallen al gestart en was vóór de schaalmeting op de nieuwe codefout gestopt.

| Reeks | c7af21e | cd39693 |
| --- | --- | --- |
| Node | 1.382 geslaagd | 1.321 geslaagd, 31 mislukt, 1.352 gerapporteerd |
| Backend HTTP | 1 geslaagd | 1 geslaagd |
| Syntax, CSS, reproduceerbare build | Alle drie geslaagd | Alle drie geslaagd |
| Firestore en bankretentie | Buiten de afzonderlijke baseline-run | 42 bestaande Firestore-proeven, 4 bankretentieproeven en 2 huishoudproeven geslaagd |
| Playwright | 495 gevallen doorlopen vóór onderbreking bij de 500-bronnenproef, met 6 mislukkingen. De resterende 158 gevallen gaven 153 geslaagd, 3 mislukt en 2 overgeslagen. De 500-bronnenproef is onderbroken. De 5.400-bronnenproef is op de baseline achterwege gelaten. | 617 geslaagd, 39 mislukt, 3 overgeslagen (659 geregistreerd) |

De Node-regressies raken de bestaande migratie, chunkopslag, P4.4 en maandadministratie. De validator en overboekingsvoorstellen gebruiken `currentBook` buiten het contract van de bestaande testbare functies. Hierdoor breken enkele testbestanden tijdens opstarten af en melden ze minder individuele gevallen.

- **Gedeeld basisprobleem.** Mobiele vaste-lastentests zoeken op een deel van de knopnaam en vinden daardoor twee knoppen. De afzonderlijk herhaalde V117→V118-tests falen op beide versies ook door de oude scriptselectie en een hardgecodeerde verwachting voor r25. De huidige builds identificeren zich als r48. [Volledige browseruitslag van de kandidaat](../../.cache/head-full-browser.json).
- **Nieuwe regressies.** 30 van de 39 mislukte browsergevallen geven `currentBook is not defined`. Hieronder vallen H6, twee P7-gevallen, V117-opslagmigratie en de schaalproeven die daardoor vóór de meting stoppen. De CSV-importtest verwacht ‘Kies Dion of Dara’. Alleen de kandidaat toont de bedoelde neutralere tekst ‘Kies de persoon’. Verifieer de rest van het formulier met een semantische test van de selectiemogelijkheden.
- **Reproduceerbare regressie.** In de P5-cloudmock staat het goedgekeurde importresultaat op `c7af21e` in de cloud. Op `cd39693` blijft de cloudstand in de volledige run én bij gerichte herhaling op nul. Een aanvullende proef signaleert `import-conflict` en de lokale wachtrij blijft bewaard.
- **Wisselend resultaat.** De F6-hergoedkeuring faalde eenmaal op de baseline op 390 px en slaagde bij een gerichte herhaling. De P3-dashboardtest op 320 px gaf in het baselinestaartdeel een wachttijdfout en slaagde in de kandidatenrun én bij gerichte herhaling op de baseline. Deze baselinegevallen gelden niet als kandidaatregressies.
- **Gedeelde waarschuwing.** CSS meldt op beide versies de reeds bekende ongedefinieerde variabele `--line`.

- **Afhankelijkheden in de testopstelling.** Twee schaalvervolgtests hebben ontbrekende bewijsbestanden. De kandidatenproeven leveren die door de vroege fout niet op. De schaalworkflow vereist ook een expliciete bewijsnaam. Drie voorwaardelijke releasegevallen zijn in de volledige run overgeslagen. De twee V117-gevallen zijn daarna met de oude Git-assets op beide versies gestart en geven gelijke afwijkingen. De r23-proef slaagt bij afzonderlijke herhaling op de kandidaat met het lokaal gereconstrueerde r23-bestand.

## 3. Migratie en daadwerkelijk gebruikte structuren

De twee lokale exports van 5 november 2026 hebben dezelfde SHA-256. Alleen de desktopkopie is inhoudelijk geïnventariseerd en in geheugen aan de omzetter aangeboden. De exports bevatten 345 transacties, drie rekeningprofielen, twee importsamenvattingen, 23 importverwijderbewijzen, vier gekoppelde overboekingen, twee bankobservaties en twintig dekkingsrecords. Dit is een historische momentopname. De huidige cloudgeneratie, banktokens en lokale wachtrijen op andere apparaten zijn buiten deze controle gebleven.

| Onderdeel | Bevinding |
| --- | --- |
| Bronmetadata en planning | **Geblokkeerd.** De echte lokale kopie stopt direct op `meta.budgetHistoryMigrated`. Ook `meta.lastModified`, `importDeletionProofs` en `monthlyBudgetOverrides` ontbreken in de lijst van ondersteunde bronvelden. `importDeletionProofs` bevat records. Behoud deze als onderdeel van de importlevenscyclus. |
| Historische maandafsluitingen | **Geblokkeerd zodra de bron zulke afsluitingen bevat.** Het huidige afsluitproces schrijft onder meer `financialSnapshot`, `accountControl`, `transferSnapshot` en correctieverwijzingen. De omzetter accepteert alleen eenvoudige afsluitmetadata en een beperkte oude snapshot. Lokale synthetische proeven bevestigen afwijzing van een actuele en een heropende afsluiting. De onderzochte reservekopie bevat één open maandrecord en geen afgesloten maand. |
| Imports | **Deels ondersteund.** Eigenaarsroutering en het kopiëren van headers en chunks zijn aanwezig. De reservekopie bevat samenvattingen, zonder de afzonderlijke Firestore-subcollecties. De repetitie vergelijkt het gekopieerde resultaat met de bron, maar het aantal aanwezige chunks bewijst de volledigheid van de actieve generatie niet. Controleer ook tombstones, herstartverwijzingen en oorspronkelijke CSV-bytes. |
| Bankautorisaties | **Scopeschakel getest met mocks.** `bookUid` verlegt de boeklezing voor bestaande bindingsgegevens. Houd het providerregister, bindingsmetadata, accountprofiel-ID en UID samen. Test de gemigreerde scope, bestaand callbackverkeer en terugkeer naar het oude pad met synthetische bindingsgegevens. De lokale reservekopie bewijst welke financiële bankstructuren worden gebruikt. De autorisaties zelf staan in afgeschermde serveropslag. |
| Offline wijzigingen | **Geen migratiepad.** De migratie kan een openstaande lokale financiële outbox signaleren wanneer dat apparaat het gemigreerde boek probeert te openen. Importwachtrijen, conflicten, andere apparaten en lokale herstelgegevens worden door deze conclusie niet afgedekt. Inventariseer en bevestig voltooiing per apparaat vóór de schrijfpauze. Oefen ook een export met nog niet gesynchroniseerde wijzigingen. |
| Verwijzingen tussen boeken | **Geblokkeerd op de werkelijke structuur.** Alle vier bestaande gekoppelde overboekingen verbinden Gezamenlijk met Dion. De omzetter weigert zo’n paar. Een geplande overboeking met dezelfde grens wordt wel alleen aan het bronboek toegekend. Maak de toegestane verwijzingen expliciet en valideer beide kanten. Voor importvervanging, terugbetaling, voorschot, spaarinleg en spaardekking moeten volledige afhankelijkheden en bedragen vóór en na worden vergeleken. |
| Cloudopslag en herstel | **Deels ondersteund.** De repetitie accepteert een volledige v11-bron met chunkopslag. Zij zet de schrijfpauze vóór de conversie. Controleer de bron eerst volledig in een leesproef, zodat een ongeschikt formaat de bestaande route nooit onderbreekt. Een bestaande recordopslagmanifest of onvolledige periodebron stopt de omzetting. Terugzetten is geïmplementeerd voor een voorbereide proef. Herstel na activering en het veilig terugbrengen van daarna geboekte wijzigingen ontbreken. |

Minimale migratieacceptatie is een volledige broninventaris, een doorlopende afhankelijkheidscontrole, verificatie van alle actieve importgeneraties en vergelijking van rekenresultaten, maandafsluitingen en prognoses per maand. Oefen met de echte structuren in een afgeschermde omgeving en sluit onbekende gegevensvormen uit met een concrete foutmelding. Gebruik de huidige lokale reservekopieën als extra regressiefixture zonder ze op te nemen in de repository.

## 4. Visuele vergelijking

Chromium, 390 en 1280 px, vaste datum en synthetische gegevens. De bestaande Gezamenlijk-tab is vóór en na pixelgelijk in de vastgelegde viewports. Beide PNG-paren hebben dezelfde SHA-256. Voor een zelfstandig account verschijnt de persoonlijke titel Alex en staan Dashboard, Alex, Spaardoelen en Instellingen in de navigatie. De administratie start leeg. In een nieuw huishouden verschijnt Gezamenlijk. De instellingen tonen de uitnodigingsingangen en verdeelmethode. Gemeten horizontale overloop is nul in alle twaalf opnamen.

Het lege gezamenlijke desktopoverzicht toont in beide versies onder de transactietabel de tekst ‘Je persoonlijke uitgaven verschijnen hier’. Pas het woord *persoonlijke* daar aan naar *gezamenlijke*. Op mobiel vallen de onderste gezinsinstellingen onder de eerste viewport. Ze zijn via scrollen bereikbaar. De opnamen tonen Chromium-weergave op gesimuleerde schermformaten. [Open de twaalf opnamen in de visuele vergelijking](../../.cache/visual-account/index.html).

## 5. Uitrol en terugrol

Maak eerst één releaserevisie die de regressies oplost en opnieuw alle suites doorloopt. Repetities gebruiken Firebase-demo of een afzonderlijk acceptatieproject. Productiehandelingen beginnen pas na afzonderlijk akkoord.

1. **Voorbereiden.** Leg de huidige webbuild, Rules-revisie, Functions-revisies en serverconfiguratie vast. Exporteer het financiële bronboek met generaties, imports, controlesommen en lidmaatschapsgegevens. Leg per apparaat vast dat financiële wijzigingen en importwachtrijen zijn verwerkt. Oefen zowel herstel vóór activering als herstel met nieuwe mutaties na activering.
2. **Firebase-regels eerst.** Publiceer de geverifieerde regels naast de bestaande opslagroute. Controleer oud lezen en schrijven, het verbod op directe lidmaatschapswijzigingen en afscherming van voorbereide boeken. Bewaar de vorige regelbundel.
3. **Cloud Functions daarna.** Publiceer de huishoudfunctie en de bankfunctie met beide opslagroutes. Controleer geverifieerde toegang, uitnodigingsrechten en de huidige bankbinding. Laat de bestaande cliënten op hun oude paden werken terwijl de nieuwe app wordt voorbereid.
4. **Migratie voorbereiden.** Neem een onderhoudsvenster. Pauzeer voor het betrokken huishouden bronmutaties en bankimports. Leg de bronversie vast, schrijf de doelboeken zonder gebruikersrechten en controleer inhoud en bedragen door ze terug te lezen. Stop en herstel de oude route bij een afwijking.
5. **Webapp en activering op elkaar afstemmen.** Publiceer de nieuwe webbuild met een eigen release-ID, cache en assetversies. Controleer dat deze beschikbaar is en met de oude opslagroute én de nieuwe functies kan werken. Activeer daarna de geverifieerde profielkoppelingen in één transactie binnen hetzelfde onderhoudsvenster. Een oud tabblad krijgt onder de nieuwe regels geen toegang tot het afgeschermde bronboek. Controleer herladen, beide leden, een zelfstandig account, een uitnodiging, bankstatus en een oude maand. Hervat het schrijven na acceptatie.
6. **Terugrol vóór activering.** Laat het oude bronboek gezaghebbend. Verwijder alleen geverifieerde, ongebruikte voorbereide doeldata en hef de blokkade op. Als de webbuild al actief was, publiceer een herstelbuild met een nieuwe cache-ID. Draai Functions en regels alleen terug als er nog geen nieuwe accounts met gegevens van afhankelijk zijn.
7. **Terugrol na activering.** Pauzeer schrijfacties, bankimports en nieuwe huishoudacties. Exporteer de drie actieve boeken, imports en alle nieuw bevestigde of lokale mutaties. Houd de databeveiliging actief. Gebruik in eerste instantie een herstelbuild die de nieuwe boeken blijft begrijpen. Terug naar de oude opslagroute kan pas na een gecontroleerde, geoefende terugzetting die ook mutaties sinds activering bewaart. Heropen uitsluitend de bedoelde oude route, herstel bankrouting en publiceer de bijpassende webbuild als één gecontroleerde omschakeling.

Een aparte lokale proef met de echte service worker wisselde onder dezelfde loopback-URL van c7af21e naar cd39693 en terug. Met netwerk vóór iedere wissel laadde Chromium beide versies daarna ook offline. Beide builds gebruikten dezelfde releaseaanduiding en cache. Daardoor is in deze proef geen scheiding tussen de twee releases bewezen. De proef valideert geen terugrol van gesplitste boeken.

Harde voorwaarden voor publicatie zijn een groene bestaande suite of aantoonbaar gelijke basisafwijkingen, een geslaagde repetitie op de volledige actuele gegevensstructuur, een apart PWA-release-ID en een bewezen herstelroute na activering.


## 6. De drie leidende documenten op GitHub

GitHub-main is via de connector en de Git-remote gecontroleerd op `c7af21e2e25a`. In de root staat al `PRODUCT.md`. `AGENTS.md` en `DESIGN.md` ontbreken. De drie bureaubladbestanden zijn gelezen en dienen als bron voor de latere documentatiecommit op de werkbranch. Deze publicatiecontrole heeft niets naar GitHub geschreven.

| Document | Overlap, conflict en verwerking |
| --- | --- |
| AGENTS.md | Het meegestuurde bestand legt de werkwijze centraal vast en verwijst naar de al aanwezige `README.md` en `docs/FINIZE-TESTEN.md`. Behoud die technische instructies op hun eigen plek. Link in README naar AGENTS. De huidige opdracht geeft toestemming om de volledige bestaande suite te draaien. |
| DESIGN.md | Versie 1.2 is de leidende ontwerpstandaard. Het document merkt de integrale implementatie en test expliciet als open aan. De oude inventaris met circa 290 kleuren is geen tweede paletstandaard. In de huidige GitHub-tree is die inventaris niet gevonden. Oudere dashboard- en releaseverslagen blijven als historisch bewijs staan. Markeer bijvoorbeeld `docs/v118-p3-dashboard-design.md` historisch. Die beschrijft een vroegere layout vanaf 1100 px en een andere kaartindeling. Het verschil met de grens van 1024 px en de nieuwe kaartstandaard wordt hiermee zichtbaar. De huidige app gebruikt nog systeemlettertypen en delen van de historische CSS. Deze controle past de app niet aan het nieuwe designsysteem aan. |
| PRODUCT.md | Het meegestuurde bestand is uitgebreider dan GitHub-main en de lokale featurebranch. Het beschrijft nog één huishouden met precies twee leden, twee vooraf gekoppelde accounts en een volledig deelbare persoonlijke tab. De goedgekeurde update voegt zelfstandige accounts, maximaal twee leden, uitnodigingen en vrije maandpercentages toe. De nieuwe deelroute levert een beperkt maandoverzicht. Neem de bijlage als basis en behoud de goedgekeurde wijziging als expliciete actualisatie, met een beschrijving van wat daadwerkelijk gedeeld wordt. |
| PRODUCT.md en maandafsluiting | De bijlage zegt dat Finize geen harde afsluiting kent en maanden niet worden vergrendeld. De actieve code schrijft afsluitsnapshots en blokkeert directe wijzigingen aan maanden met status `afgesloten` of `correctie-nodig`. Heropenen of expliciete correctie is aanwezig. Dit is een wezenlijk verschil met gevolgen voor migratie. Bewaar beide bevindingen zichtbaar en los de productafspraak op vóór een wijziging aan de afsluitlogica of opname als definitieve producttekst. |
| README en oudere verslagen | README beschrijft de huidige oude opslagpaden. Voor publicatie moet het document de UID- en huishoudpaden, de overgang en het afzonderlijke uitrolproces noemen. Behoud de historische verklaringen voor oudere releases als context. Verwijs centraal naar de drie nieuwe bronbestanden en naar het bestaande testplan. |

Verwerk de drie documenten na een succesvolle publicatiecontrole in een afzonderlijke documentatiecommit op de werkbranch. Daarmee blijft de wijziging aan de aangeleverde tekst zichtbaar in review. Laat oudere documenten staan als geschiedenis en los belangrijke tegenstrijdigheden op in het verslag en de centrale verwijzingen. De webapp en productiedata vallen onder het afzonderlijke publicatieakkoord.
