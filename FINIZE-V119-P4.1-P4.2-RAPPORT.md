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

## Aanvullende lokale validatie op 9 december 2026

De gerichte schrijver gebruikt bij toevoegen, aanpassen en verwijderen dezelfde atomaire commit. Hij leest het betrokken record, de vereiste instellingen en de lokale revisie. De canonieke UTF-8-pagina’s vormen de invoer voor SHA-256. Een eerder gecontroleerde boeklezing levert meteen geverifieerde bytes en afhankelijkheden. De wijziging werkt het bewezen rekeningoverzicht gericht bij. De outbox kan een geverifieerde lokale wijziging publiceren terwijl het actieve tabblad op gerichte projecties blijft werken.

De rekentoets op 10.000 fictieve bankbronnen gebruikte in twee niet-lege gevallen 834 van de 20.000 transactie- en effectrecords en 417 relevante importregels. De grafiek en financiële bedragen kwamen overeen met de volledige berekening vóór en na een wijziging. Een afzonderlijke vergelijking op 108 bankbronnen over drie maanden en drie contexten leverde op V119.0, oorspronkelijk P4.1 en de kandidaat dezelfde handmatige records, transactie-effecten en historische uitkomsten op.

### Lezen en publiceren

De vier-schaalreeks op `12b3406` gebruikte drie warme waarnemingen per schaal in Chromium met een geverifieerde projectie. De koude opening gebruikt per schaal één waarneming zonder beschikbare dashboardprojectie. De cloudkolom toont het bereik van negen lokale emulatorpublicaties per schaal via het bestaande cloudcontract.

| Bankbronnen | Warme start | Tab | Transacties | Maand | Koude start | Cloudpublicatie |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 440–453 ms | 78–84 ms | 43–67 ms | 51–57 ms | 1,05 s | 0,19–0,30 s |
| 1.000 | 449–457 ms | 100–105 ms | 62–78 ms | 49–54 ms | 3,26 s | 0,61–0,84 s |
| 5.000 | 523–547 ms | 122–138 ms | 62–83 ms | 56–62 ms | 17,37 s | 2,91–3,65 s |
| 10.000 | 491–538 ms | 124–129 ms | 64–94 ms | 61–72 ms | 26,17 s | 4,98–7,76 s |

| Bankbronnen | Koude tab | Koude transacties | Koude maandwissel | Dashboard herbouwd na warme wijziging |
| ---: | ---: | ---: | ---: | ---: |
| 100 | 158 ms | 149 ms | 263 ms | 144–206 ms |
| 1.000 | 171 ms | 136 ms | 267 ms | 163–214 ms |
| 5.000 | 590 ms | 385 ms | 473 ms | 218–247 ms |
| 10.000 | 530 ms | 315 ms | 699 ms | 266–306 ms |

De tabel gebruikt de gezamenlijke tab en het bijbehorende transactieoverzicht. Gerichte browsertests bevestigen daarnaast de persoonlijke rekeningcontext, spaardoelen, de primaire rekeningdetails en de toegang tot latere transactiepagina’s. Deze routes hebben afzonderlijke functionele dekking.

Bij 10.000 bronnen duurde de herbouw na een warme wijziging in de vervolgproef 266–299 ms. Na een wijziging vanuit een geladen boek duurde de gerichte herbouw met de aangepaste rekeningprojectie 320–371 ms, tegenover 398–758 ms in de vorige reeks. De koude bronlezing kostte in de vier-schaalreeks 14,6 seconde. Een ontbrekend of afwijkend bewijs vereist de gecontroleerde terugval. De volledige leesroute blijft ook nodig bij expliciete exports, migraties en herstel, en bij wijzigingen waarvan de afhankelijkheden buiten de bewezen werkset vallen.

### Schrijven

De cellen tonen de mediaan tot duurzame opslag en tot het bijgewerkte rekeningscherm in de vier-schaalreeks. De tweede tabel geeft het bereik uit de gerichte vervolgmetingen. De SHA-256-proef met een worker gaf in de daadwerkelijke gebruikershandeling geen betrouwbare winst en is verwijderd.

| Bankbronnen | Warm toevoegen | Warm aanpassen | Warm verwijderen | Geladen toevoegen | Geladen aanpassen | Geladen verwijderen |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 84 / 121 ms | 62 / 99 ms | 97 / 135 ms | 52 / 85 ms | 38 / 70 ms | 49 / 82 ms |
| 1.000 | 154 / 207 ms | 130 / 190 ms | 168 / 225 ms | 116 / 176 ms | 83 / 144 ms | 100 / 156 ms |
| 5.000 | 400 / 467 ms | 367 / 426 ms | 404 / 458 ms | 298 / 381 ms | 290 / 388 ms | 359 / 439 ms |
| 10.000 | 670 / 727 ms | 615 / 670 ms | 644 / 706 ms | 503 / 615 ms | 452 / 568 ms | 512 / 618 ms |

