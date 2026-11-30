# Finize — DESIGN.md

**Versie 1.2 · 27 november 2026**
**Status:** ontwerpstandaard goedgekeurd; nog niet geïmplementeerd of integraal getest.

## 0. Doel en uitgangspunten

Finize is een rustige, warme, professionele financiële PWA. Informatiehiërarchie, leesbaarheid, voorspelbaarheid en betrouwbaarheid staan boven decoratie. Vermijd een spreadsheetachtige uitstraling. Normale oppervlakken zijn plat; alleen zwevende elementen krijgen schaduw. Financiële statussen hebben betekenis en worden nooit uitsluitend met kleur gecommuniceerd.

Dit document is de centrale visuele en interactionele ontwerpstandaard voor Finize. Werkinstructies voor Codex horen afzonderlijk in `AGENTS.md`.

## 1. Kleurensysteem

### 1. Tekst
| Functie | HEX | CSS-token |
|---|---|---|
| Primair: titels, bedragen, hoofdtekst | `#2F1F18` | `--text-primary` |
| Secundair: labels, datums, hulptekst | `#80766C` | `--text-secondary` |
| Invers: tekst op donkere vlakken | `#FFFFFF` | `--text-inverse` |

Geen tertiaire tekstkleur. Hiërarchie via grootte en gewicht; statuskleuren uitsluitend voor functionele betekenissen.

### 2. Achtergronden en oppervlakken
| Functie | HEX | CSS-token |
|---|---|---|
| Algemene appachtergrond | `#FBF4EA` | `--bg-primary` |
| Kaarten, menu's en modals | `#FFFDFA` | `--surface-card` |
| Invoervelden, subkaarten en neutrale hover | `#FFF7EF` | `--surface-secondary` |
| Donkerder accent, lege voortgangsbalken en groepering | `#F6EADC` | `--surface-accent` |

### 3. Randen en scheidingslijnen
| Functie | HEX | CSS-token |
|---|---|---|
| Standaard: kaarten en panelen | `#ECDCC9` | `--border-default` |
| Subtiel: interne scheidingslijnen | `#F3E8D9` | `--border-subtle` |
| Functioneel: invoervelden en interactieve elementen | `#A49282` | `--border-functional` |

### 4. Primaire acties en selectie
| Functie | HEX | CSS-token |
|---|---|---|
| Primaire actie | `#5D7648` | `--action-primary` |
| Hover primaire actie | `#4B6339` | `--action-hover` |
| Selectieachtergrond | `#EDF3E6` | `--selection-bg` |

### 5. Positieve statussen
| Functie | HEX | CSS-token |
|---|---|---|
| Positieve tekst en iconen | `#4F7827` | `--success-text` |
| Grafisch groen | `#7C8E49` | `--success-graphic` |
| Positieve achtergrond | `#EDF3E6` | `--success-bg` (hergebruik selectie) |

Groen voor werkelijk positieve resultaten, niet automatisch voor alle positieve bedragen.

### 6. Waarschuwingen
| Functie | HEX | CSS-token |
|---|---|---|
| Waarschuwingstekst en iconen | `#A6531B` | `--warning-text` |
| Grafisch oranje | `#E69A50` | `--warning-graphic` |
| Waarschuwingsachtergrond | `#FFF0DF` | `--warning-bg` |

Oranje betekent aandacht vereist, maar nog geen directe fout.

### 7. Negatieve statussen
| Functie | HEX | CSS-token |
|---|---|---|
| Negatieve tekst en iconen | `#B43838` | `--danger-text` |
| Grafisch rood | `#D85C57` | `--danger-graphic` |
| Negatieve achtergrond (oorspronkelijke warme tint) | `#F8E8DF` | `--danger-bg` |

Rood voor tekorten, fouten, overschrijdingen en risicovolle acties. Normale uitgaven zijn niet automatisch rood.

### 8. Informatie
| Functie | HEX | CSS-token |
|---|---|---|
| Informatietekst, links en iconen | `#36669E` | `--info-text` |
| Grafisch blauw | `#5F82A8` | `--info-graphic` |
| Informatieachtergrond | `#E9F1FB` | `--info-bg` |

