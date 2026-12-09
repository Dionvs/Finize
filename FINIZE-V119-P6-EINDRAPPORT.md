# Finize V119 P6 — Eindrapport

9 december 2026 · Werkbranch `codex/finize-v119-p6` · Runtimecommit [`230e132`](https://github.com/Dionvs/Finize/commit/230e1327b51f5901bf6676441949a4eb51a64975).

## Uitgangspunt en onderzoek

GitHub `main` en tag `v119.2` wezen bij aanvang naar `382a0e4`. De GitHub Pages-workflow en regressieworkflow waren geslaagd. `index.html`, `app.js`, `app.css` en `service-worker.js` op Pages kwamen byte voor byte overeen met die commit. Dat bevestigt de publicatie van V119.2 inclusief P5. [Releasecommit](https://github.com/Dionvs/Finize/commit/382a0e465f8f922c9c489b3947830239a1416c75) · [Pages-implementatie](https://github.com/Dionvs/Finize/actions/runs/48357194314) · [Regressieworkflow](https://github.com/Dionvs/Finize/actions/runs/48357199963).

De statische JavaScript-scan telde 126 bestanden met 76 eerste signalen. De scan omvatte browserbron, Functions, beheer- en bouwscripts en de service worker. De importgraaf van de browserbundel is naast de broningangen voor Functions, de HTML-shell, tests en dynamische eventbindingen gelegd. De CSS-scan is getoetst aan de renderende code, dynamische klassen en de inline shell. Voor financiële rekenroutes, maand- en rekeningselectie, validatie, opslag, synchronisatie en projecties is bij kandidaten ook gecontroleerd of de bestaande routes verschillende garanties bieden.

De uitvoeringsvolgorde was dode functies, dubbele imports en financiële no-ops, gevolgd door oude render- en importbindingen en bijbehorende CSS. Bij de voornaamste risico’s zijn de gerichte proeven gekozen op de actuele routes voor bankimport, maand- en rekeningselectie, historische planning, spaardoelen, transacties en P5-actualisatie.

## Resultaat

| Onderdeel | Vereenvoudiging | Controle |
| --- | --- | --- |
| Bankimport en renders | De oude CSV-parser, renderer, knopbindingen en conceptvariabelen uit de kernruntime zijn verwijderd. De actieve importmodule bindt bediening bij het openen van het importpaneel. De oude renderwrapper deed na elke schermupdate een DOM-zoekactie naar een verdwenen afrekenkaart. Die wrapper en de installhook zijn verwijderd. | Actuele CSV- en bankimport, declaratieve schermacties, importhistorie, herhaalde renders en gescheiden rekeninghouders. |
| Spaardoelen | `renderMobileSpaardoelen` berekent elke groep eenmaal. Samenvatting en doellijst gebruiken dezelfde `items`. De mobiele rij wordt meteen met de gebruikte opmaak gemaakt. De uitwijkweergave krijgt het subdoelaccordeon rechtstreeks van `renderMobileGoalRow`. | Mobiel, tablet en desktop. Volgorde, maandinleg, beheer, subdoelen en voortgang. |
| Rekenen, selectie en import | Twee identieke inkomensoverrides en de ongebruikte dubbele transactieselectie zijn verwijderd. Een ongebruikte som bij terugbetalingen vervalt. De actieve boeking en haar validaties staan op dezelfde plek. Dubbele importverklaringen zijn samengevoegd. | Historische bedragen, boekingsmaanden, centprecisie, reconciliatie, bronlinks, budgetimpact en terugbetalingen. |
| Stijlen | 139 stijlregels en één leeg mediablok voor afgeschafte componenten zijn verwijderd. Het gaat om het oude jaaroverzicht, de oude vaste-lasteneditor, de CSV-invoer en de afrekenkaart. | CSS-parser en bestaande responsieve browserproeven. |

**Voorbeeld — berekening en render van een spaardoelengroep.** V119.2 berekende de groep voor de samenvatting, opnieuw voor de lijst en op mobiel opnieuw na een DOM-vervanging. P6 bewaart de eerste uitkomst en gebruikt die direct voor de juiste rij.

```js
// V119.2, twee van de drie berekeningen
const items = calcGroep(group.doelen, group.pot, TODAY);
// Later, in applyMobileSavingsDesign
calcGroep(goals, pot, TODAY).map(item => renderMobileVisualGoal(item, owner));

// P6, afgekort tot berekening en rij
items: calcGroep(goals, pot, TODAY)
group.items.map(item =>
  useMobileDesign ? renderMobileVisualGoal(item, group.key) : renderMobileGoalRow(item, group.key)
);
```

**Voorbeeld — achtergrondwerk bij renderen.** V119.2 overschreef `renderActiveTab` om na elke render via `queueMicrotask` een oude kaart te zoeken en zo nodig te verwijderen. In P6 wijst `window.renderActiveTab` direct naar de oorspronkelijke renderer. `openBankImportForOwner` voert `bindImportPanel(modal, root, owner)` uit zodra het huidige paneel wordt geopend.

### Bestanden en omvang

**32.992 → 31.574 regels productiebron** in 125 bestanden, een afname van 1.418 regels (4,3%). De telling omvat JavaScript en CSS onder `src/`, Functions-bron en beheerscripts, eigen HTML-bron, de service worker en Firestore-regels. Tests, dependencies, de reproduceerbare appbundels en de in `index.html` ingevoegde delen van die bundels vallen buiten de telling. De build heeft `app.js`, `app.css` en de inline bundels in `index.html` opnieuw gemaakt.

- Runtime en verwerking: `src/core/runtime.js`, `src/core/fixed-account-alignment.mjs`, `src/core/transaction-engine.mjs`, `src/core/transaction-processing.mjs`, `src/import/runtime.js`, `src/import/import-lifecycle.mjs`.
- Stijlen en backend: `src/styles/base.css`, `src/styles/import.css`, `functions/src/index.mjs`.
- Acht bestaande Node-testbestanden gebruiken de actieve functies als anker of voeren de samengevoegde renderer rechtstreeks uit. De financiële assertions bleven behouden.

<details>
<summary>Verwijderde en vereenvoudigde functies</summary>

- Oude CSV- en importinterface: `bankCsvSplit`, `bankCsvDelimiter`, `bankDate`, `bankColumnIndex`, `bankSuggestedCategory`, `bankIsDuplicate`, `bankParseDraft`, `renderBankImportSection`, `bankRememberCategory`, `bankImportRows`, `bindBankImport`, `installUpdate4Hooks`, `undoImport`, `processedSummaryHtml`, `injectSettlementCard`, `renderSettlementDetail`. De gelijknamige actieve vensteringangen voor renderen en binden komen uit `src/import/runtime.js`.
- Verouderde schermen en presentatie: `categoryIcon`, `moneyToneClass`, `ownerTone`, `startFinizeIconObserver`, `renderDashboardCardHead`, `renderJointVariableCostsCardHead`, `renderModernGoalCard`, `renderModernGoalCards`, `goalNeededPerMonth`, `goalImageStyle`, `renderJointSavingsOverviewCard`, `renderDashboardGoalPreviewCard`, `renderAppSection`, `availabilityBadge`, `personStatusBadge`, `sortedRowEntries`, `moveTargetOptions`, `renderRowsTable`, `splitLastIndex`, `renderRecentTransactionsList`, `renderRecurringFixedManage`, `renderSpaardoelen`, `openGeneralTransactionModal`, `renderJointFixedCostsEditorRows`, `openFixedExpenseAddModal`, `openJointFixedCostsModal`, `u2DateLabel`, `renderU3AdminPanel`.
- Ongebruikte selectie-, datum- en rekenhulpen: `sumEffective`, `previousMonthKey`, `monthOptions`, `getVariableBudgetDefaultsAt`, `setVariableBudgetDefaultsFromMonth`, `u3MonthBounds`, `u3AnchoredDate`, `u3AddAnchoredMonths`, `u3AddAnchoredYears`, `u3OccurrenceId`, `getMonthTransactions`, `normalizedTransactionType`, `isBudgetExpenseTransaction`, `transactionsByCategory`, `getAccountMonthTransactions`, `isStorageQuotaError`, `u2NormalizeState`, `u3ConfirmedTransactions`, `u3LinkedActual`, `u3IncomeOccurrenceValue`, `u3IncomeForOwner`, `u3IncomeTransactionOwner`, `u3RecurringVisibleInMonth`.
- Samengevoegd of vereenvoudigd: `renderMobileGoalRow`, `renderMobileGoalGroup`, `renderMobileSpaardoelen`, `applyMobileSavingsDesign`, `installUI`, `getMonthlyBaseIncome`, `sumVasteTeruggaven`, `applySavingsAndRefundEffects`, `splitHtml` en `reconcileActiveImportReference`.

</details>

### Bewust behouden

- De canonieke financiële berekeningen, centafronding, historische tijdlijn en ingangsdatums. Bestaande migraties en oude boekrecords worden via de actieve normalisatie gelezen. De terugval naar de volledige boeklezing blijft beschikbaar als de gerichte projectie geen geldig bewijs heeft.
- SHA-256, revisiecontrole, atomaire commits, outbox, individuele ontvangstbewijzen en herstel bij een verloren ontvangst of offline wijziging. De P4.2-schrijfwerkset en de P5-bescherming van concepten en zichtbare bedragen blijven actief.
- Bankbronbewijs, historische planvastlegging, herstel van lokale bankconcepten, bestaande compatibiliteitsingangen en terugrol via V119.2. De gebundelde opslagprotocollen houden de bronbewijzen en herstelstappen bij elkaar.

## Verificatie

- 195 gerichte Node-proeven en 63 browsertests tijdens de wijzigingen. Die browserreeks dekte onder meer de spaardoelvolgorde, subdoelen, de planning van vaste lasten, bankimport, maandrecap en rekeningisolatie.
- Op de definitieve runtime slaagden alle 1.421 Node-tests, de HTTP-backendproef met mocks en 33 browsercontroles. De eindreeks dekte één startrender, offline herladen met oude caches, importlisteners en import- en statusgedrag van bankrekeningen. Een oudere accordeontest oefent nu de samengevoegde renderer zelf uit. Alle oorspronkelijke inhoudscontroles voor subdoelen staan er nog.
- Vier Playwright-proeven met Firebase Auth en Firestore in het demoproject slaagden. Ze bevestigen conceptbehoud bij een wijziging vanuit een tweede account, herstel van overlappende wijzigingen na netwerkverlies, een heropende bankbundel met bevestiging na publicatie en hergebruik van de warme dashboardprojectie tijdens vertraagde cloudcontrole.
- Syntax, CSS-parser, reproduceerbare build en `git diff --check` zijn geslaagd. Browser- en emulatortests gebruikten fictieve gegevens. De regressies omvatten geen echte banksynchronisatie, fysieke apparaten of integrale P7-acceptatie.

### Warme schaalproef

Chromium 140 op dezelfde host, twee herhalingen per warme leeshandeling, 10.000 fictieve bankbronnen en dezelfde geverifieerde projecties. De financiële schrijfduur loopt door tot de rekeningweergave is bijgewerkt. Alle tijden zijn in milliseconden.

| Handeling | V119.2 | P6 | Grens |
| --- | ---: | ---: | ---: |
| Warme appstart | 459–467 | 460–470 | 1.000 |
| Tab naar Gezamenlijk | 119–124 | 110–113 | 300 |
| Maandwisseling | 54–60 | 58–69 | 500 |
| Transacties openen | 88–101 | 82–106 | 500 |
| Handmatige uitgave toevoegen, wijzigen of verwijderen | 643–726 | 658–726 | 1.000 |
| Dashboard herberekenen na de wijziging | 279–379 | 276–297 | 1.000 |

Alle zes handelingen bleven binnen de grens. De twee warme leesrondes telden op beide versies elk 390 IndexedDB-leesaanroepen. De maandwisseling was in deze twee metingen enkele milliseconden trager. De hoogste gemeten schrijftijd bleef 726 ms. De eenmalige koude opstart duurde 22,5 s op V119.2 en 23,5 s op P6. Deze voorbereidende meting blijft een aandachtspunt voor P7.

Een aparte gepaarde proef op 390 px met 24 fictieve spaardoelen gaf over vijf herhalingen 70–73 ms voor de synchrone tabrender van V119.2 en 34–38 ms voor P6. Tekst, zichtbaarheid en afmetingen van de negen gemeten onderdelen kwamen overeen. Beide reeksen en de testlogs staan lokaal onder `.cache/p6/`.

### Open aandachtspunten

De koude opening, fysieke apparaten en integrale validatie blijven gepland voor P7. De bestaande dubbele of ontbrekende melding bij exact herhaalde salarisimport blijft open. De CSS-controle meldt nog de bekende waarde `--line` zonder definitie. De resterende statische signalen zijn twee kleine presentatiehelpers (`goalThumbGradient` en `goalStatusBadge`) en dubbele importverklaringen in de bouwscripts.

De P6-kandidaat is opgenomen in V119.3. Deze release gebruikt appmarker `119.3` en cache `finize-v119.3`. Git-tag `v119.2` blijft het terugrolpunt. De financiële projecties gebruiken dezelfde rekenversie. Het geregistreerde werk duurde 18 minuten verstreken tijd. Een betrouwbare sessiewaarde voor tokenverbruik was niet beschikbaar.
