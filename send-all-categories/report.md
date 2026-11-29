# Visuell sammenligning med prototypen

Grense: 1 %. Kåringen i appen kjørt fram til «Fotojury (eksempel): vis poengene (6/8)» (prototypen: «Fotojury (eksempel): vis poengene (6/8)»).

| Visning | Bredde | Tema | Avvik | Prototype (b×h) | App (b×h) |
|---|---|---|---|---|---|
| stem | 400 | light | 0.00 % | 400×1398 | 400×1398 |
| stem | 400 | dark | 0.00 % | 400×1398 | 400×1398 |
| stem | 1280 | light | 0.00 % | 1280×1398 | 1280×1398 |
| stem | 1280 | dark | 0.00 % | 1280×1398 | 1280×1398 |
| nett | 400 | light | 0.00 % | 400×900 | 400×900 |
| nett | 400 | dark | 0.00 % | 400×900 | 400×900 |
| nett | 1280 | light | 0.00 % | 1280×900 | 1280×900 |
| nett | 1280 | dark | 0.00 % | 1280×900 | 1280×900 |
| skjerm | 400 | light | 0.00 % | 400×941 | 400×941 |
| skjerm | 400 | dark | 0.00 % | 400×941 | 400×941 |
| skjerm | 1280 | light | 0.07 % | 1280×900 | 1280×900 |
| skjerm | 1280 | dark | 0.07 % | 1280×900 | 1280×900 |
| jury | 400 | light | 0.76 % | 400×4819 | 400×4819 |
| jury | 400 | dark | 0.64 % | 400×4819 | 400×4819 |
| jury | 1280 | light | 0.46 % | 1280×3673 | 1280×3673 |
| jury | 1280 | dark | 0.37 % | 1280×3673 | 1280×3673 |
| kontroll | 400 | light | 0.00 % | 400×4261 | 400×4261 |
| kontroll | 400 | dark | 0.00 % | 400×4261 | 400×4261 |
| kontroll | 1280 | light | 0.00 % | 1280×2418 | 1280×2418 |
| kontroll | 1280 | dark | 0.00 % | 1280×2418 | 1280×2418 |
| fjern | 400 | light | 0.10 % | 400×900 | 400×900 |
| fjern | 400 | dark | 0.11 % | 400×900 | 400×900 |
| fjern | 1280 | light | 0.03 % | 1280×900 | 1280×900 |
| fjern | 1280 | dark | 0.03 % | 1280×900 | 1280×900 |
| deltaker | 400 | light | 0.00 % | 400×900 | 400×900 |
| deltaker | 400 | dark | 0.00 % | 400×900 | 400×900 |
| deltaker | 1280 | light | 0.00 % | 1280×900 | 1280×900 |
| deltaker | 1280 | dark | 0.00 % | 1280×900 | 1280×900 |
| deltaker-innlogget | 400 | light | 0.03 % | 400×1550 | 400×1550 |
| deltaker-innlogget | 400 | dark | 0.00 % | 400×1550 | 400×1550 |
| deltaker-innlogget | 1280 | light | 0.00 % | 1280×1438 | 1280×1438 |
| deltaker-innlogget | 1280 | dark | 0.00 % | 1280×1438 | 1280×1438 |
| regler | 400 | light | 0.03 % | 400×4247 | 400×4272 |
| regler | 400 | dark | 0.61 % | 400×4247 | 400×4272 |
| regler | 1280 | light | 0.01 % | 1280×2918 | 1280×2918 |
| regler | 1280 | dark | 0.01 % | 1280×2918 | 1280×2918 |
| personvern | 400 | light | 0.00 % | 400×2311 | 400×2311 |
| personvern | 400 | dark | 0.00 % | 400×2311 | 400×2311 |
| personvern | 1280 | light | 0.00 % | 1280×1617 | 1280×1617 |
| personvern | 1280 | dark | 0.00 % | 1280×1617 | 1280×1617 |

Tekst fra appen i prototypen (oppbyggingen sammenlignes, teksten er bestemt for appen):

- kontroll `#cReady`: Storskjermen melder hvor mange filer den har lastet ned (prototypen teller filer i nettleseren)
- kontroll `#cMsg`: Status fra appen
- kontroll `.panel:first-child .n`: Merknaden om simuleringen i prototypen er byttet med det som gjelder i appen
- kontroll `.grid2 + .grid2 .panel:first-child .n`: Hvordan filene lastes ned i appen
- kontroll `.panel:has(#cPrizes) .n`: Premiene står under Admin → Innstillinger i appen
- jury `.brand`: Juryen åpner siden med innlogging, ikke en jurylenke med passord (beslutning 0005)
- jury `#jInfo`: Poengene er låst fordi gruppen har levert, som juryen ser i appen
- fjern `#rStat`: Koden for salen lages tilfeldig, og antall tilkoblede er ekte (prototypen simulerer 51)
- fjern `.n`: Merknaden om prototypen er byttet med hvordan det virker
- deltaker `#dLogin .stat`: Fristen står i teksten, og prototypens merknad om simulert innlogging er tatt bort
- deltaker `#dLogin .acts`: Innlogging med lenke på e-post, ikke passord (beslutning 0002 og 0006)
- deltaker-innlogget `#dHello`: Appen lagrer ikke om deltakeren logget inn med Google eller lenke på e-post, så det står ikke i statusen
- regler `.brand`: Offentlig side: klubben, ikke «Genereres fra innstillingene i Admin»
- regler `#rgBody`: Tekster endret etter vedtak: «arrangøren» i stedet for «styret», og lenke til personvernerklæringen
- personvern `.brand`: Offentlig side: klubben, ikke «Genereres fra innstillingene i Admin»
- personvern `.lead`: Erklæringen er vedtatt, ikke et utkast

Bare i prototypen (skjult i prototypen):

- skjerm `.ovnote`: Merknaden om plassholderbildet: prototypen har ikke bildene, appen viser filen som er sendt inn
- kontroll `#cSimW, #cSim`: Simulering finnes bare i prototypen
- kontroll `#cReset`: «Start avsløringen på nytt» ville åpnet stemmene og poengene igjen etter at de er låst (AGENTS.md)
- jury `#jGroups`: Prototypen lar deg bytte jurygruppe. I appen åpner juryen sin egen gruppe etter innloggingen.

Bare i appen (skjult i appen):

- deltaker-innlogget `noscript`: Melding uten JavaScript (opplastingen i deler trenger det)
- jury `#jBody>form.acts`: Logg ut: juryen logger inn med Google eller lenke på e-post, ikke med jurylenke og passord

Innhold fra appen i prototypen (flere avsnitt i appen, samme elementer og klasser):

- kontroll `#cStat`: Antall tilkoblede er ekte (prototypen simulerer 51 og skriver «0 ekte, 51 simulert»), og koden for salen lages tilfeldig
- jury `#jBanner`: Merknaden om prototypen er byttet med gruppen som er åpnet (med navnet i fet skrift, som når prototypen åpnes med jurylenken)
- personvern `#pvBody`: Erklæringen er utvidet etter vedtak: informasjonskapsler, Google, Resend, «Meld fra», ingen IP-adresser