### 9. Decoratieve accenten en grafieken
| Functie | HEX | CSS-token |
|---|---|---|
| Terracotta | `#C96A48` | `--accent-terracotta` |
| Paars | `#976FBD` | `--accent-purple` |
| Petrol | `#4C9992` | `--accent-teal` |

Hergebruik waar passend grafisch groen, blauw, oranje, rood en neutrale kleuren. Reserveer rood en oranje bij voorkeur voor statussen. Dezelfde categorie krijgt consequent dezelfde kleur; grafieken blijven begrijpelijk via labels en waarden. Geen extra tekst- of achtergrondtinten per accent. Grafiekmarkeringen en de bijbehorende legenda gebruiken dezelfde kleuren.

## 2. Schaduwen en transparantie
Schaduw betekent dat een element boven de normale interface ligt. Normale kaarten, subkaarten, invoervelden, standaardknoppen, header, gewone navigatie en statusblokken blijven plat, ook bij hover. De zwevende transactieknop, dropdowns, geopende maandselector en popovers gebruiken de floating-schaduw. Modals gebruiken de sterkere modal-schaduw. De schaduw is onafhankelijk van de vorm (pill of afgeronde rechthoek).

```css
--shadow-none: none;
--shadow-floating:
  0 12px 24px -5px rgba(47, 31, 24, 0.25),
  0 3px 6px rgba(47, 31, 24, 0.10);
--shadow-modal:
  0 20px 48px -6px rgba(47, 31, 24, 0.26),
  0 5px 12px rgba(47, 31, 24, 0.12);
```

De zwevende iOS-tabbar is een uitzondering en gebruikt een subtiele schaduw. Geen gekleurde schaduwen of varianten per tabblad. De brede laag suggereert afstand; de kleine laag geeft diepte direct onder het element.

### Transparantie
| Functie | Dekking |
|---|---:|
| Normale elementen | 100% |
| Transparante header, indien nodig (voorlopig) | 90% |
| Inactieve elementen | 40% |
| Modal-overlay (primaire tekstkleur) | 40% |
| Volledig transparant | 0% |

## 3. Typografie

### 1. Lettertype

Inter voor de volledige interface, mobiel en desktop, inclusief knoppen, navigatie, invoervelden en grafieken. Lever het lettertype bij voorkeur lokaal mee, met een sans-serif fallback. Technische code mag monospace blijven. Gebruik uitsluitend de gewichten 400, 500, 600 en 700.

### 2–6. Definitieve tekstrollen

Alle groottes zijn CSS-pixels als ontwerpwaarden; implementeer bij voorkeur in rem zodat gebruikersinstellingen en zoom gerespecteerd worden.

| Categorie | Tekstrol | Mobiel | Desktop | Gewicht | Regelafstand |
|---|---|---:|---:|---:|---:|
| Titels | Paginatitel (H1) | 24 | 30 | 700 | 1.3 |
| Titels | Sectietitel (H2), modaltitel | 20 | 24 | 600 | 1.3 |
| Titels | Kaarttitel (H3) | 16 | 18 | 600 | 1.3 |
| Financieel | Hoofdbedrag | 36 | 40 | 700 | 1.2 |
| Financieel | Secundaire KPI | 20 | 22 | 600 | 1.2 |
| Financieel | Reguliere bedragen | 14 | 16 | 500 | 1.5 |
| Tekst | Normale tekst | 14 | 16 | 400 | 1.5 |
| Tekst | Benadrukte tekst | 14 | 16 | 600 | 1.5 |
| Tekst | Secundaire tekst | 12 | 14 | 400 | 1.5 |
| Interactie | Knoppen | 14 | 16 | 600 | 1.3 |
| Interactie | Navigatie | 12 | 14 | 500 | 1.3 |
| Interactie | Actieve navigatie | 12 | 14 | 600 | 1.3 |
| Interactie | Invoervelden | 16 | 16 | 400 | 1.5 |
| Interactie | Veldlabels | 12 | 14 | 500 | 1.5 |
| Labels | KPI-labels | 14 | 16 | 500 | 1.5 |
| Labels | Statuslabels | 12 | 14 | 600 | 1.3 |
| Labels | Hulptekst | 12 | 14 | 400 | 1.5 |
| Grafieken | Grafieklabels | 12 | 14 | 400 | 1.5 |
| Grafieken | Grafiekwaarden | 12 | 14 | 500 | 1.5 |

