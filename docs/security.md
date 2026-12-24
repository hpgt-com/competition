# Sikkerhet

Sikkerhetsmodellen for konkurranse.hpgt.com. Reglene står i
[web-security.md](https://github.com/hpgt-com/guidelines/blob/main/web-security.md) og
[github-security.md](https://github.com/hpgt-com/guidelines/blob/main/github-security.md). Her står hvordan appen
følger dem, og hvor det kontrolleres. Rapportering av sårbarheter: [SECURITY.md](../SECURITY.md).

## Hoder

| Hva | Hvor | Kontrolleres av |
|---|---|---|
| CSP med `default-src 'none'`, Trusted Types (`trusted-types 'none'` til appen trenger en navngitt policy), `frame-ancestors 'none'` og rapporter til `/api/csp-report` | `src/headers.js` | `test/headers.test.js`, `test/e2e/headers.test.mjs` |
| HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP og CORP | `src/headers.js` | `test/e2e/headers.test.mjs` |
| Turnstile bare på sidene som trenger det (`/delta`, `/meld-fra`): `challenges.cloudflare.com` i `script-src` og `frame-src` | `TURNSTILE_DIRECTIVES` i `src/headers.js` | `test/e2e/submission.test.mjs` |
| De samme hodene på statiske filer og på Workerens svar | `scripts/build.mjs` skriver `dist/_headers`, Workeren bruker `securityHeaders()` | `test/e2e/headers.test.mjs` sjekker begge |
| Ingen innebygd skript, stilark eller hendelsesattributter, og ingen HTML fra strenger | `scripts/lib/checks.mjs` | Bygget stopper, `test/checks.test.js` |
| Ingen CSP-brudd og ingen forespørsler til andre verter på sidene | Sidene i `public/` | `test/e2e/pages.test.mjs` |

CodeQL skanner alt unntatt `reference/` (`.github/workflows/code-scanning.yml`). Prototypen der bruker `innerHTML` og
innebygd skript, publiseres ikke, og er bare fasit for oppførsel.

## Endepunkter

| Endepunkt | Metoder | Grenser |
|---|---|---|
| `/api/health` | `GET`, `HEAD` | Gir bare om databasen svarer (`ok`), og om slettingen av personopplysninger er forsinket (`deletion`) |
| `/regler`, `/personvern` | `GET`, `HEAD` | HTML fra innstillingene, med all tekst escapet (`src/pages/html.js`). Mellomlagres i 5 minutter |
| `/api/csp-report` | `POST` | Innholdstype for rapporter, maks 8 KB lest med tak, 30 i minuttet per IP i minnet. Logger bare direktiv, vertsnavn og sti |

| `/delta`, `/logg-inn`, `/logg-inn/epost`, `/logg-ut` | `GET`, `POST` | Innlogging med lenke på e-post. Turnstile, skjult robotfelt, 3 lenker per adresse i timen (D1) og 10 per IP i timen (minnet). Lenken er engangs og gyldig i 30 minutter, og brukes først når knappen trykkes |
| `/logg-inn/google`, `/logg-inn/google/svar` | `GET` | Innlogging med Google (beslutning 0006): OpenID Connect med PKCE (S256), state og nonce. State er bundet til nettleseren med informasjonskapselen `oauth` (HttpOnly, Secure, SameSite=Lax, bare stien `/logg-inn/google`, 10 minutter) og lagres som hash i D1, og kan brukes én gang. ID-tokenet hentes direkte fra Google med klienthemmeligheten, og utsteder, mottaker, utløp, nonce og `email_verified` sjekkes. Bare `openid email profile`. Høyst 30 starter per IP på 10 minutter (minnet), også for Microsoft |
| `/logg-inn/microsoft`, `/logg-inn/microsoft/svar` | `GET` | Innlogging med Microsoft (beslutning 0010), med samme kode og beskyttelser som Google, mot `login.microsoftonline.com/common`. Informasjonskapselen `oauth` gjelder bare stien `/logg-inn/microsoft`, og state lagres som hash sammen med tilbyderen, så et svar kan bare brukes hos den tilbyderen det ble startet for. Utstederen må være `https://login.microsoftonline.com/{tid}/v2.0` for tenanten i tokenet, og e-posten godtas bare fra en personlig konto eller med `xms_edov` sann (domenet bekreftet av eieren av tenanten), ellers kunne en annen tenant logget inn som et jurymedlem. Bare `openid email profile` |
| `/meld-fra` | `GET`, `POST` | «Meld fra»: Turnstile (action `meldfra`), skjult robotfelt, 5 meldinger per IP på 10 minutter (minnet), `Origin` fra egen side. Blir en sak i det private repoet `form-submissions` med et token som bare kan lage saker der. Meldingen står i en kodeblokk, så den ikke kan lage lenker eller bilder i saken |
| `/mine`, `/send-inn` (videre til `/mine`), `/mine/:id/trekk`, `/logg-ut` | `GET`, `POST` | Krever økt. Ellers videre til innlogging |
| `/api/entries`, `/api/entries/:id/parts`, `/api/entries/:id/parts/:n`, `/api/entries/:id/complete` | `POST`, `GET`, `PUT` | Krever økt og eget bidrag. Frist og maks per kategori kontrolleres på serveren. Hver del må ha nøyaktig avtalt størrelse |
| `/admin/bidrag`, `/admin/bidrag/:id`, `/admin/bidrag/:id/fil` | `GET`, `POST` | Cloudflare Access foran med engangskode, og Workeren kontrollerer JWT-en (signatur, utsteder, AUD, utløp). Deretter slipper Workeren bare inn eierne (`ADMIN_OWNERS`) og administratorene i `admins` (beslutning 0008), ellers 403. Administratorene slipper bare inn på delene av admin de har tilgang til (`areaFor` i `src/access.js`), ellers 403, og en ukjent adresse krever alle delene. Uten Access-oppsett eller uten `ADMIN_OWNERS` svarer admin 503 |

| `/jury`, `/jury/bidrag/:id`, `/jury/bidrag/:id/fil`, `/jury/lever` | `GET`, `POST` | Krever økt med e-postadressen til en jurygruppe. Bare godkjente bidrag i kategoriene gruppen vurderer. Låst etter levering (også med triggere i D1) og når perioden stenger. Skriptet lagrer et kort når et felt endres, med `Accept: application/json` og samme `Origin`-krav, og får JSON tilbake |
| `/stem-nett`, `/stem-nett/bilde/:id` | `GET`, `POST` | Siden viser status uten innlogging. Å stemme krever økt: én stemme per kategori, ikke på egne bidrag, bare mens perioden er åpen. Bildene til godkjente bidrag vises uten innlogging fra internettstemmingen åpner (da kan alle som logger inn, se dem), også på stemmesiden i salen. Ingen resultater vises |
| `/admin`, `/admin/tilgang`, `/admin/tilgang/fjern`, `/admin/tilgang/deler`, `/admin/kontakter`, `/admin/kontakter/:id`, `/admin/kontakter/:id/slett`, `/admin/kontakter/:id/hake`, `/admin/jury`, `/admin/jury/logo`, `/admin/jury/:id/inviter`, `/admin/jury/:id/paaminn`, `/admin/innstillinger`, `/admin/premier`, `/admin/premier/sponsor`, `/admin/premier/sponsor/ny`, `/admin/premier/sponsor/fjern`, `/admin/medlemmer/krav`, `/admin/testfase`, `/admin/logg` | `GET`, `POST` | Som `/admin/bidrag`. `/admin` bare leser. Under `/admin/tilgang` kan bare eierne legge til og fjerne administratorer og endre delene de har tilgang til, og det logges. Kontaktene for jury og sponsorer (`/admin/kontakter`) ligger bare i D1, aldri i repoet, og endringene logges. Innstillingene kontrolleres før lagring. `/admin/testfase` virker bare i testmiljøet (`ENVIRONMENT=staging`) og i ende-til-ende-testene, og testfasen leses aldri i drift. Administratorene ser bare totalen av stemmer på nett, og for juryen bare om hvert bidrag er vurdert, mangler eller er meldt inhabil, aldri poeng eller begrunnelser, fordi en administrator kan delta selv. Påminnelsen sendes bare til gruppens registrerte adresse, ikke etter levering eller når perioden har stengt, og logges. Logoene til sponsorene og jurygruppene godtas bare som PNG, JPEG eller WebP på opptil 1 MB, kontrollert ut fra innholdet og ikke filnavnet, så SVG med skript avvises |

| `/stem`, `/ws/stem` | `GET`, `POST` | Stemming i salen (lasttest mot testmiljøet: et midlertidig secret `LOAD_TEST_TOKEN` godtas i stedet for Turnstile bare når `ENVIRONMENT=staging`, og slettes etter testen): én kode for salen hele kvelden, som aldri sendes til mobilene (serveren sammenligner), Turnstile første gang en mobil stemmer, økt i `s` (Path=/stem), grenser per økt (6 på 10 s), per IP (600 stemmer og 600 forbindelser på 10 s, salen deler IP) og for feil kode (20 i minuttet per IP). IP-adressene holdes bare i minnet i `VoteRoom` som SHA-256. Stengt når avsløringen starter eller nedtellingen er ute |
| `/skjerm`, `/skjerm/qr.svg`, `/skjerm/fil/:id`, `/skjerm/sponsor/:id`, `/kontroll`, `/fjernkontroll`, `/ws/skjerm`, `/api/show`, `/api/show/ready`, `/api/show/settings` | `GET`, `POST` | Access og kontroll av JWT. `/api/show/settings` lagrer formel, vekter, avkrysninger og premier fra Kåring i innstillingene, med samme kontroll og logg som under Admin. Storskjermen har egen CSP med `blob:` for bilder og video fra Cache Storage. Klientene på WebSocket kan bare sende `ping`, og store eller hyppige meldinger lukker forbindelsen |
| `/api/show/reset` | `POST` | Bare i testmiljøet (`ENVIRONMENT=staging`): Access, JWT og `Origin` som `/api/show`. Nullstiller kåringen (`VoteRoom` og `hall_tallies`) og logges. Svarer 403 i drift |

| `/admin/publiser`, `/api/admin/publish`, `/admin/aar`, `/admin/sikkerhetskopi`, `/admin/gjenopprett`, `/admin/slett`, `/admin/nullstill` | `GET`, `POST` | Access. Publiseringen tar bare imot JPEG-bilder med stiene appen selv har beregnet. Gjenoppretting bare inn i en tom database. Sletting og nullstilling krever at ordet skrives inn |

### Hemmelig til kåringen

Arrangørene kan delta selv, så poengene og stemmene per bidrag skal ikke vises for dem før vurderingen er stengt:

- Loggen har hvem som vurderte hvilket bidrag, aldri poengene (`test/integrity.test.js`).
- Fasiten og nettstemmene per bidrag sendes bare til Kåring (`/ws/skjerm?rolle=kontroll`), og først når juryen og
  internettstemmingen er stengt (`webTo`) eller avsløringen har startet. Storskjermen og fjernkontrollen får dem aldri.
- Sikkerhetskopien har alt, så før vurderingen er stengt, er den bare for eierne. Nedlastingen logges.
- Rest: den som har tilgang til Oppsett eller Jury, kan flytte `webTo` eller bytte e-postadressen til en jurygruppe.
  Begge deler logges. Eierne av Cloudflare-kontoen kan lese databasen. Det løses med tillit og få administratorer.

Internettstemmingen tar én stemme per postkasse og kategori: merker etter «+» og punktum hos Gmail regnes som samme
adresse (`mailboxKey`). En person med flere ekte adresser kan fortsatt stemme fra hver av dem. Vekten til internett i
innstillingene begrenser hva det betyr.

Alle forespørsler som endrer noe, krever `Origin` fra egen side. Kroppen leses med tak.

### Økter og tokens

- Økten er informasjonskapselen `sid`: `HttpOnly`, `Secure`, `SameSite=Lax`, 30 dager. Bare SHA-256 av verdien lagres.
- Innloggingslenken har et tilfeldig token på 256 bit. Bare SHA-256 lagres, og det merkes som brukt i samme
  databasesetning som det kontrolleres.
- Svaret på en forespørsel om lenke er det samme om adressen finnes eller ikke.

### Testmodus

Ende-til-ende-testene starter Workeren med `--var E2E_TEST_MODE:1`. Da godtar Turnstile tokenet `test-pass`, og admin
godtar e-posten i `X-Test-Admin`. Den visuelle sammenligningen setter klokken for datoene i innstillingene med `X-Test-Now`. Innloggingen med Google og Microsoft godtar koden «test.» fulgt av påstandene, uten nettverk, men sjekker dem som ellers. «Meld fra» skriver saken til konsollen i stedet for å sende den til GitHub. Modusen virker bare når forespørselen gjelder `localhost` eller `127.0.0.1`
(`src/worker/http.js`), og bygget stopper hvis `E2E_TEST_MODE` står i `wrangler.jsonc`.

Andre metoder gir 405 med `Allow`, og ukjente stier under `/api/` gir 404 uten detaljer
(`test/e2e/api.test.mjs`). Uventede feil logges med type, ikke melding, fordi meldingen kan inneholde data fra
forespørselen.

## Nøkler og tilganger

| Nøkkel | Ligger | Rettigheter |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | GitHub-miljøene `staging` og `production`, ett token i hvert | *Individual Workers Editor* bare for Workeren i det miljøet, og *D1 Write* for kontoen (D1 kan ikke begrenses til én database), med utløpsdato (`docs/operations.md`) |
| `CLOUDFLARE_ACCOUNT_ID` | Samme miljøer | Ikke hemmelig, men følger tokenet |
| `GITHUB_APP_PRIVATE_KEY` | Secret på Workeren `competition` | Nøkkelen til GitHub-appen «HPGT Competition», som har Contents og Pull requests (skrive) på hpgt-web og Issues (skrive) på form-submissions. Hvert token varer én time og gjelder bare ett av repoene, med bare rettighetene den ene oppgaven trenger |
| `GOOGLE_CLIENT_SECRET` | Secret på Workerne `competition` og `competition-staging` | Hemmeligheten til OAuth-klienten «konkurranse.hpgt.com» i Google Cloud-prosjektet `hpgt-competition`. Klient-ID-en står i `wrangler.jsonc` (`GOOGLE_CLIENT_ID`) |
| `MICROSOFT_CLIENT_SECRET` | Secret på Workerne `competition` og `competition-staging` | Klienthemmeligheten til app-registreringen «Konkurranse HPGT» i Microsoft Entra (kode i `infra/entra/` i operations), med utløpsdato (høyst 24 måneder). Klient-ID-en står i `wrangler.jsonc` (`MICROSOFT_CLIENT_ID`) |
| `RESEND_API_KEY` | Secret på Workerne `competition` og `competition-staging` | API-nøkkel i Resend med bare *Sending access* for domenet hpgt.com. Uten den brukes Cloudflare Email Service |
| `TURNSTILE_SECRET` | Secret på Workerne `competition` og `competition-staging` | Hemmeligheten til Turnstile-widgeten «konkurranse.hpgt.com». Settes i Cloudflare, aldri i repoet |

Bare jobben `publish` i `.github/workflows/deploy.yml` får tokenet, og den kjører bare Wrangler fra
`deploy/package-lock.json`. Pull requests og byggjobben har ingen nøkler. E-post sendes med bindingen `EMAIL`, og filene skrives med bindingen
`MEDIA`, uten egne nøkler.

## Personopplysninger

Appen lagrer navn og e-post for deltakerne, bidragene og loggen over endringer, i D1 og R2 i EU. Logger og lagrede data
inneholder aldri IP-adresser (AGENTS.md). Personvernerklæringen (`/personvern`) beskriver det som samles inn, og
oppdateres når noe nytt samles inn. Slettingen etter fristen tar også e-postadressene til administratorene i loggen.
Listen over administratorer og kontaktene for jury og sponsorer blir stående til noen fjerner dem i admin.
