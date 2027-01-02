# WP2.6 – Privacy en upgrade: bewijsoverzicht

Status 2 januari 2027: bewijs compleet voor beoordeling. Niet onafhankelijk beoordeeld en niet formeel geaccepteerd. [Autorisatie](https://github.com/Gertjun/Project-Tracker/pull/1#issuecomment-8288861864) · [afbakening](https://github.com/Gertjun/Project-Tracker/pull/1#issuecomment-8288950862).

Dit overzicht neemt [#24](https://github.com/Gertjun/Project-Tracker/pull/24) over en verwerkt de [NO-GO op `fb738d3`](https://github.com/Gertjun/Project-Tracker/pull/24#issuecomment-8301700543). Die eerste versie noemde alleen Node-proeven en miste de browserproeven die al in de basis stonden.

## Basis
`feature/phase-0-design` op `7dafd9e6d6ae94c99af81547dbc09962cdfcf4b9`, tree `f22eaefadab5f5a78dc7f6e16fa1e7af4723df2b`. [WP2.5 geaccepteerd](https://github.com/Gertjun/Project-Tracker/pull/23#issuecomment-8287436659), formeel 34% (18/54 WP, fase 2: 5/6). Core v1.12.3, commit `db352379669b480d168285e5e0c8712fa5aa0877`, manifest-SHA256 `baea724041a25f70210c8a6b49e7cb75d1218349b455f47ef7f043c8a21877d5`. App en cache 0.2.3.

De uitgeleverde app werkt met schema 1. Alle proeven met schema 2 gebruiken een testkopie van `js/app.js` en `js/config.js`, met verzonnen gegevens en een nagebootst GitHub.

## Bewijs per criterium
De criteria komen ongewijzigd uit het [ontwikkelplan](../phase-0/DEVELOPMENT-PLAN.md). Zie ook [historie](../phase-0/HISTORY.md), [privacy en retentie](../phase-0/PORTABILITY.md), het [contract](CONTRACT.md) en PT-D22 en PT-D23 in de [besluiten](../../DECISIONS.md).

| Criterium | Node | Browser met IndexedDB |
|---|---|---|
| Logisch archief behoudt historie | `history-state`, `history-encrypted`, `history-candidate`: archiefstatus en eerdere meetpunten blijven, ook met twee clients | `privacy-upgrade`: archiveren, vergrendelen, herladen en heropenen met dezelfde historie en hetzelfde meetpunt |
| Ledger gates | `foundation`, `history-candidate`, `deletions`, `history-write-gate`: vreemde verwijderingen en vreemde makers geweigerd | `privacy-upgrade`: verboden verwijdering geweigerd, opgeslagen bytes gelijk |
| Oudere client weigert | `history-candidate`, `history-encrypted`: de validator en synchronisatie van schema 1 weigeren schema 2 zonder te schrijven | `privacy-client`: weigert bij het juiste wachtwoord, ook met GitHub en automatische synchronisatie aan, en slaat op een leeg apparaat niets op. `upgrade-worker`: hetzelfde na terugkeer naar de oude versie via de service worker |
| Corrupt fail closed | `history-encrypted`, `history-candidate`, `history-state`, `history-write-gate`: beschadigde historie, meetpunten en enveloppen geweigerd | `privacy-upgrade`: beschadigde inhoud via de app, en een beschadigd record in IndexedDB zelf. `upgrade-interrupted`: foute of onderbroken omzetting |
| Privacy (R09, fase 0) | `history-encrypted`, `recovery`: geen leesbare tekst in de opslag of op het nagebootste GitHub | `privacy-upgrade`: projectnaam niet leesbaar in IndexedDB, lokale opslag, sessieopslag, cache of browserconsole |

## Browserproeven
Alle browserproeven staan in `.github/workflows/test.yml` en draaien bij elke PR met codewijzigingen.

**Stonden al in de basis.** Deze gebruiken dezelfde proefopstelling, `tests/fixtures/workspace-harness.mjs`:

| Proef | Dekt |
|---|---|
| `tests/workspace-browser.mjs` | Opdrachten met schema 2: bewaren, heropenen, weigeren, en precies één registratie na een mislukte of onbeantwoorde opslag |
| `tests/recovery-browser.mjs` | Back-up en herstel: afgebroken voor en na het opslaan, wachtwoord, passkey en koppelen |
| `tests/sync-browser.mjs` | Synchronisatie: storingen, opslagfout en gekopieerd apparaat |

`tests/history-encrypted.test.js` ("foundation upgrade and interrupted domain persistence") dekt de overstap van schema 1 naar 2 deels in Node.

**Nieuw voor WP2.6:**

| Proef | Herkomst | Dekt |
|---|---|---|
| `tests/privacy-upgrade-browser.mjs` | [#25](https://github.com/Gertjun/Project-Tracker/pull/25), [GO op `b774a12`](https://github.com/Gertjun/Project-Tracker/pull/25#issuecomment-8301700833) | Archief, privacy en ongeldige invoer. Daarna aangevuld met de browserconsole en een beschadigd record in IndexedDB |
| `tests/privacy-client-browser.mjs` | [#26](https://github.com/Gertjun/Project-Tracker/pull/26), [GO op `75c7001`](https://github.com/Gertjun/Project-Tracker/pull/26#issuecomment-8301701136) | Oude versie weigert, offline heropenen. Daarna aangevuld met de twee GitHub-situaties uit de beoordeling |
| `tests/upgrade-worker-browser.mjs` | nieuw | Wisseling van de service worker |
| `tests/upgrade-interrupted-browser.mjs` | nieuw | Onderbroken omzetting en herstel |

De twee GO's gelden voor de genoemde commits, niet voor de aanvullingen.

### Wisseling van de service worker
De proef begint met de ongewijzigde app 0.2.3 en biedt daarna een verzonnen volgende versie aan, met schema 2 en de domeinbestanden in de `PRECACHE`.

- De nieuwe versie wacht tot de gebruiker op Bijwerken drukt. Tot dan werkt de oude door, ook na offline herladen.
- De wisseling zelf wijzigt geen byte van de kluis. De omzetting gebeurt bij het eerste ontgrendelen en lukt offline.
- Daarna werken opdrachten, een meetpunt en een koude start offline. Sleutel, apparaat-ID en instellingen blijven gelijk, en de cache van een andere app blijft staan.
- Terug naar de oude versie: die weigert de kluis zonder iets te wijzigen. Opnieuw bijwerken geeft dezelfde historie terug.
- Een onvolledige nieuwe versie wordt niet geïnstalleerd; de oude blijft werken.
- Bijwerken in een ander tabblad sluit de open oude versie af. Die kan daarna niet meer schrijven.

### Onderbroken omzetting
| Onderbreking | Uitkomst |
|---|---|
| Schrijffout of volle opslag | Oude kluis blijft bytegelijk; herladen en ontgrendelen zet alsnog om |
| Schrijffout, daarna "Opslag opnieuw proberen" | Omgezet; de gebruiker vergrendelt en ontgrendelt opnieuw |
| App sluit tijdens het schrijven | Niets half opgeslagen; ook de oude versie opent de kluis nog |
| Opgeslagen, maar de app sluit voor de bevestiging | Schema 2 staat vast; heropenen schrijft niet nog eens |
| Foute omzetting: fout, ongeldige gegevens of verkeerd schema | Geen schrijfactie; een herstelde versie opent dezelfde kluis |

Na elk herstel: geen verzonnen historie, dezelfde sleutel, hetzelfde apparaat-ID en dezelfde instellingen. Tot dat moment is er niets naar het nagebootste GitHub gestuurd. Daarna komt nieuw werk ook op een tweede apparaat aan.

## Zelf uitvoeren
```sh
node --experimental-default-type=module --test tests/*.test.js
export PLAYWRIGHT_MODULE=…/playwright-core/index.mjs   # en zo nodig PLAYWRIGHT_CHROMIUM_EXECUTABLE
for proef in privacy-upgrade privacy-client upgrade-worker upgrade-interrupted; do node tests/$proef-browser.mjs; done
```

## Wat dit niet bewijst
- **Alleen Chromium op Linux.** iPhone, iPad, Safari, Windows, echte passkeys en echt GitHub vragen eigen proeven, na toestemming van Geert.
- **De volgende versie is nagebootst.** Bij echte ingebruikname van schema 2 moeten de domeinbestanden in de `PRECACHE` van `sw.js`. Dat klopt nu niet en hoort ook niet zolang schema 1 actief is.
- **Overzetten van lokale opslag naar IndexedDB** (versie 0.1.2) is getoetst in `tests/indexeddb-browser.mjs`, maar niet met een onderbreking halverwege. Dat blijft open onder R08-C in de [opslagmatrix](STORAGE-CAPACITY.md).
- **Archiveren is geen definitieve verwijdering.** Oude offline kopieën, back-ups en de Git-geschiedenis zijn niet gegarandeerd te wissen.
- Open blijven R08 (capaciteit), R09 (vertrouwelijkheid in Git en back-up), R19 (geheugen en snelheid, eerder ook R09 van fase 2 genoemd) en [#16](https://github.com/Gertjun/Project-Tracker/issues/16). Deze blokkeren de ingebruikname van schema 2.

Opgemerkt in Core, niet blokkerend: na "Opslag opnieuw proberen" bij een mislukte omzetting meldt de schil "Je kunt bewust verdergaan of vergrendelen", terwijl alleen Vergrendelen beschikbaar is.

## Volgende stap
Onafhankelijke beoordeling op de exacte commit, daarna het mergebesluit en de formele acceptatie door Geert. Acceptatie van WP2.6 zet schema 2 niet aan en start fase 3 niet.