### 7. Gewichten en afstanden

- 400 Regular: gewone tekst en hulptekst.
- 500 Medium: reguliere bedragen en labels.
- 600 Semibold: kaart- en sectietitels, knoppen en nadruk.
- 700 Bold: paginatitels en hoofdbedragen.
- Regelafstand: 1.2 voor grote bedragen/KPI's, 1.3 voor titels, knoppen en statuslabels, 1.5 voor normale tekst en hulptekst.
- Letterafstand: -0.02em voor grote financiële bedragen en KPI's; normal voor overige tekst.
- Alle financiële bedragen en numerieke grafiekwaarden gebruiken `font-variant-numeric: tabular-nums`.
- Minimale normale interfacelettergrootte: 12 px mobiel, 14 px desktop. Geen afwijkende microtekst.
- De tabel concretiseert de regelafstand voor overige rollen; deze toewijzingen zijn implementatievoorstellen waar niet afzonderlijk besproken.

### Kleurgebruik

Volg het afzonderlijk vastgelegde Finize-kleurensysteem. Primaire tekst #2F1F18, secundaire tekst #80766C, inverse tekst #FFFFFF. Functionele statuskleuren uitsluitend volgens hun betekenis. Toegankelijkheidsdoel: WCAG AA, met minimaal 4,5:1 voor normale tekst en 3:1 voor grote tekst en noodzakelijke niet-tekstuele indicatoren. Het werkelijke contrast van de gekozen combinaties is nog niet integraal gevalideerd.

### Voorgestelde centrale CSS-tokens

```css
:root {
  --font-ui: Inter, Arial, sans-serif;
  --font-mono: ui-monospace, Consolas, monospace;
  --weight-regular: 400;
  --weight-medium: 500;
  --weight-semibold: 600;
  --weight-bold: 700;
  --type-h1: 1.5rem;
  --type-h2: 1.25rem;
  --type-h3: 1rem;
  --type-hero: 2.25rem;
  --type-kpi: 1.25rem;
  --type-body: .875rem;
  --type-small: .75rem;
  --type-input: 1rem;
  --leading-amount: 1.2;
  --leading-heading: 1.3;
  --leading-body: 1.5;
  --tracking-amount: -.02em;
  --tracking-normal: normal;
}
```

Desktopwaarden (vanaf 1024 px):

```css
--type-h1: 1.875rem;
--type-h2: 1.5rem;
--type-h3: 1.125rem;
--type-hero: 2.5rem;
--type-kpi: 1.375rem;
--type-body: 1rem;
--type-small: .875rem;
--type-input: 1rem;
```

Deze rem-waarden corresponderen met de afgesproken px-waarden bij een rootgrootte van 16 px. Stel de rootgrootte niet geforceerd vast ten koste van gebruikersvoorkeuren. Gebruik bovenstaande tokens binnen herbruikbare tekstrollen volgens de tabel; maak geen extra token voor identieke waarden zonder semantische noodzaak.

## 4. Witruimte en afstanden

Basisraster 4 px. Gebruik uitsluitend deze algemene spacing-tokens, tenzij een expliciete componentmaat hieronder anders bepaalt:

| Token | px |
|---|---:|
| `--space-xxs` | 4 |
| `--space-xs` | 8 |
| `--space-s` | 12 |
| `--space-m` | 16 |
| `--space-l` | 20 |
| `--space-xl` | 24 |
| `--space-2xl` | 32 |
| `--space-3xl` | 40 |

