# PT-D15 – capaciteit van versleutelde kluizen (voorstel)
## Bewezen afwijking
- Officiële Core v1.11.0, tag 373d9587cb36ff03c7bde0dd0182d989de860904.
- [CI 47348716805](https://github.com/Gertjun/Project-Tracker/actions/runs/47348716805), job 145095163603, exacte app-head 36bb2e20fd4a2099d977086566f1b2a46d9c4218. 112/112 Node, pin/distributie/gewone foundation-browser groen; aanvullende capaciteits-/diagnoseassertie faalt.
- Referentiefixture (10 projecten, 1000 items, 10000 events, 1 checkpoint): 4197132 bytes JSON. Voor de opslagproef een synthetische ASCII-payload met exact die UTF-8-omvang, géén domeingegevens; lege afzonderlijke Chromium-context, echte Core AES-GCM/Base64, localStorage, revisionBound commit. Recovery-envelop 5596504 bytes. Quotaweigering; vorige opgeslagen bytes, revisie en ontsleutelde inhoud behouden; actuele revisie pending, flush weigert, geheugen en recovery-envelop intact. Geen bewijs van duurzaamheid van de nieuwe revisie, geen platformbrede capaciteitsgrens. Directe fout meldt volle opslag, status generiek door Core save/getStorageStatus (name wordt vóór message gekozen). Geen live gegevens.
- Core DECISIONS.md stelt terecht dat URL-paden/prefixes geen browserbeveiligingsgrens zijn: localStorage en IndexedDB delen origin-bevoegdheden. Andere apps kunnen dezelfde originquota gebruiken; geïsoleerde proef is dus geen worst-case. Geen echte data of andere apps benaderd.
## Keuzes
1. Alleen compressie vóór encryptie: mogelijk tijdelijk ruimtewinst, maar geen harde garantie voor groei, slecht comprimeerbare inhoud of stressvolume. Nieuwe formaat-/compatibiliteitsvraag. Niet als enige oplossing aanbevelen.
2. Historie afkappen of automatisch compacteren: strijdig met geaccepteerde historische integriteit; uitgesloten.
3. Opt-in duurzame IndexedDB-backend voor versleutelde kluis: aanbevolen ontwerprichting, asynchrone transactionele opslag en aanzienlijk ruimere praktische capaciteit, geen onbeperkte quota of bescherming tegen origin-eviction. Geen lokale Core-fork.
## Voorgestelde centrale contracten en poorten
- Eerst inventarisatie van alle huidige synchrone storage-afhankelijkheden, vault/shell/sync/pairing/restore/reload, session lock en externe wijzigingsdetectie. Ontwerp data- en metadatatransacties, commitbevestiging, exclusieve sessies, revision/session generation checks in async transaction. Geen automatische fallback naar oudere localStorage-snapshot of twee autoritatieve kopieën.
- Opt-in per app, bestaande localStorage-apps en officiële oude envelopes/backup/remote format blijven compatibel; geen wijziging aan andere apps. Opslag uitsluitend versleutelde envelop en noodzakelijke minimale metadata; geen plaintext in IndexedDB/logs. D30 preview/cancel/active key, D31 device settings en D32 stale guard blijven intact.
- Veilige migratie: lees en verifieer bestaande kluis, atomair schrijven en teruglezen in nieuw backend, bevestig dezelfde historie/revisie/sleutelmetadata; pas daarna omschakelen. Bij fout of crash oude duurzame bron behouden, expliciete recovery, geen stil verlies of dubbele autoritatieve bron. Oude clients mogen nieuw backend niet terugschrijven; uitwerking vóór implementatie. Geen automatische verwijdering van historie.
- Quota-specifieke diagnostiek, pending/retry/recovery, fail closed bij blocked/open/versionchange/abort/eviction en externe opslagconflict. Offline heropenen. Eigendom en isolatie per app-prefix, geen claim op XSS-isolatie.
- Onafhankelijk bewijs op exacte Core-kandidaat: legacy regressies, transactionele fault injection, migratie/crash/retry, D30/D32 races, multi-tab/session, browser op referentieomvang en stressvolume, daadwerkelijk durable reopen en recovery. Geen capaciteitsacceptatie op louter geheugenreplay of export. Project Tracker: na officiële release bytegetrouwe pin, volledige domeinfixture en twee-client/large-remote sync inclusief blobs-fallback, offline reload en oudere clientweigering. Native iPhone/iPad/Windows afzonderlijk; quota en persistentie niet garanderen.
## Besluitstatus
PT-D15 nog niet geaccepteerd. Alleen voorstel en karakterisering; geen Core-/APP-runtimewijziging. Fase 2 blijft open; schema 1 actief. Onafhankelijke domeinwerkzaamheden kunnen doorgaan binnen bestaande scope; geen merge, tag of publicatie zonder akkoord.

## Formele ontwerpacceptatie
Opdrachtgever accepteert PT-D15 op 4 december 2026, inclusief centrale optionele IndexedDB-opslag, veilige migratie, backwards compatibility, behoud D30–D32 en quotadiagnose; afzonderlijke [D33 PR #83](https://github.com/Gertjun/PWA-Core/pull/83) op immutable 1.11.0. Geen release/merge of appactivering zonder afzonderlijk akkoord; actieve schema 1 en pin 1.11.0 blijven. Bewezen capaciteitstekort blijft open tot volledig geïntegreerde duurzame kluisproef.


## Integrale R08/R09-validatievoorbereiding – 5 december 2026

Dit is een uitvoeringsmatrix binnen de al geaccepteerde PT-D15-scope, geen nieuwe acceptatiecriteria of formele acceptatie. App-kandidaat `b8ca250afef63cbec8c7cf5a7b34b92cc756a42c`, [CI 47507926860](https://github.com/Gertjun/Project-Tracker/actions/runs/47507926860), job 145636363018: 125/125 Node, 0 fail/skip. PERF_STRESS_DOMAIN: 100.000 events, 10.000 items, 10 projecten, 1 checkpoint, 44.365.729 bytes; replay 3210 ms, checkpoint+validatie 10970 ms, heapmomentopname 328.357.224 bytes. De aparte lineaire proef: 38.370.369 bytes, index 528 ms, replay 1465 ms, heapmomentopname 259.264.208 bytes. Deze eindmomentopnames meten geen piek; verschillende CI-runs vormen geen gecontroleerde A/B-meting.

Core-kandidaat `1e4b6305ec5ecfe756112bf4778901cf903a6f25`, [CI 47507928119](https://github.com/Gertjun/PWA-Core/actions/runs/47507928119), job 145636366543: 246/246 Node, 0 fail/skip, D33_STORAGE_M3B meldt referentie/stress duurzaam (4.197.132/44.365.729 plaintext bytes naar 5.596.504/59.154.632 encrypted bytes; write 230/2761 ms, reopen 189/2329 ms), D30–D32, reset en offlineTwoTabReset true. Synthetische byte-equivalenten, niet de echte app-domeinfixture; vooraf geladen tabbladen, geen native of cold-startbewijs. D33 is nog geen officiële release.

| Proef | Vereist bewijs | Uitvoergrens |
|---|---|---|
| R08-A officiële distributie | Onafhankelijke release/tag/ZIP/sidecar- en manifestcontrole, pin/precache, ongewijzigde Core-bestanden | Pas na expliciete Core-release en gecontroleerde integratie |
| R08-B referentie en stress | Volledige schema-2 synthetische domeinfixture (referentie en stress), app-validator vóór installatie, encryptie en echte duurzame IndexedDB-commit; sluiten, heropenen, event-ID's/causale frontiers/checkpoints en volledige payloadgelijkheid | Geïsoleerde app-testcontext; nog geen schema-2-productieactivatie |
| R08-C onderbroken migratie | Werkelijke schema-1-bron, falen vóór/na staging en marker, exact herlezen; geen verlies van sleutel, actor, device-settings, Core-ledger of eventhistorie; oude clientweigering | Echte browserstores, uitsluitend synthetische accounts |
| R08-D fout en herstel | Quota, abort vóór transactiecommit, blocked/versionchange, ontbrekende marker/record, pending, expliciete retry en versleutelde recovery; geen onterechte bevestiging van nieuwe revisie | Geen stille fallback of destructieve reset |
| R08-E sync en offline | Twee onafhankelijke clients, divergerende geldige events, 409 retry, grote remote/mock blobs-fallback, mislukte upload/ack, heropening zonder netwerk inclusief service-worker cold start | Gemockt transport; geen SyncData-toegang. Multipart afzonderlijke centrale afhankelijkheid voor grotere transporten |
| R09-A vergelijkbare prestatie | Dezelfde fixture, omgeving, fasegrenzen en herhalingen; rapporteer medianen en spreiding voor constructie, replay, validatie, encryptie/serialisatie, commit, unlock/reopen en sync | Meet instrumentatie-overhead apart; niet afleiden uit losse CI-tijden |
| R09-B geheugen | Procespiek-RSS/PSS, browser/renderer afzonderlijk waar mogelijk, heapmomentopnames met expliciet meetmoment; fixtureconstructie scheiden van live payloadverwerking; beschrijf samplinginterval en ontbrekende metingen | Geen geheugenacceptatie uit één heapmomentopname |
| R09-C platform | iPhone/iPad Safari en geïnstalleerde PWA, Windows Chrome/Edge: heropenen, druk op geheugen/opslag, privacy, sessie, herstel en representatieve interactie | Fysieke acceptatie afzonderlijk; geen extrapolatie van Linux Chromium naar iOS |

Optimalisaties mogen uitsluitend tijdelijke kopieën, herhaalde onafhankelijke reconstructie of representatie-overhead verminderen, met differentiële proeven, negatieve mutatie-/aliasingproeven en behoud van alle causale en cryptografische controles. Geen automatische historiecompactie, permanente afgeleide autoriteit, blinde LWW, versoepeling van replaylimieten of verlies van events/checkpoints. Voor elke vergelijking exacte kandidaat, testomgeving, fixture en onafhankelijke CI vastleggen. R08 en R09 blijven open; de testmatrix geeft geen toestemming voor een release, pinwijziging, schema-2-activering of fase 3.

### R09 – begrensde tijdelijke checkpointvergelijking

De fase-2-kandidaat vergelijkt checkpointmetadata en vervolgens ieder snapshotrecord in canonieke volgorde, in plaats van twee volledige canonieke snapshotobjecten en JSON-strings tegelijk op te bouwen. Voor geldige JSON-payloads dezelfde inhoudelijke gelijkheid; lengte, volgorde en alle velden worden gecontroleerd. Sparse arrays worden geweigerd. Geen verandering aan replay, eventhistorie, projectieversie, checkpointcontract, werklimiet of kandidaatinstallatiecriteria. Differentieproef tegen de eerdere canonieke gelijkheid met omgekeerde sleutelvolgorde, ontbrekende/extra/verwisselde records en vervalsingen aan begin/einde; bestaande stress- en conflictproeven blijven. Verwachte reductie van tijdelijke allocaties bij vergelijking, nog geen gemeten procespiek of gecontroleerde A/B-claim. Nieuwe onafhankelijke CI vereist; R09 blijft open.

### R09 – onafhankelijke gecontroleerde vergelijking

[CI 47532122024](https://github.com/Gertjun/Project-Tracker/actions/runs/47532122024), job 145711428421, exact 11c385a4af9d62f1db14277a898cefdd0ed216a8 / tree 7d96fa3d157bed17f717389f84477804c809d19e: 126/126 Node, 0 fail/skip, inclusief differentieproef en volledige stressfixture. PERF_STRESS_DOMAIN 44.365.729 bytes, replay 2399 ms, checkpoint+validatie 8455 ms, heapmomentopname 346.548.656 bytes. Losse CI-tijden zijn geen A/B-bewijs; heapmomentopname hoger dan eerdere kandidaat.

Nieuwe CI-meetstap: exact baseline 1cc5cb6dbb9cffb36c8f46fd3876f6979d723483 en actuele kandidaat, dezelfde stressfixture (testbody exact vergeleken), drie afzonderlijke Node-processen per variant, volgorde afwisselend, dezelfde Linux-runner. GNU time max RSS in KiB voor gehele proces inclusief fixtureconstructie, replay, validatie en diagnostiek; daarnaast bestaande tijd-/heapmetingen, min/mediaan/max. Geen PSS/renderer-/native claim, geen timingdrempel. Normale volledige regressies blijven verplicht. Geen wijziging aan runtime, pin, schema of criteria. R09 blijft open.

### R09 – eerste gecontroleerde meetresultaat en vervolgoptimalisatie

[CI 47532872073](https://github.com/Gertjun/Project-Tracker/actions/runs/47532872073), job 145713739015, exact f41deb2814ba084096dc7ed3854374e0b98a469b / tree 13bf94dabedd3f37778ef78c55381590bc631083: 126/126 Node, 0 fail/skip, foundation en meetstap geslaagd. Linux x64 Node v22.23.5, 3 verse processen per variant, identieke 44.365.729 bytes fixture. Baseline maxRSS KiB 729264/575436/711392 (mediaan 711392); kandidaat 624576/700388/738048 (mediaan 700388). Mediaan -1,55%, maximum +1,20%, overlappende spreiding. Replaymediaan 3409/3438 ms; checkpoint+validatie 10352/10841 ms. Geen overtuigende piekgeheugen- of tijdwinst. R09 niet geaccepteerd.

Vervolg: projectAndAssertCheckpoints berekent de volledige projectie intern en mag deze uitsluitend binnen dezelfde synchrone validatie hergebruiken bij known, exacte maximale frontier en volledige causale closure. Andere frontiers en conflicten blijven zelfstandig replayen. Geen caller-aangeleverde projectie of persistente cache; identiteitscontrole, replaywerkbudget, recordvergelijking en historische observaties blijven intact. Differentieel bewijs tegen afzonderlijke projectHistory + assertCheckpoints, met historische, omgekeerde, onbekende, niet-maximale, conflicterende en vervalste frontiers/snapshots en caller-mutatie. Nieuwe exacte CI en dezelfde gecontroleerde meetstap vereist.

### R09 – resultaat hergebruik volledige projectie

[CI 47533295203](https://github.com/Gertjun/Project-Tracker/actions/runs/47533295203), job 145715070308, kandidaat `369079ecf9d808178f24199db76afc7bce7dc187`. 127/127 Node, officiële Core-distributie, pin/precache, foundation in Chromium en de gecontroleerde A/B-meting geslaagd. Linux x64, Node v22.23.5, drie verse processen per variant, 100.000 synthetische events en 44.365.729 bytes.

| Maatstaf | Referentie | Kandidaat |
|---|---:|---:|
| Procespiek-RSS min/mediaan/max (KiB) | 570.076 / 585.860 / 643.416 | 581.256 / 586.080 / 642.636 |
| Replay mediaan (ms) | 3.710 | 3.627 |
| Checkpoint en validatie mediaan (ms) | 11.797 | 8.367 |
| Heapmomentopname mediaan (bytes) | 358.334.832 | 434.579.632 |

Checkpoint en validatie kosten in deze proef mediaan 29,1% minder tijd. De mediane procespiek ligt 0,04% hoger. De spreiding overlapt en de heapmomentopname is hoger. R09 blijft open. De meting omvat fixtureconstructie en het volledige Node-proces. De browser- en platformproeven uit de R09-matrix staan open. R08 blijft afhankelijk van de officiële transactionele Core-opslag.

Vervolgmeting: houd fixture en platform gelijk en meet fixtureconstructie afzonderlijk van checkpointvalidatie. Vergelijk met zowel de historische referentie als deze kandidaat om de bijdrage van een volgende wijziging te isoleren. `projectHistory` en collectieve checkpointvalidatie bouwen ieder een eventindex. Een volgende kandidaat kan intern hergebruik van die index onderzoeken, met behoud van zelfstandige verificatie voor andere frontiers, foutcodes, werkbudget en validatie bij de publieke aanroepgrenzen.

### R09 – proef met hergebruik van de eventindex

[CI 47625645649](https://github.com/Gertjun/Project-Tracker/actions/runs/47625645649) op `461f189db02920deb78027d66927f47712023778` leverde 127/127 Node-tests, Chromium en een volledige A/B-meting op. Tegen de historische referentie daalde de mediane checkpoint- en validatietijd van 12.144 naar 8.241 ms. De mediane procespiek steeg van 642.856 naar 786.372 KiB (+22,3%). De kandidaatmetingen liepen uiteen van 641.040 tot 790.156 KiB. De historische referentie is gelijk aan die van de voorgaande meting. Deze opzet isoleert de nieuwe wijziging niet.

De proefwijziging is teruggenomen op `ab0f0b8645d3511f9f4fa02a15c350f2f5d959da`. De volgende geheugentest vergelijkt varianten op dezelfde runner rechtstreeks met de eerder gevalideerde runtime en meet fixtureconstructie en validatie apart. R09 blijft open.


### R09 — meetmethode met twee referenties (6 december 2026)
Test-only kandidaat vanaf `a1ece68ee88bb956f84f7ed05763119e09e727b5`. Historische referentie `1cc5cb6dbb9cffb36c8f46fd3876f6979d723483`; directe gevalideerde runtime `369079ecf9d808178f24199db76afc7bce7dc187` (CI 47533295203). GitHub compare bevestigt geen verschil in js/ tussen laatstgenoemde runtime en de uitgangs-HEAD. De drie stress-testbodies en ID-helper zijn exact gelijk. De meettool instrumenteert alleen een tijdelijk, opgeruimd sibling-testbestand per checkout. Drie afwisselende volgordes op dezelfde runner, per variant drie verse fixture-only processen en drie verse volledige processen. Volledige bestaande stressasserties, 100.000 events/10.000 items/10 projecten/1 checkpoint/44.365.729 bytes, reguliere Node-, pin-, distributie- en browserproeven blijven verplicht. Fixture-only heeft een eigen gemeten procespiek en constructietijd; volledige processen rapporteren totale GNU time RSS-piek, fixture- en validatiegrensmomentopnames, cumulatieve piek tot de grens en bestaande replay/validatietijd. Verschil tussen twee pieken is geen geïsoleerde validatiepiek. Geen gewijzigde runtime, Core-pin, schema of acceptatiecriteria, geen nieuwe prestatieclaim; exacte onafhankelijke CI en native metingen blijven nodig. Instrumentatieankers en identieke oorspronkelijke workload lokaal tegen de drie exacte bronnen gecontroleerd; geen volledige Node-run lokaal uitgevoerd. R09 blijft open.


### R09 — onafhankelijke uitkomst twee-referentiemeting
[CI 47654825802](https://github.com/Gertjun/Project-Tracker/actions/runs/47654825802), job 146098720420, exact `1a904aec090664f25ff5b85f873a0761e9e70005` / tree `55cd33a1c15d832abe71dc4fcbcf18d472a0d503`: 127/127 Node, 0 fail/skip, distributie/pin/precache, foundation Chromium en alle 18 afzonderlijke R09-processen geslaagd. Linux x64 Node v22.23.5. De fixture blijft exact 100.000 events, 10.000 items, 10 projecten, 1 checkpoint en 44.365.729 bytes.

| Maatstaf (min/mediaan/max) | Historisch 1cc5cb6 | Directe referentie 369079e | Kandidaat 1a904ae |
|---|---:|---:|---:|
| Fixture-only piek-RSS (KiB) | 144240/145376/145820 | 142972/145232/146028 | 143408/145764/145988 |
| Volledige piek-RSS (KiB) | 703060/714852/741144 | 581944/588872/610240 | 582392/590600/669608 |
| Fixture-only constructie (ms) | 142/143/148 | 142/142/152 | 140/142/144 |
| Replay (ms) | 3045/3167/3170 | 3136/3205/3274 | 3031/3139/3220 |
| Checkpoint + validatie (ms) | 9354/10143/10410 | 7357/7451/7516 | 7194/7642/7755 |
| RSS op validatiegrens (bytes) | 633622528/644882432/672477184 | 506384384/513564672/524021760 | 503918592/506720256/515235840 |

De huidige kandidaat heeft 17,38% lagere mediane volledige piek-RSS dan de historische referentie; de directe referentie 17,62% lager. De directe referentie en kandidaat hebben dezelfde js/-runtime; het verschil van +0,29% in mediane piek en de hogere kandidaatmaximumwaarde (+9,73%) zijn geen runtime-effectbewijs. De spreiding in deze serie ondersteunt een gunstige historische vergelijking, maar niet een algemene capaciteitsgarantie. Fixture-only pieken zijn vergelijkbaar. De checkpointsnelheid is in deze serie circa 24,7% beter dan historisch. De eerdere metingen blijven historisch bewijs met hun eigen runners/spreiding; geen herweging of vervanging. Geen aftrekking van pieken, geen renderer- of fysieke iOS/Windows-piekmeting. R09 blijft open; R08 wacht officiële D33. De volgende nieuwe runtimeproef moet tegen de directe referentie én historische referentie dezelfde meetmethode gebruiken.


### R09 — compacte vectorrepresentatie bij één actor
Afgebakende optimalisatie van de nog niet in APP geactiveerde schema-2-eventindex. Na ongewijzigde volledige eventvalidatie en actoridentiteitstelling bewaart een enkel-actorindex een scalaire causale observatie per event in plaats van een afzonderlijke Map. Bij nul of meerdere actoren blijft de bestaande vector-Map-route gelden. De Kahn-volgorde, alle parent-/cyclus-/actor-/resolutiechecks, foutcodes, workbudget, byId/byActor, closure en happensBefore blijven behouden; geen gebruik van tijdstempels, geen wijziging aan events, geen indexcache of caller-aangeleverd bewijs. De scalair is de vastgelegde observatie, niet een later gemuteerde eventwaarde. Nieuwe onafhankelijke graaftraversaltest (niet gebaseerd op vectorwaarden), omgekeerde/verschoven volgorde, redundante ouders, ongeldige actor-/parent-/resolutie-/frontier-/cyclusgevallen en lege index. Bestaande multi-actor- en conflictregressies behouden. Geen wijziging aan actieve app-entry, SW, schema 1, officiële Core-pin of stressfixture; geen releaseversiebump voor geïsoleerde kandidaatcode. Vergelijk met beide exacte R09-referenties op dezelfde runner. Nieuwe onafhankelijke CI vereist, geen geheugenwinstclaim vóór bewijs; bij ongunstige meting herbeoordelen of terugnemen. R08/R09 en fase 2 open.


### R09 — onafhankelijke uitkomst compacte actorvectoren
[CI 47659558700](https://github.com/Gertjun/Project-Tracker/actions/runs/47659558700), job 146113723391, exact `a003c67ce7aba132b7d5d06df3c995bdd8c77c5d` / tree `251712e17d2b87121d23a169b428c53b5f4e4fbe`: 129/129 Node, 0 fail/skip, distributie/pin/precache, foundation en alle 18 meetprocessen groen. Linux x64 Node v22.23.5.

| Maatstaf (min/mediaan/max) | Historisch | Directe referentie | Compacte kandidaat |
|---|---:|---:|---:|
| Fixture-only piek-RSS (KiB) | 143832/145668/146348 | 143372/143508/144152 | 143628/145180/146036 |
| Volledige piek-RSS (KiB) | 640848/641796/761628 | 579512/580220/763380 | 518144/582568/601548 |
| Replay (ms) | 3875/4144/4236 | 3730/4101/4117 | 3917/3957/4158 |
| Checkpoint+validatie (ms) | 12918/13078/13902 | 8602/9743/9953 | 9193/9257/9835 |
| RSS validatiegrens (bytes) | 474480640/481853440/648269824 | 503914496/504561664/521891840 | 377118720/400703488/410509312 |

Mediaan volledige piek +0,40% versus directe referentie, maximum -21,20%, mediane grensmomentopname -20,58%, mediane heapmomentopname -55,36%, checkpointtijd -4,99%. Historisch mediaan -9,23%. Geen overtuigende totale piekreductie; voorlopig behouden wegens functionele regressies en gunstige tussenmetingen. Resultaten zijn geen native of browserbewijs. R09 open.

### R09 — herhaalmeting en gecontroleerde twee-actor-karakterisering
Dezelfde drie exacte checkouts en onveranderde stress-testbody/ID-helper. Tijdelijke instrumentatie krijgt twee scenario's: originele enkel-actorfixture (44.365.729 bytes) en dezelfde lineaire causaliteit, 100.000 events, 10.000 workitems, 10 projecten, 1 checkpoint met afwisselend twee actoren en onafhankelijke aaneengesloten actorvolgnummers (44.354.622 bytes; verschil uitsluitend lengte actorSeq in JSON). De actor-ID's hebben dezelfde lengte; de event-ID, effecten, ouders, observatie en alle oorspronkelijke assertions blijven gelijk. Geen vergelijkbare claim voor echte vertakkingen: daarvoor blijven de functionele conflictproeven leidend. Per scenario drie volgordes × drie varianten × fixture-only/full = 18 verse processen; totaal 36. Vergelijk binnen hetzelfde scenario en runner, niet over scenario's als runtime-effect. Nieuwe tijdelijke instrumentatie identiek toegepast op historische en directe referentie en kandidaat. Geen domein-, app-, Core-pin-, schema- of acceptatiecriteriumwijziging. Onafhankelijke exacte CI vereist. R09 blijft open tot representatieve browser-/platformmetingen.


### R09 — onafhankelijke herhaalmeting twee scenario's
[CI 47671389283](https://github.com/Gertjun/Project-Tracker/actions/runs/47671389283), job 146151091748, exact `263aecf279e32b4383b053bf2573db56a3640a7e` / tree `52840e8879354511a973b051093b1050e3ecbfce`: 129/129 Node, 0 fail/skip, distributie/pin/precache, foundation en alle 36 meetprocessen groen. Linux x64 Node v22.23.5. Historisch/directe referentie/kandidaat:

| Scenario / maatstaf | Historisch | Directe referentie | Kandidaat |
|---|---:|---:|---:|
| Eén actor piek-RSS min/mediaan/max (KiB) | 566256/567176/706732 | 581728/597320/609532 | 520240/549528/588700 |
| Eén actor checkpoint+validatie mediaan (ms) | 10209 | 7440 | 7226 |
| Eén actor RSS validatiegrens mediaan (B) | 494407680 | 521707520 | 387555328 |
| Twee actoren piek-RSS min/mediaan/max (KiB) | 596240/601004/644020 | 600240/603460/605736 | 598676/599804/603108 |
| Twee actoren checkpoint+validatie mediaan (ms) | 10580 | 7755 | 7753 |
| Twee actoren RSS validatiegrens mediaan (B) | 510222336 | 528142336 | 524767232 |

Eén actor in herhaling -8,00% mediane piek en -25,71% validatiegrens tegenover directe referentie; eerdere serie +0,40% piek, gunstige grens in beide series. Twee actoren -0,61% mediane piek, geen materiële regressie aangetoond in deze lineaire fixture. Geen algemeen/native bewijs. Compacte kandidaat behouden; eerdere meetseries ongewijzigd.

### R09 — echte causale vertakkingen als derde scenario
Naast de ongewijzigde 36 meetprocessen negen verse processen met bestaande referentie-branchtest: 10.004 events, 10 projecten, 1.000 items, drie actoren (gemeenschappelijke historie en twee concurrente takken), één conflict, vier geblokkeerde events, 808 veilige entiteiten, oorspronkelijk checkpoint en permutatie-invariant. De fixturebuilder, volledige testbody en ID-helper zijn exact gelijk in de drie checkouts; alle bestaande assertions blijven, geen runtimewijziging. Meet dezelfde runner, drie afwisselende volgordes, GNU time gehele procespiek, inspectie- en checkpointvalidatietijd. Piek bevat ook fixtureconstructie, checkpointcreatie en herhaalde omgekeerde inspectie; niet interpreteren als geïsoleerde conflictpiek. Geen 100.000-event vertakte stressclaim of native acceptatie. Nieuwe exacte onafhankelijke CI vereist, R08/R09 open.

### R09 — onafhankelijke derde-scenarioresultaten (8 december 2026 geregistreerd)
[CI 47684672888](https://github.com/Gertjun/Project-Tracker/actions/runs/47684672888), job 146193409918, exact `87deb95f09d4d4ff6932241624cd6be0283c71d3` / tree `f367ac70d85b84ec4c98203f95f7bc46a4793f18`: 129/129 Node, 0 fail/skip, distributie/pin/precache, foundation en alle 45 meetprocessen groen. Linux x64 Node v22.23.5. Historische referentie 1cc5cb6dbb9cffb36c8f46fd3876f6979d723483; directe referentie 369079ecf9d808178f24199db76afc7bce7dc187. De kandidaat en voorgaande 263aecf279e32b4383b053bf2573db56a3640a7e hebben identieke runtime; alleen meettool en twee documenten zijn gewijzigd.

| Scenario / maatstaf | Historisch | Directe referentie | Kandidaat |
|---|---:|---:|---:|
| Eén actor piek-RSS min/mediaan/max (KiB) | 563520/567044/709792 | 580904/595360/603104 | 518724/597860/693024 |
| Eén actor checkpoint+validatie mediaan (ms) | 7270 | 5464 | 5402 |
| Eén actor RSS validatiegrens mediaan (B) | 494342144 | 520044544 | 413593600 |
| Twee actoren piek-RSS min/mediaan/max (KiB) | 626348/628176/634060 | 601196/606068/608948 | 599676/603176/604396 |
| Twee actoren checkpoint+validatie mediaan (ms) | 8225 | 5633 | 5500 |
| Vertakte referentie piek-RSS min/mediaan/max (KiB) | 171328/174640/176312 | 171140/174424/179828 | 162848/164672/169604 |
| Vertakte inspectie mediaan (ms) | 3333 | 3274 | 3427 |
| Vertakte checkpointvalidatie mediaan (ms) | 684 | 701 | 683 |

T.o.v. de directe referentie: enkel-actor mediane piek +0,42%, maximum +14,91%, twee actoren mediane piek -0,48%, vertakte referentie mediane piek -5,59% met +4,67% mediane inspectietijd. De enkel-actorresultaten blijven variabel; eerdere +0,40% en -8,00% blijven geldig voor hun eigen meetseries. De vertakte fixture bevat 10.004 events, 10 projecten, 1.000 items, één conflict, vier geblokkeerde events en 808 veilige entiteiten; geen grotere vertakte stress- of native prestatiegarantie. De geheugendaling bij vertakte referentie mag niet worden toegeschreven aan de enkel-actoroptimalisatie zonder isolerend bewijs. Geen aftrekking van pieken of sluiting van R09. R08 wacht de officiële D33-release en afzonderlijke integrale appvalidatie. Uitsluitend bewijsregistratie, geen runtime-, schema-, pin- of criteriawijziging.

### M2.6z — aanvullende onafhankelijke meetserie
[CI 48059767937](https://github.com/Gertjun/Project-Tracker/actions/runs/48059767937), job 147454515127, exact `74b6de4dc7675987f7fd28e376e3905c996d4410` / tree `badc4c108c44410da2b79ee5e69be9013dcc8308`: 130/130 Node, 0 fail/skip, distributie/pin/precache, foundation en 45 meetprocessen groen. Linux x64 Node v22.23.5. Historisch/directe referentie/kandidaat volledige piek-RSS (KiB, min/mediaan/max): één actor 576588/709520/713412, 672148/727508/762452, 522208/523656/527716; twee lineaire actoren 591128/641012/668128, 601104/606584/607776, 595464/600500/610012; vertakt 171432/172132/175356, 170752/173632/197948, 172348/183624/185080. Mediane replay één actor 2916/2969/2872 ms; checkpoint+validatie 9330/7082/6547 ms; twee actoren 10031/7141/7454 ms; vertakte inspectie 4142/4206/4091 ms. Tegen directe referentie mediane piek één actor -28.02%, twee actoren -1.00%, vertakt +5.75%. Sterke variatie tegenover eerdere series; geen algemene reductieclaim en geen geïsoleerde meting van de nieuwe observationAt-collectiegrens. Geen native bewijs; R08, prestatie-/geheugenrisico en oorspronkelijk vertrouwelijkheidsrisico blijven open.
