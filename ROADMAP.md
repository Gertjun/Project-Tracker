# Ontwikkelprogramma
Geaccepteerde gewichten (fase 0 op fed524b32a1abc102ddf8d9b11246f44ddc3cb10); niet gelijk aan verstreken tijd. Elke fase heeft een zelfstandige acceptatiepoort.
| Fase | Naam | Gewicht | Cumulatief |
|---|---|---:|---:|
| 0 | Inventarisatie en ontwerp | 10% | 10% |
| 1 | Foundation en officiële Core | 9% | 19% |
| 2 | Gegevensmodel, causale historie en herstel | 18% | 37% |
| 3 | Portfolio en projectstructuur | 13% | 50% |
| 4 | Planning en afhankelijkheden | 15% | 65% |
| 5 | Projectbeheersing | 10% | 75% |
| 6 | Analyse en historie | 9% | 84% |
| 7 | Portabiliteit en templates | 6% | 90% |
| 8 | Optionele uitbreidingen | 4% | 94% |
| 9 | Integrale validatie en vrijgave | 6% | 100% |
Zie [werkpakketten](docs/phase-0/DEVELOPMENT-PLAN.md). Fase 8 kan expliciet worden uitgesteld; scope en gewichten dan formeel herijken, niet stilzwijgend als voltooid boeken.

## Actuele formele stand — 8 december 2026
22% (14/54 WP; 1/6 fase-2-WP's). Opdrachtgever accepteert op 8 december 2026 uitsluitend WP2.4 – Projectie en checkpoints op commit `fd02b2d9e4b8fc1b5401353692d66ed5d68ededa`, tree `2ca70a2595273bc9282ffd94d0742c8341e41266`, inclusief [CI 48061913939](https://github.com/Gertjun/Project-Tracker/actions/runs/48061913939), job 147461901008, 132/132 Node, 0 fail/skip, officiële distributie/pin/precache, Chromium-foundation en 45 meetprocessen groen en de beperkingen in [acceptatievoorstel PR #1](https://github.com/Gertjun/Project-Tracker/pull/1#issuecomment-7517448629). Formele en volledig technisch afgeronde gewogen programmavoortgang: 22% (14/54 WP; fase 0 10%, fase 1 9%, WP2.4 3 pp); fase 2: 1/6 formeel geaccepteerd. Geen herweging. WP2.1/2.2/2.3/2.5/2.6 blijven open; de uitvoerende bronreview met onafhankelijk Actions-bewijs is geen afzonderlijke auditorreview. R08, geheugen-/prestatierisico en oorspronkelijk R09-vertrouwelijkheidsrisico blijven open; geen native of integrale opslagacceptatie. Actief schema 1, app/cache 0.1.2, officiële Core v1.11.0 ongewijzigd. Zelfstandig verder binnen fase 2 en D33. Geen schema-activering, fase 3, merges, releases of publicaties; geen productiegegevens of SyncData. Zie [fasevoortgang](docs/phase-2/PROGRESS.md).

## Kluis in IndexedDB (PT-D17) — 26 december 2026
v0.2.0 op Core v1.12.1 staat klaar voor beoordeling. Dit wijzigt de formele voortgang niet: 22%, fase 2 open. Open: beoordeling door een andere sessie, akkoord voor merge, WP2.1-review en R08/R09. Projecten invoeren kan pas na fase 3.

## Actuele formele stand — 28 december 2026
31% (17/54 WP; 4/6 fase-2-WP's). WP2.1 tot en met WP2.4 zijn geaccepteerd. PR #2 tot en met #10, #13 en #14 staan op de ontwikkelbranch. Open in fase 2: WP2.5 en 2.6. Projecten invoeren kan pas na fase 3.

## WP2.5 — 29 december 2026
Formeel ongewijzigd: 31%. Vier stappen, elk een eigen PR: 1 Core v1.12.3 en de besluiten (PT-D23), 2 herstel, 3 synchronisatie, 4 snelheid. Na acceptatie van WP2.5 wordt het 34%.

## Actuele formele stand — 1 januari 2027
34% (18/54 WP; 5/6 fase-2-WP's). WP2.1 tot en met WP2.5 zijn geaccepteerd. Open in fase 2: WP2.6 (privacy en upgrade), in voorbereiding in de concept-PR's #24, #25 en #26. Na acceptatie van WP2.6 wordt het 37%. Fase 3 vraagt een apart akkoord van Geert. Projecten invoeren kan pas na fase 3.
