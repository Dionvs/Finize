# Finize V119-P4.1 — lokaal validatierapport

Peildatum 7 december 2026. De ontwikkelbranch codex/finize-v119-p4-1 is gebaseerd op releasecommit 2759947d4cf60d78ca97aaf48109ef175135c0a0. Productie draait V119.0. Deze stand is een lokale mijlpaal met openstaande P4.1-acceptatiepunten.

## Gerealiseerde routes

- financial-projections.mjs slaat een versiegebonden projectie op in de bestaande periodCache. De sleutel omvat boek, fysieke rekening, maand, type en variant. Dashboard en recap binden bovendien de gebruiker, huishoudrollen, ingangsmaanden en relevante weergaveparameters aan de variant. De geautoriseerde sessie en de oorspronkelijke migratiebron worden bij heropening gecontroleerd.
- readProjection en readWorkset lezen de kleine headvelden en het opvraagbare bewijs samen. Een werkset kan fysiek beperkte records per rekening, maand of ID ophalen en verifieert de inhoud per record. Een bewezen lege selectie blijft apart van een ontbrekende of onvolledige projectie. De opslagrevisie, financiële revisie, migratiebinding, SHA, huidige operatie en waar beschikbaar de cloud-epoch blijven herleidbaar. Importafhankelijkheden hebben een bewijs van de fysieke bronverwijzingen en worden bij berekening uit dezelfde lokale lezing gehaald.
- household-store.mjs schrijft bij de bestaande canonieke commit een compact spoor van oude en nieuwe bronbereiken, met een grens van 256 gewijzigde records per revisie en maximaal zestien aaneengesloten revisies. Bij passende afhankelijkheden blijven andere projecties leesbaar. Oudere schrijvers, grote batches, ontbrekend bewijs en migratiewijzigingen leiden tot gecontroleerde terugval.
- runtime.js en dashboard.mjs tonen de laatst bevestigde resultaten via de bestaande dashboardcomponent. De actieve maand kan wisselen naar een andere passende projectie zonder standaard financiële reconstructie. De gewone app-opslag en cloudschrijver blijven achter de autoritatieve leesroute. De geïsoleerde bankroute kan de nieuwste stand opvragen via de bestaande P3-endpoints. Een bankbatch die duurzame verwerking vraagt, gebruikt de bestaande schrijver.
- De primaire rekeningdetails hergebruiken het geldige rekeningprofiel, beschikbare banksaldo en geverifieerde ijkpuntgeschiedenis van het dashboard. Het bestaande saldoformulier blijft invoer behouden terwijl een concrete controle op verzoek de boekbasis opent. De eerste controle opent geen nieuwe bankophaling.
- Een warme online sessie kan een exact overeenkomende Firestore-generatie bevestigen met de lokale manifestidentiteit, hash, pad en scope. Onbekende cloudwijzigingen, onafgewerkte ontvangstbewijzen en herstel openen de gezaghebbende administratie zoals voorheen.
- De werkset, de projecties en het opgeslagen historische bewijs volgen verschillende verantwoordelijkheden. Er is geen nieuw IndexedDB-schema, geen nieuwe canonieke hash en geen tweede outbox toegevoegd.

## Gepaarde opstartmetingen

De meetproef gebruikte Chromium 140.0.7339.186 op dezelfde desktop, mobiele viewport 390 × 844, 1× CPU, gewarmde service worker en drie waarnemingen per versie en schaal. De fixture telt 24 maanden, twee fysieke rekeningen, 52 saldo-observaties en gebundelde fictieve imports. De eerste volledige berekening voor een geldige projectie ligt vóór de warme meetreeks. Dit zijn desktopemulaties en geen p95-metingen op fysieke hardware.

| Bankbronnen | Dashboard klaar V119.0 | Lokale projectieroute | IndexedDB-reads V119.0 | IndexedDB-reads projectieroute |
| ---: | ---: | ---: | ---: | ---: |
| 100 | 556 ms | 258 ms | 2.392 | 118 |
| 1.000 | 2.056 ms | 253 ms | 18.023 | 118 |
| 5.000 | 8.709 ms | 255 ms | 88.296 | 118 |
| 10.000 | 19.930 ms | 253 ms | 175.103 | 118 |

