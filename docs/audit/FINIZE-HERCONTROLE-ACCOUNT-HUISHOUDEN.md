# Finize · hercontrole na herstel

De herstelwerkzaamheden staan op `codex/account-huishouden`. Kandidaat `118-r49` heeft een eigen PWA-cache. De controles gebruiken de bestaande testcommando’s, Chromium op loopback en lokale Firebase-demo’s. Productiegegevens en de gepubliceerde app zijn onaangeroerd.

## Herstel

- De bestaande schemavalidatie is weer onafhankelijk van de sessie. De opslaggrenzen toetsen de eigenaar en het boek. De lokale opslag en Firestore-paden gebruiken dezelfde accountscope.
- De persoonlijke en gedeelde maandweergave gebruiken dezelfde berekening van inkomsten en resterend maandbedrag. De server filtert de gedeelde gegevens volgens de bestaande deelvoorkeuren.
- P5 gebruikt de bevestigde importversie uit dezelfde IndexedDB-transactie. Daardoor behoudt een gelijktijdig voorbereide goedkeuring de juiste basis voor de atomaire cloudcommit van importheader en financiële stand.
- De harde maandafsluiting, vergrendeling, afsluitknoppen en automatische afsluiteffecten zijn verwijderd. Historische maanden kunnen opnieuw rechtstreeks worden gecorrigeerd. Bestaande transacties, correcties, reserves en overboekingen blijven staan. Oude afsluitgegevens zijn alleen nog bronevidentie. Voor de rekeningberekening blijven de benodigde historische saldi beschikbaar.
- De gezamenlijke tab gebruikt de tekst ‘Gezamenlijke uitgaven’. De bestaande ontwerpstructuur is behouden. De nieuwe ontwerpstandaard is als document toegevoegd. De drie leidende bestanden en de technische verwijzingen staan in de afzonderlijke documentatiecommit `9a8a393`.

## Documentatie

GitHub-main is gecontroleerd op `c7af21e`. Daar staan al `PRODUCT.md`, `README.md` en een historisch dashboardontwerp. `AGENTS.md` en `DESIGN.md` worden toegevoegd. De oorspronkelijke producttekst beperkte Finize tot Dion en Dara. De nieuwe tekst verwerkt de goedgekeurde accountregistratie, uitnodigingen en huishoudens. De nu goedgekeurde verwijdering van vergrendeling neemt het verschil met PRODUCT.md weg. Het oudere dashboardontwerp, de circa 290 geïnventariseerde kleurvarianten en releaseverslagen blijven historisch materiaal. De eerdere controle documenteert onder meer het verschil tussen de oude dashboardgrens van 1100 px en de ontwerpstandaard van 1024 px. De kandidaat implementeert het nieuwe designsysteem niet.

## Migratie

De migratierepetitie leest en verifieert bron, importheaders, actieve chunkgeneraties en oorspronkelijke CSV vóór de schrijfpauze. Bij het instellen van de pauze vergelijkt Firestore de gelezen documentversies opnieuw. De repetitie leest vervolgens de doelboeken terug vóór activering.

De lokale reservekopie van 5 november is alleen in geheugen gebruikt. Met uitsluitend de beschikbare importsamenvattingen sluiten elf maanden (januari tot en met november 2026) tot op de cent voor de zakgeldpot, beide aandelen, beschikbare bedragen en persoonlijke spaarreserveringen. De vergelijking controleert per geboekte regel ook onder meer kassaldo-effect, externe kasstroom, inkomsten, uitgaven, budgeteffect en vaste lasten. De originele CSV-bestanden en importgeneraties zitten niet in deze lokale samenvatting. De controle bewijst hun volledigheid uitsluitend met synthetische gegevens in de emulator.

Het historische gezamenlijke boek bewaart per maand alleen het bedrag dat de oude verdeelmethode al als gezamenlijk aangemerkt had, ook wanneer de bijbehorende bron fysiek op een privérekening stond. De brontransacties blijven privé. De historische persoonlijke planning behoudt het bestaande onderscheid tussen gepland en ontvangen zakgeld. Nieuwe maanden gebruiken de bestaande nieuwe berekening. Kruisende interne overboekingen behouden per boek hun eigen kant en hetzelfde koppel-ID. Volledige originele koppelingen blijven in de beschermde bron.

