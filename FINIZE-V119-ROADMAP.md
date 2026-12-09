# Finize V119-roadmap

| Fase | Stand en resultaat | Toets voor vervolg |
| --- | --- | --- |
| P1 Architectuuraudit | Goedgekeurd. Nulmeting op V118-r56 en grenzen van het lokale en cloudcontract vastgelegd. | Gebruik dezelfde methodiek en onderscheid eerder bewijs van nieuwe metingen. |
| P2 Lokale opslag en synchronisatie | Opgeleverd. Maand- en tabvoorkeuren, beperkte headcontroles, hergebruik van de geverifieerde basis en gebundelde cloudpublicatie met individuele operatiebewijzen. | Behoud compatibiliteit met r56 en openstaande lokale operaties. |
| P2.1 Opslagmeting | Geaccepteerd als tussenstap. Minder kopieën, met 18.023 IndexedDB-reads bij heropening, 3.503 bij één wijziging en 2.099 recordvergelijkingen voor twee wijzigingen. | Dezelfde kosten verder terugbrengen heeft lagere prioriteit dan bronwerk vermijden. Zie [P2.1-eindrapport](FINIZE-V119-P2.1-EINDRAPPORT.md). |
| P3 Bankarchitectuur | Aparte ontwikkelbranch. Voorrang voor bankobservaties, duurzaam slotbewijs en gebundelde import met individuele ontvangstbewijzen. | Zie [P3-eindrapport](FINIZE-V119-P3-EINDRAPPORT.md) voor de kandidaat, November en de resterende bewijsgrenzen. |
| V119.0 Release | Op 7 december 2026 gepubliceerd met P1 tot en met P3. Frontend, bankrevisies en scheduler geverifieerd. Beide novemberstanden hersteld. | [Releaseverslag](FINIZE-V119.0-RELEASEVERSLAG.md). |
| P4.1 Maandprojecties en gerichte leesroutes | Afgerond in V119.1. | Behoud verifieerbare projecties, gerichte heropening, historische planvastlegging en financiële gelijkwaardigheid. |
| P4.2 Getypeerde financiële operaties | Afgerond in V119.1. | Behoud de gerichte schrijver voor handmatige uitgaven, de canonieke SHA-256, atomaire opslag en herstel via de outbox. |
| P4.3 Lokaal integriteitscontract | Uitgesteld. Alleen heroverwegen bij aantoonbare technische noodzaak. | Een nieuwe integriteitsroot, formaat of migratie vraagt afzonderlijk akkoord en een bewezen terugrol. |
| P5 Functionele interface en navigatie | Afgerond in V119.2. Finize bewaart de actieve weergave en conceptinvoer bij achtergrondwerk en markeert bedragen tijdens actualisatie. | Zie het [P5-eindrapport](FINIZE-DEVELOPMENT-STATUS.md#p5-eindrapport) voor de tests en warme metingen. Het visuele herontwerp en toepassing van DESIGN.md volgen een afzonderlijk traject. |
| P6 Codevereenvoudiging | Afgerond in V119.3. De oude importinterface, overbodige renderstappen en bijbehorende CSS zijn verwijderd. | Zie het [P6-eindrapport](FINIZE-V119-P6-EINDRAPPORT.md) voor de wijzigingen, behoud van compatibiliteit en warme prestatiemetingen. |
| P7 Integrale eindvalidatie | Technisch gevalideerd op `codex/finize-v119-p7`. Releaseadvies met expliciete aandachtspunten. | Zie het [P7-eindrapport](FINIZE-V119-P7-EINDRAPPORT.md) voor de financiële referenties, herstelproeven en metingen. De koude start bij 10.000 bronnen en fysieke mobiele PWA-acceptatie blijven aandachtspunten. |

De administratie en haar integriteitsbewijzen blijven lokaal duurzaam. Normaal gebruik leest een gevalideerd resultaat en de kleinste bewezen werkset voor de gekozen handeling. Reken meermaandse resultaten bij door de daadwerkelijk geraakte afhankelijkheden te volgen. Volledige laadgangen horen bij expliciete exports, migratie en gecontroleerd herstel, of een tijdelijke verifieerbare terugval tijdens de overgang. Het bestaande cloudcontract is het uitgangspunt.

V119.1 bundelt P4.1 en P4.2. Zie het [releaseverslag](FINIZE-V119.1-RELEASEVERSLAG.md) en de [ontwikkelstatus](FINIZE-DEVELOPMENT-STATUS.md).

## Schaalacceptatie

Meet bij 100, 1.000, 5.000 en 10.000 bankbronnen met meerdere rekeningen, historische maanden, openstaande operaties en realistische overlappende imports. Gebruik dezelfde fixture, browserinstellingen, klok en koude of warme uitgangstoestand per vergelijking. Leg tijd, IndexedDB-reads, geladen en gecontroleerde records, volledige serialisaties en reconstructies, berekeningen, geraakte projecties, renders, cloudpublicaties en taken vanaf 50 ms vast. De verwerking van een eenvoudige handeling hoort beperkt te blijven tot haar gegevens en afhankelijkheden wanneer de historische administratie groeit.

| Gebruikershandeling | Acceptatiegrens voor normale lokale bediening |
| --- | ---: |
| Warme heropening bruikbaar | ≤ 1 s |
| Dashboard herberekenen | ≤ 1 s |
| Tabwissel | ≤ 300 ms |
| Maandwissel | ≤ 500 ms |
| Transacties openen | ≤ 500 ms |
| Handmatige uitgave toevoegen, wijzigen of verwijderen | ≤ 1 s |
| Achtergrondwerk | Geen merkbare blokkade van normale bediening |

[Technische voorbereiding P4.1 en P4.2](docs/FINIZE-V119-P4-VOORBEREIDING.md)

Meet cloudpublicatie afzonderlijk van duurzame lokale opslag en de gereedheid van het financiële scherm. P7 mat bij 10.000 bronnen 12,68 s koud en 256–262 ms warm. Het volledig opnieuw openen van een groot boek zonder passend projectiebewijs blijft een aandachtspunt voor een volgende optimalisatie.
