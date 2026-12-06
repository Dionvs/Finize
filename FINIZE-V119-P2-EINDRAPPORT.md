# Finize V119-P2 — Eindrapport

De kandidaat voor lokale opslag en synchronisatie staat in de lokale Git-worktree codex/finize-v119-p2. De bron is GitHub-main d0320d8063727cb686a10020fd04ca402a686171, V118-r56. De afsluitende runtimekandidaat is 0b0bc894382bb7b805eb435f398953e5784c430e. De novemberruns gebruikten 08546228d2377690d6ac085989bc468a9d20432d. Daarna is uitsluitend de compatibiliteit bij het aannemen en bewerken van een experimentele, gedeeltelijke maandwerkset hersteld. De reguliere opslagroute in de novemberruns bleef gelijk. Productiegegevens, Firestore-regels, de PWA-release en bankproviders zijn buiten de proef gebleven.

## Wijzigingen

| Onderdeel | Wat is gewijzigd |
| --- | --- |
| Maand en tab | In src/core/runtime.js gebruikt getSelectedMonth de opgeslagen voorkeur van de actieve gebruiker en het actieve boek. Het bestaande maandveld dient als compatibele fallback. De picker commit geen financiële state. Bij het experiment met gedeeltelijke historie haalt de picker een ontbrekende maand via de bestaande expliciet geverifieerde periodeontvangst op. |
| Standaardmaand | ensureMonthData is verwijderd uit weergave, berekeningen, de maandkiezer en het openen van de budgeteditor. De bestaande read-defaults en budgettijdlijn bepalen de weergave. Een echte inkomenoverride materialiseert haar maandinkomensrecord binnen de transactie. Bestaande standaard- en historierecords worden behouden. |
| Lokale commits | household-store leest de kleine bewijskolommen van de head in dezelfde strikte transactie als de schrijfactie. De bestaande layout blijft vereist bij herstel, een nog ongeverifieerde heropening, een providerherstart en een aanvaarde periodeovergang. Alleen gewijzigd recordwerk, revisie, ontvangstbewijs en outbox worden als financiële wijzigingen vastgelegd. De volledige SHA blijft onderdeel van het compatibele opslagcontract. |
| Lokale serialisatie | De eerste normale commit berekent het geverifieerde basishash zo nodig. Volgende commits gebruiken het eerder bevestigde hash van exact dezelfde afgesloten werkset. Een gewone operatie maakt geen volledige fysieke state-graaf meer vooraf aan. De fysieke voorbereiding blijft behouden voor importjournalen en voor nieuw aangekomen experimentele perioden. Het eerste importjournal kan het eerder geverifieerde materiaal daardoor hergebruiken. |
| Duurzame outbox | De drain vereist een passende blijvende operatie en receipt. Een leeg boek krijgt een no-op. Bij een bevestiging wordt de gedekte outboxrange op revisie opgeruimd met behoud van individuele operationReceipts. Een oudere tab mag geen ongedekte acquisitie als nieuwe financiële wijziging publiceren. De bestaande importwachtrij geeft afzonderlijk aan wanneer bestandsgegevens nog moeten worden gepubliceerd. |
| Cloudreads | attachSnapshot gebruikt de volledige identiteit van een bevestigde generatiepointer. Digest, revisies, generatie-ID, commit-ID, chunks en statemetadata moeten overeenkomen. Identieke meldingen tijdens een lopende ontvangst starten geen tweede fetch. Een bekende eigen publicatie hergebruikt de servergecontroleerde chunks uit die publicatie. Een onbekende descriptor wordt opnieuw opgehaald en gecontroleerd. De onafhankelijke chunkreads lopen in groepen van maximaal acht en worden in vaste volgorde gevalideerd. |
| Documentatie en regressies | README en ontwikkelstatus beschrijven de compatibele opslagroute. De proeven meten lege en dubbele echo’s, maandselectie, een burst van vijf operaties, identiteitsverschillen en leesconcurrentie. |

