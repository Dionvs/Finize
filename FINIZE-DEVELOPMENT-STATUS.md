# Finize ontwikkelstatus

Bijgewerkt op 5 december 2026.

| Onderdeel | Stand |
| --- | --- |
| Productie | V118-r54, commit `874cc90b84680dbfd42e0e560e5da1015348b800` op GitHub `main` en release `118-r54` op GitHub Pages |
| Herstelpunt | `backup/v118-r52-before-r54-20261201` voor r52. De r54-productiecommit is het uitgangspunt van de ontwikkelbranch. |
| Ontwikkelbranch | `codex/r55-sync-recovery` |
| Releasekandidaat | `0b0e164ef2a1884aea0a36c9a2d05467fbfcf520` |
| Laatste ontwikkelcommit vóór dit overdrachtsverslag | `d9695201d114b000dbb22124d6a8881d33d99a4f`. Dit wijzigt uitsluitend een testfixture ten opzichte van de gevalideerde runtime. |
| Afgerond | Traject A. Onderzoek, synchronisatieherstel, gerichte acceptatie, regressievalidatie en releaseadvies. |
| Openstaand | Expliciet besluit over merge en publicatie. V119-P1 t/m P7 wachten op afzonderlijke goedkeuring nadat r55 stabiel is. |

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
