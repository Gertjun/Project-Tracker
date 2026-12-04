# Werkpakketten en acceptatiecriteria
Per fase zijn WP's gelijk gewogen binnen het fasegewicht totdat een expliciete herweging is goedgekeurd. Status ontwerp-gereed betekent niet formeel geaccepteerd. Alle latere WP's gepland. Bij elke fase bewijs exact head, risico's, reviewbesluit en geen merge zonder toestemming.
| WP | Resultaat | Meetbaar acceptatiecriterium |
|---|---|---|
| 0.1 | Nulmeting repo/template/Core | refs, pin, generieke identiteit, CI en beperkingen vastgelegd |
| 0.2 | Hergebruiksmatrix | Template/Core/Films/Games/Crypto referenties, grenzen en vervolg |
| 0.3 | Functioneel ontwerp | persoonlijk, technisch, professioneel, alle gevraagde registers en schermen beschreven |
| 0.4 | Architectuur/model | entiteiten, relaties, modulegrenzen en invarianten beschreven |
| 0.5 | Historie en herstel | causale merge, routes, privacy, onbekende perioden gespecificeerd |
| 0.6 | Planning en analyse | rekenregels, baseline, CPM-grens, EVM opt-in, voorbeelden |
| 0.7 | Visuals | desktop/mobiel, Gantt, model, event-flow, beheersing en analyse als SVG |
| 0.8 | Programma, tests, risico's en review | gewichten 100%, WP criteria, besluiten en reviewpoort |
| 1.1 | App-identiteit | unieke prefix/pad/appId, manifest/iconen/scope, geen demo kruisbesmetting |
| 1.2 | Core 1.8 pin | officiële asset/manifest/hash, volledige vendor/pin/precache groen |
| 1.3 | Schil en instellingen | nav, thema's, lock, geen externe runtime dependencies |
| 1.4 | Foundation lege kluis | foreign payload afgewezen, offline herstart, synthetisch pairing/backup smoke |
| 1.5 | CI en platformbasis | Node + Chromium exact SHA, fysieke checklist apart |
| 2.1 | Schema/validator | UUID, referenties, versies, bounds en incompatibele payloads |
| 2.2 | Command/events | immutable, atomic writes én all-or-none replay/sync, afwijzingen zonder mutatie |
| 2.3 | Causality/reconciliation | union eigenschappen, clock-skew, concurrerende wijzigingen, conflicts |
| 2.4 | Projection/checkpoints | replay overeenkomend, frontier/coverage, geen fictieve historie |
| 2.5 | Restore/sync | clean/force/dirty/restore, sleutels/passkeys, fout en retry, twee clients |
| 2.6 | Privacy/upgrade | logisch archive behoud, ledger gates, oudere client weigert, corrupt fail closed |
| 3.1 | Portfolio | create/edit/archive, filters en status/gewichten |
| 3.2 | Projectdetail | flexibele boom, verplaatsen, sortering, prevent cycle |
| 3.3 | Taken en criteria | actuals, afzonderlijke uitvoering/acceptatie, n.v.t., scopeversie, heropening, poginghistorie |
| 3.4 | Mijlpalen en acties | nulduur, koppelingen, deadlines en blokkades |
| 3.5 | UX/fixtures | drie projecttypen, mobiel/desktop/keyboard en geen dubbel telling |
| 4.1 | Kalender/duration | date-only, werkdag/holiday, half-open, grensgevallen |
| 4.2 | Dependency graph | FS lag, cross-project cycle en conflict detectie |
| 4.3 | Baseline/change | immutable scope/dates, expliciet rebaseline, variance |
| 4.4 | Scheduling/CPM | gouden DAG fixtures, unsupported onbekend, bevestigde reschedule |
| 4.5 | Gantt/timeline | baseline/actueel, zoom, mobile alternatief, accessible |
| 4.6 | Agenda/overzicht | kalender filters, blokkade en overdue juist |
| 5.1 | Risks | kans/impact/restscore, eigenaar en acties |
| 5.2 | Decisions | voorstellen/acceptatie/vervanging, UUID en nummerconflict |
| 5.3 | Change register | scope/plan impact en gekoppeld besluit |
| 5.4 | Findings | ernst/status/herverificatie |
| 5.5 | Tests/acceptance/references | attempt/result/evidence, veilige URL, gates |
| 6.1 | Historische progress | baseline/actual/current scope en formele acceptatie met toepasselijkheid, gaps correct |
| 6.2 | Burn curves | vaste eenheden of count, scopewijzigingen zichtbaar |
| 6.3 | Milestone/cycle | forecast slippage, duration, median/p90 fixtures |
| 6.4 | Portfolio vergelijkingen | vergelijkbare definities, ontbrekende waarden en filters |
| 6.5 | Visualisatie/performance | solid lines, null gaps, zoom, schaalbenchmarks |
| 7.1 | JSON | versioned import/export, preview, atomic, replay round-trip |
| 7.2 | CSV | quoting, dates, formule-injectie, row errors |
| 7.3 | Templates | clean template, relative schedule, geen persoonlijke actuals |
| 7.4 | Duplicatie | nieuwe UUIDs, interne refs, externe edge waarschuwing |
| 8.1 | Uren/budget | opt-in, minor units, correcties en incomplete dekking |
| 8.2 | EVM | gouden BAC/PV/EV/AC, indices en unknown gates |
| 8.3 | GitHub feasibility | rechten/privacy/CSP/rate limit; expliciet besluit go/no-go |
| 8.4 | GitHub read-only (indien akkoord) | mock issues/PR/runs, offline stale, geen writes of autoaccept |
| 9.1 | Integrale regressie | alle relevante unit/contract/browser tests exact kandidaat |
| 9.2 | Security/recovery | negatieve payloads, recovery, offline/multi-device en update |
| 9.3 | Prestatie/toegankelijkheid | budgetten gemeten, afwijkingen expliciet geaccepteerd |
| 9.4 | Fysieke platformacceptatie | iPhone/iPad Safari + PWA, Win Chrome/Edge, passkeys/QR |
| 9.5 | Releasevoorstel | exacte commit/pin, beperkingen, docs; afzonderlijk merge/publicatiebesluit |
| 9.6 | Deploymentcontrole | na toestemming juiste versie/scope/offline, rollbackplan zonder dataverlies |
Totaal 54 werkpakketten (8+5+6+5+6+5+5+4+4+6=54). Fase 0 criteria zijn ontwerpcontrole, geen runtime-test. Fase 8 mag uitsluitend na apart besluit gedeeltelijk vervallen; voortgang herijken. Volgorde 0→1→2; 3 vereist 2; 4 en 5 na 3 kunnen onafhankelijk parallel; 6 na relevante project/planning/registercontracten, 7 na stabiel schema, 8 na betreffende contracten, 9 integratie. Geen faseoverschrijding vóór acceptatie tenzij expliciet geautoriseerd.
