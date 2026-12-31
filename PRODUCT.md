# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Finize is voor gebruikers met een eigen financiële administratie en eventueel een huishouden. Dion en Dara gebruiken ieder een persoonlijk account en vormen samen een bestaand huishouden. Een account blijft eigenaar van de eigen financiële gegevens, ook wanneer het huishouden later wordt verlaten.

## Product Purpose

Finize helpt het huishouden gezamenlijke en persoonlijke financiën, transacties, maandadministratie en spaardoelen bij te houden. Het biedt inzicht in inkomsten, uitgaven, verplichtingen, budgetten, banksaldi en de ruimte om veilig te sparen. Succes betekent dat dezelfde betrouwbare bedragen en verdelingen op ieder apparaat beschikbaar zijn, zonder dat de persoonlijke tab van de ander vanzelf zichtbaar is.

## Positioning

Finize ondersteunt een zelfstandige persoonlijke administratie en een aparte gezamenlijke administratie voor maximaal twee leden. De bestaande financiële verdelingen vormen het uitgangspunt. De app ondersteunt financieel overzicht en planning zonder dat persoonlijke gegevens automatisch met het andere huishoudlid worden gedeeld.

## Operating Context

Finize is een Nederlandstalige statische PWA voor telefoon, tablet en desktop. Gegevens worden lokaal opgeslagen en kunnen via Firebase worden gesynchroniseerd. Gebruikers loggen in met Google of een geverifieerd e-mailadres en wachtwoord. Nieuwe accounts starten met een lege administratie. De bestaande koppeling van Dion en Dara behoudt hun oorspronkelijke rollen.

## Capabilities and Constraints

