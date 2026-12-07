# Finize V119 — voortgang P4.1 en P4.2

Deze lokale kandidaat werkt voort op `75af1b6`, de oorspronkelijke P4.1-mijlpaal boven op V119.0. Dit verslag legt de afgeronde wijzigingen, het testbewijs en de openstaande acceptatiepunten vast. GitHub-main wees bij aanvang naar de getagde V119.0-release `2759947d`.

## Leesroutes P4.1

- Het rekeningoverzicht kan openen vanuit een eerder bevestigd resultaat. Het hergebruikt de bestaande renderer. De projectie is gebonden aan de scope, gebruiker, peildag, rekening- en bankbronnen en de importvingerafdruk. Een eerste of verouderde projectie volgt de bestaande gecontroleerde leesroute.
- Een persoonlijk dashboard met huishoudzakgeld controleert zowel de persoonlijke hoofdrevisie als de basis van het huishoudboek. De browserproef vergelijkt de weergave vóór en na warme heropening en controleert een nieuwe financiële uitkomst nadat de gezamenlijke planning is gewijzigd.
- Rekeningoverzichten hebben expliciete broncollecties. Bronovergangen bevatten waar beschikbaar de oude en nieuwe rekening- en periodegrenzen. Dashboard en recap gebruiken nog conservatieve invalidatie voor samengestelde financiële berekeningen.
- De banktransactieselector indexeert bronregels en importverwijzingen per aanroep. De eerste canonieke bron per identiteit blijft leidend. Tabweergaven delen de transactieprojecties en maandprognoses binnen één synchrone render, met behoud van dezelfde rekenfuncties en selectors.
- De gewone tabs en het spaardoelbeheerscherm hebben vanaf een warme dashboardprojectie nog de volledige financiële laadroute nodig. De volledige transactielijst leest en toont bewust alle beschikbare transacties. De renderer kan de lijst sneller samenstellen, maar selectie en weergave groeien nog mee met de lijst.
- In de broncode is een ontvanger voor bewezen historische planbases aanwezig. Er is nog geen actieve producer die het generatie- en ledenbewijs automatisch bij de oorspronkelijke maandafsluiting vastlegt. Historische spaarruimte zonder dat bewijs blijft onbekend. Een latere generatie kan die leemte niet vullen.

## Schrijfroutes P4.2

- De handmatige invoer en de bestaande aanroep voor handmatige opslag gebruiken één gevalideerde route binnen de bestaande financiële commitvolgorde. De voorafgaande proefmutatie op een tweede volledige kopie is verwijderd. Bij invoerfouten blijft dezelfde validatieboodschap beschikbaar.
- Bij een losstaande uitgave zonder spaardoel-, bron- of ledgerafhankelijkheid slaat de gedeelde verwerking de onnodige spaarreconciliatie over. Mutaties met koppelingen behouden de bestaande berekeningen. De validatie hergebruikt één projectieresultaat voor actieve en inactieve dekking en spaareffecten.
- De canonieke commit schrijft bij de gemeten toevoeging dezelfde twee gewijzigde financiële records, transactie en metadata, naast de bestaande hoofdrecord-, outbox-, projectie- en ontvangstgegevens. Opslag blijft strikt atomair en de SHA-256 loopt over dezelfde canonieke JSON-bytes. Bij afwijkende revisie en scope blijft de bestaande conflictbehandeling gelden.
- De typen en de gerichte schrijfwerkset uit het P4.2-plan zijn nog open. Voor de eerste wijziging vanuit een warme projectie blijft de volledige geverifieerde bronlezing nodig. De bestaande commit blijft het financiële model en de canonieke bytevolgorde als geheel valideren. Aanpassen en verwijderen blijven beschikbaar via de bestaande writer. De breedte van die routes is nog niet teruggebracht tot een bewezen recordset.
- Cloudpublicatie blijft afzonderlijk van de lokale opslag. De bestaande writer houdt generatiepublicatie achter de uitgestelde outbox. Aan de bestaande profiler zijn afzonderlijke spans toegevoegd voor handmatige verwerking, canonieke serialisatie, SHA-256 en publicatiewandkloktijd.

## Validatie en financiële gelijkwaardigheid

