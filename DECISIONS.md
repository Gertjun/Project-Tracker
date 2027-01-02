# DECISIONS – PWA-template

Besluiten die een volgende sessie moet kennen. Oude besluiten pas je niet aan; een nieuw besluit vervangt een oud ("vervangt D3").

### D1 – Geen frameworks of build-stap (okt 2026)
- **Besluit:** alleen HTML, CSS en JavaScript-modules; geen npm-packages of CDN-scripts in de app.
- **Waarom:** eenvoudig te onderhouden voor iemand die geen fulltime ontwikkelaar is.

### D2 – Direct naar main pushen (okt 2026)
- **Historisch besluit:** Claude werkte rechtstreeks op `main`, na lokaal testen.
- **Status:** vervangen door D9. Dit besluit blijft staan voor de historie; het is niet meer van kracht.

### D3 – Eén data-repo voor alle apps (okt 2026)
- **Besluit:** de versleutelde kluizen staan in één privé-repo (`Gertjun/SyncData`), met per app een eigen map.

### D4 – Gedeelde kern van de PWA-template (10 nov 2026, template 1.3.0)
- **Besluit:** `js/core/` en `css/base.css` zijn gelijk aan de PWA-template (1.3.0) en aan de andere template-apps. Passkeys gebruiken een vaste PRF-invoer per app, zodat een bestaande passkey na opnieuw installeren weer werkt (*Bestaande passkey*). Face ID start vanzelf (`autoBiometricUnlock`), vergrendeltijd per apparaat.
- **Waarom:** Geert wil al zijn apps uniform. De MW4-aanpak voor passkeys is als standaard gekozen.

### D5 – Vaste documentatieset per repo (10 nov 2026)
- **Besluit:** elke app-repo heeft `README.md`, `CHANGELOG.md`, `WISHLIST.md`, `NOTES.md`, `DECISIONS.md` en `CLAUDE.md`, naar het voorbeeld van Cryptotracker.

### D6 – Eén indeling voor alle apps (10 nov 2026, 1.4.0)
- **Besluit:** navigatie zit in de kern: tabbalk onderin op de telefoon, tabbladen onder de kopbalk op de iPad rechtop (700–999 px breed en minstens 700 px hoog), inklapbare zijbalk vanaf 1000 px. Instellingen is altijd het laatste scherm, met een vast overzicht en een pagina per onderdeel. Linksboven icoon, naam en versie; rechtsboven synchroniseren en vergrendelen. Filters: chips op de telefoon, keuzelijst op iPad en laptop.

### D7 – Koppelcode zonder kluiswachtwoord (10 nov 2026, 1.4.0)
- **Besluit:** de koppelcode bevat alleen de GitHub-koppeling (met token), versleuteld met een pincode van 8 tekens. Het wachtwoord van de kluis vul je op het nieuwe apparaat zelf in.

### D8 – Verwijdergeschiedenis is blijvend (12 nov 2026, template 1.5.0)
- **Besluit:** verwijderingen worden in `__pwaSync.deletions` bijgehouden, onafhankelijk van de app-specifieke `merge()`. Elk apparaat heeft een eigen ID en bevestigt verwijderingen die het heeft verwerkt. De graveyard wordt niet automatisch gewist. Een remote kluis die niet met de huidige sleutel kan worden gelezen, wordt bij herstel nooit blind overschreven.
- **Waarom:** een oud/offline apparaat of een oude back-up mag verwijderde gegevens niet opnieuw introduceren.

### D9 – Branches, pull requests en expliciete merge-toestemming (12 nov 2026)
- **Besluit:** elke afgebakende wijziging gebeurt op een feature- of fix-branch vanaf de actuele `main`. Wijzigingen worden via een PR aangeboden met testresultaten, risico's en resterende handmatige controles. Er wordt nooit rechtstreeks naar `main` gepusht en er wordt nooit gemerged zonder expliciet akkoord van Geert. Een verzoek om verder te werken is geen merge-toestemming.
- **Vervangt:** D2.
- **Waarom:** wijzigingen zijn controleerbaar, CI kan ze vooraf testen en Geert houdt de laatste beslissing over wat live gaat.

### D10 – Gedeelde kern gecontroleerd verspreiden (12 nov 2026)
- **Besluit:** generieke kerncode wordt niet blind per app gekopieerd. Totdat een centrale PWA-Core-repository bestaat, is PWA-Template de voorlopige referentie. Eerst vergelijken welke apps dezelfde kernversie gebruiken; daarna updates per app via eigen PR en tests verspreiden.
- **Waarom:** voorkomt onbedoelde verschillen en regressies tussen apps.

