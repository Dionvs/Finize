# AGENTS.md — Finize

## 1. Opdracht, zelfstandigheid en overleg

- Lees `PRODUCT.md` voor de functionele productafspraken, `DESIGN.md` voor het designsysteem en `README.md` voor de technische context. Deze documenten hebben elk hun eigen verantwoordelijkheid.
- Werk uitsluitend binnen de goedgekeurde opdracht. Rapporteer problemen daarbuiten, maar los ze niet zonder toestemming op.
- Doe geen aannames. Onderzoek de actuele implementatie, afhankelijkheden en bestaande tests. Bespreek onzekerheden en tegenstrijdigheden vóór de betreffende wijziging.
- Kleine, aantoonbaar veilige programmeercorrecties en het verwijderen of samenvoegen van bewezen dubbele, verouderde of ongebruikte code mogen zelfstandig binnen de opdracht, mits de actieve functionaliteit behouden blijft. Een vermoeden is geen bewijs; controleer ook indirecte aanroepen, hooks, migraties en compatibiliteit waar relevant.
- Vraag vooraf akkoord voor nieuwe functionaliteit, functionele veranderingen (ook bewezen rekenfouten), het samenvoegen van verschillende actieve functies, afwijkingen van het designsysteem, grotere vereenvoudigingen en structurele wijzigingen.
- Geef bij een voorgestelde vereenvoudiging concreet aan welk onderdeel complex is, wat vereenvoudigd kan worden, waarom, welke afhankelijkheden en risico's bestaan en hoe de gelijkblijvende werking wordt gecontroleerd. Voer deze pas na akkoord uit.

## 2. Codekwaliteit

- Kies de eenvoudigste betrouwbare oplossing. Vereenvoudig daadwerkelijk; pers niet meerdere instructies op één regel om het regelaantal te verlagen.
- Pas de actieve implementatie aan in plaats van nieuwe overrides, wrappers, uitzonderingen of tijdelijke oplossingen te stapelen. Verwijder bewezen overbodige oude implementaties binnen de opdracht.
- Gebruik één bron van waarheid voor berekeningen, constanten, componenten en stijlen. Hergebruik bestaande oplossingen waar zinvol; vermijd onnodige abstractielagen, voorwaarden en fallbacks. Behoud noodzakelijke validatie, foutafhandeling en compatibiliteit.
- Schrijf leesbare, concrete code met duidelijke namen. Commentaar verklaart vooral waarom een keuze nodig is.
- Voeg geen externe afhankelijkheden toe zonder akkoord.

## 3. Bronbestanden en architectuur

- Wijzig de oorspronkelijke bronbestanden in `src/` en andere relevante bronlocaties. Werk gegenereerde `app.js`, `app.css` en `index.html` bij via het bestaande buildproces; repareer deze niet onafhankelijk van hun bron. Volg de actuele buildinstructies in `README.md`.
- Gebruik de centrale designtokens en herbruikbare componentstijlen conform `DESIGN.md`. Vermijd dubbele CSS-definities, onnodige overrides en `!important`-stapeling.
- Plaats JavaScript-logica in de daarvoor bedoelde modules. Gebruik gedeelde HTML-structuren en functionaliteit voor responsive varianten.
- Gebruik bestaande bestanden wanneer die geschikt zijn. Stel het splitsen, samenvoegen of verplaatsen van bestanden vooraf voor, met de huidige en gewenste structuur, voordelen, afhankelijkheden en risico's. Voer structurele wijzigingen alleen na akkoord uit.

## 4. Financiële logica en gegevensbescherming

- Behoud bestaande financiële werking, rekenprecisie, afrondingen, historische gegevens en opslagcontracten, tenzij een expliciete functionele wijziging is goedgekeurd.
- Rapporteer bewezen rekenfouten met oorzaak, rekenvoorbeeld, gevolgen en voorgestelde correctie. Wijzig de berekening pas na akkoord.
- Behoud het historische maandgedrag: wijzigingen aan budgetten en vaste lasten gelden vanaf de geselecteerde maand voor latere maanden, niet voor eerdere maanden.
- Wijzig geen databasestructuur, opslagcontracten of migraties zonder akkoord. Behoud privacy, toegangsrechten, account- en huishoudenisolatie.
- Gebruik geen productiegegevens voor ontwikkeltests. Start geen echte banksynchronisaties tijdens tests. Wijzig geen productiegegevens of beveiligingsregels ongevraagd.
- Vul ontbrekende of onbevestigde financiële gegevens niet stilzwijgend aan met nul of verzonnen waarden.