| Toepassing | Mobiel | Desktop |
|---|---:|---:|
| Compacte kaart / subkaart padding | 12 | 16 |
| Standaardkaart padding | 20 | 24 |
| Hero-kaart padding | 24 | 32 |
| Container met subkaarten padding | 12 | 16 |
| Container titel → eerste subkaart | 12 | 16 |
| Afstand tussen subkaarten / gewone kaarten | 12 | 16 |
| Tekst → directe toelichting | 4 | 4 |
| Icoon → tekst | 8 | 8 |
| Titel → bedrag | 12 | 12 |
| Kaarttitel → inhoud | 16 | 16 |
| Verschillende inhoudsgroepen binnen kaart | 16 | 16 |
| Sectietitel → eerste kaart | 8 | 12 |
| Tussen secties | 24 | 32 |
| Paginatitel → eerste sectie | 20 | 24 |
| Lijstrij verticale padding | 8 | 12 |
| Lijstrij horizontale gap | 8 | 12 |
| Veldlabel → invoerveld | 4 | 4 |
| Tussen velden | 12 | 16 |
| Tussen formuliergroepen | 24 | 24 |
| Tussen knoppen | 8 | 12 |
| Formulier → actieknoppen | 20 | 24 |
| Invoerveld horizontale padding | 12 | 16 |
| Invoerveld verticale padding | 12 | 12 |

Container met subkaarten: buitenpadding, onderlinge gap, subkaartpadding en titelafstand zijn gelijk (12/16). Deze specifieke regel gaat voor de generieke kaarttitelafstand. Afstanden zijn totale zichtbare afstanden, niet de som van meerdere marges.

| Pagina-afstanden | Mobiel | Tablet | Desktop |
|---|---:|---:|---:|
| Horizontale schermmarge | 12 | 20 | 24 |
| Header → inhoud | 16 | 20 | 24 |
| Kolomafstand | 12 | 16 | 16 |
| Laatste component → onderkant inhoud | 16 | 24 | 24 |

Onderste ruimte voor navigatie, zwevende transactieknop en safe-area komt daar functioneel bij. Header volgt dezelfde horizontale marge.

## 5. Hoekafrondingen

| Token | px | Toepassing |
|---|---:|---|
| `--radius-small` | 4 | Kleine grafische indicatoren en progressiebalken |
| `--radius-control` | 8 | Invoervelden, standaardknoppen, categorie-iconen |
| `--radius-compact` | 12 | Compacte kaarten, subkaarten, dropdowns, toasts |
| `--radius-card` | 16 | Standaard-, hero- en containerkaarten; modals |
| `--radius-full` | 9999 | Statuspills, FAB en pill-selecties |

Gelijk op alle apparaten. Mobiele bottom sheets hebben alleen bovenhoeken afgerond.

## 6. Componenten

### 6.1 Kaarten en scrollbare lijsten

Vier kaarttypen: hero, standaard, compact en container met subkaarten. Gebruik de padding uit §4 en radius uit §5. Alle kaarten hebben een standaardrand van 1 px en geen schaduw. Subkaarten gebruiken het secundaire oppervlak. Titel linksboven, acties rechtsboven. Kaarten naast elkaar in dezelfde rij zijn even hoog; gestapelde kaarten volgen hun natuurlijke inhoudshoogte. Geen kunstmatige minimumhoogte voor korte lijsten.

| Lijst | Richtmaximum zichtbare items vóór intern scrollen |
|---|---:|
| Transacties | 8 |
| Komende betalingen | 4 |
| Vaste lasten | 6 |
| Budgetten | 4 |
| Spaardoelen | 3 |
| Salarissen / inkomsten | 4 |
| Hero / KPI | Geen limiet |

Bereken de maximale lijsthoogte uit normale rijhoogten; variabele teksthoogtes kunnen het precieze aantal zichtbare items beïnvloeden. Titel, totaal en actieknoppen blijven buiten het scrollgebied. Scrollbar alleen wanneer nodig; pagina blijft normaal scrollbaar. Geen geneste scrollgebieden binnen dezelfde kaart.

Transactierij: datum links, naam en omschrijving in het midden, bedrag rechts. Volledige details na aanklikken. Vaste lasten en transacties volgen de bestaande chronologische sortering. Bij spaardoelen in gezamenlijke en persoonlijke weergaven blijft ook de maandelijkse inleg per doel zichtbaar. Uitgebreide uitleg blijft bereikbaar via een informatieknop, zodat de standaardweergave compact blijft; essentiële waarschuwingen blijven direct zichtbaar. Bekijken en bewerken zijn visueel duidelijk onderscheiden. Toon geen bewerkknoppen wanneer de gebruiker geen bewerkrechten heeft.

