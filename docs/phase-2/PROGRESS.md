# Fase 2 – voortgang
**Actuele stand 2 januari 2027:** 34% formeel (18/54 WP), WP2.1 tot en met WP2.5 geaccepteerd. WP2.6 is open. Zie de laatste sectie.

**Stand 8 december 2026:** 22% formeel (14/54 WP), WP2.4 geaccepteerd. Zie formeel besluit onderaan. Onderstaande chronologie bevat historische standen.
Fase 1 formeel geaccepteerd op 5f326a7df7e446832d5fac38d65c2e40b26b32fd. Technisch en formeel 19% bij start. Ontwikkelbranch blijft feature/phase-0-design, PR #1. Geen merge, publicatie of SyncData.
| WP | Status bij start |
|---|---|
| 2.1 Schema/validator | in uitvoering |
| 2.2 Commands/events | in uitvoering |
| 2.3 Causaliteit en reconciliation | in uitvoering |
| 2.4 Projectie/checkpoints | gepland |
| 2.5 Versleutelde restore/sync | gepland |
| 2.6 Privacy/upgrade | gepland |
Eerst losstaande zuivere modules en contractproeven; actieve foundation pas omschakelen als alle validatie- en synchronisatiepaden samen veilig zijn. Geen domein-UI vóór fase 3. Geen voortgang boeken als voltooid zonder passend bewijs. Core 1.8.0 ongewijzigd.

## Eerste implementatiebundel – M2.1 historische kern
| WP | Uitgevoerde werkzaamheden | Open |
|---|---|---|
| 2.1 | Schema 2 wire-primitives, strikte velden, UUID/versie/limits en referentie-invarianten | Baseline/template, precieze revisiereferenties, volledige payloadvalidator en migratie |
| 2.2 | Eén immutable command-event met meerdere effecten, copy-on-write, eindvalidatie en actorSeq uit waargenomen historie | Autorisatie actor per installatie, persist via ctx.update, negatieve persist/regressie |
| 2.3 | Causale index, union/collision checks, eerste conflictvrije projectie, conservatieve blokkade bij conflicten | Volledige conflictinventarisatie, expliciete resolutie, gelokaliseerde projectie, bewijs ACI op volledig contract |
| 2.4 | Herleidbare checkpoint-snapshot en lokale observatie zonder interpolatie | Persist/union/checkpointvalidatie, coveragebeleid en klokambiguïteit, prestatieproeven |
| 2.5 | Core v1.8.0 routes geïnventariseerd | Domeinmigratie, alle herstel-/syncpaden en versleuteld multi-clientbewijs |
| 2.6 | Geen tombstones in domein, logische archivering, schema 2 gepland | Oudere client/upgrade, volledige privacy-/ledgerproeven |
Nieuwe modules zijn geïsoleerd en nog niet geïmporteerd door de runtime. Geaccepteerde versie 0.1.0 / schema 1 blijft actief; geen SW/cachewijziging zolang modules niet geladen worden. Pas bij integratie versies gelijk ophogen en precache uitbreiden. Geen claim op fase-2-acceptatie of volledigheid. 13/54 WP technisch en formeel geaccepteerd, gewogen 19%; fase 2 heeft werk in uitvoering, nog geen WP volledig afgerond. Nieuwe code wacht op onafhankelijke CI. Zie CONTRACT.md.