Bij ontbrekend eigenaarbewijs blijven 11 journaalregels zonder huidig spaardoel, 23 oude importverwijderbewijzen, 77 oude importregels en 189 herkenningsregels in de beschermde oorspronkelijke bron. Onbekend eigendom wordt niet verondersteld. Het is nog onvoldoende aangetoond dat alle relevante verwijzingen uit de actuele cloudbron kunnen worden omgezet. De omgezette historische bedragen worden vóór cutover apart gecontroleerd.

De browserproef dekt een oude lokale importwachtrij. De overstap wordt tegengehouden en de bewijskopie blijft ongewijzigd. Ook financiële wachtrijen en conflicten worden gecontroleerd. Keur de overgang per daadwerkelijk gebruikt apparaat pas goed nadat openstaande bewerkingen, imports en conflicten zijn gecontroleerd.

De broncontrole ondersteunt de bestaande volledige budgetstand als enkel document of in de bestaande chunkopslag. Als een recordopslagmanifest wordt aangetroffen, stopt ook de alleen-lezen broncontrole. De emulator bevestigt dat in dat geval geen schrijfpauze wordt aangelegd. De lokale reservekopie bepaalt niet welk Firestore-formaat in productie actief is. Stel dat eerst vast voordat de migratieprocedure wordt gekozen.

## Herstel en uitrol

De emulator dekt een beschadigd CSV-deel vóór schrijfpauze, herstel vóór activering en een herstelmodus na activering. In de herstelmodus is het oorspronkelijke boek leesbaar voor de bevoegde oude accounts. Beide routes blokkeren schrijfacties tot hervatting. De gesplitste boeken blijven op hun bestaande paden. Hervatting geeft opnieuw toegang tot dezelfde boeken, inclusief een financiële boeking en een accountprofielwijziging die na activering zijn toegevoegd. Een schrijvende terugzetting naar één oud gemengd boek valt buiten dit bewijs.

1. Rond broncontrole en wachtrijcontrole op alle apparaten af voordat een schrijfpauze wordt gezet. Neem een gecontroleerde, afgeschermde export van de actuele bron en bepaal het opslagformaat.
2. Publiceer de Firebase-regels en daarna de Cloud Functions. Controleer de bestaande toegang en bankroute met dezelfde oorspronkelijke accounts en de scheiding van de nieuwe opslagpaden.
3. Herhaal de broncontrole, pauzeer de oude route en bereid de gesplitste boeken voor. Lees alle doelgegevens terug en vergelijk de maanduitkomsten opnieuw met de bron.
4. Publiceer de webapp met eigen versie en cache. Activeer de voorbereide boeken nadat de kandidaat is gecontroleerd. Controleer daarna toegang, imports en banksynchronisatie met de beide bevoegde accounts.
5. Herstel bij een probleem vóór activering de oude schrijfroute en ruim alleen gecontroleerde voorbereidingsdoelen op. Gebruik na activering de geteste alleen-lezen noodroute. Hervat pas nadat de wijziging in de gesplitste boeken is gecontroleerd. Een eerdere webapp kan lokaal worden teruggezet, maar maakt de gesplitste boekingen niet zichtbaar in de oude stand.

De bankbindingen houden hun accountprofiel-ID en UID. De echte providerautorisaties en lopende callbacks zijn buiten de lokale proef gehouden. Alle migratie- en herstelcommando’s in deze wijziging zijn beperkt tot de lokale demo-emulator.

## Visuele vergelijking

De twaalf vergelijkingsbeelden gebruiken dezelfde synthetische invoer bij 390 en 1280 px. Op beide maten zijn de bestaande gezamenlijke indeling en de gecorrigeerde lege transactietekst gecontroleerd. Bij een zelfstandig account verdwijnen de gezamenlijke navigatie en zakgeldinstellingen. Bij een nieuw huishouden verschijnen gezamenlijk en de verdeelinstellingen. Geen van deze schermen overschrijdt de viewport. Dit is gecontroleerd met Chromium.

## Codekwaliteit

