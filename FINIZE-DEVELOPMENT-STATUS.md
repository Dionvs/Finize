# Finize ontwikkelstatus

Bijgewerkt op 6 december 2026.

| Onderdeel | Stand |
| --- | --- |
| GitHub-main en productie | V118-r56, d0320d8063727cb686a10020fd04ca402a686171. GitHub-main aan het begin van P2 gecontroleerd. De P1-audit verifieerde Pages-run 47631093176 en de geserveerde bestanden. |
| V119-P1 | Beoordeeld en door de eigenaar goedgekeurd. De audit, nulmeting, architectuurbesluiten en het implementatieplan staan in de lokale P1-auditmap. |
| V119-P2 | Afzonderlijk goedgekeurd. Uitvoering in geïsoleerde worktree op codex/finize-v119-p2. Eerste browserproeven geslaagd. Schaalproef en integrale validatie lopen. |
| V119-P3 tot en met P7 | Wachten elk op afzonderlijk akkoord. |

## Onderzoek en voortgang

- Hergebruikt uit P1: actuele brontopologie, r56-meetprofiel, transactiefixtures en SDK-proeven. De P1-resultaten dienen als nulmeting.
- Maand/tab zijn voorkeuren per gebruiker en boek. De maandkiezer opent een reeds beschikbare maand rechtstreeks. Financiële inkomenoverrides materialiseren pas bij de betreffende opslagactie.
- Basiscontrole van de standaardcommit leest kleine headvelden binnen de bestaande IndexedDB-transactie. Een passende geverifieerde werkset kan zonder reconstructie worden hergebruikt. Lokale en cloud-SHA, compare-and-set, importjournalen en individuele receipts blijven gehandhaafd.
- De reguliere publicatie controleert de bestaande outbox en accepteert herhaling van exact dezelfde generatiepointer zonder nieuwe hydratatie. De P3-importvolgorde blijft behouden.
- Eerste bewijs: 31 browserscenario’s voor dashboardmaanden, historie, scope en lokale opslag. Daarnaast 13 syncproeven inclusief één gecontroleerde generatie voor vijf duurzame operaties, vijf behouden receipts en geen publicatie bij lege drain of maandselectie.
- Volgende stap: schaalmeting afronden, financiële browserpariteit tegen r56 uitvoeren, integrale P2-regressies met Auth-/Firestore-emulators draaien en rapport opleveren.

## Historische r55-overdracht

## Gewijzigde bestanden

- `src/core/runtime.js` beslist bij de eerste serversnapshot of Finize kan hervatten, samenvoegen of een voorlopige lokale stand moet tonen.
- `src/storage/household-store.mjs` bewaart het bewijs van de cloudbasis, koppelt cloudbevestiging aan lokale operaties en legt een gekozen conflictuitkomst atomair vast met de nieuwe lokale stand.
- `src/storage/sync-protocol.mjs` gebruikt de bestaande driewegsmerge ook voor herstel en detecteert daarbij incompatibele wijzigingen.
- `src/import/runtime.js` gebruikt het bestaande conflictjournaal en biedt de herstelkeuze en export van beide versies.
- `app.js`, `index.html` en `service-worker.js` leveren de kandidaat met PWA-marker r55.
- `firebase.emulator.json`, `tests/browser/r55-sdk-recovery.spec.cjs`, `tests/browser/sync-hotfix-3.spec.cjs`, `tests/browser/personal-household.spec.cjs`, `tests/cloud-sync-protocol.test.cjs` en `tests/package5-sync.test.cjs` bevatten de geïsoleerde tests en testinstellingen. `PRODUCT.md`, `README.md` en `docs/FINIZE-TESTEN.md` beschrijven werking en uitvoering.

## Tests en fixtures

Syntax, CSS-controle, reproduceerbare build, 1.413 Node-tests, één backendtest, 42 Firestore-opslagproeven en vijf lokale bankretentieproeven zijn geslaagd. De brede browserreeks telde 673 geslaagde, drie mislukte en twee overgeslagen gevallen. De twee migratiegevallen slaagden na correctie van de SDK-testfixture. Beide overgeslagen V117-gevallen slaagden afzonderlijk met de historische shell. Alle acht nieuwe SDK-herstelproeven zijn geslaagd. De bekende salarisimportmelding blijft open. De financiële diagnose telt vijf bankbronnen en vijf financiële effecten, met dezelfde stand op de tweede client.

De SDK-tests gebruiken synthetische Auth-accounts, twee browserprofielen, een modern huishouden en de bestaande generatie- en chunkroute. De vaste Firebase 11.10.0-modules staan lokaal onder `.cache/r55-sdk/`. De testinstructies staan in [Finize lokaal en in CI testen](docs/FINIZE-TESTEN.md). De oudere r23-, r36-, r39- en r40-shells staan in `.cache/*-previous-shell`. De oorspronkelijke V117-shell staat in de eerdere auditcheckout onder `.cache/r54-release-restore/production-v117`. Testlogs en het browserresultaat in JSON staan onder `.cache/r55-sdk/`.

## Bekende beperkingen en vervolg

- Openstaande wijzigingen uit r54 kunnen een betrouwbare cloudbasis missen. In dat geval houdt r55 de lokale stand voorlopig en bewaart het de ontvangen cloudstand als herstelbewijs. Een exacte overeenkomst met een lokaal operatiebewijs kan wel aantonen dat de server de handeling al publiceerde.
- V118-r55 richt zich op koude heropening via de reguliere generatie- en chunkroute. De bestaande experimentele recordsynchronisatie valt buiten deze wijziging.
- De r54-aandachtspunten voor schaalbaarheid, de CSS-token `--line` en de soms ontbrekende salarisimportmelding blijven op de V119-roadmap staan.
- Volg het [afzonderlijke releaseadvies](docs/FINIZE-R55-RELEASEADVIES.md) voor de eerstvolgende stap.