De decoder, Firestore-writer en het generatieformaat behouden hun bestaande gegevenscontract. Per generatie blijft de volledige snapshot het cloudformaat. De transactie voor de generatiepointer en importheaders blijft de bestaande versiecontrole gebruiken. Er is geen nieuwe store, schema-upgrade, productiemigratie of tweede wachtrij. Dezelfde bestaande volledige laadroute biedt terugval wanneer de complete werkset ontbreekt of de lokale basis is gewijzigd.

## Performance

De brongetallen gelden voor de hele administratie. De ongewijzigde P1-fixture spreidt bronnen over 24 maanden en twee rekeningen. Bij 5.000 bronnen staan 208 à 209 bronnen per maand over beide rekeningen samen in het boek, plus de afzonderlijke financiële effecten per bron. Het actieve dashboard opent één maand. Een schaalproef met 10.000 bronnen bevat 416 à 417 bronnen per maand over beide rekeningen.

Windows Chromium 140, mobiele viewport 390 × 844, touch en Europe/Amsterdam. De browser leest twee rekeningen, 24 historische maanden, 52 saldowaarnemingen en vijf tot 40 importbatches afhankelijk van de reeks. De P1-instrumenten meten zichtbare grafiekgereedheid en opslag tot duurzame afronding. De schaalproeven draaiden zonder gelijktijdige zware testreeks. Desktopemulatie levert geen bewijs over iOS of Android.

| Bronnen in het boek | CPU | IndexedDB-gets bij één lokale transactie, r56 → P2 | Duurzaam opslaan, r56 → P2 | Warme grafiek gereed, r56 → P2 |
| ---: | --- | ---: | ---: | ---: |
| 100 | 4× vertraging, gepaarde controle | 2.549 → 561 | 3,62 → 1,87 s | 7,11 → 7,66 s |
| 1.000 | 4× vertraging, r56 uit P1 | 17.501 → 3.503 | 8,60 → 9,48 s | 11,25 → 34,69 s |
| 5.000 | 1×, gepaarde controle | 84.270 → 15.761 | 16,26 → 6,03 s | 18,56 → 18,58 s |

De gecorrigeerde runner controleert vóór de interacties expliciet dat het dashboard november 2026 heeft geopend. Bij 100 en 5.000 komt r56 uit een extra lokale controle op dezelfde host. De P1-tijd bij 1.000 bronnen dateert van de eerdere meetreeks. Op deze host kwam r56 bij 100 bronnen opnieuw uit op 7,11 s voor de grafiek, tegenover 2,84 s in P1. Die afwijking laat zien dat de wandtijden gevoelig zijn voor de meetomstandigheden. De 11,25 s uit P1 bij 1.000 bronnen is de mediaan van drie runs. De overige tabelwaarden zijn telkens één waarneming per versie. De technisch sterkste vergelijking is het aantal verrichte opslagbewerkingen.

De kleine proef deed circa 78% minder get-aanroepen en de 1.000-proef circa 80%. Het aantal fysieke payloadhashes tijdens de edit daalde van 2.761 naar 856 bij 100 bronnen en van 19.066 naar 5.762 bij 1.000. Het aantal gemeten put-aanroepen bleef zes. De instrumentatie meet geen complete byteboekhouding van alle fysieke writes. Bij 5.000 daalden de get-aanroepen 81%, de payloadhashes van 90.948 naar 26.340 en de gemeten payloadserialisaties van 110.163 naar 30.340. De duurzame opslagactie duurde 63% korter. De maandwissel eindigde in 12,11 s tegenover 24,53 s. De warme grafiek was in beide versies rond 18,6 s afgehandeld. De eerste zichtbare saldo-informatie verscheen op 9,68 s in r56 en 9,42 s in P2. In beide runs waren er vijf JavaScript-long-tasks. De broneditor opende in 106 ms in r56 en 137 ms in P2.

De aanvankelijke P2-meetreeks heeft de lokaal bewaarde maand niet gewist bij het wisselen van een leeg testboek naar de schaalfixture. De 4×-run bij 5.000 overschreed daarin de grafiekgrens van 120 s. De aanvullende 10.000-proef op 1× voltooide twee warme runs en één duurzame transactie. Die transactie verrichtte 28.857 IndexedDB-gets. Deze runs blijven beschikbaar als diagnose. De tabel gebruikt voor de maandafhankelijke vergelijking de gecorrigeerde runs.