De opslagcontext, persoonlijke maandberekening en chunkvalidatie hebben elk één gedeelde implementatie. De runtime bevat geen tweede afsluitroute, heropenactie of maandvergrendeling. De oude bronvelden die nodig zijn om historische openingssaldi te verifiëren blijven leesbaar. Er zijn geen nieuwe afhankelijkheden. Een verdere structurele vereenvoudiging kan pas worden beoordeeld na de inventarisatie van het daadwerkelijke cloudopslagformaat.

Exclusief dit verslag telt de totale wijziging ten opzichte van `c7af21e` 9.888 toevoegingen en 7.634 verwijderingen. Zonder het gegenereerde `app.js`, de inline releasepagina en `docs/` zijn dat 2.399 toevoegingen en 765 verwijderingen. De herstelcommit `a067a9b` zelf heeft buiten die gegenereerde bestanden 630 toevoegingen en 619 verwijderingen.

## Tests

- Alle 1.385 Node-tests en de afzonderlijke Functions-HTTP-test slagen. Syntax en reproduceerbaarheid slagen. De CSS-controle slaagt met de bestaande waarschuwing voor `--line`.
- De reguliere Firestore-emulatorsuite (42), de bankbewaarproeven (4) en de huishoud- en migratieproeven (2) slagen.
- P5 is gecontroleerd met echte browseropslag en lokale Firestore. De goedgekeurde import is in de cloud teruggelezen, de lokaal bevestigde versie komt overeen en de wachtrij is leeg. Vijf nagecontroleerde browsergevallen voor trage importhydratie en historische imports slagen nadat de tests dezelfde chunkindex meegeven die de oude en nieuwe schrijver opslaan.
- De PWA wisselt op loopback van r48 naar r49 en terug. Beide versies starten met hun eigen cache zonder netwerk.
- De 500-bronnenproef behoudt de financiële uitkomsten. Tien goedkeuringen werden in 21,8 seconden duurzaam verwerkt. Het bestaande streefdoel van 20 seconden is niet gehaald. Deze vergelijking met dezelfde machine heeft geen afgeronde nulmeting op `c7af21e`.

De gewone Chromium-run voerde alle 650 gevallen uit. De eerste run gaf 637 geslaagd en 13 mislukt. Vijf tests met onvolledige mockchunks slagen na aanvulling van de bestaande chunkindex. De fout bij het scrollen voor een schermafbeelding van de liquiditeitsinstellingen was bij gerichte herhaling weg. Samen geeft dit 643 geslaagde gevallen. De zeven blijvende fouten zijn ook op `c7af21e` waargenomen. Vijf gebruiken een niet-unieke toegankelijke knopnaam. Twee historische PWA-tests verwachten een extern script en een vastgezette cache-id uit r25. De actuele r48/r49-proef slaagt afzonderlijk.

De proef met 5.400 mutaties is tijdens de voorbereiding gestopt. Voor deze eindcontrole geldt volgens akkoord 500 mutaties als bovengrens. De combinatieproef die bewijs van 5.400 mutaties nodig heeft, valt daarmee buiten de afgesproken dekking.

De zeven aanvullende schaal- en herstelgevallen binnen de afgesproken grens zijn geslaagd. Daarbij slaagden opnieuw openen zonder netwerk, opnieuw synchroniseren en het teruglezen van de 500-mutatieadministratie. In de combinatieproef doorliep ook het onderdeel met 500 mutaties de controles. De proef stopte daarna bij het verwachte ontbrekende bewijsbestand voor 5.400 mutaties.

## Publicatiebesluit

Publicatie blijft geblokkeerd tot de actuele bron volledig is gecontroleerd, inclusief de actieve importgeneraties, de originele CSV, bankbindingen en lopende lokale wijzigingen. Beslis op basis van eigenaarbewijs welke historische bronrecords bij een doelboek horen. Voer daarna dezelfde financiële vergelijking en herstelproef in een volledig afgeschermde omgeving uit.

De lokale reservekopie en schermafbeeldingen zijn buiten Git gehouden. De documentatie en herstelcommits staan op de lokale werkbranch. GitHub-main en productie zijn onaangeroerd.
