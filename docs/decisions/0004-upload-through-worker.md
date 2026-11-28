# 0004: Opplasting i deler gjennom Workeren

- **Status:** Vedtatt
- **Dato:** 2026-11-28

## Bakgrunn
Arkitekturen sa at originalfilene lastes opp i deler rett til R2 med signerte adresser. Signerte adresser krever en
R2-nøkkel (tilgangsnøkkel og hemmelighet) som Workeren signerer med. Nøkkelen må lages for hånd, ligge som hemmelighet og
fornyes. En Worker kan ta imot opptil 100 MB per forespørsel på gratisplanen.

## Beslutning
Nettleseren deler filen i deler på 16 MB og sender hver del til Workeren (`PUT /api/entries/:id/parts/:n`). Workeren
skriver delen til R2 med bindingen (`resumeMultipartUpload().uploadPart()`), lagrer etiketten i D1 og setter filen sammen
til slutt. Størrelsen på hver del kontrolleres mot det som ble oppgitt da bidraget ble opprettet.

## Konsekvenser
- Ingen R2-nøkkel å lage, lagre eller fornye. Bare Workeren har tilgang til bøtta.
- Delene som er lastet opp, ligger i D1, så opplastingen fortsetter etter brudd og etter at siden er lastet på nytt.
- Hver del er én forespørsel til Workeren. En video på 2 GB er rundt 125 forespørsler, og 100 bidrag rundt 12 500. Det er
  godt innenfor døgnkvoten, men regnes med i kapasiteten (`docs/architecture.md`).
- Overføringen går gjennom Workeren. Strømmen sendes rett videre til R2 og bruker lite CPU-tid.

## Alternativer som ble vurdert
- Signerte adresser rett til R2: færre forespørsler til Workeren, men en hemmelig nøkkel med skrivetilgang til bøtta, og
  CORS på bøtta.
- Hele filen i én forespørsel: går ikke over 100 MB og tåler ikke brudd.
