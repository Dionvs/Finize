# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Finize is voor mensen die hun eigen financiën bijhouden en eventueel samen een huishouden beheren. Dion en Dara gebruiken ieder een persoonlijk account en vormen samen een huishouden. Een account blijft eigenaar van de eigen financiële gegevens, ook wanneer het huishouden later wordt verlaten.

## Product Purpose

Finize helpt het huishouden gezamenlijke en persoonlijke financiën, transacties, maandadministratie en spaardoelen bij te houden. Succes betekent dat dezelfde vertrouwde bedragen en verdelingen op ieder apparaat beschikbaar zijn, zonder dat de persoonlijke tab van de ander vanzelf zichtbaar is.

## Positioning

Een persoonlijk account heeft een eigen financiële administratie. Een huishouden heeft een afzonderlijke gezamenlijke administratie voor maximaal twee leden. De historische standaardverdeling van Dion en Dara blijft behouden.

## Operating Context

Finize is een Nederlandstalige statische PWA voor telefoon, tablet en desktop. Gegevens worden lokaal en via Firebase opgeslagen. Gebruikers loggen in met Google of een geverifieerd e-mailadres en wachtwoord. Een nieuw account begint met een lege persoonlijke administratie. De bestaande accountkoppelingen van Dion en Dara blijven bruikbaar met hun oorspronkelijke administratie.

## Capabilities and Constraints

- Dashboard en Gezamenlijk blijven inhoudelijk en visueel gelijk aan de huidige app, inclusief namen en inkomensinformatie.
- Alle bestaande financiële formules, scenario's, percentages, afrondingen, transacties, imports, reserves, voorschotten, maandafsluitingen en spaardoelberekeningen blijven de bron van waarheid.
- De ingelogde gebruiker heeft één vaste persoonlijke tab. De tab van de ander is standaard verborgen en kan volledig, alleen-lezen worden gedeeld; afzonderlijke KPI-kaarten kunnen verborgen blijven.
- De hoofdnavigatie bestaat uit Dashboard, de eigen persoonlijke tab, Spaardoelen en Instellingen. Gezamenlijk verschijnt zodra het account bij een huishouden hoort.
- Instellingen bevat Account, Huishouden, Delen, Cloud en Data & back-up.
- Een huishouden heeft plek voor maximaal twee leden. Een uitnodiging werkt via een eenmalige link of het e-mailadres van een bestaand account. Naast de standaardberekening zijn vrije percentages per ingangsmaand beschikbaar.
- De account-e-mailadressen zijn beveiligde uitrolwaarden en worden niet in openbare webbroncode opgenomen.

## Brand Commitments

Behoud de naam Finize, de bestaande rustige visuele identiteit, Nederlandse spreektaal, huidige kaarten, iconen, navigatiepatronen en mobiele werking.

## Evidence on Hand

De actieve app, financiële fixtures, regressietests en huidige productiegegevens vormen het bewijs voor de bestaande werking. Er zijn geen externe claims of testimonials die de interface mag verzinnen.

## Product Principles

- Rekenuitkomsten blijven exact gelijk tenzij de gebruiker expliciet een latere rekenupdate vraagt.
- Persoonlijke data blijft van het account; gezamenlijke data blijft van het huishouden.
- Privacy wordt technisch afgedwongen en niet alleen visueel verborgen.
- Grote wijzigingen worden in kleine, afzonderlijk geteste fasen met herstelpunten uitgevoerd.
- De bestaande bediening blijft herkenbaar op mobiel, tablet en desktop.

## Accessibility & Inclusion

Behoud toetsenbordbediening, zichtbare focus, semantische labels, voldoende contrast, begrijpelijke foutmeldingen en invoervelden van minimaal 16 px op iPhone om onbedoeld zoomen te voorkomen.