## M2.2a – geïsoleerde payload- en checkpointgrens
M2.1 [CI 47323262596](https://github.com/Gertjun/Project-Tracker/actions/runs/47323262596) op 393a0f72c7ce23424ecfae1ca68069438107a032: 29/29 Node, Chromium en distributie/pin/precache groen. PT-D13 formeel geaccepteerd; centrale D30 [PR #79](https://github.com/Gertjun/PWA-Core/pull/79) in afzonderlijk traject, geen Core-upgrade zolang niet vrijgegeven.
WP2.1/2.4/2.5/2.6: geïsoleerde kandidaatgrens voor exacte schema-1-foundation naar schema 2, preserve Core metadata tijdens migratie, checkpointvalidatie op causale replay, identiteit/unie en commando's na checkpoint; oude client weigert schema 2. Restore/download/force gebruiken dezelfde draft union; alleen conflictvrije kandidaten mogen door de voorlopige validator. Conflicthistorie blijft geheel aanwezig in geïsoleerde draft, niet activeren: volledige conflictdetectie/resolutie en safe-localisatie nog open. Voorlopige previewsummary telt alleen aantoonbare conflictvrije unie en geeft geen inhoudelijke records of globale dekking. Nieuwe regressies voor migratie, corruptie, checkpointunion, ambiguïteit, historiebehoud en preview. Geen runtime-import, schema- of cacheversiewijziging, geen fase-2-acceptatie. Alle WP's nog in uitvoering; 19% volledig technisch/formele voortgang. Nieuwe CI vereist.

## M2.2b – eerste expliciete conflictresolutie
M2.2a CI [47324815254](https://github.com/Gertjun/Project-Tracker/actions/runs/47324815254) op 73fca318f98e5f12e4fbab0f90583b70e74d6c85: 35/35 Node, Chromium en distributie groen. Nieuwe projectHistory en appendResolution ondersteunen een expliciet veldconflict tussen twee gelijktijdige enkelvoudige patches op één entiteit; originele events en checkpoints blijven bestaan. Alle geraakte velden expliciet opnemen, niet-conflicterende waarden behouden, beide oorspronkelijke perspectieven zelfstandig valideren. Lineaire voortzetting ondersteund. Meerdere resoluties, late concurrentie en structurele conflicten nog niet opgelost: fail closed, niet installeren. Geen volledig WP afgerond; 19% technisch/formele voortgang. Nieuwe CI vereist; actieve schema-1-runtime ongewijzigd.

## M2.3a – scopevergelijking (WP2.1 / 2.4)
M2.2b [CI 47325565151](https://github.com/Gertjun/Project-Tracker/actions/runs/47325565151) 39/39 Node en Chromium groen. Eerste zuivere blad-scope snapshot op geobserveerde causale frontier, vergelijking met actuele inhoud en actieve criteria, planning/gewicht/uitvoering buiten scope-inhoud. Nieuwe kinderen erven geen eerdere bladacceptatie, geannuleerde scope niet actief. Snapshot wordt tegen replay geverifieerd; geen pogingstatus of formele acceptatie afgeleid. Nog geen integratie in poging-events, geen bewijsrevisies, geen heropenings-/groepscontract. Beperking: vergelijking van inhoud alleen detecteert geen tussentijdse wijziging die later is teruggedraaid; expliciete revisie-identiteit vereist vóór activering. Core v1.9.0 geaccepteerd en gemerged, tag/publicatie nog niet uitgevoerd wegens ontbrekende dispatchmogelijkheid. Core 1.8.0 pin ongewijzigd. Geen volledige WP afgerond, 19% technisch/formele voortgang. Nieuwe CI vereist.

## M2.3b – officiële Core-integratie
M2.3a CI 47326243439 op 1145c0be2ea75cac2a1b3829dfe75a44df45b78a: 42/42 Node en Chromium groen. Core v1.9.0 immutable, tag 88cb5dfe5d67844640a5ac64c32c0e3ef7768376, CI 47326674925 235/235. Kandidaatpin en app/cacheversie 0.1.1; officiële archief- en sidecar-digests in CI, alle vendorblobs byte-identiek met tag (boomcontrole volgt). Opt-in preview voor lege schema-1-foundation; schema 2 blijft geïsoleerd. Geen fase-2-acceptatie, 19% volledig technisch/formele voortgang. Nieuwe CI vereist.

## M2.3c – revisiecontrole en app-previewregressie
Causale vergelijking per later event met eigen waargenomen voorgeschiedenis, detecteert inhoud/criteria/annulering en terugdraaien; planning/gewicht/uitvoering en identieke waarden geen scopewijziging. Bij onzekere projectie of voorlopige replaylimiet geen conclusie. Geen pogingstatus afgeleid; evidence/reopen/group en volledige conflictengine open. App-specifieke versleutelde previewproef op actieve schema-1-foundation: foreign backup afwijzen, annuleren zonder writes, juiste back-up bevestigen, wrapping/settings/password behouden. Core-pin blijft officiële 1.9.0. CI vereist; geen schema-2-activering. 19% volledig technisch/formele voortgang.

## M2.4a – onveranderlijke acceptatieregistraties en baselinecontract
M2.3c [CI 47327278153](https://github.com/Gertjun/Project-Tracker/actions/runs/47327278153) op fb3ff01c8303e4db96ac185f4c964946a74ebbd9: 47/47, officiële ZIP/sidecar, pin/precache, Chromium groen. Nieuwe immutable pogingen en baselines refereren naar de causale command-frontier; scopeRevision identificeert de beoordeling (event-ID samen met target-ID), criteria/bewijs koppelen per entiteit alle geobserveerde mutatie-event-ID's. Exacte historische referenties valideren op eigen voorgeschiedenis, niet huidige inhoud. Reopen expliciet, testresultaat nooit acceptatie, groepsbundel als meerdere expliciete leaf-pogingen in één command. Baseline reconstrueert bevroren items/gewichten/datums/kalender/incident dependencies; geen impliciete huidige baseline bij concurrentie. Voorlopig conservatieve replaylimiet en onbekende bij conflicten, geen volledige conflictengine; geen UI of schema-2-activering. Nieuwe tests/CI vereist. 19% volledig technisch/formele voortgang.

M2.4a eerste CI [47327983747](https://github.com/Gertjun/Project-Tracker/actions/runs/47327983747) op b6824475d7529c6f422cf4fd373651d53ad1404f: 53/53 Node, Chromium en distributie groen. Eigen review: geannuleerde voorouder kon actieve descendant in baseline of acceptatie laten staan. M2.4b controleert volledige actieve voorouderketen, behoudt oude baseline/acceptatie en vereist nieuwe review na heractivering. Aanvullende CI vereist.

## M2.5a – meerdere conflicten en afgeschermde leesprojectie
M2.4b [CI 47328205686](https://github.com/Gertjun/Project-Tracker/actions/runs/47328205686) op 642c005764268f5ecc56e5adf61ea788fac6f36a: 54/54 Node, Chromium en distributie groen. Nieuwe inspectConflicts controleert alle commandos op eigen causale voorgeschiedenis vóór conflictgroepering; valideert historische records. Detecteert meerdere onafhankelijke veld-/lifecycleconflicten, groepen van atomaire commando's, structurele samenvoegfouten en causale afstammelingen; behoudt alle events. Afzonderlijke safeState uitsluitend voor controleerbaar niet-getroffen leesgegevens; conservatieve sluiting over historische relaties, geen volledige projectie of mutatiepermissie. Voorlopig command-only, oude resoluties via bestaande projectHistory, conflict-installatie en mutaties bij conflict nog niet aangesloten. Nieuwe CI vereist. 19% volledig technisch/formele voortgang.

## M2.5b – expliciete afhandeling concurrerende historische registraties
M2.5a CI [47328814153](https://github.com/Gertjun/Project-Tracker/actions/runs/47328814153) op 3e9427598371fd99965855a6e5729aba492e0fb0: 60/60 Node, Chromium en distributie groen. Nieuwe immutable pogingen/testregistraties/baselines kunnen meerdere actuele geobserveerde voorgangers expliciet vervangen via exact gesorteerde supersedesAll, met reden; geen automatische winnaar. Concurrerende nieuwe beoordelingen blijven opnieuw onbekend. Baseline-resolutie is een nieuwe baseline op de actuele causale frontier, geen stilzwijgende selectie of wijziging van oude baseline. Historische records blijven reconstrueerbaar. Nieuwe CI vereist. Algemene resolutie van command-effecten en kluisintegratie blijven open; 19% volledig technisch/formele voortgang.

## M2.5c – expliciete selectie volledige commandogroepen
M2.5b [CI 47329113890](https://github.com/Gertjun/Project-Tracker/actions/runs/47329113890) op 79f73e63b0cb811fca3b0a933cdcbf13be0f734b: 62/62 Node, Chromium en distributie groen. Uitbreiding resolutie met expliciete selectedEventIds, alle conflictkandidaten en exacte volledige geselecteerde effecten; meerdere groepen tegelijk, structurele afhankelijkheidscyclus en lifecycle/veldconflicten mogelijk waar terminale commando's en gecombineerde invarianten geldig zijn. Geen stilzwijgende gedeeltelijke toepassing. Historie/checkpoints behouden; onderdrukte create-ID's blijven gereserveerd. Immutable registraties niet onderdrukken; descendants, meerdere/concurrente resoluties, selectie zonder gekozen commando en overlappende gekozen effecten voorlopig geweigerd. Geen actieve kluisinstallatie; schema 2 nog geïsoleerd. Nieuwe CI vereist. 19% volledig technisch/formele voortgang.

## M2.5d – herhaalbare gevalideerde conflictunie
M2.5c [CI 47336309625](https://github.com/Gertjun/Project-Tracker/actions/runs/47336309625) op 75503dd584f31a703661d932a8257e1675c37fab: 67/67, Chromium en distributie groen. assertDraft scheidt gevalideerde conceptkluis van installatie; unionCandidate accepteert ook geldige command-only conflictdrafts, valideert alle takken en checkpoints vóór en na union. Meerdere bronnen kunnen worden verenigd zonder historie te verliezen; ACI op synthetische conflictdrafts, ongeldige tak/collision weigeren. mergeCandidate/reconcileCandidate blijven conflicterende installatie weigeren. Geen veilige writes bij resterende conflicten of algemene concurrente resolutie; nieuwe CI vereist. Actieve kluis schema 1, 19% volledig technisch/formele voortgang.

## M2.5e – beperkte veilige wijzigingen tijdens open conflict
M2.5d CI [47336592916](https://github.com/Gertjun/Project-Tracker/actions/runs/47336592916) op dce6bebd57e3a3754b8a7f1fd5210754e424edc0: 69/69 Node, Chromium en distributie groen. Expliciete independent command op volledige causale frontier, uitsluitend patch bestaande niet-getroffen projecttitel/omschrijving/prioriteit. Eigen observed safeState opnieuw valideren bij replay; conflictrelaties kunnen bij latere sync onzekerheid vergroten. Meerdere veilige patches na elkaar en commandoselectie met bewezen onafhankelijke descendants; gewone afhankelijke descendants blijven geblokkeerd. Geen actieve kluisinstallatie, algemene opvolgende/concurrente resoluties en andere veilige mutaties open. Nieuwe CI vereist, 19% volledig technisch/formele voortgang.

M2.5e eerste CI 47337246100 op e0bdc655ffb16edc2efbee3c3d8228e12f55d9a3 success. Review M2.5f: causale onzekerheid moet transitief doorwerken over vrijgegeven independent events; gemarkeerde independent suffix na bekende resolutie weigeren. Twee aanvullende regressies, nieuwe exacte CI vereist. Opeenvolgende en concurrente algemene resoluties nog open.

## M2.5g – opeenvolgende resoluties op causale grenzen
M2.5f [CI 47337409420](https://github.com/Gertjun/Project-Tracker/actions/runs/47337409420) op 70ffdadfd2ec66a7ec96d8a6774808fbc1e778a0: 74/74 Node, Chromium en distributie groen. Na een volledig geobserveerde resolutie kunnen gewone gelijktijdige commando's opnieuw worden gecontroleerd tegen de afgeleide state van die resolutie, zonder originele actorSeq/UUID/parents te herschrijven. Nieuwe conflictgroepen in het volgende segment kunnen via volledige commandoselectie worden opgelost. Test drie opeenvolgende resoluties, checkpointbehoud, latere compatibele wijzigingen en gereserveerde identiteiten. Gelijktijdige resoluties, late commando's buiten de causale grens en onafhankelijke patches in latere conflictsegmenten blijven geweigerd. Geïsoleerde schema-2-kandidaat, nieuwe CI vereist. 19% volledig technisch/formele voortgang.

## M2.6a – versleutelde schema-2-proeven
M2.5g [CI 47338061672](https://github.com/Gertjun/Project-Tracker/actions/runs/47338061672) op 402ce1ee35efd17e03923507fe2ea164377fa227: 78/78 Node, Chromium en distributie groen. Nieuwe geïsoleerde fixtures gebruiken echte gepinde Core 1.9.0 crypto/vault/sync met uitsluitend geheugenopslag en volledig gemockte GitHub Contents API, twee onafhankelijke device-ID's en gedeelde kluissleutel. Offline/dirty/clean/409 retry, archive zonder ledgerverlies, cross-key preview/force met remote-only event, conflict/oud schema weigering, migratie en persist retry. Geen actieve APP- of SW-wijziging; geen live SyncData of fysieke acceptatie. CI vereist. Algemene conflictinstallatie en concurrente resolutie nog open. 19% volledig technisch/formele voortgang.

## M2.6b – append-only voorbereidingsgrens en mogelijke Core-race
M2.6a [CI 47338342363](https://github.com/Gertjun/Project-Tracker/actions/runs/47338342363) op e1631e83f3cde8149dfab853a5312bd3399fc03a: 82/82 Node, alle vier echte versleutelde fixtures, distributie/pin/precache en Chromium groen. Aanvullende review: causale conflictkandidaten niet als onafhankelijke alternatieven selecteren; nieuwe pure mutation-boundary voor uitsluitend command/checkpoint, exacte append-only historie en Core-metadata, geen productie-aansluiting. Core 1.9.0 shell applyUpdate neemt snapshot en await mutator, sync kan tussendoor committen, setData accepteert valide verouderde historie. Characterization fixture reproduceert synthetische stale snapshot na sync en upload (geen veiligheidsacceptatie). PT-D14 voorgesteld voor centrale sessie-/revisiegebonden opt-in schrijfgrens; wachten op opdrachtgever, geen Core-wijziging. Fase 2 en actieve schema-2-integratie geblokkeerd totdat dit is opgelost en onafhankelijk getest. Concurrente resoluties/performance eveneens open. Nieuwe CI vereist, 19% volledig technisch/formele voortgang.

## M2.6c – latere onafhankelijke mutaties en prestatie-nulmeting
M2.6b [CI 47338729661](https://github.com/Gertjun/Project-Tracker/actions/runs/47338729661) op 1eb9c2e0eb02910fa7cee030c571ce92c64c29be: 86/86 incl. 1 characterization die veiligheidsafwijking bewijst. PT-D14 formeel geaccepteerd, centrale D32 [PR #82](https://github.com/Gertjun/PWA-Core/pull/82) afzonderlijk. Uitgebreide onafhankelijke patches in latere resolutiesegmenten, zelfde allowlist en verificatie per causale past; behoud bij volgende resolutie, late concurrentie schermt opnieuw af. Prestatie-nulmeting synthetisch 100/1000 lineaire events, 10 projecten, diagnostische index/replay/validatietijden en bytes; 2100 writes zelfde entity overschrijden bestaande 2M replaylimiet (characterization, geen prestatieacceptatie). Geen verlaging veiligheidscriteria, geen actieve schema 2. Nieuwe CI vereist, 19% volledig technisch/formele voortgang.

## M2.6d – causale replayoptimalisatie
M2.6c [CI 47340020695](https://github.com/Gertjun/Project-Tracker/actions/runs/47340020695) op d7f5589dd109211149558a56ad35b1cfb26c23a2: 90/90 incl. twee karakteriseringen. D32 technisch geaccepteerd, releasevoorbereiding zonder publicatie. Replay slaat bewezen causale prefix over, bij concurrency actor-gesorteerde write-index met binaire zoekgrens; behoudt ALLE eventreferenties en dezelfde vergelijkingsvolgorde voor echte concurrentie. Geen wijziging van projectiesemantiek of replaybudgetten. Conflictinspectie gebruikt dezelfde write-index; branchvalidatie en structural replay blijven conservatief. 2100/10000 updates één entiteit en 100/1000/10000 events tien projecten synthetisch toetsen, low-limit negatieve proef blijft. Geen fysieke performanceacceptatie of claim op volledige stressfixture (1000 work items, checkpoints, vertakte historie). Nieuwe CI vereist, 19% volledig technisch/formele voortgang.

## M2.6e – expliciete herbeoordeling concurrerende eerste resoluties
M2.6d [CI 47340941884](https://github.com/Gertjun/Project-Tracker/actions/runs/47340941884) op 160d7f54d934194ac054ca3b853d706137ce0d8f: 92/92, pin/distributie/Chromium groen; 10k lineaire events/10 projecten index 99 ms, replay 474 ms, validatie 532 ms, 2100 en 10k dezelfde entiteit slagen (replay+validatie 75/388 ms). Oude replaylimietproef vervangen door positief behoud + negatieve lage budgetproef. D32 releasekandidaat a39083859b110c799f2d6f166afaa07466975cd2 eind-CI 47340624274 success, 245/245 en releasemanifest; nog niet gepubliceerd. Afzonderlijke concurrente eerste resoluties met identieke command-frontier en resolves zijn nu geldige conflictdraft; alle takken apart gevalideerd, geheel afgeschermde projectie; nieuw expliciet review-event observeert alle rivalen, selecteert precies één complete resolutie met exacte effecten. Checkpoints behouden. Ook gelijke besluiten voorlopig expliciet reviewen. Andere frontiers, descendants, latere/nested concurrerende resoluties blijven fail-closed. Geen installatie. Nieuwe CI vereist.

M2.6e eerste CI 47341341098: 93/94; nieuwe regressies geslaagd, één oude veldresolverproef verwachtte generieke exception bij concurrente eerste resolutie. Bijgewerkt naar expliciet conflictdraft, installatie geweigerd, expliciete keuze en checkpointbehoud. Late branch blijft fail-closed. Geen runtimewijziging ten opzichte van eerste kandidaat; nieuwe exacte CI vereist.

## M2.6f – replay zonder herhaalde lineaire reconstructie
M2.6e [CI 47341586062](https://github.com/Gertjun/Project-Tracker/actions/runs/47341586062) op 7a87db4b8ef78387abb321c2b98fc81c8c861872: 94/94 incl. PT-D14 characterization; pin/distributie/Chromium groen. D32 definitief geaccepteerd en gemerged, officiële workflow nog te starten. Optimalisatie private replay: copy-on-write records, volledige assertState na ieder atomair event, alleen detached snapshots verlaten replay. Inspectie valideert lineaire prefix eenmaal, vanaf eerste fork blijft individuele branchreplay verplicht. Budgetten niet verhoogd. Test referentievolume 10 projecten/1000 work items/10000 events/1 checkpoint, lange gemeenschappelijke prefix + twee concurrerende tips en gemanipuleerde tak. Nieuwe CI vereist, geen actieve schema 2; 19% volledig technisch/formele voortgang.

## M2.6g – officiële D32-integratie
M2.6f CI 47342824818 op 3003400ba949060b31d8dc65063dec31f9b4f2a6: 97/97 incl. characterization; referentievolume replay 19279 ms, checkpoint create/verify 31050 ms (correctheid, nog geen interactieve acceptatie). Core immutable 1.11.0 tag 373d9587cb36ff03c7bde0dd0182d989de860904, release-CI 47343241855 245/245, post-merge Chromium groen. App 0.1.2/cache gelijk, officiële pin en archive/digests in CI, APP.revisionBoundUpdates true op foundation. Geïsoleerde commitDomainMutation gebruikt guarded Core handle, append-only voorbereidingsgrens en actuele device-ID. Negatieve test: stale snapshot na sync geweigerd vóór storage/revisie/PUT, remote event behouden, expliciete nieuwe mutatie convergeert. Actor-/requestafwijzing getest. Nieuwe CI vereist, geen schema-2-activering, verdere conflict-/performancevalidatie open. 19% volledig technisch/formele voortgang.

## M2.6h – gerichte tekstpatchvalidatie
M2.6g CI 47343846631 op 0d0d28ed68ac0ff34dda652c90a2d3d39db3b5d2: officiële archive byte-identiek, pin/precache en PT-D14 negatieve regressie groen; 97/98 Node door cachefixture hardcoded 0.1.1 (actieve versie 0.1.2), Chromium daardoor niet uitgevoerd. Fixture gebruikt nu APP.version, blijft exacte eigen cache en zustercachebehoud testen. Private replay valideert initial state volledig; uitsluitend project/workItem patch title/description valideert gewijzigde entiteiten, omdat deze velden geen enkele assertState-relatie beïnvloeden. Alle overige/mixed effects volledige assertState; openbare applyEffects ongewijzigd. Differentieel bewijs met structurele relaties, ongeldige tekst, cyclus, dubbele effect, archived, ongeldige initial state. Geen criteria versoepeld, volledige nieuwe CI vereist. Actieve schema 1; fase 2 open.

## M2.6i – concurrerende resoluties in opeenvolgende lagen
M2.6h [CI 47344303300](https://github.com/Gertjun/Project-Tracker/actions/runs/47344303300) op e00daf74927edec971a329a5423f06a93f1dbd25: 100/100, officiële Core 1.11.0-distributie, PT-D14 negatieve regressie en Chromium groen. Referentie replay 2981 ms, checkpoint create/verify 3762 ms. Nieuwe iteratieve resolutielagen generaliseren concurrerende latere besluiten en concurrerende herbeoordelingen op identieke frontier en resolves. Individuele branchvalidatie, volledige expliciete review, geen automatische winnaar, checkpoints behouden. Verschillende frontiers, niet-beoordeelde descendants en late branches buiten causale grens nog fail closed; conflictinstallatie nog niet aangesloten. Nieuwe CI vereist, actieve schema 1, 19% volledig technisch/formele voortgang.

## M2.6j – geïsoleerde versleutelde conflictkluis
M2.6i [CI 47345089305](https://github.com/Gertjun/Project-Tracker/actions/runs/47345089305) op 9f9c0063c38bc5ad515feb711ef58a12cd98f7a4: 102/102, distributie/pin/precache/Chromium groen. Afzonderlijke workspace validator/reconcile/restore summary op assertDraft, accepteert alleen volledig gevalideerde ondersteunde conflicten, niet willekeurige/ongeldige historie. Guarded append-only adapter voor command/checkpoint (bekend), selection/independent (gevalideerd conflict). Echte Core crypto met twee geheugenkluizen/mock API: conflictconvergentie, veilige mutatie, rivaliserende resoluties en review, checkpointbehoud, heropenen, cross-key preview/cancel/force met remote-only event, corrupte remote afwijzing. Strikte kandidaatvalidator blijft bestaan voor conflictvrije proeven, APP ongewijzigd schema 1. Nieuwe CI vereist; complexe afwijkende frontiers/late descendants nog fail closed. Geen productie- of platformacceptatie.

M2.6j eerste CI 47345429138 op 735609613547132a6adfaa4e1ef96bf936396b7c: 102/105; drie nieuwe workspaceproeven faalden omdat boolean true buiten fixture-aanroep aan test() werd doorgegeven; oude conflictvrije factory/merge/restore werd gebruikt. Herstel aanroep, alle veiligheidsasserties ongewijzigd. Nieuwe exacte CI vereist.

M2.6j tweede CI 47345641585 op 63d9d061d47c7200c084300d97abd0b509c3b7b3: 104/105, twee-client conflict/review en corrupte remote-afwijzing geslaagd. Herstelproef bevestigde preview/force en eventbehoud tot onjuiste leesaanroep: projectHistory geeft bij command-only conflict eerste conflictdiagnose, niet de volledig gevalideerde safeState. Expliciete inspectWorkspace (= assertDraft) als leesgrens toegevoegd en beide workspaceproeven gebruiken deze voor safeState. Geen veiligheidsasserties verwijderd; nieuwe exacte CI vereist.

M2.6j derde CI 47345926722: 104/105; de eerste vervanging raakte alleen de eerdere sync-proef, restore gebruikte nog projectHistory.safeState. Alle resterende workspace-aanroepen gecorrigeerd en broncontrole uitgevoerd. Nieuwe CI vereist.

## M2.6k – late, aantoonbaar onafhankelijke tekstwijzigingen
M2.6j [CI 47346102619](https://github.com/Gertjun/Project-Tracker/actions/runs/47346102619) op 9972d39e26ee32febc3700fa7cf23cb8f7869bc3: 105/105, distributie/pin/precache/Chromium groen, versleutelde conflicten, herstel en corruptieafwijzing. Nieuwe epoch-segmenten bevatten ook late commands buiten de ankerclosure, uitsluitend na eigen command-only causale replay en controle op gelijke bestaande doelprojectrecord én geen ongeobserveerde prefix-effecten op dat project. Alleen title/description-patches. Concurrente suffixwijzigingen blijven via bestaande inspectie conflicten; nieuwe normale mutatie observeert de volledige frontier. Tests voor late tak, checkpoint, vervolgcommando, conflict en afwijzingen. Meerdere afhankelijke late patches aan hetzelfde project, structurele effecten, overlap met resolutieprefix, verschillende resolutiefrontiers en late descendants van rivaliserende resoluties nog niet ondersteund. Nieuwe CI vereist, actieve schema 1, 19% volledig technisch/formele voortgang.

M2.6k eerste CI 47347272269: 107/108; alle nieuwe late-commandproeven groen; oudere selection-regressie verwachtte algemene afwijzing van een aantoonbaar onafhankelijk gewijzigd project. Bijgewerkt naar behoud van beide projectwaarden en alle events, commutatieve union; expliciet extra negatieve overlapassertie, oorspronkelijke afwijzing van afhankelijke selectie behouden. Geen runtimewijziging; nieuwe exacte CI vereist.

## M2.6l – late causale tekstketens
M2.6k [CI 47347557439](https://github.com/Gertjun/Project-Tracker/actions/runs/47347557439) op abc12c0d32bee6795b26664e3a27d34202da6453: 108/108, distributie/pin/precache/Chromium groen. Uitbreiding: bij late tekstpatch eerst eigen conflictvrije causale parentclosure valideren, vervolgens uitsluitend eerder gevalideerde daadwerkelijk geobserveerde late ancestors op de ankerstate reconstrueren. Vergelijk volledige doelrecord met oorspronkelijke state en blijf ongeobserveerde prefix-effecten weigeren, ook na revert. Geen originele event/parent/actorSeq-wijziging. Positieve keten/ACI/checkpoint, negatieve overlap/revert/afhankelijke selectie en versleutelde twee-client regressie. Algemene structurele late commands, afwijkende resolutiefrontiers en late rivalen blijven open. Actieve schema 1, nieuwe exacte CI vereist, 19% volledig technisch/formele voortgang.

## M2.6m – browseropslagcapaciteit karakteriseren
M2.6l [CI 47348276018](https://github.com/Gertjun/Project-Tracker/actions/runs/47348276018) op 7f1b8c1855f98669409017dcfb8452c4b2bf8f6b: 112/112, Core 1.11.0-distributie, pin/precache, Chromium groen. Late tekstketens, checkpoint/ACI, revertbarrière, afscherming afhankelijke effecten en twee versleutelde clients geslaagd. Risico R08: referentiepayload 4197132 UTF-8 bytes wordt door AES-GCM/Base64 ca. 5.60 MB vóór envelop-/metadataoverhead. Core 1.11.0 bewaart gehele envelop in localStorage. Nieuwe afzonderlijke Chromium-proef met byte-equivalente synthetische (niet-domein) payload, echt Core-crypto/storage, lege geïsoleerde context, guarded commit. Meet werkelijke envelopomvang en duurzaam schrijven/heropenen; bij quotaweigering controleer pending/flush reject, oude duurzame bytes/revisie/inhoud en volledige versleutelde recovery in geheugen. Karakterisering kan slagen terwijl capaciteit geblokkeerd is; geen acceptatieclaim. Geen Core-/APP-wijziging. Nieuwe exacte CI vereist.

M2.6m eerste CI 47348716805 op 36bb2e20fd4a2099d977086566f1b2a46d9c4218: 112/112 Node, distributie/pin/precache en foundation browser groen; capaciteitproef toont echte quotaweigering. Log CAPACITY_REFERENCE plainBytes 4197132, envelopeBytes 5596504, durable false, pending true, previousBytes/Revision/Payload intact, memory/recovery intact, flushRefused true. Directe fout 'De opslag op dit apparaat is vol.', status 'Opslaan is mislukt.'; laatste statusassertie faalde. Om reguliere regressies te kunnen onderscheiden van bekende afwijkingen: karakterisering toetst directe quotafout en registreert generieke status expliciet als afzonderlijke blocker; geen veiligheidsacceptatie of versoepeling fasecriteria. PT-D15 voorstel in DECISIONS.md; geen Core-wijzigingen vóór ontwerpacceptatie. Referentiecapaciteit is extra blokkade voor actieve schema 2. Alle zes werkpakketten open, 19% volledig technisch/formele voortgang. Nieuwe CI vereist.

## M2.6n – actoridentiteit en centrale PT-D15-ontwikkeling
M2.6m [CI 47349135747](https://github.com/Gertjun/Project-Tracker/actions/runs/47349135747) op 5dd15f8dc0ac3cdb25045a80c83ded301793b057: 112/112, foundation/distributie groen; capaciteit-/quotastatuskarakterisering bevestigt beide open afwijkingen. PT-D15 formeel geaccepteerd, Core D33 PR #83 op officiële 1.11.0; M1 geïsoleerde backend, geen actieve migratie. Nieuwe app-regressies voor actorbehoud bij cross-key restore, nieuw deviceId na reset/import, oude events en volgnummers onveranderd, stale actor geweigerd, cloned actor/sequence collision afwijzen zonder PUT en beide lokale/remote histories behouden; recovery-envelop zonder plaintext. Geen automatische reparatie van gekloonde actor; integrale pairing/native en conflictsemantiek open. Nieuwe CI vereist; actieve schema 1, 19% volledig technisch/formele voortgang.

## M2.6o – grote versleutelde remote en blobs-fallback
M2.6n [CI 47350854788](https://github.com/Gertjun/Project-Tracker/actions/runs/47350854788) op 5bce8b6007ff65448e67863773156c180dbb12f5: 114/114 Node, officiële distributie/pin/precache/Chromium groen; capaciteit/diagnose op Core 1.11.0 nog blocker. D33 M1/M2a CI 47351690782 groen; geïsoleerde backend, nog geen actieve adapter. Nieuwe synthetische versleutelde 3600-event importfixture met >1 MiB remote envelope, twee geheugenkluizen en mock Contents metadata encoding none + Git blobs API. Divergente onafhankelijke edits, 409 retry, exacte historische events behouden, ontbrekende blob geweigerd vóór revisiewijziging/PUT, herstel beschikbaarheid. Geen GitHub live test, geen browser-capaciteitsacceptatie. Nieuwe CI vereist, actieve schema 1, 19% volledig technisch/formele voortgang.

## M2.6p – vertakte referentiebelasting en lineaire stress
M2.6o [CI 47352901400](https://github.com/Gertjun/Project-Tracker/actions/runs/47352901400) op b467fb652cbd9f25ef66b41241be58b5f29e7e82: 115/115, distributie/pin/precache/Chromium groen, 3602 events, 2536640 bytes encrypted envelope, zes blob-GETs. Nieuwe referentieproef 10 projecten/1000 items/10000 gemeenschappelijke events, twee rivalen en afhankelijke descendants: expliciete conflicten, afscherming ook bij ander doelrecord, permutatie-invariant, checkpointverificatie. Afzonderlijke lineaire stressproef 100000 events/10 projecten: index/replay en heapmomentopname, geen tijd- of native prestatieacceptatie en geen 10000-item stressclaim. Nieuwe CI vereist, fase 2 open, actieve schema 1 en officiële pin 1.11.0.

## M2.6q – volledig synthetisch domeinstressvolume
M2.6p [CI 47355454035](https://github.com/Gertjun/Project-Tracker/actions/runs/47355454035) op 892e5325073ee4e08fa3a472cde0c68409e79d7c: 117/117 Node, distributie/pin/precache/Chromium groen. Referentie 4.197.132 bytes, replay 1485 ms, checkpoint create/verify 2721 ms; vertakt 10004 events, één conflict, vier geblokkeerde events, 808 veilige entiteiten, inspectie 5855 ms. Lineaire stress 100000 events/10 projecten, 38.370.369 bytes, index 498 ms, replay 1224 ms, heapmomentopname 243.792.448 bytes. Capaciteitskarakterisering op officiële 1.11.0 blijft negatief. Nieuwe afzonderlijke domeinstressproef met 100000 events, 10 projecten, 10000 werkitems en één checkpoint: aanmaak in geldige atomaire batches van 100, vervolgens lineaire tekstpatches; controle volledige state, twee eindwaarden, checkpoint en integrale kandidaatvalidator, weigering boven eventlimiet. Dit is geen representatieve interactieve workflow, vertakte stress, native meting of duurzame opslagacceptatie. Nieuwe exacte CI vereist. Actieve schema 1 en officiële pin 1.11.0 blijven; geen runtimewijziging, fase 2 open.

## M2.6r – private replay zonder volledige mapkopie voor tekstpatches
M2.6q [CI 47365373918](https://github.com/Gertjun/Project-Tracker/actions/runs/47365373918) op e8f93c369c9c5d9690ccde57f49baff8ad23f53e: 118/118, pin/distributie/Chromium groen. Volledig domeinstressvolume 100000 events/10000 items/10 projecten/checkpoint, 44.365.729 bytes; replay 139672 ms, checkpoint+validatie 426719 ms, heapmomentopname 366.226.848 bytes. R09: ongeschikt voor interactieve belasting; geen tijdacceptatie. D33 Core CI 47365372923: geauthenticeerde 4.197.132 en 38.370.369 plaintext bytes duurzaam geschreven/heropend, maar nog geen integrale appopslag. Oorzaak in private replay: Map-kopie per event, ook bij niet-relationele tekstpatch. Nu valideert en stage't de private replay alle uitsluitend title/description-patches op project/workItem vóór enige wijziging aan de private Map. Alle overige/mixed effecten houden de bestaande volledige toestandvalidatie; openbare applyEffects ongewijzigd, detached snapshots, event-/replaylimieten ongewijzigd. Nieuwe differentiële en negatieve atomiciteitsproef, ongewijzigde volledige stressfixture opnieuw meten. Geen actieve runtime-aansluiting (state.js niet in actieve import/precache), app/cacheversie 0.1.2 en pin 1.11.0 blijven. Nieuwe exacte CI vereist. Fase 2 open.

M2.6r eerste [CI 47370120413](https://github.com/Gertjun/Project-Tracker/actions/runs/47370120413) op 80903b1fc7694de9c253482410e8159cc45b2e4d: 118/119; volledige stressfixture geslaagd (replay 2622 ms, checkpoint+validatie 10440 ms, heapmomentopname 285.251.032 bytes). Nieuwe differential fixture faalt vóór uitvoering door iteratie over payload i.p.v. payload.events; destructurering gecorrigeerd, geen veiligheidsassertie verwijderd of runtime gewijzigd. Chromium overgeslagen wegens Node-fout; nieuwe exacte CI vereist. Geen prestatieacceptatie op mislukte kandidaat.

## M2.6s – herhaalde checkpointverificatie zonder identieke replay
M2.6r [CI 47370479901](https://github.com/Gertjun/Project-Tracker/actions/runs/47370479901) op bda4e400b661a497b1327b8ffa8a3bb48e7ae178: 119/119, distributie/pin/precache/Chromium groen. Volledig stressvolume 44.365.729 bytes, replay 2990 ms, checkpoint+validatie 11345 ms, heapmomentopname 427.864.016 bytes. R09 tijdverbetering bevestigd, geen geheugendaling of native prestatieacceptatie. D33 Core CI 47370565546 bevestigt geauthenticeerde create/migrate/resume, referentie en kleinere stresswrites. Nieuw: checkpointcollectie hergebruikt de reeds gevalideerde eventindex en maximaal één onafhankelijk gereconstrueerde snapshot binnen dezelfde aanroep, uitsluitend bij exact gelijke opeenvolgende frontier. Elk checkpoint eigen metadata/identiteit/snapshotvergelijking; werkbudget per checkpoint ongewijzigd; geen persistent cache, geen vertrouwen in aangeleverde snapshot. Negatieve proeven voor vervalsing, metadata, frontier en ID-collision. Geen wijziging actieve schema 1, Core-pin of app/cacheversie; nieuwe exacte CI vereist. Complexe conflictsemantiek en integrale opslag blijven open.

## M2.6t – beperkte late werkitemtekstwijzigingen
M2.6s [CI 47393784160](https://github.com/Gertjun/Project-Tracker/actions/runs/47393784160) exact e62d6fbb371d0b109d31f6ae9960fecc03ac0fe3: 120/120 Node, pin/distributie/Chromium groen. Stress replay 2185 ms, checkpoint+validatie 7442 ms, heapmomentopname 569.535.048 bytes; geen piek-/native acceptatie, localStorage-capaciteit blijft negatief. Core M3d CI 47394058334 groen, passkeySession true en volledige byte-equivalente 44.365.729 plaintext bytes duurzaam. Nu uitbreiding van bestaande late projecttekstpatch-contract naar workItem title/description onder identieke causale en volledige recordgelijkheidscontrole, geen onzichtbare herschrijving van parents/actor/UUID. Uitsluitend bestaande entiteiten, geen structurele/lifecycle/gewicht/voortgang/acceptatiepatches. Negatieve proef gewijzigde prefix, late structurele patch en gelijktijdige lokale rivaliserende patch met afhankelijke nakomeling; checkpoint en convergentie. Algemene late structural changes, rivaliserende resolutiefrontiers en descendants blijven fail-closed. Geen actieve schema-2-aansluiting, pin 1.11.0, versie 0.1.2; nieuwe exacte CI vereist.

M2.6t eerste CI 47430475113 op 03a1f9ef35556b87eaa1d37c6297467443083fde: 120/121. Nieuwe fixture poogde vooraf een resolutie met een gewone conflict-afstammeling te construeren; bestaande veiligheidsgrens UNSUPPORTED_SELECTION_DESCENDANTS blokkeerde terecht. Fixture gebruikt nu een werkelijk concurrerende, zelfstandig geldige prefixwijziging vanaf root om de late-write barrier te testen. Geen runtimewijziging of veiligheidsassertie verwijderd; nieuwe exacte CI vereist.


M2.6t [CI 47430843858](https://github.com/Gertjun/Project-Tracker/actions/runs/47430843858) op e64a27cb3627b33d02b03c4b3c3a7f765ad33f01: 121/121, pin, distributie, precache en Chromium groen. Volledig domeinstressvolume replay 1802 ms, checkpoint+validatie 6296 ms, heapmomentopname 329.572.584 bytes. Capaciteit Core 1.11.0 nog negatief; oude durable bytes/revisie/payload, pending/recovery en flushrefusal bevestigd.

## M2.6u – atomaire late multi-record tekstcommando's (5 december 2026)
Nieuwe regressie in tests/history-epochs.test.js op exact 44f200d1404f8844219ded39562201c0ee676825 / tree 755e025607f53af87f8a18ceef52b9331656d98a. Eén laat commando met project- en werkitemtekst wordt alleen volledig aanvaard als alle records en oorspronkelijke eventidentiteit kloppen. Bij gewijzigd werkitemrecord in prefix of gemengd structureel effect wordt de volledige union geweigerd; beide inputs ongewijzigd, geen gedeeltelijk toepassen. Convergentie en idempotentie. [CI 47497740055](https://github.com/Gertjun/Project-Tracker/actions/runs/47497740055) job 145604565715: 122/122 Node, 0 fail/skip, nieuwe subtest expliciet geslaagd; officiële distributie/pin/precache en Chromium groen. Stress 2346/8406 ms, heapmomentopname 398.246.072 bytes, geen native acceptatie. Capaciteitskarakterisering op Core 1.11.0 nog steeds negatief. Geen runtime- of Core-pinwijziging. D33 M3e onafhankelijk groen, M3f.1 aparte Core-kandidaat. R08, R09, complexe causale conflicten en integrale schema-2-/storage-validatie blijven open; geen fase-2-acceptatie. Alle zes WP's open; volledig technisch en formeel 19%. Dit is een docs-only bewijsregistratie; runtime en tests identiek met genoemde kandidaat.

## M2.6v – conflict op atomair laat commando
[CI 47498745673](https://github.com/Gertjun/Project-Tracker/actions/runs/47498745673), job 145607717885, exact c3b4ec96272278e8c34da392a3a3a3ae80439ee7: 123/123 Node, 0 fail/skip; subtest 69 bevestigt blokkering van beide records en causale nakomeling, behoud event en convergentie. Pin/distributie/precache/Chromium groen. Domeinstress 100.000 events, 10.000 items, 44.365.729 bytes: replay 1695 ms, checkpoint+validatie 5885 ms, heapmomentopname 394.912.856 bytes. Geen native bewijs. Capaciteit Core 1.11.0 blijft negatief; oude bytes/revisie/payload en recovery intact, flush geweigerd. Geen runtimewijziging, geen faseacceptatie; alle zes WP's open, formeel 19%. Docs-only bewijsregistratie.

## M2.6w – overlappende atomaire conflicten met twee checkpoints
Nieuwe synthetische regressie: concurrerende commando's raken dezelfde twee records en een causaal vervolg raakt een derde. Gedeeltelijke projectie en guarded merge worden geweigerd. Beide checkpoints en oorspronkelijke events blijven aanwezig en omgekeerde union levert dezelfde uitkomst. WP2.3/2.4 blijven open. Geen runtime- of Core-pinwijziging. Exacte onafhankelijke CI volgt op de kandidaat.

M2.6w [CI 47505791611](https://github.com/Gertjun/Project-Tracker/actions/runs/47505791611), job 145629652135, exact `3465effe67c292dcb69e13aa2e19f64583b03eb8` / tree `e96a1408efdc3e5dba1e30b542b90b8c49701a94`: 124/124 Node, inclusief de nieuwe conflictproef, distributie/pin/precache en Chromium geslaagd. R08 blijft open: Chromium weigert de referentieomvang op officiële Core v1.11.0.

## M2.6x – hergebruik van checkpointreplay bij gelijktijdige observaties
Bij het opvragen van één tijdstip wordt de eventindex eenmaal opgebouwd. Opeenvolgende checkpoints delen maximaal één lokaal gereconstrueerde snapshot wanneer hun canonieke frontiers gelijk zijn. Elk checkpoint houdt individuele metadata- en snapshotvalidatie. Afwijkende frontiers blijven ambigu en een vervalste snapshot blijft geblokkeerd. Geen wijziging in schema, historie, replaybudget voor payloadvalidatie of actieve runtime.

### Onafhankelijke validatie M2.6x

[CI 47506095290](https://github.com/Gertjun/Project-Tracker/actions/runs/47506095290), job 145630595082, op `b07f5d71b849af4dea723b0d7f64381f0164e783` / tree `a3a9bbd77dbccbc2f6e896d1f80af55fa65386e5`: 125/125 Node, officiële Core-distributie, pin, precache en Chromium geslaagd. De synthetische stressfixture (100.000 events, 44.365.729 bytes) vergde 3056 ms voor replay en 9954 ms voor checkpoint plus validatie. De heapmomentopname bedroeg 442.949.752 bytes. Een afzonderlijke lokale Node-run bereikte 755.416 KiB procespiek-RSS inclusief fixture en runtime. R09 blijft open tot representatieve metingen op de ondersteunde platforms.

R08 blijft geblokkeerd op Core v1.11.0. De quotaproef bevestigt behoud van eerdere bytes, revisie, payload en recovery. [D33 CI 47506082611](https://github.com/Gertjun/PWA-Core/actions/runs/47506082611) bewijst duurzame opslag van dezelfde payloadomvang in de geïsoleerde Core-opslagproef. R08 vereist integrale validatie van Project Tracker met een officiële D33-release. WP2.1–2.6 blijven open. Formele en volledig afgeronde technische programmavoortgang blijven 19%. Deze registratie wijzigt uitsluitend documentatie.


## M2.6y – aanvullende R09-meet- en regressiecyclus
Op `a003c67ce7aba132b7d5d06df3c995bdd8c77c5d` (CI 47659558700 groen, 129/129 Node) is de enkel-actorindex compacter gemaakt. De volledige causale en domeinvalidatie bleef behouden; onafhankelijke graaftraversal en negatieve actor-/frontierproeven zijn geslaagd. De totale mediane procespiek is in die meetserie niet overtuigend verbeterd (+0,40% versus directe referentie), ondanks lagere validatiegrensmomentopname. Zie [STORAGE-CAPACITY](STORAGE-CAPACITY.md) voor de exacte cijfers en vervolgmeting met twee actoren. R08, R09 en WP2.1–2.6 blijven open; formeel en volledig technisch afgerond 19%. Actief schema 1 en officiële Core v1.11.0 ongewijzigd.


### M2.6y — herhaalmeting geslaagd en derde scenario
[CI 47671389283](https://github.com/Gertjun/Project-Tracker/actions/runs/47671389283) op `263aecf279e32b4383b053bf2573db56a3640a7e` (129/129, 36 meetprocessen) bevestigt in de herhaling -8,00% mediane piek bij één actor en -0,61% bij twee lineair causale actoren. Eerdere enkel-actorserie +0,40% blijft historisch bewijs. Aanvullende test-only vergelijking gebruikt bestaande vertakte referentietest en negen verse processen. Zie STORAGE-CAPACITY voor exacte cijfers, grenzen en onafhankelijke bewijseisen. Geen runtime- of schemawijziging, R08/R09 en WP2.1–2.6 open, formeel 19%.

### M2.6y — derde scenario onafhankelijk gevalideerd
[CI 47684672888](https://github.com/Gertjun/Project-Tracker/actions/runs/47684672888) op `87deb95f09d4d4ff6932241624cd6be0283c71d3`, 129/129 Node en 45 meetprocessen, inclusief echte causale vertakking. Mediane procespiek versus directe referentie +0,42% bij één actor, -0,48% bij twee lineaire actoren en -5,59% bij de vertakte referentie (inspectietijd +4,67%). Geen overtuigend algemeen/native geheugenbewijs; volledige cijfers en beperkingen in STORAGE-CAPACITY. R08/R09, WP2.1–2.6 en fase 2 blijven open; formeel en volledig technisch afgerond 19%. Actief schema 1 en officiële Core v1.11.0 ongewijzigd. Documentatie-only.

## M2.6z — WP2.4 historische leesgrens en afzonderlijke acceptatievoorbereiding
[Acceptatiegereedheid per WP](ACCEPTANCE-READINESS.md) maakt het kritieke pad, oorspronkelijke criteria, bewijs en resterende gaten expliciet. De zes WP's blijven formeel open, ieder 3 pp, formeel 19%; eerste afzonderlijke reviewkandidaat WP2.4. Ontbrekende controle: observationAt valideerde alleen checkpoints met de gevraagde tijd; dubbele/colliding identiteit of vervalst snapshot op ander tijdstip kon een schijnbaar geldig punt/gap opleveren. Hergebruik volledige bestaande collectievalidatie, inclusief begrensde replay en unieke ID's, en reeds gebouwde index. Geen fictieve historie, geen extra opslag of actieve schemawijziging. Volledige workspace-admissie blijft verplicht. Negatieve regressies voor buiten de tijd vallende corruptie, ID-collision, invalid time, limiet en detached output. Voor push tien lokale geïsoleerde mockchecks (geen echte replay/repo-suite), exacte onafhankelijke CI vereist. R08, prestatie-/geheugenrisico en oorspronkelijk R09-vertrouwelijkheidsrisico open; nummerbotsing geregistreerd. Geen criteriawijziging, faseovergang of Core-pinwijziging.

### M2.6z.1 — WP2.4 exitcriteria expliciet beproeven
M2.6z exact `74b6de4dc7675987f7fd28e376e3905c996d4410` / tree `badc4c108c44410da2b79ee5e69be9013dcc8308`, [CI 48059767937](https://github.com/Gertjun/Project-Tracker/actions/runs/48059767937), job 147454515127 success: 130/130 Node, 0 fail/skip, officiële distributie/pin/precache, foundation en alle 45 meetprocessen groen. Review tegen byte-identieke geaccepteerde HISTORY, DEVELOPMENT-PLAN en PT-D05/06 op fed524b32a1abc102ddf8d9b11246f44ddc3cb10: bestaande tests verifiëren exacte replay, immutable historische observatie, late arrivals, ambiguïteit, onbekende perioden, recordbehoud. Bestaande performance-oracle vergelijkt nonmax/conflict/unknown met afzonderlijke replay. Toegevoegd twee expliciete test-only exitproeven: exacte foutcodes bij conflicterende/niet-maximale/onbekende frontier, behoud oorspronkelijk branchmeetpunt, lege expliciete genesisobservatie zonder globalComplete, grens 2.000.000 replayeenheden en weigering 2.001.000 met dezelfde frontier (geen limietwijziging). Preflight: beide nieuwe testbodies geslaagd met exact opgehaalde domeinmodulebodies in geïsoleerde JS-harness, vereenvoudigde fixturehelper en JSON-clone-shim; geen claim native Node/ESM of volledige repo-suite. Eerdere vermelding tien mockchecks niet opnieuw onafhankelijk verifieerbaar, niet gebruikt als acceptatiebewijs. Exacte onafhankelijke CI vereist. WP2.4 eerste kandidaat voor formele afzonderlijke acceptatie, niet reeds geaccepteerd. Geen schema/pin/runtimewijziging, formeel 19%.

## Formele acceptatie WP2.4 — 8 december 2026
Opdrachtgever accepteert op 8 december 2026 uitsluitend WP2.4 – Projectie en checkpoints op commit `fd02b2d9e4b8fc1b5401353692d66ed5d68ededa`, tree `2ca70a2595273bc9282ffd94d0742c8341e41266`, inclusief [CI 48061913939](https://github.com/Gertjun/Project-Tracker/actions/runs/48061913939), job 147461901008, 132/132 Node, 0 fail/skip, officiële distributie/pin/precache, Chromium-foundation en 45 meetprocessen groen en de beperkingen in [acceptatievoorstel PR #1](https://github.com/Gertjun/Project-Tracker/pull/1#issuecomment-7517448629). Formele en volledig technisch afgeronde gewogen programmavoortgang: 22% (14/54 WP; fase 0 10%, fase 1 9%, WP2.4 3 pp); fase 2: 1/6 formeel geaccepteerd. Geen herweging. WP2.1/2.2/2.3/2.5/2.6 blijven open; de uitvoerende bronreview met onafhankelijk Actions-bewijs is geen afzonderlijke auditorreview. R08, geheugen-/prestatierisico en oorspronkelijk R09-vertrouwelijkheidsrisico blijven open; geen native of integrale opslagacceptatie. Actief schema 1, app/cache 0.1.2, officiële Core v1.11.0 ongewijzigd. Zelfstandig verder binnen fase 2 en D33. Geen schema-activering, fase 3, merges, releases of publicaties; geen productiegegevens of SyncData.

## M2.7a — correcties op eerder geobserveerde registratie (WP2.1/2.2)
Na formele WP2.4-acceptatie (22%) blijft het bestaande HISTORY-contract gelden: correctie verwijst naar eerder event, immutable bron blijft behouden. Broncontrole: timeEntry/costEntry correctionOf werd alleen na alle effecten gecontroleerd, zodat een correctie een in hetzelfde commando nieuw gemaakte registratie kon gebruiken (zelfs cyclisch). Controleer de oorspronkelijke state vóór create; gewone atomaire structurele forward references blijven toegestaan. Afwijzing zonder wijziging van state of replay; concurrente, niet-geobserveerde bron wordt in eigen causale voorgeschiedenis geweigerd. Behoud bestaande project-/valutacontrole. Geen nieuwe correctierekenmethode, geen wijziging van schema, actieve app of Core-pin. Twee nieuwe testbodies preflight groen met opgehaalde modulebodies in geïsoleerde JS-harness (JSON clone shim, geen volledige Node-suite); exacte onafhankelijke CI vereist, inclusief WP2.4-regressie. Formeel 22%, WP2.1/2.2 blijven open.


## M2.7b — PT-D16 geaccepteerd, getypeerde sjabloonversies
Opdrachtgever accepteert PT-D16 op 9 december. Exact [contract](TEMPLATE-CONTRACT.md), schema-2 kandidaatmodule en wire/causaliteit-/immutable-regressies toegevoegd. Twee geïsoleerde testbodies met echte opgehaalde modulebodies en JSON-clone-shim groen; integrale Node/ESM/Chromium en causale unionfixture vereisen onafhankelijke CI. Actieve app/schema/pin ongewijzigd; 22% formeel, WP2.1/2.2 blijven open. Geen fase 7.

M2.7b bronzelfreview: Object.hasOwn zou een array zoals ['task'] via property-key coercion kunnen toelaten. Expliciete stringtypepoort toegevoegd vóór keylookup; negatieve typegevallen en exacte collectie-/daggrens opgenomen. Vijf geïsoleerde validatorchecks groen; exacte opvolger-CI vereist. Geen criteria- of actieve runtimewijziging.

## M2.7c — exacte sjabloongrenzen
M2.7b exacte kandidaat `af46e101aecfc7903c271ffee52c6aed1efa7c4b`, tree `2dba4a09221c4b98f44abbe4486a688a22483434`, [CI 48278519604](https://github.com/Gertjun/Project-Tracker/actions/runs/48278519604), job 148214665657: 137/137 Node, 0 fail/skip, distributie/pin/precache, foundation en volledige R09-vergelijkingscyclus success. Eerste kandidaat 249bd304 CI 48278392659 cancelled, geen PASS.

M2.7c test-only: één aanvullende regressietest met 13 grensasserties (gecombineerde 256/257 records, cross-collection key collision, key 10000/10001, offset+duur 36500/36501, milestone bovengrens, 65536/65537 tekstunits, lag 36500/36501, non-string kind). Exact opgehaalde modulebodies in geïsoleerde JS-harness 13/13, geen volledige Node/ESM/Chromium lokaal; nieuwe exacte CI vereist. Geen wijziging van kandidaatmodel, actieve schema 1, pin 1.11.0 of app/cache 0.1.2; WP2.1/2.2 open, formeel 22%.

## M2.7d — besluitvervangingslinks
M2.7c exact `a66b95ca683c2315a79622ce5a8307d1d1379471` / tree `1dc28b9f57e544d7b6a6e22364959707067b206a`, [CI 48319899577](https://github.com/Gertjun/Project-Tracker/actions/runs/48319899577), job 148359248249 success: 138/138, 0 fail/skip, distributie/pin/precache, foundation en volledige R09-vergelijkingscyclus groen. Test-only delta; mediane gehele procespiek RSS KiB referentie/kandidaat 675056/529080 (1 actor), 606984/605508 (2), 171256/163808 (branched). Geen causaliteitsclaim voor geheugenverschil, geen native acceptatie.

WP2.1/2.2 bronreview op geaccepteerde fase-0 ARCHITECTURE (blob 0687a3e574adea2e26fa05bba71b886cc2ed32ef) en FUNCTIONAL-DESIGN (a792a59da3f05f33b45a5e522e9c6f5b7c6ad6aa), byte-identiek met fed524b32a1abc102ddf8d9b11246f44ddc3cb10: besluitvervangingslink en acyclische graph vereist. Oude module accepteerde twee besluiten die elkaar vervangen in één synthetisch commando. Nieuwe kandidaat controleert acyclic graph van alle besluiten inclusief archived, behoud self/ref/projectgrenzen en bestaande atomaire afwijzing. Geen nieuw status-/chronologie-/vervangingsproces (fase 5 blijft open); concurrente individueel valide links die samen cyclus vormen moeten als conflict beide events behouden. Directe bronbody-harness met JSON-cloneshim 23 asserties groen, unionproef toegevoegd maar lokaal niet integraal uitgevoerd. Onafhankelijke exacte Node/Chromium/R09 CI vereist. Isolatie actief schema 1 en officiële Core 1.11.0, app/cache 0.1.2 ongewijzigd; geen fase 3/5-activering. Formeel 22%; WP2.1/2.2/2.3 open.

## M2.7e — WP2.1 exitregressies
M2.7d exact `1a96ad817da8dbca88f2183a9c9f5a72ac4c4342` / tree `8f558d85651e9bb67d5bb63ec19ff1e6c41b2881`, [CI 48321945116](https://github.com/Gertjun/Project-Tracker/actions/runs/48321945116), job 148366564748 success: 140/140 Node, 0 fail/skip, distributie/pin/precache, foundation en volledige R09-vergelijkingscyclus groen. Subtests 129/130 acyclische besluitvervanging en concurrente union behouden alle events. Mediane hele procespiek RSS KiB referentie/kandidaat 585564/553336 (1 actor), 601768/606620 (2), 173172/163680 (branched). Geen native bewijs, geen R08/R09-sluiting.

M2.7e test-only: vier aanvullende regressies voor exacte UUID/versie/collectiegrenzen, getypeerde registers en projectreferenties, veilige URL/target, en volledige payloadadmissie/migratie van malformed/incompatible envelopes. De twee grens-/registertestbodies uitgevoerd met exacte opgehaalde modulebodies, JSON-cloneshim: 69/69 asserties groen (33 wire, 36 register); URL en volledige candidate admission niet lokaal uitgevoerd (native URL/volledige ESM afhankelijkheden ontbreken), syntaxcontrole groen. Eerste preflightfixture genereerde negatieve recordedAt; vóór branchwrite gecorrigeerd. Onafhankelijke exacte CI vereist. Bovengrens envelope shape is geen claim dat een collectie van nulls of maximale runtimebelasting valide is. Geen runtime-, model-, schema-, appversie- of pinwijziging.

## M2.7f — herstel na NO-GO WP2.1 (26 december 2026)
Herstelt het blokkerende punt en de vier kleinere punten uit de [beoordeling](https://github.com/Gertjun/Project-Tracker/pull/1#issuecomment-8087156365). Keuzes staan als voorstel in PT-D18. Dit wijzigt ook `js/history/projection.js` uit het geaccepteerde WP2.4: alleen de rekenwijze, niet de uitkomst.

Lokaal gemeten (Node 22, geen platformbewijs), 10.000 wijzigingen: registratiecontrole van 25–32 s met 20 acceptaties naar circa 0,2 s met 1.000 acceptaties. Een titel wijzigen duurt circa 3–4 s, samenvoegen circa 4–5 s.

Open voor WP2.3: `inspectConflicts` weigert een samenvoeging met een echt conflict op 10.000 wijzigingen al bij 9 wijzigingen per apparaat (`REPLAY_LIMIT`). Bestond al en is hier niet gewijzigd. `compareLeafRevision` meldt bij veel latere wijzigingen nog `unknown`.

WP2.1 blijft open tot een andere sessie dit beoordeelt en Geert het accepteert. Formeel 22%. Schema 1, appversie 0.2.0 en Core v1.12.1 zijn ongewijzigd.

## M2.7g — herstel na tweede NO-GO WP2.1 (26 december 2026)
Herstelt het blokkerende punt uit de [beoordeling van PR #3](https://github.com/Gertjun/Project-Tracker/pull/3#issuecomment-8088135087): na één conflictkeuze en één gewone samenvoeging liep de kluis vast op `REPLAY_LIMIT`. Raakt `projection.js`, `conflicts.js`, `selection.js` en `state.js`; alleen de rekenwijze, niet de uitkomst.

Bewijs met verzonnen gegevens: `tests/history-decision-volume.test.js`, klein en op 10.000 wijzigingen met 2.100 registraties. Drie van de vier tests falen op `556e2ca`. Oud en nieuw gaven in circa 350.000 vergelijkingen, op willekeurige en deels ongeldige histories, geen verschil in uitkomst, stand of foutcode; drie bewust ingebouwde fouten werden wel gevonden. Die vergelijking staat niet in de repo.

Lokaal gemeten op 10.000 wijzigingen (Node 22, geen platformbewijs): wijzigen 5,5 s, samenvoegen 9 s, een nieuw conflict samenvoegen 10 s, kiezen 14 s. De eerder genoemde grens van 9 wijzigingen per apparaat bij een echt conflict (M2.7f) geldt hier niet meer.

Nog open:
- `CHECKPOINT_REPLAY_LIMIT` (WP2.4): opgelost in M2.7h na akkoord van Geert.
- Een conflict waarna een apparaat op dezelfde tak heeft doorgewerkt, kan nog niet worden gekozen (`UNSUPPORTED_SELECTION_DESCENDANTS`, WP2.3). Bestond al.

WP2.1 blijft open tot een andere sessie dit beoordeelt en Geert het accepteert. Formeel 22%. Schema 1, appversie 0.2.0 en Core v1.12.1 zijn ongewijzigd.

## M2.7h — observatiepunten en een lang offline apparaat (26 december 2026)
Geert gaf akkoord om de limiet op observatiepunten uit WP2.4 aan te passen. Voorheen weigerde de kluis bij 200 punten en 10.000 wijzigingen elke volgende wijziging. De oude grenstest is daarom vervangen.

Daarbij gevonden en hersteld: had één apparaat een wijziging gemaakt en was het daarna lang offline, terwijl twee andere bleven samenvoegen, dan werd samenvoegen geweigerd (`REPLAY_LIMIT`, 10.000 wijzigingen in 500 rondes).

Bewijs met verzonnen gegevens: vijf nieuwe of vervangen tests. Vergeleken met `ca53c61`, met echte en vervalste punten en structurele wijzigingen op vier apparaten. De eerste versie accepteerde een punt met een overbodige voorganger; dat is hersteld en heeft een eigen test. Daarna nul verschillen in circa 190.000 vergelijkingen. Twee voorzorgen in `ordersAlike` maakten in deze proef nergens verschil; zij zijn dus beredeneerd, niet door een falende proef aangetoond. De vergelijking staat niet in de repo.

Lokaal gemeten (Node 22, geen platformbewijs), 10.000 wijzigingen en 260 punten: wijzigen 6 s, samenvoegen 10 s.

Bekende grens: voegen twee apparaten elke ronde allebei een structurele wijziging toe die niet los te zien is, zoals een subtaak, terwijl een derde lang offline is, dan geldt nog de volledige berekening met de limiet van 2.000.000.

WP2.1 blijft open tot een andere sessie dit beoordeelt en Geert het accepteert. Formeel 22%. Schema 1, appversie 0.2.0 en Core v1.12.1 zijn ongewijzigd.

## M2.7i — herstel na derde NO-GO WP2.1 (26 december 2026)
Herstelt het blokkerende punt uit de [beoordeling van `a72e29b`](https://github.com/Gertjun/Project-Tracker/pull/3#issuecomment-8092183291): een lang offline apparaat werd geweigerd als de andere twee in circa 200 rondes dezelfde taak hadden gewijzigd. De bekende grens voor structurele wijzigingen uit M2.7h is hiermee ook weg. `ordersAlike` is vervallen. Ook hersteld: bij 10.000 wijzigingen en een open conflict werd een losse projecttitel na nul of één keer geweigerd.

Bewijs met verzonnen gegevens: negen nieuwe tests, voor en na een conflictkeuze. Circa 210.000 vergelijkingen met `556e2ca`: geen verschil in uitkomst, stand of foutcode. Een bewust ingebouwde fout in het hervatten werd direct gevonden. De vergelijking staat niet in de repo.

Lokaal gemeten (Node 22, geen platformbewijs): 10.000 wijzigingen met in elke ronde dezelfde taak 2 s; 2.000 wijzigingen met in elke ronde twee subtaken 4 s, was 158 s.

Bekende grens: nieuwe taken en andere structurele wijzigingen controleren nog steeds de hele stand. Werken vijf apparaten duizenden wijzigingen lang door zonder ooit een gezamenlijk moment, dan duurt dat minuten.

De bouwer is de sessie die `a72e29b` beoordeelde. WP2.1 blijft open tot een andere sessie dit beoordeelt en Geert het accepteert. Formeel 22%. Schema 1, appversie 0.2.0 en Core v1.12.1 zijn ongewijzigd.

## M2.7j — gemiste en dubbele conflictkeuzes, WP2.3 (26 december 2026)
Herstelt de WP2.3-punten uit de [beoordeling van `a72e29b`](https://github.com/Gertjun/Project-Tracker/pull/3#issuecomment-8092183291), volgens voorstel PT-D19. Aparte branch bovenop PR #3.

Bewijs met verzonnen gegevens: zeven nieuwe tests in `tests/history-late-choices.test.js`. In negen bestaande tests is een verwachte weigering vervangen door het nieuwe gedrag; dat is een bewuste contractwijziging. Daarnaast ruim 130.000 willekeurige samenvoegingen. Waar `a72e29b` een kluis aanvaardde, is de uitkomst gelijk. De volgorde van samenvoegen maakt niet uit, elke aanvaarde wijziging geldt op precies wat zij zag, en elk `late-change`-conflict en elke dubbele keuze was af te handelen. Die proef staat niet in de repo.

Lokaal gemeten (Node 22, geen platformbewijs), circa 10.000 wijzigingen: 300 late wijzigingen samenvoegen 1 s, met 280 botsingen 4 s.

Nog open in WP2.3, bestond al:
- Werkt een apparaat na een botsende wijziging door, dan is het conflict nog niet te kiezen (`UNSUPPORTED_SELECTION_DESCENDANTS`). In de willekeurige proef was dit veruit de meest voorkomende blokkade.
- Kiezen twee apparaten voor hetzelfde conflict terwijl één van beide al een extra wijziging had ontvangen, dan wordt samenvoegen geweigerd (`UNSUPPORTED_RESOLUTION_CHAIN`).
- Twee keuzes, waarna één apparaat al een volgend conflict koos: samenvoegen wordt geweigerd (`INVALID_RESOLUTION_REVIEW`).

WP2.3 blijft open. Formeel 22%. Schema 1, appversie 0.2.0 en Core v1.12.1 zijn ongewijzigd.

## M2.7k — kiezen na doorwerken, WP2.3 (26 december 2026)
Lost de meest voorkomende blokkade uit M2.7j op, volgens voorstel PT-D20 en na akkoord van Geert. Aparte branch bovenop PR #4.

Bewijs met verzonnen gegevens: vier nieuwe tests in `tests/history-continued-conflicts.test.js`; in vier bestaande tests is een verwachte weigering vervangen. Daarnaast ruim 85.000 willekeurige samenvoegingen. Elk conflict was te kiezen en `UNSUPPORTED_SELECTION_DESCENDANTS` kwam daarin niet meer voor. Waar PR #4 een kluis aanvaardde, is de uitkomst gelijk. Uitzondering is laat werk op de gekozen versie: dat was een `late-change` en telt nu mee. Die proef staat niet in de repo.

Lokaal gemeten (Node 22, geen platformbewijs): na circa 9.000 wijzigingen en 300 vervolgwijzigingen per apparaat duurt kiezen 1 tot 2 s, ook bij 600 wijzigingen van dezelfde titel.

Nog open in WP2.3, bestond al:
- Kiezen twee apparaten op een verschillende basis, dan wordt samenvoegen geweigerd (`UNSUPPORTED_RESOLUTION_CHAIN`). Nu er vaker gekozen kan worden, is dit in de proef de meest voorkomende weigering.
- Een volgend conflict kiezen bovenop een onbeoordeelde dubbele keuze (`INVALID_RESOLUTION_REVIEW`).
- Een onafhankelijke wijziging die later binnen het conflict valt, kan de keuze nog blokkeren.

WP2.3 blijft open. Formeel 22%. Schema 1, appversie 0.2.0 en Core v1.12.1 zijn ongewijzigd.

## Acceptatie WP2.1 en merge van PR #3, #4 en #5 (27 december 2026)
Geert accepteert WP2.1, PT-D18, PT-D19 en PT-D20; zie [DECISIONS](../../DECISIONS.md). Formele voortgang: **25%** (15/54 WP; fase 2: 2/6). WP2.2, 2.3, 2.5 en 2.6 blijven open.

Bewijs met verzonnen gegevens: Node lokaal 167/167, 175/175 en 179/179 op de drie beoordeelde commits, en groene CI na elke merge. Niet getest: iPhone, iPad, Safari en Windows.

Open vóór schema 2:
- PR #6 (PT-D21): NO-GO, omdat later werk van de gekozen kant kon verdwijnen.
- Snelheid bij circa 10.000 wijzigingen (Node): een gewone wijziging duurde 25 s bij 300 conflictkeuzes, en 80 tot 150 s in een zware proef met een lang offline apparaat.
- Een keuzescherm moet bij een structureel conflict tonen welke wijzigingen vervallen.

Schema 1, appversie 0.2.0 en Core v1.12.1 zijn ongewijzigd.

## M2.7l — keuzes op verschillende basis, WP2.3 (27 december 2026)
Lost de drie open punten uit M2.7k op, volgens voorstel PT-D21. Aparte branch bovenop PR #5.

Bewijs met verzonnen gegevens: acht nieuwe tests in `tests/history-different-bases.test.js`; in één bestaande test is een verwachte weigering vervangen. Daarnaast ruim 85.000 willekeurige samenvoegingen met twee tot vier apparaten, inclusief onafhankelijke wijzigingen: geen enkele samenvoeging geweigerd en elk conflict was af te handelen. Waar PR #5 een kluis aanvaardde, is de uitkomst gelijk. De proef vond onderweg een zeldzaam geval zonder mogelijke keuze; dat is hersteld en heeft een test. De proef staat niet in de repo.

Lokaal gemeten (Node 22, geen platformbewijs), 9.617 wijzigingen: samenvoegen 2 s, kiezen 3 s.

Bekende grenzen: structurele conflictgroepen blijven ruim, en een scherm voor deze keuzes bestaat nog niet. WP2.3 blijft open tot een andere sessie dit beoordeelt en Geert het accepteert. Formeel 22%. Schema 1, appversie 0.2.0 en Core v1.12.1 zijn ongewijzigd.

## M2.7m — herstel na NO-GO op PR #6 (27 december 2026)
Herstelt het blokkerende punt uit de [beoordeling van `ad8e5e7`](https://github.com/Gertjun/Project-Tracker/pull/6#issuecomment-8115705577). Na een beoordeling van twee keuzes kon later werk van de gekozen kant zonder vraag verdwijnen, ook een hele subtaak. `reviewedEntry` in `resolution.js` laat nu alleen nog weg wat de gekozen keuze niet zag.

Bewijs met verzonnen gegevens: twee nieuwe tests in `tests/history-different-bases.test.js`; beide falen op `ad8e5e7`. Node lokaal 189/189. In ruim 65.000 willekeurige samenvoegingen verdween geen werk meer dat de gekozen keuze had gezien, en werd geen samenvoeging geweigerd. Die proef staat niet in de repo.

De bouwer van dit herstel is de sessie die `ad8e5e7` beoordeelde. WP2.3 en PT-D21 blijven open tot een andere sessie dit beoordeelt en Geert het accepteert. Schema 1, appversie 0.2.0 en Core v1.12.1 zijn ongewijzigd.

## M2.7n — herstel na tweede NO-GO op PR #6 (27 december 2026)
Herstelt beide blokkerende punten uit de [beoordeling van `e7c04b2`](https://github.com/Gertjun/Project-Tracker/pull/6#issuecomment-8117428545).

- **Kluis zonder mogelijke keuze:** `selectionFromInspection` probeert een geweigerde keuze opnieuw en laat daarbij afhankelijke wijzigingen open. Wat al lukte, houdt dezelfde uitkomst.
- **Verdwenen notitie bij een derde keuze:** `reviewedEntry` laat werk niet meer weg als een andere laatste keuze het zag en liet meetellen.

Bewijs met verzonnen gegevens: zeven nieuwe tests in `tests/history-dependent-choices.test.js`; alle zeven falen op `e7c04b2`. Node lokaal 196/196. In ruim 8.000 willekeurige kluizen met twee tot vier apparaten werd geen samenvoeging geweigerd, had elk conflict een mogelijke keuze en verdween geen werk zonder keuze. Dezelfde proef vindt op `e7c04b2` beide fouten wel. Keuzes die `e7c04b2` toestond, gaven dezelfde uitkomst, behalve bij en na het beoordelen van rivaliserende keuzes; dat is punt 2. De proef staat niet in de repo.

Bekende grens, bestond al: wijzigt een apparaat een taak en archiveert het die daarna, dan is die kant niet als geheel te kiezen (`OVERLAPPING_SELECTION`). Alleen de wijziging of de andere kant kiezen lukt wel. Niet opgelost.

WP2.3 en PT-D21 blijven open tot een andere sessie dit beoordeelt en Geert het accepteert. Schema 1, appversie 0.2.0 en Core v1.12.1 zijn ongewijzigd.

## Acceptatie PT-D21 en merge van PR #6 (27 december 2026)
Geert accepteert PT-D21; zie [DECISIONS](../../DECISIONS.md). De [onafhankelijke beoordeling](https://github.com/Gertjun/Project-Tracker/pull/6#issuecomment-8121760207) gaf GO op `e6d1494`. Formele voortgang blijft **25%** (15/54 WP; fase 2: 2/6). WP2.2, 2.3, 2.5 en 2.6 blijven open.

Bewijs met verzonnen gegevens: Node lokaal 196/196 en groene CI op de beoordeelde commit. Niet getest: iPhone, iPad, Safari en Windows.

Open vóór schema 2:
- Snelheid (Node, circa 10.000 wijzigingen): werkten drie apparaten elk 3.000 wijzigingen los van elkaar door, dan duurt openen na de keuze 8 tot 10 s, elke keer opnieuw. Bestond al. Meten op een iPhone. De eerdere snelheidspunten uit de acceptatie van WP2.1 blijven ook open.
- Een keuzescherm moet tonen welke wijzigingen vervallen, bij een structureel conflict en bij een vraag over late wijzigingen. Bij late wijzigingen is een latere wijziging ook zonder de eerdere te kiezen.
- Wijzigt een apparaat een taak en archiveert het die daarna, dan is die kant niet als geheel te kiezen.

Schema 1, appversie 0.2.0 en Core v1.12.1 zijn ongewijzigd.

## M2.7o — acceptatie blijft zeker na een opgelost conflict, WP2.3 (27 december 2026)
Herstelt het punt dat bij de controle van WP2.3 op `3a871ff` bleek: na een opgelost conflict over een andere taak bleef de status van een bestaande acceptatie voorgoed `unknown`. Ook het open punt uit M2.7f is hiermee weg: na 256 latere wijzigingen, of circa 20 bij 10.000 wijzigingen, werd elke acceptatie `unknown`. Zie M2.7o in het [contract](CONTRACT.md).

Bewijs met verzonnen gegevens: vier nieuwe tests in `tests/history-acceptance-after-conflict.test.js`; alle vier falen op `3a871ff`. In 1.700 willekeurige kluizen zijn 8.527 acceptaties gecontroleerd. Waar `3a871ff` een zekere uitkomst gaf (7.787), is die gelijk. Voor de 3.517 acceptaties waarvan de inhoud nu gelijk is, gaf een volledige herberekening per latere wijziging dezelfde lijst wijzigingen. Node lokaal 200/200. De proef staat niet in de repo. Status opvragen bij circa 10.000 wijzigingen: 0,8 s (Node, geen platformbewijs).

WP2.3 blijft open tot een andere sessie dit beoordeelt en Geert het accepteert. Formeel 25%. Schema 1, appversie 0.2.0 en Core v1.12.1 zijn ongewijzigd.

## M2.7p — herstel na NO-GO op M2.7o, WP2.3 (27 december 2026)
Herstelt het blokkerende punt uit de [NO-GO op `4b92eb4`](https://github.com/Gertjun/Project-Tracker/pull/7#issuecomment-8123586881): een vervallen acceptatie werd weer `accepted` als een volgende keuze de inhoud terugbracht. De drie gevallen zijn eerst zelf nagespeeld. Een latere keuze wordt nu ook beoordeeld op de stand waar zij voor staat. Alleen keuzes die de scope kunnen raken worden bekeken. `observed-view.js` en de controle op registraties zijn niet gewijzigd. Zie M2.7o in het [contract](CONTRACT.md).

Bewijs met verzonnen gegevens: vier nieuwe tests. De drie voor de gevallen falen op `4b92eb4`; de vierde bewaakt dat een acceptatie blijft bij keuzes over late wijzigingen die de inhoud niet raken. Node lokaal 204/204. Willekeurige proef met late apparaten, dubbele keuzes en beoordelingen, getoetst met een volledige herberekening zonder `observed-view.js`: op `4b92eb4` in 900 kluizen 7 onterecht teruggekomen acceptaties, na het herstel in 2.000 kluizen geen. Alle 33.724 uitkomsten die op `3a871ff` zeker waren, zijn gelijk. De proef staat niet in de repo.

Gemeten per status bij circa 10.000 wijzigingen (Node, geen platformbewijs; zelfde proef op `4b92eb4` tussen haakjes): ander werk zonder keuze 0,5 s (0,6), 300 keuzes over ander werk 8 tot 9 s (10), 300 keuzes over de fase erboven 12 tot 15 s (9).

Bekende grenzen:
- Raken vrijwel alle 10.000 wijzigingen de taak of een bovenliggend item, dan duurt één status circa 20 tot 40 s. Een projecttitel telt niet meer mee: 0,4 s in plaats van 41 s.
- Een acceptatie kan in zeldzame gevallen vervallen terwijl de inhoud nooit zichtbaar afweek, als een keuze een oudere, al overschreven wijziging liet vervallen. Dat is de veilige kant.
- Annuleert een apparaat een fase zonder te weten dat de taak eronder hangt, dan kan de acceptatie terugkomen nadat dit is teruggedraaid of niet gekozen. Zonder conflict was dat op `3a871ff` al zo; daarom niet gewijzigd. Dit vraagt een besluit van Geert.

WP2.3 blijft open tot een andere sessie dit beoordeelt en Geert het accepteert. Formeel 25%. Schema 1, appversie 0.2.0 en Core v1.12.1 zijn ongewijzigd.

## M2.7q — herstel na NO-GO op M2.7p, WP2.3 (27 december 2026)
Herstelt het blokkerende punt uit de [NO-GO op `bd297aa`](https://github.com/Gertjun/Project-Tracker/pull/7#issuecomment-8130624353). Een keuze kan de geaccepteerde inhoud vervangen en samen met de acceptatie nog een vraag over ander werk openlaten. De keuze die deze vraag beantwoordt werd overgeslagen, waardoor een zichtbaar vervallen acceptatie later kon terugkomen. Die keuze telt nu mee. `observed-view.js` en de controle op registraties zijn niet gewijzigd. Zie M2.7o in het [contract](CONTRACT.md).

Besluiten van Geert (27 december 2026):
- Een botsende wijziging van de geaccepteerde inhoud beëindigt de acceptatie, ook als zij niet wordt gekozen.
- Annuleert een apparaat een fase zonder te weten dat de taak eronder hangt, en wordt dat teruggedraaid of niet gekozen, dan mag de acceptatie terugkomen.
- Slaat een achterblijvend apparaat de oude inhoud ongewijzigd opnieuw op, en wordt dat niet gekozen, dan [blijft de acceptatie staan](https://github.com/Gertjun/Project-Tracker/pull/7#issuecomment-8130726235).

Bewijs met verzonnen gegevens: drie nieuwe tests, waarvan twee falen op `bd297aa`; de derde legt het laatste besluit vast. Node lokaal 207/207. Een gerichte willekeurige proef vindt in 1.200 kluizen de fout in 41 kluizen op `4b92eb4` en in 6 op `bd297aa`. Na het herstel komt in 5.000 kluizen geen acceptatie terug, behalve in 4 kluizen die onder het tweede besluit vallen. Alle 44.360 uitkomsten die op `3a871ff` zeker waren, zijn gelijk. In de 1.200 kluizen die op beide commits zijn bekeken, vervallen niet meer acceptaties zonder zichtbare afwijking dan op `bd297aa`. De proef staat niet in de repo.

Snelheid per status bij circa 10.000 wijzigingen is vrijwel gelijk aan `bd297aa` (Node, geen platformbewijs): ander werk 0,4 s, met 300 keuzes 3,5 s; vrijwel alles op de fase erboven circa 30 s.

Aanvulling op de bekende grenzen van M2.7p: hing de taak vroeger onder een fase en is zij vóór de acceptatie verplaatst, dan kan een keuze over die oude fase de acceptatie toch beëindigen. Dat is de veilige kant.

De bouwer van dit herstel is de sessie die `bd297aa` beoordeelde. WP2.3 blijft open tot een andere sessie dit beoordeelt en Geert het accepteert. Formeel 25%. Schema 1, appversie 0.2.0 en Core v1.12.1 zijn ongewijzigd.

## M2.7r — herstel na NO-GO op M2.7q, WP2.3 (28 december 2026)
Herstelt het blokkerende punt uit de [NO-GO op `94fa23f`](https://github.com/Gertjun/Project-Tracker/pull/7#issuecomment-8132561459). Een wijziging van de titel of een criterium telde niet mee als de taak op het wijzigende apparaat nog niet actief was, of nog een kind had. Een zichtbaar vervallen acceptatie kon daardoor terugkomen als die wijziging niet werd gekozen. Bij het herstel bleek hetzelfde te gelden voor het annuleren van een taak onder een al geannuleerde fase, en voor een extra kind bij een taak die er al een had. Beide zijn meegenomen. `observed-view.js` en de controle op registraties zijn niet gewijzigd. Zie M2.7o in het [contract](CONTRACT.md).

Bewijs met verzonnen gegevens: zes nieuwe tests, die alle zes falen op `94fa23f`. Node lokaal 213/213. Een willekeurige proef, verbreed met archiveren, kinderen, nieuwe criteria en geannuleerde taken en projecten, zoekt standen die zichtbaar afwijken zonder vastgelegde oorzaak. In 3.573 kluizen bleef er een over; die valt onder het tweede besluit van Geert. De proef staat niet in de repo.

Afwijking van `3a871ff`: van 27.594 uitkomsten die daar zeker waren, zijn er 21 gewijzigd, in 3 kluizen, van `accepted` naar `notAccepted`. In alle drie wijzigde een apparaat de scope terwijl de taak nog niet te accepteren was, en zette het dat zelf weer terug. Dat volgt de bestaande regel dat terugdraaien niets herstelt. `3a871ff` miste dit.

Snelheid per status bij circa 10.000 wijzigingen is gelijk aan `94fa23f` (Node, geen platformbewijs): ander werk 0,4 s, met 312 keuzes 4,4 s; vrijwel alles op de fase erboven circa 24 s.

De bouwer van dit herstel is de sessie die `94fa23f` beoordeelde. WP2.3 blijft open tot een andere sessie dit beoordeelt en Geert het accepteert. Formeel 25%. Schema 1, appversie 0.2.0 en Core v1.12.1 zijn ongewijzigd.

## M2.7s — herstel na NO-GO op M2.7r, WP2.3 (28 december 2026)
Herstelt F1 en F2 uit de [NO-GO op `62101dd`](https://github.com/Gertjun/Project-Tracker/pull/7#issuecomment-8145182783). Bij een taak die nog niet te accepteren was, werd een criterium als geheel vergeleken. Een gelijke tekstwijziging beëindigde de acceptatie daardoor als de acceptatie ook de verplichting had gewijzigd (F1). Archiveren van een al geannuleerd item telde niet als extra belemmering (F2). Elk veld van een criterium wordt nu apart vergeleken, en annuleren en archiveren tellen apart.

Besluiten van Geert van 28 december 2026, uitgewerkt in M2.7o in het [contract](CONTRACT.md):
- Het besluit over een onwetend geannuleerde fase geldt ook voor een project.
- Een criteriumwijziging naast een acceptatie vraagt geen aparte keuze; een nieuwe acceptatie volstaat. Gewicht naast een andere scopewijziging wordt gecombineerd.
- Een acceptatie die op `3a871ff` bleef staan, mag vervallen na een tussentijdse wijziging aan een nog niet te accepteren taak, of na annulering van een vroegere fase. De beschrijving bij M2.7r dat dit alleen eigen terugdraaiingen betrof, was te beperkt.

Bewijs met verzonnen gegevens: vier nieuwe tests, waarvan er twee falen op `62101dd`; de andere twee leggen bestaand gedrag vast. Node lokaal 217/217. Twee willekeurige proeven, niet in de repo:
- **Zichtbare afwijking zonder vastgelegde oorzaak:** in 4.112 kluizen bleven er twee over; beide zijn een onwetend geannuleerde fase.
- **Per latere wijziging, veld voor veld uit de volledige projectie:** in 50.825 conflictvrije standen werd geen wijziging gemist. Op `94fa23f` wel.

Van 19.611 uitkomsten die op `3a871ff` zeker waren, zijn er 6 gewijzigd, in 2 kluizen, van `accepted` naar `notAccepted`. Het aantal hangt af van de proef. Snelheid gelijk aan `62101dd`.

WP2.3 blijft open tot een andere sessie dit beoordeelt en Geert het accepteert. Formeel 25%. Schema 1, appversie 0.2.0 en Core v1.12.1 zijn ongewijzigd.

## M2.7t — besluiten na NO-GO op M2.7s, WP2.3 (28 december 2026)
De [beoordeling van `ef2a7c7`](https://github.com/Gertjun/Project-Tracker/pull/7#issuecomment-8146850966) bevestigt het herstel van F1 en F2 en meldt geen gemiste wijziging. De blokkade B1 vroeg een besluit over gevallen die de besluiten nog niet noemden. Geert besloot op 28 december 2026:
- Wijzigt een achterblijvend apparaat een criterium of kind dat voor de acceptatie van de taak is weggehaald, dan mag de acceptatie vervallen. Was de taak op dat moment te accepteren, dan was dat op `3a871ff` al zo.
- Het besluit over een onwetend geannuleerde fase of project geldt voor elk bovenliggend item, dus ook voor een werkpakket.

Alleen contract, voortgang en tests zijn gewijzigd; de code in `js/` is gelijk aan `ef2a7c7`. Twee nieuwe tests leggen beide besluiten vast en slagen ook op de code van `ef2a7c7`. Node lokaal 219/219.

WP2.3 blijft open tot een andere sessie dit verschil beoordeelt en Geert het accepteert. Formeel 25%.

## Acceptatie WP2.3 en merge van PR #7 (28 december 2026)
Geert accepteert WP2.3; zie [DECISIONS](../../DECISIONS.md). De [onafhankelijke beoordeling](https://github.com/Gertjun/Project-Tracker/pull/7#issuecomment-8147553299) gaf GO op `fbb45c3`. Formele voortgang: **28%** (16/54 WP; fase 2: 3/6). WP2.2, 2.5 en 2.6 blijven open.

Bewijs met verzonnen gegevens: 219/219 Node en groene CI op de beoordeelde commit. Niet getest: iPhone, iPad, Safari en Windows.

De twee niet-blokkerende preciseringen uit de beoordeling zijn in M2.7o van het [contract](CONTRACT.md) verwerkt: de regel over een vroegere fase geldt voor elk vroeger bovenliggend item, en van een losgemaakt kind telt heropenen, niet een andere titel. Het gedrag is niet gewijzigd.

Open vóór schema 2, naast de punten uit de acceptatie van PT-D21:
- Snelheid van de acceptatiestatus: raken vrijwel alle 10.000 wijzigingen de taak of een bovenliggend item, dan duurt één status circa 20 tot 40 s (Node). Oplossen voordat een scherm veel statussen tegelijk toont, en meten op een iPhone.

Schema 1, appversie 0.2.0 en Core v1.12.1 zijn ongewijzigd.

## M2.8a — schrijfgrens, WP2.2 (28 december 2026)
Eerste van vier stappen uit PT-D22, na een inventarisatie van WP2.2 op `8d9e436`. Regels staan in M2.8a van het [contract](CONTRACT.md).

Bevindingen uit de inventarisatie, getoetst met de echte Core-context in Chromium en een proefkopie met schema 2:

| Bevinding | Stand na deze stap |
|---|---|
| F1: `ctx.update` laat historie wissen, herschrijven of teruggaan naar schema 1 | Controle bestaat; afscherming volgt in stap 2 |
| F2: de schrijffunctie past niet op de echte context, en het apparaat-ID ontbreekt daar | Open, stap 2 |
| F3: een geweigerde opdracht zet een geplande synchronisatie stil (Core) | Open, stap 2 en apart in Core |
| F4: synchroniseren zonder nieuws hertekent het scherm en wist getypte invoer | Opgelost voor opdrachten via de grens |
| F5: een opdracht kan bewaard zijn terwijl een fout volgt; herhalen gaf een botsing | Herhalen is veilig; melding "onzeker" volgt in stap 2 |
| F6: een geweigerde eerste opdracht maakt in de losse kluis een apparaat-ID aan | Vervalt in stap 2 met het eigen maker-ID |
| F7: een weggelaten effect valt niet op zonder het origineel | Aanvaarde grens (PT-D22) |

Bewijs met verzonnen gegevens: zes nieuwe tests in `tests/history-write-gate.test.js`. Vijf falen op de code van `8d9e436`. De zesde bewaakt bestaand gedrag: een opdracht telt na samenvoegen en kiezen helemaal mee of helemaal niet. In `tests/history-mutation-boundary.test.js` is één verwachte weigering vervangen, omdat een gelijke herhaling nu mag. Zes bewust ingebouwde fouten werden gevonden. In Chromium met IndexedDB bleef getypte invoer na een synchronisatie zonder nieuws staan. Die browserproef staat nog niet in de repo; dat is stap 3.

Een opdracht voorbereiden bij 10.000 eenvoudige wijzigingen kost circa 0,1 s meer (1,0 naar 1,1 s, Node). Snelheid is stap 4.

De modules worden door de actieve app niet geladen: schema 1, appversie 0.2.0, precache en Core v1.12.1 zijn ongewijzigd. WP2.2 blijft open. Formeel 28%.

## M2.8b — WP2.2 stap 2 (28 december 2026)

Kandidaat vanaf [PR #8](https://github.com/Gertjun/Project-Tracker/pull/8#issuecomment-8155090146), volgens PT-D22. F1/F2 en F6 zijn in de geïsoleerde adapter afgedekt door de beperkte opdrachtinterface, historiecontrole en afzonderlijke initialisatie van het maker-ID. F5 heeft nu een eigen melding en een expliciete herstelvolgorde. F3 blijft een afzonderlijk Core-punt. De voorcontrole vermijdt een update bij een bekende weigering, maar een weigering binnen de wachtrij kan nog geplande synchronisatie onderbreken. F4 en F7 blijven zoals bij stap 1.

Vier Node-proeven in `tests/history-workspace-context.test.js` met de echte Core-context en een gesimuleerde sessie. Daarnaast lokaal getest met synthetische gegevens in Chromium 143.0.7499.0, Core v1.12.1 en echte IndexedDB. Een afgebroken schrijftransactie gaf STORAGE_UNCERTAIN, ook bij direct herhalen terwijl opslag nog openstond. Na expliciete retryFlush door de testhost, sluiten en heropenen bleef het maker-ID gelijk. Dezelfde opdracht gaf repeated, één event en geen extra opslagrevisie. Dit is een lokale sessieproef zonder schermbediening. Geen fysiek apparaatbewijs.

Onafhankelijke beoordeling, stap 3 (IndexedDB in CI), stap 4 (snelheid) en formele acceptatie blijven open. Schema 1, versie 0.2.0, precache en Core-pin blijven gelijk. Fase 2 formeel 3/6, totaal 16/54 WP (28% gewogen).

### WP2.2 stap 2 — herstel na beoordeling op 057a1e8
B1 en B2 in PR #9. De synthetische sessie vertraagt initialisatie en geslaagde of mislukte opslag onder de echte Core-wachtrij. Dezelfde en andere opdrachten krijgen tijdens de bewerking wachtadvies. De test op het open conflict bewaakt de foutvolgorde en ongewijzigde historie. Onafhankelijke herbeoordeling, stap 3 (IndexedDB in CI) en stap 4 (snelheid) blijven open. Geen verandering van de formele voortgang.

## M2.8c — WP2.2 stap 3, opslagproeven in de CI (28 december 2026)
Stap 2 kreeg op `a63b0ac` een [GO](https://github.com/Gertjun/Project-Tracker/pull/9#issuecomment-8158441551) en staat met Core v1.12.2 (PR #10) op de ontwikkelbranch.

`tests/workspace-browser.mjs` draait voortaan in de CI, in Chromium met de echte schil, de echte Core-context en IndexedDB. Alleen de aangeboden testkopieën van `js/config.js` en `js/app.js` kiezen schema 2. De app zelf blijft op schema 1. GitHub is nagebootst en alle gegevens zijn verzonnen.

| Proef | Wat vaststaat |
|---|---|
| Opslaan en heropenen | Eén maker-ID, opdrachten versleuteld bewaard. Herhalen, ook in de wachtrij, schrijft niets extra. Vijf soorten weigering laten de opgeslagen bytes gelijk (F2, F6). |
| Tijdens en na een opslagfout | Wachtadvies tijdens opslaan. Na een afgebroken transactie, met en zonder herstel via de schil, blijft precies één registratie over. Dat geldt ook als de pagina sluit terwijl het antwoord nog uitstaat (F5). |
| Automatisch synchroniseren | Samenvoegen zonder nieuws bewaart het scherm en getypte invoer (F4). Een weigering vóór en een weigering in de wachtrij houden een geplande synchronisatie niet tegen (F3, Core #96). De proef telt of de adapter de wachtrij ingaat. |
| Twee apparaten met een conflict | Beide krijgen dezelfde gegevens. Een opdracht telt na de keuze helemaal mee of helemaal niet. |

Negen bewust ingebouwde fouten werden gevonden: verkeerde volgorde, geen wachtadvies, herhalen niet herkend, een herhaling in de wachtrij die toch schrijft, geen voorcontrole, maker-ID niet bewaard, onzekere opslag als gelukt gemeld, een half opgeslagen opdracht en de schil van Core v1.12.1.

**Grens (F1):** de historiecontrole `assertWorkspaceAppendOnly` is in Node getoetst. Dat de adapter haar aanroept, bewaakt nu geen enkele test: het voorbereiden van een opdracht controleert de historie zelf ook, dus zonder die aanroep verandert geen uitkomst.

Aangevuld na de [beoordeling van `d028488`](https://github.com/Gertjun/Project-Tracker/pull/13#issuecomment-8160350165): B1 (weigering vóór de wachtrij), B2 (antwoord nog niet binnen) en de twee opmerkingen.

Niet getest: iPhone, iPad, Safari, Windows, echte passkeys en echt GitHub. Onafhankelijke beoordeling, stap 4 (snelheid) en formele acceptatie van WP2.2 blijven open. Geen wijziging van app, schema, versie, precache of Core-pin. Formeel 28%.

## M2.8d — WP2.2 stap 4, snelheid van opdrachten (28 december 2026)
Stap 3 kreeg op `aabc434` een [GO](https://github.com/Gertjun/Project-Tracker/pull/13#issuecomment-8160727933) en staat op de ontwikkelbranch (`21d1430`).

Grens uit PT-D22: hoogstens 1 s per opdracht bij 10.000 eenvoudige wijzigingen in Chromium. Gemeten met verzonnen gegevens (10 projecten, 1.000 taken) door de hele app: Core, versleuteling, IndexedDB en het proefscherm.

| Opdracht, lokaal in Chromium | Voor (`21d1430`) | Na |
|---|---|---|
| Taak wijzigen | 10,8 tot 11,5 s | 0,7 tot 0,9 s |
| Taak toevoegen | 11,3 s | 0,7 tot 0,9 s |
| Meetpunt vastleggen | 14,1 s | circa 0,8 s |
| Taak wijzigen na een meetpunt | 20,5 s | circa 0,9 s |

De oorzaak: elke toegevoegde taak liet alle bestaande items opnieuw controleren, en de hele historie werd per opdracht vele malen nagespeeld. Een kluis volledig controleren duurt nu circa 0,06 s in plaats van 1,1 s. Bij 5.000 toegevoegde taken was dat 22 s en nu ook circa 0,06 s (Node). De toegestane verkortingen staan in M2.8d van het [contract](CONTRACT.md).

**Zelfde uitkomst als de oude code:** ruim 74.000 willekeurige opdrachten gaven dezelfde stand of dezelfde foutcode als `21d1430`. Ook circa 3.500 opdrachten via de schrijfgrens, met beschadigde historie en samenvoegen, gaven hetzelfde resultaat. Dat was een losse vergelijking, buiten de repo. In de repo vergelijkt `tests/history-command-speed.test.js` de korte route met de volledige controle. Zes bewust ingebouwde fouten werden gevonden.

`tests/workspace-browser.mjs` bewaakt de grens van 1 s in de CI, op de middelste van vijf metingen.

**Grenzen:**
- Het grootste deel van de resterende tijd zit in Core: kopiëren, versleutelen en opslaan. De app kan dat niet verkorten.
- Archiveren, heropenen en afhankelijkheden vragen nog de volledige controle. Is 5% van de 10.000 wijzigingen daarvan, dan duurt een opdracht lokaal 0,9 tot 1,2 s.
- Kluizen met veel conflicten en de iPhone zijn niet gemeten. Dat gebeurt volgens PT-D22 vóór schema 2 (R19).

Niet getest: iPhone, iPad, Safari, Windows, echte passkeys en echt GitHub. Onafhankelijke beoordeling en formele acceptatie van WP2.2 blijven open. De actieve app laadt deze modules niet: schema 1, versie 0.2.1, precache en Core-pin blijven gelijk. Formeel 28%.

## Acceptatie WP2.2 (28 december 2026)
Geert accepteert WP2.2 op `ba0a9c6`; zie [DECISIONS](../../DECISIONS.md). Alle vier stappen hebben een onafhankelijke GO, stap 1 achteraf. Formele voortgang: **31%** (17/54 WP; fase 2: 4/6). Open in fase 2: WP2.5 en WP2.6.

Kleine punten uit de beoordelingen, niet blokkerend, voor een volgende codewijziging:
- Een test voor de foutcode bij een meetpunt tijdens een open conflict ([PR #8, O1](https://github.com/Gertjun/Project-Tracker/pull/8#issuecomment-8164719954)).
- `reason: undefined` ook bij een nieuwe opdracht weigeren als `prepareWorkspaceMutation` rechtstreeks wordt aangeroepen (PR #8, O3). De adapter weigert dit al.
- `createReplay().apply([null])` geeft een `TypeError` en `same([,1],[5,1])` geeft `true` ([PR #14, B3 en B4](https://github.com/Gertjun/Project-Tracker/pull/14#issuecomment-8161532086)). Beide zijn nu niet bereikbaar.

## M2.9a — inventarisatie WP2.5 en stap 1 (29 december 2026)
Inventarisatie op `13a5c4a` met Core v1.12.2. Losse proeven in Chromium met de echte schil, Core, IndexedDB, de proefversie met schema 2, nagebootst GitHub en verzonnen gegevens. De proefscripts staan niet in de repo; vaste tests volgen in stap 2 tot en met 4. In alle proeven bleven de projectgegevens behouden.

| Bevinding | Vervolg |
|---|---|
| H1: een gekopieerd apparaat dat los doorwerkt, kan niet meer synchroniseren; ook zijn back-up wordt geweigerd | Stap 3: uitweg beschrijven en vaste test |
| H2: elke synchronisatiefout geeft dezelfde melding, ook bij een verlopen token of een beschadigd bestand | Core |
| H3: na een synchronisatiefout schermt de app zich af, ook bij elke keer openen zolang de fout bestaat | Core |
| H4: twee apparaten die om de beurt synchroniseren, uploaden zonder nieuws telkens de hele kluis (8 uploads in 4 rondes) | Core |
| H5: het voorbeeld zegt niet dat een back-up alleen aanvult, en gebruikt vaktaal | Stap 2 |
| H6: Core v1.12.2 kan bij een wachtwoordwijziging nieuwe gegevens met oude overschrijven | Stap 1 |

Zonder fout: back-up samenvoegen met dezelfde en een andere sleutel, met conflict, annuleren, een virtuele passkey na synchroniseren en herstel, en elf storingen met een nieuwe poging. Eén meting per handeling bij 10.000 wijzigingen: 2,4 tot 6,1 s.

**Stap 1:** de app gebruikt officiële Core v1.12.3 (`db352379669b480d168285e5e0c8712fa5aa0877`). Archief, checksums, pin en precache zijn gecontroleerd. Besluiten: PT-D23 in [DECISIONS](../../DECISIONS.md). Drie Core-bestanden wijzigen; schema 1 en de opslagroute blijven gelijk.

Nog niet als vaste test: back-up met historie in de browser, back-up op een leeg apparaat, afgebroken herstel, passkey, QR met historie, storingen, gekopieerd apparaat en synchronisatietijd. Niet getest: iPhone, iPad, Safari, Windows, echte passkeys en echt GitHub.

**Vervolg stap 1:** [onafhankelijke GO](https://github.com/Gertjun/Project-Tracker/pull/17#issuecomment-8171914987) op `9fcdee2`. Na akkoord van Geert gemerged als `760d372a047b8b1f8615f0ba7d204200dc44c45c`, met dezelfde tree. Voor stap 3 staat open: treden de bekende Core-punten #39 (mislukte wachtwoordwijziging gaat later toch in) en #40 (opslaan tijdens wissen zet de kluis terug) op in de IndexedDB-route?

## M2.9b — WP2.5 stap 2, herstel (29 december 2026, kandidaat)
**Tekst (H5):** het voorbeeld begint met wat samenvoegen doet: het vult alleen aan, latere wijzigingen blijven staan en oude waarden komen niet terug. Bevat de back-up niets nieuws, dan staat dat er. Vaktaal zoals "events" en "entiteiten" is weg. In schema 1 gaat het alleen om de tekst; het samenvoegen zelf is niet gewijzigd. De inleiding boven het voorbeeld en de foutmeldingen zijn van Core.

**Vaste browserproeven:** `tests/recovery-browser.mjs` draait in de CI met de echte schil, Core en IndexedDB, de proefversie met schema 2, nagebootst GitHub en verzonnen gegevens. De opzet is gedeeld met `tests/workspace-browser.mjs` via `tests/fixtures/workspace-harness.mjs`; de proeven in dat bestand zijn inhoudelijk gelijk gebleven.

| Proef | Wat vaststaat |
|---|---|
| Oude back-up | Nieuwere titel blijft staan. Bekijken, annuleren, een fout wachtwoord en een beschadigd bestand wijzigen geen byte. Het maker-ID blijft gelijk en het andere apparaat krijgt alles |
| Conflict in back-up | Staat in het voorbeeld en is daarna te kiezen |
| Afgebroken herstel | Sluiten bij het voorbeeld, een mislukte opslag en sluiten zonder antwoord geven de oude of de volledige nieuwe stand. Opnieuw proberen lukt |
| Leeg apparaat en QR | Volledige historie, elk apparaat een eigen maker-ID, vier apparaten eindigen gelijk. De koppeling gebruikt de link uit de QR-code; scannen met een camera is niet getest |
| Sleutels | Wachtwoordwijziging en virtuele passkey blijven werken na synchroniseren, een back-up van vóór de wijziging en een back-up uit een andere kluis |

Niet getest: iPhone, iPad, Safari, Windows, echte passkeys en echt GitHub. Schema 2 blijft uit. WP2.5 blijft open; formeel 31%.

## M2.9c — WP2.5 stap 3, synchronisatie (29 december 2026, kandidaat)

Na de [onafhankelijke beoordeling van stap 2](https://github.com/Gertjun/Project-Tracker/pull/18#issuecomment-8181726427) is #18 gemerged. Basis voor deze proeven is `64c91ba70cd8a103f8ca24975f31f5f73230a9ab`, tree `7ca06903b42e808b90d487c6c80053dbfc2a536b`. [Reservering #19](https://github.com/Gertjun/Project-Tracker/issues/19). Alleen tests, CI en documentatie.

**Herhalen.** Gebruik vanuit de hoofdmap Node 22 en de Playwright-versie uit tests/browser-deps zoals in de workflow. Stel PLAYWRIGHT_MODULE in op het absolute pad naar playwright-core/index.mjs en voer `node tests/sync-browser.mjs` uit. Voor Chromium buiten het standaard Chrome-kanaal kan PLAYWRIGHT_CHROMIUM_EXECUTABLE naar de browser wijzen. Elke proef begint met een leeg browserprofiel. De lokale schil en IndexedDB van Core v1.12.3 draaien met de schema-2-proefapp uit de bestaande testvoorziening. Alle projecten, apparaten en antwoorden van GitHub zijn verzonnen. De browser onderschept de externe verzoeken.

**H1.** Een kopie van het profiel inclusief IndexedDB heeft aantoonbaar dezelfde maker. Beide maken los van elkaar een ander project. Tweemaal synchroniseren vanaf de kopie mislukt zonder de gedeelde stand of lokale historie te vervangen. Het origineel weigert de back-up al vóór bevestiging en blijft bytegelijk. De proef vergelijkt beide geschiedenissen, noteert de extra projecttitel, wist alleen de kopie via de bevestigde lokale reset en haalt de gedeelde kluis opnieuw op. Na handmatige herinvoer als nieuwe opdracht en heropening zijn beide geschiedenissen gelijk, met precies drie registraties. Zie de [instructie voor de testkopie](../../README.md#als-een-gekopieerd-testapparaat-niet-meer-synchroniseert).

**Storingen uit M2.9a.** De elf oorspronkelijke scripts en een volledige lijst ontbreken. Daarom is een één-op-één herhaling van alle elf **NOT RUN**. Opnieuw uitgevoerd op basis van M2.9a en [#16](https://github.com/Gertjun/Project-Tracker/issues/16) en aangevuld met afzonderlijke uploadproeven:

- Twee verschillende makers werken los van elkaar, één offline. Na opnieuw verbinden blijven beide toevoegingen behouden. Daarna volgen opeenvolgende lokale wijzigingen.
- Ophalen met HTTP 401, 403, 503, verbindingsverlies, beschadigde inhoud of een kluis met een andere sleutel. Bij verzenden zowel HTTP 503 vóór opslag als een verloren antwoord ná opslag. Elke fout moet werkelijk zijn opgewekt. Na elke fout blijft de lokale historie beschikbaar en brengt een nieuwe poging beide apparaten op dezelfde inhoud.
- Vier rondes zonder nieuwe inhoud geven acht uploads, zonder dubbele registraties. De algemene fouttekst en afscherming zijn opnieuw waargenomen. Deze bevindingen voor Core #43–45 blijven open vóór schema 2. Het aantal uploads is een waarneming, geen gewenste norm.
- De vaste proeven in workspace-browser blijven de ondeelbare opdrachten bij conflicten, expliciete keuze, herhaling, meetpunten en opslagonderbreking controleren. De herstelproeven uit stap 2 blijven draaien. De Node-tests bewaken onder meer onbekende velden, verwijderingen, bevestigingen en revisiegrenzen.

**Afgebroken opslag bij synchroniseren.** Beide apparaten hebben eigen werk. Na upload door het tweede breekt de proef de eerstvolgende IndexedDB-schrijfactie van het eerste af tijdens synchronisatie. De oude lokale bytes blijven gelijk. Na offline herladen is de eigen wijziging aanwezig. Na opnieuw verbinden en synchroniseren staan alle drie projecten op beide apparaten.

### Core #39 — mislukte wachtwoordwijziging

- Verwacht dat alleen het oude testwachtwoord blijft werken en dat gewone opslag de mislukte wijziging niet alsnog doorvoert.
- In een nieuwe lokale kluis met één project breekt `passwordFailure` de IndexedDB-transactie voor het nieuwe wachtwoord af. De schil biedt opslagherstel aan, de opgeslagen bytes blijven gelijk en een gewone opdracht in die sessie krijgt `STORAGE_UNCERTAIN`. Een geslaagde gewone opslag in die geblokkeerde sessie is dus niet mogelijk.
- Na herladen zonder de mislukte opslag opnieuw aan te bieden opent het oude wachtwoord dezelfde historie. Een tweede project opslaan lukt. Na opnieuw laden wordt het nieuwe wachtwoord geweigerd en opent het oude beide projecten met de volledige historie. **PASS** voor deze IndexedDB-route. Expliciet de wachtwoordopslag opnieuw proberen is een andere handeling.

### Core #40 — opslaan tijdens wissen

- Verwacht dat een opdracht tijdens het wissen de lokale kluis niet terugzet.
- In een afzonderlijke kluis met één project start `duringReset` een tweede domeinopdracht via de bestaande opdrachtingang, direct na het schrijven van de resetmarkering en vóór de definitieve verwijdering. De proef laat het echte wissen doorlopen.
- De opdracht krijgt `STORAGE_UNCERTAIN`. Na bevestiging en herladen is er geen ontgrendelformulier. IndexedDB bevat uitsluitend de markering `reset-tombstone` zonder gegevenskopie. Een nieuwe kluis maken is mogelijk. **PASS** voor dit overlapmoment. Herstel van de gewiste inhoud vereist een afzonderlijke bron.

Beide proeven zijn herhaalbaar met bovenstaand commando en controleren hun foutmoment en eindtoestand. Deze uitkomst zegt niets over de andere opslagroute van Core. Geen generieke reparatie. Echte apparaten (iPhone, iPad en Windows), Safari, echte passkeys en echt GitHub blijven open. Geen snelheidsmeting van synchronisatie uit stap 4. WP2.5 blijft open, 31% (17/54), schema 1 actief.

## M2.9d — WP2.5 stap 4, diagnostiek (29 december 2026)

Na #20 op `50afbdce1f3530ca688c65ec1e1d58fe80321647`, [merge-CI](https://github.com/Gertjun/Project-Tracker/actions/runs/52527999353/job/162513886953) geslaagd. [Reservering #21](https://github.com/Gertjun/Project-Tracker/issues/21). Zie [meetmethode en beoordelingsmatrix](SYNC-SPEED.md). Geert koos voor eerst uitsluitend diagnostisch meten. De oorspronkelijke PT-D23-grens blijft staan. Resultaten per head horen in het CI-log en de PR. Geen formele acceptatie, 31% (17/54), schema 1 en Core v1.12.3 ongewijzigd.

### WP2.5 stap 4 — PT-D23, meetregel van 1 januari 2027

[Geert heeft de meetregel goedgekeurd](https://github.com/Gertjun/Project-Tracker/pull/22#issuecomment-8277051600). Toets iedere afzonderlijke synchronisatieactie op GitHub CI aan maximaal 10.000 ms in elk van drie nieuwe profielparen. Behoud alle metingen en controleer de volledige inhoud en offline heropening. Meet de doorlooptijd van de hele uitwisseling rechtstreeks en rapporteer apart. Er is geen acceptatie op eerdere diagnostische resultaten. WP2.5 en de onafhankelijke eindbeoordeling blijven open. Schema 1 en 17/54 blijven ongewijzigd.

## Acceptatie WP2.5 en start WP2.6 (1 januari 2027)
Geert accepteerde WP2.5; zie [DECISIONS](../../DECISIONS.md). Stap 2, 3 en 4, hierboven nog kandidaat genoemd, zijn gemerged als `64c91ba`, `50afbdc` en `7dafd9e`. De [CI na de laatste merge](https://github.com/Gertjun/Project-Tracker/actions/runs/53177504736/job/164673396594) slaagde met 236/236 Node-tests en alle 14 synchronisatieacties onder 10 s. Formele voortgang: **34%** (18/54 WP; fase 2: 5/6).

Geert gaf dezelfde dag [akkoord](https://github.com/Gertjun/Project-Tracker/pull/1#issuecomment-8288861864) op voorbereiding en ontwikkeling van WP2.6, zonder schema 2. Er is nog niets van gemerged of onafhankelijk beoordeeld:

| Concept-PR | Inhoud | Nog open |
|---|---|---|
| [#24](https://github.com/Gertjun/Project-Tracker/pull/24) | Bewijsinventaris en volgorde | Beoordeling |
| [#25](https://github.com/Gertjun/Project-Tracker/pull/25) | Browserproef: archief, privacy en ongeldige invoer, ook na heropenen | Beoordeling; draait nog niet in de CI |
| [#26](https://github.com/Gertjun/Project-Tracker/pull/26) | Oude client weigert de nieuwe kluis; offline heropenen behoudt de historie | Beoordeling; draait nog niet in de CI |

De groene CI van #25 en #26 bewijst alleen dat de bestaande proeven nog slagen. De nieuwe proeven zijn volgens de schrijver lokaal geslaagd. Daarnaast ontbreken voor WP2.6 nog: de wisseling van de service worker bij een upgrade, een onderbroken migratie en het herstel daarna.
