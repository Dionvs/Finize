# Finize

Finize is een persoonlijke budgetplanner voor gezamenlijke uitgaven, persoonlijke balans, transacties en spaardoelen.

Live app: https://dionvs.github.io/Finize/

De [productafspraken](PRODUCT.md), [ontwerpstandaard](DESIGN.md) en [werkwijze](AGENTS.md) hebben elk een eigen document. Volg de [testinstructies](docs/FINIZE-TESTEN.md) voor lokale controle en CI.

## Lokaal gebruiken

De app werkt rechtstreeks als statische webapp. Voor ontwikkeling:

```bash
pnpm install
pnpm run build
pnpm test
```

De actieve V119-runtime wordt reproduceerbaar gebouwd naar `app.js` en `app.css`. De releasepagina `index.html` bevat dezelfde JavaScript en CSS inline, zodat de statische app ook als één HTML-bestand werkt. De service worker bewaart de HTML-shell per release. Los JavaScript en CSS zijn builduitvoer en hoeven voor de inline release niet in de PWA-cache.

De maandrecap leest dezelfde transactieprojecties, historische planning en saldobewijzen als het dashboard. Het bijbehorende Inter-lettertype staat lokaal in `fonts/`, met de OFL-licentie.

Voor verstreken maanden leest het dashboard de maandafsluiting via de recap. Een ontbrekende afsluiting kan bij een volgende raadpleging opnieuw worden gecontroleerd. De recap controleert ook het planbewijs uit de bijbehorende actieve importversie. Bij herhaalde ontvangst kan Finize een ontbrekende koppeling herstellen zonder de transacties opnieuw te verwerken. Een reconstructie staat apart in `savingsEstimate` en overschrijft de historische spaarruimte nooit. De betalingslijst gebruikt de betaalstatus per termijn zonder de saldografiek of reserveringen te wijzigen.

De historische recap gebruikt waar beschikbaar de gecontroleerde doelinstellingen van de afsluiting. Anders gebruikt hij de beschikbare doelen en corrigeert hij hun saldo voor bekende latere mutaties. De verdeling is alleen-lezen en gebruikt uitsluitend de geselecteerde rekening.

De persoonlijke maandrecap telt ontvangen zakgeld en geboekte terugbetalingen mee. De uitsplitsing per spaardoel gebruikt dezelfde verwerkte boekingen als de spaartotalen. Geplande inleg telt niet mee.

De [technische documentatie voor automatische banksynchronisatie](docs/v118-automatische-banksynchronisatie.md) beschrijft de scheduler en voorwaarden voor activering. De [V119-roadmap](FINIZE-V119-ROADMAP.md) en het [P3-eindrapport](FINIZE-V119-P3-EINDRAPPORT.md) documenteren de voorrangsroute voor saldo-observaties, maandgrensbewijs en gebundelde ontvangstbevestiging.

## PWA installeren

- Android Chrome: open de app, gebruik het browsermenu en kies **Toevoegen aan startscherm**.
- iPhone Safari: open de app, tik op delen en kies **Zet op beginscherm**.

## Opslag

De mobiele werklijst voor onverwerkte transacties selecteert de open bank- en CSV-regels per rekening over de hele historie. Bij een gedeeltelijke cloudhistorie vraagt de app pas bij het openen van deze lijst de volledige historie op. Als die ontbreekt, vermeldt de lijst dat alleen geladen maanden zichtbaar zijn.

Bij nieuwe bank- en CSV-imports stelt `classifyOriginal` voor kaartuitgaven alleen een eerdere `processingDate` voor bij een maandgrens, maximaal zeven kalenderdagen vertraging en één herkenbaar veld Datum met geldig tijdstip en kaartkenmerk. Valutadatum en saldotekst zijn geen bewijs van een aankoopdatum. De administratieve lijst gebruikt voor openstaande bankregels de bankdatum en na controle de goedgekeurde verwerking. Bankbronnen, importidentiteit en bestaande goedkeuringen blijven behouden.

De rekeningwissel binnen één account gebruikt de bestaande opslag per administratie. Een voorbereide cloudpublicatie zonder importwijzigingen kan doorlopen met de oorspronkelijke documentreferentie en lokale opslag. Bij terugkeer wacht alleen de nieuwe cloudverbinding op die publicatie. Een mislukte upload blijft in de lokale wachtrij voor de volgende synchronisatie van die administratie. De app verbreekt de oude luisterverbinding, opent de gekozen administratie en koppelt de importopslag opnieuw. Bij een gewijzigde huishoudkoppeling start de sessie opnieuw.