De interface verscheen bij 10.000 bronnen op mediaan 222 ms. Tot de zichtbare grafiek waren er nul canonieke financiële reconstructies en nul nieuwe grafiekberekeningen. De bestaande release deed één canonieke reconstructie en één grafiekberekening per heropening. Bij 10.000 bronnen decodete de profielteller 20.170 opslagwortels bij V119.0 en drie bij de projectieroute. Opslagwortels omvatten ook metadata; dit is geen telling van uitsluitend transactierecords. De langste JavaScript-taak daalde bij 10.000 bronnen van mediaan 8.319 ms naar 75 ms. De voorlopige teller voor JSON-objecten met state-vorm omvat ook lege bootstrapobjecten en dient daarom niet als telling van canonieke serialisaties.

De 33,45 s uit P2.1 is gemeten met 4× CPU-vertraging. Het gelijke aantal reads bij 1.000 bronnen ondersteunt vergelijking van het verrichte werk. De tijden uit die reeks zijn alleen context. De desktopmeting gebruikte geen echte bank- of productieaccounts.

De eerste meetvariant van de warme leesroute gebruikte 229 reads doordat bootstrap en dashboard dezelfde projectie lazen. De herhaling met één overdracht naar de renderer staat in de tabel. De ruwe proefbestanden zijn .cache/p4/v119.json, .cache/p4/p41.json en .cache/p4/p41-account.json. Het bronbewijs voor een voormalige lokale migratie blijft gecontroleerd. De meetfixture had geen groot achtergebleven legacy-JSON-bestand.

### Handelingen na heropening

| Bankbronnen | Primaire rekeningdetails uit projectie | Duurzame lokale wijziging V119.0 | Duurzame wijziging projectiebranch |
| ---: | ---: | ---: | ---: |
| 100 | 29 ms | 130 ms | 264 ms |
| 1.000 | 28 ms | 700 ms | 1.376 ms |
| 5.000 | 54 ms | 3.095 ms | 6.228 ms |
| 10.000 | 48 ms | 5.714 ms | 12.581 ms |

Deze cijfers komen uit één handelingsproef per schaal na de derde heropening. Rekeningdetails maakten in alle vier proeven nul canonieke reconstructies. De meting voor de eerste wijziging op de projectiebranch omvat de volledige boeklaadgang op verzoek en de bestaande schrijfactie. Deze route overschrijdt 300 ms bij de grotere groepen. V119.0 deed zijn volledige laadgang al vóór deze actie. De prestatiedoelen voor transacties en alle tabwissels zijn nog niet breed bewezen. De tijdprobe voor maandwissel telde een leeg tussenframe als gereed en is daarom uitgesloten; gerichte navigatie wordt afzonderlijk functioneel getest.

## Geteste routes

- 1.421 Node-tests en 53 gerichte browsertests op de bijgewerkte rekeningroute geslaagd. De browserproef vergelijkt de zichtbare financiële resultaten na warme start en volgt een maandwissel, rekeningdetails en de expliciete saldocontrole.
- Twaalf Firebase Auth- en Firestore-emulatorproeven slaagden op de voorgaande mijlpaal. De gerichte proef voor een identiek cloudmanifest en een daaropvolgende wijziging van een tweede apparaat slaagde opnieuw na de uitbreiding voor rekeningdetails.
- Twee echte offline herladingen met de actieve service worker, in desktopemulatie bij 100 bronnen. De grafiek was na 271 en 299 ms beschikbaar. Beide starts deden 119 IndexedDB-reads en nul canonieke reconstructies.
- De P3-proef behield zeven snapshots per rekening, twee importcommits, veertien afzonderlijke duurzame bevestigingen en dezelfde gebruikerskeuzes. Nieuw opgehaalde bedragen, saldotype en ophaaltijd gebruiken dezelfde bankwaarneming.
- Ontbrekende cache, ongewijzigde andere maand, beschadigd projectiebewijs en een wijziging zonder projectieovergang hebben aparte assertions. Bouw, syntaxis, CSS en de geïsoleerde backend-HTTP-test zijn gecontroleerd. De bestaande waarschuwing voor de CSS-variabele --line blijft staan.