### D11 – Centrale PWA-Core en eerste pilotgroep (12 nov 2026)
- **Besluit:** `Gertjun/PWA-Core` is de centrale repository voor generieke kerncode. De eerste proof-of-concept omvat MW4-CAMO, Energieverbruik en Games Backlog. Elke app krijgt een eigen update-PR en tests; er wordt nooit automatisch gemerged.
- **Vervangt / werkt D10 bij:** de centrale repository is inmiddels aangemaakt. PWA-Template 1.5.0 is de actuele bronbasis voor de extractie, maar de eerste release wordt pas vastgelegd na inventarisatie, contractcontrole en tests.
- **Waarom:** één beheerde bron met bewuste versiepinning, zonder runtime-CDN-afhankelijkheid of ongecontroleerde wijzigingen in bestaande apps.

### D12 – Template met officiële Core-pin (25 nov 2026)
- Nieuwe apps erven de ongewijzigde Core v1.4.0-release, het manifest, lockbestand en CI-controles. De setup wijzigt alleen app-eigen bestanden en gebruikt voor nieuwe apps `workspaces/<app-id>/pwa-core-v1/vault.json`. Bestaande apps houden hun eigen pad.
- PAIR-3 overdraagt volledige toegang zonder PIN of wachtwoord. Alleen gebruiken op eigen apparaten; oudere codes en handmatige koppeling behouden. Geen automatische merge.


## Project Tracker – fase 0 (2026-12-04)
App-specifieke voorstelbesluiten [PT-D01–PT-D12](docs/phase-0/DECISIONS.md) staan ter beoordeling. Geen runtimewijziging, merge of publicatie.

### PT-D01–PT-D12 – formele acceptatie fase 0 (4 december 2026)
Opdrachtgever accepteert exacte commit fed524b32a1abc102ddf8d9b11246f44ddc3cb10 inclusief ontwerp, aanvullende controle, ontwikkelprogramma en beperkingen; start fase 1 toegestaan. Geen merge of publicatie. Historische voorstellen blijven leesbaar; status is nu geaccepteerd.

