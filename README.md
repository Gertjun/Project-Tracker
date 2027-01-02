# Project Tracker
> **Stand 2 januari 2027:** 34% formeel (18/54 WP, fase 2: 5/6). Geert accepteerde WP2.5 (herstel en synchronisatie) op 1 januari 2027, zie [DECISIONS](DECISIONS.md). Alle vier stappen zijn gemerged (#17, #18, #20 en #23). Alleen WP2.6 (privacy en upgrade) is open in fase 2. Daarvoor staan drie concept-PR's klaar voor onafhankelijke beoordeling: [#24](https://github.com/Gertjun/Project-Tracker/pull/24) bewijsinventaris, [#25](https://github.com/Gertjun/Project-Tracker/pull/25) browserproef en [#26](https://github.com/Gertjun/Project-Tracker/pull/26) proef met een oudere client. De CI voert de proeven uit #25 en #26 nog niet uit.
>
> De app is 0.2.3 met officiële Core v1.12.3 en schema 1, zonder projectregistratie, en niet geschikt voor eigen gegevens. Vóór schema 2 blijven nodig: [#16](https://github.com/Gertjun/Project-Tracker/issues/16) in Core en proeven op iPhone, iPad, Windows, met echte passkeys en echt GitHub. Geert stemde op 29 december 2026 in met een eigen beoordeling voor ingebruikname, los van Films; dat Core-besluit (D49) staat nog als concept in [PWA-Core #117](https://github.com/Gertjun/PWA-Core/pull/117).

## Als een gekopieerd testapparaat niet meer synchroniseert

Na het kopiëren kunnen twee apparaten hetzelfde maker-ID hebben. Als beide daarna apart verder werken, kunnen twee verschillende wijzigingen hetzelfde volgnummer krijgen. De app weigert dan de geschiedenissen blijvend te combineren, ook via een back-up. De algemene foutmelding alleen bewijst deze oorzaak niet. Controleer eerst of het origineel veilig is en de gedeelde kluis de juiste gegevens bevat. Stop bij twijfel.

1. Bekijk de gegevens op de **kopie** en vergelijk ze met het origineel.
2. Noteer vóór het wissen al het werk dat alleen op de kopie staat. Controleer of je daarmee alles opnieuw kunt invoeren. Alleen de back-up is hiervoor onvoldoende.
3. Kies uitsluitend op de lokale testkopie **Instellingen → Dit apparaat wissen**. Controleer nogmaals het apparaat en bevestig het wissen. Laat het origineel en de gedeelde kluis ongemoeid.
4. Koppel het gewiste apparaat opnieuw aan de gedeelde kluis. Controleer of het werk van het origineel aanwezig is.
5. Voer het ontbrekende werk uit je aantekeningen opnieuw in en controleer na synchronisatie beide apparaten.

In fase 2 gebeurt de vergelijking in de proefopstelling. Er is nog geen projectscherm. Opnieuw koppelen maakt een nieuwe lokale identiteit aan. Bestaande wijzigingen houden hun maker en volgnummer.

## Eerdere standen

> **Stand 1 januari 2027:** distributiekandidaat 0.2.3 met officiële Core v1.12.3. Van WP2.5 zijn stappen 1–3 gemerged (#17, #18 en #20). [Stap 4](docs/phase-2/SYNC-SPEED.md) toetst op GitHub CI maximaal 10 seconden per actie in elk van drie nieuwe profielparen. De totale uitwisseling wordt apart gemeten. Formele acceptatie staat open. Geert gaf akkoord op zes besluiten over herstel en synchronisatie (PT-D23). Formeel blijft het 31% (17/54 WP); WP2.5 en WP2.6 zijn open. Schema 1 blijft actief en de app is niet geschikt voor eigen gegevens. De alinea's hieronder zijn eerdere standen.

> **Distributiekandidaat 0.2.1** met officiële Core v1.12.2 voor automatische synchronisatie (#96). De opslagkeuze van PT-D17 en schema 1 blijven gelijk. Ingebruikname wacht op afzonderlijke acceptatie van Films en akkoord van Geert. De eigen instellingenschermen van Core en opslaan tijdens vensterwissel kunnen geplande synchronisatie nog annuleren.
> **Stand 28 december 2026:** 31% formeel (17/54 WP). WP2.1 (schema en controle), WP2.2 (opdrachten), WP2.3 (samenvoegen en conflicten) en WP2.4 (projectie en meetpunten) zijn geaccepteerd. Open in fase 2: WP2.5 (herstel en synchronisatie) en WP2.6 (privacy en upgrade). PR #2 tot en met #10, #13 en #14 zijn samengevoegd. De app is v0.2.1 met schema 1, zonder projectregistratie, en niet geschikt voor eigen gegevens. Alles hieronder is een eerdere stand.

> **Stand 26 december 2026:** kandidaat v0.2.0 op [Core v1.12.1](https://github.com/Gertjun/PWA-Core/releases/tag/v1.12.1) met de kluis in IndexedDB (PT-D17). Getest met verzonnen gegevens; nog niet door een andere sessie beoordeeld. De app heeft nog geen projectregistratie en is niet geschikt voor eigen gegevens. iPhone, iPad, Safari, Windows, echte passkeys en echt GitHub zijn niet getest. De tekst hieronder over v0.1.2 en Core v1.11.0 is de eerdere stand.

Nederlandstalige offline-first PWA voor persoonlijke, technische en professionele projecten. Gebaseerd op [PWA-Template](https://github.com/Gertjun/PWA-Template) en [PWA-Core](https://github.com/Gertjun/PWA-Core).
## Stand 9 december 2026
PT-D16 geaccepteerd; [sjablooncontract](docs/phase-2/TEMPLATE-CONTRACT.md) geïmplementeerd als geïsoleerde schema-2 kandidaat. M2.7d exact `1a96ad817da8dbca88f2183a9c9f5a72ac4c4342` / tree `8f558d85651e9bb67d5bb63ec19ff1e6c41b2881`, [CI 48321945116](https://github.com/Gertjun/Project-Tracker/actions/runs/48321945116), job 148366564748 success: 140/140 Node, 0 fail/skip, distributie/pin/precache, foundation en volledige R09-vergelijkingscyclus groen. Subtests 129/130 acyclische besluitvervanging en concurrente union behouden alle events. Mediane hele procespiek RSS KiB referentie/kandidaat 585564/553336 (1 actor), 601768/606620 (2), 173172/163680 (branched). Geen native bewijs, geen R08/R09-sluiting. M2.7e aanvullende WP2.1-exitregressies; exacte CI vereist.

**Actueel: 22% formeel en volledig technisch afgerond (14/54 WP).** WP2.4 geaccepteerd op `fd02b2d9e4b8fc1b5401353692d66ed5d68ededa`; [CI 48061913939](https://github.com/Gertjun/Project-Tracker/actions/runs/48061913939), job 147461901008, 132/132 Node, 0 fail/skip, officiële distributie/pin/precache, Chromium-foundation en 45 meetprocessen groen. [acceptatievoorstel PR #1](https://github.com/Gertjun/Project-Tracker/pull/1#issuecomment-7517448629). Fase 2 open, overige vijf WP's in uitvoering; Core D33 nog niet officieel. Geen schema-activering of fase 3.

### Historische stand 5 december 2026
Fase 0 formeel geaccepteerd op fed524b32a1abc102ddf8d9b11246f44ddc3cb10; fase 1 formeel geaccepteerd op 5f326a7df7e446832d5fac38d65c2e40b26b32fd (0.1.0 / Core 1.8.0, 17/17 Node en Chromium); fase 2 in uitvoering (M2.1 CI 29/29; M2.2a CI 35/35; M2.2b CI 39/39; M2.3c CI 47/47; M2.4b CI 54/54; M2.5a CI 60/60; M2.5b CI 62/62; M2.5c CI 67/67; M2.5d CI 69/69; M2.5e CI groen; M2.5f CI 74/74; M2.5g CI 78/78; M2.6a CI 82/82; M2.6b CI 86/86 incl. bevestigde afwijking; M2.6c CI 90/90 incl. twee karakteriseringen; M2.6d CI 92/92; M2.6e CI 94/94; M2.6f CI 97/97; M2.6g PT-D14-regressie en distributie groen, één cachefixture faalde; M2.6h CI 100/100; M2.6i CI 102/102; M2.6j CI 105/105; M2.6k CI 108/108; M2.6l CI 112/112; M2.6m CI 112/112 incl. capaciteit-/diagnosekarakterisering; PT-D15 geaccepteerd, D33 Core PR #83; M2.6n CI 114/114; M2.6o CI 115/115; M2.6p CI 117/117; M2.6q CI 118/118, stressprestatierisico R09; M2.6r CI 119/119, M2.6s CI 120/120; M2.6t CI 47430843858 121/121; M2.6u CI 47497740055 122/122, atomaire late multi-record tekstcommando's). PT-D13 geaccepteerd, centrale [Core PR #79](https://github.com/Gertjun/PWA-Core/pull/79) gemerged; officiële v1.9.0 immutable gepubliceerd; pin 1.9.0, versie 0.1.1, onafhankelijke distributiecontrole geslaagd. PT-D14 geaccepteerd; centrale [D32 PR #82](https://github.com/Gertjun/PWA-Core/pull/82) op officiële v1.10.0, D32 technisch geaccepteerd, officiële immutable v1.11.0 gepubliceerd en tag/release-CI gecontroleerd; pin 1.11.0, versie 0.1.2, onafhankelijke distributie-/app-CI groen; actieve schema 1. Geen productiegebruik of publicatie.
- [Ontwerpdossier](docs/phase-0/README.md)
- [Roadmap](ROADMAP.md)
- [Besluiten](DECISIONS.md)
- [Voortgang fase 0](docs/phase-0/PROGRESS.md)
- [Geërfde ontwikkelstandaard](docs/ONTWIKKELSTANDAARD.md) en [CLAUDE.md](CLAUDE.md)

- [Fase 1](docs/phase-1.md)

- [Fase 2](docs/phase-2/PROGRESS.md) · [Acceptatiegereedheid per werkpakket](docs/phase-2/ACCEPTANCE-READINESS.md)
