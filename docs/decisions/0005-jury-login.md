# 0005: Juryen logger inn med lenke på e-post

- **Status:** Vedtatt
- **Dato:** 2026-11-28

## Bakgrunn
Planen hadde ett åpent spørsmål: lenke og passord for juryen som i prototypen, eller Access med engangskode. Det som er
enklest for juryen, avgjør. Beslutning 0002 gir deltakerne innlogging med lenke på e-post.

## Beslutning
Juryen logger inn på `/jury` med samme lenke på e-post som deltakerne, til adressen en administrator har registrert for gruppen.
Workeren finner gruppen ut fra e-postadressen. Den som vurderer eller leverer, velger navnet sitt fra listen over
medlemmer, og navnet står i loggen.

## Konsekvenser
- Juryen trenger verken passord eller en egen lenke å ta vare på. Mister de tilgangen, ber de om en ny lenke selv
  («tilbakestilling av tilgang selv» i planen).
- Ingen plasser i Access brukes på juryen, og ingen kode for passord trengs.
- Medlemmene i en gruppe deler e-postadresse og ser hverandres vurderinger, som i prototypen.
- Poengene låses når gruppen leverer (også med triggere i databasen) og når perioden stenger.

## Alternativer som ble vurdert
- Lenke og passord: mer å huske for juryen, og et passord å lagre og nullstille.
- Access med engangskode: samme opplevelse for juryen, men oppsett i Zero Trust for hver gruppe og plasser på
  gratisnivået.
