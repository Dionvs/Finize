# Finize V119.0 — releaseverslag

Status van deze kandidaat: releasecontrole loopt. P4.1 begint na de productiecontrole.

## Uitgangspunt en herstelpunt

GitHub-main en de succesvolle Pages-build wezen vooraf naar `d0320d8063727cb686a10020fd04ca402a686171`. De werkelijk geserveerde marker was `118-r56` en de service worker gebruikte `finize-v118-r56`. Git-herstelpunt `backup/v118-r56-before-v119-0`. De release bevat P2, P2.1 en P3 vanaf `1fa5254`. De nieuwe inline marker is `119.0` en de cache heet `finize-v119.0`.

| Productie vooraf | Vastgesteld |
| --- | --- |
| Handmatige bankroute | `enablebanking-00015-wok`, Node.js 22, actief |
| Geplande bankroute | `scheduledbanksync-00003-joz`, Node.js 22, actief |
| Scheduler | Eén relevante job, actief, `1 0 * * *` in Europe/Amsterdam, OIDC-audience komt overeen met het Cloud Run-doel |
| Backendterugrol | Oorspronkelijke bronobjectgeneraties voor beide Functions zijn toegankelijk en hun checksums zijn geregistreerd in de lokale releasecontrole |

De volgorde is de bank-HTTP-functie, de bestaande geplande functie en daarna de frontend. De Functions worden op broncode bijgewerkt met behoud van de bestaande configuratie. De oudere client houdt de bestaande HTTP-contracten. R56 blijft het frontendherstelpunt. Laat bij herstel bestaande IndexedDB, localStorage, operatiebewijzen, bankinbox, saldoherkomst, importjournaal en outbox intact.

## Historische spaarruimte en november

Beide oorspronkelijke XPCD-waarnemingen van slot `2026-12-01T0001` zijn opnieuw geverifieerd met compact bronbewijs, run-ID, fysieke rekeningbinding, ontvangen tijdstip en overeenkomst met de huidige canonieke observaties. De live observaties misten bij controle de slotverwijzing.

Bij geen van beide boeken is in de actieve geverifieerde administratie een vastgelegde novemberafsluiting met het vereiste decemberbedrag aangetroffen. De generatie-inventaris bevat oudere en latere boekstanden, zonder aantoonbaar vastgelegde planbasis bij de afsluiting. De release toont een bewezen historisch banksaldo als afzonderlijk resultaat. Historische spaarruimte blijft onbekend zonder de oorspronkelijke planbasis. De duurzame vastlegging van beide inputs met de bestaande rekenformule is als expliciet onderdeel van P4.1 voorbereid.

De bankbroncontrole was alleen-lezen. De uitvoering van het afzonderlijk goedgekeurde append-only herstel staat nog open.

## Releasecontrole

- Reproduceerbare build met het nieuwe cachekenmerk. Testhelpers vergelijken de feitelijke HTML- en workermarker en ondersteunen zowel de bestaande r-reeks als de nieuwe versienaam.
- 1.419 Node-tests op de kandidaat geslaagd. De eerste controle vond oude versiepatronen in zeven testgevallen en een verouderde statische vergelijking voor serialisatie uit P2.1. Die testverwachtingen zijn aangepast met behoud van hun inhoudelijke controles.
- De lopende releasecontrole en productie-uitkomsten worden na verificatie toegevoegd.