### 6.2 Knoppen

| Type | Oppervlak | Tekst / icoon | Rand |
|---|---|---|---|
| Primair | action-primary | text-inverse | geen extra contrasterende rand |
| Secundair | surface-card | text-primary | border-functional |
| Tekst | transparant | action-primary | geen |
| Destructief | danger-bg | danger-text | geen |
| Definitieve destructieve bevestiging | danger-text | text-inverse | geen extra rand |
| Icoonknop | transparant | functionele icoonkleur | geen |
| Zwevende transactieknop (FAB) | action-primary | text-inverse | pill, floating-schaduw |

Normale knoppen: minimale hoogte 44 px op mobiel en desktop; horizontale padding 16/20 px, verticale padding 12 px. Tekst 14/16 px, gewicht 600. Icoon normaal 20 px, gap 8 px. FAB minimaal 48 px hoog. Aanraakvlak icoonknop 44×44 mobiel, 40×40 desktop. Werkelijke hoogte mag groter zijn door tekst of padding. Gewone knoppen blijven plat. Maximaal één primaire actie per formulier of dialoog; annuleren links, bevestigen rechts. Disabled behoudt dezelfde afmetingen en heeft 40% dekking, is daadwerkelijk niet bedienbaar. Zie §9 voor feedback.

### 6.3 Invoervelden en selectie

Tekst, geld, select, datum, percentage, multiline, checkbox en gesegmenteerde keuze gebruiken gedeelde componentstijlen. Standaard enkelregelig veld is circa 50 px hoog (16 px tekst × 1,5 + 24 px padding + 2 px rand), radius 8 px, 1 px functionele rand, secundair oppervlak. Labels boven het veld; placeholders secundaire tekst. Geldprefix € en percentagesuffix % zijn visuele eenheden, geen verplicht getypte tekens. Multiline groeit of scrolt passend bij inhoud. Checkbox heeft visueel 20 px, met voldoende interactieruimte.

Focus: action-primary rand en 2 px zichtbare outline met offset 1 px. Ongeldig: danger-text rand, danger-bg en concrete foutmelding direct bij het veld. Geldig krijgt niet standaard groen. Disabled 40% dekking. Gesegmenteerde selectie gebruikt selection-bg en actie-/tekstkleuren.

### 6.4 Progressie en statussen

Progressiebalken: 4 px compact, 8 px standaard, 12 px prominent, radius 4 px, track surface-accent. Gebruik success-graphic, warning-graphic of danger-graphic volgens bestaande statuslogica. Visuele breedte begrensd tot 0–100%; toon het echte percentage en bedragen, ook boven 100%. Geen gradient of schaduw. Een spaardoel met lage voortgang is niet automatisch negatief.

Technische status: stip 8 px, tekst met gap 8 px. Financiële statuspill: horizontale padding 8 px, verticale padding 4 px, volledige radius; tekst en achtergrond volgens status. Status altijd ook met tekst of begrijpelijk symbool. Waarschuwingen benoemen het probleem, het gevolg en indien mogelijk een concrete oplossing.

### 6.5 Header en navigatie

Header blijft stabiel, bovenaan; geen schaduw, 1 px standaard onderrand. Origineel logo links, maandselector rechts op dezelfde regel. Verbindingsstatus onder de merknaam (gap 4 px). Beeldmerk 32×32 mobiel, 40×40 desktop, gap met woordmerk 8 px; beoogde woordmerkmaat 24/30 px zonder vervorming van origineel. Maandselector minimaal 44 px hoog. Header horizontale padding volgt schermmarge, verticaal 12/16 px. Laat bij weinig ruimte een compact maandlabel toe zonder informatieverlies of onbereikbare selector.

