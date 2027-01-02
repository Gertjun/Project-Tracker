# Fase 0 – ontwerpcontrole en acceptatievoorstel
Controle 4 december 2026 op de vorige ontwerphead 0a58061994724874bb6bb7ca88475e023ad9dd89, main 724f33c1b86cb7b7172a4739c395bb639ec769a4, draft PR #1. Core latest officieel v1.8.0 immutable. Geen andere open issues buiten PR. Geen runtimewijziging.
| Bevinding | Ernst | Afhandeling |
|---|---|---|
| F0-01 Formele acceptatie nog niet rekenkundig gescheiden van uitvoering | hoog | drie meetdefinities, toepasselijke scope, revisiegebonden acceptatie, heropening en numeriek voorbeeld vastgelegd |
| F0-02 Atomaire opslag alleen garandeert geen atomaire causale replay | hoog | enkel immutable command-event met ondeelbare effecten als voorstel; alternatieve transactie-envelop vereist apart contract |
| F0-03 Weggevallen baselinescope kan misleidende nul introduceren | middel | onbekend bij niet meetbare scope, nul uitsluitend aantoonbaar niet uitgevoerd; mapping expliciet |
| F0-04 Kloktijd geen bewijs van globale kennisdatum | hoog | waargenomen frontier/checkpoints; onbekende intervallen en retrospectieve view expliciet |
| F0-05 Herstelpreview niet aangetoond door Core-contract | middel | fase 2 verifieert publieke API; centrale beoordeling indien gat, geen appfork |
| F0-06 Doc-only CI blijkt automatisch te lopen | laag | bestaand resultaat en skipped stappen eerlijk geregistreerd; geen workflow-instellingen gewijzigd |
Bevindingen zijn ontwerpverduidelijkingen binnen PT-D03/06/07, geen geaccepteerde runtime. Exacte implementatiecontracten volgen in betreffende fases; privacy-, CPM-, single-user-, EVM- en GitHub-grenzen blijven voorstellen. Geen onafhankelijke menselijke reviewer; dit is eigen ontwerpcontrole, geen onafhankelijk testbewijs van de toekomstige app.
## Voorbereide acceptatie
WP0.1–0.8 ontwerp geleverd; fasegewicht 10%, formeel 0% tot opdrachtgever expliciet accepteert. 54 werkpakketten, tien fasegewichten totaal 100%, zeven SVG's. CI op vorige ontwerphead groen voor template; fysieke UI-review en runtimecontracten later. Nieuwe kandidaat uitsluitend docs, controleer exacte head/CI bij acceptatie. Geen productiegegevens, appcode, settings, merge, tags of publicatie.
Fase 1 mag pas starten na expliciete acceptatie van fase 0 en besluiten PT-D01–PT-D12 (inclusief deze verduidelijkingen). Werkvolgorde: identiteit vóór echte kluisbediening; officiële Core-distributie v1.8.0 + checksums; shell en synthetische foundation; gebundelde CI exact kandidaat. Geen domeinmutaties vóór fase 2; geen live SyncData. Geen akkoord veronderstellen uit algemene voortzetting.
