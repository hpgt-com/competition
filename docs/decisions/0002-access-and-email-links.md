# 0002: Access for administratorene og innloggingslenke på e-post for deltakere

- **Status:** Foreslått
- **Dato:** 2026-11-28

## Bakgrunn
Tre grupper trenger tilgang: administratorene (admin, storskjerm, kontroll), juryen og deltakerne. Egen innlogging med passord
betyr å lagre passord, lage tilbakestilling og beskytte mot gjetting.

## Beslutning
- **Administratorene:** Cloudflare Access foran `/admin`, `/skjerm`, `/kontroll` og `/fjernkontroll`, med engangskode til
  godkjente e-postadresser og minst to administratorer. Appen leser identiteten fra Access sitt JWT og logger hvem som
  gjorde hva.
- **Deltakere:** innloggingslenke på e-post, uten passord og uten Google. Lenken er engangs og kortlevd, og sending er
  begrenset per adresse og per økt, så appen ikke kan brukes til å sende masse e-post.
- **Juryen:** åpent. Enten lenke og passord som i prototypen, eller Access med engangskode til e-posten som er
  registrert for gruppen. Access gir samme selvbetjening uten egen kode.

## Konsekvenser
- Ingen passord i databasen for administratorene og deltakerne.
- Gratisnivået i Access dekker 50 brukere, nok til administratorene og juryen, men ikke deltakerne. Derfor egen løsning for dem.
- E-post sendes fra et eget avsenderdomene (for eksempel konkurranse.hpgt.com), så SPF og DMARC for hpgt.com ikke
  endres. DNS for det legges i `infra/hpgt.com` i operations.

## Alternativer som ble vurdert
- Google og e-post med passord (prototypen): mer å bygge og forvalte, og Google er en tredjepart deltakerne må bruke.
- Access for alle: går over gratisnivået når deltakerne blir mange.