## 5. Testen en kwaliteitscontrole

Volg `docs/FINIZE-TESTEN.md` en de actuele testcommando's. Kies controles proportioneel aan de wijziging.

| Niveau | Omvang | Controles | Akkoord |
|---|---|---|---|
| 1 | Kleine tekst-, kleur-, icoon- of technische wijziging | Syntax, gerichte visuele of functionele controle, build indien relevant | Zelfstandig |
| 2 | Component of formulier | Relevante niveau-1-controles, gerichte regressies, direct afhankelijke functionaliteit, mobiel en desktop | Zelfstandig |
| 3 | Ingrijpende wijziging aan berekeningen, opslag, synchronisatie of architectuur | Uitgebreide relevante regressies, historische en financiële controles waar van toepassing; volledige suite indien noodzakelijk | Eerst testvoorstel en akkoord |

- Controleer bij UI-wijzigingen zowel de weergave als de betrokken functionaliteit en datawerking. Respecteer de relevante responsive indelingen en toegankelijkheidseisen uit `DESIGN.md`.
- Gebruik uitsluitend fictieve fixtures, mocks en geïsoleerde testomgevingen.
- Controleer bij relevante wijzigingen aan de service worker, caching of gegevensopslag het offlinegebruik, behoud van bestaande gebruikersgegevens met fictieve fixtures en de veilige mogelijkheid tot terugrollen naar de vorige versie. De afspraken over testniveaus blijven gelden.
- Onderzoek mislukte tests; onderscheid applicatiefouten, testopstellingsproblemen en aantoonbaar verouderde verwachtingen. Verwijder, verzwak of omzeil geen tests om een groene status te verkrijgen.
- Herhaal geslaagde tests niet zonder relevante aanleiding. Meld welke controles werkelijk zijn uitgevoerd, de resultaten en de resterende onzekerheden. Claim geen volledige validatie op basis van beperkte tests.

## 6. GitHub en documentatie

- Controleer bij aanvang de actuele branch, commit en lokale wijzigingen. Overschrijf geen bestaande wijzigingen ongevraagd. Maak vóór ingrijpende wijzigingen een herstelpunt.
- Werk op een afzonderlijke werkbranch. Binnen een goedgekeurde opdracht mag je zelfstandig samenhangende wijzigingen committen en naar die branch pushen. Gebruik duidelijke commitberichten.
- Leg de wijzigingen en testresultaten ter beoordeling voor. Merge naar `main` en publiceer de actieve app uitsluitend na expliciet akkoord van de gebruiker. Voer geen directe wijzigingen op `main` uit als vervanging voor deze beoordeling.
- Controleer na een goedgekeurde publicatie naar `main` of GitHub Pages de juiste release serveert, de actieve app correct opstart en de gepubliceerde bestanden overeenkomen met de goedgekeurde build.
- Actualiseer `PRODUCT.md` bij goedgekeurde en daadwerkelijk doorgevoerde functionele wijzigingen; houd `README.md` actueel bij technische wijzigingen. Wijzig `AGENTS.md` alleen na expliciet akkoord.
- `DESIGN.md` is de vaste ontwerpstandaard, geen registratie van elke UI-wijziging. Pas het document niet automatisch aan bij wijzigingen aan de app, ook niet wanneer een specifieke afwijking is goedgekeurd. Stel eventuele wijzigingen of aanvullingen op het designsysteem afzonderlijk voor, met onderbouwing en gevolgen voor andere componenten. Wijzig `DESIGN.md` uitsluitend na expliciet akkoord op die documentwijziging. Een goedgekeurde lokale afwijking verandert de algemene ontwerpstandaard niet.
- Houd centrale documentatie actueel en vrij van toekomstige ideeën, onbevestigde functionaliteit en dubbele instructies. Verwijs naar bestaande documentatie in plaats van dezelfde regels te herhalen.
- Rapporteer bondig wat is gewijzigd, wat zelfstandig is opgeschoond en waarom dit veilig was, welke tests zijn uitgevoerd, wat niet is gecontroleerd en welke punten nog akkoord vereisen. Maak alleen aanvullende Markdown-verslagen als deze daadwerkelijk meerwaarde hebben.
