# WP2.5 stap 4 — synchronisatie bij 10.000 wijzigingen

> **Stand 1 januari 2027:** de toets is op GitHub CI geslaagd en Geert accepteerde WP2.5; zie [DECISIONS](../../DECISIONS.md). "Nog open" en "geen start van WP2.6" hieronder beschrijven de stand van vóór die acceptatie.

[Besluit van 1 januari 2027](https://github.com/Gertjun/Project-Tracker/pull/22#issuecomment-8277051600) na de diagnostiek van 29 december. Op GitHub CI mag elke afzonderlijke synchronisatieactie maximaal **10.000 ms** duren. Drie nieuwe profielparen, alle drie verplicht. De eerste ronde bevat ook twee handmatige synchronisaties zonder wijziging. Alle veertien acties tellen individueel. Een onvolledige reeks of ongeldige meetwaarde faalt. De lokale looptijden zijn diagnostisch.

SYNC_EXCHANGE meet per ronde rechtstreeks de tijd vanaf de start van publiceren door A tot na teruglezen door A. Deze tijd omvat het samenvoegen door B en de tussentijdse controles, zonder de eerste inrichting en de latere offline heropening. Rapporteer die duur apart. SYNC_LIMIT toont per overschrijding de ronde, actie en ongeronde tijd. De beoordeling van eerdere diagnostische runs verandert niet.

## Herhalen

Gebruik dezelfde head als de workflow, Node 22 en Chrome. Vanuit de hoofdmap met Bash:

```sh
deps=$(mktemp -d)
cp tests/browser-deps/package*.json "$deps/"
npm ci --prefix "$deps" --ignore-scripts --no-audit --no-fund
export PLAYWRIGHT_MODULE="$deps/node_modules/playwright-core/index.mjs"
node tests/sync-speed-browser.mjs
```

Lokaal kan PLAYWRIGHT_CHROMIUM_EXECUTABLE naar Chromium wijzen. Gebruik geen echte gegevens of verbinding. De bestaande proefschil gebruikt de officiële pin, versleuteling en IndexedDB met het geïsoleerde werkruimtemodel. De distributie houdt schema 1. De mock controleert de SHA bij PUT en levert bij de grote kluis alleen metadata via Contents en de inhoud via de blobs-API. Transport door Playwright telt mee. Internetlatentie en GitHub-limieten zijn niet gemodelleerd.

## Wat de klok omvat

Drie opeenvolgende rondes in één browserproces, elk met twee nieuwe profielen en een lege mock. Geen opwarmronde weggooien. De vaste generator uit history-reference-volume levert één historische maker. Het gedeelde deel bevat tien projecten, duizend taken, honderd baselines, duizend acceptaties, duizend tests, 6.887 aanpassingen en één archivering. Twee apparaten met eigen nieuwe maker-ID's geven offline taak 5 verschillende titels. Alleen de gegenereerde instellingen, ID's, sleutels en versleutelde bytes variëren. De twee takken hebben elk 9.999 gebeurtenissen. Hun vereniging bevat precies 10.000 unieke gebeurtenissen.

| Logregel | Handeling |
|---|---|
| first | A synchroniseert de gedeelde 9.998 voor het eerst. B haalt de kluis daarna op. |
| publish | A komt online en verstuurt zijn eigen wijziging. B blijft offline. |
| SYNC_PREP | Wandtijd vanaf profielaanmaak tot na publish, inclusief beide bovenstaande metingen, koppeling, invoer en opbouw van de verwachte historie. Niet optellen bij first of publish. |
| merge | B komt online en combineert beide takken. Dit is de primaire diagnostische meting. |
| readback | A synchroniseert de nieuwe stand met 10.000 gebeurtenissen terug. |
| unchanged-B en unchanged-A | Alleen in ronde 1, om de beurt zonder nieuwe domeinwijzigingen. Controleer het aantal uploads voor Core #43. |

De schil synchroniseert bij terugkeer van de verbinding ook als automatisch opslaan naar GitHub na een wijziging uit staat. Daarom begint performance.now() vóór het online zetten, voor handmatige acties vóór de klik. De tijd loopt door tot de bevestiging en de zichtbare portfolioproef na navigatie. Ophalen, ontsleutelen, validaties, samenvoegen, lokale opslag, eventueel terugschrijven en de schil tellen mee. De browserwachttijd voor een vastgelopen proef is geen prestatiegrens. SYNC_SAMPLE geeft milliseconden, versleutelde bestandsgrootte in bytes vóór transportcodering, PUT en blob-aantallen. SYNC_PREP geeft de UTF-8-omvang van de volledige JSON-historie. SYNC_DIAGNOSTIC toont minimum, mediaan, maximum, bereik en aantal boven de grens. Geen afronding vóór de vergelijking.

De testserver meet synchrone appfuncties bij de aanroep vanuit de schil. Een interne aanroep binnen zo'n functie valt al in die tijd. Het restant omvat onder meer Core, transport, browser en wachttijd en is geen zuivere Core-meting. De afzonderlijke PT-D22-proef in workspace-browser gebruikt eenvoudige wijzigingen en vijf tijden per opdrachtsoort. Deze heeft een eigen CI-grens van 1.000 ms per mediaan.

Na de metingen controleert de proef de volledige gebeurtenisinhoud op ID tegen beide invoertakken, het conflict en de lege verwijderadministratie. Herhaal op beide apparaten na offline heropening. Alleen drie regels SYNC_VERIFIED vormen een volledige reeks. Schema 2 laat uitsluitend een leeg Core-verwijderregister toe (validSync). Archiveren bewaart de historie. De Node-proeven in deletions.test.js toetsen echte verwijdermarkeringen, bevestigingen en bescherming tegen terugkeer apart.

## Onafhankelijke beoordeling

| Stap | Bewijs | Nog te beoordelen |
|---|---|---|
| 1 · [#17](https://github.com/Gertjun/Project-Tracker/pull/17) | PT-D23 en officiële v1.12.3, archief, pin, precache | Behoud contract en schema 1 |
| 2 · [#18](https://github.com/Gertjun/Project-Tracker/pull/18) | Aanvullend herstel, annuleren, onderbreken, sleutels, virtuele passkey, koppellink | Geen terugdraaien van recent werk |
| 3 · [#20](https://github.com/Gertjun/Project-Tracker/pull/20) | Identieke maker geweigerd, uitweg, storingen, offline en hervatten, #39–40 op IndexedDB | Elf oorspronkelijke losse scripts niet beschikbaar. #41–42 afzonderlijke Core-risico's. #43–45 open vóór schema 2 |
| 4 · deze proef | Meetreeksen en inhoudscontroles op exacte head | Meetprotocol vastgesteld, formeel snelheidsbewijs en WP2.5 nog open |

Vóór schema 2 blijven echte iPhone inclusief snelheid, iPad, Safari, Windows, camera, passkeys, echt GitHub, offline gebruik met meerdere apparaten en zware kluizen afzonderlijk te toetsen. Geen start van WP2.6.