| Vervolgproef 10.000 bankbronnen | Toevoegen | Aanpassen | Verwijderen |
| --- | ---: | ---: | ---: |
| Eerste warme actie, duurzaam | 623–646 ms | 600–818 ms | 628–659 ms |
| Eerste warme actie, financieel scherm gereed | 687–699 ms | 654–882 ms | 678–712 ms |
| Boek geladen, duurzaam | 298–368 ms | 268–311 ms | 304–315 ms |
| Boek geladen, financieel scherm gereed | 427–477 ms | 378–421 ms | 407–422 ms |

De volledige bronlezing van 6.289 ms per eenvoudige toevoeging uit `43234a3` verviel. In de warme vervolgproef kostte de gerichte bronselectie 77–100 ms. Beide canonieke serialisaties samen kostten circa 20–29 ms. De exacte oude en nieuwe SHA-256-controle kostten bij een eerste warme actie ongeveer 414–435 ms samen, met overlap. Met bewezen bytes in het geladen boek kostte de nieuwe controle 224–243 ms. De eerste aanpassing had in twee meetreeksen een uitschieter van 882–920 ms. De oude controle bindt de heropende werkset aan de bewezen generatie en de nieuwe controle bindt de commit aan exact dezelfde canonieke bytevolgorde. Een andere integriteitsopbouw voor deze dubbele bytegang vraagt een afzonderlijk P4.3-besluit.

### Oorspronkelijk afsluitbewijs

De geplande banksynchronisatie bewaart bij toekomstige afsluitingen de exacte bevestigde financiële generatie en ledensamenstelling van het geplande tijdstip. De bankwaarneming en het planbewijs worden afzonderlijk opgeslagen. In de lokale Firestore-emulator leverde een historische SDK-leesactie de oorspronkelijke generatie en leden terug nadat beide documenten waren bijgewerkt. Ook als een toestel rond de maandgrens gesloten of offline is, kan het de bewezen cloudgeneratie later gebruiken. Zonder betrouwbaar oorspronkelijk bewijs blijft historische spaarruimte onbekend.

### Regressie en herstelpunten

De gezamenlijke browserreeks op herstelpunt `3e1fec4` registreerde 629 geslaagde, 70 mislukte en 6 overgeslagen proeven. Daarna zijn 69 van de 70 afwijkingen gericht geslaagd. Ook slaagden alle zes overgeslagen upgrade- en terugrolproeven na het lokaal terughalen van de exacte oude shells uit `e4032d1`, `50f796a`, `bd820ad`, `2950e64` en `fbf8b34`. Daarnaast slaagden 1.421 Node-tests, 42 Firestore-regeltests, de bank-HTTP-proef en de buildcontroles. De bewaarde browserreeks blijft het resultaat van `3e1fec4`.

Een deel van de oude browserfixtures zette de maand of veranderde financiële waarden rechtstreeks in het werkgeheugen. De herstelde tests gebruiken de maandkeuze, canonieke opslag of expliciete boeklezing waar ze de volledige administratie inspecteren. De bestaande inhoudelijke assertions zijn behouden. Het dashboard bewaart een gekozen grafiekdag tijdens het laden en vraagt een identieke eigen einddatum slechts eenmaal op. Na een warme heropening kan de bestaande controle van een oude wachtrij doorlopen op alleen relevante journaal- en outboxrecords. De opslaginventaris toont echte kalendermaanden als periodes en neemt de bytes van schrijfwerksets mee in zijn totale opslagcijfers. Gerichte proeven bevestigden de financiële weergave, uitgavebewijzen, offline herstart, cloudpublicatie, gelijktijdige wijzigingen en gedeeltelijke historie.

De oude emulatorproef op 5.400 bronnen bereikte in de brede reeks zijn grens van 30 minuten. In de geïsoleerde reeks slaagden de financiële controles over drie rondes, inclusief de vergelijking tussen beide clients en 33 nieuw goedgekeurde bronnen. Ook slaagden de afhankelijke periodecontrole op 500 en 5.400 bronnen en de aparte 500-bronnen-herstelproef. In de legacyroute vielen tien bankgoedkeuringen op 5.400 bronnen buiten de afzonderlijke streeftijd van 20 seconden. De enige overblijvende browserafwijking betreft de duplicaatmelding in de oude salarisimportproef en is gereproduceerd op `b24c085`. De gezamenlijke prestatieacceptatie blijft open vanwege de eerste grote warme schrijfactie.

Beschikbare herstelpunten zijn `checkpoint/v119-p41-p42-finalization-start` (`b24c085`), `12b3406` voor gerichte publicatie, `3e1fec4` voor hergebruik van bewezen bytes en gerichte herberekening en `checkpoint/v119-p41-p42-regression-followups` (`aed9b1e`) voor de regressiecorrecties. Zet voor een terugrol alleen de code terug. Bewaar IndexedDB, back-ups, bankbewijzen, ontvangstbewijzen en outbox.
