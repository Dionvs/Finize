# Finize V119.1 — releaseverslag

V119.1 bundelt P4.1 en P4.2 vanaf lokale kandidaat `3d6c583`. De Git-tag `v119.1` identificeert de productiecommit. De actieve applicatie gebruikt marker `119.1` en cache `finize-v119.1`.

## Releasecontrole

- De gerichte releaseproef schakelde met dezelfde Chromium-opslag van de exacte V119.0-shell naar V119.1 en terug naar V119.0. Beide versies startten ook offline. Alle 258 fictieve transacties, de canonieke SHA-256 en de twee openstaande operaties met bijbehorende volgorde en ontvangstbewijzen bleven intact.
- Op V119.1 slaagden 41 gerichte Node-tests voor de bank-HTTP-laag, geplande banksynchronisatie, historische planvastlegging, importbewijzen en serviceworker. De build is reproduceerbaar en de syntax- en CSS-controles slagen met de bestaande waarschuwing voor `--line`.
- De 19 gerichte browserproeven voor bankimport, projecties, duurzaam schrijven en offline herladen slaagden. Twee gerichte proeven met Firebase Auth en Firestore-emulators bevestigden publicatie vanaf een warm dashboard en behoud van overlappende wijzigingen op twee apparaten na netwerkherstel.
- De eerdere synthetische financiële vergelijking is hergebruikt. V119.0, P4.1 en de gezamenlijke kandidaat gaven dezelfde bedragen tot op de cent, transactie-effecten en historische uitkomsten. De historische Firestore-proef bevestigde de oorspronkelijke generatie en huishoudcontext nadat beide waren gewijzigd. Zonder aantoonbare oorspronkelijke planbasis blijft historische spaarruimte onbekend. Zie het [gecombineerde rapport](FINIZE-V119-P4.1-P4.2-RAPPORT.md).

## Prestaties en aandachtspunten

Bij 10.000 fictieve bankbronnen duurde een warme start met bewezen projecties 491–538 ms, een tabwissel 124–129 ms, transacties openen 64–94 ms en een maandwissel 61–72 ms. Warme toevoeging, wijziging en verwijdering bereikten een financieel bijgewerkt scherm binnen 920 ms. Herbouw van het dashboard na een gerichte wijziging kostte 266–371 ms in de vervolgproeven. Cloudpublicatie op deze schaal kostte in de afzonderlijke emulatorproef 4,98–7,76 s.

De koude opstart zonder bewezen dashboardprojectie duurde eenmaal 26,17 s. Ook de gemeten koude tab en maandwissel lagen bij grote boeken boven de warme acceptatiegrens. De bekende dubbele salarisimportmelding blijft open. De eerder afzonderlijk gecontroleerde financiële uitkomst van de salarisimport bleef juist. P4.3 is uitgesteld. Zie de [roadmap en volgende fase](FINIZE-V119-ROADMAP.md).

## Publicatie en terugrol

- Frontend via de bestaande GitHub Pages-bron. De publicatiecontrole vergelijkt HTML, JavaScript, CSS, worker en manifest met de Git-tag, opent de aanmeldpagina en controleert de actieve worker.
- De geplande bankfunctie legt voortaan het oorspronkelijke planbewijs vast. De bank-HTTP-functie wordt bijgewerkt met de daarbij behorende backendbron. De bestaande scheduler, autorisatie, runtimeconfiguratie en Firestore-regels blijven leidend. De productiecontrole gebruikt openbare assets, functiemetadata en unauthenticated autorisatieproeven.
- Frontend terugrollen via een revert van de V119.1-releasemerge. Referentie is tag `v119.0` op `2759947d4cf60d78ca97aaf48109ef175135c0a0`. Bij een backendregressie kunnen de getroffen functies met dezelfde configuratie terug naar de geverifieerde V119.0-bronobjectgeneraties `1796633560300518` voor `enableBanking` en `1796633617765379` voor `scheduledBankSync`.
- Laat bij terugrol IndexedDB, back-ups, bankbewijzen, ontvangstbewijzen, cloudgeneraties en de outbox intact.