Het aantal IndexedDB-reads bij een echte heropening bleef ongeveer gelijk. Er waren bijvoorbeeld circa 18.000 bij 1.000 bronnen. Dat past bij het bestaande lokale validatie- en reconstructiepad. De verbeteringen aan de commitroute leveren op deze host geen bewijs voor een snellere heropening. De 300 ms was in de gemeten P2-schaalproeven buiten bereik.

De lokale auditmap finize-v119-p2 bevat benchmark.cjs, de meetrunner meetoverzicht.cjs, de ruwe novemberbestanden, de gepaarde r56-controles en het financiële A/B-bewijs. Voer benchmark.cjs uit met het pad naar de broncheckout. Gebruik AUDIT_MODES=warm, AUDIT_CPU=4 en AUDIT_COUNTS=100,1000 voor de eerste vergelijking. Gebruik AUDIT_CPU=1 en AUDIT_COUNTS=5000 voor de gepaarde schaalproef. P1 heeft het ongewijzigde fixtureprofiel en de oorspronkelijke nultijden vastgelegd.

- [November P2 bij 100 en 1.000 bronnen](C:/Users/dionv/Documents/Codex/audits/finize-v119-p2/november-p2-100-1000.json)
- [November P2 bij 5.000 bronnen](C:/Users/dionv/Documents/Codex/audits/finize-v119-p2/november-p2-5000.json) · [Gepaarde r56-controle bij 5.000](C:/Users/dionv/Documents/Codex/audits/finize-v119-p2/matched-5000-r56.json) · [r56-controle bij 100](C:/Users/dionv/Documents/Codex/audits/finize-v119-p2/control-100-r56.json)
- [Aanvullende 10.000-diagnose](C:/Users/dionv/Documents/Codex/audits/finize-v119-p2/p2-10000.json) · [Eerste 4×-diagnose](C:/Users/dionv/Documents/Codex/audits/finize-v119-p2/p2-100-1000-5000.json)
- [Synthetische financiële A/B-uitkomsten](C:/Users/dionv/Documents/Codex/audits/finize-v119-p2/financiele-pariteit.json) · [Bewijs voor lokale terugrol](C:/Users/dionv/Documents/Codex/audits/finize-v119-p2/r56-p2-terugrol.json)

## Tests en financiële integriteit

- 1.416 Node-regressies geslaagd. Build, reproduceerbare output, JavaScript-syntax en CSS-controle geslaagd. De CSS-controle meldt de bestaande ongedefinieerde token --line.
- 88 toepasselijke browsergevallen in de reguliere regressie, waarvan 87 in de gezamenlijke run en de proef met twee tabs afzonderlijk na correctie van de fixture. De oude fixture hield geen rekening met het reeds bestaande migratiebewijs in de outbox. De vervolgproef verifieert dat de eerste tab en die oorspronkelijke migratie beide behouden blijven bij een afgewezen stale write en een geslaagde herhaling na herladen.
- 29 integrale browser- en SDK-proeven geslaagd op één vastgelegde runtime. Ze omvatten r54/r55-herstel, r56-opstart, onderbroken verbinding, echte lokale Auth-/Firestore-emulators, dubbele echo’s en experimentele importopslag. In de kleine r56-compatibiliteitsfixture was het saldo na 707 ms zichtbaar en waren drie transacties en twee planningswijzigingen na 1.036 ms duurzaam bevestigd vanaf het begin van de navigatie. Cloudcontrole rondde pas rond 17,4 s af. De afzonderlijke periodeschrijfproef bleef binnen het bestaande schrijfmaximum. De eerste edit schreef 125.469 bytes bij 20 en 128.908 bytes bij 100 bronnen. [Afsluitende integrale testlog](C:/Users/dionv/Documents/Codex/audits/finize-v119-p2/p2-final-sdk-browser-confirmed.log)
- In een afzonderlijke A/B-browserproef zijn prognose, maandresultaat, categorie-uitgaven, budget, vaste lasten en spaardoelen voor september, oktober en november diep vergeleken op drie rekeningcontexten. De uitkomsten zijn identiek vóór en na een budgetwijziging vanaf oktober, een fictieve vaste last vanaf oktober en één duurzame transactie van € 18,47. September bleef inhoudelijk gelijk. De transactie is één keer aanwezig in IndexedDB. Het opnieuw bekijken van september wijzigde geen financiële uitkomst.
- Met dezelfde lokale IndexedDB kon r56 direct lezen en schrijven na P2. Na opnieuw openen met P2 stonden de twee aparte operaties en receipts nog in de juiste volgorde. Dit bewijst compatibiliteit in het synthetische legacyboek.

