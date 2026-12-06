# Finize V119-P3 — eindrapport

P3 staat op ontwikkelbranch `codex/finize-v119-p3`, vanaf de geaccepteerde P2.1-commit `007736a`. Die bevatte bij aanvang de actuele GitHub-main `d0320d8` (V118-r56). P3 is lokaal opgeleverd. P4.1 en P4.2 zijn technisch uitgewerkt ter beoordeling.

## Bankverwerking

De bankservice leest het nieuwste bruikbare saldo via een verwijzing in de bestaande beveiligde bankmetadata. Handmatig en gepland ophalen gebruiken dezelfde validatie en selectie. Het saldo, het oorspronkelijke providertype en de ophaaltijd komen uit één observatie. De bankdatum en het banktijdstip blijven afzonderlijk beschikbaar. Bij XPCD zonder banktijd gebruikt Finize het ophaaltijdstip met expliciete bronvermelding voor planning. Geboekte ijkpunten blijven gebonden aan de bestaande criteria.

De client toont bij heropening de lokaal bekende stand zodra het boek beschikbaar is. Zodra de geautoriseerde cloudbasis beschikbaar is, worden de nieuwste bankobservaties parallel per rekening gelezen. Een nieuw bedrag kan al op de kaart staan terwijl de import nog wacht. Prognoses blijven op de laatst berekende basis staan met een actualisatiestatus. Bij blokkade van een import kan de geverifieerde saldo-observatie onafhankelijk via de bestaande financiële schrijver worden opgeslagen.

Vervolgens haalt de client een begrensde pagina op per rekening, maximaal acht snapshots en circa 2 MiB. Overlappende boekingen worden via de bestaande bankidentiteit ontdubbeld. Nieuwe bronregels gaan in boekingsvolgorde naar Nakijken. Categorisaties, expliciete goedkeuring, bronversies, bronpayloads en verwijderbewijzen blijven behouden. De commit volgt de bestaande volgorde voor financiële wijzigingen en schrijft hetzelfde importjournaal, IndexedDB-operatiebewijs en dezelfde outbox. Zodra de cloudpublicatie is bevestigd en er geen bijbehorende importoperatie meer uitstaat, mag elke run met slot en run-ID worden bevestigd. Een herhaald ontvangstverzoek is idempotent. De gebruiker kan tijdens netwerkreads en tussen commits doorwerken.

De geplande observatie op dag één om 00:01 Nederlandse tijd wordt met het slot en de oorspronkelijke rekeningbinding bewaard. Een gedateerde CLBD van de afgesloten dag heeft bij dezelfde geplande ophaling voorrang. Anders gebruikt de recap een bruikbare verwachte, beschikbare of geboekte stand uit dat slot als planningssaldo. Een latere waarneming kan het oorspronkelijke slot niet vervangen. Bij ontbrekend slotbewijs toont de recap de status en blijft de daarvan afhankelijke spaarruimte onbekend.

## November 2026

De alleen-lezen controle vond de twee afgevinkte records voor `2026-12-01T0001`. Hun compacte saldobewijzen hebben per rekening hetzelfde Firestore-aanmaaktijdstip als het originele slotdocument. Run-ID, rekeningbinding, werkelijke ontvangsttijd, type en bedrag sluiten aan op de al aanwezige financiële bron en dekking. ING leverde XPCD met een banktijdstip en zonder afzonderlijke referentiedatum. De twee werkelijke ophaaltijden waren 00:01:07,995 en 00:01:10,626 Nederlandse tijd. De droge selectie gaf voor beide het oorspronkelijke XPCD-planningssaldo terug.

De live canonieke records missen de slotverwijzing. Eenmalig herstel kan met een append-only saldo-operatie per boek. Controleer direct vóór uitvoering opnieuw slotdocument, compacte bron, run-ID, fysieke rekening en actuele boekrevisie. Voeg per rekening één onveranderlijke maandgrensobservatie toe met een deterministische identiteit en laat de bestaande writer de opslag en cloudpublicatie bevestigen. Controleer bij herhaling dezelfde bronidentiteit en laat de oorspronkelijke transactie-import en bestaande historie intact. De productiecontrole maakte geen schrijfverzoek en startte geen banksynchronisatie. [Geanonimiseerd lokaal bewijs](.cache/p3/november-evidence.jsonl)

## Acceptatie en regressies

