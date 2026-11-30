# Finize · Accountregistratie en huishoudkoppeling

De wijziging staat op de lokale branch `codex/account-huishouden`, gebaseerd op `c7af21e`. De bestaande Finize-app gebruikt Firebase Authentication voor registratie, inloggen en e-mailverificatie. Een nieuw geverifieerd account opent zijn eigen lege administratie.

## Werking

- **Persoonlijk.** De eigen tab en het dashboard gebruiken persoonlijk inkomen. Een gekoppeld account telt ook ontvangen zakgeld mee. Een geboekte zakgeldontvangst vervangt het geplande bedrag voor die maand. Een persoonlijk account zonder huishouden ziet de gezamenlijke navigatie en de zakgeldverdeling niet.
- **Huishouden.** Bij aanmaken of accepteren opent Gezamenlijk. Het huishouden heeft maximaal twee leden. De bestaande accountgegevens blijven in het persoonlijke boek. Gezamenlijke inkomsten worden in het gezamenlijke boek vastgelegd.
- **Uitnodigen.** Een link is eenmalig en zeven dagen geldig. Een uitnodiging op e-mailadres verschijnt onder Huishouden bij het bestaande Finize-account. De server controleert de geverifieerde gebruiker, ontvanger en vrije plek in één Firestore-transactie. De inbox bezorgt de uitnodiging in Finize zelf.
- **Zakgeld.** De standaardberekening blijft beschikbaar. Twee vrije percentages sluiten samen op 100%. De tweede ontvanger krijgt het afrondingsverschil in eurocenten. Een wijziging geldt vanaf de gekozen maand tot een eventueel later ingesteld verdeelmoment. De bestaande vaste lasteninstellingen blijven opgeslagen. Het historische minimum van 40% voor Dion blijft onderdeel van het oorspronkelijke huishouden. Nieuwe huishoudens starten zonder minimum.
- **Isolatie.** Persoonlijke opslag gebruikt de Firebase UID. De gezamenlijke opslag gebruikt het huishouden-ID en vereist een serverbeheerde lidmaatschapsregistratie. Optioneel gedeeld overzicht wordt serverzijdig samengesteld. De partner ontvangt alleen de toegestane weergavegegevens. Gedeelde en persoonlijke brongegevens hebben aparte lokale opslagcontexten.

## Controles

| Controle | Uitkomst |
| --- | --- |
| Gerichte Node-tests | 92 controles voor berekeningen, maandovergangen, auth, gegevenspaden, dagelijkse prognose en cache. |
| Account en huishouden in Chromium | 10 controles, waaronder bestaande authenticatieschermen, inkomensbewerking en huishouden aanmaken op 390 en 1280 pixels, een uitnodigingslink na registratie en twee accounts op hetzelfde apparaat. De authenticatie is gesimuleerd. |
| Bestaande financiële weergave in Chromium | 17 gerichte gevallen voor inkomen, delen en zakgeld. De enige afwijking in de eerste run betrof een ouder profiel bij het gedeelde overzicht. Die controle en de zakgeldscenario’s op beide schermformaten slagen na herstel. |
| Firestore-emulator | Twee scenario’s met synthetische gebruikers. Gecontroleerd op scheiding tussen boeken, bevoegde toegang, gelijktijdig accepteren, eenmaligheid, verlopen links en delen intrekken. Ook de migratierepetitie met afscherming en herstel vóór activering is doorlopen. |
| Bestaande bankfunctie | Eén HTTP-regressietest met gesimuleerde Firebase SDK en bankprovider. |
| Gegenereerde app | `pnpm run check:generated` controleert dat de gebouwde app exact uit de bronbestanden volgt. |

De historische referentiedataset geeft voor augustus tot en met december 2026 dezelfde gecontroleerde bedragen vóór en na de splitsing. De test vergelijkt de zakgeldpot, beide zakgeldbedragen, beschikbare bedragen en persoonlijke spaarreserveringen. In oktober geeft de standaardmethode € 2.550 en € 1.700.

## Bestaand huishouden

Vóór activering blijven de vooraf ingerichte accounts op de oorspronkelijke opslagroute. De lokale migratierepetitie maakt gescheiden kopieën, controleert de financiële bedragen en schermt de oorspronkelijke bron af zodra de kopieën geactiveerd worden. Bij een onduidelijke eigenaar, onvolledige import, afwijkend rekenresultaat of niet-ondersteunde historische afsluitsnapshot stopt de proef. Een lokaal nog te synchroniseren wijziging in het oude boek blokkeert automatisch openen van het gesplitste boek op dat apparaat totdat de wijziging kan worden vergeleken.

De echte administratie van Dion en Dara is buiten de test gehouden. De resultaten met de referentiedataset gelden voor die dataset. De volledige bron, inclusief eventuele uitgebreide afsluitsnapshots of verwijzingen tussen boeken, moet nog worden gecontroleerd vóór een productiemigratie. De browsercontrole gebruikte Chromium op mobiel en desktopformaat. Live Firebase-authenticatie en de live bankkoppeling vielen buiten deze geïsoleerde controles.

Een huishouden verlaten is een vervolgstap. De afgesproken richting is dat het vertrekkende account zijn persoonlijke administratie houdt en de gezamenlijke administratie bij het resterende lid blijft.

## Gerichte controles herhalen

- `pnpm exec playwright test personal-household.spec.cjs update6-auth-shell.spec.cjs`
- `node functions/build.mjs` gevolgd door `node scripts/test-p3-emulator.mjs --household`
- `node --test tests/household-allowance.test.cjs tests/household-migration.test.cjs tests/income-overview.test.cjs tests/package4-allowance-planning-correction.test.cjs tests/update5-allowance-budget-regression.test.cjs tests/update6-account-scope.test.cjs tests/update6-auth-contract.test.cjs tests/service-worker-cache.test.cjs tests/v118-p2-liquidity.test.cjs`
- `pnpm --dir functions run test:http`
- `pnpm run check:generated`

Productiegegevens zijn buiten deze werkzaamheden gebleven. De branch is lokaal gebleven.
