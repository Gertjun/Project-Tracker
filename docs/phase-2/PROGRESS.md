# Fase 2 – voortgang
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
