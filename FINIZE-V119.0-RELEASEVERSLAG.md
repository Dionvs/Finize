# Finize V119.0 — releaseverslag

V119.0 is op 7 december 2026 gepubliceerd en in productie geverifieerd. De Pages-build serveert commit 2759947d4cf60d78ca97aaf48109ef175135c0a0 met Git-tag v119.0. De gevalideerde kandidaat in pull request 26 was df21f7285a599bdb3a7ef86dcdfdcf783b9805c6.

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

Per boek is precies één canonieke maandgrensobservatie toegevoegd met een deterministische operatie-ID. De bestaande financiële schrijver bevestigde beide lokale ontvangstbewijzen. De volledige SHA kwam overeen met de vervolgens geactiveerde en opnieuw gelezen cloudgeneratie. De boekrevisies gingen van 5824 naar 5825 en van 5878 naar 5879. Een tweede uitvoering liet beide revisies intact. De eerdere imports, banktransacties en observaties zijn behouden. Er is geen extra bankophaling gestart.

## Releasecontrole

- Reproduceerbare build met het nieuwe cachekenmerk. Testhelpers vergelijken de feitelijke HTML- en workermarker en ondersteunen zowel de bestaande r-reeks als de nieuwe versienaam.
- 1.419 Node-tests op de kandidaat geslaagd. De eerste controle vond oude versiepatronen in zeven testgevallen en een verouderde statische vergelijking voor serialisatie uit P2.1. Die testverwachtingen zijn aangepast met behoud van hun inhoudelijke controles.
- De brede browserreeks op de eerste releasekandidaat telde 632 geslaagde, 49 mislukte en 6 overgeslagen gevallen. De hertests gebruiken de werkelijke maandkiezer of zetten de maandvoorkeur vóór opstart. De opslagproef wacht op dezelfde duurzame schrijfactie die zij controleert. De rekeningfixture levert nu een banksaldo met bron en tijdstip.
- Gerichte releasecorrecties. Het rekeningformulier en de import gebruiken de actieve maandvoorkeur. De regressiecontrole controleert het behoud van juli en de apart opgeslagen waarde voor augustus. Het geopende banksaldopaneel actualiseert bedrag, type en ophaaltijdstip samen vanuit de nieuwste geldige bankwaarneming.
- De bekende dubbele salarisimportmelding blijft open. De afzonderlijke financiële proef bevestigde vijf bankbronnen, vijf effecten en dezelfde stand op het tweede apparaat.
- De r56→119.0-proef in Chromium controleerde behoud van IndexedDB, uitstaande operatie, ontvangstbewijs, overname van de nieuwe service worker en offline heropening. De gesimuleerde herstelproef met Firestore controleerde duurzame lokale opslag, cloudbevestiging, afwijzing van een verouderde schrijver en herhaalbaarheid.
- Opstart en duurzame reguliere wijzigingen gebruiken nog de bestaande volledige financiële routes. De structurele verbetering en gepaarde schaalmetingen horen bij P4.1 en P4.2.


## Actieve productie

| Onderdeel | Effectief resultaat |
| --- | --- |
| Frontend | Commit 2759947d4cf60d78ca97aaf48109ef175135c0a0, Pages-run 47784793283 |
| PWA | Marker 119.0, actieve controller en cache finize-v119.0 |
| Bank-HTTP | enablebanking-00016-hec, Node.js 22, actief met al het verkeer |
| Geplande bankfunctie | scheduledbanksync-00004-teg, Node.js 22, actief met al het verkeer |
| Scheduler | Eén bestaande job finize-bank-sync. 1 0 * * * in Europe/Amsterdam, doel en OIDC-audience ongewijzigd |

De geserveerde HTML, JavaScript, CSS, service worker en manifest kwamen qua bestandshash overeen met Git. Chromium opende de aanmeldpagina zonder scriptfouten. Vijf niet-aangemelde controles van de bestaande en nieuwe bankroutes gaven HTTP 401 terug, zonder providerverzoek. De actieve bronobjecten van beide functies kwamen qua grootte en checksum overeen met het geteste bronarchief. De functies behielden hun runtimeconfiguratie en verwijzingen naar secretversies.

De echte boekgegevens zijn alleen voor het goedgekeurde herstel geverifieerd. Er is geen aangemelde productieproef met gebruikershandelingen uitgevoerd. Huishoudisolatie, twee apparaten, uitstaande lokale operaties, conflicten, offline herstart, bankbatches en autorisatie met synthetische accounts zijn lokaal of in emulators getest. De eerste reguliere geplande bankrun op deze revisie was bij de productiecontrole nog niet uitgevoerd.

Op de uiteindelijke kandidaat slaagden 48 gerichte browsertests en 57 rooktests. GitHub Actions bevestigde de reproduceerbare build, Node-suite, bank-HTTP-test en browserrooktests. Tijdens de eerste poging voor de bronupload wees Google een onjuiste ondertekende uploadheader af. Na aansluiting op het bestaande Firebase-uploadcontract slaagde de upload. De frontendpublicatie volgde na verificatie van beide Functions-revisies.

## Terugrol

1. Zet voor een frontendregressie de release-merge gecontroleerd terug met een revert van pull request 26. Gebruik backup/v118-r56-before-v119-0 om te vergelijken. Controleer de geserveerde bestanden, worker finize-v118-r56 en de bestaande aanmeldroute.
2. Bij een backendregressie kan de frontend eerst terug naar r56 terwijl de compatibele bankroutes beschikbaar blijven. Zet daarna alleen de getroffen bronversie terug met behoud van configuratie. De oorspronkelijke bronobjectgeneraties zijn 1796070252106995 voor enableBanking en 1796070872685802 voor scheduledBankSync in de bestaande Functions-bronbucket van europe-west4. Controleer het werkelijke verkeer en de ongewijzigde scheduler.
3. Behoud alle lokale en cloudgegevens, inclusief uitstaande operaties en de herstelde observaties. Wacht bij een conflict op het bestaande opslag- en synchronisatiebewijs. Een frontend- of backendterugrol vraagt geen terugrol van de financiële boekrevisies.

[Pages-uitrol](https://github.com/Dionvs/Finize/actions/runs/47784793283) · [Releasecontroles](https://github.com/Dionvs/Finize/actions/runs/47783979138)
