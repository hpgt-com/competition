# Arkitektur

Utkast fra prototypen og spiken (november 2026). Oppdateres i samme pull request som endringene.

## Oversikt

| Område | Valg | Begrunnelse |
|---|---|---|
| Adresse | konkurranse.hpgt.com, med stem.hpgt.com som videresending til `/stem` | Én opprinnelse: én CSP, ett sett informasjonskapsler, ett sted å overvåke. stem.hpgt.com er kort å skrive på mobil |
| Plattform | Cloudflare Worker `competition` med statiske filer. Workeren kjører bare for `/api/*` og sidene som lages fra innstillingene (`/`, `/regler`, `/personvern`, `/meld-fra`) | Samme plattform og sone som hpgt.com, flysteder.hpgt.com og data.hpgt.com. Statiske filer teller ikke mot døgnkvoten |
| Miljøer | Testmiljøet konkurranse-test.hpgt.com (`competition-staging`) og driftsmiljøet | Testmiljøet publiseres fra `main`, driftsmiljøet for hånd. Se [operations.md](operations.md) |
| Sanntid | Durable Object `VoteRoom`, ett per avstemning i salen | Enkelttrådet, så hver stemme telles nøyaktig. Tålte 1800 samtidige mobiler i spiken |
| Data | D1-databasen `competition` i EU (`jurisdiction: eu`) | Bidrag, jurygrupper, poeng, internettstemmer, medlemslisten, innstillinger og logg. Time Travel gir gjenoppretting |
| Filer | R2-bøtten `competition-media` (privat, i EU) | Originalfilene. Opplasting i deler gjennom Workeren med R2-bindingen, uten R2-nøkkel ([0004](decisions/0004-upload-through-worker.md)) |
| Innlogging | Cloudflare Access med engangskode for administratorene, og appen avgjør hvem som er administrator. Innloggingslenke på e-post for deltakere, stemmegivere på nett og juryen | Ingen passord å forvalte ([0002](decisions/0002-access-and-email-links.md), [0005](decisions/0005-jury-login.md), [0008](decisions/0008-admins-in-app.md)) |
| Roboter | Turnstile med forhåndsklarering, brannmurregler, grenser per økt | Robottrafikk stoppes før Workeren der det går |
| Publisering | Pull request til hpgt-web med siden og bildene | Følger strukturen i hpgt-web. Ingenting publiseres før pull requesten er flettet i hpgt-web |
| Personvern | Egen erklæring på konkurranse.hpgt.com/personvern | Erklæringen på hpgt.com sier at siden ikke har informasjonskapsler eller innlogging. Det gjelder ikke appen |
| Design | Det samme som `reference/prototype.html` (beslutning 0007): CSS-en derfra uendret i `site.css`, samme elementer og klasser per visning, og en test som sammenligner skjermbildene med pixelmatch. Skriftene ligger i appen (`@fontsource`). Forhåndsvisningen av resultatsiden bruker designet til hpgt.com (`public/assets/preview.css`) | Det klubben har sett og godkjent i prototypen. Ingen skrifter fra Google, så CSP-en er uendret |
| Ny design | `public/assets/design.css` over site.css (beslutning 0009): lilla sider for publikum og deltakerne (`body.pub`), og forsiden fra Workeren med fase, kategorier, premier og sponsorer. Fasit for utseendet er `reference/design-2027/` | Det klubben valgte i den klikkbare prototypen i desember 2026 |

## Dataflyt

### Trafikk

```mermaid
flowchart LR
  P[Deltaker] -->|innloggingslenke, skjema| W
  P -->|filer i deler| W
  M[Mobil i salen] -->|stem.hpgt.com| RR[Videresending i sonen] --> W
  M -->|stemme, WebSocket| W
  J[Jury] --> W
  N[Internettstemming, i perioden etter fristen] -->|e-postlenke, Turnstile| W
  S[Administratorer: admin, storskjerm, kontroll] --> A[Cloudflare Access] --> W
  W[Worker competition] --> VR[Durable Object VoteRoom]
  W --> D1[(D1 competition)]
  W --> R2
  W -->|siteverify| T[Turnstile]
  W -->|e-post| E[Cloudflare Email Service]
  WAF[Brannmur og DDoS i sonen] -.foran.-> W
```

### Endringer og publisering

```mermaid
flowchart LR
  Dev[Pull request] --> CI[GitHub Actions: bygg, tester, axe, CodeQL]
  CI -->|merge til main| Staging[Testmiljøet: D1-migreringer, publiser Workeren]
  Staging -->|Run workflow, bare main| Deploy[Driftsmiljøet: D1-migreringer, publiser Workeren]
  Admin[Admin: Publiser på hpgt.com] -->|GitHub-app, bare hpgt-web| PR[Pull request i hpgt-web]
  PR -->|flettes i hpgt-web| Site[hpgt.com/klubben/konkurranser/ÅR/]
  Ops[operations: infra/hpgt.com] -->|OpenTofu| Zone[DNS, videresending, brannmurregler]
```

## Komponenter

