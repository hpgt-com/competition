# 0009: Ny design for publikum, deltakere og arrangør (desember 2026)

- **Status:** Vedtatt
- **Dato:** 2026-12-16
- **Endrer:** [0007](0007-design-identical-to-prototype.md)

## Bakgrunn
Klubben ville at forsiden skulle ligne kåringen på storskjermen, at sidene for publikum og deltakerne skulle ha den
lilla nattebakgrunnen, og at admin og deltakerdelen skulle være enklere å finne fram i. Designet ble avtalt i en
klikkbar prototype, som ligger i `reference/design-2027/index.html` (åpne filen i en nettleser). Den viser hele
kjeden med eksempeldata og en testløype.

## Beslutning
- `reference/prototype.html` er fortsatt fasit for oppførsel, tekster, poengberegningen (`calc`) og kåringen (`next`).
  `reference/design-2027/` er fasit for utseendet der den skiller seg fra prototypen. Koden der er ikke produksjonskode.
- `public/assets/site.css` er fortsatt CSS-en fra prototypen, uendret. Den nye designen ligger i
  `public/assets/design.css`, som lastes etter `site.css` på alle sidene.
- Sidene for publikum og deltakerne har `body.pub`: lilla natt som storskjermen, og fargene i site.css i mørk utgave
  (`color-scheme: dark`). Arrangørsidene (`body.arr`) beholder lys og mørk visning etter innstillingen i nettleseren.
- Forsiden (`/`) lages av Workeren fra innstillingene (`src/pages/home.js`): fasen konkurransen er i, kategoriene,
  premiene og hvem som kan delta.
- Premiene skrives med sponsoren i parentes, og flere premier for samme plass skilles med «+». Forsiden har ikke egen
  sponsorliste (desember 2026): sponsorene står ved premiene. Under Admin › Premier får hver sponsor logo (PNG, JPEG
  eller WebP på opptil 1 MB, sjekket ut fra de første bytene, aldri SVG), lenke og avkrysning for hvit bakgrunn bak
  logoen (av som standard), og arrangøren kan legge til sponsorer uten premie (`src/sponsors.js`). Logoene ligger i R2
  under `sponsors/` og vises bare for administratorer.
- «Takk til juryen og sponsorene» på storskjermen: jurygruppene øverst og sponsorene under, med logoene i et rutenett
  som tåler mange små sponsorer (opptil seks per rad). Jurygruppene får logo og hvit bakgrunn under Admin › Jury
  (`juryInfo` i innstillingene). Skjermen kommer når Neste trykkes etter vinneren i siste kategori, og kan vises når
  som helst med T eller knappen i Kåring. Angre tar den bort. Prototypen (`reference/prototype.html`) har skjermen med
  T, men ikke steget etter siste pall, fordi `next()` der er fasiten for kåringen (`test/show.test.js`).

## Medlemslisten
Den som sender inn, må være medlem av HPGT i Min idrett. Idrettsforbundets medlems-API er bare for godkjente
leverandører, så arrangøren laster opp en eksport av aktive medlemmer fra KlubbAdmin (Excel eller CSV) under
Admin → Medlemsliste ved starten av sesongen. Nettleseren leser filen og sender bare e-postadressene og
innmeldingsdatoene (tabellen `members`, ingen navn). Når en opplasting er ferdig, og e-posten er i listen, godkjennes
bidraget automatisk og loggføres med «medlemslisten» som den som godkjente. Innstillingen `minMemberMonths` krever at
medlemmet var meldt inn et antall måneder før fristen. De andre bidragene venter med et merke under Bidrag, og
arrangøren sjekker medlemskapet i Min idrett. Listen slettes sammen med de andre personopplysningene.

## Etter kåringen og i testmiljøet
- Når en kategori er kåret, ser deltakeren plassen, poengene og juryens begrunnelser for sine egne bidrag under Mine
  bidrag. Før det er resultatet hemmelig.
- I testmiljøet (`ENVIRONMENT=staging`) har hver side en testløype nederst til høyre med stegene i hele kjeden, fra
  innsending til publisering. Den er en liten boks med steget for siden du er på, og «Vis alle» åpner listen, som i
  prototypen. Den finnes ikke i drift.

## Sidene bygd som den klikkbare prototypen (desember 2026)
Etter at testmiljøet ble prøvd, ble sidene for publikum, deltakerne, juryen og arrangøren bygd om med samme elementer og
klasser som i den klikkbare prototypen i `reference/design-2027/`:
- Stilene i prototypen kopieres til `public/assets/d27.css` med `node scripts/design-css.mjs`. Alle velgere får `.d27`
  foran, så de bare gjelder inne i `<div class="d27">` og ikke krasjer med `site.css`, som fortsatt er uendret.
  `design.css` har det appen trenger i tillegg, og nullstiller regler fra `site.css` med samme klassenavn.
- Sidene for publikum og deltakerne har toppen (logo, Mine bidrag, Stem, Resultater, Logg inn/ut) og bunnteksten fra
  prototypen. Mine bidrag har én plass per kategori, og skjemaet åpnes med «Legg til …». Resultatene står på forsiden
  (`/#resultater`) når en kategori er kåret, fordi en ny adresse også måtte inn i brannmurregelen.
- Admin har menyen til venstre (nederst på mobil) med gruppene 1–4 og «Mer» (`/admin/mer`) for oppsettet. Bidrag har
  fanene Venter, Godkjent og Avvist (`?vis=`). Kåring har fjernkontrollen øverst og resten av innstillingene under.
  Menyen blir stående når siden rulles (til venstre fra 700 px, nederst på mobil). Mer har de samme punktene som prototypen. Premiene og sponsorene har en egen side (`/admin/premier`) med én boks per
  plass og én premie per linje («Gavekort / Sponsor» eller «Gavekort (Sponsor)»), og kravet til medlemstid står på
  Medlemsliste. Menyen har Storskjerm og Stem i salen under Kåring (fjernkontrollen åpnes fra Kåring).
- Avvik fra prototypen: knappen «Neste» på Kåring viser hva neste klikk gjør (prototypen skriver det over knappen),
  storskjermen vises ikke i en ramme på Kåring (den åpnes i eget vindu), og «Underveis»-publiseringen på hpgt.com
  finnes ikke ennå. Juryen gir poeng med tallfelt i stedet for nedtrekkslister.
- Storskjermen og fjernkontrollen er som i `reference/prototype.html`.

## Visuell sammenligning
`npm run test:visual` sammenligner storskjermen og fjernkontrollen med `reference/prototype.html` (grense 1 %).
`node test/visual/design.mjs` tar bilder av appen og den klikkbare prototypen side om side for hver visning på mobil,
nettbrett og PC, til gjennomgang for øyet, fordi prototypen har egne eksempeldata.

## Konsekvenser
- En endring i utseendet gjøres i `reference/design-2027/` og kopieres med `node scripts/design-css.mjs`, eller i
  `design.css` når den bare gjelder appen.
- Endringer i oppførsel og poeng gjøres fortsatt i `reference/prototype.html` først.

Avvik (desember 2026): «Brukere og tilgang» viser én kompakt rad per person med rollen og delene som brikker. «Endre»
folder ut de ferdige oppsettene, delene og «Fjern tilgangen», og forklaringen på delene ligger sammenfoldet under
listen. Prototypen viste et stort kort per person, som tok for mye plass. Kontaktlisten (Admin › Kontakter) sorteres
med Ja øverst, og de som har sagt nei står i en sammenfoldet liste under tabellen.
