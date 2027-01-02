# NOTES – Project Tracker
2026-12-04: fase 0 formeel geaccepteerd, fase 1 in uitvoering; zie docs/phase-1.md. Geen productiegebruik, geen publicatie. Geërfde templatehistorie in CHANGELOG en main.

## WP5b — documentatievoorbereiding
Afzonderlijke governancebranch vanaf b467fb652cbd9f25ef66b41241be58b5f29e7e82; AGENTS/CLAUDE en historische Template-bronnen verduidelijkt. Geen runtime-, fase-, versie-, pin- of CI-wijziging; actieve PR #1 ongemoeid. Geen test-PASS of acceptatie afgeleid.

## WP5b — toepassing op actieve branch (6 december 2026)
Opdrachtgever heeft Work gestopt verklaard en Chat / PT-D33-20261206-01 exclusief schrijfeigenaarschap gegeven; [overdracht](https://github.com/Gertjun/Project-Tracker/pull/1#issuecomment-7457992143). Geaccepteerde historische WP5b-bron `4558ce1869caea5980c51630bae10f76f70d3ff4` (tree `e45780bb0c1d960f94e43817f5798b8cf6c5b615`), toepassing vanaf `8ecf85153f729dce5b6ee4e5edc46afc795ec7ea` (tree `9f27353b9b2027e7db8fe308a3995e63fc03b92a`, CI 47625958288 geslaagd). Tien Markdownpaden; zeven historische bronnen bytegelijk met WP5b-kandidaat, AGENTS/CLAUDE/NOTES lokaal geharmoniseerd. R04: expliciete schemaVersion-verhoging/migratie en volledige pinvelden hersteld; geen schema-activering. Fase 0/1 geaccepteerd (19%); fase 2 open, v0.1.2, Core v1.11.0, schema 1. Geen runtime-, workflow-, test-, versie- of pinwijziging. Geen extra handmatige CI voor doc-only; automatische workflows en latere verplichte tests blijven gelden. Onafhankelijke integratiebeoordeling, R08/R09, D33-release en fase-2-acceptatie blijven open.

2026-12-08: Opdrachtgever accepteert op 8 december 2026 uitsluitend WP2.4 – Projectie en checkpoints op commit `fd02b2d9e4b8fc1b5401353692d66ed5d68ededa`, tree `2ca70a2595273bc9282ffd94d0742c8341e41266`, inclusief [CI 48061913939](https://github.com/Gertjun/Project-Tracker/actions/runs/48061913939), job 147461901008, 132/132 Node, 0 fail/skip, officiële distributie/pin/precache, Chromium-foundation en 45 meetprocessen groen en de beperkingen in [acceptatievoorstel PR #1](https://github.com/Gertjun/Project-Tracker/pull/1#issuecomment-7517448629). Formele en volledig technisch afgeronde gewogen programmavoortgang: 22% (14/54 WP; fase 0 10%, fase 1 9%, WP2.4 3 pp); fase 2: 1/6 formeel geaccepteerd. Geen herweging. WP2.1/2.2/2.3/2.5/2.6 blijven open; de uitvoerende bronreview met onafhankelijk Actions-bewijs is geen afzonderlijke auditorreview. R08, geheugen-/prestatierisico en oorspronkelijk R09-vertrouwelijkheidsrisico blijven open; geen native of integrale opslagacceptatie. Actief schema 1, app/cache 0.1.2, officiële Core v1.11.0 ongewijzigd. Zelfstandig verder binnen fase 2 en D33. Geen schema-activering, fase 3, merges, releases of publicaties; geen productiegegevens of SyncData. Documentatie-only; geen runtimewijziging.

2026-12-27: WP2.1, PT-D18, PT-D19 en PT-D20 geaccepteerd door Geert; formeel 25% (15/54 WP). Zie DECISIONS en docs/phase-2/PROGRESS.md. Alleen documentatie, geen app- of cacheversie gewijzigd.

2026-12-27: PT-D21 geaccepteerd door Geert en PR #6 gemerged naar de ontwikkelbranch. WP2.3 blijft open; formeel 25% (15/54 WP). Zie DECISIONS en docs/phase-2/PROGRESS.md. Alleen documentatie, geen app- of cacheversie gewijzigd.

2026-12-28: WP2.3 geaccepteerd door Geert en PR #7 gemerged naar de ontwikkelbranch; formeel 28% (16/54 WP). Zie DECISIONS en docs/phase-2/PROGRESS.md. Alleen documentatie, geen app- of cacheversie gewijzigd.

2026-12-28: WP2.2 geaccepteerd door Geert op `ba0a9c6`; formeel 31% (17/54 WP). Zie DECISIONS en docs/phase-2/PROGRESS.md. Alleen documentatie, geen app- of cacheversie gewijzigd.

2026-12-29 — WP2.5 stap 4, alleen meetcode, CI en documentatie. Geen runtime- of cachewijziging. Zie [M2.9d](docs/phase-2/PROGRESS.md#m29d--wp25-stap-4-diagnostiek-29-december-2026).

2027-01-02: acceptatie van WP2.5 door Geert (1 januari 2027, merge `7dafd9e`) verwerkt in de statusdocumenten; formeel 34% (18/54 WP). Zie DECISIONS en docs/phase-2/PROGRESS.md. Alleen documentatie, geen app- of cacheversie gewijzigd.
