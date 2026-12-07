# Finize V119-roadmap

| Fase | Stand en resultaat | Toets voor vervolg |
| --- | --- | --- |
| P1 Architectuuraudit | Goedgekeurd. Nulmeting op V118-r56 en grenzen van het lokale en cloudcontract vastgelegd. | Gebruik dezelfde methodiek en onderscheid eerder bewijs van nieuwe metingen. |
| P2 Lokale opslag en synchronisatie | Opgeleverd. Maand- en tabvoorkeuren, beperkte headcontroles, hergebruik van de geverifieerde basis en gebundelde cloudpublicatie met individuele operatiebewijzen. | Behoud compatibiliteit met r56 en openstaande lokale operaties. |
| P2.1 Opslagmeting | Geaccepteerd als tussenstap. Minder kopieën, met 18.023 IndexedDB-reads bij heropening, 3.503 bij één wijziging en 2.099 recordvergelijkingen voor twee wijzigingen. | Dezelfde kosten verder terugbrengen heeft lagere prioriteit dan bronwerk vermijden. Zie [P2.1-eindrapport](FINIZE-V119-P2.1-EINDRAPPORT.md). |
| P3 Bankarchitectuur | Aparte ontwikkelbranch. Voorrang voor bankobservaties, duurzaam slotbewijs en gebundelde import met individuele ontvangstbewijzen. | Zie [P3-eindrapport](FINIZE-V119-P3-EINDRAPPORT.md) voor de kandidaat, November en de resterende bewijsgrenzen. |
| V119.0 Release | Op 7 december 2026 gepubliceerd met P1 tot en met P3. Frontend, bankrevisies en scheduler geverifieerd. Beide novemberstanden hersteld. | [Releaseverslag](FINIZE-V119.0-RELEASEVERSLAG.md). |
| P4.1 Maandprojecties en gerichte reads | Lokaal zijn de duurzame projecties, gerichte heropening en exacte cloudmanifestcontrole bewezen. Zie het [P4.1-rapport](FINIZE-V119-P4.1-EINDRAPPORT.md). | Geldige projectie bij heropening zonder volledige historische laadgang. Controleer volledigheid van relevante bronnen en financiële pariteit. |
| P4.2 Getypeerde financiële operaties | [Implementatieplan gereed](FINIZE-V119-P4.2-IMPLEMENTATIEPLAN.md). Uitvoering vereist afzonderlijk akkoord. | Een begrensde handmatige uitgave duurzaam verwerken met behoud van integriteit, chronologie, CAS, receipt en cloudbasis. Breid uit na bewijs. |
| P4.3 Lokaal integriteitscontract | Voorwaardelijk onderzoek. | Alleen bij aantoonbaar resterende schaalgrens na P4.1 en P4.2. Nieuwe integriteitsroot, formaat en migratie vragen afzonderlijk akkoord en een bewezen terugrol. |
| P5 Interface en navigatie | Gepland. | Controleer behoud van tab, maand, rekening, scroll, dialoogvensters en bedragen bij gerichte updates. Toon de actualisatiestatus zolang de zichtbare projectie van oudere gegevens afhangt. |
| P6 Vereenvoudiging | Gepland. | Verwijder bewezen redundante routes nadat compatibiliteit, herstel en rollback zijn aangetoond. |
| P7 Integrale acceptatie en releasebesluit | Gepland. | Vergelijk actuele kandidaat, P2.1 en waar relevant r56 op financiële resultaten, schaal, fysieke apparaten, herstel, twee accounts en browsers. Merge en publicatie vereisen expliciet akkoord. |

De administratie en haar integriteitsbewijzen blijven lokaal duurzaam. Normaal gebruik leest een gevalideerd resultaat en de kleinste bewezen werkset voor de gekozen handeling. Reken meermaandse resultaten bij door de daadwerkelijk geraakte afhankelijkheden te volgen. Volledige laadgangen horen bij expliciete exports, migratie en gecontroleerd herstel, of een tijdelijke verifieerbare terugval tijdens de overgang. Het bestaande cloudcontract is het uitgangspunt.

## Schaalacceptatie

Meet bij 100, 1.000, 5.000 en 10.000 bankbronnen met meerdere rekeningen, historische maanden, openstaande operaties en realistische overlappende imports. Gebruik dezelfde fixture, browserinstellingen, klok en koude of warme uitgangstoestand per vergelijking. Leg tijd, IndexedDB-reads, geladen en gecontroleerde records, volledige serialisaties en reconstructies, berekeningen, geraakte projecties, renders, cloudpublicaties en taken vanaf 50 ms vast. De verwerking van een eenvoudige handeling hoort beperkt te blijven tot haar gegevens en afhankelijkheden wanneer de historische administratie groeit.

| Gebruikershandeling | Streefwaarde |
| --- | ---: |
| Warme heropening bruikbaar | ≤ 1 s |
| Dashboardresultaten zichtbaar | ≤ 1 s |
| Tabwissel | ≤ 150 ms |
| Maandwissel | ≤ 300 ms |
| Transactie openen | ≤ 150 ms |
| Normale lokale wijziging duurzaam | ≤ 300 ms |
| Achtergrondwerk | Geen merkbare blokkade van normale bediening |

[Technische voorbereiding P4.1 en P4.2](docs/FINIZE-V119-P4-VOORBEREIDING.md)