Op mobiel krijgt de geverifieerde maandweergave bij een rekeningwissel maximaal 200 ms voorrang op het lezen van de volledige administratie. Zodra de controle klaar is, gaat het laden direct verder. Alleen de laatste tab- en rekeningkeuze mag de weergave vervangen. Voor persoonlijk zakgeld kan Finize de zojuist bevestigde huishoudstand hergebruiken als eigenaar, opslagcontext, inhoud en actuele opslagversie overeenkomen. Bij afwijkingen leest Finize de huishoudadministratie opnieuw. Dit voegt geen permanente kopie toe.

Gegevens worden lokaal opgeslagen in localStorage en IndexedDB. Als Firebase/Firestore is verbonden, kan de app synchroniseren tussen apparaten. De hoofdstate gebruikt schema v11 met een backwards-compatible migratie vanaf bestaande state, inclusief v9. De bestaande accountkoppelingen blijven hun oorspronkelijke opslagpaden gebruiken totdat een gecontroleerde migratie is geactiveerd. Nieuwe persoonlijke boeken krijgen Firestore-opslag onder `accounts/{uid}`. Gezamenlijke boeken gebruiken `householdBooks/{householdId}`. De lokale opslag is per persoonlijk account of huishouden gescheiden. ImportStore gebruikt vanaf P5 dezelfde stores met lokale huishoudenisolatie. Vaste lasten, budgetten en geplande inkomsten gebruiken één historische tijdlijn. Zie [Pakket 2](docs/package-2-planning-timeline.md) voor de v11-migratie en [Pakket 1](docs/package-1-data-foundation.md) voor het datamodelfundament.

Gewone wijzigingen en importcommits delen per geopende app dezelfde lokale commitvolgorde. De database bewaart de revisie, het operatiebewijs en de duurzame outbox. Netwerkverzoeken vinden buiten die volgorde plaats. Bij een eerder geverifieerd boek opent Finize de lokale administratie terwijl het de actuele cloudtoegang controleert.

Maand en tab blijven als voorkeur per gebruiker en boek op het apparaat bewaard. Een maandwissel schrijft geen financiële revisie. Geverifieerde lokale projecties van dashboard, maand, rekening, spaardoelen en transactiepagina’s worden hergebruikt zolang hun bronbasis geldig is. Heropening zonder passend bewijs, herstel en migratie controleren de gezaghebbende stand via de canonieke leesroute.

Een losstaande handmatige uitgave gebruikt een schrijfwerkset voor de betrokken transactieregel en financiële instellingen. De canonieke commit behoudt dezelfde SHA-256 over de volledige, geordende JSON-bytes. Een vervangbare cache bewaart daarvoor UTF-8-fragmenten. De gewijzigde records, financiële head, ontvangstbevestiging en outbox worden samen opgeslagen. De bestaande uitgebreide route behandelt wijzigingen met gekoppelde effecten of ontbrekend bewijs.

Bij gewone generatiepublicatie controleert Finize de duurzame outbox en het bijbehorende lokale operatiebewijs. Opeenvolgende lokale wijzigingen kunnen gezamenlijk worden gepubliceerd. Elk lokaal operatiebewijs blijft bewaard. Een exact bekende serverpointer wordt overgeslagen en onbekende generaties krijgen opnieuw de volledige integriteitscontrole.

De transactiesemantiek en source-verwerking gebruiken één gedeelde pure engine. Zie [Pakket 3](docs/package-3-transaction-engine.md) voor approval, splits, actuals, compatibility en testresultaten.

Importbatches ondersteunen individuele beoordeling, meerdere open batches, Terugtrekken, Herstellen en permanent Verwijderen. Cloudheaders en de financiële snapshot worden samen versiegecontroleerd gepubliceerd. Bij koude heropening vergelijkt Finize een openstaande lokale wijziging met de laatst bevestigde cloudbasis van dat boek. Een bewezen ongewijzigde basis laat Finize de synchronisatie hervatten. Bij een conflict of een ontbrekende basis blijven beide versies beschikbaar voor herstel en wordt de lokale stand als voorlopig getoond. Zie [Pakket 5](docs/package-5-import-lifecycle.md) voor het protocol, tests en resterende legacygrenzen. P4-actuals, prognose en volledig planningsgedreven zakgeld blijven dezelfde centrale engine gebruiken.

