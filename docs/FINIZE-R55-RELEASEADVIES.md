# Finize V118-r55 releaseadvies

Kandidaat `0b0e164ef2a1884aea0a36c9a2d05467fbfcf520` op `codex/r55-sync-recovery`. De laatst gecontroleerde productieversie is r54 op `874cc90b84680dbfd42e0e560e5da1015348b800`.

**Advies.** De kandidaat is geschikt voor publicatie na expliciet akkoord. De acht nieuwe herstelproeven slagen. De bekende salarisimportmelding op de experimentele perioderoute blijft een openstaand gebruiksprobleem. De afzonderlijke diagnose bevestigt dat de bron, bedragen en financiële effecten in dat scenario correct blijven.

## Oorzaak en ingreep

R54 kende de laatst bevestigde cloudstand alleen zolang de browser open was. De duurzame outbox en het operatiebewijs toonden aan dát er lokaal was opgeslagen. Ze bewezen bij heropening op zichzelf niet dat de eerste cloudsnapshot de gemeenschappelijke basis was. `attachSnapshot()` schreef daarom bij een afwijking een conflictkopie weg en liet `acceptRemote()` de cloudstand als actieve administratie overnemen.

R55 bewaart de bevestigde cloudbasis in de bestaande financiële outbox in IndexedDB. Het bewijs bevat het Firebase-project, het documentpad, de cloudrevisie, het commit-ID en een SHA-256 van de genormaliseerde stand. Finize controleert die gegevens en de boekscope vóór een hervatting of merge. De bestaande operatiebewijzen, cloudgeneraties, checksums en importontvangsten blijven in gebruik. De IndexedDB-schemaversie blijft gelijk.

## Beslissing per cloudsituatie

| Situatie | Gedrag bij heropening |
| --- | --- |
| Bewezen ongewijzigde cloudbasis | De duurzame lokale stand blijft actief. Finize hervat de wachtrij automatisch met de bestaande revisiecontrole. |
| Nieuwere cloud met onafhankelijke wijzigingen | Finize gebruikt de exacte, per boek bewaarde basis voor de driewegsmerge. Bestaande controles op dubbele bankbronnen, financiële mutaties en importversies blijven gelden. |
| Incompatibele wijzigingen | Finize bewaart de lokale en ontvangen versies en toont de lokale stand als voorlopig. Nieuwe lokale transacties blijven mogelijk. Bij een bevestigde keuze voor de cloudstand blijven de oorspronkelijke lokale gegevens beschikbaar als herstelbewijs. Wijzigingen sinds de eerste melding gaan mee als een veilige samenvoeging mogelijk is. |
| Ontbrekende of afwijkende basis | De lokale stand blijft voorlopig. Finize kan een al gepubliceerde stand herkennen aan een exact passend duurzaam operatiebewijs. Bij onvoldoende bewijs bewaart het de ontvangen versie voor herstel. |

Tijdens herstel van een koud importconflict blijft de oorspronkelijke lokale importkeuze beschikbaar als herstelbewijs. De cloudkeuze maakt eerst de bevestigde cloudbasis actief. Daarna kan de gebruiker de bewaarde lokale verwerking opnieuw beoordelen. Dit voorkomt dat een nieuwe lokale importversie in een geblokkeerde wachtrij terechtkomt.

## Acceptatiebewijs

