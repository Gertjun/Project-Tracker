# WP2.6 – Privacy en upgrade: bewijsinventaris en vervolgpoort

Status 1 januari 2027: voorbereid, niet technisch of formeel geaccepteerd. [Autorisatie](https://github.com/Gertjun/Project-Tracker/pull/1#issuecomment-8288861864) · [afbakening](https://github.com/Gertjun/Project-Tracker/pull/1#issuecomment-8288950862).

## Exacte basis
`feature/phase-0-design` 7dafd9e6d6ae94c99af81547dbc09962cdfcf4b9, tree f22eaefadab5f5a78dc7f6e16fa1e7af4723df2b. [WP2.5 acceptatie](https://github.com/Gertjun/Project-Tracker/pull/23#issuecomment-8287436659) en [merge-CI](https://github.com/Gertjun/Project-Tracker/actions/runs/53177504736/job/164673396594) geslaagd. Formeel 34% (18/54), fase 2 5/6. Core v1.12.3, commit db352379669b480d168285e5e0c8712fa5aa0877, manifest-SHA256 baea724041a25f70210c8a6b49e7cb75d1218349b455f47ef7f043c8a21877d5. App/cache 0.2.3; actieve schema-1-validator in js/config.js. Schema 2 blijft geïsoleerd.

## Bronnen en lokale herhaling
Criteria ongewijzigd: [ontwikkelplan](../phase-0/DEVELOPMENT-PLAN.md), [historie](../phase-0/HISTORY.md), [privacy en retentie](../phase-0/PORTABILITY.md), [contract](CONTRACT.md), [acceptatiegereedheid](ACCEPTANCE-READINESS.md), [opslagmatrix](STORAGE-CAPACITY.md) en PT-D22/PT-D23 in [besluiten](../../DECISIONS.md).
Linux, Node 24.24.0, synthetische fixtures; gebruikte bron- en testbestanden op Git-blobniveau gecontroleerd tegen de recursieve kandidaat-tree. Geen echte data, geen netwerk naar GitHub vanuit tests; geen volledige checkoutregressie.
```sh
node --test tests/foundation.test.js tests/recovery.test.js tests/history-encrypted.test.js
node --test tests/history-candidate.test.js tests/history-state.test.js tests/deletions.test.js tests/service-worker-scope.test.js tests/history-write-gate.test.js
```
Eerste selectie 21/21, tweede 37/37; totaal 58/58, 0 fail/skip. Dit is lokale uitvoerende bewijsverzameling, geen onafhankelijke audit.

| Bestaand criterium | Bewijs in deze selectie | Open voor WP2.6 |
|---|---|---|
| Logisch archief behoudt historie | history-state/encrypted/candidate: archiefstatus en vroegere checkpointwaarneming behouden, 2 clients, geen tombstone | Gecombineerd browser-/IndexedDB-upgradepad met geheel archief en heropening |
| Ledger gates | foundation/candidate/deletions/write-gate: foreign tombstones geweigerd, Core-ledger en actorgrens; geen ongeautoriseerde historiemutatie | Volledige synthetische upgrade met echte browseropslag, oude client en terugval zonder dataverlies |
| Oudere client weigert | history-candidate/encrypted: oude validator weigert schema 2; sync weigert zonder gewijzigde opslag/revisie of PUT | Upgrade-/workerwisseling, koude offline heropening en oude browserclient; no-op uitkomsten apart registreren |
| Corrupt fail closed | history-encrypted/candidate/state/write-gate: corrupte historie, checkpoint, collision, ongeldige envelop en atomaire afwijzing | Foutinjectie browseropslag/migratie, interruptie voor/na commit en recovery |
| Privacy en retentie (R09) | history-encrypted/recovery: synthetische private tekst niet in mock-remote-envelop of opslagstrings, gescheiden prefix, active wrapping behouden; summaries zonder recordinhoud | Inspectie van echte browserstores, caches en logs met synthetische markers; retentiebeperking expliciet blijven uitleggen: logisch archief is geen definitieve verwijdering, oude offline/Git-kopieën niet gegarandeerd te wissen |

## Uitvoeringsvolgorde
1. Bouw een geïsoleerde browser-/IndexedDB-testfixture op de vastgelegde officiële Core; schema 2 uitsluitend in testcontext. Hergebruik geaccepteerde testgrenzen en bestaande voorbeelden; geen live-retentiebeleid, nieuwe productieschema's of runtimewijziging.
2. Combineer vier WP2.6-criteria in success/negative cases: geldige lokale upgrade, oudere client, ongeldige/onderbroken opslag, herstel met dezelfde geschiedenis en sleutel; inspecteer vóór/na durable bytes/revisie, ledger, historie en synthetische plaintextmarkers.
3. Voer bestaande verplichte CI gebundeld uit op exacte testkandidaat, zonder tijdslimieten of afwijzingscriteria te verruimen. Onafhankelijke review en apart opdrachtgeverakkoord.
4. Houd R08 capaciteit, R09 vertrouwelijkheid, R19 geheugen/snelheid en fysieke proeven (iPhone/iPad/Windows, passkeys, echte GitHub-synthetische bestemming na toestemming) expliciet open waar bewijs ontbreekt. PT-D23 en [#16](https://github.com/Gertjun/Project-Tracker/issues/16), Core-roadmap 43–45, blijven blokkades vóór schema-2-ingebruikname; geen lokale Core-fork. Chromium in de huidige lokale omgeving kan niet starten (ontbrekende executable); GEEN nieuw browserbewijs.

Documentatie-only kandidaat: geen versiebump, geen test-/runtimewijziging, geen nieuwe norm, geen schema-activering, geen fase-3-start, geen merge of publicatie. Volgende uitvoerder reserveert afzonderlijk de concrete testbestanden en contractgrenzen vóór repositorywijzigingen.
