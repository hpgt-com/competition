# 0008: Administratorene styres i appen, Access bekrefter e-postadressen

- **Status:** Vedtatt
- **Dato:** 2026-12-05
- **Endrer:** [0002](0002-access-and-email-links.md) for administratorene

## Bakgrunn
Til nå har Access-gruppen «HPGT: administratorer» bestemt hvem som er administrator. Gruppen er felles for alle
HPGT-tjenestene i Cloudflare, og endres bare i Zero Trust. Arrangøren vil gjøre en registrert deltaker eller en annen
person til administrator fra admin, så alt kan styres på ett sted, uten å svekke sikkerheten.

## Beslutning
- **Access bekrefter adressen:** Access står fortsatt foran `/admin`, `/skjerm`, `/kontroll`, `/fjernkontroll`,
  `/ws/skjerm`, `/api/show` og `/api/admin` med engangskode på e-post, men slipper inn alle som kan bevise e-postadressen
  sin. Workeren kontrollerer JWT-en som før.
- **Appen avgjør tilgangen:** bare eierne og administratorene i tabellen `admins` slipper inn. Andre får 403.
- **Eierne** står i hemmeligheten `ADMIN_OWNERS` på Workeren (kommaseparert), ikke i repoet. De kan ikke fjernes i
  admin, så ingen kan låse alle ute. Mangler hemmeligheten, er admin stengt (503), slik at en åpen Access-policy aldri
  slipper inn alle. Bygget stopper hvis `ADMIN_OWNERS` står i `wrangler.jsonc`.
- **Bare eierne** legger til og fjerner administratorer under Admin → Brukere og tilgang, fra listen over registrerte
  brukere eller med en annen adresse. Alle endringer logges, og tilgangen gjelder fra neste forespørsel.
- `admins` er ikke med i sikkerhetskopien, så en gjenoppretting kan ikke gi tilbake tilgang som er fjernet. Nullstilling
  til neste år og sletting av personopplysninger rører ikke tabellen.

- Oppdelt tilgang (desember 2026): hver administrator har tilgang til delene av admin eierne har krysset av for
  (Bidrag, Jury, Kåring, Oppsett, Publisering, Sikkerhetskopi og logg), med ferdige oppsett som «Godkjenner» (bare
  Bidrag), «Kåringsleder» (bare Kåring) og «Administrator» (alt). Delene står i `src/access.js`. Workeren sjekker delen
  for hver forespørsel ut fra adressen (`areaFor`), og ukjente adresser krever alle delene, så en ny side aldri blir åpen
  ved en feil. Menyen viser bare delene personen har tilgang til. De som var administratorer fra før, har alt
  (migrering 0011). Bakgrunn: styrelederen skal godkjenne bidragene mot KlubbAdmin uten å se resten av admin.

## Konsekvenser
- Administratorer legges til og fjernes i appen, uten tilgang til Cloudflare.
- Appen trenger ingen nøkkel som kan endre Access. Den felles Access-gruppen for HPGT kan ikke endres fra appen.
- Hvem som helst kan be om en engangskode til admin, men kommer ikke forbi appen. Hver innlogging gjennom Access bruker
  en plass på gratisnivået (50 brukere).
- Rekkefølgen ved oppsett: sett `ADMIN_OWNERS` på Workeren først, og åpne Access-policyen etterpå (`docs/operations.md`).

## Alternativer som ble vurdert
- Appen endrer Access-gruppen gjennom Cloudflare-API: krever en nøkkel som kan endre alle Access-grupper i kontoen,
  også den felles gruppen for HPGT. Blir appen kompromittert, gir nøkkelen tilgang til alle tjenestene.
- Admin logger inn som deltakerne (lenke på e-post eller Google), uten Access: enklest, men ett sikkerhetslag mindre.