## Historische spaarruimte

historical-savings.mjs berekent de vastlegging uitsluitend met een bewezen oorspronkelijke financiële basis en de oorspronkelijke 00:01-waarneming. De basis controleert het boek, revisie, generatie, waarneemmoment en SHA van de oorspronkelijke plangegevens. De bestaande formule voor het benodigde saldo blijft gelden. Het maandrecord houdt het banksaldo, vereiste bedrag, verschil in centen en beide bewijzen apart van bijgestelde inkomsten, uitgaven en budgetverbruik. De canonieke commit weigert wijziging of verwijdering van een eenmaal vastgelegde historische waarde in een volledig boek.

De recap kan een aanwezige oorspronkelijke planafsluiting herstellen via haar geverifieerde generatie. Voor november ontbreekt die oorspronkelijke planbasis. De bankwaarnemingen zijn wel duurzaam hersteld in V119.0. Voor toekomstige afsluitingen ontbreekt nog een algemeen, definitief bewezen traject dat automatisch bij de oorspronkelijke afsluiting de planbasis vastlegt. Een maand zonder dat bewijs toont geen historische spaarruimte.

## Resterende acceptatiepunten

- De werksetinterface kan kleine bronselecties verifiëren. De primaire rekeningdetails zijn gericht beschikbaar. De bestaande volledige route blijft voor een ontbrekende reconstructie, rekeningoverzicht, transactie- en spaardoelformulieren nodig. Herhaalde tabwissels na die laadgang en de overige tab- en transactiedoelen vragen aparte metingen.
- Een eerdere berekening kan worden getoond wanneer de maandprojectie geldig is. Nieuwe of gewijzigde cloudgeneraties en nieuwe bankbatches openen de volledige canonieke administratie wanneer het bestaande synchronisatiecontract dat vraagt. Persoonlijke dashboards met zakgeldafhankelijkheden uit een tweede boek gebruiken de volledige route zolang het dubbele revisiebewijs ontbreekt.
- De P4.1-overgangslogica test gerichte invalidering van maand- en rekeningwerksets. De geïntegreerde dashboard- en recapresultaten houden een conservatieve boekbrede financiële afhankelijkheid waar de bestaande meermaandse rekenfuncties de exacte verzameling nog niet leveren. Gerichte invalidatie per budgettijdlijn, vaste last, prognosehorizon en spaardoel is nog geen volledige productiegeschikte route.
- Vergelijking tot op centen is bewezen voor de gerichte fixtures en de bestaande rekenfuncties. Een integrale pariteitsmeting voor alle rekeningen, maanden en nieuwe projectietypen en een fysieke performancemeting blijven open.

## Wijzigingen en terugrol

De lokale route zit in src/storage/financial-projections.mjs, household-store.mjs en payload-parts.mjs. De hoofdroutes aan de UI-kant zitten in src/core/runtime.js, src/ui/dashboard.mjs, src/ui/bank-accounts.mjs, src/ui/account-balances.mjs, src/ui/bank-connection.mjs en src/import/runtime.js. De historische selectie volgt src/core/month-recap.mjs en historical-savings.mjs. app.js en index.html zijn uit de bewerkbare bronnen gebouwd. De standaard IndexedDB-hydratatie, het onvoorwaardelijk lezen van alle imports en de synchrone dashboardherberekening zijn uit de route voor een geldige warme dashboardprojectie gehaald. De bestaande herstelroutes blijven beschikbaar.

Voor een lokale terugrol gebruik je de releasecommit of het herstelpunt van het projectiecontract. Laat de IndexedDB-boeken, ontvangsten, importjournalen, historische waarnemingen en outbox intact. Wegwerpbare projecties mogen worden herbouwd als het bewijs ontbreekt of de versie afwijkt. Een eventuele toekomstige productie-uitrol vraagt het afzonderlijke akkoord en resterende acceptatiebewijs.

[Releaseverslag V119.0](FINIZE-V119.0-RELEASEVERSLAG.md) · [Implementatieplan P4.2](FINIZE-V119-P4.2-IMPLEMENTATIEPLAN.md)