Desktop: sidebar 200 px, padding 12 px, item minimaal 44 px hoog, icoon 24 px, label 14 px, gap icoon/tekst 12 px, tussen items 8 px. Actieve selectie met selection-bg. Mobiel/tablet: items altijd horizontaal naast elkaar; iconen 24 px, labels 12 px, gap 4 px. Android: vlakke volle onderbalk, pill alleen achter actieve icoon (richtmaat 64×32). iOS: native-achtige zwevende afgeronde tabbar met pill achter icoon én label, subtiele translucentie en floating-schaduw. Gebruik één navigatiecomponent en dezelfde routes; platformstijl verandert geen functionaliteit. Dit is een PWA-weergave, geen echte native tabbar. Richtmaat Android-balk 72 px exclusief safe-area, item minimaal 56 px hoog; iOS-item circa 54 px. Exacte platformmaten en detectie zijn nog niet gevalideerd. Geen nagemaakte systeemgesturebalk.

Header, navigatie en FAB blijven stabiel tijdens scrollen en paginaovergangen. FAB 12 px rechts en 12 px boven navigatie, inclusief eventuele zwevende iOS-balk en safe-area. Reserveer ruimte zodat geen inhoud achter vaste bediening verdwijnt.

### 6.6 Modals, dropdowns en meldingen

Mobiele formulieren: bottom sheet; desktop: gecentreerde modal. Bevestigingsdialoog op alle schermen gecentreerd. Modal maximaal 480 px breed, padding 20/24 px, radius 16 px en modal-schaduw. Overlay primaire tekstkleur met 40% dekking. Lange formulieren scrollen intern; titel en acties blijven bereikbaar. Toetsenbord en safe-area respecteren. Geen verlies van niet-opgeslagen invoer door buitenklik. Geen gestapelde modals behalve noodzakelijke bevestiging. Focusbeheer en terugkeer naar de trigger na sluiten. Houd toetsenbordfocus binnen de geopende modal (Tab en Shift+Tab); Escape sluit via dezelfde veilige sluitroute als de sluitknop, met behoud van bescherming van niet-opgeslagen invoer.

Dropdown: verankerd aan trigger, geen backdrop, radius 12 px, floating-schaduw; maandselector volgt dezelfde regel. Toast: onderaan mobiel (boven navigatie/FAB), rechtsonder desktop, radius 12 px, floating-schaduw. Succesmelding circa 4 s zichtbaar; belangrijke fouten blijven beschikbaar tot opgelost. Gebruik statuskleuren en duidelijke tekst. Sluiten en openen volgens §9.

## 7. Merkidentiteit en iconografie

Origineel aangeleverd Finize-logo: gestileerde F, grafiek en stijgende pijl, saliegroen, terracotta, beige, lichtblauw en donkerblauw; woordmerk met gekleurde i-stippen. Behoud originele vormen, kleuren en verhoudingen. Header gebruikt beeldmerk naast woordmerk, geen nieuw nagetekend logo. Merkidentiteit is uitzondering op interfacepalet en Inter-typografie. De aangeleverde logoafbeelding is de visuele referentie; een productiegeschikt transparant SVG-bestand is nog niet vastgesteld.

Functionele iconen en navigatie: outline. Financiële functies, budgetten en spaardoelen: duotone (lijn plus subtiele vulling). Eén centrale lokale SVG-bibliotheek, 24×24 viewBox, stroke 1,75, ronde caps en joins. Geen emoji's of runtime externe iconendownloads. Dezelfde functie gebruikt overal hetzelfde symbool, met passende outline/duotone-variant.

| Icoonmaat | Functie |
|---|---|
| 16 px | Kleine pijlen, informatie, details |
| 20 px | Acties, knoppen, instellingen |
| 24 px | Navigatie en financiële categorieën |
| 32 px | Uitgelichte iconen en empty states |

Categoriecontainer 40×40 px, radius 8 px, icoon 24 px, padding 8 px. Functionele iconen standaard zonder achtergrond; primair text-primary, secundair text-secondary, actief action-primary, destructief danger-text, waarschuwing warning-text, info info-text. Categoriekleur blijft gelijk bij veranderende financiële status. Rood/oranje bij voorkeur functionele waarschuwingen; goedgekeurde oranje categorie-iconen blijven decoratief en worden niet als status gebruikt.

### 7.1 Vaste symboolmapping

De namen hieronder zijn semantische iconenreferenties (Lucide-achtige namen), geen verplichting om een specifieke externe library toe te voegen.