## Acceptatiecriteria

| Criterium | Beoordeling |
| --- | --- |
| Maandselectie en een lege wachtrij publiceren nul generaties | Bewezen in de browserintegratie met testcloud. De revisie, maanddefaults en outbox bleven gelijk. |
| Geen historische laadgang bij een complete geverifieerde werkset | Bewezen voor hergebruik in dezelfde sessie en de headcontrole van de normale schrijftak. Een heropening zonder werkset controleert de volledige historie. |
| Gebundelde verwerking met individuele ontvangstbewijzen | Bewezen voor vijf geordende lokale commits in één generatie, ook na het wissen van de tijdelijke drainmelding. |
| Geen dubbele hydratatie bij dezelfde bronpointer | Bewezen voor eigen publicatie, herhaalde bevestiging en gelijktijdige identieke melding. Andere descriptors blijven door de integriteitscontrole lopen. |
| Transacties, financiële uitkomsten, offline, scope, autorisatie, import en herstel | Gelijk in de vergeleken A/B-financiën en gedekt door de toepasselijke lokale en emulatorregressies. Fysieke telefoon en productiegegevens blijven buiten dit bewijs. |
| Minder lees- en opslagwerk, duurzame lokale bediening richting 300 ms | Minder fysieke reads en minder payloadserialisatie gemeten. De totale opslagtijd overschrijdt 300 ms in de schaalproeven. De cruciale volledige financiële SHA en bredere kandidaatcontrole schalen nog mee met de omvang van het boek. |

## Beperkingen en terugrol

- Een heropening in een nieuwe runtime laadt de volledige financiële stand. De gerichte hergebruikroute geldt binnen dezelfde sessie nadat de duurzame head en de werkset overeenkomen. Het langste resterende werk bestaat uit het reconstrueren van de volledige state bij opstart en de brede financiële berekeningen en renders.
- De canonieke financiële hash en validaties blijven behouden. De doelwaarde van 300 ms moet op de fysieke referentietelefoon in P7 worden gevalideerd. Vergelijk desktopemulatie op dezelfde CPU-instelling en hetzelfde eindpunt.
- Een zichtbare voorkeur wordt op dit apparaat per UID en boek opgeslagen. Een oudere versie leest zijn eigen eerdere voorkeur uit de financiële metadata. De financiële opslag blijft leesbaar met het bestaande schema v11 en databaseversie 4. Bij een lokale terugrol hoort eerst bevestiging dat actieve tabbladen gesloten zijn en uitstaande schrijfacties passend zijn bewaard.
- Onbekende en oudere cloudbases behouden de bestaande herstel- en conflictbeoordeling. De kandidaat is uitsluitend lokaal beschikbaar en heeft geen productierelease nodig om beoordeeld te worden.

## Advies voor P3

Begin P3 na afzonderlijk akkoord met het direct lezen van de nieuwste geldige bankwaarneming per rekening. Gebruik de P2-commit en receipts vervolgens voor een aparte importbundelingsproef met de zeven dagen en twee rekeningen uit P1. Meet saldozichtbaarheid en transactionele verwerking afzonderlijk. Neem maandgrensbewijs voor november mee in een afzonderlijk, read-only onderzoek voordat een herstelactie wordt voorgesteld.