| Controle | Uitkomst |
| --- | --- |
| 1–3 Nieuwste stand, gelijke bronbehandeling, consistente tijd | Dienstenproef en browserproef bevestigden de actuele stand vóór de wachtrij. Dezelfde selectie werkt bij handmatig en automatisch ophalen. De kaart toont bedrag, type en tijd uit dezelfde observatie. |
| 4–5 Zeven dagen, twee rekeningen, deduplicatie | Veertien snapshots met overlap leverden veertien unieke bankregels, veertien observaties en veertien afzonderlijke dekkingsbewijzen op. Beide bundels kwamen in Nakijken. |
| 6–7 Keuzes en normaal gebruik | Gerichte regressies bevestigden eerdere keuze, goedkeuring, verwijderbewijs, herimport en een handmatige categorieaanpassing tijdens een geblokkeerde bankread. De dashboardcontainer bleef gemount. |
| 8 Onderbreking en ontvangstbewijs | Met de echte Firebase SDK tegen geïsoleerde Auth- en Firestore-emulators: verbinding onderbroken na het lezen van de importbasis, lokaal receipt aangetoond, pagina gesloten, heropening en cloudpublicatie bevestigd door een tweede client. Beide runs zijn daarna bevestigd. Eén cloudgeneratie en één effect voor de overlappende bron. |
| 9–10 Historisch slot en november | Synthetische tests voor ontbrekend bewijs, vertraagde ophaling in het geplande slot, XPCD, gedateerde CLBD, jaarovergang en latere standen. November-productiebewijs voor twee rekeningen aangetoond. Productieherstel staat nog ter beoordeling. |
| 11 Financiële pariteit | P2.1 en P3 vergeleken over drie maanden, drie rekeningcontexten en drie financiële bewerkingen. De normale uitkomsten zijn gelijk. De regressies dekken de bedoelde selectieverschillen voor historische planningssaldi en geldig XPCD. |
| 12 Minder verwerking | De onderstaande gepaarde browserproef toont een afname van bevestigde lokale importcycli, reads en herberekeningen bij gelijk eindresultaat. |

Geslaagd zijn 285 gerichte Node-regressies, 47 browsertests, één Firebase SDK-herstelproef, één Functions-HTTP-proef en vijf native Firestore-retentieproeven. Syntax, CSS en de reproduceerbare build zijn gecontroleerd. De CSS-controle meldt de bestaande ongedefinieerde token `--line`. De brede releasevalidatie en echte toestelmetingen horen bij P7. [Node](.cache/p3/unit.log) · [Browser](.cache/p3/browser-final.log) · [SDK-herstel](.cache/p3/sdk.log) · [Retour naar P2.1](.cache/p3/rollback.log)

## Performance tegenover P2.1

Chromium op dezelfde Windows-host, drie opeenvolgende runs per versie, viewport 390 × 900. Het boek was al geladen voordat de teller startte. Beide versies kregen dezelfde twee rekeningen, zeven dagen met overlappende bronregels per rekening en een gecontroleerde wachttijd op de serverrespons. De browser gebruikte echte IndexedDB en een lokaal model van cloudimportheaders en -chunks. Tijden zijn mediaan en spreiding in milliseconden. De A/B-cijfers meten dit specifieke banksynchronisatiescenario.

| Meetpunt | P2.1 | P3 |
| --- | ---: | ---: |
| Nieuwste bedrag zichtbaar na start bankinhaal | 1.196 [1.138–1.237] | 29 [26–30] |
| Bankinhaal gereed na lokale opslag en gesimuleerde ACK | 2.476 [2.400–2.556] | 597 [568–597] |
| IndexedDB get en getAll | 6.459 | 1.256 |
| Volledige financiële kandidaatvalidaties en duurzame importcommits | 14 | 2 |
| Gecontroleerde opslagrecords | 714 | 120 |
| Volledige state-serialisaties | 168 | 24 |
| Volledige reconstructies tijdens de meting | 0 | 0 |
| Importlijstreads | 28 | 4 |
| Financiële projectieaanroepen | 728 | 104 |
| Grafiekberekeningen | 14 | 2 |
| Volledige tabrenders | 0 | 0 |
| Aanroepen voor cloudpublicatie in de testopstelling | 14 | 2 |
| Ontvangstverzoeken met individuele runbewijzen | 14 | 2 |
| JavaScript-taken vanaf 50 ms | 0 | 0 |

De 1.256 reads tellen aanvragen en geven geen exact aantal fysiek geladen records. De browser-ACK en publicatieduur zijn lokaal gesimuleerd. De aparte SDK-herstelproef bevestigde wel de werkelijke publicatievolgorde tegen Firestore. P3 heeft nog geen duurzame maandprojecties. Beide importcommits gebruiken de bestaande volledige kandidaatvalidatie.

Een aparte bronproef met twee rekeningen, 23 historische maanden, zeven overlappende snapshots en 168 nieuwe bronregels vergeleek alleen staging in Node. Alle bestaande en nieuwe bronregels kwamen overeen. Het aantal stagingcycli daalde bij elk volume van veertien naar twee.

| Bestaande bankbronnen | P2.1 mediaan staging | P3 mediaan staging |
| --- | ---: | ---: |
| 100 | 72 ms | 46 ms |
| 1.000 | 260 ms | 63 ms |
| 5.000 | 1.188 ms | 187 ms |
| 10.000 | 2.633 ms | 406 ms |