| Functie | Symbool |
|---|---|
| Dashboard | layout-dashboard |
| Samen / gezamenlijk | users |
| Persoonlijk | user |
| Spaardoelen | target |
| Toevoegen | plus |
| Bewerken | pencil |
| Verwijderen | trash-2 |
| Sluiten | x |
| Instellingen | settings |
| Meer opties | ellipsis |
| Synchroniseren | refresh-cw |
| Zoeken | search |
| Filteren | list-filter |
| Sorteren | arrow-down-up |
| Exporteren (uit Finize) | upload / pijl omhoog uit tray |
| Importeren (naar Finize) | download / pijl omlaag in tray |
| Datum | calendar-days |
| Uitklappen | chevron-down |
| Informatie | info |
| Bevestigen | check |

| Financiële functie | Symbool | Icoonkleur | Achtergrond |
|---|---|---|---|
| Banksaldo | wallet | action-primary | selection-bg |
| Buffer | shield-check | info-text | info-bg |
| Veilig te sparen | piggy-bank | success-text | success-bg |
| Inkomsten | arrow-down-left | action-primary | selection-bg |
| Uitgaven | arrow-up-right | text-primary | surface-accent |
| Transacties | receipt | info-text | info-bg |
| Vaste lasten | calendar-clock | warning-text | warning-bg |
| Budgetten | chart-pie | accent-purple | surface-secondary |
| Komende betalingen | calendar-check | info-text | info-bg |
| Bankrekening | landmark | action-primary | selection-bg |
| Beleggen | chart-no-axes-combined | accent-teal | surface-secondary |
| Spaardoelen | target | action-primary | selection-bg |

| Budgetcategorie | Symbool | Icoonkleur | Achtergrond |
|---|---|---|---|
| Boodschappen | shopping-cart | action-primary | selection-bg |
| Wonen | house | accent-terracotta | surface-secondary |
| Vervoer | car | info-text | info-bg |
| Uit eten | utensils | warning-text | warning-bg |
| Winkelen | shopping-bag | accent-purple | surface-secondary |
| Gezondheid | heart-pulse | accent-teal | surface-secondary |
| Vakantie | plane | info-text | info-bg |
| Huisdieren | paw-print | warning-text | warning-bg |
| Sport | dumbbell | action-primary | selection-bg |
| Vrije tijd | gamepad-2 | accent-purple | surface-secondary |
| Cadeaus | gift | accent-terracotta | surface-secondary |
| Abonnementen | smartphone | info-text | info-bg |
| Opleiding | graduation-cap | accent-teal | surface-secondary |
| Energie | zap | warning-text | warning-bg |
| Verzekeringen | shield | info-text | info-bg |
| Overig | layers | text-secondary | surface-accent |

Eigen budgetten en spaardoelen: goedgekeurd ontwerp voor icoon- en kleurkeuze uit centrale bibliotheek, inclusief preview. Kies uit bestaande paletcombinaties (groen, blauw, oranje, paars, terracotta, petrol, neutraal). Voeg geen willekeurige kleuren toe. De selector is een goedgekeurd ontwerp; de opslagfunctionaliteit is nog niet technisch beoordeeld.

## 8. Responsive design

| Viewport in CSS-px | Indeling | Navigatie |
|---|---|---|
| <768 | Mobiel | Onderbalk |
| 768–1023 | Tablet | Onderbalk |
| ≥1024 | Desktop | Sidebar |

Viewportbreedte bepaalt indeling, niet apparaatnaam. Gebruik mobiel als basis; tablet gebruikt de mobiele typografie en waar passend ruimere tabletmarges/gaps. Desktoptypografie vanaf 1024 px. Tabletcomponenten gebruiken mobiele maten tenzij ruimte of de expliciete tabel anders bepaalt; dit is een implementatiedefault, geen afzonderlijk goedgekeurde maatvoering.

