# 0001: Worker, Durable Objects, D1 og R2 på konkurranse.hpgt.com

- **Status:** Foreslått
- **Dato:** 2026-11-28

## Bakgrunn
Foto- og videokonkurransen 2027 trenger innsending av store filer, jury med begrunnelser, stemming fra mobil i salen
i sanntid og en kåring på storskjerm. Retningslinjene sier at det ikke skal være database, innlogging eller adminpanel
før det trengs. Her trengs alle tre: stemmer og poeng må telles nøyaktig og ikke kunne endres, og deltakere, jury og
administratorene må ha hver sin tilgang.

## Beslutning
En Worker (`competition`) på konkurranse.hpgt.com med statiske sider, ett Durable Object (`VoteRoom`) per avstemning,
D1 (`competition`) for data som skal overleve kvelden og en privat R2-bøtte (`competition-media`) for originalfiler.
stem.hpgt.com videresender til `/stem` med en regel i sonen. workers.dev-adressen er av.

## Konsekvenser
- Samme plattform, sone og driftsrutiner som de andre tjenestene til klubben.
- Stemmingen tålte i spiken langt mer enn behovet, og tellingen var nøyaktig i alle scenarioene.
- Gratisplanen deler 100 000 forespørsler per døgn med data.hpgt.com. Brannmurreglene skal stoppe robottrafikk før
  Workeren, og rutinen hvis grensen nås, er å oppgradere til Workers Paid.
- Videofiler kan ikke gå gjennom Workeren (rundt 100 MB per forespørsel), så opplasting skjer i deler rett til R2.

## Alternativer som ble vurdert
- Bare Durable Objects uten D1: enklere, men vanskeligere å ta ut rapporter, sikkerhetskopier og gjenopprette.
- En ferdig tjeneste som Mentimeter eller Kahoot for stemmingen: gir ikke vekting, jury og kåring i ett, og sender
  data til tredjeparter.
- Hele kåringen lokalt på én PC uten nett: ingen stemming fra mobil og ingen innsending.
