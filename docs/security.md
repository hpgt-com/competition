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
| De samme hodene på statiske filer og på Workerens svar | `scripts/build.mjs` skriver `dist/_headers`, Workeren bruker `securityHeaders()` | `test/e2e/headers.test.mjs` sjekker begge |
| Ingen innebygd skript, stilark eller hendelsesattributter, og ingen HTML fra strenger | `scripts/lib/checks.mjs` | Bygget stopper, `test/checks.test.js` |
| Ingen CSP-brudd og ingen forespørsler til andre verter på sidene | Sidene i `public/` | `test/e2e/pages.test.mjs` |

CodeQL skanner alt unntatt `reference/` (`.github/workflows/code-scanning.yml`). Prototypen der bruker `innerHTML` og
innebygd skript, publiseres ikke, og er bare fasit for oppførsel.

## Endepunkter

| Endepunkt | Metoder | Grenser |
|---|---|---|
| `/api/health` | `GET`, `HEAD` | Gir bare `{"ok":true}` eller `{"ok":false}` |
| `/regler`, `/personvern` | `GET`, `HEAD` | HTML fra innstillingene, med all tekst escapet (`src/pages/html.js`). Mellomlagres i 5 minutter |
| `/api/csp-report` | `POST` | Innholdstype for rapporter, maks 8 KB lest med tak, 30 i minuttet per IP i minnet. Logger bare direktiv, vertsnavn og sti |

Andre metoder gir 405 med `Allow`, og ukjente stier under `/api/` gir 404 uten detaljer
(`test/e2e/api.test.mjs`). Uventede feil logges med type, ikke melding, fordi meldingen kan inneholde data fra
forespørselen.

## Nøkler og tilganger

| Nøkkel | Ligger | Rettigheter |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | GitHub-miljøene `staging` og `production`, ett token i hvert | *Individual Workers Editor* bare for Workeren i det miljøet, og *D1 Write* for kontoen (D1 kan ikke begrenses til én database), med utløpsdato (`docs/operations.md`) |
| `CLOUDFLARE_ACCOUNT_ID` | Samme miljøer | Ikke hemmelig, men følger tokenet |

Bare jobben `publish` i `.github/workflows/deploy.yml` får tokenet, og den kjører bare Wrangler fra
`deploy/package-lock.json`. Pull requests og byggjobben har ingen nøkler. Turnstile, e-post, Access og GitHub-appen
kommer i fasene som trenger dem, og står her da.

## Personopplysninger

Appen har ingen informasjonskapsler, innlogging eller personopplysninger ennå. Logger og lagrede data inneholder aldri
IP-adresser (AGENTS.md). Personvernerklæringen (`/personvern`) beskriver det som samles inn fra fase 3, og oppdateres
når noe nytt samles inn.