- 156 gerichte Node-tests voor bankselectie, administratie, maandrecap en rekeningstand slaagden na de wijzigingen aan de leesroutes.
- 246 gerichte Node-tests op de kandidaat voor transactieverwerking, spaardekking, spaarledger, handmatige invoer en maandrecap slaagden. Deze groep overlapt met de eerdere reeks en mag niet worden opgeteld als unieke regressiedekking.
- De drie versies leveren bij een gepaarde fictieve proef met 108 bankbronnen, drie maanden en drie rekeningcontexten exact dezelfde transactieregels, bedragen in eurocenten, prognoses en historische maandgegevens. Dit geldt ook na toevoegen, aanpassen en verwijderen van dezelfde handmatige uitgave. De gerichte browserproeven vergelijken de dashboardteksten en rekeningcenten. De tweeboekenproef controleert het gewijzigde zakgeld in hele eurocenten na veroudering van de huishoudbasis. De vergelijking over alle rekeningen, maanden en nieuwe projectietypen is nog open.
- In de eerste leesreeks slaagden 38 van 42 proeven. De oorspronkelijke P4.1-mijlpaal reproduceerde drie fouten, bij CSV-focus, een negatieve prognose en een desktop-resizeverwachting. De vierde proef, met overlappende prognoseverzoeken, slaagde bij gerichte herhaling op de oorspronkelijke mijlpaal en de aangepaste leesroute.
- In de eerste schrijfreeks slaagden 58 van 63 browserproeven. Vier invoerproeven vonden logging bij verwachte validatiefouten. De vijfde test las verschillende versies van de inline build en de losse bron tijdens een herbouw. Na correctie en een stabiele build slaagden 19 gerichte browserproeven, inclusief die vijf gevallen. De laatste wijziging aan renderhergebruik is aanvullend op de getroffen lees- en invoerproeven gecontroleerd.
- Zeven gerichte browserproeven op de laatste build en drie lokale Firebase Auth- en Firestore-proeven slaagden. De laatste groep controleerde de bekende cloudgeneratie, herstel na een verloren ontvangstbevestiging en gelijktijdige wijzigingen na netwerkherstel.
- Build, gegenereerde bestanden, syntax en CSS zijn gecontroleerd. De bekende CSS-melding voor `--line` blijft aanwezig. De integrale regressiesuite en fysieke p95-acceptatie blijven open. Alle uitgevoerde proeven gebruikten fictieve gegevens.

## Herstelpunten

- `v119.0` en `2759947d` wijzen naar de productiebron.
- `checkpoint/v119-p41-original` en `75af1b6` bewaren de oorspronkelijke lokale P4.1-mijlpaal.
- `checkpoint/v119-p41-read-routes` en `4a8734f` bewaren de eerste uitbreiding van de leesroutes, vóór de wijzigingen aan handmatige opslag.
- `checkpoint/v119-p41-p42-local` en `43234a3` wijzen naar deze lokale kandidaat. Een terugrol zet de code terug naar het gekozen punt en laat IndexedDB, back-ups, bankbewijzen, ontvangstbewijzen en outbox intact.

## Prestatiemetingen

De drie versies gebruikten dezelfde fictieve schaalfixture met twee fysieke rekeningen, 24 maanden en 52 saldowaarnemingen, Chromium 140.0.7339.186, viewport 390 × 844, 1× CPU en warme service worker. De opstartkolommen zijn medianen uit drie waarnemingen. De opslagkolommen bevatten één bevestigde toevoeging per schaal. De V119.0- en oorspronkelijke P4.1-kolommen komen uit de bewaarde metingen van de mijlpaal met deze opstelling. De gecombineerde meting demonstreert de lokale gezamenlijke route. De laatste wijziging aan exacte cloudmanifestcontrole voor persoonlijk zakgeld verandert dat meetpad niet.

| Bankbronnen | Dashboard gereed V119.0 | Oorspronkelijk P4.1 | Lokaal gecombineerd | Uitgave duurzaam V119.0 | Oorspronkelijk P4.1 | Lokaal gecombineerd |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 556 ms | 258 ms | 253 ms | 130 ms | 264 ms | 236 ms |
| 1.000 | 2.056 ms | 253 ms | 267 ms | 700 ms | 1.376 ms | 1.284 ms |
| 5.000 | 8.709 ms | 255 ms | 246 ms | 3.095 ms | 6.228 ms | 5.208 ms |
| 10.000 | 19.930 ms | 253 ms | 247 ms | 5.714 ms | 12.581 ms | 10.483 ms |

In de gecombineerde reeks verscheen de interface op mediaan 220, 230, 213 en 214 ms. De financiële gereedheid volgde later, zoals in de tabel. De gemeten warme starts deden geen canonieke reconstructie. Primaire rekeningdetails openden in 28, 29, 28 en 27 ms zonder canonieke reconstructie. Na elke gemeten toevoeging bevestigde een afzonderlijke teruglezing het transactierecord.

V119.0 laadt de volledige administratie bij opstart. Oorspronkelijk P4.1 en de gecombineerde kandidaat openen sneller en laden het nog ontbrekende financiële boek bij de eerste schrijfhandeling. De eerste toevoeging in de kandidaat haalt het doel van 300 ms bij 100 bronnen. Bij grotere schalen overheerst de volledige leesgang.

