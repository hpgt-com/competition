# 0006: Innlogging med Google, og e-post gjennom Resend

- **Status:** Vedtatt
- **Dato:** 2026-11-29

## Bakgrunn
Beslutning 0002 ga deltakerne innlogging med lenke på e-post, sendt med Cloudflare Email Service. Email Service kan bare
sende til andre enn bekreftede adresser på Workers Paid, og kontoen er på gratisplanen. Klubben vil ha en gratis
løsning, og at deltakerne kan logge inn med Google.

## Beslutning
- **Google:** «Logg inn med Google» på `/delta`, med OpenID Connect (kodeflyt med PKCE, state og nonce) direkte mot
  Google (`src/worker/oauth.js`). Appen ber bare om `openid email profile`. E-postadressen fra Google brukes som
  adressen i en innloggingslenke, så juryen kjennes igjen på samme måte (beslutning 0005). Gratis, uten grense på
  antall brukere.
- **Lenke på e-post** står igjen for dem som ikke vil bruke Google. E-posten sendes fra `konkurranse@hpgt.com` (fra 14.12.2026, før `noreply@hpgt.com`) gjennom
  Resend (gratis opp til 100 e-poster per dag og 3 000 per måned), med domenet i regionen `eu-west-1`. Uten
  `RESEND_API_KEY` brukes Cloudflare Email Service som før.

## Konsekvenser
- De fleste logger inn uten e-post, så kvoten hos Resend holder god margin, også rundt fristen.
- Google får vite at personen logger inn på konkurranse.hpgt.com. Det står i personvernerklæringen, og innloggingen
  med Google er valgfri.
- To nye tjenester med nøkler: OAuth-klienten i Google Cloud (`GOOGLE_CLIENT_SECRET`) og Resend (`RESEND_API_KEY`).
  Begge er secrets på Workerne (`docs/security.md`).

## Alternativer som ble vurdert
- **Workers Paid** (5 dollar i måneden): ingen ny tjeneste, men ikke gratis.
- **Cloudflare Access med engangskode for deltakerne**, som for admin: gratisplanen dekker 50 brukere, og deltakere,
  jury og alle som stemmer på internett blir flere enn det.
- **Brukernavn og passord**: passord må lagres, og glemt passord trenger e-post likevel.
- **Brevo**: gratis og i EU, men med «Sent with Brevo» i e-postene på gratisplanen.