| Proef | Controle |
| --- | --- |
| Eén of meerdere lokale transacties na afsluiten | Transactie-ID's, aantallen en bedragen in hele centen in de actieve administratie, IndexedDB en Firestore. Operatiebewijs in de outbox vóór bevestiging en een lege wachtrij erna. |
| Ongewijzigde of onafhankelijk gewijzigde cloud | Hervatting zonder conflictjournal bij een bewezen basis, precies één bevestigde extra generatie en behoud van beide onafhankelijke wijzigingen. |
| Incompatibele wijziging en verbindingsverlies | Beide bedragen en versies blijven bewaard. Een transactie tijdens het conflict komt duurzaam door. Een keuze zonder verbinding laat het conflict intact. Herhaling met verbinding behoudt de latere transactie. |
| Meermalen openen en vertraagde / herhaalde snapshots | De oudere revisie start geen synchronisatie. Een reeds gepubliceerde operatie zonder lokale ontvangst krijgt geen tweede generatie. |
| Moderne authenticatie en huishoudscope | Echte Firebase-authenticatie met geverifieerde synthetische accounts, afzonderlijke browsercontexten, bestaande Firestore-regels en manifesten onder `householdBooks/{id}`. |
| CSV- en bank-API-importconflict | Incompatibele verwerkingskeuzes, importwachtrij, conflictjournaal, exacte oorspronkelijke bron van −€ 19,27 en behoud van de laatste cloudversie. Na de expliciete cloudkeuze kan de wachtrij weer leeglopen en blijven beide oorspronkelijke verwerkingskeuzes beschikbaar. De providergegevens zijn synthetisch. |

## Releasevalidatie

| Controle | Resultaat |
| --- | --- |
| Syntax, CSS en gegenereerde app | Geslaagd. CSS meldt de bekende ongedefinieerde token `--line`. |
| Node | 1.413 geslaagd op de kandidaat. In de eerste run verwachtte één test nog de oude broncodevorm. De test controleert na aanpassing dat de versiegecontroleerde cloudpublicatie het vastgelegde huishoudpad gebruikt. |
| Backend, Firestore-opslag en bankretentie | Eén backendtest, 42 Firestore-opslagproeven en vijf bankretentieproeven geslaagd. |
| Brede browserreeks | 678 gevallen in 34,4 minuten. 673 geslaagd, drie mislukt, twee overgeslagen. De acht nieuwe SDK-herstelproeven en twee oudere SDK-proeven zijn onderdeel van de 673 geslaagde gevallen. |
| Twee gemigreerde accounts | Beide gevallen slaagden bij de gerichte hertest op dezelfde appbuild. De Firebase-testdubbel biedt nu de projectinformatie en luisteraarsignatuur van de SDK. |
| Afzonderlijke V117-upgrade en offline terugrol | Beide gevallen geslaagd met de oorspronkelijke V117-shell. In de afzonderlijke testkopie zijn de oude r25-doelverwijzingen aangepast aan de inline r55-release en cache. De versiegebonden proeven bleven in de brede reeks overgeslagen. |
| Salarisimportmelding op de opt-in route | Eén bekende fout uit r54, ook bij de gerichte hertest. De melding ‘Eerder geïmporteerd — overgeslagen’ ontbreekt. De aparte diagnose registreert één als duplicaat gemarkeerde rij, vijf oorspronkelijke bankbronnen, vijf financiële effecten en gelijke prognoses op de tweede client. De oorspronkelijke UI-test blijft rood. |

De SHA-256 van het geteste lokale `index.html` is `26bc73c2eda99252fb5730e7b8158547751543987f17b4b555229704e213093f`. De fixturecorrectie in `d9695201d114b000dbb22124d6a8881d33d99a4f` en dit verslag laten de appbuild bytegelijk.

De logbestanden onder `.cache/r55-sdk/` horen bij deze checkout. De uitgangspunten kwamen uit `Finize-stability-audit-a8e5c37.md`, `Finize-stability-update-eindrapport.md`, `Finize-r54-release-validation.md` en `Finize-scalability-architecture-research.md`. De zware schaalbenchmarks en prestatiedoelen worden behandeld in V119.

## Publicatie en terugrol

Productie blijft r54 totdat er een expliciet publicatiebesluit is. Na toestemming hoort de publicatiecontrole de GitHub Pages-marker, de actieve app en de PWA-shell met de goedgekeurde kandidaat te vergelijken. De r54-commit is het terugrolpunt voor de app. Een terugrol zet actuele huishoudgegevens in Firestore niet terug en vraagt eigen controle als lokale wijzigingen wachten.