| Bankbronnen | Bronlezing | Handmatige validatie | Overige financiële validatie | Canonieke serialisatie | SHA-256 met UTF-8-conversie | Atomaire IndexedDB-commit |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 147,6 ms | 19,3 ms | 7,3 ms | 0,4 ms | 2,4 ms | 28,9 ms |
| 1.000 | 784,6 ms | 122,8 ms | 56,4 ms | 2,9 ms | 22,3 ms | 168,8 ms |
| 5.000 | 3.097,3 ms | 431,3 ms | 216,6 ms | 19,9 ms | 82,9 ms | 777,7 ms |
| 10.000 | 6.288,7 ms | 807,3 ms | 472,2 ms | 38,2 ms | 156,8 ms | 1.470,6 ms |

De tabel toont gemeten deelspans. Overige voorbereiding en herstelcontroles vallen buiten de opgenomen kolommen. Cloudpublicatie en het opnieuw opbouwen van projecties zijn aparte uitkomsten. De schaalproef blokkeerde extern verkeer. In een aparte proef met een kleine Firestore-emulatorfixture kostten lokale opslag 22 ms en de actieve cloudpublicatie 317 ms. De browser constateerde de cloudbevestiging 911 ms na de aanroep, met inbegrip van uitstel en de waarnemingsfrequentie van de test. Die proef meet geen cloudtijd bij de vier bankschalen. Het benchmarkbestand voor heropening en eerste toevoeging staat lokaal in `.cache/p4/combined-reference-method.json`.

### Tab, maand en handmatige wijzigingen

De aanvullende handelingsproef bevat één waarneming per schaal. De gezamenlijke tab en de volledige transactielijst zijn gemeten tot en met het opbouwen van de inhoud in de DOM. De maandwissel van november naar oktober volgde na financiële wijzigingen en is gemeten tot de nieuwe dashboardprojectie duurzaam geverifieerd was. Aanpassen is gemeten met het boek al geladen. Verwijderen gebruikt de desktopbediening op 1440 × 900. Een onafhankelijke teruglezing bevestigde de nieuwe bedragen en de verwijdering op iedere schaal.

| Bankbronnen | Gezamenlijke tab | Alle transacties | Maandwissel inclusief nieuw projectiebewijs | Uitgave aanpassen | Uitgave verwijderen |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 58 ms | 35 ms | 280 ms | 61 ms | 62 ms |
| 1.000 | 90 ms | 236 ms | 1.034 ms | 308 ms | 278 ms |
| 5.000 | 270 ms | 1.375 ms | 6.294 ms | 1.391 ms | 1.335 ms |
| 10.000 | 480 ms | 2.406 ms | 16.415 ms verstreken, bewijs nog niet bevestigd | 2.780 ms | 3.295 ms |

De tab doet in deze proeven één berekening van de transactieprojecties per render. De volledige lijst blijft groeien met het aantal zichtbare regels. De maandwissel vraagt na invalidatie om nieuwe financiële berekeningen en opslag van het resultaat. Bij 10.000 bronnen namen de liquiditeits- en grafiekberekening respectievelijk 3.370 en 8.005 ms. Aanpassen en verwijderen overschrijden bij grote boeken het doel door boekbrede validatie, verwerking van de canonieke stand en de bestaande lokale opslagroute. De aanvullende meetbestanden staan in `.cache/p4/combined-actions.json` en `.cache/p4/combined-actions-large.json`.

## Openstaande acceptatie en P4.3

De eerstvolgende technische grens zit bij het lezen van de canonieke stand na warme heropening. Een bewezen recordwerkset moet lokale bronselectie, rekening, effectieve categorie en unieke transactie-identiteit afdekken. Daarna moet dezelfde atomische schrijver de canonieke bytevolgorde, revisiecontrole en operationele ontvangst volgen. Het huidige outboxcontract bewaart de layout en het commitbewijs, waardoor ook een kleine mutatie opslagwerk buiten de twee gewijzigde financiële records doet. Voor toekomstige maandgrenzen moet de producer op het afsluitmoment zowel de actieve financiële generatie als de relevante huishoudcontext kunnen bewijzen.

De metingen rechtvaardigen voorlopig geen wijziging aan de canonieke integriteitsroot. Serialisatie en SHA-256 nemen bij 10.000 bronnen samen circa 195 ms, terwijl de bronlezing circa 6.289 ms kost. Meet de canonieke bytegang opnieuw zodra de volledige bronlezing uit de eenvoudige schrijfroutes is gehaald. Als de bytegang dan een resterende schaalgrens vormt, is P4.3 aan de orde met een afzonderlijk compatibiliteits- en migratiebesluit. De fysieke p95-validatie volgt het bestaande acceptatiemoment in de roadmap.