| Komponent | Ansvar | Adresser | Tilganger |
|---|---|---|---|
| Worker `competition` | Sider, API, innlogging, opplasting til R2 | konkurranse.hpgt.com (eget domene, workers.dev av) | D1, R2, VoteRoom, Turnstile-hemmeligheten, e-post |
| `VoteRoom` | Stemmer, tellinger, nedtelling, live oppdateringer | `/stem`, `/ws/*` via Workeren | Egen SQLite-lagring |
| D1 `competition` | Alt som skal overleve kvelden | Ingen | Bare Workeren |
| R2 `competition-media` (`competition-media-staging` i testmiljøet) | Originalfiler, i EU | Ingen. Administratorene laster ned gjennom `/admin` | Workeren |
| Access | Admin, storskjerm og kontroll | `/admin`, `/skjerm`, `/kontroll`, `/fjernkontroll` | Administratorene, minst to |
| GitHub-app «HPGT Competition» | Pull request med resultatene | api.github.com | Contents og pull requests, bare hpgt-web |

## Moduler

| Modul | Ansvar |
|---|---|
| `src/scoring.js` | Poengberegningen: plasspoeng, deling ved likt, jury normalisert per gruppe og vektet per kategori, vektene, avrunding og rekkefølgen for avsløringen. Ren logikk uten avhengigheter |
| `src/settings.js` | Innstillingene for året med standardverdier, sammenslåing med det som er lagret i D1 (`settings`, nøkkelen `season`), kontroll og datoer på norsk |
| `src/pages/` | Sidene som lages på serveren, med felles ramme og escaping |
| `src/pages/arr.js` | Menyen for arrangøren (Admin og Kåring), overskriften med fasen, oversikten på `/admin` og «Brukere og tilgang» |
| `src/show.js` | Kåringen som tilstandsmaskin: presentasjon, avsløring gruppe for gruppe (med én kolonne per jurygruppe på tavla, `juryColumns`), internett og salen fra lavest til høyest (alle utenfor topp N samlet først), podiet. Sammenlignes med prototypen steg for steg |
| `src/worker/room.js` | `VoteRoom`: stemming i salen, tilstanden for kåringen med angre og pause, og oppdateringer til storskjerm, kontroll og mobiler over WebSocket |
| `src/qr.js` | QR-koden til stemmesiden som SVG, laget på serveren |
| `src/publish.js` | Konkurransesiden for hpgt-web: bytter bare avsnittene og feltene appen eier ([0003](decisions/0003-publish-via-pull-request.md)) |
| `src/worker/github.js`, `src/worker/publication.js` | Pull request til hpgt-web som GitHub-appen «HPGT Competition», og innholdet som publiseres |
| `src/worker/lifecycle.js` | Sikkerhetskopi, gjenoppretting, sletting av personopplysninger (også hver natt) og nullstilling til neste år |
| `src/worker/` | Ruting, endepunkter, grenser og lesing av innstillingene. `auth.js`: innlogging med lenke på e-post og økter. `access.js`: kontroll av Access-JWT for admin. `admins.js`: eierne og administratorene. `contacts.js`: kontaktene for jury og sponsorer. `entries.js`: bidrag og opplasting. `jury.js`: juryens poeng, levering og lås. `webvote.js`: internettstemmingen |
| `src/file-rules.js` | Kravene til filene (type, størrelse, lengde, format), brukt både i nettleseren og i Workeren |
| `src/time.js` | Tidspunktene i innstillingene er norsk tid. Regner om til UTC med sommertid |

## Sikkerhet

Etter [web-security.md](https://github.com/hpgt-com/guidelines/blob/main/web-security.md):

- CSP med `default-src 'none'`, Trusted Types, ingen innebygd kode og ingen `innerHTML`. Titler og navn fra brukere
  settes med `textContent`.
- Stemmer krever riktig kode for kategorien, Turnstile første gang hver mobil stemmer, og `Origin` fra egen side.
  Grenser per økt er strenge. Grenser per IP er romslige, fordi salen deler IP bak wifi (testet i spiken).
- Økten er en `HttpOnly`, `Secure`, `SameSite=Lax`-informasjonskapsel med begrenset sti.
- Kroppen leses med tak, ukjente metoder gir 405, store meldinger på WebSocket lukker forbindelsen (testet i spiken).
- Brannmuren i sonen: utfordring på innsending av stemmer og WebSocket uten klarering, blokkering av ukjente stier og
  metoder, og én regel for antall forespørsler per IP.

## Kapasitet

Spiken (`reference/spike/`) tålte lokalt 400 mobiler bak samme IP med median 6 ms, 1800 tilkoblede mobiler,
530 stemmer i sekundet og 20 000 søppelforespørsler uten at salen merket det. Kontoen er på gratisplanen: 100 000
forespørsler til Workers per døgn, delt med data.hpgt.com og skjemaene. Kontoen blir på gratisplanen til grensen
faktisk nås. Da oppgraderes den til Workers Paid i dashbordet, uten endringer i oppsettet.

## Beslutninger

| Nr. | Beslutning | Status |
|---|---|---|
| [0001](decisions/0001-workers-durable-objects.md) | Worker, Durable Objects, D1 og R2 på konkurranse.hpgt.com | Foreslått |
| [0002](decisions/0002-access-and-email-links.md) | Access for administratorene og innloggingslenke på e-post for deltakere | Foreslått |
| [0003](decisions/0003-publish-via-pull-request.md) | Publisering med pull request til hpgt-web | Foreslått |
| [0004](decisions/0004-upload-through-worker.md) | Opplasting i deler gjennom Workeren | Vedtatt |
| [0005](decisions/0005-jury-login.md) | Juryen logger inn med lenke på e-post | Vedtatt |
| [0008](decisions/0008-admins-in-app.md) | Administratorene styres i appen, Access bekrefter e-postadressen | Vedtatt |
