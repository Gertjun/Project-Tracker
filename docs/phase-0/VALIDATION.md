# Teststrategie en risicoregister
## Testlagen
Pure Node unit: schema, migration, commands, graph/date/weight calculations, projections, EVM, CSV/JSON; deterministic fixtures and independent reference calculations. Property/metamorphic: merge ACI on valid event sets, permutations, idempotent replay, random DAG/cycles, conflicting edits, same ID different body, missing parents, unknown gaps. Core contract integration: encrypted synthetic vaults, all sync/restore routes, old schema fail closed, active wrapping and passkey metadata, persist retry/revision races, tombstone rejection, multi-tab, two-client offline. Browser: real shell, navigation, responsive, keyboard/focus, dark/black/light, reload, service worker scope, upgrade/offline, XSS/link sanitation, import previews. Performance: reference synthetic 10 projects/1k items/10k events; stress 100/10k/100k; measure median/p95 and memory, replay, unlock, merge, chart render and Gantt viewport. Candidate targets on defined Windows reference: initial useful view <=2s after unlock for reference fixture, filter <=200ms median, merge/replay <=3s median; stress report and explicit limits, targets ratify with measured baseline. No promise before measurement. iPhone/iPad native Safari and installed PWA, Windows Chrome/Edge, zoom 100–200%, passkeys, QR, lock, offline and two-device actual sync only with isolated synthetic test vault and explicit permission, not production SyncData. CI Chromium not equivalent to physical acceptance.
## CI
Doc-only phase 0 static review, link/file/weights consistency, no runtime CI needed. Verify baseline workflow result separately. Runtime gate pin/precache + modular Node and Chromium via existing workflow, bundle changes, full regression at phase/merge acceptance, no redundant duplicate tests, minimal contents:read; avoid repeated runs without diff. Record exact SHA/tree, suite counts, skip/fail, logs and limits, no green claim before evidence. No live credentials in CI; synthetic fixtures. Separate release/deploy control after explicit authorization.
## Risks (initial L/I 1–5, score L*I; all open)
| ID | Risk | L/I | Mitigation / gate |
|---|---|---|---|
| R01 | Demo prefix collides with other PWA | 3/5 | phase 1 unique identity; no current use |
| R02 | History lost in restore/sync | 4/5 | phase 2 opt-in Core contracts, route tests |
| R03 | Clock skew/concurrent edits | 4/4 | causality, conflicts, permutation tests |
| R04 | False historical confidence | 4/4 | coverage/gaps and late-arrival fixtures |
| R05 | Graph cycles/cross-project broken refs | 3/4 | validate commands and merged graph, conflict gate |
| R06 | Misleading progress after rebaseline | 4/4 | fixed baseline scope, unknown, denominator labels |
| R07 | Calendar/CPM incorrect | 3/4 | gold fixtures, unsupported calendar scope visible |
| R08 | Vault/event growth | 4/4 | bench indexed replay, no silent compaction |
| R09 | Confidential data retained in Git/backup | 3/5 | minimal labels, explicit limits, separate retention design |
| R10 | Imports corrupt or duplicate data | 3/5 | preview, validate, atomic merge/remap |
| R11 | CSV formula/XSS/unsafe URLs | 3/4 | sanitize/escape, adversarial fixtures |
| R12 | GitHub integration credential/rate limit | 3/5 | read-only opt-in feasibility, separate tokens, offline fallback |
| R13 | Old client writes incompatible schema | 3/5 | migration/schema gate, browser upgrade tests |
| R14 | Mobile Gantt inaccessible | 4/3 | list fallback, 320px, keyboard/touch tests |
| R15 | EVM false precision | 3/4 | complete cost baseline, denominator/currency rules |
| R16 | CI budget or private Pages availability | 3/3 | bundle CI, verify hosting only before release, no settings change |
| R17 | Scope creep/overengineering | 4/3 | optional modules, explicit phase gates |
| R18 | Core generic bug across apps | 3/5 | centralized issue and regression, no fork |
| R19 | Geheugen en snelheid bij veel historie (toegevoegd 28 december 2026, PT-D22; eerder ook R09 genoemd) | 4/4 (voorlopig) | meten op Chromium en echte apparaten vóór schema 2; geen stille compactie |
Owner design/implementation unless explicit user acceptance decision; residual score reassessed per phase; R01/R02/R09/R13 blocking gates; R16 hosting not independently established.

## Aanvullende contractproeven na ontwerpcontrole
- 65% uitvoering versus 62,5% formeel binnen 80% toepasselijke scope (50% totaal geaccepteerd); n.v.t., nuldenominator, onbekende status, heropening en ongewijzigd historisch meetpunt; groepsacceptatie zonder impliciete nieuwe kinderen, gewichtwijziging zonder inhoudelijke invalidatie.
- Atomaire commandogroep in opslag, merge en replay; conflict in één effect verhindert gedeeltelijke toepassing; actorSeq-hergebruik na backup en concurrente actorcollision; ontbrekende causale ouders en checkpoint-klokambiguïteit.
- Baseline split/removal zonder mapping levert onbekend waar onmeetbaar, niet stil nul; expliciet niet uitgevoerd telt nul. Gelijke baselinescope, meerdere baselineversies, scope-units vs gewichten.
- Core herstelpreview: eerst openbare contractmogelijkheid verifiëren, andere backupkey mag niet leiden tot wijziging actieve key. Geen onleesbare remote overschrijven.