- **Dashboard:** overzicht van de financiële situatie, saldoverloop, komende betalingen en Veilig te sparen. De grafiek onderscheidt nul en buffer en toont het laagste bekende dagsaldo vanaf vandaag binnen de getoonde periode, of het minimum van een volledig verstreken periode. Mobiel volgt de grafiek de geselecteerde maand. Op mobiel toont Grafiekdetails het minimum met datum, de vergelijking met de buffer en een mogelijk tekort door geschatte budgetuitgaven. Een tekort zonder geschatte budgetuitgaven blijft als melding zichtbaar tot het volgende inkomen, ook buiten de gekozen maand. Een mogelijk tekort door budgetschattingen buiten de gekozen maand wordt niet getoond. Een bekende bankstand of een saldo-ijkpunt heeft op de bijbehorende dag voorrang in de grafiek. De onderliggende prognose en Veilig te sparen blijven afzonderlijk berekend. Naast Budgetten staan de totale bestedingen inclusief ongecategoriseerde budgetuitgaven en het totale budget, beide met centen. Op grotere schermen zijn prognoseperioden instelbaar; de rekeningcontext kan gezamenlijk of persoonlijk zijn. Favoriete spaardoelen zijn zichtbaar op het dashboard. Het mobiele bedrag bij Inkomsten omvat inkomende interne overboekingen voor de gekozen context en maand. Ontvangen persoonlijk zakgeld blijft onder Zakgeld en telt slechts eenmaal mee. Overige interne ontvangsten staan onder Interne bijschrijvingen. De inkomensbasis voor planning en verdeling volgt de bestaande financiële classificatie.
- **Maandrecap:** terugblik per geselecteerde maand en betaalrekening vanaf 00:01 Nederlandse tijd op de laatste kalenderdag. Toont verwerkte inkomsten, uitgaven, budgetten en spaarruimte op basis van het saldo en de benodigde stand voor de volgende maand. Is het saldo lager dan de benodigde stand, dan toont de recap het tekort voor de volgende maand als hoofdbedrag. Toont de netto spaarinleg (verwerkte inleg minus opnames), los van de beschikbare spaarruimte. De actuele recap kan een verdeling en doelprognose tonen. Historische spaarruimte gebruikt de oorspronkelijke bankwaarneming én de financiële planning die om 00:01 op de eerste dag van de volgende maand aantoonbaar van kracht was. Latere wijzigingen blijven buiten de vastgelegde spaarruimte. Bij ontbrekend bewijs blijft die waarde onbekend.
- **Gezamenlijk:** gezamenlijke inkomsten, vaste lasten, budgetten, transacties, onderlinge verdelingen en spaardoelen, inclusief de bestaande namen en inkomensinformatie.
- **Persoonlijk:** de eigen financiële administratie. Het persoonlijke boek is privé. Een huishoudlid kan een alleen-lezen maandoverzicht delen en afzonderlijke KPI-kaarten verborgen houden.
- **Inkomsten:** inkomensuitsplitsing met inzage in onderliggende brontransacties, binnen de bestaande toegangsrechten. Een bankontvangst kan worden verdeeld over verschillende inkomenstypen, bijvoorbeeld salaris en eindejaarsuitkering. Per extra inkomensregel bepaal je of deze meetelt voor zakgeld. Het salarisdeel en een bevestigd handmatig geregistreerd salaris vervangen de salarisverwachting van de betreffende persoon en maand in zowel de maandberekening als de liquiditeitsprognose; handmatige registraties zijn geen bankbewijs.
- **Opstarten:** Tijdens de accountcontrole toont Finize een neutrale laadweergave zonder namen of bedragen. Daarna volgt de laadweergave van het gekozen tabblad, met de navigatie uitgeschakeld tot de eerste weergave klaar is.
- **Rekeningwissel:** Bij wisselen tussen Persoonlijk en de huishoudadministratie blijven maand en tabblad behouden. Beide administraties houden hun eigen opslag en synchronisatie. De bestaande zakgeldkoppeling en deelrechten blijven gelden. De selectiepil schuift mee, behalve bij verminderde beweging. Op mobiel toont Finize de gecontroleerde maandweergave van de gekozen rekening zodra die beschikbaar is. Finize verbergt de vorige bedragen direct en toont een laadweergave totdat de gekozen gegevens zijn gecontroleerd. Tijdens het laden blijft de mobiele tabkeuze beschikbaar. Zoeken kan al in de gecontroleerde transactielijst. Bewerken wacht op de volledige administratie en eventuele herstelacties. De verbinding opbouwen en cloudgegevens ophalen mag op de achtergrond doorgaan. Een lopende opslag, het verwerken van wijzigingen en conflicten blijven beschermd. Een bankstatus die nog wordt geladen geldt niet als ontbrekende bankinformatie.
- **Opstarten:** Bij een nieuwe start opent het Dashboard voor de toegankelijke rekening en gekozen maand. Terugkeren naar een nog actieve sessie behoudt het scherm en de invoer. Bewust herladen, rekeningherstel en uitnodigingslinks behouden hun gerichte navigatie. Een geldige grafiekdag blijft geselecteerd bij wisseling naar de mobiele maandweergave. Bij overlappende aanraakvlakken selecteert de grafiek het dichtstbijzijnde punt.
- **Mobiele navigatie:** Dashboard, Transacties, Spaardoelen en Profiel. Uitgaven op het dashboard opent Transacties voor de gekozen maand en rekening met het bestaande filter Uitgaven. Persoonlijk volgt de ingelogde gebruiker. Profiel bundelt de beschikbare account-, bank- en synchronisatie-instellingen. Maandgebonden instellingen hebben een eigen maandkeuze. Mobiele transactiefilters zijn afzonderlijk te wissen. Onverwerkte transacties openen in een eigen werklijst.
- **Mobiele planning:** nieuwe inkomsten en vaste lasten kunnen voor alleen de geselecteerde maand gelden. Budgetwijzigingen en beëindigingen behouden andere budgetten en latere expliciete wijzigingen.
- **Spaardoelen:** Mobiel groeit de lijst mee en toont het totaal voor de gekozen rekening en maand. Voor openstaande doelen met einddatum telt de benodigde maandinleg inclusief vaste inleg. Zonder einddatum telt alleen de vaste inleg tot het resterende doelbedrag. De einddatum kan bij bewerken worden gewist met behoud van saldo en historie. beheer van doelen, subdoelen, favoriete doelen, voortgang, inleg en verdeling. Het doelbedrag is de hoogste waarde van de som van de subdoelen en het optionele handmatige bedrag, verminderd met de gekochte subdoelen. De aankoopmarkering is omkeerbaar en laat het gespaarde bedrag intact.
- **Transacties:** handmatige invoer, CSV-import, bankimport, categorisatie en beoordeling van transacties. Vanaf de transactiekaart in Gezamenlijk en Persoonlijk is de volledige lijst direct bereikbaar. Een bestaande bankregel opent gericht op de betreffende transactie. Interne bankoverboekingen tussen gezamenlijke en persoonlijke administraties kunnen op gezinslid worden geclassificeerd, zonder toegang tot privé-rekeningprofielen of automatische tegenboeking. De oorspronkelijke bankbeweging telt eenmaal mee in het eigen fysieke saldo, niet als inkomen, budgetbesteding of zakgeld. CSV-importbeheer ondersteunt duplicaatcontrole en het terugtrekken, herstellen en verwijderen van importbatches.
- **Synchronisatie:** een openstaande lokale wijziging blijft na heropening zichtbaar. Bij een bewezen cloudbasis kan Finize de synchronisatie hervatten. Bij een conflict blijven beide versies beschikbaar voor herstel en is de lokale stand voorlopig. Bij een eerder geverifieerd lokaal boek kan de gebruiker tijdens de cloudcontrole verder werken. Het laatst bekende lokale banksaldo blijft tijdens het bijwerken zichtbaar. Bij een gekoppelde rekening toont Finize de nieuwste bruikbare bankstand met het oorspronkelijke saldotype en de ophaaltijd. De historische maandrecap gebruikt de waarneming van de geplande ophaling om 00:01 op de eerste dag van de volgende maand als planningssaldo. Bij ontbrekend slotbewijs blijft de daarvan afhankelijke spaarruimte onbekend.
- **Offlinegebruik:** de geïnstalleerde PWA kan zonder internetverbinding opnieuw worden geopend.
- **Bediening tijdens actualisatie:** Finize houdt de geopende weergave en conceptinvoer beschikbaar. Bij uitgestelde actualisatie staat bij de zichtbare gegevens dat de bedragen nog kunnen afwijken. Na het sluiten van een venster verschijnt de bijgewerkte weergave.
- **Maandadministratie:** geselecteerde maand, historische gegevens, geplande inkomsten, vaste lasten en budgetten. Wijzigingen aan budgetten en vaste lasten gelden vanaf de geselecteerde maand; eerdere maanden behouden hun historische waarden. Maanden blijven corrigeerbaar. Financiële correcties en historische maandinstellingen blijven bewaard.
- **Financiële planning:** buffer, reserveringen, voorschotten, geplande betalingen en ruimte om veilig te sparen. Veilig te sparen, de maandterugblik en de buffercontrole gebruiken dezelfde buffer van de gekozen rekening. Ook een expliciet ingestelde buffer van € 0 geldt. Budget vóór inkomen is een maandgebonden instelling voor Veilig te sparen. Bij voldoende historie toont Bankrekeningen een voorstel uit het gemiddelde van de goedgekeurde reguliere budgetuitgaven vóór de eerste geregistreerde salaris- of zakgeldontvangst van de drie voorgaande volledige maanden. Een voorstel kan niet hoger zijn dan het variabele budget van de volgende maand. Het dashboard meldt voor de actuele maand een verschil vanaf € 25; afwijzen verbergt dit voorstel lokaal. Het voorstel wijzigt niets tot de gebruiker de (eventueel aangepaste) instelling opslaat.
- **Instellingen:** Mobiele profielonderwerpen openen bovenaan. Terug naar Profiel herstelt de eerdere positie. Account, Huishouden, Delen, Cloud en Data & back-up. De gezamenlijke tab en deelinstellingen hangen af van de huishoudkoppeling. De visuele plaatsing valt onder `DESIGN.md`.
- **Lokale back-ups bekijken** toont in Data & back-up per administratie de beschikbare noodkopieën op dit apparaat, met tijdstip, transacties in de gekozen maand en aantallen imports. Een JSON-download wijzigt geen gegevens. Een geldige bestandscontrole garandeert geen volledige historie.
- **Bankherstel** is beschikbaar bij de lokale back-ups van Persoonlijk. Bij een verwijderde bankimport controleert Finize eerst de rekening, de laatste importversie en de bankbronnen. Het overzicht toont de periode en aantallen vóór bevestiging. Een identiek synchronisatieconflict sluiten en de import herstellen zijn afzonderlijke keuzes. De gewone importknop vervangt een volledige administratie.
- Een teruggezette persoonlijke bankimport kan vanuit Synchronisatieconflicten opnieuw worden gekoppeld. De bestaande transacties blijven staan. Bij een afwijkende versie stopt de koppeling voor controle.
- Bij het koppelen van een herstelde bankimport toont Finize de versie van de administratie, de lokale import, de cloudimport en het verwijderbewijs. Na bevestiging kan een achtergebleven lokale import worden hersteld als de oorspronkelijke bankregels overeenkomen en er geen openstaande wijziging in de weg staat.
- **Syncconflicten** zijn via het rode uitroepteken in de kop te openen. Bij één conflict over de volledige administratie vergelijkt Finize de huidige lokale gegevens met de actuele cloudstand en een lokale back-up naar keuze. Je ziet de aantallen per geselecteerde maand, gewijzigde onderdelen en maximaal 30 transactiedetails. Pas na bevestiging kan een stand worden overgenomen.
- Een bankimport kan niet als vastgelopen concept worden gewist. De afzonderlijke verwijderactie toont de omvang en de betrokken maanden. Handmatig bijwerken kan tijdens het wachten op een automatische herkansing.
- Een huishouden heeft maximaal twee leden. Uitnodigen kan via een beveiligde link of het e-mailadres van een bestaand account. Een huishouden kan de standaardverdeling of twee vrije percentages gebruiken vanaf een gekozen maand.
- Account-e-mailadressen zijn beveiligde uitrolwaarden en worden niet in openbare webbroncode opgenomen.

