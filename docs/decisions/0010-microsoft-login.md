# 0010: Innlogging med Microsoft

- **Status:** Vedtatt
- **Dato:** 2026-12-16
- **Utvider:** [0006](0006-google-login-and-resend.md)

## Bakgrunn
Mange deltakere og jurymedlemmer har en Microsoft-konto (Outlook, Hotmail, jobb eller skole) og ikke Google. Klubben
vil at de skal slippe lenken på e-post. Innlogging med Apple ble vurdert og droppet.

## Beslutning
- **«Fortsett med Microsoft»** på `/delta` og «Stem på nett», med samme kode som Google (`src/worker/oauth.js`):
  OpenID Connect med PKCE, state og nonce, mot `login.microsoftonline.com/common`, som tar både personlige kontoer og
  jobb- og skolekontoer. Bare `openid email profile`.
- **Bare bekreftet e-post.** Juryen kjennes igjen på e-postadressen (beslutning 0005), og e-posten i et Microsoft-token
  kan settes av den som eier en tenant. Appen godtar derfor e-posten bare når den kommer fra en personlig
  Microsoft-konto (tenanten `9188040d-6c67-4c5b-b112-36a304b66dad`) eller når `xms_edov` er sann (domenet er bekreftet av
  eieren av tenanten). Utstederen må være `https://login.microsoftonline.com/{tid}/v2.0` for tenanten i tokenet.
  Andre får en melding om å bruke en annen konto eller lenken på e-post.
- **Bak et flagg.** Knappen vises bare når `MICROSOFT_CLIENT_ID` (i `wrangler.jsonc`) og secreten
  `MICROSOFT_CLIENT_SECRET` (på Workeren) er satt. Registreringen i Microsoft Entra står i `docs/operations.md`.

## Konsekvenser
- Microsoft får vite at personen logger inn på konkurranse.hpgt.com. Det står i personvernerklæringen, og innloggingen
  er valgfri.
- En ny hemmelighet med utløpsdato (høyst 24 måneder i Entra). Den må fornyes før den går ut, ellers feiler
  innloggingen med Microsoft, og deltakerne må bruke Google eller lenken.
- Jobb- og skolekontoer i organisasjoner som ikke lar brukerne godkjenne apper selv, får beskjed om at administratoren
  må godkjenne. De kan bruke lenken på e-post.

## Alternativer som ble vurdert
- **Apple:** krever betalt utviklerkonto (99 dollar i året) og skjuler ofte e-postadressen, så juryen kjennes ikke igjen.
- **Bare personlige kontoer:** enklere, men lærere og andre med jobbkonto ville ikke kunne bruke den.
- **E-posten uten `xms_edov`:** flere jobbkontoer kommer inn, men en annen tenant kunne logget inn som et jurymedlem.