De bronschaalproef meet alleen in-memory staging. De boek- en importkopieën blijven meegroeien met de historie. De P2.1-referentie voor de volledige heropening bij 1.000 bronnen blijft 33,45 s tot grafiekgereedheid en 9,95 s voor één duurzame wijziging in die 4× CPU-proef. P3 heeft voor gewone heropening en lokale wijziging geen nieuwe prestatienorm aangetoond. De [V119-roadmap](FINIZE-V119-ROADMAP.md) legt alle doelen en de integrale meetopzet vast. [Browser P2.1](.cache/p3/p21-paired.log) · [Browser P3](.cache/p3/p3-paired.log) · [Bronproef](.cache/p3/staging-scale.jsonl)

## Gewijzigde bestanden en routes

| Bestanden | Wijziging |
| --- | --- |
| `functions/src/enable-banking.mjs`, `index.mjs`, `bank-registry.mjs`, `bank-retention.mjs`, `functions/build.mjs` | `readAutomatic`, compacte nieuwste-saldoweergave, selectie van begrensde inboxpagina’s, slotverwijzing en meerdere individuele receipts per ACK-verzoek. De scheduler schrijft dezelfde inbox en beveiligde saldobewijzen. |
| `src/import/enable-banking-adapter.mjs` | `stageProviderSnapshots`, `normalizeProviderBalances` en `applyProviderObservations` gebruiken één voorbereiding per importbundel en bewaren alle betrokken runbewijzen. De handmatige import gebruikt dezelfde staging. |
| `src/ui/bank-connection.mjs` | `catchUp`, `catchUpBook`, `ingestSnapshots` en `saveBalanceAfterImportFailure` vervangen het per-snapshot lezen, opslaan, renderen en bevestigen door een voorrangsread en een commit per rekeningpagina. |
| `src/core/current-account-balance.mjs`, `src/core/month-recap.mjs`, `src/core/runtime.js`, `src/ui/dashboard.mjs`, `src/ui/month-recap.mjs` | `selectMonthBoundaryBalance`, lokale saldo-update, bestaande vooruitblik behouden en zichtbare bankbron bij maandgrens of ontbrekend bewijs. |
| `app.js`, `index.html` | Gegenereerde bundels via het standaard buildproces. |
| `functions/test/bank-http.test.mjs`, `tests/automatic-bank-sync.test.mjs`, `tests/expected-balance-contract.test.cjs`, `tests/month-recap.test.cjs`, `tests/helpers/bank-multi-fixture.mjs`, `tests/v118-p5b-retention-emulator.test.mjs`, `tests/browser/v118-p5b-bank.spec.cjs`, `tests/browser/r55-sdk-recovery.spec.cjs` | Directe regressies voor snapshotbundels, autorisatie, selectie, bronhistorie, heropening en de gepaarde performanceproef. |

## Risico’s, terugrol en P4

- Eén grote rekeningpagina kan de bestaande schrijver tijdelijk bezetten. De huidige importbasis kan nog een volledige importlijst lezen en publicatie schrijft nog het bestaande volledige cloudformaat. P4.1 en P4.2 richten zich op het wegnemen van die schaalgrenzen in de normale lees- en schrijfroutes.
- Bij een onopgelost bronconflict blijft de betreffende rekeningpagina openstaan. De andere rekening kan doorwerken. De laatste bewezen stand blijft zichtbaar en een mislukte update blijft herkenbaar.
- De oude API blijft beschikbaar voor bestaande clients. Vóór de eerste nieuwe ophaling kan een oud boek de verwijzing naar het nieuwste saldobewijs missen. Het leest dan een begrensde set oude bewijzen en behoudt een bewezen lokaal saldo. Een oude client kan historisch slotbewijs in een eerder verwerkt boek missen. De afgeschermde maandgrensbron blijft beschikbaar voor herstel.
- Voor terugrol kan de oude frontend opnieuw de bestaande inbox en opslag gebruiken. Laat ontvangen bronnen, importjournals, operatiebewijzen en outbox intact. Publiceer bij een toekomstige terugrol eerst alleen de vorige code en controleer een openstaande bankbundel via de normale herstelroute. De geïsoleerde terugrolproef dekt duurzame operaties in het ongewijzigde opslagformaat. Een live terugrol met gemengde clientversies vraagt eigen verificatie.
- De technische koppeling tussen de naam 4xT en de werkelijke gebruikersflow blijft open. Voor P4-pariteit is een vastgelegde referentie met scherm, invoer, rekenpad en verwachte uitkomst.
- P4.3 blijft voorwaardelijk. Bij aantoonbare schaalgrenzen van de volledige canonieke verificatie volgt een afzonderlijke beslissing over migratie, integriteitsgaranties, oudere clients en rollback. De [technische voorbereiding voor P4](docs/FINIZE-V119-P4-VOORBEREIDING.md) bevat concrete interfaces, invalidatiebereiken, prioriteiten en proefopzetten.