Normale kaarten: mobiel één kolom; tablet/desktop maximaal twee naast elkaar als ze passen. Layoutvarianten volledige breedte, 50/50 en 66/33. Standaardkaart bij meerdere kolommen minimaal 320 px; KPI-kaart minimaal 140 px. KPI-grid 1, 2 of 4 kolommen afhankelijk van ruimte en inhoud (mobiel maximaal 2). Bij onvoldoende ruimte stapelen, ook wanneer een 66/33-verdeling de minimummaat zou schenden. Maximale inhoudsbreedte 1440 px, gecentreerd binnen ruimte naast sidebar, exclusief sidebar. Geen onnodig uitgerekte kaarten.

Lange bedragen volledig tonen, niet afkappen, afronden of willekeurig verkleinen. Herindelen naar één kolom als nodig; bij uitzonderlijk grote bedragen toegankelijke regelterugloop zonder verlies van cijfers. Transactienamen/omschrijving mogen ellipsis krijgen; datum en bedrag blijven zichtbaar, volledige informatie via details. Titels lopen door. Grotere systeemtekst en zoom respecteren; kaarten groeien mee. Geen horizontale pagina-scroll of rotatie-/zoomblokkade. Grafieken tonen zo nodig minder aslabels, geen kleinere tekst. Toetsenbord: bottom sheet past aan resterende hoogte aan, velden en knoppen bereikbaar, inhoud scrolt intern. Safe-area respecteren. Wisselen van viewport of rotatie reset geen maand, tab of invoer.

## 9. Animaties en interacties

**Standaardcurve: CSS `ease-in-out`**. Dit vervangt alle eerder voorgestelde ease-out/ease-in-curves. Animaties registreren de actie direct, veroorzaken geen kunstmatige wachttijd en blokkeren bediening niet.

| Interactie | Duur | Beweging |
|---|---:|---|
| Knopfeedback | 400 ms totaal | 100% → 97% in 160 ms, terug in 240 ms |
| Hover / kleurverandering | 200 ms | Kleurinterpolatie |
| Schakelaar / selectie | 300 ms | Indicator verschuift |
| Navigatie-indicator | 300 ms | Pill verschuift, platformstijl behouden |
| Uitklappijltje | 300 ms | Rotatie 180° |
| Uitklapbare kaart | 400 ms | Hoogte en opacity |
| Progressiebalk | 500 ms | Naar nieuwe waarde |
| Modal / bottom sheet openen | 500 ms | Modal schaal 92→100% + fade; sheet schuift omhoog |
| Modal / bottom sheet sluiten | 350 ms | Omgekeerde beweging |
| Dropdown openen / sluiten | 350 / 250 ms | Subtiele schaal/slide + fade vanuit trigger |
| Toast openen / sluiten | 400 / 300 ms | Fade en subtiele verplaatsing |
| Backdrop openen / sluiten | 400 / 300 ms | Opacity |
| Tabblad wisselen | 400 ms | Fade + horizontaal 12 px, richting volgens tabvolgorde |
| Maand wisselen | 400 ms | Fade + verticaal 8 px, header blijft staan |
| Financieel bedrag wijzigen | 300 ms | Subtiele fade (35→100% opacity in demo); juiste waarde onmiddellijk |
| Lijstitem toevoegen / verwijderen | 400 ms | Hoogte en opacity |

Sluit- en backdrop-tijden zijn eerder voorgestelde vaste implementatiewaarden; geen nieuwe afwijkende curves. Centrale duurwaarden: 100, 200, 300, 400, 500 ms; aanvullende 250, 350 ms voor overlays en 160/240 ms voor knopfasen. 100 ms blijft beschikbare duurwaarde, niet meer de standaardknopfeedback. Dezelfde animatietijden gelden op alle tabbladen.

Geen bounce, telleranimaties van geld, staggered binnenvliegende kaarten, scrollanimaties, bewegende achtergronden, knipperende waarschuwingen of volledige herlaadanimatie bij kleine mutaties. Header, navigatie en FAB blijven stabiel; alleen gewijzigde onderdelen animeren. Gebruik transform/opacity waar passend, layoutanimatie alleen waar hoogte daadwerkelijk verandert. Respecteer `prefers-reduced-motion`: schakel niet-essentiële beweging uit, behoud onmiddellijke correcte eindtoestand. Bij snelle herhaalde handelingen blijft de interface responsief en toont deze de actuele toestand. Succesfeedback verschijnt alleen na succesvolle opslag.