## Brand Commitments

Finize behoudt zijn naam, officiële merkidentiteit, Nederlandse spreektaal en rustige, overzichtelijke karakter. De actuele visuele identiteit, componenten, iconen, navigatiepresentatie en interacties zijn vastgelegd in `DESIGN.md`. Historische ontwerpdocumenten zijn geen zelfstandige actuele visuele standaard.

## Evidence on Hand

De actieve app, financiële fixtures en regressietests onderbouwen de bestaande werking. Productiegegevens vormen de werkelijke gebruikersadministratie, niet een vrij te gebruiken testdataset. Onbekende financiële gegevens worden niet als bevestigde bedragen gepresenteerd. Er zijn geen externe claims of testimonials die de interface mag verzinnen.

## Product Principles

- Financiële uitkomsten zijn betrouwbaar en consistent tussen apparaten en schermformaten. Bestaande formules, scenario's, percentages, afrondingen, transacties, imports, reserves, voorschotten en spaardoelberekeningen behouden hun financiële betekenis, tenzij een expliciete functionele wijziging wordt goedgekeurd.
- Persoonlijke data blijft van het account; gezamenlijke data blijft van het huishouden.
- Privacy wordt technisch afgedwongen en niet uitsluitend visueel verborgen.
- Historische gegevens behouden hun betekenis; een wijziging in de huidige planning herschrijft niet ongemerkt eerdere maanden.
- Dezelfde kernfunctionaliteit blijft beschikbaar op mobiel, tablet en desktop, onafhankelijk van de gekozen visuele indeling.
- De app onderscheidt werkelijke gegevens, geplande gegevens en prognoses.

## Accessibility & Inclusion

Finize blijft bruikbaar met toetsenbord, aanraakbediening en ondersteunende technologie. Financiële informatie, foutmeldingen en bediening blijven begrijpelijk en toegankelijk. De concrete visuele en interactiestandaarden staan in `DESIGN.md`.

## Document Scope

Dit document beschrijft het productdoel, de functionele scope en productprincipes. `DESIGN.md` beschrijft het uiterlijk en de interacties. `AGENTS.md` is bestemd voor de werkwijze, implementatieafspraken en verplichte controles; de technische architectuur en testprocedures staan in `README.md` en de relevante documentatie onder `docs/`.
