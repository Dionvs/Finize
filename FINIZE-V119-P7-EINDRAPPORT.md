# Finize V119 P7 — Technische eindvalidatie

9 december 2026 · Werkbranch `codex/finize-v119-p7` · Technische kandidaat `39455769342c560df0ee1ca1efa2a948e2a0b4c1`.

## Releaseadvies

**Gereed voor publicatie met expliciete resterende aandachtspunten.** De financiële referenties, herstelproeven en terugrol ondersteunen de kandidaat. De resterende vertraging treft vooral een grote administratie waarvan het dashboardbewijs ontbreekt. Op een trager profiel kunnen ook warme start en tabwisseling boven de grens uitkomen. Fysieke mobiele acceptatie, in het bijzonder offline gebruik als geïnstalleerde PWA op iOS, blijft open.

De P7-release gebruikt appmarker `119.4` en cache `finize-v119.4`. Terugrolreferentie is V119.3, tag `v119.3` op `844afcf3959915c4728c3be160702d7d99cbde8d`. Bij aanvang rapporteerde GitHub Pages een succesvolle build van die commit. De openbare HTML, JS, CSS, serviceworker en het manifest kwamen byte voor byte overeen met Git. De aanmeldpagina was zichtbaar in een lege Chromium-sessie. [V119.3-publicatie](https://github.com/Dionvs/Finize/actions/runs/48364254846) · [Regressies op de V119.3-releasecommit](https://github.com/Dionvs/Finize/actions/runs/48364255294).

## Acceptatiematrix

| Onderdeel | Eerder bewijs | P7-uitkomst |
| --- | --- | --- |
| Financiële uitkomsten en historie | P2.1 vergeleek r56 in drie maanden en drie rekeningcontexten. P4.1/P4.2 vergeleken financiële uitkomsten na introductie van projecties en gerichte schrijfacties. | P7 en V119.3 leverden dezelfde uitkomsten voor de hele vergelijkingsfixture. Budget, vaste lasten en categorie-uitgaven zijn ook tegen r56 en P2.1 vergeleken. Vaststaande bedragen zijn in onafhankelijke referentiegevallen gecontroleerd. |
| Lokaal bewaren, synchronisatie, migratie en herstel | P4.2 bewees revisies, atomaire uitgaven, projecties, offline gedrag en verloren ontvangsten. P5 voegde bewijs voor behoud van concepten toe. | Gecontroleerd in gescheiden browsercontexten, met de werkelijke Firebase SDK tegen twee emulators en bij softwareterugrol. |
| Bankverwerking | P3 leverde afzonderlijk bewijs voor bankobservaties, slotwaarnemingen, oorspronkelijke planbasis en herstel. | Gecontroleerd op saldi, invoer en herstel met providerfixtures, native Firestore en browserimport. |
| Autorisatie en productiebuild | V119.3 was aantoonbaar gepubliceerd vanaf de goedgekeurde commit. | Toegangsscheiding en invoervalidatie getoetst. Build lokaal reproduceerbaar. |
| Functionele bediening en PWA | P5 en P6 toetsten actuele bedragen, behoud van concepten, herladen, navigatie en responsieve bediening. | Chromium en Firefox op Windows, met mobiele, tablet- en desktopvensters. In een persistent WebKit-profiel werkten maandwisseling, handmatige invoer en duurzaam herladen op 390 px en 1.440 px. De PWA-schakelproeven behielden canonieke stand, ontvangstbewijs en outbox bij softwareterugrol, ook offline. |
| Prestaties | P6 mat een warme start binnen 1 s en eenmaal 23,45 s koud bij 10.000 bronnen. | Alle warme financiële schermhandelingen bleven in de vier schalen binnen de praktische grenzen. Koud kwam 10.000 uit op 12,68 s. De voorkeursgrens van 5 s blijft boven 1.000 bronnen open in deze reeks. |

## Financiële referenties

- De synthetische vergelijking draaide op de r56- en P2.1-runtime, gepubliceerde V119.3 en P7. Een wijziging vanaf oktober gaf in oktober en november een budget van **€ 123,45** en een vaste last van **€ 33,44**. September was voor en na identiek. Maandnavigatie behield de stand. De handmatige uitgave van **€ 18,47** kwam éénmaal duurzaam in de administratie terecht.
- De salarisproef toetste **€ 5.880** huishoudinkomen in oktober, opgebouwd uit € 2.530 en € 3.200 salaris plus € 100 vakantiegeld en € 50 bonus. In september bleef na hercategorisatie **€ 2.530** bij het gekozen huishoudlid. De uitkomsten, vijf bron-ID's en vijf financiële effecten bleven gelijk op een tweede browserclient.
- De liquiditeitsfixtures bevatten onder meer **€ 2.750 − € 2.000 = € 750** veilig te sparen, met de geplande € 500 éénmaal verwerkt. De door de gebruiker aangeleverde referentie geeft **€ 700** voor oktober, **€ 1.500** voor november en **€ 200** als laagste decembersaldo. Een aparte storting van € 250 brengt het doel van € 1.000 op € 1.250 en laat de budgetuitgave op € 0. De eindreeks toetste ook terugbetalingen, spaardoelen en subdoelen, aparte rekeningen, buffers en weigering bij ontbrekend bewijs.
- Historische spaarruimte wordt alleen weergegeven met een onderbouwde oorspronkelijke planbasis en bankwaarneming aan de maandgrens. Een latere bankstand of planwijziging kan het historische bedrag in de geteste paden niet vervangen. Voor november ontbreekt volgens het eerdere productieonderzoek het oorspronkelijke planbewijs. Zie het [V119.0-releaseverslag](FINIZE-V119.0-RELEASEVERSLAG.md) en het [P3-rapport](FINIZE-V119-P3-EINDRAPPORT.md).

## Opslag, synchronisatie en herstel

Twee onafhankelijke browsercontexten met afzonderlijke gebruikers controleerden onder meer concurrerende wijzigingen in hetzelfde huishouden, offline opslag en heropening, een door de server bevestigde wijziging waarvan het lokale ontvangstbewijs ontbrak, en herhaalde synchronisatie. De opslagproeven blokkeerden beschadigde of ontbrekende periodebewijzen en verouderde schrijvers. Een onderbroken import of migratie behield de oorspronkelijke gegevens en herstelde via de bestaande outbox of het operatiebewijs.

Met een opzettelijk vertraagde cloudcontrole van 15 s was de mobiele interface na **363 ms** bruikbaar en het eerste saldo na **458 ms** zichtbaar. Drie uitgaven en twee planningswijzigingen waren na **627 ms** lokaal aangetoond. De eerste cloudpublicatie was na **15,83 s** bevestigd. Tijdens een open concept bleef de oude stand voorzien van een waarschuwing. Na sluiten werd het nieuwe saldo van **€ 2.500** zichtbaar zonder maand- of tabwisseling.

## Bankarchitectuur

Native bankretentie, gemockte providerantwoorden en browserimports toetsten betaalrekeningisolatie, actuele en historische saldoherkomst, achterstallige waarnemingen, herhaalde batches, bronidentiteit en onvolledige verwerking. Herhaalde import veranderde de eerdere handmatige salariskeuze niet. De proeven op bankfalen hielden eerder bewijs beschikbaar en accepteerden een ontbrekend saldo niet als nul. Productie is alleen gecontroleerd via de publieke frontend.

## Technische veiligheidscontrole

De emulator weigerde toegang van andere huishoudens, een andere persoon tot een persoonlijk boek, verlopen uitnodigingen, ongeldige invoer en schrijvers op verouderde revisies. De browserproeven controleerden dat externe invoer en oude metadata inert blijven. In de gecontroleerde clientbestanden staan geen ingebedde privésleutels. De bank-Functions halen secrets via serverconfiguratie op en loggen begrensde foutvelden. De productiebuild is met de bestaande buildprocedure opnieuw gegenereerd en bytegewijs gecontroleerd.

## Correcties

De CSV-import opent een eigen weergavecontext. Bij snel heropenen kon de sluitactie van de vorige transactie-editor de focusfilter laten doorwerken, waardoor de sectie met overgeslagen regels verdween. De nieuwe regressie faalde op V119.3 en slaagde op P7. Zij verwacht precies één melding met één overgeslagen regel en controleert opslag, heropening en een tweede client.

De splitsregel gebruikt de bestaande CSS-variabele `--border-soft`. De CSS-controle telt nul ongedefinieerde tokens. De SHA-256-uitvoering hergebruikt de encoder en rondeconstanten en vermijdt tijdelijke arrays per blok. De decoder vermijdt extra Promise-wrappers en kan de twee helften van bestaande payloadonderdelen tegelijk lezen. De native SHA-referentie, paddinggrensgevallen, Unicode, corrupte opslagonderdelen en onafhankelijke materialisatie zijn getest. Financiële rekenregels, bewijsformaten, revisies en cloudcontract zijn gelijk gebleven.

Twee browsergevallen voor veilige weergave van oude metadata mislukten op V119.3 door een bronmarkering die P6 had verwijderd. De test gebruikt weer de actieve renderfuncties en behoudt de oorspronkelijke assertions. De mobiele SDK-proef toetst de afgesproken P5-volgorde met een open concept, zichtbare waarschuwing en actualisatie direct na sluiten.

## Prestaties vóór en na

Milliseconden, telkens **V119.3 → P7**. Chromium 140 op Windows met twee fictieve betaalrekeningen, 24 maanden historie en 52 saldo-observaties. Per schaal is één koude start gemeten, gevolgd door twee warme leesrondes en twee keer toevoegen, wijzigen en verwijderen. Enkele onafhankelijke controles liepen gelijktijdig. De lage aantallen en hostbelasting maken de waarden indicatief en geven geen fysieke p95.

| Bankbronnen | Koude financiële start | Warme start | Tab | Maand | Transacties | Duurzaam lokaal | Wijziging zichtbaar | Dashboard herberekend |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 1.047 → 1.068 | 482–491 → 481–503 | 92–94 → 107–110 | 55–59 → 76–78 | 58–69 → 57–66 | 84–120 → 98–160 | 121–162 → 136–240 | 146–239 → 154–270 |
| 1.000 | 3.486 → 3.256 | 453–878 → 510–539 | 112–129 → 117–144 | 53–57 → 78–88 | 71–84 → 78–81 | 130–183 → 160–217 | 186–260 → 215–304 | 164–221 → 164–257 |
| 5.000 | 12.558 → 6.465 | 460–466 → 286–330 | 106–111 → 70 | 53–60 → 33–36 | 57–83 → 30–36 | 361–425 → 195–238 | 417–473 → 228–294 | 217–245 → 111–158 |
| 10.000 | 27.189 → 12.675 | 525–659 → 256–262 | 143–172 → 63 | 66–85 → 29–37 | 117–135 → 36 | 715–864 → 300–340 | 794–994 → 331–376 | 353–428 → 146–197 |

De koude start eindigt bij de financieel ingevulde dashboardgrafiek. Bij 10.000 bronnen verscheen de dashboardstructuur binnen de pagina na circa **7,93 s** en was de grafiek na circa **11,59 s** ingevuld. Het lokale bewijs van de nieuw opgeslagen projectie werd vanaf het externe meetpunt na **12,84 s** bevestigd. Die eerste taakreeks bevatte een hoofdthreadtaak van **771 ms**. De koude maandwissel kostte **528 ms** bij 10.000 bronnen tegenover **29–37 ms** warm. De schaalproef blokkeerde uitgaand verkeer. Cloudbevestiging is functioneel getoetst in emulators. De afzonderlijke schaalmeting in V119.1 gaf **4,98–7,76 s** voor cloudpublicatie met 10.000 bronnen. Zie het [V119.1-releaseverslag](FINIZE-V119.1-RELEASEVERSLAG.md).

Eén aanvullende Chromium-run met 4× CPU-vertraging en 1.000 bronnen gaf **11,98 s** koud, **1,53 s** warm en **401 ms** voor een tabwissel. Maandwisseling en transacties openen bleven onder 500 ms. Een wijziging bereikte het financiële scherm binnen **660–756 ms** en het herberekende dashboard binnen **665–788 ms**. Dit is desktopemulatie van minder rekenkracht.

Bij 10.000 bronnen daalde de gemeten volledige opvraging van de financiële snapshot van **15,62 naar 6,57 s**. De ongeveer **175.000** payloadverificaties bleven behouden. De opgetelde SHA-256-spans over de koude start daalden van **7,14 naar 1,94 s**, de canonieke verificatiefase van **784 naar 305 ms** en de gemeten prognoseberekeningen van **141 naar 108 ms**. Deze spans overlappen. Ook na de winst overschrijdt de volledige opslaglezing alleen al de gewenste 5 s. Het relevante vervolg is bepalen welke bestaande periode- en bronbewijzen een gerichte koude opening kunnen dragen als het dashboardbewijs ontbreekt. Verdere wijzigingen aan het integriteitscontract vallen onder P4.3 en vragen afzonderlijk akkoord.

## Regressies

- 1.421 Node-tests, één backend-HTTP-proef, 42 Firestore-regel- en opslagproeven, vijf bankretentieproeven en twee huishoudproeven zijn geslaagd. Syntax, CSS en reproduceerbare build zijn groen.
- De brede Chromium-reeks telde 698 functionele gevallen. Er slaagden 693 direct. De drie gevallen met verouderde testverwachtingen slaagden na de gerichte testcorrecties op dezelfde runtime. De twee overgeslagen gevallen slaagden afzonderlijk met de bewaarde V117-releaseshell. Daarmee zijn alle 698 gevallen afgedekt, inclusief de 15 Firebase SDK-proeven. P7 mat de vier gevraagde schalen afzonderlijk van deze functionele ronde.
- Firefox 141 slaagde voor 21 gerichte proeven voor opstart, dashboardmaand, spaardoelen en vaste-lasteneditor. De afzonderlijke V117/V118-reeks telde drie geslaagde gevallen, inclusief offline terugrol en behoud van IndexedDB.
- De exacte Chromium-terugrol V119.3 → P7 → V119.3 behield de tijdens P7 opgeslagen **€ 18,47**, de canonieke stand en de openstaande operatie, ook na offline herladen. Een tweede proef schakelde tussen V119.2 en de kandidaat om de releasecachewisseling mee te nemen.

## Apparaten en resterende beperkingen

- WebKit 26 op Windows kwam in tijdelijke profielen bij zowel de productiecode als de kandidaat tijdens de eerste lokale opslag niet binnen de testtermijn door de opstart. In een persistent profiel openden de twee testboeken in circa 14 s. Na invoer bleef de fictieve **€ 18,47** bewaard na herladen. Offline opstart via een actieve serviceworker is op deze WebKit-configuratie niet aangetoond.
- Fysieke telefoons of tablets, een geïnstalleerde PWA op zo'n apparaat en productiecloudgedrag met een ingelogde gebruiker zijn niet getest. De PWA-proeven gebruikten serviceworkers en offline herladen in browsers. Productiecontrole bleef bij openbare bestanden en de aanmeldpagina. Alle schrijfacties gebruikten fictieve gegevens. Een echte banksynchronisatie is niet gestart.
- Lokale meetdata en testlogs staan in `.cache/p7/`. De nuttigste reproducties zijn `benchmark-warm.cjs`, `before.json`, `after.json`, `financiele-pariteit.json`, `rules.log` en `browser-final.log`. Een tussentijdse uitvoer toonde verificatiecodes van fictieve emulatoraccounts. Die codes zijn uit het eindlog gefilterd. De geregistreerde verstreken werkduur was circa 36 minuten. Een betrouwbare sessiewaarde voor tokenverbruik was niet beschikbaar.