## Formele acceptatie fase 1 (4 december 2026)
Opdrachtgever accepteert 5f326a7df7e446832d5fac38d65c2e40b26b32fd inclusief [onafhankelijk bewijs en beperkingen](https://github.com/Gertjun/Project-Tracker/pull/1#issuecomment-7409595403). Start fase 2 toegestaan, parallel waar mogelijk. Geen toestemming voor merge/publicatie.

### PT-D13 – optionele inhoudelijke herstelpreview (4 december 2026)
Opdrachtgever accepteert centrale ontwikkeling, opt-in, backwards compatibility, behoud actuele beveiligingsgegevens en revisiegebonden bevestiging. PWA-Core D30 in [concept-PR #79](https://github.com/Gertjun/PWA-Core/pull/79), kandidaat 1.9.0. Project Tracker blijft op officiële 1.8.0 tot afzonderlijke Core-acceptatie, merge en publicatie. Parallel door met fase 2; geen merge/publicatie zonder toestemming.

PT-D13 / Core D30 technisch geaccepteerd door opdrachtgever op 69ffc3b61eafaf1ea4973be6dcb084251ea4f398; releasevoorbereiding en eindvalidatie toegestaan, geen merge/tag/publicatie. Project Tracker blijft officiële v1.8.0 gebruiken.

Opdrachtgever accepteert definitieve Core v1.9.0-kandidaat 68dae01d90c118a56119b7dac60c6fac07e42f81 en machtigt merge, tag/publicatie en gecontroleerde integratie uitsluitend in Project Tracker ontwikkelbranch. Core PR #79 gemerged naar 88cb5dfe5d67844640a5ac64c32c0e3ef7768376, tree identiek. Releaseworkflow moet nog worden gestart; koppeling ondersteunt geen workflow_dispatch. Geen wijziging van officiële Core-pin tot verificatie van publicatie en assets.

Core v1.9.0 officieel immutable gepubliceerd 4 december 2026 11:36:20 UTC, tag 88cb5dfe5d67844640a5ac64c32c0e3ef7768376, release-CI 47326674925 235/235. App-integratie uitsluitend ontwikkelbranch. Foundation schema 1 blijft actief, opt-in preview beschrijft uitsluitend lege foundation; schema 2 nog niet installeren. Geen andere apps gewijzigd.

### PT-D14 – voorstel centrale revisiegebonden appmutatie (nog niet geaccepteerd)
Geconstateerd bij WP2.2/2.5 op Core 1.9.0: ctx.update neemt een snapshot en await mutator; gelijktijdige sync kan daarna al een nieuwe kluisrevisie installeren voordat setData(snapshot) schrijft. Payloadvalidatie alleen bewijst geen append-only overgang. Synthetische characterization test tests/history-encrypted.test.js controleert het risico. Voorstel: centraal opt-in sessie-/revisiegebonden updatecontract, stale snapshot vóór metadata/geheugen/storage weigeren, geen blinde retry van mutator, backwards compatibility, bestaande Core-validatie/persist/retry behouden. App-side append-only grens blijft verplicht. Afzonderlijke Core-branch/PR en onafhankelijke race-/browserproeven, geen merge/publicatie zonder toestemming. Wacht op expliciete ontwerpacceptatie. Geen veiligheidscriterium versoepelen; activeer schema 2 pas na oplossing.

**PT-D14 formeel geaccepteerd op 4 december 2026.** Opdrachtgever machtigt afzonderlijke centrale opt-in ontwikkeling, onafhankelijke race- en regressietests, parallelle fase 2. PWA-Core D32 [PR #82](https://github.com/Gertjun/PWA-Core/pull/82), basis immutable v1.10.0 2134cc632d3e8c7f7ada8794d785607040f49c05, kandidaat v1.11.0. Geen merges/publicaties zonder nieuw expliciet akkoord. Project Tracker blijft officiële pin 1.9.0; activering schema 2 geblokkeerd totdat centrale oplossing officieel beschikbaar en app-regressie negatief geslaagd is.

**Technische acceptatie Core D32 / PT-D14:** opdrachtgever accepteert op 4 december 2026 exact e297fdc95594d572e005e4bf913b085fd3b75386, CI 47339811299 (245/245 en Chromium). Uitsluitend definitieve releasevoorbereiding/eindvalidatie toegestaan, parallel fase 2 met prioriteit performance en conflicten. Geen merge/tag/publicatie; pin blijft 1.9.0.

**Definitieve acceptatie Core v1.11.0:** opdrachtgever accepteert a39083859b110c799f2d6f166afaa07466975cd2, CI 47340624274, machtigt merge/tag/publicatie en daarna uitsluitend Project Tracker integratie. PR #82 gemerged naar 373d9587cb36ff03c7bde0dd0182d989de860904, tree a44b2b4328aa84020bdaa27c4ae7b0a2ecfb989f identiek. Officiële releaseworkflow moet handmatig worden gestart; koppeling ondersteunt geen dispatch. Pin 1.9.0 en characterization blijven tot officiële distributiecontrole.

**Core v1.11.0 officieel gepubliceerd:** 2026-12-04 13:23:27 UTC, immutable, tag 373d9587cb36ff03c7bde0dd0182d989de860904, release-CI 47343241855 (245/245), post-merge CI 47342457856. ZIP/sidecar API-digests vastgelegd in app-CI. Integratie uitsluitend ontwikkelbranch, APP.revisionBoundUpdates opt-in, schema 1 actief. App-fixtures gebruiken guarded commitDomainMutation met append-only en lokale actorcontrole. Negatieve PT-D14-regressie vereist, geen productieactivering.

### PT-D15 – voorstel centrale opt-in grote kluisopslag (nog niet geaccepteerd)
R08 is een aangetoonde blokkade: [CI 47348716805](https://github.com/Gertjun/Project-Tracker/actions/runs/47348716805), commit 36bb2e20fd4a2099d977086566f1b2a46d9c4218, echte Chromium localStorage met geïsoleerde byte-equivalente synthetische payload. 4197132 plaintext bytes -> 5596504 encrypted envelope bytes; quotaweigering, pending, oude duurzame bytes/revisie intact, recovery uit geheugen mogelijk. Directe fout meldt volle opslag, getStorageStatus generiek. Geen capaciteitacceptatie. Voorstel: centrale optionele duurzame IndexedDB-backend voor versleutelde kluis, bestaande localStorage-apps backwards compatible, behoud D30/D32, exclusieve sessies, conflict-/revisiechecks, veilige verificatie vóór omschakeling bij migratie, geen stille fallback of historiecompactie, quota-specifieke status, onafhankelijke transactiefout/recovery/migratie/race/offline/large-volume tests. Eerst centrale ontwerpbeoordeling en expliciet akkoord; aparte branch/PR op actuele officiële Core v1.11.0. Geen Core-wijziging, merge of publicatie. [Dossier](docs/phase-2/STORAGE-CAPACITY.md).

**PT-D15 geaccepteerd op 4 december 2026.** Opdrachtgever machtigt centrale optionele transactionele IndexedDB-backend, veilige migratie, backwards compatibility, D30–D32 en quotadiagnose, onafhankelijke storage/migratie/race/capaciteitsproeven. PWA-Core D33 [PR #83](https://github.com/Gertjun/PWA-Core/pull/83), basis officiële 1.11.0, kandidaat 1.12.0; parallel fase 2. Geen automatische historiecompactie, merges/publicaties of andere appwijzigingen. Pin 1.11.0 en actieve schema 1 blijven tot officiële release, integrale capaciteit- en migratievalidatie.

## Formele acceptatie WP2.4 (8 december 2026)
Opdrachtgever accepteert op 8 december 2026 uitsluitend WP2.4 – Projectie en checkpoints op commit `fd02b2d9e4b8fc1b5401353692d66ed5d68ededa`, tree `2ca70a2595273bc9282ffd94d0742c8341e41266`, inclusief [CI 48061913939](https://github.com/Gertjun/Project-Tracker/actions/runs/48061913939), job 147461901008, 132/132 Node, 0 fail/skip, officiële distributie/pin/precache, Chromium-foundation en 45 meetprocessen groen en de beperkingen in [acceptatievoorstel PR #1](https://github.com/Gertjun/Project-Tracker/pull/1#issuecomment-7517448629). Formele en volledig technisch afgeronde gewogen programmavoortgang: 22% (14/54 WP; fase 0 10%, fase 1 9%, WP2.4 3 pp); fase 2: 1/6 formeel geaccepteerd. Geen herweging. WP2.1/2.2/2.3/2.5/2.6 blijven open; de uitvoerende bronreview met onafhankelijk Actions-bewijs is geen afzonderlijke auditorreview. R08, geheugen-/prestatierisico en oorspronkelijk R09-vertrouwelijkheidsrisico blijven open; geen native of integrale opslagacceptatie. Actief schema 1, app/cache 0.1.2, officiële Core v1.11.0 ongewijzigd. Zelfstandig verder binnen fase 2 en D33. Geen schema-activering, fase 3, merges, releases of publicaties; geen productiegegevens of SyncData.


### PT-D16 — onveranderlijke projectsjablonen (geaccepteerd 9 december 2026)
Opdrachtgever accepteert de voorkeursrichting uit [PR #1, ontwerpvoorstel](https://github.com/Gertjun/Project-Tracker/pull/1#issuecomment-7517785048): afzonderlijke getypeerde, onveranderlijke sjabloonversies in de versleutelde eventstore; geen tweede mutable waarheid. Alternatief portable-only verworpen voor de opgeslagen definitie. Elke versie eigen UUID; root-UUID als familie-ID, opvolger verwijst uitsluitend naar eerder geobserveerde versie van dezelfde familie; parallelle versies behouden, geen automatische winnaar. Zie [exact ontwikkelcontract](docs/phase-2/TEMPLATE-CONTRACT.md). Alleen fase-2-kandidaat en synthetische proeven; geen import/export/duplicatie of UI (fase 7), schema-activering, pinwijziging, merge/release/publicatie. Geen WP2.1-acceptatie of herweging door ontwerpbesluit.

### PT-D17 — Kluis in IndexedDB (26 december 2026)
Uitvoering van het besluit van Geert van 25 december 2026 ([Core D34 en D35](https://github.com/Gertjun/PWA-Core/blob/v1.12.1/DECISIONS.md)): eerst Films, daarna Project Tracker. Op 26 december gaf hij opdracht om met de volgende app verder te gaan. Project Tracker gaat naar officiële Core v1.12.1 met `vaultStorageBackend: 'indexedDB'`, op een aparte branch vanaf `02d89d0fcd937d9da49bf6ab1b1f5d70eb163181`. De bevroren WP2.1-kandidaat zelf wijzigt niet. De keuze gaat niet terug naar localStorage zodra de app in gebruik is. Schema 1 blijft actief; geen project-UI, fase-3-start of acceptatie van WP2.1, R08 of R09. Merge en gebruik vragen elk apart akkoord van Geert.

Voor schema 2 nog te regelen: Core vergelijkt lijsten op volgorde. Lijsten moeten dan bij elke wijziging in dezelfde volgorde staan als na `merge()`, anders kan een synchronisatie zonder nieuws ongeslagen invoer kosten (zie Films D20).

### PT-D18 — Omvang van registraties en grenzen (voorstel 26 december 2026, nog niet geaccepteerd)
Aanleiding: [NO-GO voor WP2.1](https://github.com/Gertjun/Project-Tracker/pull/1#issuecomment-8087156365). Geert gaf op 26 december opdracht voor het herstel. De keuzes hieronder zijn een voorstel tot de beoordeling klaar is.
- **Omvang:** bij de referentie (10 projecten, 1.000 items, 10.000 wijzigingen) horen 1.000 acceptaties, 1.000 tests en 100 baselines. Die tellen mee in de 10.000.
- **Geen aparte limiet op registraties.** De harde grens blijft 100.000 wijzigingen per kluis. Daarboven weigert de app nog steeds; dat is tien keer de referentie.
- **Na een conflictkeuze:** een kluis zonder open conflict heeft dezelfde werklimiet als elke andere kluis (2.000.000 stappen). Dat geldt ook zolang er een conflict open staat. De lagere limiet van 200.000 geldt alleen nog voor het zoeken naar de precieze reden van een weigering.
- **Observatiepunten:** juiste punten tellen niet meer mee voor een werklimiet; het maximum van 10.000 punten blijft. De limiet van 2.000.000 geldt alleen nog voor punten die niet in één doorgang te bevestigen zijn. Dit wijzigt een grens uit het geaccepteerde WP2.4; Geert gaf daar op 26 december 2026 akkoord op.
- **Lang offline:** hoe lang een apparaat weg was en wat de andere intussen wijzigden, maakt voor de werklimiet vrijwel niet meer uit. Ook subtaken en wijzigingen aan dezelfde taak tellen niet meer steeds opnieuw mee.
- **Installaties:** maximaal 256 in plaats van 64. Elke nieuwe installatie telt mee, ook na opnieuw installeren.
- **Tijdzone:** de kluis bewaart alleen een naam, geen `+01:00`. Of een apparaat de naam kent, wordt alleen bij een nieuwe wijziging gecontroleerd. Zo is een kluis op elk apparaat even geldig.
- **Leegmaken:** optionele getallen, kleur en projectkalender mogen weer leeg (`null`).

Schema 2 blijft niet actief. Er zijn geen bestaande gegevens in dit model, dus er is geen migratie nodig.

### PT-D19 — Samenvoegen na een gemiste of dubbele conflictkeuze (voorstel 26 december 2026, nog niet geaccepteerd)
Aanleiding: de WP2.3-punten uit de [beoordeling van PR #3](https://github.com/Gertjun/Project-Tracker/pull/3#issuecomment-8092183291). Geert gaf op 26 december opdracht om alle bevindingen te herstellen. De keuzes hieronder zijn een voorstel tot de beoordeling klaar is.
- **Keuze gemist, ander werk:** alles wat een apparaat intussen deed telt mee, ook status, voortgang, nieuwe taken en archiveren. Voorwaarde blijft dat niemand anders ongezien aan hetzelfde record schreef.
- **Keuze gemist, zelfde record:** samenvoegen wordt niet meer geweigerd. Er verschijnt een conflict (`late-change`) tussen de eerdere keuze en de late wijzigingen. De gebruiker houdt de keuze, of past een of meer late wijzigingen alsnog toe.
- **Twee apparaten kozen allebei:** beide mogen al hebben doorgewerkt. De gebruiker kiest één van de twee keuzes; het latere werk van beide blijft behouden. Wat niet op die keuze past, komt terug als `late-change`.
- **Geen automatische winnaar.** Tot er gekozen is, is de hele leesstand onbekend en kan er niets bij. Alle wijzigingen blijven in de historie.

Dit verruimt M2.6k en M2.6l uit het fase-2-contract. Het opslagformaat verandert niet; een keuze mag voortaan ook een eerdere keuze samen met late wijzigingen noemen.

### PT-D20 — Een conflict kiezen nadat er is doorgewerkt (voorstel 26 december 2026, nog niet geaccepteerd)
Geert gaf op 26 december akkoord om dit op te lossen. De keuzes hieronder zijn een voorstel tot de beoordeling klaar is.
- **De keuze gaat alleen over de botsende wijzigingen.** Later werk van beide apparaten blijft behouden als het nog klopt op de gekozen stand.
- **Later werk op de niet-gekozen versie** wordt niet stil toegepast of weggelaten. Het komt terug als `late-change` uit PT-D19.
- **Meerdere wijzigingen van hetzelfde veld op één apparaat:** een latere wijziging kiezen kan alleen samen met de eerdere waarop zij voortbouwt.
- **Tegenstrijdige wijzigingen van twee apparaten** kunnen niet samen worden gekozen. De volgorde beslist nooit.
- **Voortbouwen op de gekozen versie zonder de keuze te hebben gezien** telt gewoon mee. In PT-D19 was dat nog een aparte vraag.
- **Grens:** één keuze mag tot 10.000 wijzigingen noemen en toepassen, was 256. Een gewone wijziging houdt de grens van 256. Dit wijzigt een grens uit WP2.1.

### Acceptatie van PT-D18, PT-D19 en PT-D20, en van WP2.1 (27 december 2026)
Geert accepteert op 27 december 2026 de voorstellen PT-D18, PT-D19 en PT-D20 hierboven, en werkpakket WP2.1 (schema en controle). Hij gaf ook akkoord voor de merge naar `feature/phase-0-design`.

| Besluit | Beoordeelde commit | Onafhankelijke beoordeling | Merge |
|---|---|---|---|
| PT-D18 en WP2.1 | `69b9400e8d31d88a3c228b0dd45128dda3f288ba` | [GO, PR #3](https://github.com/Gertjun/Project-Tracker/pull/3#issuecomment-8115704678) | `2556bf3b481b7884f954f6f19fe38395b58ba471` |
| PT-D19 | `ab4635fae088329a9c9c1980cb3a26a5dcc37d1e` | [GO, PR #4](https://github.com/Gertjun/Project-Tracker/pull/4#issuecomment-8115704990) | `58b1e15706dbea89d45e03679378b08d3c514bc5` |
| PT-D20 | `e8e09b071c1c815929626f51a8c0b1c0a24b6eff` | [GO, PR #5](https://github.com/Gertjun/Project-Tracker/pull/5#issuecomment-8115705276) | `546d2ee1d320d25da5c7262388a9d7efe2b64f3b` |

- PT-D20 wijzigt een grens uit WP2.1: één keuze mag 10.000 wijzigingen noemen. Geert accepteert dat mee.
- WP2.3 blijft open. PT-D21 (PR #6) is niet geaccepteerd; die PR kreeg een [NO-GO](https://github.com/Gertjun/Project-Tracker/pull/6#issuecomment-8115705577).
- Schema 2 blijft uit, in elk geval tot PR #6 is hersteld en opnieuw beoordeeld. Fase 3, release en publicatie vragen apart akkoord.

### PT-D21 — Keuzes op verschillende basis (voorstel 27 december 2026, nog niet geaccepteerd)
Laatste drie bekende blokkades van WP2.3 uit PR #5. De keuzes hieronder zijn een voorstel tot de beoordeling klaar is.
- **Twee apparaten losten verschillende conflicten op, of hetzelfde conflict met andere informatie:** samenvoegen lukt. De gebruiker kiest welke keuze de basis is.
- **De andere keuze blijft gelden waar de basis niets over zegt.** Twee keuzes over verschillende taken blijven dus allebei behouden. Spreken meerdere niet-gekozen keuzes elkaar tegen, dan is dat conflict weer open.
- **Losse projectwijziging tijdens een open conflict:** blokkeert geen keuze en geen samenvoeging meer, ook niet als dat apparaat de keuze miste. Wijzigde iemand anders hetzelfde project, dan volgt een vraag.
- **Een keuze die ook met ander werk botst** kan nu altijd gemaakt worden; over dat andere werk volgt een aparte vraag.
- **Verduidelijking (herstel na NO-GO):** werk dat de gekozen keuze wél zag en liet meetellen, blijft meetellen. Had zij die vraag nog niet beantwoord, dan komt de vraag terug. De andere keuze kan dat werk niet weglaten.
- **Verduidelijking (herstel na de tweede NO-GO):** liet één niet-gekozen keuze werk meetellen en liet een andere het weg, dan blijft het meetellen of komt het terug als vraag.
- **Verduidelijking (herstel na de tweede NO-GO):** gaat een conflict over iets dat na een ander conflict is gemaakt of gewijzigd, dan zijn beide in één keer te kiezen. Bestaat het onderwerp door de gekozen kant niet meer, of was het daar anders, dan volgt over dat tweede conflict een aparte vraag.

### Acceptatie van PT-D21 (27 december 2026)
Geert accepteert op 27 december 2026 het voorstel PT-D21 hierboven, met de drie verduidelijkingen na de NO-GO's. Hij gaf ook akkoord voor de merge naar `feature/phase-0-design`. Dit vervangt de stand over PR #6 in de vorige acceptatie.

| Besluit | Beoordeelde commit | Onafhankelijke beoordeling | Merge |
|---|---|---|---|
| PT-D21 | `e6d1494b9ef9d7071ce2c20409d5d4cace1aa6da` | [GO, PR #6](https://github.com/Gertjun/Project-Tracker/pull/6#issuecomment-8121760207) | `3362df604b2d4c3275f17cd59c983ffec53a2ca2` |

- WP2.3 als werkpakket blijft open tot Geert het apart accepteert.
- Schema 2 blijft uit. Activering, fase 3, release en publicatie vragen apart akkoord.

### Acceptatie van WP2.3 (28 december 2026)
Geert accepteert op 28 december 2026 werkpakket WP2.3 (samenvoegen, gelijktijdige wijzigingen en conflicten). Hij gaf ook akkoord voor de merge van PR #7 naar `feature/phase-0-design`. Dit vervangt de stand over WP2.3 in de vorige acceptaties.

| Besluit | Beoordeelde commit | Onafhankelijke beoordeling | Merge |
|---|---|---|---|
| WP2.3 | `fbb45c38c46a05fffe313d1efc435ad5f2919b42` | [GO, PR #7](https://github.com/Gertjun/Project-Tracker/pull/7#issuecomment-8147553299) | `1ae55f5dd9e2714d4c5a718f197511f2eacc2f14` |

Besluiten van Geert over een acceptatie, van 27 en 28 december 2026, uitgewerkt in M2.7o van het [contract](docs/phase-2/CONTRACT.md):
- **Botsende wijziging van de geaccepteerde inhoud:** beëindigt de acceptatie, ook als zij niet wordt gekozen.
- **Project of bovenliggend item geannuleerd door een apparaat dat de taak eronder niet kende:** wordt dat teruggedraaid of niet gekozen, dan mag de acceptatie terugkomen.
- **Oude inhoud ongewijzigd opnieuw opgeslagen en niet gekozen:** de acceptatie blijft staan.
- **Criterium gewijzigd naast een acceptatie:** geen aparte keuze; opnieuw accepteren volstaat. Gewicht naast een andere scopewijziging wordt gecombineerd.
- **Tussentijdse wijziging aan een nog niet te accepteren taak, of een wijziging vanaf een oude stand** (vroeger bovenliggend item geannuleerd, weggehaald criterium inhoudelijk gewijzigd of weggehaald kind heropend): de acceptatie mag vervallen, ook waar zij op `3a871ff` bleef staan.

- Schema 2 blijft uit. Activering, fase 3, release en publicatie vragen apart akkoord.

### PT-D22 — Schrijfgrens en aansluiting van WP2.2 (28 december 2026)
Geert gaf op 28 december 2026 akkoord op de inventarisatie van WP2.2 en op deze zes besluiten. De uitvoering wordt per stap apart beoordeeld.
- **Eigen maker-ID:** de app bewaart een eigen ID in de versleutelde app-instellingen van het apparaat. De Core-context geeft het apparaat-ID niet. Dit vervangt in M2.6g het gebruik van het apparaat-ID; uitvoering volgt bij de aansluiting (stap 2).
- **Historie kan alleen groeien:** de app bewaakt dat zelf. Schermen krijgen `ctx.update` niet, alleen domeinopdrachten.
- **Automatisch synchroniseren na een geweigerde opdracht:** Core zet een geplande synchronisatie dan stil. Dat wordt ook in Core gemeld en hersteld, los van WP2.2.
- **Geen controlegetal per wijziging.** Laat een foutieve app een effect uit een groep weg, dan merkt een apparaat zonder het origineel dat niet. Dat is een aanvaarde grens. Een afgebroken download wordt wel geweigerd.
- **Snelheid:** hoogstens 1 s per opdracht bij 10.000 eenvoudige wijzigingen in Chromium. Zware kluizen en de iPhone worden vóór schema 2 apart gemeten.
- **Risiconummers:** R09 blijft vertrouwelijkheid. Geheugen en snelheid heten voortaan R19. Oudere teksten met R09 voor snelheid blijven staan.

Stappen, elk een eigen PR: 1 schrijfgrens, 2 aansluiting op de echte context, 3 bewijs met IndexedDB in CI, 4 snelheid. WP2.2 blijft open tot Geert het apart accepteert. Schema 2 blijft uit.

### Acceptatie van WP2.2 (28 december 2026)
Geert accepteert op 28 december 2026 werkpakket WP2.2 (opdrachten) op `ba0a9c6d3fe1a7339a87f59d8fb3cafb52d3f16a`. Dit vervangt de stand over WP2.2 in PT-D22 en de vorige acceptaties.

| Stap | Beoordeelde commit | Onafhankelijke beoordeling | Merge |
|---|---|---|---|
| 1 Schrijfgrens | `5cb1aa670b6b01caa7115cd1de3db6c939777b88` | [GO achteraf, PR #8](https://github.com/Gertjun/Project-Tracker/pull/8#issuecomment-8164719954) | `883aafa6de4ef27c4de7b28d03eb2520d6d4e762` |
| 2 Aansluiting op de Core-context | `a63b0ac501e28122da81103e91787f12e55587f7` | [GO, PR #9](https://github.com/Gertjun/Project-Tracker/pull/9#issuecomment-8158441551) | `c918e941180cb598498cf9fc9f0b696e0860c9ec` |
| 3 Opslagproeven in de CI | `aabc434a468618d561396a98284dfb1f340cba5d` | [GO, PR #13](https://github.com/Gertjun/Project-Tracker/pull/13#issuecomment-8160727933) | `21d1430b83783b8c06a5c6d426db24d184f0c92c` |
| 4 Snelheid | `c5b0c27ba483f0849c53587d791fd348b55f0f57` | [GO, PR #14](https://github.com/Gertjun/Project-Tracker/pull/14#issuecomment-8161532086) | `ba0a9c6d3fe1a7339a87f59d8fb3cafb52d3f16a` |

- **Stap 1** is pas na de merge onafhankelijk beoordeeld. De GO geldt samen met de herstellingen uit stap 2. Geert bevestigde de acceptatie nadat die beoordeling er was.
- **Snelheid (aanvulling op PT-D22):** de grens van 1 s geldt op de testmachine van GitHub (CI), voor taken toevoegen en wijzigen. Een tragere computer kan erboven komen; gemeten is 0,8 tot 1,6 s.
- **Apart te meten vóór schema 2 (R19):** historie met veel archiveringen, heropeningen of afhankelijkheden, samen met de iPhone en zware kluizen.
- Niet getest: iPhone, iPad, Safari, Windows, echte passkeys en echt GitHub.
- Schema 2 blijft uit. Activering, fase 3, release en publicatie vragen apart akkoord.

### PT-D23 — Herstel en synchronisatie, WP2.5 (29 december 2026)
Geert gaf op 29 december 2026 akkoord op zes adviezen na een inventarisatie op `13a5c4a`. De bevindingen staan in M2.9a van de [voortgang](docs/phase-2/PROGRESS.md).
- **Core v1.12.3 eerst**, in een aparte distributie-PR.
- **Gekopieerd apparaat:** twee kopieën met hetzelfde maker-ID die los van elkaar doorwerkten, worden blijvend geweigerd. De app beschrijft een uitweg: de kopie bekijken, lokaal wissen en opnieuw koppelen. Werk dat alleen op de kopie staat, voert de gebruiker opnieuw in. Omnummeren of de maker wijzigen blijft verboden.
- **Punten voor Core:** vage foutmeldingen, onnodig afschermen na een synchronisatiefout en uploads zonder nieuws worden gemeld. Zij moeten vóór schema 2 zijn opgelost. WP2.5 wacht er niet op.
- **Back-up vult aan:** herstel zet niets terug. Het voorbeeld zegt dat in gewone taal. Een oude waarde terugzetten wordt later een gewone nieuwe wijziging, te ontwerpen in fase 3.
- **Snelheid:** synchroniseren duurt hoogstens 10 s bij 10.000 wijzigingen, op de testmachine van GitHub (CI). De iPhone wordt vóór schema 2 gemeten.
- **Bewijs:** nagebootst GitHub en een virtuele passkey volstaan voor WP2.5. Echte apparaten, echte passkeys en echt GitHub blijven verplicht vóór schema 2.

Stappen, elk een eigen PR met onafhankelijke beoordeling: 1 Core v1.12.3 en deze besluiten, 2 herstel, 3 synchronisatie, 4 snelheid. WP2.5 blijft open tot Geert het apart accepteert. Schema 2 blijft uit. Merge, release en publicatie vragen apart akkoord.

### WP2.5 stap 4 — PT-D23, meetregel van 1 januari 2027

[Geert heeft de meetregel goedgekeurd](https://github.com/Gertjun/Project-Tracker/pull/22#issuecomment-8277051600). Toets iedere afzonderlijke synchronisatieactie op GitHub CI aan maximaal 10.000 ms in elk van drie nieuwe profielparen. Behoud alle metingen en controleer de volledige inhoud en offline heropening. Meet de doorlooptijd van de hele uitwisseling rechtstreeks en rapporteer apart. Er is geen acceptatie op eerdere diagnostische resultaten. WP2.5 en de onafhankelijke eindbeoordeling blijven open. Schema 1 en 17/54 blijven ongewijzigd.

### Acceptatie van WP2.5 (1 januari 2027)
Geert accepteerde op 1 januari 2027 werkpakket WP2.5 (herstel en synchronisatie) en gaf akkoord op de merge van #23 ([vastlegging](https://github.com/Gertjun/Project-Tracker/pull/23#issuecomment-8287436659)). Dit vervangt de stand over WP2.5 in PT-D23 en de meetregel hierboven.

| Stap | Beoordeelde commit | Onafhankelijke beoordeling | Merge |
|---|---|---|---|
| 1 Core v1.12.3 | `9fcdee2df59c383ae85bc91031e20399fbb641e4` | [GO, PR #17](https://github.com/Gertjun/Project-Tracker/pull/17#issuecomment-8171914987) | `760d372a047b8b1f8615f0ba7d204200dc44c45c` |
| 2 Herstel | `fbd0ac4a0ccc620bb64c28a88428c5c17059846b` | [GO, PR #18](https://github.com/Gertjun/Project-Tracker/pull/18#issuecomment-8181726427) | `64c91ba70cd8a103f8ca24975f31f5f73230a9ab` |
| 3 Synchronisatie | `814638d6360caf86c915571d67eea2a67e5fa9e9` | [achteraf, in PR #23](https://github.com/Gertjun/Project-Tracker/pull/23#issuecomment-8282977784) | `50afbdce1f3530ca688c65ec1e1d58fe80321647` |
| 4 Snelheid | `26502fbe616fc37dbac84a1ff0f4577127dd7ac6` | [technisch akkoord, PR #23](https://github.com/Gertjun/Project-Tracker/pull/23#issuecomment-8282977784) | `7dafd9e6d6ae94c99af81547dbc09962cdfcf4b9` |

- **Stap 3** is op 29 december gemerged zonder vastgelegde voorafgaande beoordeling en zonder vastgelegd mergeakkoord in PR #20. De eindbeoordeling van 1 januari dekt stap 3 alsnog, vóór de acceptatie.
- **PR #22** is niet apart gemerged. GitHub sloot die als gemerged, omdat #23 op dezelfde commits verder bouwt.
- **Snelheid:** 14 acties bleven op GitHub CI onder 10 s, de langste duurde 8,9 s ([meting](https://github.com/Gertjun/Project-Tracker/actions/runs/53118889320/job/164489401596)). Lokaal kwamen 11 van de 14 erboven. De hele uitwisseling duurde 21,7 tot 21,8 s; daarvoor geldt geen grens.
- **Vóór schema 2** blijven nodig: [#16](https://github.com/Gertjun/Project-Tracker/issues/16), en proeven op iPhone, iPad, Safari en Windows, met camera, echte passkeys, echt GitHub en zware kluizen.
- Schema 2 blijft uit. Activering, fase 3, release en publicatie vragen apart akkoord.