Gericht bankherstel gebruikt alleen een gecontroleerde lokale noodkopie van hetzelfde persoonlijke boek. Een geselecteerd JSON-bestand moet overeenkomen met zo’n lokale kopie. De verwijderregistratie blijft bestaan. De directe opvolger kan als nieuwe bankimport worden opgeslagen met dezelfde bankidentiteiten, transactieverwerkingen en gekoppelde spaarboekingen en overboekingsvoorstellen. De app controleert de lokale en cloudversie, maakt eerst een noodkopie en gebruikt de bestaande atomaire importopslag en synchronisatiewachtrij. Onvolledige historie, afwijkende versies en conflicterende koppelingen blokkeren dit herstel. De opslagstructuur blijft gelijk.
Na een volledige JSON-import controleert Finize bij een conflict ook de actuele serverversie en de afzonderlijke bankimport. De opvolger wordt met het originele verwijderbewijs, de financiële stand, de verzendwachtrij en de conflictkeuze in één IndexedDB-transactie vastgelegd. De cloudtransactie valideert de financiële basis en beide importversies opnieuw.
De conflictmelding opent rechtstreeks vanuit de statusbalk. Bij één compact-state-conflict leest Finize de volledige serverstand en controleert het de lokale noodkopieën van het actieve boek. De gebruiker kan de lokale stand, de serverstand of een geverifieerde kopie kiezen. Beide actuele standen worden eerst lokaal bewaard. Een gewijzigde serverversie, onverenigbare importversies of een andere administratie blokkeren de keuze. Afzonderlijke import- en rekeningconflicten behouden hun eigen beoordeling.
Bij een actieve lokale bankimport van direct vóór een bevestigde verwijdering controleert Finize de eigenaar, versie, bewerking, bankidentiteiten en oorspronkelijke bankregels. De schrijftransactie controleert opnieuw de lokale import en wachtrij voordat de verwijderregistratie en opvolger samen worden vastgelegd. Bij twee actieve imports controleert Finize de inhoud via de SHA-256 uit de serverheader.
Bij gelijke actieve importdetails die één versie achterlopen, vergelijkt Finize de importidentiteit, de oorspronkelijke bankregels en de servercontrolecode. Een nieuwe bewerking werkt de bestaande import bij vanuit de herstelde administratie. Alleen nieuwe onbeoordeelde bronnen kunnen worden toegevoegd. Een gewijzigde lokale basis of wachtrij blokkeert de lokale transactie. De cloudtransactie controleert de bevestigde basis opnieuw.


## Belangrijke bestanden

- `index.html`: actieve GitHub Pages-app.
- `app.js` en `app.css`: reproduceerbare runtime-uitvoer.
- `src/`: onderhoudbare modules en componentgerichte stijlbronnen.
- `service-worker.js` en `manifest.json`: PWA-bestanden.
- `firestore.rules`: toegangsregels voor de hoofdstate, imports en importchunks.
- `tests/`: financiële, opslag-, structuur- en browserregressies.
- `docs/v50-architecture.md`: oorspronkelijke architectuur en opslagverantwoordelijkheden; zie de pakketdocumenten voor latere uitbreidingen.
- `docs/package-1-data-foundation.md`: canoniek datamodel en migratiefundament, schema v10.
- `docs/package-2-planning-timeline.md`: historische planning, scenario-uitfasering en veilige schema-v11-migratie.
- `docs/package-3-transaction-engine.md`: canonieke transactiemotor, source-verwerking en resterende legacybeperking.
- `docs/package-4-savings-refunds-forecast.md`: definitieve savings/refunds/coverage en planninggedreven zakgeld.
- `docs/package-5-import-lifecycle.md`: CSV lifecycle, versiegebonden cloudopslag en expliciete conflictoplossing.
- `docs/package-6-functional-consolidation.md`: gedeelde manual flow, budgetcategoriebron, historische editors en P1–P5-regressies.
- `docs/package-7-release-audit.md`: eindaudit, bewezen contractbugfixes, volledige regressie en release-readiness; geen release uitgevoerd.
- `docs/CHANGELOG-HISTORISCH.md`: historische releasebeschrijvingen.

## Firestore-regels publiceren

Na een bewuste wijziging van `firestore.rules`:

```bash
firebase deploy --only firestore:rules
```

Publicatie van beveiligingsregels is een afzonderlijke actie; deze herstelronde wijzigt of publiceert geen regels.
